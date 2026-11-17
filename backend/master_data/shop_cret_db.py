"""매장 등록 - DB 함수"""
from decimal import Decimal
import pyodbc


def _convert_value(val):
    """DB 값을 JSON 직렬화 가능한 형태로 변환"""
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    """커서 결과를 dict 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def _row_to_dict(cur, row):
    """단일 행을 dict로 변환"""
    if not row:
        return None
    columns = [desc[0] for desc in cur.description]
    return {col: _convert_value(val) for col, val in zip(columns, row)}


def fetch_shop_list(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str,
                    shop_id: str, live_yn: str):
    """매장 목록 조회"""
    sql = """
    SELECT shop.h_id, shop.s_id, shop.b_id,
           shop.shop_id, shop.shop_nm, shop.shop_cc_id,
           shop.shop_mst_yn, shop.shop_auto_trs_st,
           shop.shop_onr_nm,
           shop.shop_stt_trs_yn, shop.shop_stt_trs_st,
           shop.shop_stt_trs_svr, shop.shop_stt_trs_svr_kd,
           shop.shop_biz_no,
           shop.shop_key_tel, shop.shop_sub_tel, shop.shop_fax_tel,
           shop.shop_zip_id, shop.shop_ads_info,
           shop.shop_bcdt, shop.shop_bctr,
           shop.shop_bs_amt, shop.shop_stt_amt,
           shop.shop_bsn_st, shop.shop_crc_st,
           shop.shop_stc_st, shop.shop_stc_msg_st,
           shop.shop_uc_dp_st, shop.shop_rct_pbs_st,
           shop.shop_cash_rct_st, shop.shop_dst_st,
           shop.shop_tax_st, ISNULL(shop.shop_tax_per, 10) AS shop_tax_per,
           shop.shop_tax_apl_st,
           shop.shop_tax_dec_ist, shop.shop_tax_dec_ist_st, shop.shop_tax_dec_bs_st,
           shop.shop_sct_odr_ccl_yn, shop.shop_sct_gds_ccl_yn,
           shop.shop_sct_dst_apl_yn, shop.shop_sct_stt_apl_yn,
           shop.shop_sct_odr_st, shop.shop_sct_odr_st_bs,
           shop.shop_sm_amt_st, shop.shop_sm_amt_st_ist,
           shop.shop_svc_yn, shop.shop_svc_per,
           shop.shop_svc_st, shop.shop_svc_apl_st,
           shop.shop_tb_mv_prt_st, shop.shop_crv_yn,
           shop.shop_stt_usrid_st,
           shop.shop_vst_1st_nm, shop.shop_vst_2nd_nm,
           shop.shop_vst_jc_st, shop.shop_vst_jc_bsn_st,
           shop.shop_odr_end_no_prt_yn,
           shop.shop_cash_mng_st,
           shop.shop_tml_card_chk_st,
           shop.cc_live_yn, shop.memo, shop.info,
           shop.sort_no, shop.live_yn, shop.if_id,
           shop.cret_usrid, shop.cret_dt,
           shop.mod_usrid, shop.mod_dt,
           shop.p_id, shop.shop_st, shop.shop_suw_id,
           shop.shop_stbmr_st, shop.shop_hq_yn,
           ISNULL(shop.cc_stk_st, 'N') AS cc_stk_st,
           ISNULL(shop.shop_soe_uc_kd_id, '') AS shop_soe_uc_kd_id,
           shop.dn_goods_higher, shop.dn_goods_major, shop.dn_goods_minor,
           shop.dn_goods_transform, shop.dn_goods,
           ISNULL(shop.dn_shop, 'N') AS dn_shop,
           ISNULL(shop.dn_voucher, 'N') AS dn_voucher,
           ISNULL(shop.dn_discount_minor, 'N') AS dn_discount_minor,
           ISNULL(shop.dn_discount, 'N') AS dn_discount,
           ISNULL(shop.dn_discount_goods, 'N') AS dn_discount_goods,
           ISNULL(shop.dn_print_form, 'N') AS dn_print_form,
           ISNULL(shop.dn_customer_use_style, 'N') AS dn_customer_use_style,
           shop.shoppt_id, shop.mobile_rtv_yn,
           shop.etax_shop_nm,
           ISNULL(shop.dn_suser_schedule, 'N') AS dn_suser_schedule,
           ISNULL(shop.dn_suser_minor, 'N') AS dn_suser_minor,
           ISNULL(shop.dn_component, 'N') AS dn_component,
           shop.iff_no,
           shop.ppce_oln_use_yn,
           shop.shop_open_dt, shop.shop_close_dt,
           shop.tml_use_yn,
           ISNULL(shop.dn_pos, 'N') AS dn_pos,
           ISNULL(shop.dn_pos_printer_gd, 'N') AS dn_pos_printer_gd,
           ISNULL(shop.dn_goods_special_minor, 'N') AS dn_goods_special_minor,
           ISNULL(shop.dn_goods_special, 'N') AS dn_goods_special,
           shop.goods_report_st,
           shop.shop_ppc_st, shop.shop_ppc_crg_st,
           shop.shop_sorder_if_id, shop.shop_erp_if_id,
           shop.shop_stt_auto_crg,
           ISNULL(shop.dn_trader, 'N') AS dn_trader,
           ISNULL(shop.dn_online_crg, 'N') AS dn_online_crg,
           shop.shop_cc_stock_force_yn,
           shop.tablet_use_yn,
           ISNULL(shop.dn_file, 'N') AS dn_file,
           shop.shop_cs_backup_yn,
           shop.shop_promotion_yn,
           shop.shop_ppc_m_add_per,
           ISNULL(shop.dn_stock_adjust, 'N') AS dn_stock_adjust,
           shop.cs_tick_mng_shop_yn, shop.cs_tick_mng_memo_yn,
           shop.highorder_callback_url, shop.highorder_use_yn,
           ISNULL(shop.dn_del_pps_minor, 'N') AS dn_del_pps_minor,
           ISNULL(shop.qr_order_yn, 'N') AS qr_order_yn,
           ISNULL(shop.shop_qr_type, 'CHANDA') AS shop_qr_type,
           ISNULL(shop.shop_qr_card_yn, 'N') AS shop_qr_card_yn,
           shop.stn_id,
           shop.shop_lat, shop.shop_lng,
           ISNULL(shop.shop_geo_radius, 100) AS shop_geo_radius,
           ISNULL(shop.shop_attend_use_yn, 'N') AS shop_attend_use_yn,
           ISNULL(shop.shop_stb_trn_yn, 'N') AS shop_stb_trn_yn
      FROM shop WITH(NOLOCK)
     WHERE shop.h_id = ?
       AND shop.s_id = ?
    """
    params = [h_id, s_id]

    # b_id: 비어있으면 필터 생략(NULL b_id 매장도 포함)
    if b_id:
        sql += " AND shop.b_id = ? "
        params.append(b_id)

    # shop_id: 'ALL'이면 필터 생략
    if shop_id and shop_id != 'ALL':
        sql += " AND shop.shop_id = ? "
        params.append(shop_id)

    # live_yn: 'Y'이면 활성만, 그 외엔 전체
    if live_yn == 'Y':
        sql += " AND shop.live_yn = 'Y' "

    sql += " ORDER BY shop.sort_no, shop.shop_id"

    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_dicts(cur)


def fetch_shoppt_list(conn: pyodbc.Connection, h_id: str):
    """매장 유형 목록 (드롭다운용)
    [CCSFG 2026-11-16 통합 점검] webCC 테이블 이름 shoppt 가 남아 있어 CC1 에 없는 표라 늘 실패(목록이 빈 채로 보임)
    → 매장 유형 등록(shoppt_cret_db, PB d_shoppt_cret)이 쓰는 SHOP_PATTERN 으로"""
    sql = """
    SELECT shoppt_id, shoppt_nm
      FROM shop_pattern WITH(NOLOCK)
     WHERE h_id = ?
       AND live_yn = 'Y'
     ORDER BY sort_no
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id,))
    return _rows_to_dicts(cur)


def fetch_brand_list(conn: pyodbc.Connection, h_id: str, s_id: str):
    """지사 목록 (드롭다운용) — HEADQUARTERS.BRANCH_YN='Y' 본사에서만 의미가 있음"""
    sql = """
    SELECT b_id, b_nm
      FROM BRANCH WITH(NOLOCK)
     WHERE h_id = ?
       AND s_id = ?
       AND live_yn = 'Y'
     ORDER BY sort_no
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id))
    return _rows_to_dicts(cur)


# SHOP 테이블 NOT NULL + DEFAULT 없는 컬럼 (PK 제외)
# DDL 기준: SHOP_BS_AMT, SHOP_STT_AMT (decimal NOT NULL), LIVE_YN (char NOT NULL)
SHOP_INSERT_DEFAULTS = {
    'shop_bs_amt': 0,
    'shop_stt_amt': 0,
    'live_yn': 'Y',
}


def save_shop_rows(conn: pyodbc.Connection, rows: list, username: str):
    """매장 데이터 저장 (INSERT/UPDATE)"""
    cur = conn.cursor()
    saved = 0

    for row in rows:
        h_id = row.get('h_id', '')
        s_id = row.get('s_id', '')
        shop_id = row.get('shop_id', '')
        if not h_id or not s_id or not shop_id:
            continue

        # 기존 행 존재 여부 확인
        cur.execute(
            "SELECT 1 FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?",
            (h_id, s_id, shop_id)
        )
        exists = cur.fetchone()

        # 업데이트 가능한 컬럼 목록
        update_cols = [
            'b_id', 'shop_nm', 'shop_cc_id', 'shop_mst_yn', 'shop_auto_trs_st',
            'shop_onr_nm', 'shop_stt_trs_yn', 'shop_stt_trs_st',
            'shop_stt_trs_svr', 'shop_stt_trs_svr_kd',
            'shop_biz_no', 'shop_key_tel', 'shop_sub_tel', 'shop_fax_tel',
            'shop_zip_id', 'shop_ads_info', 'shop_bcdt', 'shop_bctr',
            'shop_bs_amt', 'shop_stt_amt',
            'shop_bsn_st', 'shop_crc_st', 'shop_stc_st', 'shop_stc_msg_st',
            'shop_uc_dp_st', 'shop_rct_pbs_st', 'shop_cash_rct_st', 'shop_dst_st',
            'shop_tax_st', 'shop_tax_per', 'shop_tax_apl_st',
            'shop_tax_dec_ist', 'shop_tax_dec_ist_st', 'shop_tax_dec_bs_st',
            'shop_sct_odr_ccl_yn', 'shop_sct_gds_ccl_yn',
            'shop_sct_dst_apl_yn', 'shop_sct_stt_apl_yn',
            'shop_sct_odr_st', 'shop_sct_odr_st_bs',
            'shop_sm_amt_st', 'shop_sm_amt_st_ist',
            'shop_svc_yn', 'shop_svc_per', 'shop_svc_st', 'shop_svc_apl_st',
            'shop_tb_mv_prt_st', 'shop_crv_yn', 'shop_stt_usrid_st',
            'shop_vst_1st_nm', 'shop_vst_2nd_nm',
            'shop_vst_jc_st', 'shop_vst_jc_bsn_st',
            'shop_odr_end_no_prt_yn', 'shop_cash_mng_st',
            'shop_tml_card_chk_st', 'cc_live_yn',
            'memo', 'info', 'sort_no', 'live_yn', 'if_id',
            'p_id', 'shop_st', 'shop_suw_id',
            'shop_stbmr_st', 'shop_hq_yn',
            'cc_stk_st', 'shop_soe_uc_kd_id',
            'dn_goods_higher', 'dn_goods_major', 'dn_goods_minor',
            'dn_goods_transform', 'dn_goods', 'dn_shop', 'dn_voucher',
            'dn_discount_minor', 'dn_discount', 'dn_discount_goods',
            'dn_print_form', 'dn_customer_use_style',
            'shoppt_id', 'mobile_rtv_yn', 'etax_shop_nm',
            'dn_suser_schedule', 'dn_suser_minor', 'dn_component',
            'ppce_oln_use_yn', 'tml_use_yn',
            'dn_pos', 'dn_pos_printer_gd',
            'dn_goods_special_minor', 'dn_goods_special',
            'goods_report_st', 'shop_ppc_st', 'shop_ppc_crg_st',
            'shop_sorder_if_id', 'shop_erp_if_id',
            'shop_stt_auto_crg', 'dn_trader', 'dn_online_crg',
            'shop_cc_stock_force_yn',
            'tablet_use_yn', 'dn_file',
            'shop_cs_backup_yn', 'shop_promotion_yn',
            'shop_ppc_m_add_per', 'dn_stock_adjust',
            'cs_tick_mng_shop_yn', 'cs_tick_mng_memo_yn',
            'highorder_callback_url', 'highorder_use_yn',
            'dn_del_pps_minor',
            'shop_open_dt', 'shop_close_dt',
            'qr_order_yn', 'shop_qr_type', 'shop_qr_card_yn',
            'stn_id',
            'shop_lat', 'shop_lng', 'shop_geo_radius',
            'shop_attend_use_yn',
            'shop_stb_trn_yn',
        ]

        # 날짜 컬럼은 빈 문자열이 오면 None으로 변환
        DATE_COLS = {'shop_open_dt', 'shop_close_dt'}
        # 숫자 컬럼은 빈 문자열 → None (DECIMAL/INT 바인딩 오류 방지)
        NUM_COLS = {'shop_lat', 'shop_lng', 'shop_geo_radius'}
        def _norm(col, v):
            if col in DATE_COLS:
                if v is None or v == '':
                    return None
                return str(v)[:10]
            if col in NUM_COLS:
                if v is None or v == '':
                    return None
                try:
                    return float(v) if col in ('shop_lat', 'shop_lng') else int(v)
                except (TypeError, ValueError):
                    return None
            return v

        if exists:
            # UPDATE
            set_parts = []
            vals = []
            for col in update_cols:
                if col in row:
                    set_parts.append(f"{col} = ?")
                    vals.append(_norm(col, row[col]))
            set_parts.append("mod_usrid = ?")
            vals.append(username)
            set_parts.append("mod_dt = GETDATE()")

            vals.extend([h_id, s_id, shop_id])
            sql = f"UPDATE shop SET {', '.join(set_parts)} WHERE h_id = ? AND s_id = ? AND shop_id = ?"
            cur.execute(sql, vals)
        else:
            # INSERT — NOT NULL 컬럼 누락 시 디폴트 채움
            ins_cols = ['h_id', 's_id', 'shop_id']
            ins_vals = [h_id, s_id, shop_id]
            provided = set(ins_cols)
            for col in update_cols:
                if col in row:
                    ins_cols.append(col)
                    ins_vals.append(_norm(col, row[col]))
                    provided.add(col)
            for col, dflt in SHOP_INSERT_DEFAULTS.items():
                if col not in provided:
                    ins_cols.append(col)
                    ins_vals.append(dflt)
            ins_cols.extend(['cret_usrid', 'cret_dt'])
            ins_vals.extend([username, None])  # cret_dt = GETDATE()

            placeholders = ', '.join(['?' if c != 'cret_dt' else 'GETDATE()' for c in ins_cols])
            ins_vals_filtered = [v for c, v in zip(ins_cols, ins_vals) if c != 'cret_dt']
            col_str = ', '.join(ins_cols)
            sql = f"INSERT INTO shop ({col_str}) VALUES ({placeholders})"
            cur.execute(sql, ins_vals_filtered)

        saved += 1

    conn.commit()
    return saved


def delete_shop(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """매장 삭제"""
    cur = conn.cursor()
    cur.execute(
        "DELETE FROM shop WHERE h_id = ? AND s_id = ? AND shop_id = ?",
        (h_id, s_id, shop_id)
    )
    conn.commit()
    return cur.rowcount


def check_shop_id_dup(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """매장ID 중복 체크"""
    cur = conn.cursor()
    cur.execute(
        "SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?",
        (h_id, s_id, shop_id)
    )
    row = cur.fetchone()
    if row:
        columns = [desc[0] for desc in cur.description]
        return _row_to_dict(cur, row) if row else None
    return None


def check_erp_id_dup(conn: pyodbc.Connection, shop_id: str, erp_id: str):
    """ERP 연동 ID 중복 체크 (다른 매장에서 같은 ERP ID 사용 중인지)"""
    if not erp_id:
        return None
    cur = conn.cursor()
    cur.execute(
        "SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE shop_id <> ? AND shop_erp_if_id = ?",
        (shop_id, erp_id)
    )
    row = cur.fetchone()
    if row:
        columns = [desc[0] for desc in cur.description]
        return {col: _convert_value(val) for col, val in zip(columns, row)}
    return None


# ── QR API 토큰 (CUBEQR 단말 인증용) ──────────────────────
# SHOP.SHOP_QR_API_TOKEN 컬럼 관리. shop_token_auth.verify_shop_token 이
# X-Shop-App=CUBEQR 헤더 요청 시 이 컬럼을 조회한다.
# DDL: db_scripts/shop_qr_api_token_alter.sql

def fetch_qr_token(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """QR 토큰 조회. row 없거나 NULL 이면 exists=False.

    토큰 값 자체를 반환하지만 ShopCret 화면에서만 호출하는 관리자 API 이므로
    세션 인증이 보장된 경로다. 일반 조회 API 와는 다르게 의도적 노출.
    """
    cur = conn.cursor()
    cur.execute(
        """
        SELECT SHOP_QR_API_TOKEN, SHOP_QR_API_TOKEN_DT
          FROM SHOP WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
        """,
        (h_id, s_id, shop_id),
    )
    row = cur.fetchone()
    if not row:
        return {"exists": False, "token": None, "token_dt": None}
    token, dt = row[0], row[1]
    return {
        "exists": bool(token),
        "token":  token,
        "token_dt": dt.isoformat() if dt and hasattr(dt, 'isoformat') else dt,
    }


def issue_qr_token(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """QR 토큰 발급/재발급. NEWID() 의 hex 32자(- 제거) 를 LOWER 로 저장.

    기존 토큰이 있으면 덮어씀 → 기존 cubeQR 세션은 무효화됨 (재연결 필요).
    UPDATE 후 새 토큰을 SELECT 하여 반환 (DB 가 단일 진실원).
    """
    cur = conn.cursor()
    cur.execute(
        """
        UPDATE SHOP
           SET SHOP_QR_API_TOKEN    = LOWER(REPLACE(CAST(NEWID() AS NVARCHAR(40)), '-', '')),
               SHOP_QR_API_TOKEN_DT = GETDATE()
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
        """,
        (h_id, s_id, shop_id),
    )
    if cur.rowcount == 0:
        conn.rollback()
        return {"ok": False, "reason": "매장을 찾을 수 없습니다."}
    conn.commit()

    cur.execute(
        """
        SELECT SHOP_QR_API_TOKEN, SHOP_QR_API_TOKEN_DT
          FROM SHOP WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
        """,
        (h_id, s_id, shop_id),
    )
    row = cur.fetchone()
    token = row[0] if row else None
    dt    = row[1] if row else None
    return {
        "ok": True,
        "token":    token,
        "token_dt": dt.isoformat() if dt and hasattr(dt, 'isoformat') else dt,
    }


def revoke_qr_token(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """QR 토큰 회수 (NULL 로 설정). 발급일자도 NULL 로 초기화.

    회수 후 cubeQR 측은 최대 60초 후 (shop_token_auth 캐시 TTL) 401 응답을 받기 시작.
    """
    cur = conn.cursor()
    cur.execute(
        """
        UPDATE SHOP
           SET SHOP_QR_API_TOKEN    = NULL,
               SHOP_QR_API_TOKEN_DT = NULL
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
        """,
        (h_id, s_id, shop_id),
    )
    if cur.rowcount == 0:
        conn.rollback()
        return {"ok": False, "reason": "매장을 찾을 수 없습니다."}
    conn.commit()
    return {"ok": True}
