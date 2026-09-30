"""
상품분류 등록 - DB 함수
goods_higher(대분류) / goods_major(중분류) / goods_minor(소분류) CRUD
+ 매장 선택 + 다매장 분배(wf_goods_insert)
"""
import pyodbc
from decimal import Decimal

from master_data.goods_cret_db import _PREV_ENC, _exec_nvarchar_safe

# 소분류 중·일 분류명 (NVARCHAR, 키오스크 분류 탭 다국어 — AI 다국어 번역이 채운다)
_MINOR_CJK_COLS = ('gdmr_chn_nm', 'gdmr_jpn_nm')


def _save_minor_cjk(cur, h_id: str, s_id: str, shop_id: str, gdmr_id: str, r: dict):
    """중·일 분류명만 따로 UPDATE 한다 (같은 트랜잭션, 커밋은 호출부).

    기존 저장문까지 utf-16-le 로 바꾸면 pyodbc5 ntext 바인딩 버그(8180)가 채번 등 다른 문장에서
    터질 수 있어 이 한 문장만 utf-16-le + setinputsizes(SQL_WVARCHAR) 로 보낸다
    (메모리 feedback_nvarchar_chn_jpn). setinputsizes 가 남아 다른 문장을 오염시키지 않게 전용 커서를 쓴다.
    행에 두 키가 없으면(예전 화면에서 보낸 행) 건드리지 않는다.
    """
    if not any(k in r for k in _MINOR_CJK_COLS):
        return
    conn = cur.connection
    conn.setencoding(encoding='utf-16-le')
    try:
        c2 = conn.cursor()
        _exec_nvarchar_safe(
            c2,
            "UPDATE goods_minor SET gdmr_chn_nm = ?, gdmr_jpn_nm = ? "
            " WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?",
            [r.get('gdmr_chn_nm'), r.get('gdmr_jpn_nm'), h_id, s_id, shop_id, gdmr_id],
        )
        c2.close()
    finally:
        conn.setencoding(encoding=_PREV_ENC)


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


def _num_or_none(v):
    """숫자(long) 컬럼 바인딩용: None·빈문자 → NULL, 그 외 값은 그대로.
    소분류 색상(gdmr_dp_color/_fcs/_text)은 미지정 시 0이 아닌 NULL 로 저장."""
    if v is None or v == '':
        return None
    return v


# ────────────────── 조회 ──────────────────

def fetch_higher_list(conn: pyodbc.Connection,
                      h_id: str, s_id: str, shop_id: str, live_yn: str):
    """대분류 목록 조회"""
    sql = """
    SELECT 'N' AS flag,
        h_id, s_id, shop_id, gdh_id, gdh_nm,
        live_yn, if_id, memo, info, sort_no,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM goods_higher WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
    ORDER BY sort_no, gdh_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_major_list(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str,
                     live_yn: str, gdh_id: str):
    """중분류 목록 조회"""
    sql = """
    SELECT 'N' AS flag,
        goods_major.h_id, goods_major.s_id, goods_major.shop_id,
        goods_major.gdmj_id, goods_major.gdmj_nm, goods_major.gdh_id,
        goods_major.gdmj_dp_yn, goods_major.gdmj_dp_color, goods_major.gdmj_dp_color_fcs, goods_major.gdmj_dp_color_text,
        goods_major.gdmj_text_size, goods_major.gdmj_dp_aln, goods_major.gdmj_bsn_yn, goods_major.gdmj_prs_yn,
        goods_major.live_yn, goods_major.if_id, goods_major.memo, goods_major.info, goods_major.sort_no,
        goods_major.cret_usrid, goods_major.cret_dt, goods_major.mod_usrid, goods_major.mod_dt
    FROM goods_major WITH(NOLOCK)
        LEFT OUTER JOIN goods_higher WITH(NOLOCK)
            ON goods_major.h_id = goods_higher.h_id
            AND goods_major.s_id = goods_higher.s_id
            AND goods_major.shop_id = goods_higher.shop_id
            AND goods_major.gdh_id = goods_higher.gdh_id
    WHERE goods_major.h_id = ?
        AND goods_major.s_id = ?
        AND goods_major.shop_id = ?
        AND ISNULL(goods_major.gdh_id, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(goods_major.gdh_id, '') ELSE ? END
        AND goods_major.live_yn = CASE ? WHEN 'Y' THEN goods_major.live_yn ELSE 'Y' END
        AND ISNULL(goods_major.gdmj_bsn_yn, 'Y') = 'Y'
    ORDER BY goods_higher.sort_no, goods_major.gdh_id, goods_major.sort_no, goods_major.gdmj_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gdh_id, gdh_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_minor_list(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str,
                     live_yn: str, gdmj_id: str, bsn_yn: str = 'Y'):
    """소분류 목록 조회 (bsn_yn: 'Y'=판매만, 'N'=전체)"""
    sql = """
    SELECT 'N' AS flag,
        goods_minor.h_id, goods_minor.s_id, goods_minor.shop_id,
        gdmr_id, gdmr_nm, goods_minor.gdmj_id, goods_major.gdh_id,
        gdmr_dp_yn, gdmr_dp_color, gdmr_dp_color_fcs, gdmr_dp_color_text,
        gdmr_text_size, gdmr_dp_aln, gdmr_bsn_yn, gdmr_prs_yn,
        gdmr_hgt_row, gdmr_wdt_row, gdmr_psr,
        goods_minor.live_yn, goods_minor.if_id, goods_minor.memo, goods_minor.info,
        goods_minor.sort_no, goods_minor.cret_usrid, goods_minor.cret_dt,
        goods_minor.mod_usrid, goods_minor.mod_dt,
        goods_minor.gdmr_footer_yn,
        ISNULL(gdmr_dp_st, '0') AS gdmr_dp_st,
        ISNULL(tablet_use_yn, 'N') AS tablet_use_yn,
        ISNULL(gdt_dn_yn, 'N') AS gdt_dn_yn,
        goods_minor.gdmr_eng_nm, goods_minor.gdmr_chn_nm, goods_minor.gdmr_jpn_nm
    FROM goods_minor WITH(NOLOCK)
        LEFT OUTER JOIN goods_major WITH(NOLOCK)
            ON goods_minor.h_id = goods_major.h_id
            AND goods_minor.s_id = goods_major.s_id
            AND goods_minor.shop_id = goods_major.shop_id
            AND goods_minor.gdmj_id = goods_major.gdmj_id
        LEFT OUTER JOIN goods_higher WITH(NOLOCK)
            ON goods_major.h_id = goods_higher.h_id
            AND goods_major.s_id = goods_higher.s_id
            AND goods_major.shop_id = goods_higher.shop_id
            AND goods_major.gdh_id = goods_higher.gdh_id
    WHERE goods_minor.h_id = ?
        AND goods_minor.s_id = ?
        AND goods_minor.shop_id = ?
        AND goods_minor.gdmj_id = CASE ISNULL(?, '') WHEN '' THEN goods_minor.gdmj_id ELSE ? END
        AND goods_minor.live_yn = CASE ? WHEN 'Y' THEN goods_minor.live_yn ELSE 'Y' END
        AND ISNULL(gdmr_bsn_yn, 'Y') = CASE ? WHEN 'Y' THEN 'Y' ELSE ISNULL(gdmr_bsn_yn, 'Y') END
    ORDER BY goods_major.sort_no, goods_major.gdmj_nm, goods_minor.sort_no, goods_minor.gdmr_nm
    """
    # 중·일 분류명(NVARCHAR)을 깨지지 않게 읽도록 SQL_WCHAR 디코딩만 잠시 utf-16-le (goods_cret_db.fetch_goods_list 와 같은 방식)
    conn.setdecoding(pyodbc.SQL_WCHAR, encoding='utf-16-le')
    try:
        cur = conn.cursor()
        cur.execute(sql, (h_id, s_id, shop_id, gdmj_id, gdmj_id, live_yn, bsn_yn))
        return _rows_to_dicts(cur)
    finally:
        conn.setdecoding(pyodbc.SQL_WCHAR, encoding=_PREV_ENC)


# ────────────────── 드롭다운 ──────────────────

def fetch_gdh_options(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """대분류 드롭다운 (중분류 탭 필터 + 소분류 탭 필터)"""
    sql = """
    SELECT gdh_id, gdh_nm, sort_no
    FROM goods_higher WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ISNULL(?, 'ALL')
        AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdh_nm, gdh_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_gdmj_options(conn: pyodbc.Connection, h_id: str, s_id: str,
                       shop_id: str, gdh_id: str):
    """중분류 드롭다운 (소분류 탭 gdmj_id 셀렉트 + 필터)"""
    sql = """
    SELECT gdmj_id, gdmj_nm, sort_no
    FROM goods_major WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ISNULL(?, 'ALL')
        AND gdh_id = CASE ISNULL(?, '') WHEN '' THEN gdh_id ELSE ? END
        AND ISNULL(live_yn, 'Y') = 'Y'
        AND ISNULL(gdmj_bsn_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdmj_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gdh_id, gdh_id))
    return _rows_to_dicts(cur)


def fetch_shop_sel_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                        b_id: str):
    """매장 선택 패널용 매장 목록"""
    sql = """
    SELECT shop.h_id, shop.s_id, shop.b_id, shop.shop_id, shop.shop_nm,
        ISNULL(shop.sort_no, 888) AS sort_no, 'N' AS use_yn
    FROM shop WITH(NOLOCK)
    WHERE shop.h_id = ? AND shop.s_id = ?
        AND shop.live_yn = 'Y'
        AND ISNULL(shop.b_id, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(shop.b_id, '') ELSE ? END
    ORDER BY shop.s_id, ISNULL(shop.sort_no, 888), shop.shop_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, b_id, b_id))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_id(conn: pyodbc.Connection, table: str, id_col: str,
                 h_id: str, s_id: str, shop_id: str):
    """'C' + 5자리 자동 채번 (예: C00001)"""
    sql = f"""
    SELECT MAX({id_col})
    FROM {table} WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND {id_col} LIKE 'C%'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'C00000'
    try:
        num = int(max_id[1:]) + 1
    except (ValueError, IndexError):
        num = 1
    return f'C{num:05d}'


# ────────────────── 저장 (단일 그리드) ──────────────────

def save_higher(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                rows: list, username: str):
    """대분류 저장 (_isNew 플래그로 INSERT/UPDATE 판별, _orig_gdh_id로 ID 변경 지원)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        gdh_id = (r.get('gdh_id') or '').strip()
        orig_id = (r.get('_orig_gdh_id') or '').strip()
        is_new = r.get('_isNew', False)

        if is_new:
            # 신규: ID 미입력 시 자동 채번
            if not gdh_id:
                gdh_id = _gen_next_id(conn, 'goods_higher', 'gdh_id', h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO goods_higher (h_id, s_id, shop_id, gdh_id, gdh_nm,
                    live_yn, if_id, memo, info, sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, gdh_id,
                  r.get('gdh_nm', ''), r.get('live_yn', 'Y'),
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  r.get('sort_no', 0), username, username))
        else:
            # 기존: UPDATE (원본 ID로 WHERE, 새 ID로 SET)
            where_id = orig_id if orig_id else gdh_id
            cur.execute("""
                UPDATE goods_higher
                SET gdh_id = ?, gdh_nm = ?, live_yn = ?, if_id = ?, memo = ?, info = ?,
                    sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdh_id = ?
            """, (gdh_id, r.get('gdh_nm', ''), r.get('live_yn', 'Y'),
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  r.get('sort_no', 0), username,
                  h_id, s_id, shop_id, where_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


def save_major(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
               rows: list, username: str):
    """중분류 저장 (_isNew 플래그로 INSERT/UPDATE 판별, _orig_gdmj_id로 ID 변경 지원)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        gdmj_id = (r.get('gdmj_id') or '').strip()
        orig_id = (r.get('_orig_gdmj_id') or '').strip()
        is_new = r.get('_isNew', False)

        if is_new:
            if not gdmj_id:
                gdmj_id = _gen_next_id(conn, 'goods_major', 'gdmj_id', h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO goods_major (h_id, s_id, shop_id, gdmj_id, gdmj_nm, gdh_id,
                    gdmj_dp_yn, gdmj_prs_yn, live_yn, if_id, memo, info, sort_no,
                    cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, gdmj_id,
                  r.get('gdmj_nm', ''), r.get('gdh_id', ''),
                  r.get('gdmj_dp_yn', 'Y'), r.get('gdmj_prs_yn', 'N'),
                  r.get('live_yn', 'Y'), r.get('if_id', ''),
                  r.get('memo', ''), r.get('info', ''), r.get('sort_no', 0),
                  username, username))
        else:
            where_id = orig_id if orig_id else gdmj_id
            cur.execute("""
                UPDATE goods_major
                SET gdmj_id = ?, gdmj_nm = ?, gdh_id = ?, gdmj_dp_yn = ?, gdmj_prs_yn = ?,
                    live_yn = ?, if_id = ?, memo = ?, info = ?,
                    sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmj_id = ?
            """, (gdmj_id, r.get('gdmj_nm', ''), r.get('gdh_id', ''),
                  r.get('gdmj_dp_yn', 'Y'), r.get('gdmj_prs_yn', 'N'),
                  r.get('live_yn', 'Y'), r.get('if_id', ''),
                  r.get('memo', ''), r.get('info', ''), r.get('sort_no', 0),
                  username,
                  h_id, s_id, shop_id, where_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


def save_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
               rows: list, username: str):
    """소분류 저장 (_isNew 플래그로 INSERT/UPDATE 판별, _orig_gdmr_id로 ID 변경 지원)"""
    cur = conn.cursor()
    saved = 0
    _minor_bind = lambda r: (
        r.get('gdmr_nm', ''), r.get('gdmj_id', ''),
        r.get('gdmr_dp_yn', 'Y'), _num_or_none(r.get('gdmr_dp_color')),
        _num_or_none(r.get('gdmr_dp_color_fcs')), _num_or_none(r.get('gdmr_dp_color_text')),
        r.get('gdmr_text_size', 0), r.get('gdmr_dp_aln', ''),
        r.get('gdmr_bsn_yn', 'Y'), r.get('gdmr_prs_yn', 'N'),
        r.get('gdmr_hgt_row', 0), r.get('gdmr_wdt_row', 0),
        r.get('gdmr_psr', ''), r.get('gdmr_footer_yn', 'N'),
        r.get('gdmr_dp_st', '0'), r.get('tablet_use_yn', 'N'),
        r.get('gdt_dn_yn', 'N'), r.get('gdmr_eng_nm', ''),
        r.get('live_yn', 'Y'), r.get('if_id', ''),
        r.get('memo', ''), r.get('info', ''), r.get('sort_no', 0),
    )

    for r in rows:
        gdmr_id = (r.get('gdmr_id') or '').strip()
        orig_id = (r.get('_orig_gdmr_id') or '').strip()
        is_new = r.get('_isNew', False)

        if is_new:
            if not gdmr_id:
                gdmr_id = _gen_next_id(conn, 'goods_minor', 'gdmr_id', h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO goods_minor (h_id, s_id, shop_id, gdmr_id, gdmr_nm, gdmj_id,
                    gdmr_dp_yn, gdmr_dp_color, gdmr_dp_color_fcs, gdmr_dp_color_text,
                    gdmr_text_size, gdmr_dp_aln, gdmr_bsn_yn, gdmr_prs_yn,
                    gdmr_hgt_row, gdmr_wdt_row, gdmr_psr, gdmr_footer_yn,
                    gdmr_dp_st, tablet_use_yn, gdt_dn_yn, gdmr_eng_nm,
                    live_yn, if_id, memo, info, sort_no,
                    cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, gdmr_id,
                  *_minor_bind(r), username, username))
        else:
            where_id = orig_id if orig_id else gdmr_id
            cur.execute("""
                UPDATE goods_minor
                SET gdmr_id = ?, gdmr_nm = ?, gdmj_id = ?,
                    gdmr_dp_yn = ?, gdmr_dp_color = ?, gdmr_dp_color_fcs = ?,
                    gdmr_dp_color_text = ?, gdmr_text_size = ?, gdmr_dp_aln = ?,
                    gdmr_bsn_yn = ?, gdmr_prs_yn = ?,
                    gdmr_hgt_row = ?, gdmr_wdt_row = ?, gdmr_psr = ?,
                    gdmr_footer_yn = ?, gdmr_dp_st = ?,
                    tablet_use_yn = ?, gdt_dn_yn = ?, gdmr_eng_nm = ?,
                    live_yn = ?, if_id = ?, memo = ?, info = ?,
                    sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
            """, (gdmr_id, *_minor_bind(r), username,
                  h_id, s_id, shop_id, where_id))
        _save_minor_cjk(cur, h_id, s_id, shop_id, gdmr_id, r)
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 다매장 분배 ──────────────────

def distribute_to_shops(conn: pyodbc.Connection, h_id: str, s_id: str,
                        target_shop_ids: list, tab_type: str,
                        rows: list, username: str):
    """flag='Y' 행을 선택된 매장들에 INSERT/UPDATE (PB wf_goods_insert)"""
    cur = conn.cursor()
    saved = 0

    flagged_rows = [r for r in rows if r.get('flag') == 'Y']
    if not flagged_rows:
        return {"saved": 0}

    for shop_id in target_shop_ids:
        if shop_id == 'ALL':
            continue
        for r in flagged_rows:
            if tab_type == 'higher':
                _upsert_higher(cur, h_id, s_id, shop_id, r, username)
            elif tab_type == 'major':
                _upsert_major(cur, h_id, s_id, shop_id, r, username)
            elif tab_type == 'minor':
                _upsert_minor(cur, h_id, s_id, shop_id, r, username)
            saved += 1

    conn.commit()
    return {"saved": saved, "shops": len(target_shop_ids), "rows": len(flagged_rows)}


def _upsert_higher(cur, h_id, s_id, shop_id, r, username):
    gdh_id = r.get('gdh_id', '')
    cur.execute("""
        SELECT shop_id FROM goods_higher WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdh_id = ?
    """, (h_id, s_id, shop_id, gdh_id))
    exists = cur.fetchone()

    if exists is None:
        cur.execute("""
            INSERT INTO goods_higher (h_id, s_id, shop_id, gdh_id, gdh_nm,
                live_yn, if_id, memo, info, sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
        """, (h_id, s_id, shop_id, gdh_id,
              r.get('gdh_nm', ''), r.get('live_yn', 'Y'),
              r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
              r.get('sort_no', 0), username, username))
    else:
        cur.execute("""
            UPDATE goods_higher
            SET gdh_nm = ?, live_yn = ?, if_id = ?, memo = ?, info = ?,
                sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdh_id = ?
        """, (r.get('gdh_nm', ''), r.get('live_yn', 'Y'),
              r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
              r.get('sort_no', 0), username,
              h_id, s_id, shop_id, gdh_id))


def _upsert_major(cur, h_id, s_id, shop_id, r, username):
    gdmj_id = r.get('gdmj_id', '')
    cur.execute("""
        SELECT shop_id FROM goods_major WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmj_id = ?
    """, (h_id, s_id, shop_id, gdmj_id))
    exists = cur.fetchone()

    if exists is None:
        cur.execute("""
            INSERT INTO goods_major (h_id, s_id, shop_id, gdmj_id, gdmj_nm, gdh_id,
                gdmj_dp_yn, gdmj_prs_yn, live_yn, if_id, memo, info, sort_no,
                cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
        """, (h_id, s_id, shop_id, gdmj_id,
              r.get('gdmj_nm', ''), r.get('gdh_id', ''),
              r.get('gdmj_dp_yn', 'Y'), r.get('gdmj_prs_yn', 'N'),
              r.get('live_yn', 'Y'), r.get('if_id', ''),
              r.get('memo', ''), r.get('info', ''), r.get('sort_no', 0),
              username, username))
    else:
        cur.execute("""
            UPDATE goods_major
            SET gdmj_nm = ?, gdh_id = ?, gdmj_dp_yn = ?, gdmj_prs_yn = ?,
                live_yn = ?, if_id = ?, memo = ?, info = ?,
                sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmj_id = ?
        """, (r.get('gdmj_nm', ''), r.get('gdh_id', ''),
              r.get('gdmj_dp_yn', 'Y'), r.get('gdmj_prs_yn', 'N'),
              r.get('live_yn', 'Y'), r.get('if_id', ''),
              r.get('memo', ''), r.get('info', ''), r.get('sort_no', 0),
              username,
              h_id, s_id, shop_id, gdmj_id))


def _upsert_minor(cur, h_id, s_id, shop_id, r, username):
    gdmr_id = r.get('gdmr_id', '')
    cur.execute("""
        SELECT shop_id FROM goods_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
    """, (h_id, s_id, shop_id, gdmr_id))
    exists = cur.fetchone()

    if exists is None:
        cur.execute("""
            INSERT INTO goods_minor (h_id, s_id, shop_id, gdmr_id, gdmr_nm, gdmj_id,
                gdmr_dp_yn, gdmr_dp_color, gdmr_dp_color_fcs, gdmr_dp_color_text,
                gdmr_text_size, gdmr_dp_aln, gdmr_bsn_yn, gdmr_prs_yn,
                gdmr_hgt_row, gdmr_wdt_row, gdmr_psr, gdmr_footer_yn,
                gdmr_dp_st, tablet_use_yn, gdt_dn_yn, gdmr_eng_nm,
                live_yn, if_id, memo, info, sort_no,
                cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, GETDATE(), ?, GETDATE())
        """, (h_id, s_id, shop_id, gdmr_id,
              r.get('gdmr_nm', ''), r.get('gdmj_id', ''),
              r.get('gdmr_dp_yn', 'Y'), _num_or_none(r.get('gdmr_dp_color')),
              _num_or_none(r.get('gdmr_dp_color_fcs')), _num_or_none(r.get('gdmr_dp_color_text')),
              r.get('gdmr_text_size', 0), r.get('gdmr_dp_aln', ''),
              r.get('gdmr_bsn_yn', 'Y'), r.get('gdmr_prs_yn', 'N'),
              r.get('gdmr_hgt_row', 0), r.get('gdmr_wdt_row', 0),
              r.get('gdmr_psr', ''), r.get('gdmr_footer_yn', 'N'),
              r.get('gdmr_dp_st', '0'), r.get('tablet_use_yn', 'N'),
              r.get('gdt_dn_yn', 'N'), r.get('gdmr_eng_nm', ''),
              r.get('live_yn', 'Y'), r.get('if_id', ''),
              r.get('memo', ''), r.get('info', ''), r.get('sort_no', 0),
              username, username))
    else:
        cur.execute("""
            UPDATE goods_minor
            SET gdmr_nm = ?, gdmj_id = ?,
                gdmr_dp_yn = ?, gdmr_dp_color = ?, gdmr_dp_color_fcs = ?,
                gdmr_dp_color_text = ?, gdmr_text_size = ?, gdmr_dp_aln = ?,
                gdmr_bsn_yn = ?, gdmr_prs_yn = ?,
                gdmr_hgt_row = ?, gdmr_wdt_row = ?, gdmr_psr = ?,
                gdmr_footer_yn = ?, gdmr_dp_st = ?,
                tablet_use_yn = ?, gdt_dn_yn = ?, gdmr_eng_nm = ?,
                live_yn = ?, if_id = ?, memo = ?, info = ?,
                sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
        """, (r.get('gdmr_nm', ''), r.get('gdmj_id', ''),
              r.get('gdmr_dp_yn', 'Y'), _num_or_none(r.get('gdmr_dp_color')),
              _num_or_none(r.get('gdmr_dp_color_fcs')), _num_or_none(r.get('gdmr_dp_color_text')),
              r.get('gdmr_text_size', 0), r.get('gdmr_dp_aln', ''),
              r.get('gdmr_bsn_yn', 'Y'), r.get('gdmr_prs_yn', 'N'),
              r.get('gdmr_hgt_row', 0), r.get('gdmr_wdt_row', 0),
              r.get('gdmr_psr', ''), r.get('gdmr_footer_yn', 'N'),
              r.get('gdmr_dp_st', '0'), r.get('tablet_use_yn', 'N'),
              r.get('gdt_dn_yn', 'N'), r.get('gdmr_eng_nm', ''),
              r.get('live_yn', 'Y'), r.get('if_id', ''),
              r.get('memo', ''), r.get('info', ''), r.get('sort_no', 0),
              username,
              h_id, s_id, shop_id, gdmr_id))
    _save_minor_cjk(cur, h_id, s_id, shop_id, gdmr_id, r)   # 분배 때도 중·일 분류명 복사


# ────────────────── 삭제 ──────────────────

def delete_kind(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                tab_type: str, id_value: str):
    """분류 삭제 (tab_type에 따라 대/중/소분류 DELETE)"""
    cur = conn.cursor()
    table_map = {
        'higher': ('goods_higher', 'gdh_id'),
        'major':  ('goods_major',  'gdmj_id'),
        'minor':  ('goods_minor',  'gdmr_id'),
    }
    if tab_type not in table_map:
        raise ValueError(f"잘못된 tab_type: {tab_type}")

    table, id_col = table_map[tab_type]
    sql = f"DELETE FROM {table} WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {id_col} = ?"
    cur.execute(sql, (h_id, s_id, shop_id, id_value))
    conn.commit()
    return {"deleted": cur.rowcount}
