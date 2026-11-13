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
from common_db import check_varchar_bytes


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
    """PB w_sct_dp_cret ue_save(tabpage_1) — 그룹의 SECURITY_DISPLAY 를 모두 지우고 제한한 메뉴만 다시 넣는다.
    [CCSFG 2026-11-13] PB 와 같게 SCTD_ST(사용 Y/N)·SCTD_LV(1 대메뉴 / 2 화면)도 채움. 숨긴 메뉴 = live_yn 'Y'·SCTD_ST 'N',
      파일저장만 막은 화면 = live_yn 'N'·SCTD_ST 'Y'·SCTD_FILE_SAVE_YN 'N' (PB 는 보이는 화면에만 파일저장 행). 오류면 되돌림.
      SCTD_LV_1ST/2ND(PB 메뉴 객체의 배열 순번)는 웹 메뉴로 같게 만들 수 없어 비움 — PB 메뉴 숨김(uo_menu)은 live_yn 만 봄."""
    cur = conn.cursor()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    cur.execute("""
        SELECT m.menu_id, m.parent_yn
          FROM sys_menu m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ?
    """, (menu_template_h_id(), MENU_TEMPLATE_S_ID))
    lv = {(r[0] or "").strip(): (1 if (r[1] or "").strip().upper() == "Y" else 2) for r in cur.fetchall()}
    cnt = 0
    try:
        cur.execute("DELETE FROM security_display WHERE h_id = ? AND sct_id = ?", (h_id, sct_id))
        for row in rows:
            menu_id = (row.get("menu_id") or "").strip()
            if not menu_id:
                continue
            hidden = row.get("hidden", "N") == "Y"
            excel_off = row.get("excel_off", "N") == "Y"
            if not hidden and not excel_off:
                continue   # 제한 없음 → 행 없음 (PB 와 같음)
            if hidden:
                live_yn, st, file_save_yn = "Y", "N", None
            else:
                live_yn, st, file_save_yn = "N", "Y", "N"
            cur.execute("""
                INSERT INTO security_display
                       (h_id, sct_id, sctd_menu_nm, sctd_st, sctd_lv, live_yn,
                        sctd_file_save_yn, cret_usrid, cret_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (h_id, sct_id, menu_id, st, lv.get(menu_id, 2), live_yn, file_save_yn, username, now))
            cnt += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return cnt


# ──────────────────────────────────────────────
# [Tab2] 보안그룹 목록 조회
# ──────────────────────────────────────────────
def fetch_sct_list(conn: pyodbc.Connection, h_id: str) -> list:
    cur = conn.cursor()
    cur.execute("""
        SELECT sct_id, sct_nm, live_yn, ISNULL(sct_mdi_file_save_yn, 'Y') AS sct_mdi_file_save_yn,
               if_id, memo, info, sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt
          FROM security WITH(NOLOCK)
         WHERE h_id = ?
         ORDER BY sort_no, sct_id
    """, (h_id,))
    return _rows_from_cursor(cur)


# ──────────────────────────────────────────────
# [Tab2] 보안그룹 저장 (INSERT/UPDATE)
# ──────────────────────────────────────────────
# 글자 한도(바이트) = sys.columns SECURITY varchar — 화면 maxBytes 와 같게
SCT_BYTES = {"sct_id": (10, "ID"), "sct_nm": (50, "보안 그룹 명칭"), "if_id": (20, "연동 ID"), "memo": (200, "Memo")}


def save_sct_rows(conn: pyodbc.Connection, h_id: str,
                  rows: list, username: str) -> dict:
    """PB tabpage_2 dw_2(d_security_cret) Update — [CCSFG 2026-11-13] '메인화면 파일저장'(sct_mdi_file_save_yn) 칸 추가,
    글자 길이·순서 숫자 확인, ID 중복 확인, 오류면 되돌림"""
    cur = conn.cursor()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    inserted = updated = 0
    cur.execute("SELECT sct_id FROM security WITH(NOLOCK) WHERE h_id = ?", (h_id,))
    have = {(r[0] or "").strip() for r in cur.fetchall()}
    seen = set()
    try:
        for i, row in enumerate(rows, 1):
            sct_id = (row.get("sct_id") or "").strip()
            if not sct_id:
                raise ValueError("보안그룹ID를 입력하세요.")
            if not (row.get("sct_nm") or "").strip():
                raise ValueError("보안그룹명을 입력하세요.")
            is_new = bool(row.get("_new"))
            if sct_id in seen or (is_new and sct_id in have):
                raise ValueError(f"ID '{sct_id}' 는 이미 있습니다. 다른 ID 를 넣으세요.")
            seen.add(sct_id)
            v = {k: (str(row.get(k) or "").strip() or None) for k in ("sct_nm", "if_id", "memo")}
            check_varchar_bytes([(lb, sct_id if k == "sct_id" else v.get(k), n) for k, (n, lb) in SCT_BYTES.items()])
            s = str(row.get("sort_no") if row.get("sort_no") is not None else "").replace(",", "").strip()
            try:
                sort_no = int(float(s)) if s else None
            except ValueError:
                raise ValueError("순서는 숫자로 입력하세요.") from None
            if sort_no is not None and abs(sort_no) > 32767:
                raise ValueError("순서 값이 너무 큽니다.")
            live = "N" if row.get("live_yn") == "N" else "Y"
            mdi = "N" if row.get("sct_mdi_file_save_yn") == "N" else "Y"
            if is_new:
                cur.execute("""
                    INSERT INTO security (h_id, sct_id, sct_nm, live_yn, sct_mdi_file_save_yn,
                                          if_id, memo, info, sort_no, cret_usrid, cret_dt)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (h_id, sct_id, v["sct_nm"], live, mdi, v["if_id"], v["memo"],
                      (str(row.get("info") or "").strip() or None), sort_no, username, now))
                inserted += 1
            else:
                cur.execute("""
                    UPDATE security
                       SET sct_nm = ?, live_yn = ?, sct_mdi_file_save_yn = ?, if_id = ?, memo = ?, sort_no = ?,
                           mod_usrid = ?, mod_dt = ?
                     WHERE h_id = ? AND sct_id = ?
                """, (v["sct_nm"], live, mdi, v["if_id"], v["memo"], sort_no, username, now, h_id, sct_id))
                if cur.rowcount != 1:
                    raise ValueError(f"ID '{sct_id}' 자료가 없습니다. 다시 조회하세요.")
                updated += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": inserted, "updated": updated}


# ──────────────────────────────────────────────
# [Tab2] 보안그룹 삭제
# ──────────────────────────────────────────────
def delete_sct(conn: pyodbc.Connection, h_id: str, sct_id: str) -> int:
    cur = conn.cursor()
    try:
        # SECURITY_DISPLAY 매칭도 함께 삭제 (webCC — PB 는 그룹 행만 지움)
        cur.execute("DELETE FROM security_display WHERE h_id = ? AND sct_id = ?", (h_id, sct_id))
        cur.execute("DELETE FROM security WHERE h_id = ? AND sct_id = ?", (h_id, sct_id))
        cnt = cur.rowcount
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return cnt
