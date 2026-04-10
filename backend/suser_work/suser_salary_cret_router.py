"""급여 정산 - FastAPI 라우터"""

import pyodbc
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_salary_cret_db import (
    fetch_suser_env, fetch_staff_with_schedule, fetch_work_records,
    save_salary_confirm, reopen_salary,
)
from suser_work.salary_calc import calculate_salary

router = APIRouter(prefix="/api/suser-salary", tags=["급여정산"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/calculate")
def get_salary_calculate(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    from_dt:  str = Query(..., description="정산 시작일 (YYYY-MM-DD)"),
    to_dt:    str = Query(..., description="정산 종료일 (YYYY-MM-DD)"),
    suser_id: str = Query("",  description="직원 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """급여 계산 (미리보기, 저장 안 함)
    1. 매장 급여체계(env) 조회
    2. 직원 + 스케줄 조회
    3. 직원별 근무일지 조회
    4. salary_calc.calculate_salary() 호출
    5. 계산 결과 리스트 반환
    """
    _get_username(request)
    try:
        if not shop_id or shop_id == "ALL":
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")

        period_from = datetime.strptime(from_dt, "%Y-%m-%d").date()
        period_to = datetime.strptime(to_dt, "%Y-%m-%d").date()

        # 1. 매장 급여체계 설정 조회
        env = fetch_suser_env(conn, h_id, s_id, shop_id)
        if not env:
            raise HTTPException(
                status_code=400,
                detail="매장 급여체계 설정이 없습니다. 먼저 급여체계를 설정하세요.",
            )

        # 2. 직원 + 유효 스케줄 조회
        staff_list = fetch_staff_with_schedule(conn, h_id, s_id, shop_id, suser_id)
        if not staff_list:
            return []

        # 3~4. 직원별 근무일지 조회 + 급여 계산
        results = []
        for staff in staff_list:
            sid = staff.get("SUSER_ID", "")

            # 스케줄이 없으면 기본값 사용
            schedule = {
                "SUD_WK_ST": staff.get("SUD_WK_ST") or "T",
                "SUD_FM_TM": staff.get("SUD_FM_TM") or "0900",
                "SUD_TO_TM": staff.get("SUD_TO_TM") or "1800",
                "SUD_WK_PLAN": staff.get("SUD_WK_PLAN") or "YYYYYNN",
                "SUD_MONTH_AMT": staff.get("SUD_MONTH_AMT") or 0,
                "SUD_WEEK_AMT": staff.get("SUD_WEEK_AMT") or 0,
                "SUD_DAY_AMT": staff.get("SUD_DAY_AMT") or 0,
                "SUD_TIME_AMT": staff.get("SUD_TIME_AMT") or 0,
            }

            suser = {
                "SUSER_FM_DT": staff.get("SUSER_FM_DT"),
                "SUSER_DEPEND_CNT": staff.get("SUSER_DEPEND_CNT") or 1,
            }

            # 입사일 문자열 -> date 변환 (calculate_salary에서 필요)
            fm_dt = suser.get("SUSER_FM_DT")
            if isinstance(fm_dt, str) and fm_dt:
                try:
                    suser["SUSER_FM_DT"] = datetime.fromisoformat(fm_dt).date()
                except (ValueError, TypeError):
                    suser["SUSER_FM_DT"] = None

            # 근무일지 조회
            work_records = fetch_work_records(
                conn, h_id, s_id, shop_id, sid, from_dt, to_dt,
            )

            # 급여 계산
            calc_result = calculate_salary(
                work_records, schedule, env, suser, period_from, period_to,
            )

            # 직원 정보 병합
            calc_result["SUSER_ID"] = sid
            calc_result["SUSER_NM"] = staff.get("SUSER_NM", "")
            calc_result["SUS_DT"] = from_dt
            calc_result["SUS_NO"] = 0  # 미저장 상태
            calc_result["SUS_STT_YN"] = "N"
            results.append(calc_result)

        return results

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"급여 계산 오류: {e}") from e


@router.post("/confirm")
def post_salary_confirm(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """급여 확정 저장
    payload: {h_id, s_id, shop_id, sus_dt, rows: [{salary data...}]}
    SUS_STT_YN='Y'로 저장.
    """
    username = _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "")
        sus_dt = payload.get("sus_dt", "")
        rows = payload.get("rows", [])
        if not h_id or not s_id or not shop_id or not sus_dt:
            raise HTTPException(status_code=400, detail="h_id, s_id, shop_id, sus_dt 필수")
        if not rows:
            raise HTTPException(status_code=400, detail="확정할 데이터가 없습니다.")
        cnt = save_salary_confirm(conn, h_id, s_id, shop_id, sus_dt, rows, username)
        return {"confirmed": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"급여 확정 오류: {e}") from e


@router.post("/reopen")
def post_salary_reopen(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """급여 확정 해제 (SUS_STT_YN='N')
    payload: {h_id, s_id, shop_id, sus_dt, suser_id, sus_no}
    """
    _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "")
        sus_dt = payload.get("sus_dt", "")
        suser_id = payload.get("suser_id", "")
        sus_no = int(payload.get("sus_no", 0) or 0)
        if not h_id or not s_id or not shop_id or not sus_dt or not suser_id or not sus_no:
            raise HTTPException(status_code=400, detail="필수 파라미터 누락")
        cnt = reopen_salary(conn, h_id, s_id, shop_id, sus_dt, suser_id, sus_no)
        return {"reopened": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"급여 확정해제 오류: {e}") from e
