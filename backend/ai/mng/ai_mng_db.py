"""AI 관리 (CC 전용) - DB 함수 (MariaDB webcc_ai)

사용량 통계 · 프롬프트 버전 · 샘플 · 엔진/모델 · 기능 설정 · 예외(ai_grant) · 수정 피드백.
통계는 yyyymm 범위로만 조회한다 (ix_ai_log_month 인덱스). 조회 행 수 상한을 둔다.
"""
from ai.core import ai_common_db
from ai.core.ai_common_db import jsonable

_ROW_LIMIT = 500


def _rows(cur) -> list:
    return [jsonable(r) for r in (cur.fetchall() or [])]


# ── 사용량 통계 ────────────────────────────────────────
_SUM_COLS = """
       COUNT(*)                    AS calls,
       SUM(req_cnt)                AS req_cnt,
       SUM(cache_hit_cnt)          AS cache_hit_cnt,
       SUM(ai_cnt)                 AS ai_cnt,
       SUM(skip_cnt)               AS skip_cnt,
       SUM(fail_cnt)               AS fail_cnt,
       SUM(retry_cnt)              AS retry_cnt,
       SUM(upd_cnt)                AS upd_cnt,
       SUM(in_tokens)              AS in_tokens,
       SUM(out_tokens)             AS out_tokens,
       SUM(cost_usd)               AS cost_usd,
       SUM(CASE WHEN fallback_yn = 'Y' THEN 1 ELSE 0 END) AS fallback_calls,
       SUM(CASE WHEN result_st IN ('A', 'Q') THEN 1 ELSE 0 END) AS denied_calls
"""


def stat(kind: str, fm: str, to: str, feature_cd: str = "") -> list:
    """kind: month(월·기능·엔진·모델) / day(일자·기능·엔진·모델) / shop(매장) / shopday(일자·매장) /
    partner(대리점) / prompt(프롬프트 버전). 일자별도 yyyymm 범위로 거른 뒤(인덱스) 요청 시각(req_dt)의 날짜로 묶는다."""
    group = {                                         # (SELECT 할 묶음 칸, GROUP BY, ORDER BY)
        "month":   ("yyyymm, feature_cd, engine_cd, model_id", None, "yyyymm DESC, feature_cd, engine_cd"),
        "day":     ("DATE(req_dt) AS ymd, feature_cd, engine_cd, model_id", "ymd, feature_cd, engine_cd, model_id",
                    "ymd DESC, feature_cd, engine_cd"),
        "shop":    ("cc_id, h_id, s_id, shop_id", None, "cost_usd DESC, ai_cnt DESC"),
        "shopday": ("DATE(req_dt) AS ymd, cc_id, h_id, s_id, shop_id", "ymd, cc_id, h_id, s_id, shop_id",
                    "ymd DESC, cost_usd DESC, ai_cnt DESC"),
        "partner": ("p_id", None, "cost_usd DESC, ai_cnt DESC"),
        "prompt":  ("feature_cd, prompt_kd, prompt_ver, model_id", None, "feature_cd, prompt_kd, prompt_ver DESC"),
    }.get(kind)
    if not group:
        raise ValueError("알 수 없는 통계 종류입니다.")
    sel, grp, order = group[0], group[1] or group[0], group[2]
    where = "yyyymm BETWEEN %s AND %s AND result_st <> 'T'"
    params = [fm, to]
    if feature_cd:
        where += " AND feature_cd = %s"
        params.append(feature_cd)
    extra = ", MAX(shop_nm) AS shop_nm, MAX(p_id) AS p_id" if kind in ("shop", "shopday") else ""
    limit = _ROW_LIMIT * 4 if kind in ("day", "shopday") else _ROW_LIMIT   # 날짜 × 매장이라 줄이 많다
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            f"SELECT {sel}, {_SUM_COLS}{extra} FROM ai_usage_log "
            f" WHERE {where} GROUP BY {grp} ORDER BY {order} LIMIT {limit}",
            params,
        )
        rows = _rows(cur)
        if kind == "prompt":
            # 버전별 사용자 수정 건수 (수정률 = 수정 ÷ AI 번역)
            cur.execute(
                "SELECT feature_cd, SUBSTRING_INDEX(sub_key, ':', 1) AS prompt_kd, prompt_ver, COUNT(*) AS fb_cnt "
                "  FROM ai_feedback WHERE fb_dt >= STR_TO_DATE(CONCAT(%s, '01'), '%%Y%%m%%d') "
                " GROUP BY feature_cd, SUBSTRING_INDEX(sub_key, ':', 1), prompt_ver",
                (fm,),
            )
            fb = {(r["feature_cd"], r["prompt_kd"], r["prompt_ver"]): r["fb_cnt"] for r in cur.fetchall() or []}
            for r in rows:
                r["fb_cnt"] = int(fb.get((r["feature_cd"], r["prompt_kd"], r["prompt_ver"]), 0))
        if kind == "shop":
            # 이번 달 한도 사용량 — 건수(ITEM 기능) + 금액(원, AMT 기능). used_amt 컬럼이 아직 없으면 건수만
            try:
                cur.execute("SELECT cc_id, h_id, s_id, shop_id, SUM(used_cnt) AS used_cnt, "
                            "       SUM(used_amt) AS used_amt FROM ai_usage_month "
                            " WHERE yyyymm = %s GROUP BY cc_id, h_id, s_id, shop_id", (to,))
            except Exception as e:
                if not (getattr(e, "args", None) and e.args[0] == 1054):
                    raise
                cur.execute("SELECT cc_id, h_id, s_id, shop_id, SUM(used_cnt) AS used_cnt, 0 AS used_amt "
                            "  FROM ai_usage_month WHERE yyyymm = %s GROUP BY cc_id, h_id, s_id, shop_id", (to,))
            used = {(u["cc_id"], u["h_id"], u["s_id"], u["shop_id"]): u for u in cur.fetchall() or []}
            for r in rows:
                u = used.get((r["cc_id"], r["h_id"], r["s_id"], r["shop_id"])) or {}
                r["used_cnt"] = int(u.get("used_cnt") or 0)
                r["used_amt"] = round(float(u.get("used_amt") or 0), 1)
    return rows


# ── 프롬프트 ───────────────────────────────────────────

def prompt_list(feature_cd: str, prompt_kd: str) -> list:
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT prompt_id, feature_cd, prompt_kd, prompt_ver, status, system_text, user_template, "
            "       model_id, params_json, change_memo, cret_usrid, cret_dt, active_dt, "
            "       retired_dt, mod_usrid, mod_dt "
            "  FROM ai_prompt WHERE feature_cd = %s AND prompt_kd = %s ORDER BY prompt_ver DESC LIMIT 200",
            (feature_cd, prompt_kd),
        )
        return _rows(cur)


def prompt_one(prompt_id: int):
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT prompt_id, feature_cd, prompt_kd, prompt_ver, status, system_text, user_template, "
            "       model_id, params_json FROM ai_prompt WHERE prompt_id = %s",
            (prompt_id,),
        )
        row = cur.fetchone()
        return dict(row) if row else None


def prompt_insert(feature_cd, prompt_kd, system_text, user_template, model_id, params_json,
                  change_memo, username, status="DRAFT", raise_cache_ver=False) -> int:
    """새 버전. 번호는 **기능 단위**로 매긴다(프롬프트는 기능당 하나 — 예전 종류별 버전보다 항상 크게,
    그래야 저장본 기준 버전 cache_min_ver 과 어긋나지 않는다). ACTIVE 로 넣으면 기능의 다른 사용중 버전은 종료."""
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        conn.begin()
        try:
            cur.execute("SELECT COALESCE(MAX(prompt_ver), 0) + 1 AS v FROM ai_prompt "
                        " WHERE feature_cd = %s FOR UPDATE", (feature_cd,))
            ver = int(cur.fetchone()["v"])
            if status == "ACTIVE":
                cur.execute("UPDATE ai_prompt SET status = 'RETIRED', retired_dt = NOW(), mod_usrid = %s "
                            " WHERE feature_cd = %s AND status = 'ACTIVE'", (username, feature_cd))
                if raise_cache_ver:
                    cur.execute("UPDATE ai_feature SET cache_min_ver = GREATEST(cache_min_ver, %s), mod_usrid = %s "
                                " WHERE feature_cd = %s", (ver, username, feature_cd))
            cur.execute(
                "INSERT INTO ai_prompt (feature_cd, prompt_kd, prompt_ver, status, system_text, user_template, "
                "                       model_id, params_json, change_memo, cret_usrid, mod_usrid, active_dt) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                (feature_cd, prompt_kd, ver, status, system_text, user_template, model_id or None,
                 params_json or None, change_memo or None, username, username,
                 None if status != "ACTIVE" else _now()),
            )
            pid = cur.lastrowid
            conn.commit()
            return pid
        except Exception:
            conn.rollback()
            raise


def _now():
    from datetime import datetime
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def prompt_update_draft(prompt_id, system_text, user_template, model_id, params_json, change_memo,
                        username) -> int:
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "UPDATE ai_prompt SET system_text = %s, user_template = %s, model_id = %s, params_json = %s, "
            "       change_memo = %s, mod_usrid = %s "
            " WHERE prompt_id = %s AND status = 'DRAFT'",
            (system_text, user_template, model_id or None, params_json or None, change_memo or None,
             username, prompt_id),
        )
        return cur.rowcount


def prompt_set_status(prompt_id: int, action: str, username: str, raise_cache_ver: bool) -> dict:
    """activate: 같은 종류의 ACTIVE 를 RETIRED 로 내리고 이것을 ACTIVE / retire: RETIRED
    (일부 요청에만 적용하던 test·draft 동작은 2026-09-30 뺐다)"""
    p = prompt_one(prompt_id)
    if not p:
        raise ValueError("프롬프트를 찾을 수 없습니다.")
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        conn.begin()
        try:
            if action == "activate":
                # 사용중은 기능당 1개 — 예전 종류별(NAME/MINOR/DESC) 사용중 버전도 함께 종료
                cur.execute(
                    "UPDATE ai_prompt SET status = 'RETIRED', retired_dt = NOW(), mod_usrid = %s "
                    " WHERE feature_cd = %s AND status = 'ACTIVE' AND prompt_id <> %s",
                    (username, p["feature_cd"], prompt_id),
                )
                cur.execute(
                    "UPDATE ai_prompt SET status = 'ACTIVE', traffic_pct = 0, active_dt = NOW(), "
                    "       retired_dt = NULL, mod_usrid = %s WHERE prompt_id = %s",
                    (username, prompt_id),
                )
                if raise_cache_ver:
                    cur.execute(
                        "UPDATE ai_feature SET cache_min_ver = GREATEST(cache_min_ver, %s), mod_usrid = %s "
                        " WHERE feature_cd = %s",
                        (int(p["prompt_ver"]), username, p["feature_cd"]),
                    )
            elif action == "retire":
                cur.execute("UPDATE ai_prompt SET status = 'RETIRED', traffic_pct = 0, retired_dt = NOW(), "
                            "       mod_usrid = %s WHERE prompt_id = %s", (username, prompt_id))
            else:
                raise ValueError("알 수 없는 동작입니다.")
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    return {"prompt_id": prompt_id, "action": action}


def active_versions(feature_cd: str) -> dict:
    """{prompt_kd: {'ACTIVE': ver, 'count': n}}"""
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT prompt_kd, status, prompt_ver FROM ai_prompt WHERE feature_cd = %s",
                    (feature_cd,))
        out = {}
        for r in cur.fetchall() or []:
            d = out.setdefault(r["prompt_kd"], {"ACTIVE": None, "count": 0})
            d["count"] += 1
            if r["status"] == "ACTIVE":
                d["ACTIVE"] = r["prompt_ver"]
        return out


# ── 샘플 ───────────────────────────────────────────────

def sample_list(feature_cd: str) -> list:
    """기능의 샘플 전체. prompt_kd 는 샘플의 세부 종류(상품 다국어: NAME/MINOR/DESC)로 쓴다 —
    프롬프트는 기능당 하나라 한 목록으로 보여준다 (NAME → MINOR → DESC 순)."""
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT sample_id, feature_cd, prompt_kd, src_text, expect_json, memo, sort_no, use_yn "
                    "  FROM ai_prompt_sample WHERE feature_cd = %s "
                    " ORDER BY prompt_kd DESC, sort_no, sample_id LIMIT 300", (feature_cd,))
        return _rows(cur)


def sample_save(row: dict, username: str) -> int:
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        if row.get("sample_id"):
            cur.execute("UPDATE ai_prompt_sample SET src_text = %s, expect_json = %s, memo = %s, sort_no = %s, "
                        "       use_yn = %s WHERE sample_id = %s",
                        (row["src_text"], row.get("expect_json") or None, row.get("memo") or None,
                         int(row.get("sort_no") or 0), "N" if row.get("use_yn") == "N" else "Y",
                         int(row["sample_id"])))
            return int(row["sample_id"])
        cur.execute("INSERT INTO ai_prompt_sample (feature_cd, prompt_kd, src_text, expect_json, memo, sort_no, "
                    "                              use_yn, cret_usrid) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                    (row["feature_cd"], row["prompt_kd"], row["src_text"], row.get("expect_json") or None,
                     row.get("memo") or None, int(row.get("sort_no") or 0),
                     "N" if row.get("use_yn") == "N" else "Y", username))
        return cur.lastrowid


def sample_delete(sample_id: int) -> int:
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("DELETE FROM ai_prompt_sample WHERE sample_id = %s", (int(sample_id),))
        return cur.rowcount


# ── 엔진·모델 / 기능 ───────────────────────────────────

def model_list() -> list:
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT model_id, engine_cd, model_nm, in_price_1m, out_price_1m, cached_price_1m, "
                    "       extra_unit_kd, extra_unit_price, params_json, use_yn, memo, mod_usrid, mod_dt "
                    "  FROM ai_model ORDER BY engine_cd, model_id")
        return _rows(cur)


def model_save(r: dict, username: str):
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO ai_model (model_id, engine_cd, model_nm, in_price_1m, out_price_1m, cached_price_1m, "
            "                      extra_unit_kd, extra_unit_price, params_json, use_yn, memo, mod_usrid) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) "
            "ON DUPLICATE KEY UPDATE engine_cd = VALUES(engine_cd), model_nm = VALUES(model_nm), "
            "  in_price_1m = VALUES(in_price_1m), out_price_1m = VALUES(out_price_1m), "
            "  cached_price_1m = VALUES(cached_price_1m), extra_unit_kd = VALUES(extra_unit_kd), "
            "  extra_unit_price = VALUES(extra_unit_price), params_json = VALUES(params_json), "
            "  use_yn = VALUES(use_yn), memo = VALUES(memo), mod_usrid = VALUES(mod_usrid)",
            (r["model_id"], r["engine_cd"], r.get("model_nm") or None,
             float(r.get("in_price_1m") or 0), float(r.get("out_price_1m") or 0),
             None if r.get("cached_price_1m") in (None, "") else float(r["cached_price_1m"]),
             r.get("extra_unit_kd") or None,
             None if r.get("extra_unit_price") in (None, "") else float(r["extra_unit_price"]),
             r.get("params_json") or None, "N" if r.get("use_yn") == "N" else "Y",
             r.get("memo") or None, username),
        )


def feature_list() -> list:
    with ai_common_db.conn_ctx() as conn:
        rows = ai_common_db.select_features(conn.cursor(), "ORDER BY feature_cd")
        return [jsonable(r) for r in rows]


def feature_save(r: dict, username: str) -> int:
    """기존 기능 설정만 고친다 (새 기능 행은 기능 개발 때 스크립트로 추가)."""
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "UPDATE ai_feature SET feature_nm = %s, primary_model_id = %s, fallback_model_id = %s, "
            "       params_json = %s, allow_kd = %s, monthly_limit = %s, all_limit = %s, batch_size = %s, "
            "       cache_min_ver = %s, use_yn = %s, memo = %s, mod_usrid = %s "
            " WHERE feature_cd = %s",
            (r["feature_nm"], r["primary_model_id"], r.get("fallback_model_id") or None,
             r.get("params_json") or None, "NONE" if r.get("allow_kd") == "NONE" else "SHOP_AI",
             int(r.get("monthly_limit") if r.get("monthly_limit") not in (None, "") else 3000),
             None if r.get("all_limit") in (None, "") else int(r["all_limit"]),
             max(1, min(int(r.get("batch_size") or 40), 100)),
             int(r.get("cache_min_ver") or 0), "N" if r.get("use_yn") == "N" else "Y",
             r.get("memo") or None, username, r["feature_cd"]),
        )
        return cur.rowcount


# ── 예외 허용·차단 ─────────────────────────────────────

def grant_list() -> list:
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT grant_id, feature_cd, cc_id, h_id, s_id, shop_id, grant_kd, monthly_limit, "
                    "       fm_dt, to_dt, memo, cret_usrid, cret_dt, mod_usrid, mod_dt "
                    "  FROM ai_grant ORDER BY cc_id, h_id, s_id, shop_id LIMIT 1000")
        return _rows(cur)


def grant_save(r: dict, username: str) -> int:
    vals = (r.get("feature_cd") or "*", r["cc_id"].upper(), r["h_id"].upper(),
            (r.get("s_id") or "*").upper(), (r.get("shop_id") or "*").upper(),
            "DENY" if r.get("grant_kd") == "DENY" else "ALLOW",
            None if r.get("monthly_limit") in (None, "") else int(r["monthly_limit"]),
            r.get("fm_dt") or None, r.get("to_dt") or None, r.get("memo") or None)
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        if r.get("grant_id"):
            cur.execute("UPDATE ai_grant SET feature_cd = %s, cc_id = %s, h_id = %s, s_id = %s, shop_id = %s, "
                        "       grant_kd = %s, monthly_limit = %s, fm_dt = %s, to_dt = %s, memo = %s, "
                        "       mod_usrid = %s WHERE grant_id = %s", (*vals, username, int(r["grant_id"])))
            return int(r["grant_id"])
        cur.execute("INSERT INTO ai_grant (feature_cd, cc_id, h_id, s_id, shop_id, grant_kd, monthly_limit, "
                    "                      fm_dt, to_dt, memo, cret_usrid, mod_usrid) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)", (*vals, username, username))
        return cur.lastrowid


def grant_delete(grant_id: int) -> int:
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("DELETE FROM ai_grant WHERE grant_id = %s", (int(grant_id),))
        return cur.rowcount


# ── 수정 피드백 ────────────────────────────────────────

def feedback_list(feature_cd: str, review_st: str, limit: int = 300) -> list:
    where, params = "1 = 1", []
    if feature_cd:
        where += " AND feature_cd = %s"
        params.append(feature_cd)
    if review_st:
        where += " AND review_st = %s"
        params.append(review_st)
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT fb_id, fb_dt, feature_cd, sub_key, cc_id, h_id, s_id, shop_id, user_id, src_text, "
                    f"       ai_text, user_text, prompt_ver, model_id, review_st, review_usrid, review_dt "
                    f"  FROM ai_feedback WHERE {where} ORDER BY fb_id DESC LIMIT {min(int(limit), _ROW_LIMIT)}",
                    params)
        return _rows(cur)


def feedback_rows(fb_ids: list) -> list:
    if not fb_ids:
        return []
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT fb_id, feature_cd, sub_key, src_text, user_text FROM ai_feedback "
                    f" WHERE fb_id IN ({', '.join(['%s'] * len(fb_ids))})", [int(i) for i in fb_ids])
        return [dict(r) for r in cur.fetchall() or []]


def feedback_mark(fb_ids: list, review_st: str, username: str) -> int:
    if not fb_ids:
        return 0
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"UPDATE ai_feedback SET review_st = %s, review_usrid = %s, review_dt = NOW() "
                    f" WHERE fb_id IN ({', '.join(['%s'] * len(fb_ids))})",
                    [review_st, username, *[int(i) for i in fb_ids]])
        return cur.rowcount
