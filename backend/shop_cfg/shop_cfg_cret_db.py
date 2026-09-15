"""
매장 옵션 설정 등록 - DB 함수

화면(ShopCfgCret) 한 건의 조회·저장·가져오기를 조립한다.
실제 저장 규칙은 cfg_store, 항목 정의와 검증은 cfg_schema 가 갖는다.
"""
import pyodbc

from shop_cfg import cfg_schema as S
from shop_cfg import cfg_store as C
from shop_cfg.cfg_accdt_db import (fetch_shop_one, fetch_token_state,
                                   rows_to_dicts)


def fetch_detail(conn: pyodbc.Connection, shop: dict, gid: str = "",
                 row_id: str = "") -> dict:
    """매장 한 곳의 매장본·배포본을 함께 읽어 화면에 필요한 것을 모두 돌려준다.

    - shop_form  : 지금 매장이 쓰고 있는 값 (매장본)
    - webcc_form : 내려보낼 값 (배포본). 없으면 매장본을 그대로 출발점으로 쓴다.
    - diff       : 두 값이 다른 항목만
    """
    accdt_id = shop["accdt_id"]

    shop_payloads, webcc_payloads = {}, {}
    for kind in S.kinds_of(gid):
        rec = C.load_kind(conn, accdt_id, kind, C.SRC_SHOP)
        if rec:
            shop_payloads[kind] = rec.get("payload") or {}
        rec = C.load_kind(conn, accdt_id, kind, C.SRC_WEBCC)
        if rec:
            webcc_payloads[kind] = rec.get("payload") or {}

    has_webcc = bool(webcc_payloads)
    meta = C.load_kinds_meta(conn, accdt_id)

    # 표로 다루는 설정(프린터·출력물 양식·화면 버튼)은 폼이 아니라 행 목록이다
    if S.mode_of(gid) == "grid":
        src = webcc_payloads if has_webcc else shop_payloads
        return {
            "shop": shop,
            "mode": "grid",
            "group": S.group(gid)["id"],
            "rows": C.rows_from_payloads(src, gid),
            "shop_rows": C.rows_from_payloads(shop_payloads, gid),
            "meta": meta,
            "token": fetch_token_state(conn, accdt_id),
            "has_shop_base": bool(shop_payloads),
            "has_webcc": has_webcc,
            "can_save": True,      # 표는 행 전체를 다시 쓰므로 기준본이 없어도 만들 수 있다
        }

    # 행을 골라 편집하는 그룹(POS별 설정)은 고를 목록을 함께 내려준다
    sel_rows = C.list_selectable_rows(webcc_payloads or shop_payloads, gid)
    if sel_rows and not row_id:
        row_id = sel_rows[0]["id"]

    shop_form = C.form_from_payloads(shop_payloads, gid, row_id)
    webcc_form = (C.form_from_payloads(webcc_payloads, gid, row_id)
                  if has_webcc else dict(shop_form))

    return {
        "mode": "form",
        "select_rows": sel_rows,
        "row_id": row_id,
        "shop": shop,
        "form": webcc_form,
        "shop_form": shop_form,
        "diff": C.diff_forms(shop_form, webcc_form, gid),
        "group": S.group(gid)["id"],
        "token": fetch_token_state(conn, accdt_id),
        # 잘못 만지면 매장 POS 가 안 도는 항목 — 저장 전에 한 번 더 확인한다
        "danger_keys": sorted(S.danger_keys(gid)),
        "meta": meta,
        "has_shop_base": bool(shop_payloads),
        "has_webcc": has_webcc,
        # base 가 하나도 없으면 완전한 행을 만들 수 없어 배포본을 만들지 못한다.
        # 화면은 이 값을 보고 "표준 템플릿에서 시작" 을 먼저 하도록 안내한다.
        "can_save": bool(shop_payloads or webcc_payloads),
    }


def save_rows(conn: pyodbc.Connection, shop: dict, rows: list,
              username: str, gid: str = "") -> dict:
    """표로 다루는 설정을 저장한다 (배포본, DRAFT).

    행 전체를 다시 쓴다. 표에 없는 컬럼은 검증 단계에서 원본을 살려 두었다.
    """
    clean = S.validate_rows(rows, gid)
    if gid.upper() == "COMPONENT":
        clean = C.renumber_component(clean)

    payloads = C.build_rows_payload(clean, gid)
    saved, unchanged = [], []
    for kind, body in payloads.items():
        r = C.save_kind(conn, shop, kind, body, username)
        (saved if r["changed"] else unchanged).append(kind)

    C.refresh_state(conn, shop)
    conn.commit()
    return {"saved": saved, "unchanged": unchanged, "rows": len(clean)}


def save_detail(conn: pyodbc.Connection, shop: dict, form: dict,
                username: str, gid: str = "", row_id: str = "") -> dict:
    """폼을 검증해 배포본으로 저장한다 (아직 내려가지는 않는다 = DRAFT).

    base(기존 배포본 → 매장본) 위에 편집분을 덮어 완전한 행을 만든다.
    이래야 매장에서 DELETE→INSERT 복원해도 컬럼이 날아가지 않는다.
    """
    values = S.validate(form, gid)

    base = C.base_payloads(conn, shop["accdt_id"], gid=gid)
    if not base:
        raise ValueError(
            "이 매장은 아직 기준이 될 설정이 없습니다. "
            "표준 템플릿에서 시작하거나 다른 매장 설정을 먼저 가져오세요."
        )

    payloads = C.build_payloads(values, base, gid, row_id)

    saved, unchanged = [], []
    for kind in S.kinds_of(gid):
        if kind not in payloads:
            continue
        r = C.save_kind(conn, shop, kind, payloads[kind], username)
        (saved if r["changed"] else unchanged).append(kind)

    C.refresh_state(conn, shop)
    conn.commit()
    return {"saved": saved, "unchanged": unchanged}


def publish_detail(conn: pyodbc.Connection, shop: dict, username: str,
                   gid: str = "") -> dict:
    """배포본을 READY 로 올려 매장이 받아갈 수 있게 한다."""
    n = C.publish(conn, shop["accdt_id"], list(S.kinds_of(gid)), username)
    state = C.refresh_state(conn, shop)
    conn.commit()
    return {"published": n, "cfg_seq": state["cfg_seq"]}


def preview_copy(conn: pyodbc.Connection, src_accdt_id: str = "",
                 tpl_id: str = "", gid: str = "") -> dict:
    """가져오기 미리보기. 저장하지 않고 폼만 돌려준다.

    매장 고유값(결제 대행사 식별자·매장비서 자격·장비 포트 등)은 빠진 상태다.
    """
    if tpl_id:
        result = C.load_template(conn, tpl_id, gid)
        label = "템플릿"
    else:
        result = C.copy_from_shop(conn, src_accdt_id, gid=gid)
        src = fetch_shop_one(conn, src_accdt_id)
        label = src.get("shop_nm") or src_accdt_id
    if not result["found"]:
        raise ValueError(f"{label}에 가져올 설정이 없습니다.")
    result["source_label"] = label
    if S.mode_of(gid) == "grid":
        rows = C.strip_grid_uncopyable(C.rows_from_payloads(result.get("payloads") or {}, gid), gid)
        if gid.upper() == "COMPONENT":
            rows = C.renumber_component(rows)
        result["mode"] = "grid"
        result["rows"] = rows
        result.pop("form", None)
        result["excluded"] = sorted(S.grid_copy_excluded(gid))
    else:
        result["mode"] = "form"
        result["excluded"] = sorted(S.copy_excluded_keys(gid))
    return result


def save_as_template(conn: pyodbc.Connection, accdt_id: str, tpl_id: str,
                     tpl_nm: str, bsn_type: str, username: str,
                     gid: str = "") -> dict:
    """이 매장의 설정을 표준 템플릿으로 저장한다.

    값을 손으로 적은 스크립트를 만들지 않고, 잘 돌아가는 실매장을 떠서
    템플릿으로 삼는다 (운영 DB 직접 INSERT 금지 원칙).
    """
    cur = conn.cursor()
    n = 0
    for kind in S.kinds_of(gid):
        rec = C.load_kind(conn, accdt_id, kind, C.SRC_WEBCC)
        if not rec:
            rec = C.load_kind(conn, accdt_id, kind, C.SRC_SHOP)
        if not rec:
            continue
        fmt, text, raw = C.pack(rec["payload"])
        cnt = C.row_count(rec["payload"])
        cur.execute(
            "SELECT 1 FROM SHOP_CFG_TPL WITH(NOLOCK) WHERE TPL_ID = ? AND BACKUP_KIND = ?",
            (tpl_id, kind),
        )
        if cur.fetchone():
            cur.execute(
                "UPDATE SHOP_CFG_TPL SET TPL_NM = ?, BSN_TYPE = ?, DATA_FMT = ?, "
                "       DATA_TEXT = ?, ROW_CNT = ?, TPL_VER = TPL_VER + 1, "
                "       LIVE_YN = 'Y', MOD_USRID = ?, MOD_DT = GETDATE() "
                " WHERE TPL_ID = ? AND BACKUP_KIND = ?",
                (tpl_nm, bsn_type, fmt, text, cnt, username, tpl_id, kind),
            )
        else:
            cur.execute(
                "INSERT INTO SHOP_CFG_TPL "
                "  (TPL_ID, BACKUP_KIND, TPL_NM, BSN_TYPE, DATA_FMT, DATA_TEXT, "
                "   ROW_CNT, LIVE_YN, CRET_USRID) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, 'Y', ?)",
                (tpl_id, kind, tpl_nm, bsn_type, fmt, text, cnt, username),
            )
        n += 1

    if not n:
        raise ValueError("이 매장에 템플릿으로 저장할 설정이 없습니다.")

    # 템플릿 머리행(_ROOT) 도 살려 목록에 보이게 한다
    cur.execute(
        "SELECT 1 FROM SHOP_CFG_TPL WITH(NOLOCK) WHERE TPL_ID = ? AND BACKUP_KIND = '_ROOT'",
        tpl_id,
    )
    if cur.fetchone():
        cur.execute(
            "UPDATE SHOP_CFG_TPL SET TPL_NM = ?, BSN_TYPE = ?, LIVE_YN = 'Y', "
            "       MOD_USRID = ?, MOD_DT = GETDATE() "
            " WHERE TPL_ID = ? AND BACKUP_KIND = '_ROOT'",
            (tpl_nm, bsn_type, username, tpl_id),
        )
    else:
        cur.execute(
            "INSERT INTO SHOP_CFG_TPL "
            "  (TPL_ID, BACKUP_KIND, TPL_NM, BSN_TYPE, DATA_FMT, DATA_TEXT, "
            "   ROW_CNT, SORT_NO, LIVE_YN, CRET_USRID) "
            "VALUES (?, '_ROOT', ?, ?, 'json', '{}', 0, 99, 'Y', ?)",
            (tpl_id, tpl_nm, bsn_type, username),
        )

    conn.commit()
    return {"kinds": n}


def fetch_log(conn: pyodbc.Connection, accdt_id: str, limit: int = 100) -> list:
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT TOP {int(limit)}
               LOG_SEQ, BACKUP_KIND, ACT_ST, CFG_VER, POS_ID, TOOL_VER,
               USRID, MSG, REG_DT
          FROM SHOP_CFG_LOG WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID = ?
         ORDER BY LOG_SEQ DESC
        """,
        accdt_id,
    )
    return rows_to_dicts(cur)
