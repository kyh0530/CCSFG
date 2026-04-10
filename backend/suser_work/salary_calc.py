"""
salary_calc.py  –  급여 계산 엔진 (순수 함수)

한국 노동법 기준:
  - 근로기준법 제50조 (근로시간: 1일 8시간, 주 40시간)
  - 근로기준법 제55조 (주휴일: 주 15시간 이상 근무 시 유급)
  - 근로기준법 제56조 (연장·야간·휴일 근로: 통상임금의 50%/100% 가산)
  - 근로기준법 제60조 (연차유급휴가: 1년 15일, 2년마다 +1, 최대 25일)
  - 소득세법 (간이세액표 기준 원천징수)

의존성: 없음 (datetime, math만 사용)
"""

import math
import calendar
from datetime import datetime, timedelta, date


def resolve_period_end(year, month, to_dt):
    """
    정산 종료일 변환.
    to_dt=0 → 해당 월 말일, to_dt>해당월일수 → 해당 월 말일로 보정.

    Parameters:
        year (int): 연도
        month (int): 월
        to_dt (int): 설정된 종료일 (0=말일)

    Returns:
        int: 실제 종료일
    """
    last_day = calendar.monthrange(year, month)[1]  # 해당 월의 마지막 날
    if to_dt <= 0 or to_dt > last_day:
        return last_day
    return to_dt


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 1. 인정근무시간 계산 (출퇴근 절사)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def truncate_time(actual_minutes, unit, direction):
    """
    출퇴근 시간을 단위(unit)로 절사한다.

    Parameters:
        actual_minutes (int): 자정 기준 분 (예: 09:05 → 545)
        unit (int): 절사 단위
            0  = 실근무시간 (절사 없음)
            10 = 10분 단위
            30 = 30분 단위
            60 = 60분 단위
            90 = 정규근무시간 (schedule_minutes를 별도로 사용)
        direction (str): 절사 방향
            'E' = 사업주유리 (출근올림, 퇴근내림)
            'W' = 근로자유리 (출근내림, 퇴근올림)

    Returns:
        int: 절사된 분
    """
    if unit == 0 or unit == 90:
        return actual_minutes

    if direction == 'E':
        # 사업주 유리: 출근은 올림(늦게 인정), 퇴근은 내림(일찍 인정)
        return actual_minutes  # caller가 출근/퇴근 구분하여 호출
    else:
        return actual_minutes


def truncate_checkin(actual_minutes, unit, direction):
    """출근 시간 절사: 올림 = 늦은 쪽, 내림 = 이른 쪽"""
    if unit == 0 or unit == 90:
        return actual_minutes
    if direction == 'E':
        # 사업주유리: 올림 (08:53 → 09:00)
        return math.ceil(actual_minutes / unit) * unit
    else:
        # 근로자유리: 내림 (08:53 → 08:50)
        return math.floor(actual_minutes / unit) * unit


def truncate_checkout(actual_minutes, unit, direction):
    """퇴근 시간 절사: 내림 = 이른 쪽, 올림 = 늦은 쪽"""
    if unit == 0 or unit == 90:
        return actual_minutes
    if direction == 'E':
        # 사업주유리: 내림 (18:07 → 18:00)
        return math.floor(actual_minutes / unit) * unit
    else:
        # 근로자유리: 올림 (18:07 → 18:10)
        return math.ceil(actual_minutes / unit) * unit


def calc_recognized_minutes(fm_tm, to_tm, schedule_fm, schedule_to,
                            in_st, out_st, direction):
    """
    하루 인정근무시간(분)을 계산한다.

    Parameters:
        fm_tm (datetime): 실제 출근시간
        to_tm (datetime): 실제 퇴근시간
        schedule_fm (int): 스케줄 출근시간 (자정 기준 분, 예: 540=09:00)
        schedule_to (int): 스케줄 퇴근시간 (자정 기준 분, 예: 1080=18:00)
        in_st (int): 출근 인정기준 (0/10/30/60/90)
        out_st (int): 퇴근 인정기준 (0/10/30/60/90)
        direction (str): 절사 방향 ('E' or 'W')

    Returns:
        int: 인정근무시간(분)
    """
    if fm_tm is None or to_tm is None:
        return 0

    # 실제 출퇴근을 자정 기준 분으로 변환
    actual_fm = fm_tm.hour * 60 + fm_tm.minute
    actual_to = to_tm.hour * 60 + to_tm.minute

    # 익일 퇴근 처리 (퇴근이 출근보다 이른 경우)
    if actual_to <= actual_fm:
        actual_to += 1440  # +24시간

    # 출근 절사
    if in_st == 90:
        recognized_fm = schedule_fm
    else:
        recognized_fm = truncate_checkin(actual_fm, in_st, direction)

    # 퇴근 절사
    if out_st == 90:
        recognized_to = schedule_to
    else:
        recognized_to = truncate_checkout(actual_to, out_st, direction)

    return max(0, recognized_to - recognized_fm)


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 2. 시급 환산
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calc_hourly_wage(wk_st, schedule, month_to_hr=209):
    """
    급여구분에 따른 시급 환산.

    Parameters:
        wk_st (str): 급여구분 (M월급/W주급/D일급/T시급)
        schedule (dict): 스케줄 정보 (SUD_MONTH_AMT, SUD_WEEK_AMT, SUD_DAY_AMT, SUD_TIME_AMT)
        month_to_hr (int): 월급→시급 환산시간 (법정 209)

    Returns:
        float: 시급 (원)

    Note:
        209시간 = (주40시간 + 주휴8시간) × 365일 ÷ 7일 ÷ 12개월
        고용노동부 법정 기준
    """
    if wk_st == 'T':
        return float(schedule.get('SUD_TIME_AMT', 0) or 0)
    elif wk_st == 'D':
        day_amt = float(schedule.get('SUD_DAY_AMT', 0) or 0)
        return day_amt / 8.0 if day_amt else 0
    elif wk_st == 'W':
        week_amt = float(schedule.get('SUD_WEEK_AMT', 0) or 0)
        return week_amt / 40.0 if week_amt else 0
    elif wk_st == 'M':
        month_amt = float(schedule.get('SUD_MONTH_AMT', 0) or 0)
        return month_amt / month_to_hr if month_amt else 0
    return 0


def calc_daily_wage(wk_st, schedule, month_to_hr=209):
    """
    1일 통상임금 (연차수당 계산용).
    시급 × 8시간 / 일급 그대로 / 월급 ÷ 209 × 8
    """
    if wk_st == 'D':
        return float(schedule.get('SUD_DAY_AMT', 0) or 0)
    hourly = calc_hourly_wage(wk_st, schedule, month_to_hr)
    return hourly * 8


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 3. 기본급 계산
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calc_base_pay(wk_st, schedule, work_days, total_work_minutes, weeks_count):
    """
    기본급 계산.

    Parameters:
        wk_st (str): 급여구분
        schedule (dict): 스케줄 (단가 포함)
        work_days (int): 출근일수
        total_work_minutes (int): 총 인정근무시간(분)
        weeks_count (float): 정산기간 주수

    Returns:
        tuple: (기본급, 단가)
    """
    if wk_st == 'T':
        unit_amt = float(schedule.get('SUD_TIME_AMT', 0) or 0)
        hours = total_work_minutes / 60.0
        return round(unit_amt * hours), unit_amt
    elif wk_st == 'D':
        unit_amt = float(schedule.get('SUD_DAY_AMT', 0) or 0)
        return round(unit_amt * work_days), unit_amt
    elif wk_st == 'W':
        unit_amt = float(schedule.get('SUD_WEEK_AMT', 0) or 0)
        return round(unit_amt * weeks_count), unit_amt
    elif wk_st == 'M':
        unit_amt = float(schedule.get('SUD_MONTH_AMT', 0) or 0)
        return round(unit_amt), unit_amt
    return 0, 0


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 4. 연장근로수당
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calc_overtime_pay(daily_minutes_list, weekly_minutes, hourly_wage, env):
    """
    연장근로수당 계산 (근로기준법 제56조).

    Parameters:
        daily_minutes_list (list[int]): 일별 인정근무시간 리스트
        weekly_minutes (int): 주간 총 근무시간(분)
        hourly_wage (float): 시급
        env (dict): suser_env 설정

    Returns:
        tuple: (연장수당금액, 연장시간(분))
    """
    if env.get('SUE_OT_USE_YN', 'Y') != 'Y':
        return 0, 0

    ot_rate = int(env.get('SUE_OT_RATE', 50) or 50) / 100.0
    day_base = int(env.get('SUE_OT_DAY_MM', 480) or 480)

    # 일별 연장시간 합산
    daily_ot_total = 0
    for daily_min in daily_minutes_list:
        ot = max(0, daily_min - day_base)
        daily_ot_total += ot

    ot_minutes = daily_ot_total

    # 연장수당 = 연장시간 × 시급 × 가산율 (기본급 별도, 가산분만)
    ot_pay = round((ot_minutes / 60.0) * hourly_wage * ot_rate)

    return ot_pay, ot_minutes


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 5. 야간근로수당
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calc_night_minutes(fm_tm, to_tm, night_fm=1320, night_to=360):
    """
    하루 근무 중 야간시간(분)을 계산한다.

    Parameters:
        fm_tm (datetime): 출근시간
        to_tm (datetime): 퇴근시간
        night_fm (int): 야간 시작 (자정 기준 분, 22:00 = 1320)
        night_to (int): 야간 종료 (자정 기준 분, 06:00 = 360)

    Returns:
        int: 야간근무시간(분)
    """
    if fm_tm is None or to_tm is None:
        return 0

    work_fm = fm_tm.hour * 60 + fm_tm.minute
    work_to = to_tm.hour * 60 + to_tm.minute

    # 익일 퇴근 처리
    if work_to <= work_fm:
        work_to += 1440

    # 야간 구간은 항상 night_fm ~ night_to+1440 (22:00~익일06:00)
    # 두 구간으로 나눠서 계산: [night_fm, 1440) + [0, night_to)
    night_total = 0

    # 구간1: 당일 night_fm(22:00) ~ 24:00(1440)
    seg_fm = max(work_fm, night_fm)
    seg_to = min(work_to, 1440)
    if seg_to > seg_fm:
        night_total += seg_to - seg_fm

    # 구간2: 익일 0:00 ~ night_to(06:00)
    if work_to > 1440:
        seg_fm2 = max(work_fm - 1440, 0) if work_fm > 1440 else 0
        seg_to2 = min(work_to - 1440, night_to)
        if seg_to2 > seg_fm2:
            night_total += seg_to2 - seg_fm2

    return night_total


def calc_night_pay(night_minutes_total, hourly_wage, env):
    """
    야간근로수당 계산.

    Parameters:
        night_minutes_total (int): 전체 야간시간(분)
        hourly_wage (float): 시급
        env (dict): suser_env 설정

    Returns:
        int: 야간수당 금액
    """
    if env.get('SUE_NIGHT_USE_YN', 'Y') != 'Y':
        return 0

    night_rate = int(env.get('SUE_NIGHT_RATE', 50) or 50) / 100.0
    return round((night_minutes_total / 60.0) * hourly_wage * night_rate)


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 6. 휴일근로수당
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def is_holiday_work(work_date, wk_plan):
    """
    해당 근무일이 휴일인지 판단.

    Parameters:
        work_date (date): 근무일
        wk_plan (str): 주간근무계획 'YYYYYYY' (인덱스0=월 ~ 6=일)

    Returns:
        bool: True이면 휴일근무
    """
    if not wk_plan or len(wk_plan) < 7:
        return False
    weekday_idx = work_date.weekday()  # 0=월 ~ 6=일
    return wk_plan[weekday_idx] == 'N'


def calc_holiday_pay(holiday_minutes_list, hourly_wage, env):
    """
    휴일근로수당 계산.

    Parameters:
        holiday_minutes_list (list[int]): 휴일별 근무시간(분) 리스트
        hourly_wage (float): 시급
        env (dict): suser_env 설정

    Returns:
        tuple: (휴일수당금액, 휴일근무시간(분))
    """
    if env.get('SUE_HDAY_USE_YN', 'Y') != 'Y':
        return 0, 0

    hday_rate = int(env.get('SUE_HDAY_RATE', 50) or 50) / 100.0
    hday_ot_rate = int(env.get('SUE_HDAY_OT_RATE', 100) or 100) / 100.0

    total_pay = 0
    total_minutes = 0
    for mins in holiday_minutes_list:
        total_minutes += mins
        within_8h = min(mins, 480)
        over_8h = max(0, mins - 480)
        total_pay += round((within_8h / 60.0) * hourly_wage * hday_rate)
        total_pay += round((over_8h / 60.0) * hourly_wage * hday_ot_rate)

    return total_pay, total_minutes


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 7. 주휴수당
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calc_weekly_holiday_pay(wk_st, weekly_hours_list, hourly_wage, env):
    """
    주휴수당 계산 (근로기준법 제55조).
    주 소정근로시간 15시간 이상인 주에 대해 지급.
    월급제는 이미 포함되어 별도 계산 안함.

    Parameters:
        wk_st (str): 급여구분
        weekly_hours_list (list[float]): 주별 근무시간(시간) 리스트
        hourly_wage (float): 시급
        env (dict): suser_env 설정

    Returns:
        int: 주휴수당 총액
    """
    if env.get('SUE_WHDAY_USE_YN', 'Y') != 'Y':
        return 0

    # 월급제는 주휴수당이 이미 포함
    if wk_st == 'M':
        return 0

    base_hr = int(env.get('SUE_WHDAY_BASE_HR', 15) or 15)
    total_pay = 0

    for weekly_hr in weekly_hours_list:
        if weekly_hr >= base_hr:
            # 주휴수당 = (주 근무시간 / 40) × 8시간 × 시급
            pay = (min(weekly_hr, 40) / 40.0) * 8 * hourly_wage
            total_pay += round(pay)

    return total_pay


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 8. 연차
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calc_annual_leave_days(hire_date, calc_date, base_day=15):
    """
    연차 발생일수 계산 (근로기준법 제60조).

    Parameters:
        hire_date (date): 입사일
        calc_date (date): 계산 기준일
        base_day (int): 1년 기준 연차일수 (법정 15)

    Returns:
        int: 연차 발생일수
    """
    if not hire_date or not calc_date:
        return 0

    if isinstance(hire_date, datetime):
        hire_date = hire_date.date()
    if isinstance(calc_date, datetime):
        calc_date = calc_date.date()

    # 근속 기간 (일)
    service_days = (calc_date - hire_date).days
    if service_days < 0:
        return 0

    # 근속 년수
    service_years = service_days // 365

    if service_years < 1:
        # 1년 미만: 월 1일 (최대 11일)
        months = service_days // 30
        return min(months, 11)
    else:
        # 1년 이상: base_day + (근속년수-1)/2 (최대 25일)
        extra = (service_years - 1) // 2
        return min(base_day + extra, 25)


def calc_annual_leave_pay(unused_days, daily_wage, env):
    """
    미사용 연차수당 계산.

    Parameters:
        unused_days (int): 미사용 연차일수
        daily_wage (float): 1일 통상임금
        env (dict): suser_env 설정

    Returns:
        int: 연차수당
    """
    if env.get('SUE_ANNUAL_USE_YN', 'Y') != 'Y':
        return 0
    if env.get('SUE_ANNUAL_PAY_YN', 'Y') != 'Y':
        return 0
    if unused_days <= 0:
        return 0

    return round(unused_days * daily_wage)


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 9. 4대보험 공제
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calc_insurance(taxable_income, env):
    """
    4대보험 근로자 부담분 계산.

    Parameters:
        taxable_income (int): 과세대상 급여 (총지급액 - 비과세)
        env (dict): suser_env 설정

    Returns:
        dict: {
            'np': 국민연금, 'hi': 건강보험, 'ltc': 장기요양,
            'ei': 고용보험, 'total': 합계
        }
    """
    result = {'np': 0, 'hi': 0, 'ltc': 0, 'ei': 0, 'total': 0}

    if taxable_income <= 0:
        return result

    # 국민연금
    if env.get('SUE_INS_NP_YN', 'Y') == 'Y':
        rate = float(env.get('SUE_INS_NP_RATE', 4.5) or 4.5)
        result['np'] = int(taxable_income * rate / 100)  # 원단위 절사

    # 건강보험
    if env.get('SUE_INS_HI_YN', 'Y') == 'Y':
        rate = float(env.get('SUE_INS_HI_RATE', 3.545) or 3.545)
        result['hi'] = int(taxable_income * rate / 100)

    # 장기요양보험 (건강보험액의 %)
    if result['hi'] > 0:
        ltc_rate = float(env.get('SUE_INS_LTC_RATE', 12.81) or 12.81)
        result['ltc'] = int(result['hi'] * ltc_rate / 100)

    # 고용보험
    if env.get('SUE_INS_EI_YN', 'Y') == 'Y':
        rate = float(env.get('SUE_INS_EI_RATE', 0.9) or 0.9)
        result['ei'] = int(taxable_income * rate / 100)

    result['total'] = result['np'] + result['hi'] + result['ltc'] + result['ei']
    return result


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 10. 소득세 (국세청 간이세액표 2025년 기준)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

# 간이세액표 간소화 버전 (월 과세소득 구간별, 부양가족 1인 기준)
# 실제 서비스에서는 국세청 정밀 테이블로 교체 권장
# 구조: (상한, 세율%, 누진공제)
_TAX_BRACKETS = [
    (1_060_000,   0,       0),        # 106만원 이하: 비과세
    (1_500_000,   6,     63_600),
    (2_000_000,   6,     63_600),
    (3_000_000,  15,    198_600),
    (4_500_000,  15,    198_600),
    (6_000_000,  24,    468_600),
    (8_000_000,  24,    468_600),
    (10_000_000, 35,  1_348_600),
    (14_000_000, 35,  1_348_600),
    (28_000_000, 38,  1_768_600),
    (50_000_000, 40,  2_328_600),
    (100_000_000, 42, 3_328_600),
    (999_999_999, 45, 6_328_600),
]

# 부양가족 공제: 1인당 월 150,000원 기본공제 (간소화)
_DEPENDENT_DEDUCTION = 150_000


def calc_income_tax(taxable_income, depend_cnt=1, env=None):
    """
    소득세 계산 (간이세액표 기준).

    Parameters:
        taxable_income (int): 월 과세소득
        depend_cnt (int): 부양가족수 (본인 포함)
        env (dict): suser_env 설정 (SUE_TAX_USE_YN 확인용)

    Returns:
        tuple: (소득세, 지방소득세)
    """
    if env and env.get('SUE_TAX_USE_YN', 'Y') != 'Y':
        return 0, 0

    if taxable_income <= 0:
        return 0, 0

    # 부양가족 공제 적용
    adjusted = taxable_income - (_DEPENDENT_DEDUCTION * max(depend_cnt - 1, 0))
    if adjusted <= _TAX_BRACKETS[0][0]:
        return 0, 0

    # 구간별 세액 계산
    tax = 0
    for limit, rate, deduction in _TAX_BRACKETS:
        if adjusted <= limit:
            tax = int(adjusted * rate / 100 - deduction)
            break

    tax = max(0, tax)

    # 지방소득세 = 소득세의 10%
    local_tax = int(tax * 0.1)

    return tax, local_tax


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 11. 급여 전체 계산 (통합)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calculate_salary(work_records, schedule, env, suser, period_from, period_to):
    """
    직원 한 명의 급여를 전체 계산한다.

    Parameters:
        work_records (list[dict]): suser_work 레코드 리스트
            각 레코드: SUW_DT, SUW_FM_TM, SUW_TO_TM, SUW_TOT_TM,
                       SUW_OT_TM, SUW_NIGHT_TM, SUW_LTE_YN, SUW_LVE_YN,
                       SUW_ABS_YN, SUW_LTE_MM, SUW_LVE_MM
        schedule (dict): suser_schedule 레코드
            SUD_WK_ST, SUD_FM_TM, SUD_TO_TM, SUD_WK_PLAN,
            SUD_MONTH_AMT, SUD_WEEK_AMT, SUD_DAY_AMT, SUD_TIME_AMT
        env (dict): suser_env 설정 (매장 급여 체계)
        suser (dict): suser 레코드 (SUSER_FM_DT, SUSER_DEPEND_CNT)
        period_from (date): 정산 시작일
        period_to (date): 정산 종료일

    Returns:
        dict: 급여 계산 결과 (suser_salary 테이블 매핑)
    """
    wk_st = (schedule.get('SUD_WK_ST') or 'T').upper()
    month_to_hr = int(env.get('SUE_MONTH_TO_HR', 209) or 209)
    direction = (env.get('SUE_WK_TRD_DIR') or 'E').upper()

    # 급여구분별 인정기준 조회
    in_st_map = {
        'T': (int(env.get('SUE_WK_T_IN_ST', 0) or 0), int(env.get('SUE_WK_T_OUT_ST', 0) or 0)),
        'D': (int(env.get('SUE_WK_D_IN_ST', 0) or 0), int(env.get('SUE_WK_D_OUT_ST', 0) or 0)),
        'W': (int(env.get('SUE_WK_W_IN_ST', 0) or 0), int(env.get('SUE_WK_W_OUT_ST', 0) or 0)),
        'M': (int(env.get('SUE_WK_M_IN_ST', 0) or 0), int(env.get('SUE_WK_M_OUT_ST', 0) or 0)),
    }
    in_st, out_st = in_st_map.get(wk_st, (0, 0))

    # 스케줄 출퇴근 시간 (자정 기준 분)
    sched_fm_str = schedule.get('SUD_FM_TM') or '0900'
    sched_to_str = schedule.get('SUD_TO_TM') or '1800'
    schedule_fm = int(sched_fm_str[:2]) * 60 + int(sched_fm_str[2:])
    schedule_to = int(sched_to_str[:2]) * 60 + int(sched_to_str[2:])
    wk_plan = schedule.get('SUD_WK_PLAN') or 'YYYYYYY'

    # 야간 시간대
    night_fm_str = env.get('SUE_NIGHT_FM_TM') or '2200'
    night_to_str = env.get('SUE_NIGHT_TO_TM') or '0600'
    night_fm = int(night_fm_str[:2]) * 60 + int(night_fm_str[2:])
    night_to = int(night_to_str[:2]) * 60 + int(night_to_str[2:])

    # 시급 계산
    hourly_wage = calc_hourly_wage(wk_st, schedule, month_to_hr)
    daily_wage = calc_daily_wage(wk_st, schedule, month_to_hr)

    # ── 근무 데이터 집계 ──
    work_days = 0
    total_work_min = 0
    daily_minutes_list = []
    night_minutes_total = 0
    holiday_minutes_list = []
    late_cnt = 0
    late_min = 0
    leave_cnt = 0
    leave_min = 0
    absent_cnt = 0

    # 주별 근무시간 집계 (주휴수당용)
    weekly_hours = {}

    for rec in work_records:
        # 결근 처리
        if (rec.get('SUW_ABS_YN') or '') == 'Y':
            absent_cnt += 1
            continue

        work_days += 1

        # 근무시간 (DB에 저장된 값 사용 또는 재계산)
        tot_tm = int(rec.get('SUW_TOT_TM', 0) or 0)
        if tot_tm <= 0:
            # 재계산 필요한 경우
            fm = rec.get('SUW_FM_TM')
            to = rec.get('SUW_TO_TM')
            if isinstance(fm, str) and isinstance(to, str):
                try:
                    fm = datetime.fromisoformat(fm)
                    to = datetime.fromisoformat(to)
                except (ValueError, TypeError):
                    continue
            if fm and to:
                tot_tm = calc_recognized_minutes(
                    fm, to, schedule_fm, schedule_to, in_st, out_st, direction
                )

        total_work_min += tot_tm
        daily_minutes_list.append(tot_tm)

        # 야간시간
        n_tm = int(rec.get('SUW_NIGHT_TM', 0) or 0)
        if n_tm <= 0:
            fm = rec.get('SUW_FM_TM')
            to = rec.get('SUW_TO_TM')
            if isinstance(fm, str):
                try:
                    fm = datetime.fromisoformat(fm)
                except (ValueError, TypeError):
                    fm = None
            if isinstance(to, str):
                try:
                    to = datetime.fromisoformat(to)
                except (ValueError, TypeError):
                    to = None
            if fm and to:
                n_tm = calc_night_minutes(fm, to, night_fm, night_to)
        night_minutes_total += n_tm

        # 휴일 판단
        work_dt = rec.get('SUW_DT')
        if isinstance(work_dt, str):
            try:
                work_dt = datetime.fromisoformat(work_dt).date()
            except (ValueError, TypeError):
                work_dt = None
        elif isinstance(work_dt, datetime):
            work_dt = work_dt.date()

        if work_dt and is_holiday_work(work_dt, wk_plan):
            holiday_minutes_list.append(tot_tm)

        # 지각/조퇴
        if (rec.get('SUW_LTE_YN') or '') == 'Y':
            late_cnt += 1
            late_min += int(rec.get('SUW_LTE_MM', 0) or 0)
        if (rec.get('SUW_LVE_YN') or '') == 'Y':
            leave_cnt += 1
            leave_min += int(rec.get('SUW_LVE_MM', 0) or 0)

        # 주별 집계
        if work_dt:
            # ISO week number
            week_key = work_dt.isocalendar()[1]
            weekly_hours[week_key] = weekly_hours.get(week_key, 0) + (tot_tm / 60.0)

    # 기간 주수 계산
    days_in_period = (period_to - period_from).days + 1
    weeks_count = days_in_period / 7.0

    # ── 급여 항목별 계산 ──

    # 기본급
    base_pay, unit_amt = calc_base_pay(
        wk_st, schedule, work_days, total_work_min, weeks_count
    )

    # 연장근로수당
    ot_pay, ot_minutes = calc_overtime_pay(
        daily_minutes_list, total_work_min, hourly_wage, env
    )

    # 야간근로수당
    night_pay = calc_night_pay(night_minutes_total, hourly_wage, env)

    # 휴일근로수당
    holiday_pay, holiday_minutes = calc_holiday_pay(
        holiday_minutes_list, hourly_wage, env
    )

    # 주휴수당
    weekly_hours_list = list(weekly_hours.values())
    whday_pay = calc_weekly_holiday_pay(wk_st, weekly_hours_list, hourly_wage, env)

    # 연차
    hire_date = suser.get('SUSER_FM_DT')
    annual_tot = calc_annual_leave_days(
        hire_date, period_to,
        int(env.get('SUE_ANNUAL_BASE_DAY', 15) or 15)
    )
    annual_use = 0  # TODO: 연차 사용 기록 연동 시 업데이트
    annual_unused = max(0, annual_tot - annual_use)
    annual_pay = calc_annual_leave_pay(annual_unused, daily_wage, env)

    # 비과세 수당
    meal_amt = int(env.get('SUE_MEAL_AMT', 0) or 0)
    trnsp_amt = int(env.get('SUE_TRNSP_AMT', 0) or 0)

    # 총 지급액 (세전)
    gross_pay = (base_pay + ot_pay + night_pay + holiday_pay
                 + whday_pay + annual_pay + meal_amt + trnsp_amt)
    # SUS_COM_AMT(보너스)는 수동 입력이므로 여기서 0, 화면에서 추가

    # 과세 대상 금액 = 총지급액 - 비과세
    nontaxable = meal_amt + trnsp_amt
    taxable_income = max(0, gross_pay - nontaxable)

    # ── 세금구분별 공제 분기 ──
    # SUD_TAX_ST: '4'=4대보험+소득세, '3'=3.3%원천징수, 'N'=공제없음
    tax_st = (schedule.get('SUD_TAX_ST') or '4').upper()

    insurance = {'np': 0, 'hi': 0, 'ltc': 0, 'ei': 0, 'total': 0}
    income_tax = 0
    local_tax = 0

    if tax_st == '4':
        # 4대보험 + 간이세액표 소득세
        insurance = calc_insurance(taxable_income, env)
        depend_cnt = int(suser.get('SUSER_DEPEND_CNT', 1) or 1)
        income_tax, local_tax = calc_income_tax(taxable_income, depend_cnt, env)
    elif tax_st == '3':
        # 3.3% 원천징수 (사업소득세 3% + 지방소득세 0.3%)
        income_tax = int(taxable_income * 0.03)
        local_tax = int(taxable_income * 0.003)

    # 공제 합계
    total_deduction = insurance['total'] + income_tax + local_tax

    # 실수령액
    net_pay = gross_pay - total_deduction

    # 휴무일수 (스케줄 기준)
    hday_cnt = 0
    if wk_plan:
        n_count = wk_plan.count('N')
        hday_cnt = round(n_count * (days_in_period / 7.0))

    return {
        # 근태 집계
        'SUS_ATC_CNT': work_days,
        'SUS_ABC_CNT': absent_cnt,
        'SUS_LATE_CNT': late_cnt,
        'SUS_LATE_TM': late_min,
        'SUS_ERY_CNT': leave_cnt,
        'SUS_ERY_TM': leave_min,
        'SUS_HDAY_CNT': hday_cnt,
        'SUS_WORK_TM': total_work_min,

        # 급여구분/단가
        'SUD_WK_ST': wk_st,
        'SUS_BS_AMT': unit_amt,

        # 수당
        'SUS_AMT': base_pay,
        'SUS_ADD_AMT': ot_pay,
        'SUS_NIGHT_AMT': night_pay,
        'SUS_HDAY_AMT': holiday_pay,
        'SUS_WHDAY_AMT': whday_pay,
        'SUS_ANNUAL_AMT': annual_pay,
        'SUS_ANNUAL_USE': annual_use,
        'SUS_ANNUAL_TOT': annual_tot,
        'SUS_COM_AMT': 0,  # 보너스는 수동 입력
        'SUS_MEAL_AMT': meal_amt,
        'SUS_TRNSP_AMT': trnsp_amt,

        # 시간 내역
        'SUS_OT_TM': ot_minutes,
        'SUS_NIGHT_TM': night_minutes_total,
        'SUS_HDAY_TM': sum(holiday_minutes_list),

        # 지급 총액
        'SUS_SUM_AMT': gross_pay,

        # 공제
        'SUS_INS_NP_AMT': insurance['np'],
        'SUS_INS_HI_AMT': insurance['hi'],
        'SUS_INS_LTC_AMT': insurance['ltc'],
        'SUS_INS_EI_AMT': insurance['ei'],
        'SUS_TAX_AMT': income_tax,
        'SUS_TAX_LOCAL_AMT': local_tax,
        'SUS_DEDUCT_AMT': total_deduction,

        # 실수령액
        'SUS_NET_AMT': net_pay,
        'SUS_STT_AMT': net_pay,
    }
