"""
suser_work – 직원 근태/급여 관리 패키지
새 화면 추가 시 여기에만 import + routers 리스트에 추가한다.
"""

from suser_work.suser_common_router import router as suser_common_router  # 직원 공통
from suser_work.suser_env_cret_router import router as suser_env_cret_router  # 매장급여체계설정
from suser_work.suser_schedule_cret_router import router as suser_schedule_cret_router  # 근무스케줄설정
from suser_work.suser_work_rtv_router import router as suser_work_rtv_router  # 근무일지
from suser_work.suser_work_sum_router import router as suser_work_sum_router  # 직원별 출퇴근(합산)
from suser_work.suser_salary_cret_router import router as suser_salary_cret_router  # 급여정산
from suser_work.suser_salary_rtv_router import router as suser_salary_rtv_router  # 급여조회
from suser_work.suser_work_skd_cret_router import router as suser_work_skd_cret_router  # 근태기초정보
from suser_work.suser_work_mon_router import router as suser_work_mon_router  # 직원근무표
from suser_work.suser_work_cret_router import router as suser_work_cret_router  # 출퇴근보정등록
from suser_work.attend_router import router as attend_router  # 모바일 출퇴근(지오펜싱)
from suser_work.sua_cret_router import router as sua_cret_router  # [CCSFG] 일용직 관리
from suser_work.suw_cret_router import router as suw_cret_router  # [CCSFG] 근태 일정 등록
from suser_work.suw_rtv_pb_router import router as suw_rtv_pb_router  # [CCSFG] 전체 근태현황·직원별·기간별 근태조회 (PB)
from suser_work.suser_salary_analysis_router import router as suser_salary_analysis_router  # [CCSFG] 인건비 관리
from suser_work.suser_salary_pb_router import router as suser_salary_pb_router  # [CCSFG] 인건비 분석 (PB w_suser_salary_rtv)
from suser_work.suws_pb_router import router as suws_pb_router  # [CCSFG] 근태 기초정보 등록 (PB w_suws_cret)

routers = [
    suser_common_router,
    suser_env_cret_router,
    suser_schedule_cret_router,
    suser_work_rtv_router,
    suser_work_sum_router,
    suser_salary_cret_router,
    suser_salary_rtv_router,
    suser_work_skd_cret_router,
    suser_work_mon_router,
    suser_work_cret_router,
    attend_router,
    sua_cret_router,
    suw_cret_router,
    suw_rtv_pb_router,
    suser_salary_analysis_router,
    suser_salary_pb_router,
    suws_pb_router,
]
