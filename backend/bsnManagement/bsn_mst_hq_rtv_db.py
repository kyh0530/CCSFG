"""
bsn_mst_hq_rtv_db.py  –  실시간 매장별 조회 DB 함수
- 탭1: 매장별 매출 (bsn_mst GROUP BY shop)
- 탭2: 지사별 매출 (bsn_mst GROUP BY branch)
- 탭3: 상품 합산 조회 (bsn_gd JOIN goods)
  - merge_kiosk_opt=True: 키오스크 [기본품목+옵션조합] 판매를 GOODS_KIOSK_OPT_MAP
    매핑 규칙으로 목표 완결형 단품코드에 재매핑해서 집계 (goods_kiosk_opt_map_db 참고)
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from collections import Counter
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
def _goods_shop(conn, h_id: str, s_id: str, shop_id: str) -> str:
    """[CCSFG 2026-10-22 성능] 상품을 찾을 매장 — 전 SQL 의 CASE ISNULL(SHOP.goods_report_st,'S') WHEN 'S' THEN 매장 ELSE 'ALL' END 와 같은 값.
    매장 'ALL' 이면 어느 쪽이든 'ALL'. 한 매장이면 그 매장의 goods_report_st 를 한 번 읽어 정한다(SHOP PK Seek)."""
    if not shop_id or shop_id == 'ALL':
        return 'ALL'
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(goods_report_st, 'S') FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?",
                h_id, s_id, shop_id)
    r = cur.fetchone()
    return shop_id if (r is None or str(r[0]).strip() == 'S') else 'ALL'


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
             WHERE GOODS.H_ID = ? AND GOODS.S_ID = ? AND GOODS.SHOP_ID = ?   -- [CCSFG 2026-10-22 성능] 상품 매장을 미리 정해 (H,S,SHOP) 로 찾음
        ) AS GOODS
            ON GOODS.H_ID = BG.H_ID
           AND GOODS.S_ID = BG.S_ID
           AND GOODS.SHOP_ID = ?        -- 전: CASE ISNULL(goods_report_st,'S') WHEN 'S' THEN 매장 ELSE 'ALL' END (아래 _goods_shop 으로 같은 값)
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

    gshop = _goods_shop(conn, h_id, s_id, shop_id)
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        gdmj_id, gdmj_id,     # GOODS_MINOR GDMJ_ID CASE WHEN
        gdh_id, gdh_id,       # GOODS_MAJOR GDH_ID CASE WHEN
        h_id, s_id, gshop,    # GOODS 하위 쿼리 WHERE (상품 매장)
        gshop,                 # GOODS.SHOP_ID (전 goods_report_st CASE)
        gdmr_id, gdmr_id,     # GOODS.GDMR_ID CASE WHEN
        h_id,                  # WHERE SHOP.H_ID
        s_id,                  # WHERE SHOP.S_ID
        shop_id, shop_id,     # WHERE SHOP.SHOP_ID CASE WHEN
        fm_dt, to_dt,         # WHERE BM.BSN_DT BETWEEN
    )))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 반품 라인 옵션조합 승계 (탭3 매핑 적용 전용 헬퍼)
# ──────────────────────────────────────────────
def _date_key(val):
    """BSN_DT(영업일자)와 B_RTN_BSN_DT(원주문 일자)를 같은 기준으로 비교하기 위한 키 (YYYY-MM-DD)"""
    if val is None:
        return None
    if hasattr(val, 'strftime'):
        return val.strftime('%Y-%m-%d')
    return str(val)[:10]


def _chunks(items, size):
    for i in range(0, len(items), size):
        yield items[i:i + size]


def _pick_opt_set(opt_sets):
    """원주문에 같은 상품 라인이 여러 개고 옵션조합이 서로 다르면(아이스 1잔 + 핫 1잔 중 1잔만 반품)
    어느 라인의 반품인지 원장에 남지 않는다. 이 경우 가장 많이 팔린 조합 → 옵션 수가 많은 조합
    순으로 하나를 고른다(집계 목적상 기본품목에 음수로 남기는 것보다 정확하다는 판단)."""
    counted = Counter(opt_sets)
    return max(counted, key=lambda s: (counted[s], len(s), sorted(s)))


def _fetch_origin_options(cur, h_id: str, s_id: str, want_keys):
    """조회 기간 밖에 있는 원주문 전표의 옵션조합만 한 번에 읽어온다
    (예: 어제 판매 → 오늘 반품. 전표를 하나씩 조회하는 N+1은 금지 - CLAUDE.md §1).
    반환: {(매장, 일자키, 전표번호, 기본품목코드): [옵션조합 frozenset, ...]}"""
    want = set(want_keys)
    if not want:
        return {}

    shops = sorted({k[0] for k in want})
    dates = sorted({k[1] for k in want if k[1]})
    nos = sorted({k[2] for k in want})
    if not shops or not dates or not nos:
        return {}

    lines = {}   # (매장, 일자키, 전표, 라인번호) -> [기본품목코드, 옵션 set]
    shop_ph = ','.join('?' for _ in shops)
    for no_chunk in _chunks(nos, 500):
        no_ph = ','.join('?' for _ in no_chunk)
        sql = f"""
            SELECT BGG.SHOP_ID, BGG.BSN_DT, BGG.BSN_NO, BGG.BG_NO, BGG.GDS_ID,
                   ISNULL(BG.GD_ID, BGG.GD_ID) AS PARENT_GD_ID
              FROM BSN_GD_GDS BGG WITH(NOLOCK)
              LEFT OUTER JOIN BSN_GD BG WITH(NOLOCK)
                ON BG.H_ID = BGG.H_ID AND BG.S_ID = BGG.S_ID AND BG.SHOP_ID = BGG.SHOP_ID
               AND BG.BSN_DT = BGG.BSN_DT AND BG.BSN_NO = BGG.BSN_NO AND BG.BG_NO = BGG.BG_NO
             WHERE BGG.H_ID = ? AND BGG.S_ID = ?
               AND BGG.SHOP_ID IN ({shop_ph})
               AND BGG.BSN_DT >= CONVERT(datetime, ?)
               AND BGG.BSN_DT <  DATEADD(day, 1, CONVERT(datetime, ?))
               AND BGG.BSN_NO IN ({no_ph})
        """
        cur.execute(sql, (h_id, s_id, *shops, dates[0], dates[-1], *no_chunk))
        for shop, bsn_dt, bsn_no, bg_no, gds_id, parent_gd_id in cur.fetchall():
            key = (shop, _date_key(bsn_dt), int(bsn_no), bg_no)
            slot = lines.setdefault(key, [parent_gd_id, set()])
            if gds_id:
                slot[1].add(gds_id)

    result = {}
    for (shop, dt_key, bsn_no, _bg_no), (parent_gd_id, gds_ids) in lines.items():
        # 매장·기간·전표번호로 한 번에 읽어왔으므로, 실제로 필요한 전표만 여기서 걸러낸다
        if not gds_ids or (shop, dt_key, bsn_no) not in want:
            continue
        result.setdefault((shop, dt_key, bsn_no, parent_gd_id), []).append(frozenset(gds_ids))
    return result


def _inherit_return_options(cur: pyodbc.Connection, h_id: str, s_id: str,
                            base_lines: dict, gd_index: dict):
    """옵션이 비어 있는 반품 라인에 원주문의 옵션조합을 물려준다.

    반품은 원주문과 별개 전표(BSN_MST.B_RTN_ST='C', 원주문 = B_RTN_BSN_DT/B_RTN_BSN_NO)로 기록되고
    옵션(BSN_GD_GDS)은 원주문 전표에만 남는 경우가 있다. 그대로 두면 판매만 목표 단품으로 넘어가고
    반품은 기본품목에 음수로 남는다(2026-09-09 운영 접수 건).
    승계 순서: ① 같은 전표의 같은 상품 라인 → ② 원주문 전표의 같은 상품 라인.
    물려받는 것은 '어느 단품으로 집계할지' 판정용 옵션조합뿐이고 수량·금액은 손대지 않는다."""
    pending = []
    for line_key, line in base_lines.items():
        if line['gds_ids']:
            continue
        r = line['row']
        is_rtn = (r.get('BG_ODR_ST') == 'C'
                  or r.get('B_RTN_ST') == 'C'
                  or float(r.get('B_RTN_BSN_NO') or 0) > 0
                  or float(r.get('BG_QTY') or 0) < 0)
        if is_rtn:
            pending.append((line_key, line))
    if not pending:
        return

    # ① 같은 전표 안에서 같은 상품의 다른 라인이 옵션을 갖고 있으면 그대로 사용
    rest = []
    for line_key, line in pending:
        r = line['row']
        src = None
        for k in gd_index.get((r['SHOP_ID'], r['BSN_DT'], r['BSN_NO'], r['GD_ID']), []):
            if k != line_key and base_lines[k]['gds_ids']:
                src = base_lines[k]['gds_ids']
                break
        if src:
            line['gds_ids'] = set(src)
        else:
            rest.append((line_key, line))
    if not rest:
        return

    # ② 원주문 전표에서 승계 - 조회 기간 안이면 이미 읽어온 라인에서 찾고, 기간 밖이면 추가 조회
    loaded = {}
    for line in base_lines.values():
        if not line['gds_ids']:
            continue
        r = line['row']
        loaded.setdefault(
            (r['SHOP_ID'], _date_key(r['BSN_DT']), int(r['BSN_NO']), r['GD_ID']), []
        ).append(frozenset(line['gds_ids']))

    missing = {}   # (매장, 일자키, 전표) -> [(line, 상품코드), ...]
    for _line_key, line in rest:
        r = line['row']
        odt, ono = r.get('B_RTN_BSN_DT'), r.get('B_RTN_BSN_NO')
        if not odt or not ono:
            continue   # 원주문 정보가 없는 반품은 승계할 근거가 없다
        okey = (r['SHOP_ID'], _date_key(odt), int(ono))
        opt_sets = loaded.get(okey + (r['GD_ID'],))
        if opt_sets:
            line['gds_ids'] = set(_pick_opt_set(opt_sets))
        else:
            missing.setdefault(okey, []).append((line, r['GD_ID']))
    if not missing:
        return

    fetched = _fetch_origin_options(cur, h_id, s_id, missing.keys())
    for okey, items in missing.items():
        for line, gd_id in items:
            opt_sets = fetched.get(okey + (gd_id,))
            if opt_sets:
                line['gds_ids'] = set(_pick_opt_set(opt_sets))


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
        SELECT BSN_GD.SHOP_ID, BSN_GD.BSN_DT, BSN_GD.BSN_NO, BSN_GD.BG_NO, BSN_GD.GD_ID,
               BG_ODR_ST, BG_TAX_ST, BG_REAL_AMT, BG_DST_AMT, BG_GD_DST_AMT,
               BG_QTY, BG_UC, BG_AMT, BG_VOS_AMT, BG_TAX_AMT, BG_ENV_AMT,
               BG_APL_VOS_AMT, BG_APL_TAX_AMT, BM.LIVE_YN,
               BM.B_RTN_ST, BM.B_RTN_BSN_DT, BM.B_RTN_BSN_NO,
               CAST(NULL AS varchar(10)) AS GDS_ID, 0 AS BGG_QTY, 0 AS BGG_UC, 0 AS IS_GDS
          FROM BSN_GD WITH(NOLOCK)
          JOIN (SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, LIVE_YN,
                       B_RTN_ST, B_RTN_BSN_DT, B_RTN_BSN_NO
                  FROM BSN_MST WITH(NOLOCK)) AS BM
            ON BM.H_ID = BSN_GD.H_ID AND BM.S_ID = BSN_GD.S_ID AND BM.SHOP_ID = BSN_GD.SHOP_ID
           AND BM.BSN_DT = BSN_GD.BSN_DT AND BM.BSN_NO = BSN_GD.BSN_NO
         WHERE BSN_GD.H_ID = ? AND BSN_GD.S_ID = ?
           AND BSN_GD.SHOP_ID = CASE WHEN ? = 'ALL' THEN BSN_GD.SHOP_ID ELSE ? END
           AND BSN_GD.BSN_DT BETWEEN ? AND ?

        UNION ALL

        SELECT SHOP_ID, BSN_DT, BSN_NO, BG_NO, GD_ID,
               NULL, NULL, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, NULL,
               NULL, NULL, NULL,
               GDS_ID, BGG_QTY, BGG_UC, 1
          FROM BSN_GD_GDS WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ?
           AND SHOP_ID = CASE WHEN ? = 'ALL' THEN SHOP_ID ELSE ? END
           AND BSN_DT BETWEEN ? AND ?
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
    )))
    columns = [desc[0] for desc in cur.description]
    raw_rows = [dict(zip(columns, row)) for row in cur.fetchall()]

    # ── 기본품목 라인(BSN_GD 1행) 단위로 옵션(BSN_GD_GDS)을 붙인다 ──
    # BSN_GD_GDS.GD_ID는 구성상품 자신이 아니라 "기본(부모)품목"의 코드를 담고,
    # BG_NO는 그 기본품목이 찍힌 BSN_GD 라인번호다
    # (stt_bsn_gd_db.py::fetch_tab5_gds의 A.gd_id=B.bgg_id 조인,
    #  db_scripts/bsn_gd_gds_update.sql의 BG_NO 조인과 동일한 전제).
    base_lines = {}   # (매장, 일자, 전표, 라인번호) -> {row, gds_ids, bgg_qty, bgg_uc}
    gd_index = {}     # (매장, 일자, 전표, 상품코드) -> [라인키, ...]  (라인번호 순)
    opt_rows = []
    for r in raw_rows:
        rcpt = (r['SHOP_ID'], r['BSN_DT'], r['BSN_NO'])
        if r['IS_GDS']:
            opt_rows.append(r)
            continue
        line_key = rcpt + (r['BG_NO'],)
        base_lines[line_key] = {'row': r, 'gds_ids': set(), 'bgg_qty': 0.0, 'bgg_uc': 0.0}
        gd_index.setdefault(rcpt + (r['GD_ID'],), []).append(line_key)
    for keys in gd_index.values():
        keys.sort(key=lambda k: (k[3] is None, k[3]))

    for o in opt_rows:
        rcpt = (o['SHOP_ID'], o['BSN_DT'], o['BSN_NO'])
        cands = gd_index.get(rcpt + (o['GD_ID'],), [])
        by_no = rcpt + (o['BG_NO'],)
        if len(cands) == 1:
            line_key = cands[0]
        elif cands:
            # 한 전표에 같은 상품이 여러 라인(예: 아이스 1잔 + 핫 1잔) → 라인번호로 정확히 구분.
            # 예전처럼 상품코드로만 묶으면 두 라인의 옵션이 한 덩어리로 섞여 매핑이 어긋난다.
            line_key = by_no if by_no in base_lines else cands[0]
        elif by_no in base_lines:
            # BSN_GD_GDS.GD_ID가 부모품목이 아니라 옵션코드(GDS_ID)로 잘못 기록된 데이터
            # (update_list [2026-08-20.07]) → 라인번호로 부모 라인을 찾는다.
            line_key = by_no
        else:
            continue
        line = base_lines[line_key]
        if o['GDS_ID']:
            line['gds_ids'].add(o['GDS_ID'])
        line['bgg_qty'] += float(o['BGG_QTY'] or 0)
        line['bgg_uc'] += float(o['BGG_UC'] or 0)

    _inherit_return_options(cur, h_id, s_id, base_lines, gd_index)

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
    for (shop_id_key, bsn_dt, bsn_no, bg_no), line in base_lines.items():
        base = line['row']
        gd_id = base['GD_ID']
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
        # 세트/옵션 보조수량(bgg)은 라인 단위 수치이므로 라인당 1회만 더한다
        a['sbg_bgg_qty'] += line['bgg_qty']
        a['sbg_bgg_amt'] += line['bgg_uc']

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
    lookup_shop = shop_id if shop_id and shop_id != 'ALL' else 'ALL'
    goods_by_id = {}
    # 판매된 상품 수가 많으면 IN 목록이 SQL Server 파라미터 상한(2100)을 넘으므로 나눠서 조회
    for gd_chunk in _chunks(gd_ids, 1000):
        placeholders = ','.join('?' for _ in gd_chunk)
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
        cur.execute(goods_sql, (h_id, s_id, lookup_shop, *gd_chunk))
        gcolumns = [desc[0] for desc in cur.description]
        goods_by_id.update({row[0]: dict(zip(gcolumns, row)) for row in cur.fetchall()})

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
