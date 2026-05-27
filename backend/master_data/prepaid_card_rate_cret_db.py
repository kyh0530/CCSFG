"""선불카드 충전유형 등록 - DB 함수 (w_prepaid_card_rate_cret / d_prepaid_card_rate_cret)

PREPAID_CARD_RATE 테이블 CRUD
PK: (h_id, s_id, shop_id, ppcr_no) — ppcr_no 자동 채번 (MAX+1, h_id+s_id 기준)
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


# ── 목록 조회 ────────────────────────────────────────────────

def fetch_list(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str, live_yn: str,
) -> list:
    """선불카드 충전유형 목록 조회

    live_yn: 'A'=전체, 'Y'=사용만, 'N'=미사용만
    shop_id: 등록된 shop_id와 정확히 일치 ('ALL'은 'ALL' 데이터만 조회 — PB 원본 동작)
    """
    sql = """
    SELECT h_id, s_id, ISNULL(b_id, '') AS b_id, shop_id,
        ppcr_no,
        ISNULL(ppcr_nm, '')      AS ppcr_nm,
        ISNULL(ppcr_add_amt, 0)  AS ppcr_add_amt,
        ISNULL(ppcr_crg_amt, 0)  AS ppcr_crg_amt,
        ISNULL(live_yn, 'Y')     AS live_yn,
        ISNULL(if_id, '')        AS if_id,
        ISNULL(memo, '')         AS memo,
        ISNULL(info, '')         AS info,
        ISNULL(sort_no, 0)       AS sort_no,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM PREPAID_CARD_RATE WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND live_yn = CASE WHEN ? = 'A' THEN live_yn ELSE ? END
    ORDER BY sort_no, ppcr_no
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, live_yn, live_yn)
    return _rows(cur)


# ── ppcr_no 자동 채번 (MAX+1, h_id+s_id 기준) ────────────────

def _next_ppcr_no(conn: pyodbc.Connection, h_id: str, s_id: str) -> int:
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(ppcr_no), 0)
        FROM PREPAID_CARD_RATE WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
    """, h_id, s_id)
    row = cur.fetchone()
    return (row[0] if row and row[0] else 0)


# ── 저장 (신규 INSERT / 수정 UPDATE) ────────────────────────

def save_rows(
    conn: pyodbc.Connection, rows: list, username: str,
    h_id: str, s_id: str, shop_id: str,
) -> int:
    """변경/신규 행 저장

    신규(_is_new): ppcr_no 자동 채번 후 INSERT, shop_id 비어있으면 'ALL'
    수정(_dirty):  ppcr_no 기준 UPDATE
    """
    now = datetime.now()
    cur = conn.cursor()

    seq_base = None
    if any(r.get('_is_new') for r in rows):
        seq_base = _next_ppcr_no(conn, h_id, s_id)

    saved = 0
    for row in rows:
        is_new = row.get('_is_new', False)
        row_shop_id = (row.get('shop_id') or '').strip() or shop_id or 'ALL'

        if is_new:
            seq_base += 1
            cur.execute("""
            INSERT INTO PREPAID_CARD_RATE (
                h_id, s_id, b_id, shop_id, ppcr_no,
                ppcr_nm, ppcr_add_amt, ppcr_crg_amt,
                live_yn, if_id, memo, info, sort_no,
                cret_usrid, cret_dt
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
                h_id, s_id, (row.get('b_id') or '').strip(),
                row_shop_id, seq_base,
                (row.get('ppcr_nm') or '').strip(),
                row.get('ppcr_add_amt') or 0,
                row.get('ppcr_crg_amt') or 0,
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
            )
            saved += 1
        elif row.get('_dirty'):
            ppcr_no = row.get('ppcr_no')
            if ppcr_no is None:
                continue
            cur.execute("""
            UPDATE PREPAID_CARD_RATE SET
                ppcr_nm = ?, ppcr_add_amt = ?, ppcr_crg_amt = ?,
                live_yn = ?, if_id = ?, memo = ?, info = ?, sort_no = ?,
                mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND ppcr_no = ?
            """,
                (row.get('ppcr_nm') or '').strip(),
                row.get('ppcr_add_amt') or 0,
                row.get('ppcr_crg_amt') or 0,
                row.get('live_yn', 'Y'),
                (row.get('if_id') or '').strip(),
                (row.get('memo') or '').strip(),
                (row.get('info') or '').strip(),
                row.get('sort_no') or 0,
                username, now,
                h_id, s_id, row_shop_id, ppcr_no,
            )
            saved += 1

    conn.commit()
    return saved


# ── 삭제 ─────────────────────────────────────────────────────

def delete_row(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str, ppcr_no: int,
) -> int:
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM PREPAID_CARD_RATE
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND ppcr_no = ?
    """, h_id, s_id, shop_id, ppcr_no)
    conn.commit()
    return cur.rowcount
