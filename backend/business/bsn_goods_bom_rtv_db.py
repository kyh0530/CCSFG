"""
bsn_goods_bom_rtv_db.py  –  레시피 분석 DB 모듈 (영업분석 > 레시피 분석)

PB 원본: w_bsn_goods_bom_rtv (ccBussiness_Etc.pbl)
DataWindow (배치는 PB SRD 그대로 PbGrid 그룹 머리줄, SQL 은 아래 OVERRIDE — 2026-10-16 사용자 지시 '바르게 수정')
  탭1 '상품 - 재료내역' d_bsn_goods_bom_rtv_gd  : 상품별 판매 수량·총액, 레시피 재료별 투입량·투입 금액, 상품 이익·이익률
  탭2 '재료 - 상품내역' d_bsn_goods_bom_rtv_bom : 재료별로 그 재료를 쓰는 상품과 투입량·비율
  인자 (h_id, s_id, shop_id, ls_shop_id, fm_dt, to_dt)
PB ue_retrieve: 본사(403)·브랜드(402) 필수. SHOP.cc_stk_st 가 'S'·'C' 면 레시피 기준 매장(ls_shop_id) = 매장, 아니면 'ALL' — 그대로.

PB SQL 을 바로잡은 점 (결과가 PB 와 다름 — 매뉴얼 '예전 프로그램과 달라진 점'에 기재)
  ① 탭1: 판매 상품 GOODS.SHOP_ID = 매장 이면서 GOODS_BOM.SHOP_ID = 레시피 기준 매장(같은 GOODS.SHOP_ID 로 조인) →
     cc_stk_st 가 S·C 가 아닌 매장은 항상 0건. → 상품·레시피·분류는 레시피 기준 매장에서(탭2 와 같은 방식), 판매·구매는 고른 매장에서.
  ② 두 탭: 판매(STT_BSN_GD 일자별 행)와 구매(SO_GOODS 건별 행)를 같은 상품/재료에 동시에 LEFT JOIN → 판매 수량 × 구매 건수로 부풀어짐.
     → 판매는 상품별, 구매는 재료별로 먼저 합계를 낸 뒤 붙임. 둘 다 PK (H_ID, S_ID, SHOP_ID, 일자) Seek.
  ③ 원가 기준 통일: 기간 구매 수량이 있으면 구매 금액 ÷ 구매 수량, 없으면 재료 원가(GD_PCOST, 없으면 GD_PRS_UC).
     PB 는 '원가' 칸(구매가 없으면 0)과 투입 금액 계산(재료 원가)이 서로 달랐고, 구매 수량 합이 0 이면 0 으로 나누기 오류.
  ④ 탭2: 구매를 레시피 기준 매장('ALL' 이면 구매 없음)에서 찾던 것을 고른 매장 구매로 (탭1 과 같게).
  - 같은 재료가 한 상품 레시피에 여러 번(GDB_NO 여러 개) 같은 양으로 있으면 PB 처럼 한 줄로 묶음(GROUP BY 유지, 판매·구매는 MAX = 한 번).
  - 매장이 SHOP 에 없으면(매장 'ALL' 등) PB 처럼 0건 (SHOP 조인 대신 EXISTS).
"""

import pyodbc

from pbdw import pbdw_db

DW = {"gd": "d_bsn_goods_bom_rtv_gd", "bom": "d_bsn_goods_bom_rtv_bom"}

# 판매(상품별)·구매(재료별) 기간 합계 — 고른 매장
_SB = """(SELECT GD_ID, SUM(SBG_ODR_QTY) AS QTY, SUM(SBG_REAL_AMT) AS AMT
           FROM STT_BSN_GD WITH(NOLOCK)
          WHERE H_ID = :H_ID AND S_ID = :S_ID AND SHOP_ID = :SHOP_ID AND BSN_DT BETWEEN :FM_DT AND :TO_DT
          GROUP BY GD_ID)"""
_SO = """(SELECT GD_ID, SUM(SOG_QTY) AS QTY, SUM(SOG_REAL_AMT) AS AMT
           FROM SO_GOODS WITH(NOLOCK)
          WHERE H_ID = :H_ID AND S_ID = :S_ID AND SHOP_ID = :SHOP_ID AND SO_DT BETWEEN :FM_DT AND :TO_DT AND LIVE_YN = 'Y'
          GROUP BY GD_ID)"""
# 재료 단가: 구매가 있으면 평균 구매 단가, 없으면 재료 원가
_UC = """CROSS APPLY (SELECT CASE WHEN ISNULL(SO.QTY, 0) <> 0 THEN SO.AMT / SO.QTY
                             ELSE ISNULL(GDS.GD_PCOST, GDS.GD_PRS_UC) END AS UC) X"""
_BASE = "CASE WHEN ISNULL(E.GDBE_BASE_QTY, 1) = 0 THEN 1 ELSE ISNULL(E.GDBE_BASE_QTY, 1) END"
_SHOP_OK = "EXISTS (SELECT 1 FROM SHOP WITH(NOLOCK) WHERE H_ID = :H_ID AND S_ID = :S_ID AND SHOP_ID = :SHOP_ID)"

# 컬럼 순서 = SRD 컬럼 순서 (pbdw 는 순서로 매핑)
SQL_GD = f"""
SELECT G.GD_ID, G.GD_NM, G.SORT_NO, G.GD_UC, G.UNIT_ID, G.STK_ST,
       ISNULL(G.GD_PCOST, G.GD_PRS_UC) AS GD_PCOST, G.TRD_ID,
       GM.GDMR_ID, GM.GDMR_NM, GM.SORT_NO,
       E.GD_BOM_ID, GDS.GD_NM, ISNULL(GDS.UNIT_ID, 'EA') AS GDBE_UNIT_ID, E.SORT_NO, E.GDBE_QTY,
       MAX(ISNULL(SB.QTY, 0)) AS SBG_ODR_QTY, MAX(ISNULL(SB.AMT, 0)) AS SBG_REAL_AMT,
       MAX(ISNULL(SO.QTY, 0)) AS SOG_QTY, MAX(ISNULL(SO.AMT, 0)) AS SOG_AMT,
       MAX(X.UC) AS SOG_AVG_AMT,
       MAX(ISNULL(SB.QTY, 0)) * E.GDBE_QTY AS GDBE_SUM_QTY,
       MAX(ISNULL(SB.QTY, 0) * E.GDBE_QTY * X.UC / {_BASE}) AS GDBE_SUM_AMT
  FROM GOODS G WITH(NOLOCK)
  JOIN GOODS_BOM B WITH(NOLOCK)
    ON B.H_ID = G.H_ID AND B.S_ID = G.S_ID AND B.SHOP_ID = G.SHOP_ID AND B.GD_ID = G.GD_ID
  JOIN GOODS_BOM_ENTRY E WITH(NOLOCK)
    ON E.H_ID = B.H_ID AND E.S_ID = B.S_ID AND E.SHOP_ID = B.SHOP_ID AND E.GD_ID = B.GD_ID AND E.GDB_NO = B.GDB_NO
  JOIN GOODS GDS WITH(NOLOCK)
    ON GDS.H_ID = E.H_ID AND GDS.S_ID = E.S_ID AND GDS.SHOP_ID = E.SHOP_ID AND GDS.GD_ID = E.GD_BOM_ID
  JOIN GOODS_MINOR GM WITH(NOLOCK)
    ON GM.H_ID = G.H_ID AND GM.S_ID = G.S_ID AND GM.SHOP_ID = G.SHOP_ID AND GM.GDMR_ID = G.GDMR_ID
  LEFT JOIN {_SB} SB ON SB.GD_ID = G.GD_ID
  LEFT JOIN {_SO} SO ON SO.GD_ID = E.GD_BOM_ID
  {_UC}
 WHERE G.H_ID = :H_ID AND G.S_ID = :S_ID AND G.SHOP_ID = :LS_SHOP_ID
   AND ISNULL(G.GD_DP_SPC_YN, 'N') = 'N'
   AND {_SHOP_OK}
 GROUP BY G.GD_ID, G.GD_NM, G.SORT_NO, G.GD_UC, G.UNIT_ID, G.STK_ST, ISNULL(G.GD_PCOST, G.GD_PRS_UC), G.TRD_ID,
          GM.GDMR_ID, GM.GDMR_NM, GM.SORT_NO,
          E.GD_BOM_ID, GDS.GD_NM, ISNULL(GDS.UNIT_ID, 'EA'), E.SORT_NO, E.GDBE_QTY, E.GDBE_BASE_QTY
"""

SQL_BOM = f"""
SELECT E.GD_BOM_ID, GDS.GD_NM, ISNULL(E.UNIT_ID, 'EA') AS GDBE_UNIT_ID, E.SORT_NO, E.GDBE_QTY,
       G.GD_ID, G.GD_NM, G.SORT_NO, G.GD_UC, G.UNIT_ID, G.STK_ST,
       ISNULL(GDS.GD_PCOST, GDS.GD_PRS_UC) AS GD_PCOST, G.TRD_ID,
       GM.GDMR_ID, GM.GDMR_NM, GM.SORT_NO,
       MAX(ISNULL(SB.QTY, 0)) AS SBG_ODR_QTY, MAX(ISNULL(SB.AMT, 0)) AS SBG_REAL_AMT,
       MAX(ISNULL(SO.QTY, 0)) AS SOG_QTY, MAX(ISNULL(SO.AMT, 0)) AS SOG_AMT,
       MAX(X.UC) AS SOG_AVG_AMT,
       MAX(ISNULL(SB.QTY, 0)) * E.GDBE_QTY AS GDBE_SUM_QTY,
       MAX(ISNULL(SB.QTY, 0) * E.GDBE_QTY * X.UC / {_BASE}) AS GDBE_SUM_AMT
  FROM GOODS_BOM_ENTRY E WITH(NOLOCK)
  JOIN GOODS GDS WITH(NOLOCK)
    ON GDS.H_ID = E.H_ID AND GDS.S_ID = E.S_ID AND GDS.SHOP_ID = E.SHOP_ID AND GDS.GD_ID = E.GD_BOM_ID
  JOIN GOODS G WITH(NOLOCK)
    ON G.H_ID = E.H_ID AND G.S_ID = E.S_ID AND G.SHOP_ID = E.SHOP_ID AND G.GD_ID = E.GD_ID
  JOIN GOODS_MINOR GM WITH(NOLOCK)
    ON GM.H_ID = G.H_ID AND GM.S_ID = G.S_ID AND GM.SHOP_ID = G.SHOP_ID AND GM.GDMR_ID = G.GDMR_ID
  LEFT JOIN {_SB} SB ON SB.GD_ID = G.GD_ID
  LEFT JOIN {_SO} SO ON SO.GD_ID = E.GD_BOM_ID
  {_UC}
 WHERE E.H_ID = :H_ID AND E.S_ID = :S_ID AND E.SHOP_ID = :LS_SHOP_ID
   AND ISNULL(G.GD_DP_SPC_YN, 'N') = 'N'
   AND {_SHOP_OK}
 GROUP BY E.GD_BOM_ID, GDS.GD_NM, ISNULL(E.UNIT_ID, 'EA'), E.SORT_NO, E.GDBE_QTY, E.GDBE_BASE_QTY,
          G.GD_ID, G.GD_NM, G.SORT_NO, G.GD_UC, G.UNIT_ID, G.STK_ST, ISNULL(GDS.GD_PCOST, GDS.GD_PRS_UC), G.TRD_ID,
          GM.GDMR_ID, GM.GDMR_NM, GM.SORT_NO
"""

pbdw_db.OVERRIDE_SQL[DW["gd"]] = SQL_GD
pbdw_db.OVERRIDE_SQL[DW["bom"]] = SQL_BOM


def _bom_shop_id(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> str:
    """PB: select ISNULL(cc_stk_st,'N') from shop where h_id/s_id/shop_id → 'S'·'C' 면 매장, 아니면 'ALL'"""
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(cc_stk_st, 'N') FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?",
                h_id, s_id, shop_id)
    row = cur.fetchone()
    st = (row[0] or "N").strip() if row else "N"
    return shop_id if st in ("S", "C") else "ALL"


def fetch_list(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    dw = DW[kind]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "ls_shop_id": _bom_shop_id(conn, h_id, s_id, shop_id),
            "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, dw, args)
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}
