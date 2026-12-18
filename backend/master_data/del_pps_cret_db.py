"""
취소/반품 등록 - DB 함수
del_pps / del_pps_minor 테이블 CRUD + 매장 선택 + 다매장 분배
"""
import pyodbc
from decimal import Decimal
from common_db import build_bid_filter, check_varchar_bytes


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


# ────────────────── 조회 ──────────────────

def fetch_pps_list(conn: pyodbc.Connection,
                   h_id: str, s_id: str, shop_id: str, live_yn: str):
    """del_pps 목록 조회 (탭1 취소원인)"""
    sql = """
    SELECT 'N' AS flag,
        h_id, s_id, shop_id,
        del_id, del_st, del_nm, del_prt_nm, live_yn,
        ISNULL(delmr_id, '') AS delmr_id,
        sort_no, ISNULL(memo, '') AS memo,
        ISNULL(cret_usrid, '') AS cret_usrid, cret_dt,
        ISNULL(mod_usrid, '') AS mod_usrid, mod_dt
    FROM del_pps WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
    ORDER BY live_yn DESC, sort_no, del_nm, del_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_minor_list(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str, live_yn: str):
    """del_pps_minor 목록 조회 (탭2 세부분류)"""
    sql = """
    SELECT 'N' AS flag,
        h_id, s_id, shop_id,
        delmr_id, delmr_nm, live_yn,
        sort_no, ISNULL(memo, '') AS memo,
        ISNULL(cret_usrid, '') AS cret_usrid, cret_dt,
        ISNULL(mod_usrid, '') AS mod_usrid, mod_dt
    FROM del_pps_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
    ORDER BY live_yn DESC, sort_no, delmr_nm, delmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_minor_dddw(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str):
    """delmr_id 드롭다운 옵션 (사용 중인 세부분류 + 빈 항목)"""
    sql = """
    SELECT delmr_id, delmr_nm, sort_no
    FROM del_pps_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND ISNULL(live_yn, 'Y') = 'Y'
    UNION ALL SELECT '', '', NULL
    ORDER BY sort_no, delmr_nm, delmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_shop_sel_list(conn: pyodbc.Connection,
                        h_id: str, s_id: str, b_id: str):
    """매장 선택 패널용 목록"""
    bid_sql, bid_params = build_bid_filter(b_id, "shop.b_id")
    sql = f"""
    SELECT shop.h_id, shop.s_id, shop.b_id, shop.shop_id, shop.shop_nm,
        ISNULL(shop.sort_no, 888) AS sort_no, 'N' AS use_yn
    FROM shop WITH(NOLOCK)
    WHERE shop.h_id = ? AND shop.s_id = ?
        AND shop.live_yn = 'Y'
        {bid_sql}
    ORDER BY shop.s_id, ISNULL(shop.sort_no, 888), shop.shop_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, *bid_params))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 채번 ──────────────────

def _gen_del_id(conn: pyodbc.Connection,
                h_id: str, s_id: str, shop_id: str):
    """del_pps 'A'+5자리 자동 채번"""
    sql = """
    SELECT ISNULL(MAX(del_id), 'A00000')
    FROM del_pps WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(del_id, 1) = 'A'
        AND SUBSTRING(del_id, 2, 5) > '0'
        AND SUBSTRING(del_id, 2, 5) < '99999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'A00000'
    try:
        num = int(max_id[1:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 99999:
        raise ValueError("취소원인 ID 채번 한도(A99999)를 초과했습니다.")
    return f'A{num:05d}'


def _gen_delmr_id(conn: pyodbc.Connection,
                  h_id: str, s_id: str, shop_id: str):
    """del_pps_minor 'A'+5자리 자동 채번"""
    sql = """
    SELECT ISNULL(MAX(delmr_id), 'A00000')
    FROM del_pps_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(delmr_id, 1) = 'A'
        AND SUBSTRING(delmr_id, 2, 5) > '0'
        AND SUBSTRING(delmr_id, 2, 5) < '99999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'A00000'
    try:
        num = int(max_id[1:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 99999:
        raise ValueError("세부분류 ID 채번 한도(A99999)를 초과했습니다.")
    return f'A{num:05d}'


# ────────────────── del_pps 저장 ──────────────────

def save_pps(conn: pyodbc.Connection,
             h_id: str, s_id: str, shop_id: str,
             rows: list, username: str):
    """del_pps 저장 (upsert + del_prt_nm 자동채움)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        del_id = (r.get('del_id') or '').strip()
        orig_id = (r.get('_orig_del_id') or '').strip()
        del_nm = (r.get('del_nm') or '').strip()
        del_prt_nm = (r.get('del_prt_nm') or '').strip()
        # del_prt_nm이 비어있으면 del_nm으로 자동채움 (PB ue_dw_validation)
        if not del_prt_nm:
            del_prt_nm = del_nm
        check_varchar_bytes([('ID', del_id, 10), ('원인 명칭', del_nm, 50), ('출력 명칭', del_prt_nm, 50), ('Memo', r.get('memo') or '', 200)])

        # [2026-12-18] 새 줄은 화면 표시(_new)로 판단 — 전에는 'ID 가 비면 새 줄'이라 새 줄에 ID 를 직접 넣으면
        #   UPDATE 로 가서 0건 바뀌고도 '저장 완료'가 떴다(신규 저장 안 됨)
        if r.get('_new') or (not del_id and not orig_id):
            if not del_id:
                del_id = _gen_del_id(conn, h_id, s_id, shop_id)
            else:
                cur.execute("SELECT 1 FROM del_pps WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND del_id = ?",
                            (h_id, s_id, shop_id, del_id))
                if cur.fetchone():
                    conn.rollback()
                    raise ValueError(f"취소원인 ID [{del_id}]는 이미 있습니다. 다른 ID 를 넣거나 비워 두세요(자동 번호).")
            cur.execute("""
                INSERT INTO del_pps
                    (h_id, s_id, shop_id, del_id, del_st, del_nm, del_prt_nm,
                     live_yn, delmr_id, sort_no, memo,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, del_id,
                  r.get('del_st', 'M'), del_nm, del_prt_nm,
                  r.get('live_yn', 'Y'), r.get('delmr_id') or '',
                  r.get('sort_no') or 0, r.get('memo') or '',
                  username, username))
        else:
            # 기존: UPDATE (원본 ID로 WHERE)
            where_id = orig_id if orig_id else del_id
            cur.execute("""
                UPDATE del_pps
                SET del_st = ?, del_nm = ?, del_prt_nm = ?, live_yn = ?,
                    delmr_id = ?, sort_no = ?, memo = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND del_id = ?
            """, (r.get('del_st', 'M'), del_nm, del_prt_nm,
                  r.get('live_yn', 'Y'), r.get('delmr_id') or '',
                  r.get('sort_no') or 0, r.get('memo') or '',
                  username,
                  h_id, s_id, shop_id, where_id))
            if cur.rowcount == 0:   # 고칠 줄이 없으면 저장된 것처럼 알리지 않는다
                conn.rollback()
                raise ValueError(f"[{where_id}] 줄을 찾지 못했습니다. 다시 조회한 뒤 저장하세요.")
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── del_pps_minor 저장 ──────────────────

def save_minor(conn: pyodbc.Connection,
               h_id: str, s_id: str, shop_id: str,
               rows: list, username: str):
    """del_pps_minor 저장 (upsert)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        delmr_id = (r.get('delmr_id') or '').strip()
        orig_id = (r.get('_orig_delmr_id') or '').strip()
        check_varchar_bytes([('ID', delmr_id, 10), ('취소 분류명', r.get('delmr_nm') or '', 50), ('Memo', r.get('memo') or '', 200)])

        # [2026-12-18] 새 줄은 화면 표시(_new)로 판단 — 전에는 'ID 가 비면 새 줄'이라 새 줄에 ID 를 직접 넣으면
        #   UPDATE 로 가서 0건 바뀌고도 '저장 완료'가 떴다(신규 저장 안 됨)
        if r.get('_new') or (not delmr_id and not orig_id):
            if not delmr_id:
                delmr_id = _gen_delmr_id(conn, h_id, s_id, shop_id)
            else:
                cur.execute("SELECT 1 FROM del_pps_minor WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND delmr_id = ?",
                            (h_id, s_id, shop_id, delmr_id))
                if cur.fetchone():
                    conn.rollback()
                    raise ValueError(f"세부분류 ID [{delmr_id}]는 이미 있습니다. 다른 ID 를 넣거나 비워 두세요(자동 번호).")
            cur.execute("""
                INSERT INTO del_pps_minor
                    (h_id, s_id, shop_id, delmr_id, delmr_nm,
                     live_yn, sort_no, memo,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, delmr_id,
                  r.get('delmr_nm', ''), r.get('live_yn', 'Y'),
                  r.get('sort_no') or 0, r.get('memo') or '',
                  username, username))
        else:
            # 기존: UPDATE
            where_id = orig_id if orig_id else delmr_id
            cur.execute("""
                UPDATE del_pps_minor
                SET delmr_nm = ?, live_yn = ?, sort_no = ?, memo = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND delmr_id = ?
            """, (r.get('delmr_nm', ''), r.get('live_yn', 'Y'),
                  r.get('sort_no') or 0, r.get('memo') or '',
                  username,
                  h_id, s_id, shop_id, where_id))
            if cur.rowcount == 0:   # 고칠 줄이 없으면 저장된 것처럼 알리지 않는다
                conn.rollback()
                raise ValueError(f"[{where_id}] 줄을 찾지 못했습니다. 다시 조회한 뒤 저장하세요.")
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 분배 ──────────────────

def _upsert_pps(cur, h_id, s_id, shop_id, r, username):
    del_id = r.get('del_id', '')
    del_nm = (r.get('del_nm') or '').strip()
    del_prt_nm = (r.get('del_prt_nm') or '').strip() or del_nm
    cur.execute("""
        SELECT shop_id FROM del_pps WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND del_id = ?
    """, (h_id, s_id, shop_id, del_id))
    if cur.fetchone() is None:
        cur.execute("""
            INSERT INTO del_pps
                (h_id, s_id, shop_id, del_id, del_st, del_nm, del_prt_nm,
                 live_yn, delmr_id, sort_no, memo,
                 cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
        """, (h_id, s_id, shop_id, del_id,
              r.get('del_st', 'M'), del_nm, del_prt_nm,
              r.get('live_yn', 'Y'), r.get('delmr_id') or '',
              r.get('sort_no') or 0, r.get('memo') or '',
              username, username))
    else:
        cur.execute("""
            UPDATE del_pps
            SET del_st = ?, del_nm = ?, del_prt_nm = ?, live_yn = ?,
                delmr_id = ?, sort_no = ?, memo = ?,
                mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND del_id = ?
        """, (r.get('del_st', 'M'), del_nm, del_prt_nm,
              r.get('live_yn', 'Y'), r.get('delmr_id') or '',
              r.get('sort_no') or 0, r.get('memo') or '',
              username,
              h_id, s_id, shop_id, del_id))


def distribute_pps(conn: pyodbc.Connection,
                   h_id: str, s_id: str,
                   target_shop_ids: list, rows: list, username: str):
    """del_pps 다매장 분배 (flag='Y' 행)"""
    cur = conn.cursor()
    saved = 0
    flagged = [r for r in rows if r.get('flag') == 'Y']
    if not flagged:
        return {"saved": 0}
    for shop_id in target_shop_ids:
        if shop_id == 'ALL':
            continue
        for r in flagged:
            _upsert_pps(cur, h_id, s_id, shop_id, r, username)
            saved += 1
    conn.commit()
    return {"saved": saved, "shops": len(target_shop_ids), "rows": len(flagged)}


def _upsert_minor(cur, h_id, s_id, shop_id, r, username):
    delmr_id = r.get('delmr_id', '')
    cur.execute("""
        SELECT shop_id FROM del_pps_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND delmr_id = ?
    """, (h_id, s_id, shop_id, delmr_id))
    if cur.fetchone() is None:
        cur.execute("""
            INSERT INTO del_pps_minor
                (h_id, s_id, shop_id, delmr_id, delmr_nm,
                 live_yn, sort_no, memo,
                 cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
        """, (h_id, s_id, shop_id, delmr_id,
              r.get('delmr_nm', ''), r.get('live_yn', 'Y'),
              r.get('sort_no') or 0, r.get('memo') or '',
              username, username))
    else:
        cur.execute("""
            UPDATE del_pps_minor
            SET delmr_nm = ?, live_yn = ?, sort_no = ?, memo = ?,
                mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND delmr_id = ?
        """, (r.get('delmr_nm', ''), r.get('live_yn', 'Y'),
              r.get('sort_no') or 0, r.get('memo') or '',
              username,
              h_id, s_id, shop_id, delmr_id))


def distribute_minor(conn: pyodbc.Connection,
                     h_id: str, s_id: str,
                     target_shop_ids: list, rows: list, username: str):
    """del_pps_minor 다매장 분배 (flag='Y' 행)"""
    cur = conn.cursor()
    saved = 0
    flagged = [r for r in rows if r.get('flag') == 'Y']
    if not flagged:
        return {"saved": 0}
    for shop_id in target_shop_ids:
        if shop_id == 'ALL':
            continue
        for r in flagged:
            _upsert_minor(cur, h_id, s_id, shop_id, r, username)
            saved += 1
    conn.commit()
    return {"saved": saved, "shops": len(target_shop_ids), "rows": len(flagged)}


# ────────────────── 삭제 ──────────────────

def delete_pps(conn: pyodbc.Connection,
               h_id: str, s_id: str, shop_id: str, del_id: str):
    """del_pps 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM del_pps
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND del_id = ?
    """, (h_id, s_id, shop_id, del_id))
    conn.commit()
    return {"deleted": cur.rowcount}


def delete_minor(conn: pyodbc.Connection,
                 h_id: str, s_id: str, shop_id: str, delmr_id: str):
    """del_pps_minor 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM del_pps_minor
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND delmr_id = ?
    """, (h_id, s_id, shop_id, delmr_id))
    conn.commit()
    return {"deleted": cur.rowcount}
