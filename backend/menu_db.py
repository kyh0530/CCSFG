"""
menu_db.py  –  SYS_MENU 테이블 DB 접근 계층
- auth_db.py 와 동일한 패턴 (pyodbc 직접 사용)
- 추후 권한/본사별 필터링 확장 가능
- [변경] MENU_GROUP 컬럼 추가 → 사이드바 구분선 지원
"""


def fetch_menus(db_conn, h_id: str = "ALL", s_id: str = "ALL", platform: str = "P", ccu_st: str = "") -> list:
    """
    SYS_MENU 에서 대분류 + 소분류를 조회하여 트리 구조로 반환.
    - db_conn: FastAPI Depends(get_db)를 통해 주입된 연결 객체
    - ccu_st: 사용자 권한 ('S'=매장 → SHOP_RTV_YN='N'인 메뉴 제외)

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
    result = []
    for p in parents:
        p["children"] = children_map.get(p["id"], [])
        if p["children"] or not is_shop:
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
           AND m.H_ID = f.H_ID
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