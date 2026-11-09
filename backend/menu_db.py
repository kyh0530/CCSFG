"""
menu_db.py  –  SYS_MENU 테이블 DB 접근 계층
- auth_db.py 와 동일한 패턴 (pyodbc 직접 사용)
- 추후 권한/본사별 필터링 확장 가능
- [변경] MENU_GROUP 컬럼 추가 → 사이드바 구분선 지원
- [CCSFG] 메뉴 템플릿 키를 menu_template_h_id() 하나로 관리 (webCC 는 'ALL' 고정)
"""

import os

# ── SYS_MENU 템플릿 키 (CCSFG) ──
# webCC 와 같은 DB 의 SYS_MENU 를 쓰므로 CCSFG 메뉴는 H_ID='CCSFG' 로 따로 둔다 (db_scripts/ccsfg_menu.sql).
# 메뉴 트리(menu_router)·보안그룹 메뉴 매칭(sct_dp_cret_db)이 같이 쓴다. .env WEBCC_MENU_H_ID 로 바꿀 수 있다.
# main.py 가 load_dotenv 보다 라우터를 먼저 import 하므로 환경변수는 호출 시점에 읽는다.
MENU_TEMPLATE_S_ID = "ALL"


def menu_template_h_id() -> str:
    return (os.getenv("WEBCC_MENU_H_ID", "CCSFG") or "CCSFG").strip()


def _env_hidden_tops(db_conn, h_id: str, ccu_st: str) -> set:
    """
    [CCSFG] 본사 수발주·재고 유형에 따라 꺼지는 대메뉴 ID (PB uo_menu.wf_add_lv1 그대로)
    - 메뉴ID 는 PB 메뉴 객체명 (db_scripts/ccsfg_menu.sql)
    - 기본값은 PB 로그인과 같게: SORDER_ENV_ST 'B', STOCK_ENV_ST 'N' (w_login.srw)
      · 수발주관리HQ(m_hq_sorder): SORDER_ENV_ST 가 H·T 가 아니면 숨김
      · 수발주관리(m_newsorder)   : SORDER_ENV_ST 가 S·B·T 가 아니면 숨김
      · SORDER_ENV_ST <> 'T' 이고 관리자(ccu_st='A')가 아니면
          STOCK_ENV_ST <> 'H' → 재고관리HQ(m_stock_hq) 숨김, = 'H' → 재고관리(m_stock) 숨김
      예) 신화푸드 SHINHWA·SFGTEST 는 둘 다 'H' → 수발주관리·재고관리 숨김
    """
    try:
        cur = db_conn.cursor()
        cur.execute(
            """
            SELECT ISNULL(SORDER_ENV_ST, 'B'), ISNULL(STOCK_ENV_ST, 'N')
              FROM Headquarters WITH(NOLOCK)
             WHERE h_id = ?
            """,
            h_id,
        )
        row = cur.fetchone()
    except Exception as e:
        print(f"[WARN] Headquarters 수발주·재고 유형 조회 실패: {e}")
        return set()
    sorder_st = ((row[0] if row else 'B') or 'B').strip().upper()
    stock_st = ((row[1] if row else 'N') or 'N').strip().upper()

    hidden = set()
    if sorder_st not in ('H', 'T'):
        hidden.add('m_hq_sorder')
    if sorder_st not in ('S', 'B', 'T'):
        hidden.add('m_newsorder')
    if sorder_st != 'T' and (ccu_st or '').strip().upper() != 'A':
        hidden.add('m_stock_hq' if stock_st != 'H' else 'm_stock')
    return hidden


def _resolve_user_bsn_type(rtv_st: str) -> str:
    """
    접속 ID 단위 업종 지정(cc_user.ccu_rtv_st)을 SYS_MENU.BSN_TYPES 비교값으로 변환.

    - 'A'(전체사용) → 'ALL'   : 업종 필터 자체를 무력화(외식·유통 메뉴 모두 노출)
    - 'F'(외식형)   → 'FOOD'
    - 'R'(유통형)   → 'RETAIL'
    - 그 외/빈값     → ''      : 미지정 → 기존대로 브랜드(SUBSIDIARY.BSN_TYPE) 기준
    """
    _v = (rtv_st or "").strip().upper()
    if _v == "A":
        return "ALL"
    if _v == "F":
        return "FOOD"
    if _v == "R":
        return "RETAIL"
    return ""


def _bundle_rows(cur, platform: str, user_bsn: str, current_h_id: str, current_s_id: str, has_brand: bool) -> list:
    """menu_bundle.MENU_ROWS 를 SYS_MENU 조회 결과와 같은 모양으로 — 업종·옵션 거르기는 fetch_menus SQL 과 같은 규칙"""
    from menu_bundle import MENU_ROWS
    b_type, b_opt = 'FOOD', {'QR': 'N', 'TABLET': 'N', 'KIOSK': 'N'}
    if has_brand:
        cur.execute(
            "SELECT TOP 1 ISNULL(BSN_TYPE,'FOOD'), ISNULL(QR_ORDER_YN,'N'), ISNULL(TABLET_YN,'N'), ISNULL(KIOSK_YN,'N') "
            "FROM SUBSIDIARY WITH(NOLOCK) WHERE H_ID = ? AND S_ID = ?",
            current_h_id, current_s_id,
        )
        r = cur.fetchone()
        if r:
            b_type = (r[0] or 'FOOD').strip()
            b_opt = {'QR': (r[1] or 'N').strip(), 'TABLET': (r[2] or 'N').strip(), 'KIOSK': (r[3] or 'N').strip()}
    # 업종 비교값: 접속 ID 지정 > 브랜드 업종 (브랜드 없으면 지정 없을 때 전체)
    want = user_bsn or (b_type if has_brand else 'ALL')
    out = []
    for (pf, menu_id, menu_nm, parent_yn, parent_id, sort_no, menu_group, shop_rtv_yn,
         bsn_types, qr, tablet, kiosk) in MENU_ROWS:
        if pf != platform:
            continue
        if not (want == 'ALL' or bsn_types == 'ALL' or bsn_types == want):
            continue
        if has_brand and 'Y' in (qr, tablet, kiosk) and not (
                (qr == 'Y' and b_opt['QR'] == 'Y') or (tablet == 'Y' and b_opt['TABLET'] == 'Y')
                or (kiosk == 'Y' and b_opt['KIOSK'] == 'Y')):
            continue
        out.append((menu_id, menu_nm, parent_yn, parent_id, '', sort_no, menu_group, shop_rtv_yn))
    out.sort(key=lambda r: (r[5], r[0]))
    return out


def fetch_menus(db_conn, h_id: str = "ALL", s_id: str = "ALL", platform: str = "P", ccu_st: str = "",
                current_h_id: str = "", current_s_id: str = "", sct_id: str = "",
                rtv_st: str = "") -> list:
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
    - rtv_st: 접속 ID 단위 업종 지정 (cc_user.ccu_rtv_st) — 'F'외식형 / 'R'유통형 / 'A'전체사용
        · 값이 있으면 브랜드 업종(SUBSIDIARY.BSN_TYPE)보다 **우선** 적용
        · 비어 있으면(미지정) 기존대로 브랜드 업종 기준 → 기존 사용자 동작 그대로
        · 대상 메뉴는 BSN_TYPES가 'FOOD'/'RETAIL'인 것들(상품 등록 / 유통형 상품 등록 등)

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

    # 접속 ID 업종 지정 → BSN_TYPES 비교값 ('ALL'=전체통과 / 'FOOD' / 'RETAIL' / ''=브랜드 기준)
    user_bsn = _resolve_user_bsn_type(rtv_st)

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
               -- 업종 매칭 (접속 ID 지정 > 브랜드 업종 순으로 우선 적용)
               --   ① 접속 ID가 '전체사용'(A)이면 업종 필터 없음
               --   ② BSN_TYPES='ALL' 공통 메뉴는 항상 노출
               --   ③ 접속 ID 업종이 지정돼 있으면 그 값과, 미지정이면 브랜드 업종과 일치해야 노출
               AND (ISNULL(?, '') = 'ALL'
                    OR ISNULL(m.BSN_TYPES, 'ALL') = 'ALL'
                    OR m.BSN_TYPES = CASE ISNULL(?, '') WHEN '' THEN ISNULL(b.BSN_TYPE, 'FOOD') ELSE ? END)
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
            user_bsn, user_bsn, user_bsn,
        )
    else:
        # 필터 우회: 세션에 브랜드 정보 없는 사용자(관리자·마스터 등) → 모든 메뉴 노출
        # 단, 접속 ID에 업종(F/R)이 지정돼 있으면 그것만은 적용한다.
        #   (미지정·전체사용 → 비교값 'ALL' 로 넘겨 조건 무력화)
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
               AND (ISNULL(?, '') = 'ALL'
                    OR ISNULL(BSN_TYPES, 'ALL') = 'ALL'
                    OR BSN_TYPES = ?)
             ORDER BY SORT_NO, MENU_ID
            """,
            h_id,
            s_id,
            platform,
            (user_bsn or 'ALL'), (user_bsn or 'ALL'),
        )
    rows = cur.fetchall()

    # [CCSFG 2026-11-05] 센터 DB 에 CCSFG 메뉴 행이 없으면(신규 DB 서버 등) 프로그램에 넣어 둔 기본 메뉴를 쓴다.
    #   PB 는 메뉴가 프로그램 안(m_main_menu)에 있어 어느 DB 에서도 CC·CCSFG 가 전체 메뉴를 썼다.
    if not rows and h_id == menu_template_h_id():
        rows = _bundle_rows(cur, platform, user_bsn, current_h_id, current_s_id, has_brand)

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

    # ── [CCSFG] 본사 설정값으로 꺼지는 대메뉴 (PB uo_menu.wf_add_lv1) ──
    env_hidden_ids = _env_hidden_tops(db_conn, _hid, ccu_st) if _hid else set()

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

        # 본사 수발주·재고 유형으로 꺼진 대메뉴 제외 (대메뉴가 빠지면 소메뉴도 붙을 곳이 없어 같이 빠진다)
        if menu_id in env_hidden_ids:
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

def fetch_file_save_perm(db_conn, username: str, h_id: str, sct_id: str) -> dict:
    """
    [CCSFG 2026-11-05] 파일(엑셀) 저장 권한 — PB m_dw_menu '파일로 저장' + wf_check_permission('FILE')
      · user_ok : cc_user.file_save_yn ('N' → 모든 화면 막음, PB w_login sct.file_save_yn)
      · main_ok : security.sct_mdi_file_save_yn (메인 화면, PB w_mdi_main.wf_check_permission)
      · blocked : SECURITY_DISPLAY.sctd_file_save_yn='N' 인 메뉴ID.
                  PB 는 'm'+화면 이름(m_bsn_mst_day)으로 확인하고 권한 등록은 메뉴 이름(m_54)으로 저장 → 둘 다 본다
    cc_user 에 없는 계정(CC·CCSFG 등 규칙 로그인)은 PB 처럼 모두 허용.
    """
    from menu_bundle import FILE_SAVE_KEYS
    out = {"user_ok": True, "main_ok": True, "blocked": []}
    cur = db_conn.cursor()
    try:
        cur.execute(
            """
            SELECT ISNULL(u.file_save_yn, 'Y'),
                   ISNULL((SELECT s.sct_mdi_file_save_yn FROM security s WITH(NOLOCK)
                            WHERE s.h_id = u.h_id AND s.sct_id = u.sct_id), 'Y')
              FROM cc_user u WITH(NOLOCK)
             WHERE u.ccu_id = ?
            """,
            username,
        )
        r = cur.fetchone()
        if r:
            out["user_ok"] = (r[0] or "Y").strip().upper() != "N"
            out["main_ok"] = (r[1] or "Y").strip().upper() != "N"
    except Exception as e:   # 칸이 없는 DB — 막지 않는다 (로그인·화면은 계속)
        print(f"[WARN] 파일 저장 권한(cc_user) 조회 실패: {e}")
    _h, _sct = (h_id or "").strip(), (sct_id or "").strip()
    if _h and _sct:
        try:
            cur.execute(
                """
                SELECT sctd_menu_nm
                  FROM security_display WITH(NOLOCK)
                 WHERE h_id = ? AND sct_id = ? AND sctd_file_save_yn = 'N'
                """,
                _h, _sct,
            )
            names = {(x[0] or "").strip() for x in cur.fetchall()}
            ids = {n for n in names if n} | {m for m, k in FILE_SAVE_KEYS.items() if k in names}
            out["blocked"] = sorted(ids)
        except Exception as e:
            print(f"[WARN] 파일 저장 권한(security_display) 조회 실패: {e}")
    return out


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