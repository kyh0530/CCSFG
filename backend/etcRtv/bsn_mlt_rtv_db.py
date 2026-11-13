"""
식권 사용 현황 - DB 함수 (영업분석 > 식권 사용 현황, PB w_bsn_mlt_rtv)
화면: frontend/src/BsnMltRtv.jsx · 라우터: bsn_mlt_rtv_router.py
탭1 '식권사용내역(상세)' d_bsn_mlt_gd_term · 탭2 '식권사용내역(집계)' d_bsn_mlt_term — [CCSFG 2026-11-13] PB 양식 SQL 그대로(pbdw) + PbReport
    인자 (h, s, b, shop, fm_dt, to_dt) PB ue_retrieve 그대로. PB 매장 CASE → 브랜드 매장 목록 IN, 브랜드 비면 브랜드별로(원장 Seek).
    식권 고르기(PB dw_ts, d_voucher_dddw_list (h, s, shop, 'N'))는 조회 뒤 화면에서 거름(PB ue_filter: 탭1 vcr_id · 탭2 bsn_crg_vcr_id)
탭3 '월 내역 합계' d_bsn_mlt_term_month (교차표, 천원 단위) — 아래 fetch_mlt_term_month (예전 그대로)
PB '내역' 탭(d_bsn_voucher_rtv)은 PB 에서도 숨긴 탭 → 옮기지 않음
"""
import pyodbc
from decimal import Decimal

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db

DW = {"gd_term": "d_bsn_mlt_gd_term", "term": "d_bsn_mlt_term"}
DW_VCR = "d_voucher_dddw_list"


def fetch_report(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, b_id: str, shop_id: str,
                 fm_dt: str, to_dt: str) -> dict:
    """kind: gd_term | term → {dw, args, rows} (PbReport 가 PB 묶음·합계 그대로 그림)"""
    dw = DW[kind]
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
        if not ids:
            continue
        args = {"h_id": h_id, "s_id": sid, "b_id": b_id or "", "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        rows += pbdw_db.retrieve(conn, dw, args, seek_shops=ids)
    return {"dw": dw, "args": {"h_id": h_id, "s_id": s_id, "b_id": b_id or "", "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt},
            "rows": rows, "nested": {}}


def fetch_vcr_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """식권 고르기 목록 (PB dw_ts → d_voucher_dddw_list, mlt_yn 'N') — 브랜드가 비면 브랜드별로 모아 이름 순"""
    out, seen = [], set()
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        for r in pbdw_db.retrieve(conn, DW_VCR, {"h_id": h_id, "s_id": sid, "shop_id": shop_id or "ALL", "mlt_yn": "N"}):
            vid = str(r.get("vcr_id") or "").strip()
            if vid and vid not in seen:
                seen.add(vid)
                out.append({"vcr_id": vid, "vcr_nm": str(r.get("vcr_nm") or "").strip(), "sort_no": r.get("sort_no")})
    return out



def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [desc[0].lower() for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def fetch_mlt_term_month(conn: pyodbc.Connection,
                         h_id: str, s_id: str, b_id: str, shop_id: str,
                         fm_dt: str, to_dt: str):
    """탭3: 월별 크로스탭 (d_bsn_mlt_term_month) - 천원단위
    최적화: ISNULL/CASE→동적 WHERE
    """
    s_id_cond = "AND SHOP.S_ID = ?" if s_id else ""
    b_id_cond = "AND SHOP.B_ID = ?" if b_id else ""

    sql = f"""
    SELECT
        SUBSIDIARY.S_NM,
        SHOP.SHOP_NM,
        SYS_NUMBER.NUM AS day_num,
        STT_BSN_MST.SB_MLT_AMT / 1000 AS sb_mlt_amt
    FROM SYS_NUMBER WITH(NOLOCK)
    JOIN SHOP WITH(NOLOCK)
        ON SHOP.H_ID = ?
        {s_id_cond}
        {b_id_cond}
        AND SHOP.LIVE_YN = 'Y'
    JOIN SUBSIDIARY WITH(NOLOCK)
        ON SHOP.H_ID = SUBSIDIARY.H_ID
        AND SHOP.S_ID = SUBSIDIARY.S_ID
    LEFT JOIN STT_BSN_MST WITH(NOLOCK)
        ON SHOP.H_ID = STT_BSN_MST.H_ID
        AND SHOP.S_ID = STT_BSN_MST.S_ID
        AND SHOP.SHOP_ID = STT_BSN_MST.SHOP_ID
        AND SYS_NUMBER.NUM = SUBSTRING(CAST(STT_BSN_MST.BSN_DT AS VARCHAR(10)), 4, 2)
        AND STT_BSN_MST.BSN_DT BETWEEN ? AND ?
    WHERE SYS_NUMBER.NUM BETWEEN '01' AND SUBSTRING(?, 9, 2)
    ORDER BY SUBSIDIARY.SORT_NO, SUBSIDIARY.S_NM,
             SHOP.S_ID, SHOP.SORT_NO, SHOP.SHOP_NM
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if b_id:
        params.append(b_id)
    params.extend([fm_dt, to_dt, to_dt])

    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_dicts(cur)
