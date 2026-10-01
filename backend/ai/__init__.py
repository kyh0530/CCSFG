"""
ai — webCC AI 공통 기반 + AI 기능 패키지

  core/        공통 기반 (엔진·프롬프트·권한·AI 사용 허용·한도·기록·캐시·피드백) — 기능 코드는 이것만 쓴다
  translate/   기능 1: 상품 다국어 번역
  brief/       기능 2: AI 매출 브리핑 (모바일에서 누를 때 생성·재생, 알림은 brief/brief_push.py)
  mng/         AI 관리 화면 (CC 전용: 사용량 통계·프롬프트·엔진·예외·수정 피드백)
  (추후) menu_ocr/ · voice_goods/ · receipt_ocr/ — 같은 틀로 추가하고 아래 routers 에 한 줄 추가

공통 DB: webCC 웹서버 MariaDB (db_scripts/ai_common_mariadb_create.sql)
AI 사용 허용: 인증 DB CUBE_ACCDT.SHOP.SHOP_AI_YN (db_scripts/cube_accdt_shop_ai_yn_alter.sql)
설계 문서: docs/AI_공통기반_설계.md
"""
from ai.translate.ai_translate_router import router as ai_translate_router   # 상품 다국어 번역
from ai.brief.brief_router import router as ai_brief_router                  # AI 매출 브리핑
from ai.mng.ai_mng_router import router as ai_mng_router                     # AI 관리 (CC 전용)

routers = [
    ai_translate_router,
    ai_brief_router,
    ai_mng_router,
]
