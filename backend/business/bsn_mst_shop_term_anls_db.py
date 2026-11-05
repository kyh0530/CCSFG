"""
bsn_mst_shop_term_anls_db.py  –  매장별 분석 DB 모듈 (매출분석 > 매장별 분석)

PB 원본: w_bsn_mst_shop_term_anls (ccBussiness.pbl) — 보이는 탭은 '일별순판매현황' 하나
         (탭2 자회사별 매출·탭3 매장별 시간대 매출은 PB 에서 숨김 → 전환 안 함)
DataWindow: d_bsn_mst_shop_term_anls — 교차표(행 영업일자 × 열 매장, 값 순매출 A·객수 B·객단가 C)
  · 순매출 = STT_BSN_MST.SB_VOS_AMT (공급가액) — PB 그대로
  · 객단가 = 순매출 / 객수 (객수 0 이면 1로 나눔) — PB SQL 그대로
  · lang 'JPN' 이면 매장명 = SHOP_IF_NM (없으면 SHOP_NM)
교차표 펼치기는 화면(BsnMstShopTermAnls.jsx)에서 한다. 여기서는 (매장, 일자) 행을 돌려준다.

DB 부하: STT_BSN_MST PK = (H_ID, S_ID, SHOP_ID, BSN_DT) → 브랜드 매장 목록으로 IN (common_db.build_shop_seek_filter)
"""

import pyodbc

from common_db import build_shop_seek_filter, rows_to_dicts


def fetch_shop_day(conn: pyodbc.Connection, h_id: str, s_id: str, fm_dt: str, to_dt: str, lang: str) -> list:
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, "ALL", "sbm.shop_id")
    shop_nm = "ISNULL(shop.shop_if_nm, shop.shop_nm)" if lang == "JPN" else "shop.shop_nm"
    cur = conn.cursor()
    cur.execute(f"""
        SELECT {shop_nm} AS shop_nm, sbm.shop_id, sbm.bsn_dt,
               sbm.sb_vos_amt, sbm.sb_vst_cnt,
               sbm.sb_vos_amt / CASE sbm.sb_vst_cnt WHEN 0 THEN 1 ELSE sbm.sb_vst_cnt END AS vst_amt
          FROM stt_bsn_mst sbm WITH(NOLOCK)
          JOIN shop WITH(NOLOCK)
            ON shop.h_id = sbm.h_id AND shop.s_id = sbm.s_id AND shop.shop_id = sbm.shop_id
         WHERE sbm.h_id = ? AND sbm.s_id = ? {frag}
           AND sbm.bsn_dt BETWEEN ? AND ?
         ORDER BY sbm.bsn_dt
    """, [h_id, s_id] + sp + [fm_dt, to_dt])
    return rows_to_dicts(cur)
