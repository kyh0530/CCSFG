"""
shop_money_rtv_db.py  –  시재금 현황 DB 모듈 (경영관리 > 시재금 현황)  [CCSFG 2026-10-22]

PB 원본: w_shop_money_rtv (ccBussiness_Etc.pbl) — 보이는 탭 3개 (탭4 '매장별 세부 발행 내역'은 PB 에서 숨김)
  탭1 '현금흐름'      라디오 일자별 d_shop_money_rtv_type1 / 합계 d_shop_money_rtv_type2 (h, s, shop, 시작, 끝)
  탭2 '시재금 현황'   d_shop_money_rtv (h, s, shop, 시작일) — PB 는 끝 날짜 칸을 숨기고 시작일 하루만 본다
  탭3 '시재금 보유액' d_shop_money_cret (h, s, b, shop, 'Y') — 매장별 시재금 보유액. 저장 save_keep (2026-10-23)
  '매장정보 검색'(sle_memo): 탭1·2 에서 매장 메모(shop.memo)에 글자가 들어간 줄만 — 화면에서 거른다(PB ue_filter)
  브랜드는 PB 에서 검사하지 않음(빈값 허용)

DB 부하 (CLAUDE.md §22):
  탭1·2 는 STT_BSN_MST·BSN_* 원장 + 입출금 — 매장 CASE 를 브랜드 매장 목록 IN(seek_shops), 브랜드가 비면 브랜드별로 나눠 조회.
  탭3 은 PB 가 SHOP 칸 100여 개를 읽지만 화면에 보이는 칸은 매장 ID·매장명·순서·시재금 보유액 4개
  → 같은 조건으로 그 칸만 읽는다(CLAUDE.md §22-1 '화면에 보이는 컬럼만'). SHOP 기본 키 (H, S, SHOP).
"""

import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db

FLOW_DW = {"day": "d_shop_money_rtv_type1", "sum": "d_shop_money_rtv_type2"}
DW_NOW = "d_shop_money_rtv"
DW_KEEP = "d_shop_money_cret"


def _by_brand(conn, dw: str, h_id: str, s_id: str, shop_id: str, extra: dict) -> list:
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
        if not ids:
            continue
        args = {"h_id": h_id, "s_id": sid, "shop_id": shop_id, **extra}
        rows += pbdw_db.retrieve(conn, dw, args, seek_shops=ids if shop_id == "ALL" else None)
    return rows


def fetch_flow(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, kind: str) -> dict:
    dw = FLOW_DW[kind]
    rows = _by_brand(conn, dw, h_id, s_id, shop_id, {"fm_dt": fm_dt, "to_dt": to_dt})
    return {"dw": dw, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}, "rows": rows}


def fetch_now(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str) -> dict:
    rows = _by_brand(conn, DW_NOW, h_id, s_id, shop_id, {"fm_dt": fm_dt})
    return {"dw": DW_NOW, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt}, "rows": rows}


def fetch_keep(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str) -> dict:
    """탭3 — d_shop_money_cret 의 WHERE 그대로, 보이는 칸만 (live_yn 인자는 PB 가 늘 'Y' → 조건 없음과 같음)"""
    sql = """
        SELECT h_id, s_id, shop_id, shop_nm, sort_no, shop_bs_amt
          FROM shop WITH(NOLOCK)
         WHERE h_id = ?
    """
    params = [h_id]
    if s_id:
        sql += " AND s_id = ?"
        params.append(s_id)
    if b_id:
        sql += " AND ISNULL(b_id, '') = ?"
        params.append(b_id)
    if shop_id and shop_id != "ALL":
        sql += " AND shop_id = ?"
        params.append(shop_id)
    cur = conn.cursor()
    cur.execute(sql, params)
    cols = [d[0].lower() for d in cur.description]
    rows = []
    for r in cur.fetchall():
        d = dict(zip(cols, r))
        v = d.get("shop_bs_amt")
        if v is not None:
            d["shop_bs_amt"] = int(v) if v == int(v) else float(v)
        rows.append(d)
    return {"dw": DW_KEEP, "args": {"h_id": h_id, "s_id": s_id, "b_id": b_id, "shop_id": shop_id, "live_yn": "Y"}, "rows": rows}


# ───────── 탭3 '시재금 보유액' 저장 — [2026-10-23 사용자 지시: S 결과 없이 저장 화면 진행] ─────────
# PB d_shop_money_cret: update 칸 = shop_bs_amt 하나, 키 (h_id, s_id, shop_id). PB 는 수정자(mod_usrid·mod_dt)를 남기지 않는다 → 그대로.
# 권한(PB ue_save): ccu_st 'A'·'P' 또는 dpte_admin_yn 'Y' — 라우터에서 검사.
_AMT_MAX = 99999999.99   # shop.shop_bs_amt decimal(10,2) (sys.columns)


def save_keep(conn: pyodbc.Connection, h_id: str, rows: list, scope_check=None) -> dict:
    """rows: [{s_id, shop_id, shop_nm?, shop_bs_amt}] — 한 트랜잭션"""
    upd = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            sid = str(r.get("s_id") or "").strip()
            shop = str(r.get("shop_id") or "").strip()
            label = f"{i}번째 줄({r.get('shop_nm') or shop})"
            if not (sid and shop):
                raise ValueError(f"{label} 매장 키가 없습니다. 다시 조회해 주세요.")
            if scope_check:
                scope_check(h_id, sid, shop)
            v = r.get("shop_bs_amt")
            if v is None or str(v).strip() == "":
                amt = 0.0                                   # PB initial="0"
            else:
                try:
                    amt = round(float(str(v).replace(",", "")), 2)
                except (TypeError, ValueError):
                    raise ValueError(f"{label} 시재금 보유액은 숫자만 입력할 수 있습니다. ('{v}')") from None
            if abs(amt) > _AMT_MAX:
                raise ValueError(f"{label} 시재금 보유액이 너무 큽니다. ('{v}')")
            cur.execute("UPDATE shop SET shop_bs_amt = ? WHERE h_id = ? AND s_id = ? AND shop_id = ?", amt, h_id, sid, shop)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd}
