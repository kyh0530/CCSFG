"""
menu_db.py  –  SYS_MENU 테이블 DB 접근 계층
- auth_db.py 와 동일한 패턴 (pyodbc 직접 사용)
- 추후 권한/본사별 필터링 확장 가능
- [변경] MENU_GROUP 컬럼 추가 → 사이드바 구분선 지원
"""


def fetch_menus(db_conn, h_id: str = "ALL", s_id: str = "ALL", platform: str = "P", ccu_st: str = "",
                current_h_id: str = "", current_s_id: str = "", sct_id: str = "") -> list:
    """
    SYS_MENU 에서 대분류 + 소분류를 조회하여 트리 구조로 반환.
    - db_conn: FastAPI Depends(get_db)를 통해 주입된 연결 객체
    - h_id, s_id: SYS_MENU 템플릿 키 (보통 'ALL'/'ALL')
    - ccu_st: 사용자 권한 ('S'=매장 → SHOP_RTV_YN='N'인 메뉴 제외)
    - current_h_id, current_s_id: 로그인 사용자의 본사·기본 브랜드
        · 둘 다 있으면 → SUBSIDIARY 옵션 기반으로 메뉴 필터링
        · 하나라도 비면 → 필터 우회 (관리자/마스터 등 전체 메뉴 노출)
        · 브랜드 컬럼 NULL → ISNULL로 FOOD/N/N/N 디폴트 적용
    - sct_id: 로그인 사용자의 화면보안 그룹
        · 비어 있으면 보안 필터 우회 (제한 없음)
        · 값이 있으면 SECURITY_DISPLAY(live_yn='N')에 등록된 메뉴는 트리에서 제외

    Returns:
        [
            {
                "id": "m_business",
                "name": "매출분석",
                "sort_no": 100,
                "children": [
                    {
                        "id": "sub_menu_id",
                        "name": "소분류명",
                        "component_path": "react_component_name",
                        "sort_no": 110,
                        "menu_group": 1
                    }, ...
                ]
            }, ...
        ]
    """

    cur = db_conn.cursor()
    has_brand = bool((current_h_id or "").strip() and (current_s_id or "").strip())

    if has_brand:
        # 브랜드 옵션 기반 필터링 (BSN_TYPES + QR/Tablet/Kiosk)
        cur.execute(
            """
            SELECT m.MENU_ID, m.MENU_NM, m.PARENT_YN, m.PARENT_ID, m.PGM_ID, m.SORT_NO,
                   ISNULL(m.MENU_GROUP, 0) AS MENU_GROUP,
                   ISNULL(m.SHOP_RTV_YN, 'Y') AS SHOP_RTV_YN
              FROM SYS_MENU m WITH(NOLOCK)
              OUTER APPLY (
                  SELECT TOP 1
                         ISNULL(s.BSN_TYPE,    'FOOD') AS BSN_TYPE,
                         ISNULL(s.QR_ORDER_YN, 'N')    AS QR_ORDER_YN,
                         ISNULL(s.TABLET_YN,   'N')    AS TABLET_YN,
                         ISNULL(s.KIOSK_YN,    'N')    AS KIOSK_YN
                    FROM SUBSIDIARY s WITH(NOLOCK)
                   WHERE s.H_ID = ? AND s.S_ID = ?
              ) b
             WHERE m.H_ID = ?
               AND m.S_ID = ?
               AND m.PLATFORM_ST = ?
               AND ISNULL(m.LIVE_YN, 'Y') = 'Y'
               -- 업종 매칭: ALL 메뉴는 모두 노출, 그 외는 브랜드 업종과 일치해야 함
               AND (ISNULL(m.BSN_TYPES, 'ALL') = 'ALL'
                    OR m.BSN_TYPES = ISNULL(b.BSN_TYPE, 'FOOD'))
               -- 옵션 매칭 (OR 패턴):
               --   ① 메뉴가 옵션을 하나도 마킹하지 않으면 → 옵션 필터 없음 (모든 브랜드 노출)
               --   ② 메뉴가 어느 옵션이라도 'Y' 마킹했으면 → 그 중 하나라도 브랜드 'Y'와 일치하면 노출
               AND (
                    (ISNULL(m.QR_ORDER_YN,'N') <> 'Y'
                     AND ISNULL(m.TABLET_YN,'N') <> 'Y'
                     AND ISNULL(m.KIOSK_YN, 'N') <> 'Y')
                 OR (m.QR_ORDER_YN = 'Y' AND ISNULL(b.QR_ORDER_YN,'N') = 'Y')
                 OR (m.TABLET_YN   = 'Y' AND ISNULL(b.TABLET_YN,  'N') = 'Y')
                 OR (m.KIOSK_YN    = 'Y' AND ISNULL(b.KIOSK_YN,   'N') = 'Y')
               )
             ORDER BY m.SORT_NO, m.MENU_ID
            """,
            current_h_id, current_s_id,
            h_id, s_id, platform,
        )
    else:
        # 필터 우회: 세션에 브랜드 정보 없는 사용자(관리자·마스터 등) → 모든 메뉴 노출
        cur.execute(
            """
            SELECT MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, PGM_ID, SORT_NO,
                   ISNULL(MENU_GROUP, 0) AS MENU_GROUP,
                   ISNULL(SHOP_RTV_YN, 'Y') AS SHOP_RTV_YN
              FROM SYS_MENU WITH(NOLOCK)
             WHERE H_ID = ?
               AND S_ID = ?
               AND PLATFORM_ST = ?
               AND ISNULL(LIVE_YN, 'Y') = 'Y'
             ORDER BY SORT_NO, MENU_ID
            """,
            h_id,
            s_id,
            platform,
        )
    rows = cur.fetchall()

    is_shop = ccu_st in ('S', 'U')

    # ── 화면보안(SECURITY_DISPLAY) 숨김 메뉴 ID 집합 ──
    # security_display 에 live_yn='Y' 로 등록된 메뉴는 트리에서 제외(숨김)
    hidden_menu_ids = set()
    _sct = (sct_id or "").strip()
    _hid = (current_h_id or "").strip()
    if _sct and _hid:
        try:
            sc = db_conn.cursor()
            sc.execute(
                """
                SELECT sctd_menu_nm
                  FROM security_display WITH(NOLOCK)
                 WHERE h_id = ?
                   AND sct_id = ?
                   AND ISNULL(live_yn, 'N') = 'Y'
                """,
                _hid, _sct,
            )
            hidden_menu_ids = {(r[0] or "").strip() for r in sc.fetchall()}
        except Exception as _e:
            print(f"[WARN] security_display 조회 실패: {_e}")

    # ── 1) 대분류 / 소분류 분리 ──
    parents = []
    children_map = {}          # { parent_id: [child, ...] }

    for row in rows:
        menu_id     = (row[0] or "").strip()
        menu_nm     = (row[1] or "").strip()
        parent_yn   = (row[2] or "").strip().upper()
        parent_id   = (row[3] or "").strip() if row[3] else None
        pgm_id      = (row[4] or "").strip() if row[4] else ""
        sort_no     = row[5] if row[5] is not None else 9999
        menu_group  = row[6] if row[6] is not None else 0
        shop_rtv_yn = (row[7] or "Y").strip().upper()

        # 매장 권한이고 SHOP_RTV_YN='N'이면 제외
        if is_shop and shop_rtv_yn == 'N':
            continue

        # 화면보안 숨김 메뉴 제외
        if menu_id in hidden_menu_ids:
            continue

        if parent_yn == "Y":
            parents.append({
                "id": menu_id,
                "name": menu_nm,
                "sort_no": sort_no,
                "children": [],
            })
        else:
            child = {
                "id": menu_id,
                "name": menu_nm,
                "component_path": pgm_id,
                "sort_no": sort_no,
                "menu_group": menu_group,
            }
            if parent_id:
                children_map.setdefault(parent_id, []).append(child)

    # ── 2) 대분류에 소분류 매핑 (소분류 없는 대분류는 제거) ──
    #    매장 권한이거나 화면보안 적용 사용자는 빈 대분류 제거
    has_sct = bool(hidden_menu_ids)
    result = []
    for p in parents:
        p["children"] = children_map.get(p["id"], [])
        if p["children"] or not (is_shop or has_sct):
            result.append(p)

    return result


# ═══════════════════════════════════════════════════════════
#  즐겨찾기 관련 함수
# ═══════════════════════════════════════════════════════════

def fetch_favorites(db_conn, h_id: str, username: str) -> list:
    """
    사용자별 즐겨찾기 목록 조회
    - SYS_MENU와 JOIN하여 메뉴명도 함께 반환
    - SORT_NO 순 정렬
    """
    cur = db_conn.cursor()
    cur.execute(
        """
        SELECT f.MENU_ID,
               ISNULL(m.MENU_NM, f.MENU_ID) AS MENU_NM,
               f.SORT_NO
          FROM SYS_MENU_FAVORITE f WITH(NOLOCK)
          LEFT JOIN SYS_MENU m WITH(NOLOCK)
            ON m.MENU_ID = f.MENU_ID
           AND m.H_ID = 'ALL'
           AND m.S_ID = 'ALL'
           AND m.PLATFORM_ST = 'M'
           AND m.PARENT_YN = 'N'
         WHERE f.H_ID = ?
           AND f.USERNAME = ?
         ORDER BY f.SORT_NO, f.MENU_ID
        """,
        h_id,
        username,
    )
    rows = cur.fetchall()
    return [
        {
            "menu_id": (row[0] or "").strip(),
            "menu_nm": (row[1] or "").strip(),
            "sort_no": row[2] if row[2] is not None else 0,
        }
        for row in rows
    ]


def toggle_favorite(db_conn, h_id: str, username: str, menu_id: str) -> dict:
    """
    즐겨찾기 추가/삭제 토글
    - 이미 있으면 DELETE → { action: 'removed' }
    - 없으면 INSERT (SORT_NO = 현재 MAX + 1) → { action: 'added' }
    """
    cur = db_conn.cursor()

    # 1) 존재 여부 확인
    cur.execute(
        """
        SELECT COUNT(*)
          FROM SYS_MENU_FAVORITE WITH(NOLOCK)
         WHERE H_ID = ? AND USERNAME = ? AND MENU_ID = ?
        """,
        h_id, username, menu_id,
    )
    exists = cur.fetchone()[0] > 0

    if exists:
        cur.execute(
            """
            DELETE FROM SYS_MENU_FAVORITE
             WHERE H_ID = ? AND USERNAME = ? AND MENU_ID = ?
            """,
            h_id, username, menu_id,
        )
        db_conn.commit()
        return {"action": "removed", "menu_id": menu_id}
    else:
        cur.execute(
            """
            SELECT ISNULL(MAX(SORT_NO), 0)
              FROM SYS_MENU_FAVORITE WITH(NOLOCK)
             WHERE H_ID = ? AND USERNAME = ?
            """,
            h_id, username,
        )
        max_sort = cur.fetchone()[0]

        cur.execute(
            """
            INSERT INTO SYS_MENU_FAVORITE (H_ID, USERNAME, MENU_ID, SORT_NO)
            VALUES (?, ?, ?, ?)
            """,
            h_id, username, menu_id, max_sort + 1,
        )
        db_conn.commit()
        return {"action": "added", "menu_id": menu_id}


def update_favorite_order(db_conn, h_id: str, username: str, menu_ids: list) -> dict:
    """
    즐겨찾기 순서 일괄 변경 (드래그 후 호출)
    - menu_ids: 새 순서대로 정렬된 MENU_ID 리스트
    - 각 항목의 SORT_NO를 1, 2, 3, ... 으로 갱신
    """
    cur = db_conn.cursor()
    for idx, menu_id in enumerate(menu_ids):
        cur.execute(
            """
            UPDATE SYS_MENU_FAVORITE
               SET SORT_NO = ?
             WHERE H_ID = ? AND USERNAME = ? AND MENU_ID = ?
            """,
            idx + 1, h_id, username, menu_id,
        )
    db_conn.commit()
    return {"updated": len(menu_ids)}