"""
bsn_mst_hq_rtv_db.py  –  실시간 매장별 조회 DB 함수
- 탭1: 매장별 매출 (bsn_mst GROUP BY shop)
- 탭2: 지사별 매출 (bsn_mst GROUP BY branch)
- 탭3: 상품 합산 조회 (bsn_gd JOIN goods)
  - merge_kiosk_opt=True: 키오스크 [기본품목+옵션조합] 판매를 GOODS_KIOSK_OPT_MAP
    매핑 규칙으로 목표 완결형 단품코드에 재매핑해서 집계 (goods_kiosk_opt_map_db 참고)
"""

import pyodbc
from decimal import Decimal

from master_data.goods_kiosk_opt_map_db import fetch_map_dict_for_report


def _convert_value(val):
    """datetime → isoformat, Decimal → int/float 변환 (JSON 직렬화 안전)"""
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_list(cur):
    """cursor 결과를 딕셔너리 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [
        {col: _convert_value(row[i]) for i, col in enumerate(columns)}
        for row in rows
    ]


# ──────────────────────────────────────────────
# 탭1: 매장별 매출
# ──────────────────────────────────────────────
def fetch_shop_list(conn: pyodbc.Connection,
                    h_id: str, s_id: str, b_id: str,
                    shop_id: str, bsn_dt: str) -> list:
    """매장별 매출 현황 조회"""

    sql = """
        SELECT  SBD.s_nm   AS sbd_s_nm,
                SBD.sort_no AS sbd_sort_no,
                sbm.h_id   AS sbm_h_id,
                sbm.s_id   AS sbm_s_id,
                sbm.shop_id AS sbm_shop_id,
                shop.SORT_NO AS shop_sort_no,
                shop.shop_nm AS shop_shop_nm,
                ISNULL(shop.memo, '') AS shop_memo,

                count(distinct sbm.bsn_dt) AS day_cnt,
                Min(sbm.b_CRG_dt)          AS day_min,
                Max(sbm.B_CRG_DT)          AS day_max,

                SUM(sbm.B_rtn_amt)      AS sb_rtn_amt,
                SUM(sbm.B_amt)          AS sb_amt,
                SUM(sbm.B_ccl_amt)      AS sb_ccl_amt,
                SUM(sbm.B_gd_dst_amt)   AS sb_gd_dst_amt,
                SUM(sbm.B_dst_amt)      AS sb_dst_amt,
                SUM(sbm.B_real_amt)     AS sb_real_amt,
                SUM(sbm.B_vos_amt)      AS sb_vos_amt,
                SUM(sbm.B_tax_amt)      AS sb_tax_amt,
                SUM(sbm.B_taxf_amt)     AS sb_taxf_amt,
                SUM(sbm.B_trd_amt)      AS sb_trd_amt,
                SUM(sbm.B_env_amt)      AS sb_env_amt,
                SUM(sbm.B_svc_crg_amt)  AS sb_svc_crg_amt,
                SUM(sbm.B_rcb_amt)      AS sb_rcb_amt,
                SUM(sbm.B_cash_amt)     AS sb_cash_amt,
                SUM(sbm.B_crt_amt)      AS sb_crt_amt,
                SUM(sbm.B_vcr_amt)      AS sb_vcr_amt,
                SUM(sbm.B_tick_amt)     AS sb_tick_amt,
                SUM(sbm.B_pnt_amt)      AS sb_pnt_amt,
                SUM(sbm.B_oln_amt)      AS sb_oln_amt,
                SUM(sbm.B_cash_rct_amt) AS sb_cash_rct_amt,
                SUM(sbm.B_etc_amt)      AS sb_etc_amt,
                SUM(sbm.B_ivt_amt)      AS sb_ivt_amt,
                SUM(sbm.B_vst_cnt)      AS sb_vst_cnt,
                0 AS sbc_real_amt,
                0 AS sb_mlt_amt,
                0 AS sb_etc_in_amt,
                0 AS sb_to_cash_amt,
                SUM(CASE WHEN sbm.live_yn = 'N'
                              OR ISNULL(sbm.B_CRG_CHG_YN,'N') = 'Y'
                         THEN 0 ELSE 1 END) AS sb_ord_cnt

        FROM bsn_mst AS sbm WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON sbm.h_id = shop.h_id
           AND sbm.s_id = shop.s_id
           AND sbm.shop_id = shop.shop_id
        JOIN subsidiary AS SBD WITH(NOLOCK)
            ON shop.h_id = SBD.h_id
           AND shop.s_id = SBD.s_id
        WHERE shop.live_yn = 'Y'
          AND sbm.h_id = ?
          AND sbm.s_id = CASE ISNULL(?, '') WHEN '' THEN sbm.s_id ELSE ? END
          AND ISNULL(shop.B_ID, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(shop.B_ID, '') ELSE ? END
          AND ISNULL(shop.shop_id, '') = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN ISNULL(shop.shop_id, '') ELSE ? END
          AND sbm.bsn_dt = ?

        GROUP BY SBD.s_nm, SBD.sort_no,
                 sbm.h_id, sbm.s_id, sbm.shop_id,
                 shop.SORT_NO, shop.shop_nm, ISNULL(shop.memo, '')

        ORDER BY SBD.sort_no, SBD.s_nm, shop.SORT_NO, shop.shop_nm
    """

    cur = conn.cursor()
    cur.execute(sql, (
        h_id,
        s_id, s_id,       # CASE WHEN 2번 바인딩
        b_id, b_id,       # CASE WHEN 2번 바인딩
        shop_id, shop_id, # CASE WHEN 2번 바인딩
        bsn_dt,
    ))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭2: 지사별 매출
# ──────────────────────────────────────────────
def fetch_branch_list(conn: pyodbc.Connection,
                      h_id: str, s_id: str, b_id: str,
                      shop_id: str, bsn_dt: str) -> list:
    """지사별 매출 현황 조회"""

    sql = """
        SELECT  SBD.s_nm    AS sbd_s_nm,
                SBD.sort_no AS sbd_sort_no,
                sbm.h_id    AS sbm_h_id,
                sbm.s_id    AS sbm_s_id,
                ISNULL(branch.b_nm, '(미지정)') AS branch_b_nm,
                ISNULL(branch.sort_no, 9999) AS branch_sort_no,

                count(distinct sbm.bsn_dt) AS day_cnt,
                Min(sbm.b_CRG_dt)          AS day_min,
                Max(sbm.B_CRG_DT)          AS day_max,

                SUM(sbm.B_rtn_amt)      AS sb_rtn_amt,
                SUM(sbm.B_amt)          AS sb_amt,
                SUM(sbm.B_ccl_amt)      AS sb_ccl_amt,
                SUM(sbm.B_gd_dst_amt)   AS sb_gd_dst_amt,
                SUM(sbm.B_dst_amt)      AS sb_dst_amt,
                SUM(sbm.B_real_amt)     AS sb_real_amt,
                SUM(sbm.B_vos_amt)      AS sb_vos_amt,
                SUM(sbm.B_tax_amt)      AS sb_tax_amt,
                SUM(sbm.B_taxf_amt)     AS sb_taxf_amt,
                SUM(sbm.B_trd_amt)      AS sb_trd_amt,
                SUM(sbm.B_env_amt)      AS sb_env_amt,
                SUM(sbm.B_svc_crg_amt)  AS sb_svc_crg_amt,
                SUM(sbm.B_rcb_amt)      AS sb_rcb_amt,
                SUM(sbm.B_cash_amt)     AS sb_cash_amt,
                SUM(sbm.B_crt_amt)      AS sb_crt_amt,
                SUM(sbm.B_vcr_amt)      AS sb_vcr_amt,
                SUM(sbm.B_tick_amt)     AS sb_tick_amt,
                SUM(sbm.B_pnt_amt)      AS sb_pnt_amt,
                SUM(sbm.B_oln_amt)      AS sb_oln_amt,
                SUM(sbm.B_cash_rct_amt) AS sb_cash_rct_amt,
                SUM(sbm.B_etc_amt)      AS sb_etc_amt,
                SUM(sbm.B_ivt_amt)      AS sb_ivt_amt,
                SUM(sbm.B_vst_cnt)      AS sb_vst_cnt,
                0 AS sbc_real_amt,
                0 AS sb_mlt_amt,
                0 AS sb_etc_in_amt,
                0 AS sb_to_cash_amt

        FROM bsn_mst AS sbm WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON sbm.h_id = shop.h_id
           AND sbm.s_id = shop.s_id
           AND sbm.shop_id = shop.shop_id
        JOIN subsidiary AS SBD WITH(NOLOCK)
            ON shop.h_id = SBD.h_id
           AND shop.s_id = SBD.s_id
        LEFT OUTER JOIN branch WITH(NOLOCK)
            ON shop.h_id = branch.h_id
           AND shop.s_id = branch.s_id
           AND shop.b_id = branch.b_id
        WHERE shop.live_yn = 'Y'
          AND sbm.h_id = ?
          AND sbm.s_id = CASE ISNULL(?, '') WHEN '' THEN sbm.s_id ELSE ? END
          AND ISNULL(shop.B_ID, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(shop.B_ID, '') ELSE ? END
          AND ISNULL(shop.shop_id, '') = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN ISNULL(shop.shop_id, '') ELSE ? END
          AND sbm.bsn_dt = ?

        GROUP BY SBD.s_nm, SBD.sort_no,
                 sbm.h_id, sbm.s_id,
                 ISNULL(branch.b_nm, '(미지정)'), ISNULL(branch.sort_no, 9999)

        ORDER BY SBD.sort_no, SBD.s_nm, ISNULL(branch.sort_no, 9999), ISNULL(branch.b_nm, '(미지정)')
    """

    cur = conn.cursor()
    cur.execute(sql, (
        h_id,
        s_id, s_id,
        b_id, b_id,
        shop_id, shop_id,
        bsn_dt,
    ))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭3: 상품 합산 조회
# ──────────────────────────────────────────────
def fetch_goods_list(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str,
                     fm_dt: str, to_dt: str,
                     gdh_id: str, gdmj_id: str, gdmr_id: str,
                     merge_kiosk_opt: bool = False) -> list:
    """상품 합산 매출 조회.
    merge_kiosk_opt=True면 키오스크 옵션조합 매핑을 적용해 재집계한다 (아래 별도 함수).
    False(기본값)일 때는 기존 SQL 집계 경로 그대로 - 회귀 없음."""
    if merge_kiosk_opt:
        return _fetch_goods_list_merged(
            conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id,
        )

    sql = """
        SELECT
            BG.GD_ID            AS gd_id,
            ISNULL(GOODS.GDMR_ID, '')  AS gdmr_id,
            ISNULL(GOODS.GDMJ_ID, '')  AS gdmj_id,
            ISNULL(GOODS.GDH_ID, '')   AS gdh_id,
            ISNULL(GOODS.GDMR_NM, '')  AS gdmr_nm,
            ISNULL(GOODS.GDMR_SORT_NO, '') AS gdmr_sort_no,
            ISNULL(GOODS.GD_NM, '미등록 상품') AS gd_nm,
            ISNULL(GOODS.GD_UC, 0)     AS gd_uc,
            ISNULL(GOODS.GD_BARCODE, '') AS gd_barcode,

            COUNT(distinct(BM.BSN_DT)) AS bsn_cnt_dt,

            (SUM(BG.BG_REAL_AMT) - SUM(BG.BG_DST_AMT)) AS cal_sbg_real_amt,
            SUM(BG.BG_QTY)   AS sbg_odr_qty,
            SUM(CASE WHEN BG.BG_ODR_ST <> 'D' AND BM.LIVE_YN <> 'N'
                     THEN 1 ELSE 0 END)  AS sbg_odr_num,
            SUM(CASE WHEN BG.BG_ODR_ST = 'D' OR BM.LIVE_YN = 'N'
                     THEN 1 ELSE 0 END)  AS sbg_ccl_num,
            SUM(CASE WHEN BG.BG_ODR_ST <> 'D' AND BM.LIVE_YN <> 'N'
                     THEN BG.BG_QTY ELSE 0 END) AS sbg_real_qty,

            SUM(BG.BG_UC)          AS sbg_uc,
            SUM(BG.BG_AMT)         AS sbg_amt,
            SUM(CASE WHEN BG.BG_ODR_ST='D' OR BM.LIVE_YN='N'
                     THEN BG.BG_AMT ELSE 0 END) AS sbg_ccl_amt,
            SUM(BG.BG_GD_DST_AMT)  AS sbg_gd_dst_amt,
            SUM(BG.BG_DST_AMT)     AS sbg_dst_amt,
            SUM(BG.BG_REAL_AMT)    AS sbg_real_amt,
            SUM(BG.BG_VOS_AMT)     AS sbg_vos_amt,
            SUM(BG.BG_TAX_AMT)     AS sbg_tax_amt,
            SUM(CASE WHEN BG.BG_ODR_ST <> 'D' AND BM.LIVE_YN <> 'N'
                          AND ISNULL(BG.BG_TAX_ST, 'N') = 'F'
                     THEN BG.BG_VOS_AMT ELSE 0 END) AS sbg_taxf_amt,
            SUM(BG.BG_ENV_AMT)     AS sbg_env_amt,
            SUM(BG.BG_APL_VOS_AMT) AS sbg_apl_vos_amt,
            SUM(BG.BG_APL_TAX_AMT) AS sbg_apl_tax_amt,
            SUM(BG.BG_QTY)         AS sbg_qty,

            SUM(CASE WHEN BG.BG_ODR_ST <> 'D' AND BM.LIVE_YN <> 'N'
                          AND ISNULL(BG.BG_DST_AMT, 0) = 0
                          AND BG.BG_REAL_AMT <> 0
                     THEN BG.BG_QTY ELSE 0 END) AS sbg_gnr_qty,

            SUM(BGG_QTY) AS sbg_bgg_qty,
            SUM(BGG_UC)  AS sbg_bgg_amt

        FROM SHOP WITH(NOLOCK)
        JOIN (
            SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, LIVE_YN
              FROM BSN_MST WITH(NOLOCK)
        ) AS BM
            ON BM.H_ID = SHOP.H_ID
           AND BM.S_ID = SHOP.S_ID
           AND BM.SHOP_ID = SHOP.SHOP_ID
        JOIN (
            SELECT BSN_GD.H_ID, BSN_GD.S_ID, BSN_GD.SHOP_ID,
                   BSN_GD.BSN_DT, BSN_GD.BSN_NO, BSN_GD.GD_ID,
                   BG_ODR_ST, BG_TAX_ST, BG_REAL_AMT, BG_DST_AMT,
                   BG_GD_DST_AMT, BG_QTY, BG_UC, BG_AMT,
                   BG_VOS_AMT, BG_TAX_AMT, BG_ENV_AMT,
                   BG_APL_VOS_AMT, BG_APL_TAX_AMT,
                   0 AS BGG_QTY, 0 AS BGG_UC
              FROM BSN_GD WITH(NOLOCK)
            UNION ALL
            SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, GDS_ID,
                   NULL, NULL, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                   BGG_QTY, BGG_UC
              FROM BSN_GD_GDS WITH(NOLOCK)
        ) AS BG
            ON BM.H_ID = BG.H_ID
           AND BM.S_ID = BG.S_ID
           AND BM.SHOP_ID = BG.SHOP_ID
           AND BM.BSN_DT = BG.BSN_DT
           AND BM.BSN_NO = BG.BSN_NO
        LEFT OUTER JOIN (
            SELECT GOODS.H_ID, GOODS.S_ID, GOODS.SHOP_ID, GOODS.GD_ID,
                   GOODS.GDMR_ID, GD_BARCODE, GD_NM, GD_UC,
                   GOODS_MINOR.GDMJ_ID, GOODS_MAJOR.GDH_ID, GDMR_NM,
                   GOODS_MINOR.SORT_NO AS GDMJ_SORT_NO,
                   GOODS_MAJOR.SORT_NO AS GDMR_SORT_NO
              FROM GOODS WITH(NOLOCK)
              LEFT OUTER JOIN GOODS_MINOR WITH(NOLOCK)
                ON GOODS_MINOR.H_ID = GOODS.H_ID
               AND GOODS_MINOR.S_ID = GOODS.S_ID
               AND GOODS_MINOR.SHOP_ID = GOODS.SHOP_ID
               AND GOODS_MINOR.GDMR_ID = GOODS.GDMR_ID
               AND ISNULL(GOODS_MINOR.GDMJ_ID, '') =
                   CASE ISNULL(?, '') WHEN '' THEN ISNULL(GOODS_MINOR.GDMJ_ID, '') ELSE ? END
              LEFT OUTER JOIN GOODS_MAJOR WITH(NOLOCK)
                ON GOODS_MAJOR.H_ID = GOODS_MINOR.H_ID
               AND GOODS_MAJOR.S_ID = GOODS_MINOR.S_ID
               AND GOODS_MAJOR.SHOP_ID = GOODS_MINOR.SHOP_ID
               AND GOODS_MAJOR.GDMJ_ID = GOODS_MINOR.GDMJ_ID
               AND ISNULL(GOODS_MAJOR.GDH_ID, '') =
                   CASE ISNULL(?, '') WHEN '' THEN ISNULL(GOODS_MAJOR.GDH_ID, '') ELSE ? END
        ) AS GOODS
            ON GOODS.H_ID = BG.H_ID
           AND GOODS.S_ID = BG.S_ID
           AND GOODS.SHOP_ID =
               (CASE ISNULL(goods_report_st, 'S') WHEN 'S' THEN ? ELSE 'ALL' END)
           AND GOODS.GD_ID = BG.GD_ID
           AND ISNULL(GOODS.GDMR_ID, '') =
               CASE ISNULL(?, '') WHEN '' THEN ISNULL(GOODS.GDMR_ID, '') ELSE ? END

        WHERE SHOP.H_ID = ?
          AND SHOP.S_ID = ?
          AND SHOP.SHOP_ID = CASE WHEN ? = 'ALL' THEN SHOP.SHOP_ID ELSE ? END
          AND BM.BSN_DT BETWEEN ? AND ?

        GROUP BY BG.GD_ID,
                 ISNULL(GOODS.GDMR_ID, ''),
                 ISNULL(GOODS.GDMJ_ID, ''),
                 ISNULL(GOODS.GDH_ID, ''),
                 ISNULL(GOODS.GDMR_NM, ''),
                 ISNULL(GOODS.GDMR_SORT_NO, ''),
                 ISNULL(GOODS.GD_NM, '미등록 상품'),
                 ISNULL(GOODS.GD_UC, 0),
                 ISNULL(GOODS.GD_BARCODE, '')

        ORDER BY ISNULL(GOODS.GDMR_NM, '') DESC,
                 ISNULL(GOODS.GDMR_SORT_NO, ''),
                 ISNULL(GOODS.GD_NM, '미등록 상품')
    """

    cur = conn.cursor()
    cur.execute(sql, (
        gdmj_id, gdmj_id,     # GOODS_MINOR GDMJ_ID CASE WHEN
        gdh_id, gdh_id,       # GOODS_MAJOR GDH_ID CASE WHEN
        shop_id,               # goods_report_st CASE
        gdmr_id, gdmr_id,     # GOODS.GDMR_ID CASE WHEN
        h_id,                  # WHERE SHOP.H_ID
        s_id,                  # WHERE SHOP.S_ID
        shop_id, shop_id,     # WHERE SHOP.SHOP_ID CASE WHEN
        fm_dt, to_dt,         # WHERE BM.BSN_DT BETWEEN
    ))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭3: 상품 합산 조회 - 키오스크 옵션조합 매핑 적용 버전
# 원장(bsn_gd/bsn_gd_gds)은 수정하지 않고 조회 시점에만 매핑 적용.
# #temp 테이블 대신 raw 행을 그대로 가져와 Python에서 조합 판정 후 집계
# (CLAUDE.md §10: 여러 집계 필요 시 CTE 1회 실행 → Python에서 집계).
# ──────────────────────────────────────────────
def _fetch_goods_list_merged(conn: pyodbc.Connection,
                              h_id: str, s_id: str, shop_id: str,
                              fm_dt: str, to_dt: str,
                              gdh_id: str, gdmj_id: str, gdmr_id: str) -> list:
    cur = conn.cursor()
    sql = """
        SELECT BSN_GD.SHOP_ID, BSN_GD.BSN_DT, BSN_GD.BSN_NO, BSN_GD.GD_ID,
               BG_ODR_ST, BG_TAX_ST, BG_REAL_AMT, BG_DST_AMT, BG_GD_DST_AMT,
               BG_QTY, BG_UC, BG_AMT, BG_VOS_AMT, BG_TAX_AMT, BG_ENV_AMT,
               BG_APL_VOS_AMT, BG_APL_TAX_AMT, BM.LIVE_YN,
               CAST(NULL AS varchar(10)) AS GDS_ID, 0 AS BGG_QTY, 0 AS BGG_UC, 0 AS IS_GDS
          FROM BSN_GD WITH(NOLOCK)
          JOIN (SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, LIVE_YN
                  FROM BSN_MST WITH(NOLOCK)) AS BM
            ON BM.H_ID = BSN_GD.H_ID AND BM.S_ID = BSN_GD.S_ID AND BM.SHOP_ID = BSN_GD.SHOP_ID
           AND BM.BSN_DT = BSN_GD.BSN_DT AND BM.BSN_NO = BSN_GD.BSN_NO
         WHERE BSN_GD.H_ID = ? AND BSN_GD.S_ID = ?
           AND BSN_GD.SHOP_ID = CASE WHEN ? = 'ALL' THEN BSN_GD.SHOP_ID ELSE ? END
           AND BSN_GD.BSN_DT BETWEEN ? AND ?

        UNION ALL

        SELECT SHOP_ID, BSN_DT, BSN_NO, GD_ID,
               NULL, NULL, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, NULL,
               GDS_ID, BGG_QTY, BGG_UC, 1
          FROM BSN_GD_GDS WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ?
           AND SHOP_ID = CASE WHEN ? = 'ALL' THEN SHOP_ID ELSE ? END
           AND BSN_DT BETWEEN ? AND ?
    """
    cur.execute(sql, (
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
    ))
    columns = [desc[0] for desc in cur.description]
    raw_rows = [dict(zip(columns, row)) for row in cur.fetchall()]

    # ── (shop_id, bsn_dt, bsn_no, gd_id) 단위로 기본품목 라인들 + 옵션조합 묶기 ──
    # BSN_GD_GDS.GD_ID는 구성상품 자신이 아니라 "기본(부모)품목"의 코드를 담는다
    # (stt_bsn_gd_db.py::fetch_tab5_gds의 A.gd_id=B.bgg_id 조인과 동일한 전제).
    lines = {}
    for r in raw_rows:
        key = (r['SHOP_ID'], r['BSN_DT'], r['BSN_NO'], r['GD_ID'])
        line = lines.setdefault(key, {'base_rows': [], 'gds_ids': set(), 'bgg_qty': 0.0, 'bgg_uc': 0.0})
        if r['IS_GDS']:
            if r['GDS_ID']:
                line['gds_ids'].add(r['GDS_ID'])
            line['bgg_qty'] += float(r['BGG_QTY'] or 0)
            line['bgg_uc'] += float(r['BGG_UC'] or 0)
        else:
            line['base_rows'].append(r)

    opt_map = fetch_map_dict_for_report(conn, h_id, s_id)

    def _match_target(shop_id_key, gd_id, opt_set):
        """포함매칭: 등록된 옵션조합이 실제 판매 옵션조합의 부분집합이면 매칭(샷추가/연하게처럼
        등록 안 한 옵션이 더 붙어 있어도 무시). 후보 중 원소 수가 가장 많은(구체적인) 것 우선
        - fetch_map_dict_for_report에서 이미 내림차순 정렬되어 있으므로 첫 매치가 최적 매치."""
        for reg_opt_set, target_gd_id in opt_map.get((shop_id_key, gd_id), []):
            if reg_opt_set.issubset(opt_set):
                return target_gd_id
        return None

    # ── 최종 코드(target 또는 매핑없으면 원본) 기준으로 집계 ──
    agg = {}
    for (shop_id_key, bsn_dt, bsn_no, gd_id), line in lines.items():
        if not line['base_rows']:
            continue  # 기본품목 라인 없이 옵션행만 있는 이례적 데이터는 매출이 없으므로 제외

        opt_set = frozenset(line['gds_ids'])
        # 매장별 매핑 우선, 없으면 브랜드 전체(ALL) 공통 매핑, 그것도 없으면 원본 코드 그대로
        final_gd_id = gd_id
        if opt_set:
            final_gd_id = (_match_target(shop_id_key, gd_id, opt_set)
                           or _match_target('ALL', gd_id, opt_set)
                           or gd_id)

        a = agg.setdefault(final_gd_id, {
            'gd_id': final_gd_id, 'bsn_dt_set': set(),
            'sbg_odr_qty': 0.0, 'sbg_odr_num': 0, 'sbg_ccl_num': 0, 'sbg_real_qty': 0.0,
            'sbg_uc': 0.0, 'sbg_amt': 0.0, 'sbg_ccl_amt': 0.0,
            'sbg_gd_dst_amt': 0.0, 'sbg_dst_amt': 0.0, 'sbg_real_amt': 0.0,
            'sbg_vos_amt': 0.0, 'sbg_tax_amt': 0.0, 'sbg_taxf_amt': 0.0, 'sbg_env_amt': 0.0,
            'sbg_apl_vos_amt': 0.0, 'sbg_apl_tax_amt': 0.0, 'sbg_qty': 0.0, 'sbg_gnr_qty': 0.0,
            'sbg_bgg_qty': 0.0, 'sbg_bgg_amt': 0.0,
        })
        a['bsn_dt_set'].add(bsn_dt)
        # 세트/옵션 보조수량(bgg)은 라인(그룹) 단위 수치이므로 라인당 1회만 더한다
        a['sbg_bgg_qty'] += line['bgg_qty']
        a['sbg_bgg_amt'] += line['bgg_uc']

        for base in line['base_rows']:
            odr_st = base.get('BG_ODR_ST')
            live_yn = base.get('LIVE_YN')
            is_ccl = (odr_st == 'D') or (live_yn == 'N')
            qty = float(base.get('BG_QTY') or 0)
            amt = float(base.get('BG_AMT') or 0)
            real_amt = float(base.get('BG_REAL_AMT') or 0)
            dst_amt = float(base.get('BG_DST_AMT') or 0)
            gd_dst_amt = float(base.get('BG_GD_DST_AMT') or 0)
            vos_amt = float(base.get('BG_VOS_AMT') or 0)
            tax_amt = float(base.get('BG_TAX_AMT') or 0)
            env_amt = float(base.get('BG_ENV_AMT') or 0)
            apl_vos_amt = float(base.get('BG_APL_VOS_AMT') or 0)
            apl_tax_amt = float(base.get('BG_APL_TAX_AMT') or 0)
            uc = float(base.get('BG_UC') or 0)
            tax_st = base.get('BG_TAX_ST')

            a['sbg_odr_qty'] += qty
            a['sbg_qty'] += qty
            a['sbg_uc'] += uc
            a['sbg_amt'] += amt
            a['sbg_gd_dst_amt'] += gd_dst_amt
            a['sbg_dst_amt'] += dst_amt
            a['sbg_real_amt'] += real_amt
            a['sbg_vos_amt'] += vos_amt
            a['sbg_tax_amt'] += tax_amt
            a['sbg_env_amt'] += env_amt
            a['sbg_apl_vos_amt'] += apl_vos_amt
            a['sbg_apl_tax_amt'] += apl_tax_amt

            if is_ccl:
                a['sbg_ccl_num'] += 1
                a['sbg_ccl_amt'] += amt
            else:
                a['sbg_odr_num'] += 1
                a['sbg_real_qty'] += qty
                if tax_st == 'F':
                    a['sbg_taxf_amt'] += vos_amt
                if (dst_amt or 0) == 0 and real_amt != 0:
                    a['sbg_gnr_qty'] += qty

    if not agg:
        return []

    # ── 상품 마스터 정보(표시명/분류) - 화면에서 선택한 매장(또는 ALL=본사 공용 마스터) 기준 단일 조회 ──
    gd_ids = list(agg.keys())
    placeholders = ','.join('?' for _ in gd_ids)
    lookup_shop = shop_id if shop_id and shop_id != 'ALL' else 'ALL'
    goods_sql = f"""
        SELECT GOODS.GD_ID,
               ISNULL(GOODS.GDMR_ID, '') AS GDMR_ID,
               ISNULL(GD_BARCODE, '') AS GD_BARCODE, ISNULL(GD_NM, '미등록 상품') AS GD_NM,
               ISNULL(GD_UC, 0) AS GD_UC,
               ISNULL(GOODS_MINOR.GDMJ_ID, '') AS GDMJ_ID,
               ISNULL(GOODS_MAJOR.GDH_ID, '') AS GDH_ID,
               ISNULL(GOODS_MINOR.GDMR_NM, '') AS GDMR_NM,
               ISNULL(GOODS_MAJOR.SORT_NO, '') AS GDMR_SORT_NO
          FROM GOODS WITH(NOLOCK)
          LEFT OUTER JOIN GOODS_MINOR WITH(NOLOCK)
            ON GOODS_MINOR.H_ID = GOODS.H_ID AND GOODS_MINOR.S_ID = GOODS.S_ID
           AND GOODS_MINOR.SHOP_ID = GOODS.SHOP_ID AND GOODS_MINOR.GDMR_ID = GOODS.GDMR_ID
          LEFT OUTER JOIN GOODS_MAJOR WITH(NOLOCK)
            ON GOODS_MAJOR.H_ID = GOODS_MINOR.H_ID AND GOODS_MAJOR.S_ID = GOODS_MINOR.S_ID
           AND GOODS_MAJOR.SHOP_ID = GOODS_MINOR.SHOP_ID AND GOODS_MAJOR.GDMJ_ID = GOODS_MINOR.GDMJ_ID
         WHERE GOODS.H_ID = ? AND GOODS.S_ID = ? AND GOODS.SHOP_ID = ?
           AND GOODS.GD_ID IN ({placeholders})
    """
    cur.execute(goods_sql, (h_id, s_id, lookup_shop, *gd_ids))
    gcolumns = [desc[0] for desc in cur.description]
    goods_by_id = {row[0]: dict(zip(gcolumns, row)) for row in cur.fetchall()}

    result = []
    for final_gd_id, a in agg.items():
        g = goods_by_id.get(final_gd_id, {})
        row_gdmr_id = g.get('GDMR_ID', '')
        row_gdmj_id = g.get('GDMJ_ID', '')
        row_gdh_id = g.get('GDH_ID', '')

        # 상단 분류 필터 (기존 SQL의 CASE ISNULL(...,'') 필터와 동일 의미)
        if gdmj_id and row_gdmj_id != gdmj_id:
            continue
        if gdh_id and row_gdh_id != gdh_id:
            continue
        if gdmr_id and row_gdmr_id != gdmr_id:
            continue

        result.append({
            'gd_id': final_gd_id,
            'gdmr_id': row_gdmr_id,
            'gdmj_id': row_gdmj_id,
            'gdh_id': row_gdh_id,
            'gdmr_nm': g.get('GDMR_NM', ''),
            'gdmr_sort_no': g.get('GDMR_SORT_NO', ''),
            'gd_nm': g.get('GD_NM', '미등록 상품'),
            'gd_uc': float(g.get('GD_UC') or 0),
            'gd_barcode': g.get('GD_BARCODE', ''),
            'bsn_cnt_dt': len(a['bsn_dt_set']),
            'cal_sbg_real_amt': a['sbg_real_amt'] - a['sbg_dst_amt'],
            **{k: v for k, v in a.items() if k not in ('gd_id', 'bsn_dt_set')},
        })

    result.sort(key=lambda r: (r['gd_nm'], r['gd_id']))
    return result
