"""할인 등록 - DB 함수 (d_discount_cret / d_discount_goods_cret)"""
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


# ── 할인 소분류 드롭다운 ─────────────────────────────────────

def fetch_minor_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """할인 소분류 목록 (dstmr_id 드롭다운용)"""
    sql = """
    SELECT dstmr_id, dstmr_nm
    FROM discount_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND shop_id = ?
      AND live_yn = 'Y'
    ORDER BY sort_no, dstmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id)
    return _rows(cur)


# ── 할인 마스터 목록 조회 ────────────────────────────────────

def fetch_discount_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    live_yn: str, dstmr_id: str,
) -> list:
    sql = """
    SELECT
        d.h_id, d.s_id, d.shop_id,
        d.dst_id, d.dst_nm, ISNULL(d.dst_prt_nm, '') AS dst_prt_nm,
        d.dstmr_id, ISNULL(m.dstmr_nm, '') AS dstmr_nm,
        ISNULL(d.dst_ext_yn, 'Y')      AS dst_ext_yn,
        ISNULL(d.dst_st, 'R')          AS dst_st,
        ISNULL(d.dst_per, 0)           AS dst_per,
        ISNULL(d.dst_amt, 0)           AS dst_amt,
        ISNULL(d.dst_trd_st, 'N')      AS dst_trd_st,
        ISNULL(d.dst_trd_amt, 0)       AS dst_trd_amt,
        ISNULL(d.dst_qty_yn, 'N')      AS dst_qty_yn,
        ISNULL(d.dst_apl_amt_st, 'R')  AS dst_apl_amt_st,
        ISNULL(d.dst_min_amt, 0)       AS dst_min_amt,
        ISNULL(d.dst_max_amt, 0)       AS dst_max_amt,
        ISNULL(d.dst_pps_yn, 'N')      AS dst_pps_yn,
        ISNULL(d.dst_dp_yn, 'Y')       AS dst_dp_yn,
        ISNULL(d.dst_auto_yn, 'N')     AS dst_auto_yn,
        ISNULL(d.dst_gd_st, 'N')       AS dst_gd_st,
        ISNULL(d.dst_otd_st, 'N')      AS dst_otd_st,
        ISNULL(d.dst_ovp_yn, 'Y')      AS dst_ovp_yn,
        ISNULL(d.dst_mt_yn, 'Y')       AS dst_mt_yn,
        ISNULL(d.dst_bs_st, 'N')       AS dst_bs_st,
        CONVERT(VARCHAR(10), d.dst_fm_dt, 23) AS dst_fm_dt,
        CONVERT(VARCHAR(10), d.dst_to_dt, 23) AS dst_to_dt,
        ISNULL(d.dst_fm_tm, '0000')    AS dst_fm_tm,
        ISNULL(d.dst_to_tm, '2359')    AS dst_to_tm,
        ISNULL(d.dst_wkd_yn, 'Y')      AS dst_wkd_yn,
        ISNULL(d.dst_mon_yn, 'Y')      AS dst_mon_yn,
        ISNULL(d.dst_tue_yn, 'Y')      AS dst_tue_yn,
        ISNULL(d.dst_wed_yn, 'Y')      AS dst_wed_yn,
        ISNULL(d.dst_thu_yn, 'Y')      AS dst_thu_yn,
        ISNULL(d.dst_fri_yn, 'Y')      AS dst_fri_yn,
        ISNULL(d.dst_sat_yn, 'Y')      AS dst_sat_yn,
        ISNULL(d.dst_sun_yn, 'Y')      AS dst_sun_yn,
        ISNULL(d.dst_hday_yn, 'Y')     AS dst_hday_yn,
        ISNULL(d.live_yn, 'Y')         AS live_yn,
        ISNULL(d.if_id, '')            AS if_id,
        ISNULL(d.memo, '')             AS memo,
        ISNULL(d.info, '')             AS info,
        ISNULL(d.sort_no, 0)           AS sort_no,
        d.cret_usrid, d.cret_dt, d.mod_usrid, d.mod_dt
    FROM discount d WITH(NOLOCK)
    LEFT JOIN discount_minor m WITH(NOLOCK)
           ON d.h_id = m.h_id AND d.s_id = m.s_id
          AND d.shop_id = m.shop_id AND d.dstmr_id = m.dstmr_id
    WHERE d.h_id = ?
      AND d.s_id = ?
      AND d.shop_id = ?
      AND (? = 'N' OR d.live_yn = 'Y')
      AND (? = '' OR d.dstmr_id = ?)
      -- 상품교환권 권종(_GIFT)은 전용 화면에서만 관리한다. 여기서 저장하면
      -- dstmr_id/if_id 가 지워지고 dst_sys_yn 이 'Y' 로 덮여 교환권 매칭이 깨진다.
      AND d.dstmr_id <> '_GIFT'
    ORDER BY d.sort_no, d.dst_nm
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, live_yn, dstmr_id, dstmr_id)
    return _rows(cur)


# ── PK 채번 (내부용) ─────────────────────────────────────────

def _get_last_dst_id(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> str:
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(dst_id), 'S00000')
        FROM discount WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND LEFT(dst_id, 1) = 'S' AND LEN(dst_id) = 6
    """, h_id, s_id, shop_id)
    row = cur.fetchone()
    return row[0] if row and row[0] else 'S00000'


# ── 할인 마스터 저장 ─────────────────────────────────────────

def save_discount_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str, shop_id: str,
) -> int:
    from datetime import datetime
    now = datetime.now()

    seq_base = None
    if any(r.get('_is_new') for r in rows):
        last_id = _get_last_dst_id(conn, h_id, s_id, shop_id)
        try:
            seq_base = int(last_id[1:])
        except Exception:
            seq_base = 0

    cur = conn.cursor()
    saved = 0

    for row in rows:
        is_new = row.get('_is_new', False)
        dst_id = (row.get('dst_id') or '').strip()

        dst_nm     = (row.get('dst_nm') or '').strip()
        dst_prt_nm = (row.get('dst_prt_nm') or '').strip() or dst_nm

        if is_new:
            seq_base += 1
            if seq_base > 99999:
                raise ValueError('할인 ID가 S99999를 초과했습니다.')
            dst_id = f'S{seq_base:05d}'
            cur.execute("""
            INSERT INTO discount (
                h_id, s_id, shop_id, dst_id, dst_nm, dst_prt_nm, dstmr_id,
                dst_ext_yn, dst_st, dst_per, dst_amt,
                dst_trd_st, dst_trd_amt, dst_qty_yn,
                dst_apl_amt_st, dst_min_amt, dst_max_amt,
                dst_pps_yn, dst_dp_yn, dst_auto_yn,
                dst_gd_st, dst_otd_st, dst_ovp_yn, dst_mt_yn, dst_bs_st,
                dst_fm_dt, dst_to_dt, dst_fm_tm, dst_to_tm,
                dst_wkd_yn, dst_mon_yn, dst_tue_yn, dst_wed_yn,
                dst_thu_yn, dst_fri_yn, dst_sat_yn, dst_sun_yn, dst_hday_yn,
                live_yn, if_id, memo, info, sort_no,
                dst_sys_yn,
                cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, shop_id, dst_id,
                dst_nm, dst_prt_nm,
                row.get('dstmr_id', ''),
                row.get('dst_ext_yn', 'Y'),
                row.get('dst_st', 'R'),
                row.get('dst_per') or 0,
                row.get('dst_amt') or 0,
                row.get('dst_trd_st', 'N'),
                row.get('dst_trd_amt') or 0,
                row.get('dst_qty_yn', 'N'),
                row.get('dst_apl_amt_st', 'R'),
                row.get('dst_min_amt') or 0,
                row.get('dst_max_amt') or 0,
                row.get('dst_pps_yn', 'N'),
                row.get('dst_dp_yn', 'Y'),
                row.get('dst_auto_yn', 'N'),
                row.get('dst_gd_st', 'N'),
                row.get('dst_otd_st', 'N'),
                row.get('dst_ovp_yn', 'Y'),
                row.get('dst_mt_yn', 'Y'),
                row.get('dst_bs_st', 'N'),
                row.get('dst_fm_dt') or '2000-01-01',
                row.get('dst_to_dt') or '2099-01-01',
                row.get('dst_fm_tm') or '0000',
                row.get('dst_to_tm') or '2359',
                row.get('dst_wkd_yn', 'Y'),
                row.get('dst_mon_yn', 'Y'),
                row.get('dst_tue_yn', 'Y'),
                row.get('dst_wed_yn', 'Y'),
                row.get('dst_thu_yn', 'Y'),
                row.get('dst_fri_yn', 'Y'),
                row.get('dst_sat_yn', 'Y'),
                row.get('dst_sun_yn', 'Y'),
                row.get('dst_hday_yn', 'Y'),
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                row.get('sort_no') or 0,
                'Y',  # dst_sys_yn: 저장 시 무조건 Y (NOT NULL)
                username, now,
            )
            saved += 1

        else:
            cur.execute("""
            UPDATE discount SET
                dst_nm=?, dst_prt_nm=?, dstmr_id=?,
                dst_ext_yn=?, dst_st=?, dst_per=?, dst_amt=?,
                dst_trd_st=?, dst_trd_amt=?, dst_qty_yn=?,
                dst_apl_amt_st=?, dst_min_amt=?, dst_max_amt=?,
                dst_pps_yn=?, dst_dp_yn=?, dst_auto_yn=?,
                dst_gd_st=?, dst_otd_st=?, dst_ovp_yn=?, dst_mt_yn=?, dst_bs_st=?,
                dst_fm_dt=?, dst_to_dt=?, dst_fm_tm=?, dst_to_tm=?,
                dst_wkd_yn=?, dst_mon_yn=?, dst_tue_yn=?, dst_wed_yn=?,
                dst_thu_yn=?, dst_fri_yn=?, dst_sat_yn=?, dst_sun_yn=?, dst_hday_yn=?,
                live_yn=?, if_id=?, memo=?, info=?, sort_no=?,
                dst_sys_yn='Y',
                mod_usrid=?, mod_dt=?
            WHERE h_id=? AND s_id=? AND shop_id=? AND dst_id=?
            """,
                dst_nm, dst_prt_nm,
                row.get('dstmr_id', ''),
                row.get('dst_ext_yn', 'Y'),
                row.get('dst_st', 'R'),
                row.get('dst_per') or 0,
                row.get('dst_amt') or 0,
                row.get('dst_trd_st', 'N'),
                row.get('dst_trd_amt') or 0,
                row.get('dst_qty_yn', 'N'),
                row.get('dst_apl_amt_st', 'R'),
                row.get('dst_min_amt') or 0,
                row.get('dst_max_amt') or 0,
                row.get('dst_pps_yn', 'N'),
                row.get('dst_dp_yn', 'Y'),
                row.get('dst_auto_yn', 'N'),
                row.get('dst_gd_st', 'N'),
                row.get('dst_otd_st', 'N'),
                row.get('dst_ovp_yn', 'Y'),
                row.get('dst_mt_yn', 'Y'),
                row.get('dst_bs_st', 'N'),
                row.get('dst_fm_dt') or '2000-01-01',
                row.get('dst_to_dt') or '2099-01-01',
                row.get('dst_fm_tm') or '0000',
                row.get('dst_to_tm') or '2359',
                row.get('dst_wkd_yn', 'Y'),
                row.get('dst_mon_yn', 'Y'),
                row.get('dst_tue_yn', 'Y'),
                row.get('dst_wed_yn', 'Y'),
                row.get('dst_thu_yn', 'Y'),
                row.get('dst_fri_yn', 'Y'),
                row.get('dst_sat_yn', 'Y'),
                row.get('dst_sun_yn', 'Y'),
                row.get('dst_hday_yn', 'Y'),
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('info', ''),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, shop_id, dst_id,
            )
            saved += 1

    conn.commit()
    return saved


def delete_discount(
    conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, dst_id: str,
) -> int:
    cur = conn.cursor()
    # 발행된 쿠폰/교환권이 달린 할인은 지우지 않는다. FK 가 없어서 그냥 지우면
    # discount_coupon 행이 통째로 고아가 된다(금액권이면 손실이 크다).
    cur.execute("""
        SELECT COUNT(*) FROM discount_coupon WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND dst_id = ?
    """, h_id, s_id, shop_id, dst_id)
    row = cur.fetchone()
    if row and int(row[0] or 0) > 0:
        raise ValueError(
            f'발행된 쿠폰 {int(row[0]):,}건이 있어 삭제할 수 없습니다. '
            '사용 체크를 해제하세요.')
    cur.execute(
        "DELETE FROM discount WHERE h_id=? AND s_id=? AND shop_id=? AND dst_id=?",
        h_id, s_id, shop_id, dst_id,
    )
    conn.commit()
    return cur.rowcount


# ── 상품 전체 목록 (좌측 패널 dw_2_ts) ──────────────────────

def fetch_goods_all_for_discount(conn: pyodbc.Connection,
                                  h_id: str, s_id: str, shop_id: str):
    """할인 상품 등록용 상품 전체 목록"""
    sql = """
    SELECT gd_id, gd_nm, ISNULL(gd_barcode, '') AS gd_barcode,
           ISNULL(gd_uc, 0) AS gd_uc
    FROM goods WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND live_yn = 'Y'
    ORDER BY sort_no, gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id)
    return _rows(cur)


# ── 할인 상품 목록 조회 ──────────────────────────────────────

def fetch_discount_goods(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    dst_id: str, live_yn: str,
) -> list:
    sql = """
    SELECT
        dg.h_id, dg.s_id, dg.shop_id, dg.dst_id, dg.gd_id,
        ISNULL(g.gd_nm, '') AS gd_nm,
        ISNULL(dg.dstg_st, 'P')   AS dstg_st,
        ISNULL(dg.dstg_per, 0)    AS dstg_per,
        ISNULL(dg.dstg_amt, 0)    AS dstg_amt,
        ISNULL(dg.live_yn, 'Y')   AS live_yn,
        ISNULL(dg.sort_no, 0)     AS sort_no,
        ISNULL(dg.if_id, '')      AS if_id,
        ISNULL(dg.memo, '')       AS memo,
        dg.cret_usrid, dg.cret_dt, dg.mod_usrid, dg.mod_dt
    FROM discount_goods dg WITH(NOLOCK)
    LEFT JOIN goods g WITH(NOLOCK)
           ON dg.h_id = g.h_id AND dg.s_id = g.s_id
          AND dg.shop_id = g.shop_id AND dg.gd_id = g.gd_id
    WHERE dg.h_id = ?
      AND dg.s_id = ?
      AND dg.shop_id = ?
      AND dg.dst_id = ?
      AND (? = 'N' OR dg.live_yn = 'Y')
    ORDER BY dg.sort_no, dg.gd_id
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, dst_id, live_yn)
    return _rows(cur)


def save_discount_goods_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str, shop_id: str,
) -> int:
    from datetime import datetime
    now = datetime.now()
    cur = conn.cursor()
    saved = 0

    for row in rows:
        is_new = row.get('_is_new', False)
        dst_id = (row.get('dst_id') or '').strip()
        gd_id  = (row.get('gd_id')  or '').strip()

        if is_new:
            cur.execute("""
            INSERT INTO discount_goods (
                h_id, s_id, shop_id, dst_id, gd_id,
                dstg_st, dstg_per, dstg_amt,
                live_yn, sort_no, if_id, memo, cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, shop_id, dst_id, gd_id,
                row.get('dstg_st', 'P'),
                row.get('dstg_per') or 0,
                row.get('dstg_amt') or 0,
                row.get('live_yn', 'Y'),
                row.get('sort_no') or 0,
                row.get('if_id', ''),
                row.get('memo', ''),
                username, now,
            )
            saved += 1

        else:
            cur.execute("""
            UPDATE discount_goods SET
                dstg_st=?, dstg_per=?, dstg_amt=?,
                live_yn=?, sort_no=?, if_id=?, memo=?, mod_usrid=?, mod_dt=?
            WHERE h_id=? AND s_id=? AND shop_id=? AND dst_id=? AND gd_id=?
            """,
                row.get('dstg_st', 'P'),
                row.get('dstg_per') or 0,
                row.get('dstg_amt') or 0,
                row.get('live_yn', 'Y'),
                row.get('sort_no') or 0,
                row.get('if_id', ''),
                row.get('memo', ''),
                username, now,
                h_id, s_id, shop_id, dst_id, gd_id,
            )
            saved += 1

    conn.commit()
    return saved


def delete_discount_goods(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str, dst_id: str, gd_id: str,
) -> int:
    cur = conn.cursor()
    cur.execute(
        "DELETE FROM discount_goods WHERE h_id=? AND s_id=? AND shop_id=? AND dst_id=? AND gd_id=?",
        h_id, s_id, shop_id, dst_id, gd_id,
    )
    conn.commit()
    return cur.rowcount
