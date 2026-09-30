"""AI 공통 기반 - MariaDB 공통 DB (webcc_ai) 연결과 공통 테이블 CRUD

테이블 정의: db_scripts/ai_common_mariadb_create.sql

· 연결은 요청마다 짧게 열고 닫는다 (같은 서버 localhost 라 비용이 작다). autocommit.
· pymysql 은 함수 안에서 import 한다 — 패키지가 없어도 webCC 는 기동하고 AI 기능만 막힌다.
· MariaDB(InnoDB) 는 읽기가 쓰기를 막지 않는다(MVCC) → SQL Server 의 WITH(NOLOCK) 규칙은 해당 없음.
· 설정 테이블(ai_feature / ai_model / ai_prompt)은 60초 메모리 캐시. 관리 화면에서 바꾸면 invalidate_config().
"""
import json
import os
import threading
import time
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal

from ai.core import ai_config


class AiDbError(RuntimeError):
    """AI 공통 DB 설정 없음 / 패키지 없음 / 접속 실패."""


# ── 연결 ─────────────────────────────────────────────

def connect():
    if not ai_config.mariadb_configured():
        raise AiDbError("AI 공통 DB 설정이 없습니다 (.env WEBCC_AI_DB_PASSWORD).")
    try:
        import pymysql
        from pymysql.cursors import DictCursor
    except ImportError as e:
        raise AiDbError("PyMySQL 패키지가 설치되지 않았습니다 (requirements_ai.txt).") from e
    p = ai_config.mariadb_params()
    try:
        return pymysql.connect(
            host=p["host"], port=p["port"], user=p["user"], password=p["password"],
            database=p["database"], charset="utf8mb4", cursorclass=DictCursor,
            connect_timeout=3, read_timeout=10, write_timeout=10, autocommit=True,
        )
    except Exception as e:
        raise AiDbError(f"AI 공통 DB 접속 실패: {type(e).__name__}") from e


@contextmanager
def conn_ctx():
    """pymysql 오류(테이블 없음·타임아웃 등)는 AiDbError 로 바꿔 올린다 → 라우터가 503 안내."""
    conn = connect()
    try:
        yield conn
    except Exception as e:
        if type(e).__module__.startswith("pymysql"):
            raise AiDbError(f"AI 공통 DB 오류: {type(e).__name__} {str(e)[:200]}") from e
        raise
    finally:
        try:
            conn.close()
        except Exception:
            pass


def jsonable(row: dict) -> dict:
    """DictCursor 행 → JSON 직렬화 가능한 dict (datetime → isoformat, Decimal → 숫자)."""
    out = {}
    for k, v in (row or {}).items():
        if isinstance(v, (datetime, date)):
            v = v.isoformat()
        elif isinstance(v, Decimal):
            v = int(v) if v == int(v) else float(v)
        out[k] = v
    return out


def parse_json(text, default=None):
    if not text:
        return {} if default is None else default
    try:
        v = json.loads(text)
        return v if isinstance(v, dict) else ({} if default is None else default)
    except (TypeError, ValueError):
        return {} if default is None else default


# ── 설정 캐시 (ai_feature / ai_model / ai_prompt) ─────
_CFG_TTL = 60
_cfg_lock = threading.Lock()
_cfg_cache: dict = {}   # key → (expire_ts, value)


def _cached(key, loader):
    now = time.time()
    with _cfg_lock:
        hit = _cfg_cache.get(key)
        if hit and hit[0] > now:
            return hit[1]
    value = loader()
    with _cfg_lock:
        _cfg_cache[key] = (now + _CFG_TTL, value)
    return value


def invalidate_config():
    """관리 화면에서 기능·모델·프롬프트를 바꾼 뒤 호출 — 60초를 기다리지 않게."""
    with _cfg_lock:
        _cfg_cache.clear()


_FEATURE_COLS = ("feature_cd, feature_nm, primary_model_id, fallback_model_id, params_json, "
                 "allow_kd, quota_unit, monthly_limit, all_limit, batch_size, cache_min_ver, use_yn, "
                 "memo, mod_usrid, mod_dt")


def select_features(cur, where: str = "", params=()):
    """ai_feature 조회. quota_period 컬럼(2026-09-30 추가, ai_common_mariadb_alter_trial.sql)이
    아직 없는 DB 에서도 동작하도록 없으면(1054) 'MONTH' 로 간주해 다시 읽는다."""
    try:
        cur.execute(f"SELECT {_FEATURE_COLS}, quota_period FROM ai_feature {where}", params)
        return cur.fetchall() or []
    except Exception as e:
        if not (getattr(e, "args", None) and e.args[0] == 1054):
            raise
        cur.execute(f"SELECT {_FEATURE_COLS}, 'MONTH' AS quota_period FROM ai_feature {where}", params)
        return cur.fetchall() or []


def get_feature(feature_cd: str, required: bool = True):
    """기능 설정. 없으면 AiDbError (required=False 면 None — 무료 체험 행처럼 없어도 되는 설정)."""
    def load():
        with conn_ctx() as conn:
            rows = select_features(conn.cursor(), "WHERE feature_cd = %s", (feature_cd,))
            return rows[0] if rows else None
    row = _cached(("feature", feature_cd), load)
    if not row:
        if not required:
            return None
        raise AiDbError(f"AI 기능 설정이 없습니다: {feature_cd}")
    f = dict(row)
    f["params"] = parse_json(f.get("params_json"))
    f["batch_size"] = max(1, min(int(f.get("batch_size") or 40), 100))
    f["quota_period"] = (f.get("quota_period") or "MONTH").upper()
    f["quota_unit"] = (f.get("quota_unit") or "ITEM").upper()
    return f


def get_model(model_id: str):
    def load():
        with conn_ctx() as conn:
            cur = conn.cursor()
            cur.execute(
                "SELECT model_id, engine_cd, model_nm, in_price_1m, out_price_1m, cached_price_1m, "
                "       extra_unit_kd, extra_unit_price, params_json, use_yn "
                "  FROM ai_model WHERE model_id = %s",
                (model_id,),
            )
            return cur.fetchone()
    row = _cached(("model", model_id), load)
    if not row:
        return None
    m = dict(row)
    m["params"] = parse_json(m.get("params_json"))
    return m


def list_live_prompts(feature_cd: str, prompt_kd: str) -> list:
    """사용중(ACTIVE) 프롬프트 (요청마다 쓰는 것만)."""
    def load():
        with conn_ctx() as conn:
            cur = conn.cursor()
            cur.execute(
                "SELECT prompt_id, feature_cd, prompt_kd, prompt_ver, status, system_text, user_template, "
                "       model_id, params_json "
                "  FROM ai_prompt "
                " WHERE feature_cd = %s AND prompt_kd = %s AND status = 'ACTIVE' "
                " ORDER BY prompt_ver DESC",
                (feature_cd, prompt_kd),
            )
            return cur.fetchall() or []
    return [dict(r) for r in _cached(("prompts", feature_cd, prompt_kd), load)]


# ── 예외 허용·차단 (ai_grant) ─────────────────────────

def find_grants(feature_cd: str, cc_id: str, h_id: str, s_id: str, shop_id: str) -> list:
    """이 매장에 걸리는 예외 행. 구체적인 것(매장 > 브랜드 > 본사)이 앞."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT grant_id, feature_cd, s_id, shop_id, grant_kd, monthly_limit "
            "  FROM ai_grant "
            " WHERE feature_cd IN (%s, '*') AND cc_id = %s AND h_id = %s "
            "   AND s_id IN (%s, '*') AND shop_id IN (%s, '*') "
            "   AND (fm_dt IS NULL OR fm_dt <= CURDATE()) "
            "   AND (to_dt IS NULL OR to_dt >= CURDATE()) "
            " ORDER BY (shop_id <> '*') DESC, (s_id <> '*') DESC, (feature_cd <> '*') DESC, grant_id DESC",
            (feature_cd, cc_id, h_id, s_id, shop_id),
        )
        return cur.fetchall() or []


# ── 월 한도 (ai_usage_month) ──────────────────────────
_PK_WHERE = ("yyyymm = %s AND feature_cd = %s AND cc_id = %s "
             "AND h_id = %s AND s_id = %s AND shop_id = %s")


def get_used(key: tuple) -> int:
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT used_cnt FROM ai_usage_month WHERE {_PK_WHERE}", key)
        row = cur.fetchone()
        return int(row["used_cnt"]) if row else 0


def reserve_quota(key: tuple, n: int, limit: int) -> int:
    """한도 안에서 n 건을 원자적으로 예약하고 실제 예약된 건수를 돌려준다 (0 ~ n).

    동시 요청이 겹쳐도 한도를 넘지 않게 조건부 UPDATE 로 잡는다.
    남은 한도가 n 보다 적으면 남은 만큼만 예약한다. limit < 0 이면 무제한.
    """
    if n <= 0:
        return 0
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT IGNORE INTO ai_usage_month (yyyymm, feature_cd, cc_id, h_id, s_id, shop_id, used_cnt) "
            "VALUES (%s, %s, %s, %s, %s, %s, 0)",
            key,
        )
        if limit < 0:
            cur.execute(f"UPDATE ai_usage_month SET used_cnt = used_cnt + %s WHERE {_PK_WHERE}",
                        (n, *key))
            return n
        want = n
        for _ in range(3):
            cur.execute(
                f"UPDATE ai_usage_month SET used_cnt = used_cnt + %s "
                f" WHERE {_PK_WHERE} AND used_cnt + %s <= %s",
                (want, *key, want, limit),
            )
            if cur.rowcount == 1:
                return want
            cur.execute(f"SELECT used_cnt FROM ai_usage_month WHERE {_PK_WHERE}", key)
            row = cur.fetchone()
            avail = limit - (int(row["used_cnt"]) if row else 0)
            if avail <= 0:
                return 0
            want = min(want, avail)
        return 0


def refund_quota(key: tuple, n: int):
    """예약했지만 AI 로 번역하지 않은 만큼 돌려준다."""
    if n <= 0:
        return
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            f"UPDATE ai_usage_month SET used_cnt = GREATEST(used_cnt - %s, 0) WHERE {_PK_WHERE}",
            (n, *key),
        )


# ── 금액 한도 (quota_unit = AMT, 2026-09-30) ──────────
#   AI 호출 요금(토큰 × 모델 단가, 원 환산)을 ai_usage_month.used_amt 에 쌓는다.
#   호출 전에는 남은 금액이 있는지만 보고(요금은 호출이 끝나야 안다), 호출 뒤 실제 요금을 더한다.
#   → 마지막 요청 1건만큼 한도를 조금 넘을 수 있다 (40개 묶음 1회 ≈ 2~15원).
#   used_amt 컬럼은 db_scripts/ai_quota_amount_alter.sql 로 추가한다.

def get_used_amt(key: tuple) -> float:
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT used_amt FROM ai_usage_month WHERE {_PK_WHERE}", key)
        row = cur.fetchone()
        return float(row["used_amt"] or 0) if row else 0.0


def charge_amount(key: tuple, amt: float):
    """AI 호출 요금(원)을 더한다."""
    if amt <= 0:
        return
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT IGNORE INTO ai_usage_month (yyyymm, feature_cd, cc_id, h_id, s_id, shop_id, used_cnt, used_amt) "
            "VALUES (%s, %s, %s, %s, %s, %s, 0, 0)",
            key,
        )
        cur.execute(f"UPDATE ai_usage_month SET used_amt = used_amt + %s WHERE {_PK_WHERE}",
                    (round(amt, 4), *key))


# ── 사용량 기록 (ai_usage_log) ─────────────────────────
_LOG_COLS = (
    "yyyymm", "feature_cd", "prompt_kd", "cc_id", "h_id", "s_id", "shop_id", "shop_nm", "p_id",
    "user_id", "client_kd", "engine_cd", "model_id", "fallback_yn", "prompt_id", "prompt_ver",
    "req_cnt", "cache_hit_cnt", "ai_cnt", "skip_cnt", "fail_cnt", "retry_cnt", "upd_cnt",
    "in_tokens", "out_tokens", "cached_tokens", "extra_units", "cost_usd", "latency_ms",
    "result_st", "err_msg", "req_id", "meta_json",
)
_fallback_lock = threading.Lock()


def insert_usage_log(row: dict) -> bool:
    """사용량 기록. MariaDB 에 못 쓰면 backend/logs/ai_usage_fallback.jsonl 에 대신 적는다.

    기록 실패가 사용자 작업(번역 반영)을 실패로 만들면 안 되므로 예외를 올리지 않는다.
    반환: MariaDB 에 기록됐으면 True.
    """
    data = {c: row.get(c) for c in _LOG_COLS}
    if isinstance(data.get("meta_json"), (dict, list)):
        data["meta_json"] = json.dumps(data["meta_json"], ensure_ascii=False)
    if data.get("err_msg"):
        data["err_msg"] = str(data["err_msg"])[:1000]
    for k in ("shop_nm",):
        if data.get(k):
            data[k] = str(data[k])[:100]
    try:
        with conn_ctx() as conn:
            cur = conn.cursor()
            cur.execute(
                f"INSERT INTO ai_usage_log ({', '.join(_LOG_COLS)}) "
                f"VALUES ({', '.join(['%s'] * len(_LOG_COLS))})",
                tuple(data[c] for c in _LOG_COLS),
            )
        return True
    except Exception as e:
        try:
            path = ai_config.fallback_log_path()
            os.makedirs(os.path.dirname(path), exist_ok=True)
            data["_logged_at"] = datetime.now().isoformat(timespec="seconds")
            data["_error"] = f"{type(e).__name__}: {e}"[:300]
            line = json.dumps({k: (float(v) if isinstance(v, Decimal) else v) for k, v in data.items()},
                              ensure_ascii=False, default=str)
            with _fallback_lock, open(path, "a", encoding="utf-8") as fp:
                fp.write(line + "\n")
        except Exception:
            pass
        return False
