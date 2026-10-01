"""AI 기능 2: AI 매출 브리핑 (영업 시작·중간 보고·마감 보고 / 지난 날짜 일일 보고 — 문장 + 음성)

브리핑은 모바일에서 날짜를 골라 [듣기] 를 누를 때 만들고(한 번 만든 건 저장 음성 재생), 설정에서 체크한 시각에는
"들어 보세요" 알림만 보낸다 (2026-10-01 사용자 — 배치·작업 스케줄러 관리 부담 대신).

  brief_router.py    /api/ai-brief (상태·만들기·음성·설정)
  brief_core.py      생성 흐름 (허용 → 집계 → AI 문장화 → 검증/템플릿 → 음성 → 이력) · 알림 · 음성 정리
  brief_sections.py  단락 집계 함수 레지스트리 (ai_brief_section.data_query 키)
  brief_db.py        센터 DB 조회 (SELECT · NOLOCK)
  brief_store.py     공통 DB(MariaDB) ai_brief_* 테이블
  brief_weather.py   기상청 단기예보 + 격자 변환 + 캐시
  brief_push.py      알림 시각 확인 (webCC 서버 안 1분마다 — main.py lifespan)
기획서: docs/webcc-ai-briefing-spec.md · 개발 결정: docs/AI_매출브리핑_설계.md
(번역 기능의 router·db·core 3파일보다 커서 역할별로 나눴다)
"""
