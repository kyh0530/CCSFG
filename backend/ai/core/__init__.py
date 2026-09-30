"""AI 공통 기반 (core)

기능 코드(translate/, 추후 menu_ocr/ · voice_goods/ · receipt_ocr/)는
SDK·MariaDB·인증 DB 를 직접 부르지 않고 이 패키지의 함수만 쓴다.

  ai_config      환경변수 (요청 시점 로딩)
  ai_common_db   MariaDB 공통 DB 연결 + 공통 테이블 CRUD
  ai_engine      엔진 호출 (DB 의 모델·파라미터·프롬프트 사용, 주→폴백, 비용 계산)
  ai_prompt      DB 프롬프트 버전 관리 · 자리표시자 치환 · 코드 기본(v0) 폴백
  ai_scope       세션·소속 범위 검증
  ai_allow       AI 사용 허용 판정 (인증 DB SHOP_AI_YN + 예외 허용·차단)
  ai_guard       공통 관문 (범위 → 기능 on/off → 허용 → 한도 예약 → 환불·로그)
  ai_cache       범용 결과 캐시
  ai_feedback    사용자 수정 피드백 수집
"""
