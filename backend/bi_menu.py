"""
bi_menu.py  -  [CCSFG 2026-12-07 사용자 지시] '비즈니스 인사이트' 메뉴 분류 — 주인 계정(CC·CCSFG·CUBE)에게만 보인다

PB 에 없는 분석 화면 모음. 센터 DB SYS_MENU 에 넣지 않고(절대금지 0 — AI 는 DB 에 쓰지 않음, 시험 기간 동안 주인만 보게)
menu_router.get_menus 가 주인 세션(common_db.is_cc_owner)일 때만 메뉴 트리 끝에 붙인다.
  A = webCC 에서 만든 분석 화면(코드는 이미 있음, Mdi PAGE_MAP 의 키 그대로)
  B = 새로 만든 화면 (bi_*_router.py · bi_*_db.py · Bi*.jsx) — API 도 주인만(require_owner)
일반 사용자에게 열 때: 이 목록을 db_scripts/ccsfg_menu.sql 로 옮기고(SYS_MENU 행 — 사용자가 실행) require_owner 를 뺀다.
"""

from fastapi import HTTPException

BI_PARENT = {"id": "m_bi", "name": "비즈니스 인사이트", "sort_no": 9000}

# (메뉴 ID, 이름, 묶음 번호 — 왼쪽 메뉴의 구분선)
BI_CHILDREN = [
    # B — 새 기능
    ("m_bi_store_check", "오늘 봐야 할 것(매장 체크)", 0),
    ("m_bi_goal_forecast", "이달 목표 달성 예상", 0),
    ("m_bi_price_effect", "가격 바꾼 효과", 0),
    ("m_bi_new_goods", "신메뉴 성적", 0),
    ("m_bi_staff_hour", "시간대 인력 점검", 0),
    # A — 매장·시간
    ("m_shop_perfomance", "매장 벤치마크", 1),
    ("m_daypart_analysis", "시간대 분석", 1),
    ("m_day_of_week", "요일 분석", 1),
    ("m_atv_trend", "객단가 추이", 1),
    ("m_stt_bsn_mst_compare_rtv", "기간 비교", 1),
    ("m_weather_bsn", "날씨별 매출", 1),
    # A — 상품·행사
    ("m_abc_menu_rtv", "ABC 메뉴 분석", 2),
    ("m_deadstock_menu_rtv", "안 팔리는 메뉴", 2),
    ("m_promo_effect", "프로모션 효과", 2),
    ("m_market_basket", "같이 팔리는 상품", 2),
    # A — 고객·손익
    ("m_cust_retention", "고객 재방문", 3),
    ("m_rfm_analysis", "RFM 고객 분석", 3),
    ("m_shop_pnl_sim", "손익 시뮬레이션", 3),
]


def bi_menu_tree() -> dict:
    """menu_db.fetch_menus 결과와 같은 모양의 대분류 1개"""
    return {
        **BI_PARENT,
        "children": [
            {"id": mid, "name": nm, "component_path": "", "sort_no": BI_PARENT["sort_no"] + i + 1, "menu_group": grp}
            for i, (mid, nm, grp) in enumerate(BI_CHILDREN)
        ],
    }


def require_owner(request) -> dict:
    """B 화면 API 공통 — 로그인 + 주인 계정만 (아니면 401/403). 세션 dict 를 돌려준다"""
    from main import _get_current_session   # 순환 참조 방지
    from common_db import is_cc_owner
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="비즈니스 인사이트는 아직 관리자 계정만 볼 수 있습니다.")
    return session
