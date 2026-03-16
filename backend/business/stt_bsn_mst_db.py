"""
stt_bsn_mst_db.py  –  마감 매출 분석 DB 함수

PB 원본: d_stt_bsn_mst
- stt_bsn_mst ⟕ shop ⟕ subsidiary 조인
- conn 객체를 직접 받아 common_db.get_db() Depends 패턴과 연동
"""

import pyodbc
from typing import List, Dict, Any


def fetch_stt_bsn_mst(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    b_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> List[Dict[str, Any]]:
    """
    마감 매출 분석 조회

    PB의 d_stt_bsn_mst DataWindow SQL 변환:
    - 정렬: subsidiary.sort_no → shop.s_id → shop.sort_no → shop_id → bsn_dt
    """
    cur = conn.cursor()
    cur.execute(
        """
        SELECT
            m.SHOP_ID,
            m.BSN_DT,
            m.SB_STT_YN,
            m.SB_FM_CASH_AMT,
            m.SB_TO_CASH_AMT,
            m.SB_MOD_YN,
            m.SB_FM_DT,
            m.SB_TO_DT,
            m.SB_RTN_AMT,
            m.SB_AMT,
            m.SB_CCL_AMT,
            m.SB_GD_DST_AMT,
            m.SB_DST_AMT,
            m.SB_REAL_AMT,
            m.SB_VOS_AMT,
            m.SB_TAX_AMT,
            m.SB_TAXF_AMT,
            m.SB_TRD_AMT,
            m.SB_ENV_AMT,
            m.SB_SVC_CRG_AMT,
            m.SB_RCB_AMT,
            m.SB_CASH_AMT,
            m.SB_CRT_AMT,
            m.SB_VCR_AMT,
            m.SB_TICK_AMT,
            m.SB_PNT_AMT,
            m.SB_CS_PNT_AMT,
            m.SB_OLN_AMT,
            m.SB_CCL_CNT,
            m.SB_RTN_CNT,
            m.SB_ORD_CNT,
            m.SB_SHOP_CNT,
            m.SB_PKG_CNT,
            m.SB_DLR_CNT,
            m.SB_CASH_RCT_CNT,
            m.SB_EPSE_AMT,
            m.SB_TICK_IN_AMT,
            m.SB_CASH_RCT_AMT,
            m.SB_ETC_AMT,
            m.SB_IVT_AMT,
            m.SB_VST_CNT,
            m.SB_VST_1ST_CNT,
            m.SB_VST_2ND_CNT,
            m.SB_TB_TRV_PER,
            m.SB_DT,
            m.LIVE_YN,
            m.SB_VCR_IN_AMT,
            m.SB_MLT_AMT,
            ISNULL(m.SB_ETC_IN_AMT, 0) AS SB_ETC_IN_AMT,
            m.CRET_DT,
            sh.SHOP_NM,
            sh.S_ID
        FROM STT_BSN_MST m WITH(NOLOCK)
        INNER JOIN SHOP sh WITH(NOLOCK)
            ON m.H_ID = sh.H_ID
           AND m.S_ID = sh.S_ID
           AND m.SHOP_ID = sh.SHOP_ID
        INNER JOIN SUBSIDIARY sub WITH(NOLOCK)
            ON sub.H_ID = sh.H_ID
           AND sub.S_ID = sh.S_ID
        WHERE sh.H_ID = ?
          AND sh.S_ID    = CASE ISNULL(?, '') WHEN '' THEN sh.S_ID ELSE ? END
          AND ISNULL(sh.B_ID, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(sh.B_ID, '') ELSE ISNULL(?, '') END
          AND sh.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN sh.SHOP_ID ELSE ? END
          AND m.BSN_DT BETWEEN ? AND ?
        ORDER BY
            ISNULL(sub.SORT_NO, 0),
            sh.S_ID,
            ISNULL(sh.SORT_NO, 0),
            m.SHOP_ID,
            m.BSN_DT
        """,
        h_id,
        s_id, s_id,
        b_id, b_id,
        shop_id, shop_id,
        fm_dt, to_dt,
    )

    columns = [desc[0].lower() for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        item = {}
        for i, col_name in enumerate(columns):
            val = row[i]
            # datetime → ISO 문자열 변환
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            item[col_name] = val
        rows.append(item)

    return rows
