from business.bsn_day_router import router as bsn_day_router #일매출현황
from business.bm_bg_bc_bd_day_router  import router as bm_bg_bc_bd_day_router #일 매출 통합현황
from business.receipt_router  import router as receipt_router  #bm_bg_bc_bd_day_router 여기서 영수증을 보여줄 때 사용
from business.stt_bsn_mst_router  import router as stt_bsn_mst_router #마감 매출 분석
from business.stt_bsn_mst_compare_router  import router as stt_bsn_mst_compare_router #기간 대비 분석
from business.bsn_mst_month_router  import router as bsn_mst_month_router #월달력 분석
from business.bsn_mst_term_router  import router as bsn_mst_term_router #기간별 분석
from business.stt_bsn_tm_router  import router as stt_bsn_tm_router #시간대별 분석
from business.bsn_ccl_term_analysis_router  import router as bsn_ccl_term_analysis_router #취소/반품 분석
from business.bsn_dst_term_router  import router as bsn_dst_term_router #할인분석
from business.stt_bsn_crg_card_router  import router as stt_bsn_crg_card_router #카드사별 분석
from business.stt_bsn_crg_router  import router as stt_bsn_crg_router #결제 분석
from business.stt_bsn_gd_router  import router as stt_bsn_gd_router #카드사별 분석
from business.rt_sales_mix_router  import router as rt_sales_mix_router #실시간 판매 분석


routers = [bsn_day_router,
           bm_bg_bc_bd_day_router,
           stt_bsn_mst_router,
           receipt_router,
           stt_bsn_mst_compare_router,
           bsn_mst_month_router,
           bsn_mst_term_router,
           stt_bsn_tm_router,
           bsn_ccl_term_analysis_router,
           bsn_dst_term_router,
           stt_bsn_crg_card_router,
           stt_bsn_crg_router,
           stt_bsn_gd_router,
           rt_sales_mix_router
          ]
