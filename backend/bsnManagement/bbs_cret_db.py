"""
공지사항 등록/관리 – DB 함수
"""
from decimal import Decimal


# ── 목록 조회 ──
def fetch_bbs_list(conn, h_id, s_id='', shop_id='ALL'):
    cur = conn.cursor()
    cur.execute("""
        SELECT
            bbs.h_id,
            bbs.s_id,
            bbs.shop_id,
            CONVERT(VARCHAR(10), bbs.bbs_dt, 120)  AS bbs_dt,
            bbs.bbs_no,
            bbs.bbs_reply_no,
            bbs.bbs_st,
            bbs.bbs_nm,
            bbs.bbs_pw_yn,
            CONVERT(VARCHAR(16), bbs.bbs_fm_dt, 120) AS bbs_fm_dt,
            CONVERT(VARCHAR(16), bbs.bbs_to_dt, 120) AS bbs_to_dt,
            ISNULL(bbs.bbs_view_cnt, 0)              AS bbs_view_cnt,
            bbs.live_yn,
            bbs.cret_usrid,
            CONVERT(VARCHAR(19), bbs.cret_dt, 120)    AS cret_dt,
            bbs.mod_usrid,
            CONVERT(VARCHAR(19), ISNULL(bbs.mod_dt, bbs.cret_dt), 120) AS mod_dt,
            ISNULL(ccu.ccu_nm, bbs.cret_usrid)        AS sct_nm
        FROM bbs WITH(NOLOCK)
        LEFT OUTER JOIN cc_user ccu WITH(NOLOCK)
            ON bbs.cret_usrid = ccu.ccu_id
        WHERE bbs.h_id = ?
          AND bbs.s_id IN ('', 'ALL', ISNULL(?, 'ALL'))
          AND bbs.shop_id IN (?, 'ALL')
          AND bbs.live_yn = 'Y'
        ORDER BY bbs.bbs_dt DESC, bbs.bbs_no DESC
    """, (h_id, s_id, shop_id))
    columns = [desc[0] for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        d = {}
        for i, val in enumerate(row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            d[columns[i]] = val
        rows.append(d)
    return rows


# ── 상세 조회 ──
def fetch_bbs_detail(conn, h_id, bbs_dt, bbs_no, bbs_reply_no=0):
    cur = conn.cursor()
    cur.execute("""
        SELECT
            bbs.h_id,
            bbs.s_id,
            bbs.shop_id,
            CONVERT(VARCHAR(10), bbs.bbs_dt, 120)  AS bbs_dt,
            bbs.bbs_no,
            bbs.bbs_reply_no,
            bbs.bbs_st,
            bbs.bbs_nm,
            CAST(bbs.bbs_content AS NVARCHAR(MAX))  AS bbs_content,
            bbs.bbs_pw_yn,
            bbs.bbs_pw,
            CONVERT(VARCHAR(16), bbs.bbs_fm_dt, 120) AS bbs_fm_dt,
            CONVERT(VARCHAR(16), bbs.bbs_to_dt, 120) AS bbs_to_dt,
            ISNULL(bbs.bbs_view_cnt, 0)              AS bbs_view_cnt,
            bbs.live_yn,
            bbs.cret_usrid,
            CONVERT(VARCHAR(19), bbs.cret_dt, 120)    AS cret_dt,
            bbs.mod_usrid,
            CONVERT(VARCHAR(19), ISNULL(bbs.mod_dt, bbs.cret_dt), 120) AS mod_dt,
            ISNULL(ccu.ccu_nm, bbs.cret_usrid)        AS sct_nm
        FROM bbs WITH(NOLOCK)
        LEFT OUTER JOIN cc_user ccu WITH(NOLOCK)
            ON bbs.cret_usrid = ccu.ccu_id
        WHERE bbs.h_id = ?
          AND bbs.bbs_dt = ?
          AND bbs.bbs_no = ?
          AND bbs.bbs_reply_no = ?
    """, (h_id, bbs_dt, bbs_no, bbs_reply_no))
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    d = {}
    for i, val in enumerate(row):
        if isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        d[columns[i]] = val
    return d


# ── 조회수 증가 ──
def increment_view_count(conn, h_id, s_id, shop_id, bbs_dt, bbs_no, bbs_reply_no):
    cur = conn.cursor()
    cur.execute("""
        UPDATE bbs
           SET bbs_view_cnt = ISNULL(bbs_view_cnt, 0) + 1
         WHERE h_id     = ?
           AND s_id     = ?
           AND shop_id  = ?
           AND bbs_dt   = ?
           AND bbs_no   = ?
           AND bbs_reply_no = ?
    """, (h_id, s_id, shop_id, bbs_dt, bbs_no, bbs_reply_no))
    conn.commit()


# ── 저장 (신규 / 수정) ──
def save_bbs(conn, h_id, s_id, shop_id, data, username):
    """
    data: dict with keys bbs_nm, bbs_content, bbs_pw_yn, bbs_pw,
          popup_yn (공지 팝업), bbs_fm_dt, bbs_to_dt,
          bbs_dt (수정 시), bbs_no (수정 시)
    """
    cur = conn.cursor()
    is_new = not data.get('bbs_no')

    if is_new:
        # PK 채번: 해당 일자 max(bbs_no) + 1
        cur.execute("""
            SELECT ISNULL(MAX(bbs_no), 0)
              FROM bbs WITH(NOLOCK)
             WHERE h_id = ?
               AND s_id = ?
               AND shop_id = ?
               AND bbs_dt = CONVERT(DATE, GETDATE())
        """, (h_id, s_id, shop_id))
        max_no = cur.fetchone()[0] or 0
        new_no = max_no + 1

        fm_dt = data.get('bbs_fm_dt') or None
        to_dt = data.get('bbs_to_dt') or None

        cur.execute("""
            INSERT INTO bbs (
                h_id, s_id, shop_id, bbs_dt, bbs_no, bbs_reply_no,
                bbs_st, bbs_nm, bbs_content,
                bbs_pw_yn, bbs_pw,
                bbs_fm_dt, bbs_to_dt,
                live_yn, bbs_view_cnt,
                cret_usrid, cret_dt
            ) VALUES (
                ?, ?, ?, CONVERT(DATE, GETDATE()), ?, 0,
                'B', ?, ?,
                ?, ?,
                ?, ?,
                'Y', 0,
                ?, GETDATE()
            )
        """, (
            h_id, s_id, shop_id, new_no,
            data.get('bbs_nm', ''),
            data.get('bbs_content', ''),
            data.get('bbs_pw_yn', 'N'),
            data.get('bbs_pw', ''),
            fm_dt, to_dt,
            username,
        ))
        conn.commit()
        return {'inserted': 1, 'bbs_no': new_no}
    else:
        # 수정
        fm_dt = data.get('bbs_fm_dt') or None
        to_dt = data.get('bbs_to_dt') or None

        cur.execute("""
            UPDATE bbs
               SET bbs_nm      = ?,
                   bbs_content = ?,
                   bbs_pw_yn   = ?,
                   bbs_pw      = ?,
                   bbs_fm_dt   = ?,
                   bbs_to_dt   = ?,
                   mod_usrid   = ?,
                   mod_dt      = GETDATE()
             WHERE h_id    = ?
               AND s_id    = ?
               AND shop_id = ?
               AND bbs_dt  = ?
               AND bbs_no  = ?
               AND bbs_reply_no = 0
        """, (
            data.get('bbs_nm', ''),
            data.get('bbs_content', ''),
            data.get('bbs_pw_yn', 'N'),
            data.get('bbs_pw', ''),
            fm_dt, to_dt,
            username,
            h_id, s_id, shop_id,
            data['bbs_dt'], data['bbs_no'],
        ))
        conn.commit()
        return {'updated': 1}


# ── 삭제 (soft delete) ──
def delete_bbs(conn, h_id, s_id, shop_id, bbs_dt, bbs_no, username):
    cur = conn.cursor()
    cur.execute("""
        UPDATE bbs
           SET live_yn    = 'N',
               mod_usrid  = ?,
               mod_dt     = GETDATE()
         WHERE h_id    = ?
           AND s_id    = ?
           AND shop_id = ?
           AND bbs_dt  = ?
           AND bbs_no  = ?
           AND bbs_reply_no = 0
    """, (username, h_id, s_id, shop_id, bbs_dt, bbs_no))
    conn.commit()
    return {'deleted': 1}
