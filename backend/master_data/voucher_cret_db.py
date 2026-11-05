"""상품권 등록 - DB 함수 (d_voucher_cret / d_voucher_minor_cret / d_voucher_serial_cret)"""
from decimal import Decimal
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)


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


# ── 상품권 분류 드롭다운 (DDDW) ──────────────────────────────

def fetch_minor_dddw(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """상품권 분류 목록 (vcr_minor_id 드롭다운용)"""
    sql = """
    SELECT vcr_id, vcr_nm
    FROM voucher WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
      AND ISNULL(live_yn, 'Y') = 'Y'
      AND ISNULL(vcr_minor_yn, 'N') = 'Y'
    ORDER BY sort_no, vcr_id
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id]))
    return _rows(cur)


# ── 탭1: 상품권 목록 조회 ────────────────────────────────────

def fetch_voucher_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str, live_yn: str,
) -> list:
    sql = """
    SELECT h_id, s_id, shop_id,
        vcr_id, vcr_nm,
        ISNULL(vcr_amt, 0)            AS vcr_amt,
        ISNULL(vcr_st, 'N')           AS vcr_st,
        ISNULL(vcr_avb_day, 0)        AS vcr_avb_day,
        ISNULL(vcr_pbs_cp, 0)         AS vcr_pbs_cp,
        ISNULL(vcr_cash_rct_yn, 'N')  AS vcr_cash_rct_yn,
        ISNULL(vcr_blc_rfd_st, 'N')   AS vcr_blc_rfd_st,
        ISNULL(vcr_blc_rfd_per, 0)    AS vcr_blc_rfd_per,
        ISNULL(vcr_accdt_yn, 'N')     AS vcr_accdt_yn,
        ISNULL(vcr_mlt_yn, 'Y')       AS vcr_mlt_yn,
        ISNULL(vcr_pps_yn, 'N')       AS vcr_pps_yn,
        ISNULL(vcr_minor_id, '')      AS vcr_minor_id,
        ISNULL(live_yn, 'Y')          AS live_yn,
        ISNULL(if_id, '')             AS if_id,
        ISNULL(memo, '')              AS memo,
        ISNULL(sort_no, 0)            AS sort_no,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM voucher WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
      AND ISNULL(vcr_minor_yn, 'N') = 'N'
      AND live_yn = CASE WHEN ? = 'A' THEN live_yn ELSE ? END
    ORDER BY sort_no, vcr_id, vcr_nm
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, live_yn, live_yn]))
    return _rows(cur)


# ── PK 채번: 상품권 ID (V0001~V9999) ────────────────────────

def _next_vcr_id(conn: pyodbc.Connection, h_id: str, s_id: str, prefix: str) -> str:
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(vcr_id), ?+'0000')
        FROM voucher WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND LEFT(vcr_id, 1) = ?
          AND SUBSTRING(vcr_id, 2, 4) > '0'
          AND SUBSTRING(vcr_id, 2, 4) < '9999'
    """, prefix, h_id, s_id, prefix)
    row = cur.fetchone()
    last = row[0] if row and row[0] else prefix + '0000'
    try:
        seq = int(last[1:])
    except Exception:
        seq = 0
    return seq


# ── 탭1: 상품권 저장 ──────────────────────────────────────────

def save_voucher_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str, shop_id: str,
) -> int:
    from datetime import datetime
    now = datetime.now()

    seq_base = None
    if any(r.get('_is_new') for r in rows):
        seq_base = _next_vcr_id(conn, h_id, s_id, 'V')

    cur = conn.cursor()
    saved = 0

    for row in rows:
        is_new = row.get('_is_new', False)
        vcr_id = (row.get('vcr_id') or '').strip()

        if is_new:
            seq_base += 1
            if seq_base > 9999:
                raise ValueError('상품권 ID가 V9999를 초과했습니다.')
            vcr_id = f'V{seq_base:04d}'
            cur.execute("""
            INSERT INTO voucher (
                h_id, s_id, shop_id, vcr_id, vcr_nm, vcr_amt,
                vcr_st, vcr_avb_day, vcr_pbs_cp,
                vcr_cash_rct_yn, vcr_blc_rfd_st, vcr_blc_rfd_per,
                vcr_accdt_yn, vcr_mlt_yn, vcr_pps_yn,
                vcr_minor_id, vcr_minor_yn,
                live_yn, if_id, memo, sort_no,
                cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, shop_id, vcr_id,
                (row.get('vcr_nm') or '').strip(),
                row.get('vcr_amt') or 0,
                row.get('vcr_st', 'N'),
                row.get('vcr_avb_day') or 0,
                row.get('vcr_pbs_cp') or 0,
                row.get('vcr_cash_rct_yn', 'N'),
                row.get('vcr_blc_rfd_st', 'N'),
                row.get('vcr_blc_rfd_per') or 0,
                row.get('vcr_accdt_yn', 'N'),
                row.get('vcr_mlt_yn', 'Y'),
                row.get('vcr_pps_yn', 'N'),
                row.get('vcr_minor_id', ''),
                'N',
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('sort_no') or 0,
                username, now,
            )
            saved += 1

        elif row.get('_dirty'):
            cur.execute("""
            UPDATE voucher SET
                vcr_nm=?, vcr_amt=?,
                vcr_st=?, vcr_avb_day=?, vcr_pbs_cp=?,
                vcr_cash_rct_yn=?, vcr_blc_rfd_st=?, vcr_blc_rfd_per=?,
                vcr_accdt_yn=?, vcr_mlt_yn=?, vcr_pps_yn=?,
                vcr_minor_id=?,
                live_yn=?, if_id=?, memo=?, sort_no=?,
                mod_usrid=?, mod_dt=?
            WHERE h_id=? AND s_id=? AND shop_id=? AND vcr_id=?
            """,
                (row.get('vcr_nm') or '').strip(),
                row.get('vcr_amt') or 0,
                row.get('vcr_st', 'N'),
                row.get('vcr_avb_day') or 0,
                row.get('vcr_pbs_cp') or 0,
                row.get('vcr_cash_rct_yn', 'N'),
                row.get('vcr_blc_rfd_st', 'N'),
                row.get('vcr_blc_rfd_per') or 0,
                row.get('vcr_accdt_yn', 'N'),
                row.get('vcr_mlt_yn', 'Y'),
                row.get('vcr_pps_yn', 'N'),
                row.get('vcr_minor_id', ''),
                row.get('live_yn', 'Y'),
                row.get('if_id', ''),
                row.get('memo', ''),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, shop_id, vcr_id,
            )
            saved += 1

    conn.commit()
    return saved


# ── 탭2: 발행용 상품권 목록 (vcr_st='S'만 필터) ─────────────

def fetch_voucher_serial_master(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
) -> list:
    sql = """
    SELECT h_id, s_id, shop_id,
        vcr_id, vcr_nm,
        ISNULL(vcr_amt, 0)       AS vcr_amt,
        ISNULL(vcr_avb_day, 0)   AS vcr_avb_day,
        ISNULL(vcr_pbs_cp, 0)    AS vcr_pbs_cp,
        ISNULL(live_yn, 'Y')     AS live_yn
    FROM voucher WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
      AND ISNULL(vcr_minor_yn, 'N') = 'N'
      AND live_yn = 'Y'
      AND vcr_st = 'S'
    ORDER BY sort_no, vcr_id
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id]))
    return _rows(cur)


# ── 탭2: 시리얼 목록 조회 ────────────────────────────────────

def fetch_serial_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str, vcr_id: str,
) -> list:
    sql = """
    SELECT vs.h_id, vs.s_id, vs.shop_id, vs.vcr_id,
        vs.vcrs_no,
        vs.vcrs_fm_dt, vs.vcrs_to_dt,
        ISNULL(vs.bsn_use_yn, 'C') AS bsn_use_yn,
        vs.bsn_use_dt,
        ISNULL((SELECT shop_nm FROM shop WITH(NOLOCK)
                WHERE shop.h_id = vs.h_id AND shop.s_id = vs.s_id
                  AND shop.shop_id = vs.bsn_shop_id), '') AS bsn_shop_nm,
        vs.bsn_dt,
        ISNULL(vs.live_yn, 'Y') AS live_yn,
        ISNULL(vs.memo, '')     AS memo,
        ISNULL(vs.vcr_fm_shop_id, '') AS vcr_fm_shop_id,
        CASE WHEN ISNULL(vs.vcr_fm_shop_id, '') <> '' THEN
            ISNULL((SELECT shop_nm FROM shop WITH(NOLOCK)
                    WHERE h_id = vs.h_id AND s_id = vs.s_id
                      AND shop_id = vs.vcr_fm_shop_id), '본사')
        ELSE '' END AS vcr_fm_shop_nm,
        vs.cret_usrid, vs.cret_dt, vs.mod_usrid, vs.mod_dt
    FROM voucher_serial vs WITH(NOLOCK)
    WHERE vs.h_id = ? AND vs.s_id = ?
      AND vs.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN vs.shop_id ELSE ? END
      AND vs.vcr_id = ?
    ORDER BY vs.bsn_use_yn, vs.vcrs_fm_dt, vs.vcr_id, vs.vcrs_no
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, vcr_id]))
    return _rows(cur)


# ── 탭2: 시리얼 생성 (랜덤 번호 n건 INSERT) ─────────────────

def generate_serials(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    vcr_id: str, count: int, pbs_cp: int, username: str,
) -> int:
    """pbs_cp 자릿수의 랜덤 시리얼 번호를 count건 생성"""
    import random
    from datetime import datetime
    now = datetime.now()

    if pbs_cp < 5 or pbs_cp > 10:
        raise ValueError('상품권 자릿수는 5~10자리만 가능합니다.')
    if count < 1 or count > 5000:
        raise ValueError('생성 수량은 1~5000건만 가능합니다.')

    cur = conn.cursor()
    # 기존 시리얼 번호 조회 (중복 방지)
    cur.execute("""
        SELECT vcrs_no FROM voucher_serial WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND vcr_id = ?
    """, h_id, s_id, shop_id, vcr_id)
    existing = {r[0] for r in cur.fetchall()}

    max_val = 10 ** pbs_cp - 1
    generated = 0

    for i in range(count):
        # 중복되지 않는 랜덤 번호 생성
        for _attempt in range(100):
            num = random.randint(1, max_val)
            vcrs_no = str(num).zfill(pbs_cp)
            if vcrs_no not in existing:
                break
        else:
            raise ValueError('시리얼 번호 생성 실패: 중복이 너무 많습니다.')

        existing.add(vcrs_no)
        cur.execute("""
        INSERT INTO voucher_serial (
            h_id, s_id, shop_id, vcr_id, vcrs_no,
            live_yn, cret_usrid, cret_dt
        ) VALUES (?,?,?,?,?,?,?,?)
        """,
            h_id, s_id, shop_id, vcr_id, vcrs_no,
            'Y', username, now,
        )
        generated += 1

    conn.commit()
    return generated


# ── 탭2: 시리얼 반출 (선택된 시리얼에 반출일/매장 세팅) ──────

def issue_serials(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    vcr_id: str, vcrs_nos: list,
    fm_shop_id: str, avb_day: int, username: str,
) -> int:
    from datetime import datetime, timedelta, date
    now = datetime.now()
    today = date.today()
    to_dt = today + timedelta(days=avb_day) if avb_day > 0 else date(2099, 12, 31)

    cur = conn.cursor()
    issued = 0
    for vcrs_no in vcrs_nos:
        cur.execute("""
        UPDATE voucher_serial SET
            vcrs_fm_dt = ?,
            vcrs_to_dt = ?,
            vcr_fm_shop_id = ?,
            vcr_fm_shop_nm = ISNULL((SELECT shop_nm FROM shop WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?), '본사'),
            mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND vcr_id = ? AND vcrs_no = ?
          AND ISNULL(bsn_use_yn, 'C') <> 'Y'
          AND (vcrs_fm_dt IS NULL OR vcrs_fm_dt = '')
        """,
            today, to_dt,
            fm_shop_id,
            h_id, s_id, fm_shop_id,
            username, now,
            h_id, s_id, shop_id, vcr_id, vcrs_no,
        )
        issued += cur.rowcount

    conn.commit()
    return issued


# ── 탭2: 시리얼 반출 취소 (다건) ─────────────────────────────

def cancel_serial_issue(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    vcr_id: str, vcrs_nos: list, username: str,
) -> int:
    from datetime import datetime
    now = datetime.now()
    cur = conn.cursor()
    cancelled = 0
    for vcrs_no in vcrs_nos:
        cur.execute("""
        UPDATE voucher_serial SET
            vcrs_fm_dt = NULL, vcrs_to_dt = NULL,
            vcr_fm_shop_id = NULL, vcr_fm_shop_nm = NULL,
            mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND vcr_id = ? AND vcrs_no = ?
          AND ISNULL(bsn_use_yn, 'C') <> 'Y'
        """,
            username, now,
            h_id, s_id, shop_id, vcr_id, vcrs_no,
        )
        cancelled += cur.rowcount

    conn.commit()
    return cancelled


# ── 탭3: 상품권 분류 목록 조회 ───────────────────────────────

def fetch_minor_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str, live_yn: str,
) -> list:
    sql = """
    SELECT h_id, s_id, shop_id,
        vcr_id, vcr_nm,
        ISNULL(sort_no, 0)       AS sort_no,
        ISNULL(live_yn, 'Y')     AS live_yn,
        ISNULL(memo, '')         AS memo,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM voucher WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
      AND ISNULL(vcr_minor_yn, 'N') = 'Y'
      AND live_yn = CASE WHEN ? = 'A' THEN live_yn ELSE ? END
    ORDER BY sort_no, vcr_id, vcr_nm
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, live_yn, live_yn]))
    return _rows(cur)


# ── 탭3: 상품권 분류 저장 ────────────────────────────────────

def save_minor_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str, shop_id: str,
) -> int:
    from datetime import datetime
    now = datetime.now()

    seq_base = None
    if any(r.get('_is_new') for r in rows):
        seq_base = _next_vcr_id(conn, h_id, s_id, 'M')

    cur = conn.cursor()
    saved = 0

    for row in rows:
        is_new = row.get('_is_new', False)
        vcr_id = (row.get('vcr_id') or '').strip()

        if is_new:
            seq_base += 1
            if seq_base > 9999:
                raise ValueError('상품권 분류 ID가 M9999를 초과했습니다.')
            vcr_id = f'M{seq_base:04d}'
            cur.execute("""
            INSERT INTO voucher (
                h_id, s_id, shop_id, vcr_id, vcr_nm,
                vcr_amt, vcr_minor_yn,
                live_yn, memo, sort_no,
                cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, shop_id, vcr_id,
                (row.get('vcr_nm') or '').strip(),
                0, 'Y',
                row.get('live_yn', 'Y'),
                row.get('memo', ''),
                row.get('sort_no') or 0,
                username, now,
            )
            saved += 1

        elif row.get('_dirty'):
            cur.execute("""
            UPDATE voucher SET
                vcr_nm=?, live_yn=?, memo=?, sort_no=?,
                mod_usrid=?, mod_dt=?
            WHERE h_id=? AND s_id=? AND shop_id=? AND vcr_id=?
            """,
                (row.get('vcr_nm') or '').strip(),
                row.get('live_yn', 'Y'),
                row.get('memo', ''),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, shop_id, vcr_id,
            )
            saved += 1

    conn.commit()
    return saved
