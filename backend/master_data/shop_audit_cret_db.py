"""매장 체크리스트 등록 - DB 함수 (w_shop_audit_cret)

3개 테이블 CRUD:
  - shop_audit_major (탭3, 중분류) PK: (h_id, s_id, samj_id) - 'J00001'~ 자동채번
  - shop_audit_minor (탭2, 소분류) PK: (h_id, s_id, samr_id) - 'R00001'~ 자동채번
  - shop_audit       (탭1, 체크)  PK: (h_id, s_id, sa_st, sa_no) - sa_no=MAX+1
"""
from decimal import Decimal
from datetime import datetime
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


# ── 드롭다운: 중분류(samj) 목록 ──────────────────────────────

def fetch_major_dddw(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, st: str,
) -> list:
    """중분류 드롭다운 (조회유형 필터 가능, st: 'A'=전체, T/D/W/M)"""
    if st and st != 'A':
        col = {'T': 'samj_time_yn', 'D': 'samj_day_yn',
               'W': 'samj_week_yn', 'M': 'samj_month_yn'}.get(st)
        st_cond = f" AND ISNULL({col}, 'N') = 'Y'" if col else ''
    else:
        st_cond = ''
    sql = f"""
    SELECT samj_id, samj_nm, ISNULL(sort_no, 0) AS sort_no
    FROM shop_audit_major WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND ISNULL(live_yn, 'Y') = 'Y'
      {st_cond}
    ORDER BY
      CASE WHEN ISNULL(samj_time_yn,  'N') = 'Y' THEN 1
           WHEN ISNULL(samj_day_yn,   'N') = 'Y' THEN 2
           WHEN ISNULL(samj_week_yn,  'N') = 'Y' THEN 3
           WHEN ISNULL(samj_month_yn, 'N') = 'Y' THEN 4
           ELSE 5 END,
      sort_no, samj_nm, samj_id
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id)
    return _rows(cur)


# ── 드롭다운: 소분류(samr) 목록 ──────────────────────────────

def fetch_minor_dddw(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, samj_id: str, st: str,
) -> list:
    """소분류 드롭다운 (중분류로 필터, 조회유형 필터 가능)"""
    if st and st != 'A':
        col = {'T': 'samr_time_yn', 'D': 'samr_day_yn',
               'W': 'samr_week_yn', 'M': 'samr_month_yn'}.get(st)
        st_cond = f" AND ISNULL({col}, 'N') = 'Y'" if col else ''
    else:
        st_cond = ''
    sql = f"""
    SELECT samr_id, samr_nm, ISNULL(samj_id, '') AS samj_id,
           ISNULL(sort_no, 0) AS sort_no
    FROM shop_audit_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND ISNULL(live_yn, 'Y') = 'Y'
      AND samj_id = CASE ISNULL(?, '') WHEN '' THEN samj_id ELSE ? END
      {st_cond}
    ORDER BY
      CASE WHEN ISNULL(samr_time_yn,  'N') = 'Y' THEN 1
           WHEN ISNULL(samr_day_yn,   'N') = 'Y' THEN 2
           WHEN ISNULL(samr_week_yn,  'N') = 'Y' THEN 3
           WHEN ISNULL(samr_month_yn, 'N') = 'Y' THEN 4
           ELSE 5 END,
      sort_no, samr_nm, samr_id
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, samj_id, samj_id)
    return _rows(cur)


# ╔═════════════════ 탭1: 체크리스트(shop_audit) ═════════════════╗

def fetch_audit_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str,
) -> list:
    """체크리스트 목록 — minor/major JOIN 으로 중분류/소분류명 함께 반환"""
    sql = """
    SELECT a.h_id, a.s_id, ISNULL(a.shop_id, 'ALL') AS shop_id,
        ISNULL(a.samr_id, '')   AS samr_id,
        ISNULL(mn.samr_nm, '')  AS samr_nm,
        ISNULL(mn.samj_id, '')  AS samj_id,
        ISNULL(mj.samj_nm, '')  AS samj_nm,
        ISNULL(a.sa_st, 'T')    AS sa_st,
        a.sa_no,
        ISNULL(a.sa_nm, '')     AS sa_nm,
        ISNULL(a.live_yn, 'Y')  AS live_yn,
        ISNULL(a.if_id, '')     AS if_id,
        ISNULL(a.memo, '')      AS memo,
        ISNULL(a.info, '')      AS info,
        ISNULL(a.sort_no, 0)    AS sort_no,
        a.cret_usrid, a.cret_dt, a.mod_usrid, a.mod_dt,
        ISNULL(mn.sort_no, 0)   AS minor_sort_no,
        ISNULL(mj.sort_no, 0)   AS major_sort_no
    FROM shop_audit a WITH(NOLOCK)
    LEFT OUTER JOIN shop_audit_minor mn WITH(NOLOCK)
        ON a.h_id = mn.h_id AND a.s_id = mn.s_id AND a.samr_id = mn.samr_id
    LEFT OUTER JOIN shop_audit_major mj WITH(NOLOCK)
        ON mn.h_id = mj.h_id AND mn.s_id = mj.s_id AND mn.samj_id = mj.samj_id
    WHERE a.h_id = ? AND a.s_id = ?
    ORDER BY a.sa_st, major_sort_no, minor_sort_no, a.sort_no, a.sa_nm
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id)
    return _rows(cur)


def _next_sa_no(conn: pyodbc.Connection, h_id: str, s_id: str) -> int:
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(sa_no), 0)
        FROM shop_audit WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
    """, h_id, s_id)
    row = cur.fetchone()
    return (row[0] if row and row[0] else 0)


def save_audit_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str,
) -> int:
    """탭1 저장: 신규는 sa_no 채번 + INSERT, 기존은 UPDATE"""
    now = datetime.now()
    cur = conn.cursor()

    seq_base = None
    if any(r.get('_is_new') for r in rows):
        seq_base = _next_sa_no(conn, h_id, s_id)

    saved = 0
    for row in rows:
        is_new = row.get('_is_new', False)
        shop_id = (row.get('shop_id') or 'ALL').strip() or 'ALL'

        if is_new:
            seq_base += 1
            cur.execute("""
            INSERT INTO shop_audit (
                h_id, s_id, shop_id, samr_id, sa_st, sa_no,
                sa_nm, live_yn, if_id, memo, info, sort_no,
                cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, shop_id,
                (row.get('samr_id') or '').strip(),
                (row.get('sa_st') or 'T').strip(),
                seq_base,
                (row.get('sa_nm') or '').strip(),
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
            )
            saved += 1
        elif row.get('_dirty'):
            sa_no = row.get('sa_no')
            sa_st = (row.get('sa_st') or 'T').strip()
            if sa_no is None:
                continue
            cur.execute("""
            UPDATE shop_audit SET
                samr_id = ?, sa_nm = ?, live_yn = ?,
                if_id = ?, memo = ?, info = ?, sort_no = ?,
                mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND sa_st = ? AND sa_no = ?
            """,
                (row.get('samr_id') or '').strip(),
                (row.get('sa_nm') or '').strip(),
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, sa_st, sa_no,
            )
            saved += 1

    conn.commit()
    return saved


def delete_audit_row(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, sa_st: str, sa_no: int,
) -> int:
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM shop_audit
        WHERE h_id = ? AND s_id = ? AND sa_st = ? AND sa_no = ?
    """, h_id, s_id, sa_st, sa_no)
    conn.commit()
    return cur.rowcount


# ╔═════════════ 탭2: 체크 소분류(shop_audit_minor) ═════════════╗

def fetch_minor_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str,
) -> list:
    """소분류 목록 (samj_nm JOIN)"""
    sql = """
    SELECT mn.h_id, mn.s_id, ISNULL(mn.shop_id, 'ALL') AS shop_id,
        ISNULL(mn.samj_id, '')  AS samj_id,
        ISNULL(mj.samj_nm, '')  AS samj_nm,
        mn.samr_id,
        ISNULL(mn.samr_nm, '')        AS samr_nm,
        ISNULL(mn.samr_time_yn,  'N') AS samr_time_yn,
        ISNULL(mn.samr_day_yn,   'N') AS samr_day_yn,
        ISNULL(mn.samr_week_yn,  'N') AS samr_week_yn,
        ISNULL(mn.samr_month_yn, 'N') AS samr_month_yn,
        ISNULL(mn.live_yn, 'Y')  AS live_yn,
        ISNULL(mn.if_id, '')     AS if_id,
        ISNULL(mn.memo, '')      AS memo,
        ISNULL(mn.info, '')      AS info,
        ISNULL(mn.sort_no, 0)    AS sort_no,
        mn.cret_usrid, mn.cret_dt, mn.mod_usrid, mn.mod_dt,
        ISNULL(mj.sort_no, 0)    AS major_sort_no
    FROM shop_audit_minor mn WITH(NOLOCK)
    LEFT OUTER JOIN shop_audit_major mj WITH(NOLOCK)
        ON mn.h_id = mj.h_id AND mn.s_id = mj.s_id AND mn.samj_id = mj.samj_id
    WHERE mn.h_id = ? AND mn.s_id = ?
    ORDER BY major_sort_no, mn.sort_no, mn.samr_nm
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id)
    return _rows(cur)


def _next_samr_id(conn: pyodbc.Connection, h_id: str, s_id: str) -> int:
    """'R' + 5자리 자동채번의 다음 시퀀스(정수) 반환 (R00001~R99999)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(samr_id), 'R00000')
        FROM shop_audit_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND LEFT(samr_id, 1) = 'R'
          AND SUBSTRING(samr_id, 2, 5) > '0'
          AND SUBSTRING(samr_id, 2, 5) < '99999'
    """, h_id, s_id)
    row = cur.fetchone()
    last = row[0] if row and row[0] else 'R00000'
    try:
        return int(last[1:])
    except Exception:
        return 0


def save_minor_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str,
) -> int:
    """탭2 저장"""
    now = datetime.now()
    cur = conn.cursor()

    seq_base = None
    if any(r.get('_is_new') for r in rows):
        seq_base = _next_samr_id(conn, h_id, s_id)

    saved = 0
    for row in rows:
        is_new = row.get('_is_new', False)
        shop_id = (row.get('shop_id') or 'ALL').strip() or 'ALL'

        if is_new:
            seq_base += 1
            if seq_base > 99999:
                raise ValueError('소분류 ID가 R99999를 초과했습니다.')
            samr_id = f'R{seq_base:05d}'
            cur.execute("""
            INSERT INTO shop_audit_minor (
                h_id, s_id, shop_id, samj_id, samr_id, samr_nm,
                samr_time_yn, samr_day_yn, samr_week_yn, samr_month_yn,
                live_yn, if_id, memo, info, sort_no,
                cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, shop_id,
                (row.get('samj_id') or '').strip(), samr_id,
                (row.get('samr_nm') or '').strip(),
                row.get('samr_time_yn', 'N'),
                row.get('samr_day_yn', 'N'),
                row.get('samr_week_yn', 'N'),
                row.get('samr_month_yn', 'N'),
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
            )
            saved += 1
        elif row.get('_dirty'):
            samr_id = (row.get('samr_id') or '').strip()
            if not samr_id:
                continue
            cur.execute("""
            UPDATE shop_audit_minor SET
                samj_id = ?, samr_nm = ?,
                samr_time_yn = ?, samr_day_yn = ?,
                samr_week_yn = ?, samr_month_yn = ?,
                live_yn = ?, if_id = ?, memo = ?, info = ?, sort_no = ?,
                mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND samr_id = ?
            """,
                (row.get('samj_id') or '').strip(),
                (row.get('samr_nm') or '').strip(),
                row.get('samr_time_yn', 'N'),
                row.get('samr_day_yn', 'N'),
                row.get('samr_week_yn', 'N'),
                row.get('samr_month_yn', 'N'),
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, samr_id,
            )
            saved += 1

    conn.commit()
    return saved


def delete_minor_row(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, samr_id: str,
) -> int:
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM shop_audit_minor
        WHERE h_id = ? AND s_id = ? AND samr_id = ?
    """, h_id, s_id, samr_id)
    conn.commit()
    return cur.rowcount


# ╔═════════════ 탭3: 체크 중분류(shop_audit_major) ═════════════╗

def fetch_major_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str,
) -> list:
    """중분류 목록"""
    sql = """
    SELECT h_id, s_id, ISNULL(shop_id, 'ALL') AS shop_id,
        samj_id,
        ISNULL(samj_nm, '')         AS samj_nm,
        ISNULL(samj_time_yn,  'N')  AS samj_time_yn,
        ISNULL(samj_day_yn,   'N')  AS samj_day_yn,
        ISNULL(samj_week_yn,  'N')  AS samj_week_yn,
        ISNULL(samj_month_yn, 'N')  AS samj_month_yn,
        ISNULL(live_yn, 'Y')        AS live_yn,
        ISNULL(if_id, '')           AS if_id,
        ISNULL(memo, '')            AS memo,
        ISNULL(info, '')            AS info,
        ISNULL(sort_no, 0)          AS sort_no,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM shop_audit_major WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
    ORDER BY sort_no, samj_nm
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id)
    return _rows(cur)


def _next_samj_id(conn: pyodbc.Connection, h_id: str, s_id: str) -> int:
    """'J' + 5자리 자동채번의 다음 시퀀스(정수) 반환 (J00001~J99999)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(samj_id), 'J00000')
        FROM shop_audit_major WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND LEFT(samj_id, 1) = 'J'
          AND SUBSTRING(samj_id, 2, 5) > '0'
          AND SUBSTRING(samj_id, 2, 5) < '99999'
    """, h_id, s_id)
    row = cur.fetchone()
    last = row[0] if row and row[0] else 'J00000'
    try:
        return int(last[1:])
    except Exception:
        return 0


def save_major_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str,
) -> int:
    """탭3 저장"""
    now = datetime.now()
    cur = conn.cursor()

    seq_base = None
    if any(r.get('_is_new') for r in rows):
        seq_base = _next_samj_id(conn, h_id, s_id)

    saved = 0
    for row in rows:
        is_new = row.get('_is_new', False)
        shop_id = (row.get('shop_id') or 'ALL').strip() or 'ALL'

        if is_new:
            seq_base += 1
            if seq_base > 99999:
                raise ValueError('중분류 ID가 J99999를 초과했습니다.')
            samj_id = f'J{seq_base:05d}'
            cur.execute("""
            INSERT INTO shop_audit_major (
                h_id, s_id, shop_id, samj_id, samj_nm,
                samj_time_yn, samj_day_yn, samj_week_yn, samj_month_yn,
                live_yn, if_id, memo, info, sort_no,
                cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, shop_id, samj_id,
                (row.get('samj_nm') or '').strip(),
                row.get('samj_time_yn', 'N'),
                row.get('samj_day_yn', 'N'),
                row.get('samj_week_yn', 'N'),
                row.get('samj_month_yn', 'N'),
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
            )
            saved += 1
        elif row.get('_dirty'):
            samj_id = (row.get('samj_id') or '').strip()
            if not samj_id:
                continue
            cur.execute("""
            UPDATE shop_audit_major SET
                samj_nm = ?,
                samj_time_yn = ?, samj_day_yn = ?,
                samj_week_yn = ?, samj_month_yn = ?,
                live_yn = ?, if_id = ?, memo = ?, info = ?, sort_no = ?,
                mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND samj_id = ?
            """,
                (row.get('samj_nm') or '').strip(),
                row.get('samj_time_yn', 'N'),
                row.get('samj_day_yn', 'N'),
                row.get('samj_week_yn', 'N'),
                row.get('samj_month_yn', 'N'),
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, samj_id,
            )
            saved += 1

    conn.commit()
    return saved


def delete_major_row(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, samj_id: str,
) -> int:
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM shop_audit_major
        WHERE h_id = ? AND s_id = ? AND samj_id = ?
    """, h_id, s_id, samj_id)
    conn.commit()
    return cur.rowcount
