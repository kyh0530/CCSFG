"""
business/common_db.py  –  공통 드롭다운 DB 함수
- fetch_headquarters  : 본사 목록
- fetch_subsidiaries  : 브랜드 목록
- fetch_branches      : 지사 목록
- fetch_shops         : 매장 목록
- fetch_cc_user_info  : 로그인 사용자 세션 정보 (main.py 로그인에서 사용)

PageToolbar.jsx 캐스케이드 드롭다운 + 로그인 세션 구성에서 호출.
"""

import pyodbc
from common_db import get_conn


# ── 본사 목록 ──
def fetch_headquarters(conn: pyodbc.Connection, p_id: str = "") -> list:
    """
    본사 목록 조회 (h_id 드롭다운)
    - ccu_st='A' : 전체 본사
    - ccu_st='P' : p_id로 필터
    """
    cur = conn.cursor()
    if p_id:
        cur.execute(
            """
            SELECT h_id, ISNULL(h_nm, h_id) AS h_nm
              FROM headquarters WITH(NOLOCK)
             WHERE ISNULL(live_yn, 'Y') = 'Y'
               AND p_id = ?
             ORDER BY h_id, sort_no
            """,
            p_id,
        )
    else:
        cur.execute(
            """
            SELECT h_id, ISNULL(h_nm, h_id) AS h_nm
              FROM headquarters WITH(NOLOCK)
             WHERE ISNULL(live_yn, 'Y') = 'Y'
             ORDER BY h_id, sort_no
            """
        )
    rows = cur.fetchall()
    return [{"value": r[0].strip(), "label": r[1].strip()} for r in rows]


# ── 브랜드 목록 ──
def fetch_subsidiaries(conn: pyodbc.Connection, h_id: str = "", p_id: str = "") -> list:
    """브랜드 목록 조회 (s_id 드롭다운)
    - h_id 빈 문자열 = 관리자/마스터 → 모든 본사의 모든 브랜드 반환
    - PK가 (h_id, s_id) 복합키이므로 응답 value도 'h_id|s_id' 복합키로 반환해야
      관리자 계정이 브랜드 선택 시 h_id가 정확히 매칭됨
    """
    cur = conn.cursor()
    conditions = ["ISNULL(s.live_yn, 'Y') = 'Y'"]
    params = []
    if h_id:
        conditions.append("s.h_id = ?")
        params.append(h_id)
    if p_id:
        conditions.append("s.h_id IN (SELECT h_id FROM headquarters WITH(NOLOCK) WHERE p_id = ?)")
        params.append(p_id)
    where = " AND ".join(conditions)
    cur.execute(
        f"""
        SELECT s.h_id, s.s_id, ISNULL(s.s_nm, s.s_id) AS s_nm,
               ISNULL(h.h_nm, s.h_id) AS h_nm
          FROM subsidiary s WITH(NOLOCK)
          LEFT JOIN headquarters h WITH(NOLOCK) ON s.h_id = h.h_id
         WHERE {where}
         ORDER BY h.sort_no, h.h_nm, h.h_id, s.sort_no, s.s_id
        """,
        *params,
    )
    rows = cur.fetchall()
    return [
        {
            "value": f"{r[0].strip()}|{r[1].strip()}",  # 복합키 'h_id|s_id'
            "label": r[2].strip(),
            "h_id":  r[0].strip(),
            "s_id":  r[1].strip(),
            "h_nm":  r[3].strip(),
        }
        for r in rows
    ]


# ── 지사 목록 ──
def fetch_branches(conn: pyodbc.Connection, h_id: str, s_id: str) -> list:
    """지사 목록 조회 (b_id 드롭다운)"""
    cur = conn.cursor()
    cur.execute(
        """
        SELECT b_id, ISNULL(b_nm, b_id) AS b_nm
          FROM branch WITH(NOLOCK)
         WHERE h_id = ?
           AND s_id = ?
           AND ISNULL(live_yn, 'Y') = 'Y'
         ORDER BY b_id, sort_no
        """,
        h_id, s_id,
    )
    rows = cur.fetchall()
    return [{"value": r[0].strip(), "label": r[1].strip()} for r in rows]


# ── 매장 목록 ──
def fetch_shops(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str = "") -> list:
    """매장 목록 조회 (shop_id 드롭다운)"""
    cur = conn.cursor()
    if b_id and b_id not in ("ALL", ""):
        cur.execute(
            """
            SELECT shop_id, ISNULL(shop_nm, shop_id) AS shop_nm
              FROM shop WITH(NOLOCK)
             WHERE h_id = ?
               AND s_id = ?
               AND b_id = ?
               AND ISNULL(live_yn, 'Y') = 'Y'
             ORDER BY sort_no, shop_nm, shop_id
            """,
            h_id, s_id, b_id,
        )
    else:
        cur.execute(
            """
            SELECT shop_id, ISNULL(shop_nm, shop_id) AS shop_nm
              FROM shop WITH(NOLOCK)
             WHERE h_id = ?
               AND s_id = ?
               AND ISNULL(live_yn, 'Y') = 'Y'
             ORDER BY sort_no, shop_nm, shop_id
            """,
            h_id, s_id,
        )
    rows = cur.fetchall()
    return [{"value": r[0].strip(), "label": r[1].strip()} for r in rows]


# ── 로그인 사용자 세션 정보 ──
def fetch_cc_user_info(conn_str: str, ccu_id: str) -> dict:
    """
    cc_user 기반 사용자 세션 정보 조회
    - main.py 로그인 처리에서 직접 conn_str로 호출하므로 conn_str 방식 유지
    """
    conn = get_conn(conn_str)
    try: 
      cur = conn.cursor()      
      cur.execute(
          """
        SELECT
            cc_user.h_id,
            cc_user.s_id,
            ISNULL(cc_user.b_id, '') AS b_id,
            cc_user.shop_id,
            (SELECT shop_nm FROM shop WITH(NOLOCK)
              WHERE cc_user.h_id = shop.h_id
                AND cc_user.s_id = shop.s_id
                AND cc_user.shop_id = shop.shop_id) AS shop_nm,
            ISNULL(cc_user.ccu_st, 'S') AS ccu_st,
            cc_user.ccu_nm,
            (SELECT ISNULL(s_nm, '') FROM subsidiary WITH(NOLOCK)
              WHERE cc_user.h_id = subsidiary.h_id
                AND cc_user.s_id = subsidiary.s_id) AS s_nm,
            (SELECT ISNULL(branch_yn, 'N') FROM headquarters WITH(NOLOCK)
              WHERE cc_user.h_id = headquarters.h_id) AS branch_yn,
            (SELECT ISNULL(b_nm, '') FROM branch WITH(NOLOCK)
              WHERE cc_user.h_id = branch.h_id
                AND cc_user.s_id = branch.s_id
                AND cc_user.b_id = branch.b_id) AS b_nm,
            (SELECT ISNULL(p_id, '') FROM headquarters WITH(NOLOCK)
              WHERE cc_user.h_id = headquarters.h_id) AS p_id,
            -- 업종 지정: 'F'외식형 / 'R'유통형 / 'A'전체사용 / ''미지정(=브랜드 업종 기준)
            -- NULL을 'F'로 채우면 유통 브랜드 사용자가 외식형으로 굳어지므로 빈값 유지
            ISNULL(cc_user.ccu_rtv_st, '') AS sct_rtv_st,
            ISNULL(cc_user.shop_admin_yn, 'N') AS shop_admin_yn,
            ISNULL(cc_user.dpte_admin_yn, 'N') AS dpte_admin_yn,
            ISNULL(cc_user.sct_id, '') AS sct_id
        FROM cc_user WITH(NOLOCK)
        WHERE ccu_id = ?
        """,
        ccu_id,
      )
      columns = [desc[0] for desc in cur.description]
      row = cur.fetchone()
      if not row:
        return {}
      # 선불카드 관리자 권한 — 컬럼이 없는 센터 DB 가 있어도 로그인이 막히면 안 되므로 별도 조회
      # (메인 SELECT 에 넣으면 컬럼 부재 시 로그인 전체 실패). 실패 시 'N' = 권한 없음.
      ppcard_admin_yn = 'N'
      try:
        cur.execute("SELECT ISNULL(ppcard_admin_yn,'N') FROM cc_user WITH(NOLOCK) WHERE ccu_id = ?", ccu_id)
        prow = cur.fetchone()
        if prow:
          ppcard_admin_yn = (str(prow[0]).strip().upper() or 'N')[:1]
      except Exception:
        pass

      # [CCSFG 2026-10-22] 입출금 관리자(cc_user.epse_admin_yn, PB sct.epse_admin_yn) — 같은 이유로 별도 조회, 실패 시 'N'
      #  사용: common_db.is_epse_admin (통장거래 현황 계좌별 잔액 내역 등)
      epse_admin_yn = 'N'
      try:
        cur.execute("SELECT ISNULL(epse_admin_yn,'N') FROM cc_user WITH(NOLOCK) WHERE ccu_id = ?", ccu_id)
        erow = cur.fetchone()
        if erow:
          epse_admin_yn = (str(erow[0]).strip().upper() or 'N')[:1]
      except Exception:
        pass

      # [CCSFG 2026-10-26] 근태 관리자(cc_user.suw_admin_yn, PB sct.suw_admin_yn) — 같은 이유로 별도 조회, 실패 시 'N'
      #  사용: suser_work/sua_cret_db (일용직 관리 — 근태 관리자가 아니면 오늘 자료만 저장)
      suw_admin_yn = 'N'
      try:
        cur.execute("SELECT ISNULL(suw_admin_yn,'N') FROM cc_user WITH(NOLOCK) WHERE ccu_id = ?", ccu_id)
        wrow = cur.fetchone()
        if wrow:
          suw_admin_yn = (str(wrow[0]).strip().upper() or 'N')[:1]
      except Exception:
        pass

      # SMS 계정(cc_user.SMS_ID/SMS_PW) — 컬럼이 아직 없을 수 있으므로 별도 조회·실패 무시(로그인 안전)
      sms_id = sms_pw = ''
      try:
        cur.execute("SELECT ISNULL(sms_id,''), ISNULL(sms_pw,'') FROM cc_user WITH(NOLOCK) WHERE ccu_id = ?", ccu_id)
        srow = cur.fetchone()
        if srow:
          sms_id = srow[0] or ''
          sms_pw = srow[1] or ''
      except Exception:
        pass
    finally:
      conn.close()

    info = dict(zip(columns, row))
    info['ppcard_admin_yn'] = ppcard_admin_yn
    info['epse_admin_yn'] = epse_admin_yn
    info['suw_admin_yn'] = suw_admin_yn
    info['sms_id'] = sms_id
    info['sms_pw'] = sms_pw
    for k, v in info.items():
        if isinstance(v, str):
            info[k] = v.strip()
    return info
