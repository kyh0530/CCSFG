from etcRtv.PrepaidCardRtv_router import router as PrepaidCardRtv_router #선불카드 조회
from etcRtv.BsnVoucherRtv_router import router as BsnVoucherRtv_router #상품권 조회
from etcRtv.bsn_mlt_rtv_router import router as bsn_mlt_rtv_router #식권 조회
from etcRtv.BsnRctEventRtv_router import router as BsnRctEventRtv_router #영수증이벤트 조회
from etcRtv.KakaoBsnCrgRtv_router import router as KakaoBsnCrgRtv_router #카카오페이 조회
from etcRtv.KakaoGiftRtv_router import router as KakaoGiftRtv_router #카카오선물하기 조회
from etcRtv.FoodcourtSttRtv_router import router as FoodcourtSttRtv_router #푸드코트마감 조회

routers = [PrepaidCardRtv_router,
           BsnVoucherRtv_router,
           bsn_mlt_rtv_router,
           BsnRctEventRtv_router,
           KakaoBsnCrgRtv_router,
           KakaoGiftRtv_router,
           FoodcourtSttRtv_router,
]
