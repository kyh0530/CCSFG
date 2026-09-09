"""
naver — 네이버 스마트플레이스 매출연동 API 패키지

cubenp 게이트웨이가 CC 서버 매출을 읽어가는 조회 전용 API 를 모은다.
세션 로그인 없이 공유키(X-Naver-Key, naver_auth)로 인증한다.
운영 DB 에는 어떤 쓰기도 하지 않는다 — SELECT 전용.
"""

from naver.bills_router import router as nv_bills_router   # 매출 조회 (cubenp → 네이버 전송용)

routers = [
    nv_bills_router,
]
