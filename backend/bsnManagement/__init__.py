"""
bsnManagement – 경영관리(m_bsn_mng) 패키지
새 화면 추가 시 여기에만 import + routers 리스트에 추가한다.
"""

from bsnManagement.sssg_analysis_router import router as sssg_analysis_router #동일점포 매출 성장률 분석
from bsnManagement.bsn_mst_hq_rtv_router import router as bsn_mst_hq_rtv_router #매장별 실시간 조회
from bsnManagement.bsn_mst_shop_term_router import router as bsn_mst_shop_term_router #본사 기간매출 조회
from bsnManagement.shop_benchmark_router import router as shop_benchmark_router #매장간비교 분석
from bsnManagement.store_audit_router import router as store_audit_router #매장점검 체크리스트 분석
from bsnManagement.bbs_cret_router import router as bbs_cret_router #공지사항 등록

routers = [
    sssg_analysis_router,
    bsn_mst_hq_rtv_router,
    bsn_mst_shop_term_router,
    shop_benchmark_router,
    store_audit_router,
    bbs_cret_router,
]
