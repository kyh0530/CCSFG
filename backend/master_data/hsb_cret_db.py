"""본사/브랜드/지사 등록 - DB 함수 (d_headquarters_cret / d_subsidiary_cret / d_branch_cret)"""
from decimal import Decimal
import pyodbc


def _cv(val):
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows(cur):
    cols = [d[0].lower() for d in cur.description]
    return [{c: _cv(v) for c, v in zip(cols, row)} for row in cur.fetchall()]


# ────────────────────────────────────────────────────────────
# 본사 (headquarters)
# ────────────────────────────────────────────────────────────

def fetch_hq_list(conn: pyodbc.Connection, live_yn: str, p_id: str) -> list:
    """본사 목록 조회
    live_yn='Y' → 사용중(live_yn='Y')만 / 'N' → 전체
    """
    sql = """
    SELECT h_id, h_nm, dealer_id, h_tel, live_yn, p_id, sort_no,
           branch_yn, h_ppc_len, bsn_close_yn, bbs_yn, erp_if_yn,
           ISNULL(sorder_env_st, 'B')        AS sorder_env_st,
           ISNULL(vacs_yn, 'N')              AS vacs_yn,
           ISNULL(bbs_download_yn, 'N')      AS bbs_download_yn,
           ISNULL(suser_breaktime_yn, 'N')   AS suser_breaktime_yn,
           ISNULL(cs_pnt_mng_yn, 'N')        AS cs_pnt_mng_yn,
           ISNULL(cs_tel_dup_check_yn, 'N')  AS cs_tel_dup_check_yn,
           ISNULL(sms_id, '')                AS sms_id,
           ISNULL(sms_tel_nb, '')            AS sms_tel_nb,
           ISNULL(MOBILE_BBS_YN, 'N')        AS mobile_bbs_yn,
           ISNULL(PPC_USE_SHOP_YN, 'N')      AS ppc_use_shop_yn,
           ISNULL(stock_env_st, 'N')         AS stock_env_st,
           ISNULL(kakao_id, '')              AS kakao_id,
           ISNULL(H_PPC_TEL_SCT_YN, 'N')    AS h_ppc_tel_sct_yn,
           ISNULL(H_PPC_M_ADD_YN, 'N')      AS h_ppc_m_add_yn,
           ISNULL(H_PPC_M_ADD_PER, 0)       AS h_ppc_m_add_per,
           ISNULL(VOUCHER_SERIAL_YN, 'N')    AS voucher_serial_yn,
           if_id, memo, info,
           cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM headquarters WITH(NOLOCK)
    WHERE (? = 'N' OR live_yn = 'Y')
      AND (? = '' OR ISNULL(p_id, '') = ?)
    ORDER BY sort_no, h_id
    """
    cur = conn.cursor()
    cur.execute(sql, live_yn, p_id, p_id)
    return _rows(cur)


def fetch_hq_select(conn: pyodbc.Connection, p_id: str) -> list:
    """본사 드롭다운 목록 (Tab2/Tab3 선택용)"""
    sql = """
    SELECT h_id, h_nm
    FROM headquarters WITH(NOLOCK)
    WHERE live_yn = 'Y'
      AND (? = '' OR ISNULL(p_id, '') = ?)
    ORDER BY sort_no, h_id
    """
    cur = conn.cursor()
    cur.execute(sql, p_id, p_id)
    return _rows(cur)


def _gen_hq_id(conn: pyodbc.Connection) -> str:
    """본사 ID 자동 채번 (CA + 연도2자리 + 시퀀스3자리, 예: CA26001)"""
    from datetime import datetime
    yy = datetime.now().strftime('%y')
    prefix = 'CA' + yy
    cur = conn.cursor()
    cur.execute(
        "SELECT ISNULL(MAX(h_id), ?) FROM headquarters WITH(NOLOCK) WHERE LEFT(h_id, 4) = ?",
        prefix + '000', prefix
    )
    row = cur.fetchone()
    last_id = row[0] if row and row[0] else prefix + '000'
    return int(last_id[-3:])   # 마지막 시퀀스 숫자 반환


def save_hq_rows(conn: pyodbc.Connection, rows: list, username: str, p_id: str) -> int:
    """본사 INSERT/UPDATE"""
    from datetime import datetime
    now = datetime.now()
    yy = now.strftime('%y')
    prefix = 'CA' + yy

    # 신규 행이 있으면 현재 MAX h_id 조회 (1회)
    seq = None
    if any(r.get('_is_new') for r in rows):
        seq = _gen_hq_id(conn)

    cur = conn.cursor()
    saved = 0

    for row in rows:
        is_new = row.get('_is_new', False)
        h_id = (row.get('h_id') or '').strip()

        if is_new:
            if not h_id:
                seq += 1
                h_id = prefix + str(seq).zfill(3)
            cur.execute("""
            INSERT INTO headquarters (
                h_id, h_nm, dealer_id, h_tel, live_yn, p_id, sort_no,
                branch_yn, h_ppc_len, bsn_close_yn, bbs_yn, erp_if_yn,
                sorder_env_st, vacs_yn, bbs_download_yn, suser_breaktime_yn,
                cs_pnt_mng_yn, cs_tel_dup_check_yn, sms_id, sms_tel_nb,
                MOBILE_BBS_YN, PPC_USE_SHOP_YN, stock_env_st, kakao_id,
                H_PPC_TEL_SCT_YN, H_PPC_M_ADD_YN, H_PPC_M_ADD_PER, VOUCHER_SERIAL_YN,
                if_id, memo, info, cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id,
                row.get('h_nm', ''),
                row.get('dealer_id') or p_id,
                row.get('h_tel', ''),
                row.get('live_yn', 'Y'),
                p_id,
                row.get('sort_no') or 0,
                row.get('branch_yn', 'N'),
                row.get('h_ppc_len') or 0,
                row.get('bsn_close_yn', 'N'),
                row.get('bbs_yn', 'N'),
                row.get('erp_if_yn', 'N'),
                row.get('sorder_env_st', 'B'),
                row.get('vacs_yn', 'N'),
                row.get('bbs_download_yn', 'N'),
                row.get('suser_breaktime_yn', 'N'),
                row.get('cs_pnt_mng_yn', 'N'),
                row.get('cs_tel_dup_check_yn', 'N'),
                row.get('sms_id', ''),
                row.get('sms_tel_nb', ''),
                row.get('mobile_bbs_yn', 'N'),
                row.get('ppc_use_shop_yn', 'N'),
                row.get('stock_env_st', 'N'),
                row.get('kakao_id', ''),
                row.get('h_ppc_tel_sct_yn', 'N'),
                row.get('h_ppc_m_add_yn', 'N'),
                row.get('h_ppc_m_add_per') or 0,
                row.get('voucher_serial_yn', 'N'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                username, now,
            )
            saved += 1

        elif row.get('_dirty'):
            cur.execute("""
            UPDATE headquarters SET
                h_nm=?, dealer_id=?, h_tel=?, live_yn=?, p_id=?, sort_no=?,
                branch_yn=?, h_ppc_len=?, bsn_close_yn=?, bbs_yn=?, erp_if_yn=?,
                sorder_env_st=?, vacs_yn=?, bbs_download_yn=?, suser_breaktime_yn=?,
                cs_pnt_mng_yn=?, cs_tel_dup_check_yn=?, sms_id=?, sms_tel_nb=?,
                MOBILE_BBS_YN=?, PPC_USE_SHOP_YN=?, stock_env_st=?, kakao_id=?,
                H_PPC_TEL_SCT_YN=?, H_PPC_M_ADD_YN=?, H_PPC_M_ADD_PER=?, VOUCHER_SERIAL_YN=?,
                if_id=?, memo=?, info=?, mod_usrid=?, mod_dt=?
            WHERE h_id=?
            """,
                row.get('h_nm', ''),
                row.get('dealer_id', ''),
                row.get('h_tel', ''),
                row.get('live_yn', 'Y'),
                row.get('p_id') or p_id,
                row.get('sort_no') or 0,
                row.get('branch_yn', 'N'),
                row.get('h_ppc_len') or 0,
                row.get('bsn_close_yn', 'N'),
                row.get('bbs_yn', 'N'),
                row.get('erp_if_yn', 'N'),
                row.get('sorder_env_st', 'B'),
                row.get('vacs_yn', 'N'),
                row.get('bbs_download_yn', 'N'),
                row.get('suser_breaktime_yn', 'N'),
                row.get('cs_pnt_mng_yn', 'N'),
                row.get('cs_tel_dup_check_yn', 'N'),
                row.get('sms_id', ''),
                row.get('sms_tel_nb', ''),
                row.get('mobile_bbs_yn', 'N'),
                row.get('ppc_use_shop_yn', 'N'),
                row.get('stock_env_st', 'N'),
                row.get('kakao_id', ''),
                row.get('h_ppc_tel_sct_yn', 'N'),
                row.get('h_ppc_m_add_yn', 'N'),
                row.get('h_ppc_m_add_per') or 0,
                row.get('voucher_serial_yn', 'N'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                username, now,
                h_id,
            )
            saved += 1

    conn.commit()
    return saved


def delete_hq(conn: pyodbc.Connection, h_id: str) -> int:
    cur = conn.cursor()
    cur.execute("DELETE FROM headquarters WHERE h_id = ?", h_id)
    conn.commit()
    return cur.rowcount


# ────────────────────────────────────────────────────────────
# 브랜드 (subsidiary)
# ────────────────────────────────────────────────────────────

def fetch_sub_list(conn: pyodbc.Connection, h_id: str, live_yn: str) -> list:
    """브랜드 목록 조회"""
    sql = """
    SELECT H_ID, S_ID, S_NM, S_KEY_TEL, S_ADS_INFO, S_BCTR, S_BCDT,
           S_ONR_NM, S_BIZ_NO, S_FAX_TEL, LIVE_YN,
           ISNULL(S_PPC_TEL_SCT_YN, '')  AS s_ppc_tel_sct_yn,
           ISNULL(S_PPC_M_ADD_YN, '')    AS s_ppc_m_add_yn,
           ISNULL(S_PPC_M_ADD_PER, 0)   AS s_ppc_m_add_per,
           ISNULL(S_GOODS_ST, 'S')       AS s_goods_st,
           ISNULL(S_STOCK_MOVE_JC, 'Y') AS s_stock_move_jc,
           ISNULL(BSN_TYPE,    'FOOD')   AS bsn_type,
           ISNULL(QR_ORDER_YN, 'N')      AS qr_order_yn,
           ISNULL(TABLET_YN,   'N')      AS tablet_yn,
           ISNULL(KIOSK_YN,    'N')      AS kiosk_yn,
           SORT_NO, IF_ID, MEMO, INFO,
           CRET_USRID, CRET_DT, MOD_USRID, MOD_DT
    FROM subsidiary WITH(NOLOCK)
    WHERE (? = 'N' OR LIVE_YN = 'Y')
      AND H_ID = CASE ? WHEN '' THEN H_ID ELSE ? END
    ORDER BY SORT_NO, H_ID, S_ID
    """
    cur = conn.cursor()
    cur.execute(sql, live_yn, h_id, h_id)
    return _rows(cur)


def fetch_sub_select(conn: pyodbc.Connection, h_id: str) -> list:
    """브랜드 드롭다운 목록 (Tab3 선택용)"""
    sql = """
    SELECT h_id, s_id, s_nm
    FROM subsidiary WITH(NOLOCK)
    WHERE live_yn = 'Y'
      AND H_ID = CASE ? WHEN '' THEN H_ID ELSE ? END
    ORDER BY sort_no, s_id
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, h_id)
    return _rows(cur)


def save_sub_rows(conn: pyodbc.Connection, rows: list, username: str) -> int:
    """브랜드 INSERT/UPDATE"""
    from datetime import datetime
    now = datetime.now()
    cur = conn.cursor()
    saved = 0

    for row in rows:
        is_new = row.get('_is_new', False)
        h_id = (row.get('h_id') or '').strip()
        s_id = (row.get('s_id') or '').strip()

        # null 처리: 빈 문자열 → None (nchar 컬럼 호환)
        ppc_tel = row.get('s_ppc_tel_sct_yn') or None
        ppc_add = row.get('s_ppc_m_add_yn') or None
        ppc_per = row.get('s_ppc_m_add_per') or None

        if is_new:
            cur.execute("""
            INSERT INTO subsidiary (
                H_ID, S_ID, S_NM, S_KEY_TEL, S_ADS_INFO, S_BCTR, S_BCDT,
                S_ONR_NM, S_BIZ_NO, S_FAX_TEL, LIVE_YN, IF_ID, MEMO, INFO,
                SORT_NO, S_STOCK_MOVE_JC,
                S_PPC_TEL_SCT_YN, S_PPC_M_ADD_YN, S_PPC_M_ADD_PER, S_GOODS_ST,
                BSN_TYPE, QR_ORDER_YN, TABLET_YN, KIOSK_YN,
                CRET_USRID, CRET_DT
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id,
                row.get('s_nm', ''),
                row.get('s_key_tel', ''),
                row.get('s_ads_info', ''),
                row.get('s_bctr', ''),
                row.get('s_bcdt', ''),
                row.get('s_onr_nm', ''),
                row.get('s_biz_no', ''),
                row.get('s_fax_tel', ''),
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                row.get('sort_no') or 0,
                row.get('s_stock_move_jc', 'Y'),
                ppc_tel, ppc_add, ppc_per,
                row.get('s_goods_st', 'S'),
                row.get('bsn_type',    'FOOD'),
                row.get('qr_order_yn', 'N'),
                row.get('tablet_yn',   'N'),
                row.get('kiosk_yn',    'N'),
                username, now,
            )
            saved += 1

        elif row.get('_dirty'):
            cur.execute("""
            UPDATE subsidiary SET
                S_NM=?, S_KEY_TEL=?, S_ADS_INFO=?, S_BCTR=?, S_BCDT=?,
                S_ONR_NM=?, S_BIZ_NO=?, S_FAX_TEL=?, LIVE_YN=?, IF_ID=?, MEMO=?, INFO=?,
                SORT_NO=?, S_STOCK_MOVE_JC=?,
                S_PPC_TEL_SCT_YN=?, S_PPC_M_ADD_YN=?, S_PPC_M_ADD_PER=?, S_GOODS_ST=?,
                BSN_TYPE=?, QR_ORDER_YN=?, TABLET_YN=?, KIOSK_YN=?,
                MOD_USRID=?, MOD_DT=?
            WHERE H_ID=? AND S_ID=?
            """,
                row.get('s_nm', ''),
                row.get('s_key_tel', ''),
                row.get('s_ads_info', ''),
                row.get('s_bctr', ''),
                row.get('s_bcdt', ''),
                row.get('s_onr_nm', ''),
                row.get('s_biz_no', ''),
                row.get('s_fax_tel', ''),
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                row.get('sort_no') or 0,
                row.get('s_stock_move_jc', 'Y'),
                ppc_tel, ppc_add, ppc_per,
                row.get('s_goods_st', 'S'),
                row.get('bsn_type',    'FOOD'),
                row.get('qr_order_yn', 'N'),
                row.get('tablet_yn',   'N'),
                row.get('kiosk_yn',    'N'),
                username, now,
                h_id, s_id,
            )
            saved += 1

    conn.commit()
    return saved


def delete_sub(conn: pyodbc.Connection, h_id: str, s_id: str) -> int:
    cur = conn.cursor()
    cur.execute("DELETE FROM subsidiary WHERE H_ID=? AND S_ID=?", h_id, s_id)
    conn.commit()
    return cur.rowcount


# ────────────────────────────────────────────────────────────
# 지사 (branch)
# ────────────────────────────────────────────────────────────

def fetch_branch_list(conn: pyodbc.Connection, h_id: str, s_id: str, live_yn: str) -> list:
    """지사 목록 조회"""
    sql = """
    SELECT H_ID, S_ID, B_ID, B_NM, LIVE_YN, IF_ID, MEMO, INFO, SORT_NO,
           CRET_USRID, CRET_DT, MOD_USRID, MOD_DT
    FROM branch WITH(NOLOCK)
    WHERE (? = 'N' OR LIVE_YN = 'Y')
      AND H_ID = CASE ? WHEN '' THEN H_ID ELSE ? END
      AND S_ID = CASE ? WHEN '' THEN S_ID ELSE ? END
    ORDER BY SORT_NO, H_ID, S_ID, B_ID
    """
    cur = conn.cursor()
    cur.execute(sql, live_yn, h_id, h_id, s_id, s_id)
    return _rows(cur)


def save_branch_rows(conn: pyodbc.Connection, rows: list, username: str) -> int:
    """지사 INSERT/UPDATE"""
    from datetime import datetime
    now = datetime.now()
    cur = conn.cursor()
    saved = 0

    for row in rows:
        is_new = row.get('_is_new', False)
        h_id = (row.get('h_id') or '').strip()
        s_id = (row.get('s_id') or '').strip()
        b_id = (row.get('b_id') or '').strip()

        if is_new:
            cur.execute("""
            INSERT INTO branch (H_ID, S_ID, B_ID, B_NM, LIVE_YN, IF_ID, MEMO, INFO, SORT_NO, CRET_USRID, CRET_DT)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, b_id,
                row.get('b_nm', ''),
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                row.get('sort_no') or 0,
                username, now,
            )
            saved += 1

        elif row.get('_dirty'):
            cur.execute("""
            UPDATE branch SET
                B_NM=?, LIVE_YN=?, IF_ID=?, MEMO=?, INFO=?, SORT_NO=?, MOD_USRID=?, MOD_DT=?
            WHERE H_ID=? AND S_ID=? AND B_ID=?
            """,
                row.get('b_nm', ''),
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, b_id,
            )
            saved += 1

    conn.commit()
    return saved


def delete_branch(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str) -> int:
    cur = conn.cursor()
    cur.execute("DELETE FROM branch WHERE H_ID=? AND S_ID=? AND B_ID=?", h_id, s_id, b_id)
    conn.commit()
    return cur.rowcount
