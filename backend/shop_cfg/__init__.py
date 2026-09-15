"""
shop_cfg — 매장 POS 설정 배포 패키지

대리점이 webCC 에서 매장의 POS 설정을 만들고, 현장의 CubeStation 이 그것을
내려받는다. 데이터는 센터 업무 DB(CUBECENTER)가 아니라 전 매장 공용 인증
DB(CUBE_ACCDT)에 둔다 — ASP(중앙 매출연동)를 쓰지 않는 매장은 센터 DB에
아예 없기 때문이다.

설계 문서: docs/매장POS설정_webCC관리_설계.md
"""
from shop_cfg.shop_cfg_cret_router import router as shop_cfg_cret_router      # 매장 옵션 설정
from shop_cfg.pos_common_cret_router import router as pos_common_cret_router  # POS 공용 마스터
from shop_cfg.shop_cfg_dn_router import router as shop_cfg_dn_router          # 매장 수수신 (토큰 인증)

routers = [
    shop_cfg_cret_router,
    pos_common_cret_router,
    shop_cfg_dn_router,
]
