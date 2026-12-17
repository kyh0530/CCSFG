import os
import secrets
import sys

# [CCSFG 2026-12-14] 실서버는 기록(service.log) 출력이 cp949 라 print 에 줄표 같은 글자가 있으면 UnicodeEncodeError 로
#   그 처리가 중간에 멈췄다(로그인 때 cc_user 정보 조회 실패 경고). 출력할 수 없는 글자는 역슬래시 코드로 바꿔 찍는다
for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(errors="backslashreplace")
    except Exception:
        pass
import time

from menu_router import router as menu_router # 메뉴 관련 API 라우터 등록
from common_router import router as common_router  # 공통 API 라우터 (그리드 설정 등)
from if_ftp_router import router as if_ftp_router  # [CCSFG] 첨부파일 공용 (PB w_if_ftp_cret)
from common_db import get_center_conn_str, get_conn  # 센터 DB 연결 문자열
from common_db import shutdown_pool

from auth_db import DbAuthConfig, authenticate_db, change_password_db

from common_shop_db import fetch_cc_user_info  # 드롭다운
from common_shop_router import router as common_shop_router # 드롭다운

from dashboard_router import router as dashboard_router_inst #대쉬보드
from dashboard_partner_router import router as dashboard_partner_router_inst #파트너 대시보드
from business import routers as business_routers # 판매조회
from pbdw.pbdw_router import router as pbdw_router  # [CCSFG] PB DataWindow 배치 사양 (영업일보 등 양식 화면)
from sql_view import router as sql_view_router  # [CCSFG] CC 계정 [SQL 보기] (조회 SQL 기록·열람)
from dev_history_router import router as dev_history_router  # [CCSFG] 개발 이력 (CC 계정 전용)
from client_error_router import router as client_error_router  # [CCSFG 2026-12-03] 화면 오류 자동 기록
from db_status_router import router as db_status_router  # [CCSFG 2026-12-03] DB 상태 (주인 계정)
import online_users  # [CCSFG 2026-12-17] 지금 접속자 (로그인 세션에 IP·화면 기록)
from insight_router import router as insight_router  # [CCSFG 2026-12-07] 이상 신호 카드
from menu_matrix_router import router as menu_matrix_router  # [CCSFG 2026-12-07] 메뉴 성적표
from bi_goal_router import router as bi_goal_router  # [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만, bi_menu.py)
from bi_price_router import router as bi_price_router  # [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만, bi_menu.py)
from bi_newgd_router import router as bi_newgd_router  # [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만, bi_menu.py)
from bi_staff_router import router as bi_staff_router  # [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만, bi_menu.py)
from mask_router import router as mask_router  # [CCSFG] 엑셀 내보내기 개인정보 가리기
from analysis import routers as analysis_routers # 비즈니스 인사이트
from bsnManagement import routers as bsnManagement_routers # 본사경영분석
from etcRtv import routers as etcRtv_routers # 기타조회
from master_data import routers as master_data_routers # 기준정보
from crm import routers as crm_routers # CRM (고객 매출믹스·마케팅 등)
from stock import routers as stock_routers # 재고관리
from product import routers as product_routers # 생산관리
from suser_work import routers as suser_work_routers # 직원 근태/급여
from expense import routers as expense_routers # 경상비관리 (분류·계정·내역)
from label_print import routers as label_print_routers # 라벨 인쇄
from shop_cfg import routers as shop_cfg_routers # 매장 POS 설정 배포 (CUBE_ACCDT)
from shop_direct import routers as shop_direct_routers  # 매장 직접호출(키오스크/태블릿) — 토큰 인증
from naver import routers as naver_routers  # 네이버 스마트플레이스 매출연동(cubenp) — X-Naver-Key 인증
from ai import routers as ai_routers  # AI 공통 기반 + 상품 다국어 번역 + AI 관리 (공통 DB: MariaDB)
from shop_mng_router import router as shop_mng_router  # 매장관리 (CC사용자 등록 등)
from bm_template_config_router import router as bm_template_router  # 배달 영수증 템플릿
from sct_dp_cret_router import router as sct_dp_cret_router  # CC보안그룹메뉴 등록
from notify_setting_router import router as notify_setting_router  # 푸시 알림 구독
from kiosk_ctrl_router import router as kiosk_ctrl_router  # 키오스크 원격 제어
from ddl_change_mng_router import router as ddl_change_mng_router  # DB 변경관리(DDL 등록)

from contextlib import asynccontextmanager
from datetime import date
from typing import Any, Dict, Optional
from dotenv import load_dotenv

load_dotenv(encoding="utf-8-sig")   # [CCSFG 2026-11-09] 서버 메모장이 한글을 읽도록 .env 를 BOM 붙은 UTF-8 로 저장해도 됨 (BOM 없어도 같음)

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from weather_router import router as weather_router #날씨


@asynccontextmanager
async def lifespan(app: FastAPI):
    from ai.brief import brief_push   # AI 매출 브리핑 알림 시각 확인 (1분마다, .env WEBCC_BRIEF_PUSH=N 이면 끔)
    brief_push.start()
    import db_watch   # [CCSFG 2026-12-10] 막힘·오래 걸린 실행 10일 기록 (10초마다, .env WEBCC_DB_WATCH=N 이면 끔)
    db_watch.start()
    yield
    db_watch.stop()
    brief_push.stop()
    shutdown_pool()


app = FastAPI(title="WebCC API", version="1.0.0", lifespan=lifespan)
app.include_router(weather_router) #날씨
app.include_router(menu_router) # 메뉴 관련 API 라우터 등록
app.include_router(common_router)  # 공통 API 라우터
app.include_router(if_ftp_router)  # [CCSFG] 첨부파일 공용
app.include_router(common_shop_router)
app.include_router(dashboard_router_inst)  # 대시보드 API 라우터
app.include_router(dashboard_partner_router_inst)  # 파트너 대시보드 API 라우터
app.include_router(shop_mng_router)  # 매장관리
app.include_router(bm_template_router)  # 배달 영수증 템플릿
app.include_router(sct_dp_cret_router)  # CC보안그룹메뉴 등록
app.include_router(notify_setting_router)  # 푸시 알림 구독
app.include_router(kiosk_ctrl_router)  # 키오스크 원격 제어
app.include_router(ddl_change_mng_router)  # DB 변경관리(DDL 등록)
app.include_router(pbdw_router)  # [CCSFG] PB DataWindow 배치 사양
app.include_router(sql_view_router)  # [CCSFG] CC 계정 [SQL 보기]
app.include_router(dev_history_router)  # [CCSFG] 개발 이력 (CC 계정 전용)
app.include_router(client_error_router)  # [CCSFG] 화면 오류 자동 기록
app.include_router(db_status_router)  # [CCSFG] DB 상태 (주인 계정)
app.include_router(insight_router)  # [CCSFG] 이상 신호 카드 (대시보드 위)
app.include_router(menu_matrix_router)  # [CCSFG] 메뉴 성적표 (상품 분석 마지막 탭)
app.include_router(bi_goal_router)  # [CCSFG] 비즈니스 인사이트
app.include_router(bi_price_router)  # [CCSFG] 비즈니스 인사이트
app.include_router(bi_newgd_router)  # [CCSFG] 비즈니스 인사이트
app.include_router(bi_staff_router)  # [CCSFG] 비즈니스 인사이트
app.include_router(mask_router)  # [CCSFG] 엑셀 내보내기 개인정보 가리기

for r in business_routers:
    app.include_router(r)
for r in analysis_routers:
    app.include_router(r)
for router in bsnManagement_routers:
    app.include_router(router)
for r in etcRtv_routers:
    app.include_router(r)
for r in master_data_routers:
    app.include_router(r)
for r in crm_routers:  # CRM 모듈
    app.include_router(r)
for r in stock_routers:
    app.include_router(r)
for r in product_routers:
    app.include_router(r)
for r in suser_work_routers:
    app.include_router(r)
for r in expense_routers:  # 경상비관리
    app.include_router(r)
for r in label_print_routers:
    app.include_router(r)
for r in shop_cfg_routers:  # 매장 POS 설정 배포 (센터 DB 아닌 CUBE_ACCDT 사용)
    app.include_router(r)
for r in shop_direct_routers:  # 매장 직접호출(shop_token 헤더 인증)
    app.include_router(r)
for r in naver_routers:  # 네이버 매출 조회 (X-Naver-Key 헤더 인증, 무세션·조회 전용)
    app.include_router(r)
for r in ai_routers:  # AI 기능 (SDK·MariaDB 는 함수 안에서 import — 패키지 없어도 기동)
    app.include_router(r)

# CORS: 개발 서버 + 실서버(nginx :81)에서 API 호출 허용
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://127.0.0.1:5173",
        "http://cube-tech.iptime.org:81",
        "http://127.0.0.1:81",
        "https://www.cube-tech.co.kr",   # ← HTTPS 추가
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 근태 전용 세션(SUSER_ATTEND)은 /api/attend/*, /api/auth/* 외 모든 API를 차단.
# 매출/대시보드/매장정보 등 어떤 화면 데이터에도 접근 못 함.
@app.middleware("http")
async def _restrict_suser_attend_session(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and not (
        path.startswith("/api/attend/") or path.startswith("/api/auth/")
    ):
        token = request.cookies.get(SESSION_COOKIE_NAME)
        if token:
            session = _sessions.get(token)
            if session and session.get("role") == "SUSER_ATTEND":
                from fastapi.responses import JSONResponse
                return JSONResponse(
                    status_code=403,
                    content={"detail": "근태 전용 계정은 이 API를 사용할 수 없습니다."},
                )
    return await call_next(request)

# [CCSFG 2026-12-17] 지금 접속자 — 세션에 IP·지금 화면을 적어 둔다 (online_users.py, 메모리만). 실패해도 요청은 그대로
@app.middleware("http")
async def _online_mark(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        token = request.cookies.get(SESSION_COOKIE_NAME)
        session = _sessions.get(token) if token else None
        if session:
            try:
                online_users.mark_use(session, request)
            except Exception:
                pass
    return await call_next(request)

# [CCSFG 2026-12-11 오픈 전 점검] 주소의 본사·브랜드·매장이 로그인 범위인지 — 매장 계정이 다른 매장 자료를 받지 못하게 (common_db.scope_violation)
@app.middleware("http")
async def _scope_guard(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and not path.startswith("/api/auth/") and request.query_params             and (os.getenv("WEBCC_SCOPE_GUARD", "Y") or "Y").strip().upper() != "N":
        token = request.cookies.get(SESSION_COOKIE_NAME)
        session = _sessions.get(token) if token else None
        if session:
            from common_db import scope_violation
            why = scope_violation(session, request.query_params)
            if why:
                from fastapi.responses import JSONResponse
                return JSONResponse(status_code=403, content={"detail": why})
    return await call_next(request)

SESSION_COOKIE_NAME = "ccsfg_session"   # [CCSFG] webCC 와 같은 도메인·PC 에서 세션이 섞이지 않도록

# 세션 무활동 만료 시간(초) — 롤링 방식: 요청이 들어올 때마다 갱신
# PC/모바일 공통 30분 (2026-11-10 사용자 결정 — 개인정보 화면이 있어 1시간 → 30분). 환경변수 WEBCC_SESSION_TIMEOUT_SEC 로 조정 가능.
SESSION_TIMEOUT_SEC = int((os.getenv("WEBCC_SESSION_TIMEOUT_SEC", "1800") or "1800").strip() or "1800")

# NOTE: 최소 동작용(개발/전환 초기) 임시 세션 저장소입니다.
# 서버 재시작 시 세션이 사라집니다. 추후 DB/Redis/SSO 등으로 교체하세요.
_sessions: Dict[str, Dict[str, Any]] = {}

# 매장ID → cc_id 매핑 캐시 (근태 로그인용)
# cube_accdt에 라우팅 테이블이 사용자ID 기준이라 매장ID로는 직접 찾을 수 없음.
# 모든 cc DB를 순회해서 한 번 찾으면 캐싱 → 다음부터 단일 DB만 조회.
# {shop_id: (cc_id, expires_at)}
_attend_shop_cc_cache: Dict[str, tuple] = {}
_ATTEND_CACHE_TTL = 3600  # 1시간

def _env(name: str, default: str = "") -> str:
    # 공백이 섞인 환경변수 실수를 줄이기 위해 strip
    return (os.getenv(name, default) or "").strip()


# NOTE: 전환 초기용 관리자 계정(환경변수로 변경)
_admin_user = _env("WEBCC_ADMIN_USER", "admin")
_admin_password = _env("WEBCC_ADMIN_PASSWORD", "admin")

# NOTE: 파워빌더 로그인 로직 중 일부(규칙 기반)를 우선 반영합니다.
# - 일반 사용자(DB 조회/권한/통계 업데이트)는 다음 단계에서 연결합니다.
_master_password = _env("WEBCC_MASTER_PASSWORD", "") or "cube!@##"
_master_ids = {s.strip().upper() for s in _env("WEBCC_MASTER_IDS", "CC,CC2,CCAK").split(",") if s.strip()}
_master_ids.add("CCSFG")   # [CCSFG 2026-10-21] 신규 DB 서버용 master — .env 와 상관없이 항상 (비밀번호는 WEBCC_MASTER_PASSWORD, 권한은 common_db.CC_OWNER_IDS)
_enable_date_pw = _env("WEBCC_ENABLE_DATE_PW", "1") in {"1", "true", "TRUE", "y", "Y"}
_date_pw_ids = {"CCAK", "CCHM", "CCJD", "CCJDT", "CCG"}
_bixdev_pw_prefix = (_env("WEBCC_BIXDEV_PW_PREFIX", "B1234") or "B1234").upper()

_enable_db_auth = _env("WEBCC_ENABLE_DB_AUTH", "1") in {"1", "true", "TRUE", "y", "Y"}
_auth_db_conn_str = _env("WEBCC_AUTH_DB_CONN_STR", "")
_center_ids = [s.strip().upper() for s in _env("WEBCC_CENTER_IDS", "").split(",") if s.strip()]


def _db_auth_config() -> DbAuthConfig:
    center_conn_strs: Dict[str, str] = {}
    for cc_id in _center_ids:
        safe_cc_id = "".join([c if c.isalnum() else "_" for c in cc_id])
        key = f"WEBCC_CENTER_DB_CONN_STR_{safe_cc_id}"
        val = _env(key, "")
        if val:
            center_conn_strs[cc_id] = val
    return DbAuthConfig(auth_db_conn_str=_auth_db_conn_str, center_conn_strs=center_conn_strs)


class LoginRequest(BaseModel):
    username: str
    password: str

class ChangePasswordRequest(BaseModel):
    username: str
    current_password: str
    new_password: str

class SuserLoginRequest(BaseModel):
    """근태 전용 직원 로그인 요청 (모바일 출퇴근).
    매장ID + 사번(IF_ID) + 비밀번호로 인증. h_id는 비어있으면 shop_id로 역추적.
    ※ SUSER_ID는 자동채번 PK라 직원이 외우기 어려움 → 운영 사번(IF_ID)으로 인증."""
    shop_id: str
    if_id: str               # 사번 (SUSER.IF_ID)
    password: str
    h_id: Optional[str] = ""

def _resolve_cc_id_for_rule_account(username: str) -> str:
    """
    규칙 기반 계정(master/date_pw)의 cc_id를 결정한다.
    auth_db.py의 _map_special_cc_id 로직과 동일하게 맞춤.
    매핑 안 되면 .env의 첫 번째 WEBCC_CENTER_IDS 사용.
    """
    u = username.upper()
    if u == "CC":
        return "CC1"
    if u == "CCSFG":   # [CCSFG] 신규 DB 서버를 만들면 .env WEBCC_CCSFG_CC_ID 만 바꾼다 (지금은 CC 와 같은 CC1)
        return _env("WEBCC_CCSFG_CC_ID", "") or "CC1"
    if u in {"CC2", "CCJD", "CCJDT", "CCSMK", "BIXDEV"}:
        return u
    if u == "CCAK":
        return "CC-AK"
    if u == "CCHM":
        return "CCHM"
    if u == "CCG":
        return "CCG"
    ids = [s.strip().upper() for s in _env("WEBCC_CENTER_IDS", "").split(",") if s.strip()]
    return ids[0] if ids else ""


def _auth_rule_based(username: str, password: str) -> Optional[Dict[str, Any]]:
    """
    파워빌더 `w_login.ue_login()` 기반의 '규칙 기반' 인증 일부를 우선 구현.
    - 관리자 계정 (WEBCC_ADMIN_USER/WEBCC_ADMIN_PASSWORD)
    - 특정 ID: 마스터 비밀번호 (WEBCC_MASTER_IDS / WEBCC_MASTER_PASSWORD)
    - 특정 ID: 날짜 비밀번호 (CC + MMDD)
    - BIXDEV: 비밀번호 prefix 검사 (기본 B1234)
    ★ 수정: 반환값에 cc_id 포함 → 로그인 후 cc_user 조회 시 올바른 DB 선택
    """
    u = (username or "").strip()
    p = password or ""
    u_upper = u.upper()

    if u == _admin_user and p == _admin_password:
        return {"username": u, "auth_type": "admin"}

    if u_upper == "BIXDEV":
        if (p or "").upper().startswith(_bixdev_pw_prefix):
            return {"username": u, "auth_type": "bixdev",
                    "cc_id": _resolve_cc_id_for_rule_account(u)}
        raise HTTPException(status_code=401, detail="비밀번호가 정확하지 않습니다.")

    if u_upper in _master_ids and _master_password:
        if (p or "").upper() != _master_password.upper():
            raise HTTPException(status_code=401, detail="비밀번호가 정확하지 않습니다.")
        return {"username": u, "auth_type": "master",
                "cc_id": _resolve_cc_id_for_rule_account(u)}

    if _enable_date_pw and u_upper in _date_pw_ids:
        expected = "CC" + date.today().strftime("%m%d")
        if (p or "").upper() != expected:
            raise HTTPException(status_code=401, detail="비밀번호가 정확하지 않습니다.")
        return {"username": u, "auth_type": "date_pw",
                "cc_id": _resolve_cc_id_for_rule_account(u)}

    return None

def _get_current_user(request: Request) -> Optional[str]:
    session = _get_current_session(request)
    if not session:
        return None
    return session.get("username")

def _get_current_session(request: Request) -> Optional[Dict[str, Any]]:
    """
    세션 조회 + 롤링 만료 체크.
    - 마지막 활동 시각으로부터 SESSION_TIMEOUT_SEC 경과 시 제거
    - 유효하면 _last_activity 를 현재 시각으로 갱신 (롤링)
    """
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return None
    session = _sessions.get(token)
    if not session:
        return None
    now = time.time()
    last = session.get("_last_activity", 0) or 0
    if now - last > SESSION_TIMEOUT_SEC:
        _sessions.pop(token, None)
        return None
    session["_last_activity"] = now
    return session

@app.get("/")
def root():
    return {"message": "WebCC API", "status": "ok"}

@app.get("/api/health")
def health():
    return {"status": "healthy"}

@app.post("/api/auth/login")
def login(payload: LoginRequest, response: Response, request: Request):
    username = (payload.username or "").strip()
    password = payload.password or ""

    if not username:
        raise HTTPException(status_code=400, detail="ID를 입력하세요.")
    if not password.strip():
        raise HTTPException(status_code=400, detail="비밀번호를 입력하세요.")

    # 1) 규칙 기반 로그인(파워빌더의 특수 계정 일부)
    session_user = _auth_rule_based(username, password)

    # 2) 일반 사용자(DB 인증): 옵션
    if not session_user and _enable_db_auth:
        try:
            session_user = authenticate_db(
                config=_db_auth_config(),
                username=username,
                password=password,
                client_name=(request.client.host if request.client else ""),
                app_version="",
            )
        except ValueError as e:
            raise HTTPException(status_code=401, detail=str(e)) from e
        except RuntimeError as e:
            raise HTTPException(status_code=500, detail=str(e)) from e
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"로그인 처리 중 오류: {type(e).__name__}: {e}") from e

    if not session_user:
        raise HTTPException(
            status_code=501,
            detail="일반 사용자 로그인(DB 인증)은 아직 연결 중입니다. (현재는 관리자/센터 계정만 가능)",
        )

    token = secrets.token_urlsafe(32)

    # cc_user(센터DB)에서 sct 구조체 정보 조회 → 세션에 병합
    # ★ session_user의 cc_id 기준으로 해당 센터 DB 연결 문자열 선택
    #   - DB 인증 사용자: authenticate_db()가 반환한 cc_id로 정확한 DB 선택
    #   - 규칙 기반 사용자(master/date_pw 등): _resolve_cc_id_for_rule_account()로 cc_id 결정
    try:
        cc_id = session_user.get("cc_id", "")
        center_conn = ""

        if cc_id and cc_id not in ("PARTNER", ""):
            safe_cc_id = "".join([c if c.isalnum() else "_" for c in cc_id])
            center_conn = _env(f"WEBCC_CENTER_DB_CONN_STR_{safe_cc_id}", "")
            if not center_conn:
                print(f"[WARN] WEBCC_CENTER_DB_CONN_STR_{safe_cc_id} 없음 → 첫 번째 DB fallback")
                center_conn = get_center_conn_str()
        else:
            center_conn = get_center_conn_str()

        print(f"[DEBUG] username={username}, cc_id={cc_id}, center_conn={'있음('+center_conn[:25]+')' if center_conn else 'EMPTY'}")

        # 파트너(ca_security 인증)는 cc_user 병합 제외.
        #  fetch_cc_user_info 의 p_id 는 cc_user 자신이 아니라 소속 headquarters 의 설치파트너 p_id 라,
        #  동명(同名) cc_user 가 있으면 파트너 본인 p_id(ca_security.P_ID)가 그 본사의 p_id 로 덮어써짐
        #  (h_id/shop_id 등도 오염). 파트너 식별자는 ca_security + 아래 h_id 보충으로 확정한다.
        is_partner = (session_user.get("auth_type") == "partner")

        if center_conn:
            if not is_partner:
                cc_info = fetch_cc_user_info(center_conn, username)
                print(f"[DEBUG] cc_info={cc_info}")
                if cc_info:
                    for key in ("h_id", "s_id", "b_id", "shop_id", "shop_nm",
                                "ccu_st", "ccu_nm", "s_nm", "b_nm", "branch_yn",
                                "p_id", "sct_rtv_st", "shop_admin_yn", "dpte_admin_yn", "ppcard_admin_yn", "epse_admin_yn", "suw_admin_yn",
                                "sct_id", "sms_id", "sms_pw"):
                        if key in cc_info and cc_info[key]:
                            session_user[key] = cc_info[key]
                    print(f"[DEBUG] 세션 병합 완료: h_id={session_user.get('h_id')}, s_id={session_user.get('s_id')}, shop_id={session_user.get('shop_id')}, sct_id={session_user.get('sct_id')}")
                else:
                    print(f"[WARN] cc_user에 '{username}' 없음 — cc_id={cc_id}, DB={center_conn[:25]}")

            # ★ 파트너: cc_user에 없으므로 headquarters에서 p_id로 h_id 보충
            if session_user.get("ccu_st") == "P" and session_user.get("p_id") and not session_user.get("h_id"):
                try:
                    p_conn = get_conn(center_conn)
                    try:
                        p_cur = p_conn.cursor()
                        p_cur.execute(
                            "SELECT TOP 1 h_id FROM headquarters WITH(NOLOCK) "
                            "WHERE p_id = ? AND ISNULL(live_yn, 'Y') = 'Y' ORDER BY h_id",
                            session_user["p_id"],
                        )
                        hrow = p_cur.fetchone()
                        if hrow and hrow[0]:
                            session_user["h_id"] = str(hrow[0]).strip()
                            print(f"[DEBUG] 파트너 h_id 보충: {session_user['h_id']}")
                    finally:
                        p_conn.close()
                except Exception as pe:
                    print(f"[WARN] 파트너 h_id 조회 실패: {pe}")
        else:
            print(f"[ERROR] center_conn 없음 — .env WEBCC_CENTER_DB_CONN_STR_{cc_id} 확인 필요")
    except Exception as e:
        print(f"[WARN] cc_user 정보 조회 실패: {type(e).__name__}: {e}")

    # 롤링 세션: 마지막 활동 시각 기록 (이후 요청마다 갱신)
    session_user["_last_activity"] = time.time()
    online_users.mark_login(session_user, request)   # 로그인 시각·IP·기기 ([DB 상태] 지금 접속자)
    _sessions[token] = session_user

    # HTTP only 쿠키로 세션 전달 (현재 HTTP 환경이라 secure=False)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=False,
        path="/",
    )
    return {"ok": True, "user": session_user}


def _candidate_attend_cc_ids() -> list:
    """근태 조회 대상 cc_id 후보 목록.
    WEBCC_ATTEND_CC_ID 가 설정되어 있으면 그것만, 아니면 WEBCC_CENTER_IDS 전부.
    """
    explicit = _env("WEBCC_ATTEND_CC_ID", "")
    if explicit:
        return [explicit.strip().upper()]
    return list(_center_ids)


def _attend_cache_get(shop_id: str) -> Optional[str]:
    """매장ID → cc_id 캐시 조회 (만료 체크 포함). 없거나 만료 시 None."""
    entry = _attend_shop_cc_cache.get(shop_id)
    if not entry:
        return None
    cc_id, expires = entry
    if time.time() > expires:
        _attend_shop_cc_cache.pop(shop_id, None)
        return None
    return cc_id


def _attend_cache_set(shop_id: str, cc_id: str):
    _attend_shop_cc_cache[shop_id] = (cc_id, time.time() + _ATTEND_CACHE_TTL)


def _query_shop_in_cc(cc_id: str, shop_id: str, h_id_in: str = "") -> Optional[Dict[str, Any]]:
    """특정 cc DB에서 매장 1건 조회. 매장 있으면 dict, 없으면 None.
    None 반환 시에는 단순히 그 cc에 없는 것 (다음 cc로 진행).
    ProgrammingError 등 SQL 오류는 위로 전파.
    """
    safe_cc_id = "".join([c if c.isalnum() else "_" for c in cc_id])
    center_conn_str = _env(f"WEBCC_CENTER_DB_CONN_STR_{safe_cc_id}", "")
    if not center_conn_str:
        return None
    with get_conn(center_conn_str) as conn:
        # DB 세션 점유 최소화 — 인증 흐름이라 짧게 30초 (Depends(get_db) 외 경로용 안전망)
        try:
            conn.timeout = 30
        except Exception:
            pass
        cur = conn.cursor()
        # 컬럼 존재 사전 체크 (DDL 미적용 cc DB는 스킵 — 다음 cc로)
        cur.execute("""
            SELECT COL_LENGTH('shop', 'shop_attend_use_yn'),
                   COL_LENGTH('shop', 'shop_lat'),
                   COL_LENGTH('shop', 'shop_lng')
        """)
        crow = cur.fetchone()
        if not crow or crow[0] is None or crow[1] is None or crow[2] is None:
            return {"_no_ddl": True, "cc_id": cc_id}

        if h_id_in:
            cur.execute(
                "SELECT TOP 1 h_id, s_id, ISNULL(b_id, '') AS b_id, shop_nm, "
                "       ISNULL(shop_attend_use_yn, 'N') AS attend_yn, "
                "       shop_lat, shop_lng "
                "FROM shop WITH(NOLOCK) "
                "WHERE h_id = ? AND shop_id = ? AND ISNULL(live_yn, 'Y') = 'Y'",
                (h_id_in, shop_id),
            )
        else:
            cur.execute(
                "SELECT TOP 1 h_id, s_id, ISNULL(b_id, '') AS b_id, shop_nm, "
                "       ISNULL(shop_attend_use_yn, 'N') AS attend_yn, "
                "       shop_lat, shop_lng "
                "FROM shop WITH(NOLOCK) "
                "WHERE shop_id = ? AND ISNULL(live_yn, 'Y') = 'Y'",
                shop_id,
            )
        row = cur.fetchone()
        if not row:
            return None
        return {
            "cc_id": cc_id,
            "h_id": str(row[0]).strip() if row[0] else "",
            "s_id": str(row[1]).strip() if row[1] else "",
            "b_id": str(row[2]).strip() if row[2] else "",
            "shop_nm": str(row[3]).strip() if row[3] else "",
            "attend_yn": str(row[4]).strip() if row[4] else 'N',
            "lat": row[5],
            "lng": row[6],
        }


def _find_attend_shop(shop_id: str, h_id_in: str = "") -> Dict[str, Any]:
    """모든 cc DB를 순회하여 매장 찾기. 매장ID→cc_id 캐시 우선 활용.

    반환:
      {found: True, cc_id, h_id, s_id, b_id, shop_nm, attend_yn, lat, lng}
      또는
      {found: False, reason: "...", ddl_missing_ccs: [...]}
    """
    candidates = _candidate_attend_cc_ids()
    if not candidates:
        return {"found": False, "reason": "근태 인증 설정이 누락되었습니다. (WEBCC_CENTER_IDS 확인)"}

    # 1) 캐시 우선 — 해당 cc만 조회
    cached_cc = _attend_cache_get(shop_id)
    if cached_cc:
        try:
            shop = _query_shop_in_cc(cached_cc, shop_id, h_id_in)
            if shop and not shop.get("_no_ddl"):
                return {"found": True, **shop}
            # 캐시는 있는데 매장이 사라졌거나 DDL 사라짐 → 캐시 무효화 후 재순회
            _attend_shop_cc_cache.pop(shop_id, None)
        except Exception:
            import traceback; traceback.print_exc()
            _attend_shop_cc_cache.pop(shop_id, None)

    # 2) 모든 cc 순회
    ddl_missing = []
    sql_errors = []
    matches = []
    for cc_id in candidates:
        try:
            shop = _query_shop_in_cc(cc_id, shop_id, h_id_in)
            if shop is None:
                continue  # 이 cc에는 없음
            if shop.get("_no_ddl"):
                ddl_missing.append(cc_id)
                continue
            matches.append(shop)
        except Exception as e:
            import traceback; traceback.print_exc()
            sql_errors.append(f"{cc_id}: {type(e).__name__}")

    if matches:
        # 첫 매장 사용 (옵션 ON 우선)
        on_matches = [m for m in matches if m.get("attend_yn") == 'Y']
        chosen = on_matches[0] if on_matches else matches[0]
        if len(matches) > 1:
            cc_list = ', '.join(m['cc_id'] for m in matches)
            print(f"[WARN] shop_id={shop_id} 가 여러 cc에 존재: {cc_list} → {chosen['cc_id']} 사용")
        _attend_cache_set(shop_id, chosen['cc_id'])
        return {"found": True, **chosen}

    # 못 찾음 — 원인 구분
    if ddl_missing and not sql_errors:
        return {"found": False, "reason": f"근태 컬럼이 없는 cc DB가 있습니다: {', '.join(ddl_missing)} → db_scripts/attend_mobile_ddl.sql 실행 필요"}
    if sql_errors:
        return {"found": False, "reason": f"DB 조회 오류: {'; '.join(sql_errors)}"}
    return {"found": False, "reason": "매장ID가 정확하지 않습니다."}


@app.get("/api/auth/shop-attend-check")
def shop_attend_check(shop_id: str = "", h_id: str = ""):
    """매장이 출퇴근 기능을 사용하는지 사전 확인 (인증 불필요).
    모든 cc DB를 순회하여 매장ID 매칭 → 캐싱.
    """
    s_id_in = (shop_id or "").strip().upper()
    h_id_in = (h_id or "").strip().upper()
    if not s_id_in:
        return {"usable": False, "reason": "매장ID를 입력하세요."}

    result = _find_attend_shop(s_id_in, h_id_in)
    if not result.get("found"):
        return {"usable": False, "reason": result.get("reason", "매장ID가 정확하지 않습니다.")}

    if result["attend_yn"] != 'Y':
        return {"usable": False, "reason": "이 매장은 출퇴근 기능을 사용하지 않습니다.", "shop_nm": result["shop_nm"]}
    if result["lat"] is None or result["lng"] is None:
        return {"usable": False, "reason": "매장 좌표가 등록되지 않았습니다. 관리자에게 문의하세요.", "shop_nm": result["shop_nm"]}
    return {"usable": True, "shop_nm": result["shop_nm"]}


@app.post("/api/auth/suser-login")
def suser_login(payload: SuserLoginRequest, response: Response, request: Request):
    """
    근태 전용 직원 로그인 (모바일 출퇴근).
    인증 성공 시 세션에 role='SUSER_ATTEND' 마킹 — 미들웨어가 다른 API 차단.

    인증 흐름:
      1. _find_attend_shop(shop_id) → 모든 cc DB 순회 (캐시 우선) → 매장이 속한 cc_id 확정
      2. SUSER 테이블에서 (H_ID, S_ID, SHOP_ID, SUSER_ID)로 조회 → SUSER_SCT_PW 평문 비교
    """
    shop_id = (payload.shop_id or "").strip().upper()
    if_id = (payload.if_id or "").strip()    # 사번은 대소문자 보존 (운영 정책에 따라)
    password = payload.password or ""
    h_id_in = (payload.h_id or "").strip().upper()

    if not shop_id:
        raise HTTPException(status_code=400, detail="매장ID를 입력하세요.")
    if not if_id:
        raise HTTPException(status_code=400, detail="사번을 입력하세요.")
    if not password:
        raise HTTPException(status_code=400, detail="비밀번호를 입력하세요.")

    # 1) 매장 찾기 (모든 cc 순회 + 캐시)
    shop = _find_attend_shop(shop_id, h_id_in)
    if not shop.get("found"):
        raise HTTPException(status_code=401, detail=shop.get("reason", "매장ID가 정확하지 않습니다."))
    if shop["attend_yn"] != 'Y':
        raise HTTPException(status_code=403, detail="이 매장은 출퇴근 기능을 사용하지 않습니다.")

    cc_id = shop["cc_id"]
    h_id = shop["h_id"]
    s_id = shop["s_id"]
    b_id = shop["b_id"]
    shop_nm = shop["shop_nm"]

    # 2) SUSER 인증 — 매장이 확인된 cc DB로 접속
    #    사번(IF_ID) 기준 조회. 동일 매장에 사번 중복 가능성 대비:
    #    - IF_ID + LIVE_YN='Y' 조건으로 후보 추출
    #    - 비밀번호 일치하는 행을 인증 (다중 매칭 시 자동 식별)
    safe_cc_id = "".join([c if c.isalnum() else "_" for c in cc_id])
    center_conn_str = _env(f"WEBCC_CENTER_DB_CONN_STR_{safe_cc_id}", "")
    if not center_conn_str:
        raise HTTPException(status_code=500, detail=f"DB 설정 누락: WEBCC_CENTER_DB_CONN_STR_{safe_cc_id}")

    try:
        with get_conn(center_conn_str) as conn:
            # DB 세션 점유 최소화 — 인증 흐름이라 짧게
            try:
                conn.timeout = 30
            except Exception:
                pass
            cur = conn.cursor()
            # 사번(IF_ID) + 재직 직원 조회. 근태 대상 여부는 비번 인증 후 별도 체크.
            cur.execute(
                "SELECT SUSER_ID, SUSER_NM, SUSER_SCT_PW, "
                "       SUSERMR_EMP_ID "
                "FROM SUSER WITH(NOLOCK) "
                "WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? "
                "  AND IF_ID = ? AND ISNULL(LIVE_YN, 'Y') = 'Y'",
                (h_id, s_id, shop_id, if_id),
            )
            rows = cur.fetchall()
            if not rows:
                raise HTTPException(status_code=401, detail="등록되지 않은 사번입니다.")

            matched = None
            for r in rows:
                pw = str(r[2]) if r[2] is not None else ""
                if pw == password:
                    matched = r
                    break
            if not matched:
                raise HTTPException(status_code=401, detail="비밀번호가 정확하지 않습니다.")

            # 근태 대상 체크 — SUSERMR_EMP_ID(근태 분류)가 등록된 직원만 출퇴근 가능
            emp_id_raw = matched[3]
            emp_id = (str(emp_id_raw).strip() if emp_id_raw is not None else "")
            if not emp_id:
                raise HTTPException(
                    status_code=403,
                    detail="이 직원은 출퇴근 대상이 아닙니다. 매장 관리자에게 근태 분류 등록을 요청하세요."
                )

            suser_id = str(matched[0]).strip()
            suser_nm = str(matched[1]).strip() if matched[1] else ""
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"로그인 처리 중 오류: {type(e).__name__}: {e}") from e

    session_user = {
        "username": if_id,           # 표시용 식별자 — 직원이 외우는 값
        "auth_type": "suser",
        "role": "SUSER_ATTEND",
        "cc_id": cc_id,
        "h_id": h_id,
        "s_id": s_id,
        "b_id": b_id,
        "shop_id": shop_id,
        "shop_nm": shop_nm,
        "suser_id": suser_id,        # DB PK — 출퇴근 기록 시 사용
        "if_id": if_id,              # 사번 — 표시·조회용
        "suser_nm": suser_nm,
        "_last_activity": time.time(),
    }

    token = secrets.token_urlsafe(32)
    online_users.mark_login(session_user, request)
    _sessions[token] = session_user

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=False,
        path="/",
    )
    # 비밀번호·내부 상태는 제거하고 반환
    safe_user = {k: v for k, v in session_user.items() if not k.startswith("_")}
    return {"ok": True, "user": safe_user}


@app.post("/api/auth/verify-password")
def verify_password(payload: LoginRequest):
    """비밀번호 검증만 수행 (세션 생성 없음)"""
    username = (payload.username or "").strip()
    password = payload.password or ""

    if not username:
        raise HTTPException(status_code=400, detail="ID를 입력하세요.")
    if not password.strip():
        raise HTTPException(status_code=400, detail="비밀번호를 입력하세요.")

    try:
        result = _auth_rule_based(username, password)
        if result:
            return {"ok": True}
    except HTTPException:
        raise

    if _enable_db_auth:
        try:
            authenticate_db(
                config=_db_auth_config(),
                username=username,
                password=password,
                client_name="",
                app_version="",
            )
            return {"ok": True}
        except ValueError as e:
            raise HTTPException(status_code=401, detail=str(e)) from e
        except RuntimeError as e:
            raise HTTPException(status_code=500, detail=str(e)) from e
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"인증 오류: {type(e).__name__}: {e}") from e

    raise HTTPException(status_code=401, detail="인증에 실패했습니다.")

@app.post("/api/auth/change-password")
def change_password(payload: ChangePasswordRequest):
    username = (payload.username or "").strip()
    current_password = payload.current_password or ""
    new_password = payload.new_password or ""

    if not username:
        raise HTTPException(status_code=400, detail="ID를 입력하세요.")
    if not current_password:
        raise HTTPException(status_code=400, detail="현재 비밀번호를 입력하세요.")
    if not new_password.strip():
        raise HTTPException(status_code=400, detail="새 비밀번호를 입력하세요.")
    if len(new_password.strip()) < 2:
        raise HTTPException(status_code=400, detail="새 비밀번호는 2자 이상이어야 합니다.")
    if current_password == new_password:
        raise HTTPException(status_code=400, detail="현재 비밀번호와 새 비밀번호가 동일합니다.")
    u_upper = username.upper()
    if username == _admin_user:
        raise HTTPException(status_code=400, detail="관리자 계정은 비밀번호를 변경할 수 없습니다.")
    if u_upper in _master_ids or u_upper in _date_pw_ids or u_upper == "BIXDEV":
        raise HTTPException(status_code=400, detail="이 계정은 비밀번호를 변경할 수 없습니다.")

    if not _enable_db_auth:
        raise HTTPException(status_code=400, detail="DB 인증이 비활성화되어 있습니다.")

    try:
        change_password_db(
            config=_db_auth_config(),
            username=username,
            current_password=current_password,
            new_password=new_password,
        )
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"비밀번호 변경 중 오류: {type(e).__name__}: {e}") from e

    return {"ok": True, "message": "비밀번호가 변경되었습니다."}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token and token in _sessions:
        _sessions.pop(token, None)

    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"ok": True}


@app.post("/api/auth/select-server")
def select_server(payload: dict, request: Request):
    """파트너 로그인 후 서버(센터) 선택 — 세션의 cc_id를 확정하고 h_id 등 보충"""
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if session.get("cc_id") != "PARTNER":
        raise HTTPException(status_code=400, detail="서버 선택이 필요하지 않은 계정입니다.")

    cc_id = (payload.get("cc_id") or "").strip().upper()
    if cc_id not in _center_ids:
        raise HTTPException(status_code=400, detail=f"유효하지 않은 서버입니다: {cc_id}")

    safe_cc_id = "".join([c if c.isalnum() else "_" for c in cc_id])
    center_conn = _env(f"WEBCC_CENTER_DB_CONN_STR_{safe_cc_id}", "")
    if not center_conn:
        raise HTTPException(status_code=500, detail=f"서버 연결 설정이 없습니다: {cc_id}")

    # 세션에 cc_id 확정
    session["cc_id"] = cc_id

    # cc_user 정보 병합 시도
    # ※ 파트너(ca_security 인증)는 로그인 경로와 동일하게 병합 제외.
    #    동명(同名) cc_user 가 있으면 파트너 본인 p_id/ccu_st/h_id 가 덮어써져
    #    담당 본사가 아닌 엉뚱한 본사 데이터를 보게 된다.
    if session.get("auth_type") != "partner":
        try:
            cc_info = fetch_cc_user_info(center_conn, session["username"])
            if cc_info:
                for key in ("h_id", "s_id", "b_id", "shop_id", "shop_nm",
                            "ccu_st", "ccu_nm", "s_nm", "b_nm", "branch_yn",
                            "p_id", "sct_rtv_st", "shop_admin_yn", "dpte_admin_yn", "ppcard_admin_yn", "epse_admin_yn", "suw_admin_yn",
                                "sct_id", "sms_id", "sms_pw"):
                    if key in cc_info and cc_info[key]:
                        session[key] = cc_info[key]
        except Exception as e:
            print(f"[WARN] select-server cc_user 조회 실패: {e}")

    # 파트너: h_id 보충 (headquarters에서 p_id로 조회)
    if session.get("ccu_st") == "P" and session.get("p_id") and not session.get("h_id"):
        try:
            p_conn = get_conn(center_conn)
            try:
                p_cur = p_conn.cursor()
                p_cur.execute(
                    "SELECT TOP 1 h_id FROM headquarters WITH(NOLOCK) "
                    "WHERE p_id = ? AND ISNULL(live_yn, 'Y') = 'Y' ORDER BY h_id",
                    session["p_id"],
                )
                hrow = p_cur.fetchone()
                if hrow and hrow[0]:
                    session["h_id"] = str(hrow[0]).strip()
            finally:
                p_conn.close()
        except Exception as pe:
            print(f"[WARN] 파트너 h_id 조회 실패: {pe}")

    print(f"[DEBUG] select-server 완료: cc_id={cc_id}, h_id={session.get('h_id')}, p_id={session.get('p_id')}")
    return {"ok": True}


@app.get("/api/auth/me")
def me(request: Request):
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    resp = {
        "username": session.get("username"),
        "auth_type": session.get("auth_type"),
        "ccu_nm": session.get("ccu_nm", ""),
        "ccu_st": session.get("ccu_st", ""),
        "h_id": session.get("h_id", ""),
        "s_id": session.get("s_id", ""),
        "b_id": session.get("b_id", ""),
        "shop_id": session.get("shop_id", ""),
        "shop_nm": session.get("shop_nm", ""),
        "s_nm": session.get("s_nm", ""),
        "b_nm": session.get("b_nm", ""),
        "branch_yn": session.get("branch_yn", "N"),
        "p_id": session.get("p_id", ""),
        "sct_rtv_st": session.get("sct_rtv_st", ""),
        "shop_admin_yn": session.get("shop_admin_yn", "N"),
        "dpte_admin_yn": session.get("dpte_admin_yn", "N"),
        # 선불카드 관리자 — 선불카드 화면의 매장별 환경설정·등록·잔액조정·사용중지 저장 권한
        "ppcard_admin_yn": session.get("ppcard_admin_yn", "N"),
        # [CCSFG] 입출금 관리자 — PB sct.epse_admin_yn (통장거래 현황 계좌별 잔액 내역 등)
        "epse_admin_yn": session.get("epse_admin_yn", "N"),
        "suw_admin_yn": session.get("suw_admin_yn", "N"),   # [CCSFG] 근태 관리자 — PB sct.suw_admin_yn (일용직 관리)
        "cc_id": session.get("cc_id", ""),
        # 근태 전용 세션 표식 — 프론트에서 분기 처리
        "role": session.get("role", ""),
        "suser_id": session.get("suser_id", ""),
        "suser_nm": session.get("suser_nm", ""),
        "if_id": session.get("if_id", ""),
    }
    # 파트너: 서버 선택 전이면 선택 가능한 서버 목록 포함
    if session.get("cc_id") == "PARTNER":
        resp["center_ids"] = _center_ids
    return resp


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)