"""
bsn_gd_pcost_cret_db.py  –  상품 이익률 분석 DB 모듈 (영업분석 > 상품 이익률 분석)  [CCSFG 2026-10-21]

PB 원본: w_bsn_gd_pcost_cret (ccBussiness_Etc.pbl) — 보이는 탭 3개 (탭4 '매장별 세부 발행 내역'은 PB 에서 숨김)
  탭1 '상품 이익률 분석/등록' d_bsn_gd_pcost_cret   — 상품별 판매 수량·매출·원가·이익·이익률
  탭2 '월별 이익률 분석'      d_bsn_gd_pcost_mm_rtv — 년-월별
  탭3 '요일별 이익률 분석'    d_bsn_gd_pcost_wd_rtv — 요일별
  인자 (h_id, s_id, shop_id, fm_dt, to_dt, gdmj_id, gdmr_id) — PB ue_retrieve 는 분류 변수를 선언만 하고 비운 채 넘김 → 분류 조건 없음(그대로)
PB SQL 그대로(pbdw), 화면은 PbGrid. 매장 CASE → 매장 목록 IN (STT_BSN_GD (SHOP_ID, BSN_DT) Seek, CLAUDE.md §23)

저장 (2026-10-23, 아래 save_pcost·apply_*):
  탭1 '표준 원가' 칸 편집 + 버튼 4개 — [상품원가](GOODS.gd_pcost UPDATE), [매출정산]·[선택 상품정산]·[레시피 상품정산](STT_BSN_GD.sbg_pcost 기간 UPDATE)
"""

import pyodbc

from common_db import shop_ids_for_seek
from pbdw import pbdw_db

DW = {1: "d_bsn_gd_pcost_cret", 2: "d_bsn_gd_pcost_mm_rtv", 3: "d_bsn_gd_pcost_wd_rtv"}


def fetch_tab(conn: pyodbc.Connection, tab: int, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    dw = DW[tab]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt,
            "gdmj_id": None, "gdmr_id": None}   # PB 그대로 (분류 조건 없음)
    ids = shop_ids_for_seek(conn, h_id, s_id, shop_id)
    rows = pbdw_db.retrieve(conn, dw, args, seek_shops=ids) if ids else []
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


# ───────── 탭1 버튼 4개 — [2026-10-23 사용자 지시: S 결과 없이 저장 화면 진행] ─────────
# PB tabpage_1 p_1~p_4 clicked 그대로. PB 는 이 버튼들에 권한 검사가 없다(창을 여는 계정이면 누구나) → 웹도 같고, 계정 범위(check_session_scope)만 본다.
# 브랜드 필수(PB f_msg(402)). 원가 칸은 STT_BSN_GD.SBG_PCOST decimal(10,2) 로 옮겨지므로 그 한도로 막는다(GOODS.GD_PCOST 는 decimal(20,2)).
# 매장 '전체': PB [매출정산]·[선택 상품정산]은 매장 조건이 CASE WHEN ISNULL(매장,'') = '' 라 'ALL' 이면 STT_BSN_GD.shop_id = 'ALL' 이 되어
#   바뀌는 줄이 없고, [레시피 상품정산]도 SHOP.SHOP_ID = 'ALL' 이라 없다 → 웹은 세 버튼에 매장 선택을 요구한다(라우터). 매장이 정해지면
#   CASE 는 'shop_id = 매장' 과 같으므로 그렇게 써서 STT_BSN_GD 를 (H, S, SHOP, BSN_DT) 로 찾게 한다(CLAUDE.md §22).
PCOST_MAX = 99999999.99


def _cost(label: str, v) -> float:
    if v is None or str(v).strip() == "":
        return 0.0                                    # PB: IF isnull(gd_pcost) Then gd_pcost = 0
    try:
        f = round(float(str(v).replace(",", "")), 2)
    except (TypeError, ValueError):
        raise ValueError(f"{label} 표준 원가는 숫자만 입력할 수 있습니다. ('{v}')") from None
    if abs(f) > PCOST_MAX:
        raise ValueError(f"{label} 표준 원가가 너무 큽니다. ('{v}') 99,999,999 까지 입력할 수 있습니다.")
    return f


def save_pcost(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, rows: list) -> dict:
    """[상품원가] p_1 — 고친 줄의 표준 원가를 GOODS 에 (키 h, s, 위 매장, gd_id). 매장 '전체'면 브랜드 공통 상품(shop_id 'ALL')
    — 조회의 표준 원가도 그 상품 값이다(d_bsn_gd_pcost_cret: goods.shop_id = :shop_id). PB 는 수정자를 남기지 않는다."""
    upd = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            gd = str(r.get("gd_id") or "").strip()
            label = f"{i}번째 줄({r.get('goods_gd_nm') or gd})"
            if not gd:
                raise ValueError(f"{label} 상품 ID 가 없습니다. 다시 조회해 주세요.")
            cur.execute("UPDATE goods SET gd_pcost = ? WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?",
                        _cost(label, r.get("gd_pcost")), h_id, s_id, shop_id, gd)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd}


def _run(conn, sql: str, params: list) -> dict:
    cur = conn.cursor()
    try:
        cur.execute(sql, params)
        n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": n}


def apply_sales(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str,
                gdmj_id: str, gdmr_id: str) -> dict:
    """[매출정산] p_2 — 저장된 상품 원가(GOODS.gd_pcost)를 기간 매출(STT_BSN_GD.sbg_pcost)에. 분류(중·소분류)로 좁힘(PB dw_gd_ts).
    PB SQL 그대로 — 지사 조건 ISNULL(shop.b_id,'') = CASE … THEN shop.b_id … 도 그대로(지사가 비어 있는 매장은 PB 에서도 바뀌지 않음)."""
    sql = """
        UPDATE stt_bsn_gd
           SET sbg_pcost = goods.gd_pcost
          FROM goods WITH(NOLOCK), goods_minor WITH(NOLOCK), shop WITH(NOLOCK)
         WHERE stt_bsn_gd.h_id = shop.h_id
           AND stt_bsn_gd.s_id = shop.s_id
           AND stt_bsn_gd.shop_id = shop.shop_id
           AND goods_minor.h_id = goods.h_id
           AND goods_minor.s_id = goods.s_id
           AND goods_minor.shop_id = goods.shop_id
           AND goods_minor.gdmr_id = goods.gdmr_id
           AND goods.h_id = stt_bsn_gd.h_id
           AND goods.s_id = stt_bsn_gd.s_id
           AND goods.shop_id = ?
           AND goods.gd_id = stt_bsn_gd.gd_id
           AND stt_bsn_gd.h_id = ?
           AND stt_bsn_gd.s_id = ?
           AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
           AND stt_bsn_gd.shop_id = ?
           AND shop.h_id = ? AND shop.s_id = ? AND shop.shop_id = ?   -- 위 조인과 같은 뜻, SHOP 을 키로 찾게(2026-10-23)
           AND ISNULL(shop.b_id, '') = (CASE WHEN ISNULL(?, '') = '' THEN shop.b_id ELSE ? END)
           AND goods_minor.gdmj_id = (CASE WHEN ISNULL(?, '') = '' THEN goods_minor.gdmj_id ELSE ? END)
           AND goods.gdmr_id = (CASE WHEN ISNULL(?, '') = '' THEN goods.gdmr_id ELSE ? END)
    """
    return _run(conn, sql, [shop_id, h_id, s_id, fm_dt, to_dt, shop_id, h_id, s_id, shop_id,
                            b_id, b_id, gdmj_id, gdmj_id, gdmr_id, gdmr_id])


def apply_one(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, gd_id: str, gd_pcost) -> dict:
    """[선택 상품정산] p_3 — 고른 줄의 표준 원가(표에 보이는 값, 저장 전이어도)를 그 상품의 기간 매출에"""
    if not str(gd_id or "").strip():
        raise ValueError("선택된 상품이 없습니다.")
    sql = """
        UPDATE stt_bsn_gd
           SET sbg_pcost = ?
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt BETWEEN ? AND ? AND gd_id = ?
    """
    return _run(conn, sql, [_cost("선택 상품", gd_pcost), h_id, s_id, shop_id, fm_dt, to_dt, gd_id])


def apply_recipe(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """[레시피 상품정산] p_4 — 레시피(GOODS_BOM 1번) 재료의 기간 매입 단가(SO_GOODS)로 상품 원가를 계산해 기간 매출에. PB SQL 그대로."""
    sql = """
        UPDATE STT_BSN_GD
           SET SBG_PCOST = MST.BASE_AMT
          FROM
        ( SELECT SHOP.H_ID, SHOP.S_ID, SHOP.SHOP_ID, GOODS.GD_ID, GOODS.GD_NM, GDE.BASE_AMT
            FROM SHOP WITH(NOLOCK) JOIN GOODS WITH(NOLOCK)
              ON SHOP.H_ID = GOODS.H_ID AND SHOP.S_ID = GOODS.S_ID AND SHOP.SHOP_ID = GOODS.SHOP_ID
            JOIN GOODS_BOM WITH(NOLOCK)
              ON GOODS.H_ID = GOODS_BOM.H_ID AND GOODS.S_ID = GOODS_BOM.S_ID AND GOODS.SHOP_ID = GOODS_BOM.SHOP_ID
             AND GOODS.GD_ID = GOODS_BOM.GD_ID AND GOODS_BOM.GDB_NO = 1
            JOIN
            ( SELECT GDB.H_ID, GDB.S_ID, GDB.SHOP_ID, GDB.GD_ID, GDB.GDB_NO, SUM(GDBE_AMT) AS GDBE_AMT, SUM(GDB.BASE_AMT) AS BASE_AMT
                FROM
                ( SELECT GDBE.H_ID, GDBE.S_ID, GDBE.SHOP_ID, GDBE.GD_ID, GDBE.GDB_NO, GDBE.GD_BOM_ID, GDBE.GDBE_QTY,
                         AVG(ISNULL(GDBE.GDBE_BASE_QTY, 1)) AS GDBE_BASE_QTY,
                         AVG(ISNULL(GDBE.GDBE_AMT, 1)) AS GDBE_AMT,
                         SUM(SOG_QTY) AS SOG_QTY,
                         SUM(SOG_REAL_AMT) AS SOG_REAL_AMT,
                         SUM(SOG_REAL_AMT) / SUM(SOG_QTY) AS SOG_AVG_AMT,
                         ISNULL((SUM(SOG_REAL_AMT) / SUM(SOG_QTY)) / AVG(ISNULL(GDBE.GDBE_BASE_QTY, 1)) * GDBE.GDBE_QTY, AVG(ISNULL(GDBE.GDBE_AMT, 1))) AS BASE_AMT
                    FROM GOODS_BOM_ENTRY AS GDBE WITH(NOLOCK)
                         LEFT OUTER JOIN SO_GOODS WITH(NOLOCK)
                      ON GDBE.H_ID = SO_GOODS.H_ID AND GDBE.S_ID = SO_GOODS.S_ID AND GDBE.SHOP_ID = SO_GOODS.SHOP_ID
                     AND GDBE.GD_BOM_ID = SO_GOODS.GD_ID AND SO_GOODS.LIVE_YN = 'Y'
                     AND SO_GOODS.SO_DT BETWEEN ? AND ?
                   WHERE GDBE.H_ID = ? AND GDBE.S_ID = ? AND GDBE.SHOP_ID = ?
                   GROUP BY GDBE.H_ID, GDBE.S_ID, GDBE.SHOP_ID, GDBE.GD_ID, GDBE.GDB_NO, GDBE.GD_BOM_ID, GDBE.GDBE_QTY) AS GDB
               GROUP BY GDB.H_ID, GDB.S_ID, GDB.SHOP_ID, GDB.GD_ID, GDB.GDB_NO) AS GDE
              ON GOODS_BOM.H_ID = GDE.H_ID AND GOODS_BOM.S_ID = GDE.S_ID AND GOODS_BOM.SHOP_ID = GDE.SHOP_ID
             AND GOODS_BOM.GD_ID = GDE.GD_ID AND GOODS_BOM.GDB_NO = GDE.GDB_NO
           WHERE SHOP.H_ID = ? AND SHOP.S_ID = ? AND SHOP.SHOP_ID = ?
           GROUP BY SHOP.H_ID, SHOP.S_ID, SHOP.SHOP_ID, GOODS.GD_ID, GOODS.GD_NM, GDE.BASE_AMT) AS MST
         WHERE MST.H_ID = STT_BSN_GD.H_ID
           AND MST.S_ID = STT_BSN_GD.S_ID
           AND MST.SHOP_ID = STT_BSN_GD.SHOP_ID
           AND MST.GD_ID = STT_BSN_GD.GD_ID
           AND STT_BSN_GD.BSN_DT BETWEEN ? AND ?
    """
    return _run(conn, sql, [fm_dt, to_dt, h_id, s_id, shop_id, h_id, s_id, shop_id, fm_dt, to_dt])
