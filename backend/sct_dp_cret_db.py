"""
CC보안그룹메뉴 등록 (m_sct_dp_cret) DB 모듈
- Tab1: 보안그룹 ↔ 메뉴 매칭 (SECURITY_DISPLAY)
- Tab2: 보안그룹 등록 (SECURITY)
- PK: SECURITY(H_ID, SCT_ID), SECURITY_DISPLAY(H_ID, SCT_ID, SCTD_MENU_NM)
"""

import pyodbc
from datetime import datetime
from decimal import Decimal
from menu_db import menu_template_h_id, MENU_TEMPLATE_S_ID


def _rows_from_cursor(cur) -> list:
    """커서 결과를 dict 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = []
    for r in cur.fetchall():
        row = {}
        for i, col in enumerate(columns):
            val = r[i]
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            row[col] = val if val is not None else ""
        rows.append(row)
    return rows


# ──────────────────────────────────────────────
# [Tab1] 보안그룹 목록 (드롭다운용)
# ──────────────────────────────────────────────
def fetch_sct_combo(conn: pyodbc.Connection, h_id: str) -> list:
    cur = conn.cursor()
    cur.execute("""
        SELECT sct_id, sct_nm
          FROM security WITH(NOLOCK)
         WHERE h_id = ?
           AND live_yn = 'Y'
         ORDER BY sort_no, sct_nm
    """, (h_id,))
    return [{"sct_id": r[0] or "", "sct_nm": r[1] or ""} for r in cur.fetchall()]


# ──────────────────────────────────────────────
# [Tab1] 전체 메뉴 목록 + 보안그룹 매칭 (SECURITY_DISPLAY)
# ──────────────────────────────────────────────
def fetch_menu_with_sct(conn: pyodbc.Connection, h_id: str, sct_id: str) -> list:
    cur = conn.cursor()
    cur.execute("""
        SELECT m.menu_id,
               m.menu_nm,
               m.parent_yn,
               m.parent_id,
               m.sort_no,
               m.PLATFORM_ST AS platform_st,
               CASE WHEN d.sctd_menu_nm IS NOT NULL AND d.live_yn = 'Y' THEN 'Y' ELSE 'N' END AS hidden,
               CASE WHEN d.sctd_menu_nm IS NOT NULL AND ISNULL(d.sctd_file_save_yn,'Y') = 'N' THEN 'Y' ELSE 'N' END AS excel_off
          FROM sys_menu m WITH(NOLOCK)
          LEFT JOIN security_display d WITH(NOLOCK)
            ON d.h_id = ? AND d.sct_id = ? AND d.sctd_menu_nm = m.menu_id
         WHERE m.h_id = ? AND m.s_id = ?
           AND m.PLATFORM_ST IN ('P', 'M')
           AND ISNULL(m.live_yn, 'Y') = 'Y'
         ORDER BY m.PLATFORM_ST, m.sort_no
    """, (h_id, sct_id, menu_template_h_id(), MENU_TEMPLATE_S_ID))
    return _rows_from_cursor(cur)


# ──────────────────────────────────────────────
# [Tab1] 보안그룹-메뉴 매칭 저장 (DELETE + INSERT)
# ──────────────────────────────────────────────
def save_sct_dp(conn: pyodbc.Connection, h_id: str, sct_id: str,
                rows: list, username: str) -> int:
    cur = conn.cursor()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # 기존 매칭 전체 삭제
    cur.execute("""
        DELETE FROM security_display WHERE h_id = ? AND sct_id = ?
    """, (h_id, sct_id))

    # 제한(숨김 또는 엑셀차단) 설정된 메뉴만 INSERT
    cnt = 0
    for row in rows:
        menu_id = (row.get("menu_id") or "").strip()
        if not menu_id:
            continue
        hidden = row.get("hidden", "N")
        excel_off = row.get("excel_off", "N")
        # 둘 다 N이면 제한 없음 → row 불필요
        if hidden != "Y" and excel_off != "Y":
            continue
        # [CCSFG] PB 규약: live_yn='Y' = 숨김 (PB w_sct_dp_cret 저장, uo_menu 조회, menu_db.fetch_menus 와 동일).
        #   webCC 원본은 반대('N'=숨김)로 저장해 메뉴 트리와 어긋났다 → 엑셀만 막은 메뉴가 트리에서 사라짐.
        live_yn = "Y" if hidden == "Y" else "N"
        file_save_yn = "N" if excel_off == "Y" else "Y"
        cur.execute("""
            INSERT INTO security_display
                   (h_id, sct_id, sctd_menu_nm, live_yn,
                    sctd_file_save_yn, cret_usrid, cret_dt)
            VALUES (?, ?, ?, ?,
                    ?, ?, ?)
        """, (
            h_id, sct_id, menu_id, live_yn,
            file_save_yn, username, now,
        ))
        cnt += 1

    conn.commit()
    return cnt


# ──────────────────────────────────────────────
# [Tab2] 보안그룹 목록 조회
# ──────────────────────────────────────────────
def fetch_sct_list(conn: pyodbc.Connection, h_id: str) -> list:
    cur = conn.cursor()
    cur.execute("""
        SELECT sct_id, sct_nm, live_yn, if_id, memo, info,
               sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt
          FROM security WITH(NOLOCK)
         WHERE h_id = ?
         ORDER BY sort_no, sct_id
    """, (h_id,))
    return _rows_from_cursor(cur)


# ──────────────────────────────────────────────
# [Tab2] 보안그룹 저장 (INSERT/UPDATE)
# ──────────────────────────────────────────────
def save_sct_rows(conn: pyodbc.Connection, h_id: str,
                  rows: list, username: str) -> dict:
    cur = conn.cursor()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    inserted = 0
    updated = 0

    for row in rows:
        sct_id = (row.get("sct_id") or "").strip()
        if not sct_id:
            continue

        is_new = row.get("_new", False)

        if is_new:
            cur.execute("""
                INSERT INTO security (h_id, sct_id, sct_nm, live_yn,
                                      if_id, memo, info, sort_no,
                                      cret_usrid, cret_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                h_id, sct_id,
                row.get("sct_nm", ""),
                row.get("live_yn", "Y"),
                row.get("if_id", ""),
                row.get("memo", ""),
                row.get("info", ""),
                row.get("sort_no", 0),
                username, now,
            ))
            inserted += 1
        else:
            cur.execute("""
                UPDATE security
                   SET sct_nm    = ?,
                       live_yn   = ?,
                       if_id     = ?,
                       memo      = ?,
                       info      = ?,
                       sort_no   = ?,
                       mod_usrid = ?,
                       mod_dt    = ?
                 WHERE h_id = ? AND sct_id = ?
            """, (
                row.get("sct_nm", ""),
                row.get("live_yn", "Y"),
                row.get("if_id", ""),
                row.get("memo", ""),
                row.get("info", ""),
                row.get("sort_no", 0),
                username, now,
                h_id, sct_id,
            ))
            updated += 1

    conn.commit()
    return {"inserted": inserted, "updated": updated}


# ──────────────────────────────────────────────
# [Tab2] 보안그룹 삭제
# ──────────────────────────────────────────────
def delete_sct(conn: pyodbc.Connection, h_id: str, sct_id: str) -> int:
    cur = conn.cursor()
    # SECURITY_DISPLAY 매칭도 함께 삭제
    cur.execute("""
        DELETE FROM security_display WHERE h_id = ? AND sct_id = ?
    """, (h_id, sct_id))
    cur.execute("""
        DELETE FROM security WHERE h_id = ? AND sct_id = ?
    """, (h_id, sct_id))
    cnt = cur.rowcount
    conn.commit()
    return cnt
