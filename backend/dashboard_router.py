"""
dashboard_router.py  –  대시보드 API 라우터

[최적화]
  1. HQ 대시보드 2단계 API (summary 먼저 / charts 병렬)
  2. ★ TTL 캐시 추가 (CACHE_TTL = 300초 = 5분)
     - 같은 (h_id, s_id, bsn_dt) 조합은 5분 내 재조회 시 DB 호출 없이 캐시 반환
     - bsn_dt가 오늘 날짜인 경우는 TTL을 60초로 단축 (실시간성 유지)
  3. ★ /shop 엔드포인트도 4개 쿼리를 ThreadPoolExecutor로 병렬화
  4. pyodbc 스레드 비안전 문제 → 각 스레드에서 별도 연결(get_pool_conn) 사용
"""

import time
import pyodbc
import threading
from datetime import date
from concurrent.futures import ThreadPoolExecutor, as_completed
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db, get_pool_conn
from dashboard_db import (
    fetch_dash_today_summary,
    fetch_dash_hourly,
    fetch_dash_weekly,
    fetch_dash_top_products,
    fetch_dash_today_summary_live,
    fetch_dash_hourly_live,
    fetch_dash_top_products_live,
    fetch_dash_hq_summary,
    fetch_dash_hq_shop_rank,
    fetch_dash_hq_monthly,
    fetch_dash_hq_branch_compare,
    fetch_dash_hq_payment_mix,
    fetch_dash_hq_shop_delta,
    fetch_dash_hq_open_status,
)

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


# ──────────────────────────────────────────────
# ★ 간단한 TTL 인메모리 캐시
# ──────────────────────────────────────────────

_cache: dict = {}
_cache_lock = threading.Lock()

# 과거 날짜: 5분 캐시 (데이터 변경 없음)
CACHE_TTL_PAST = 300
# 오늘 날짜: 1분 캐시 (실시간성 유지)
CACHE_TTL_TODAY = 60


def _get_ttl(bsn_dt: str) -> int:
    """오늘 날짜면 60초, 과거면 300초"""
    today = date.today().strftime("%Y-%m-%d")
    return CACHE_TTL_TODAY if bsn_dt == today else CACHE_TTL_PAST


def _cache_get(key: str):
    """캐시 조회. 만료되었으면 None 반환"""
    with _cache_lock:
        item = _cache.get(key)
        if item and time.time() - item["ts"] < item["ttl"]:
            return item["data"]
        # 만료 항목 제거
        if item:
            del _cache[key]
        return None


def _cache_set(key: str, data, ttl: int):
    """캐시 저장"""
    with _cache_lock:
        _cache[key] = {"data": data, "ts": time.time(), "ttl": ttl}
        # 캐시가 너무 커지지 않도록 100개 초과 시 오래된 항목 정리
        if len(_cache) > 100:
            now = time.time()
            expired = [k for k, v in _cache.items() if now - v["ts"] >= v["ttl"]]
            for k in expired:
                del _cache[k]


# ──────────────────────────────────────────────
# 세션 헬퍼
# ──────────────────────────────────────────────

def _require_session(request: Request) -> dict:
    from main import _get_current_session as get_sess
    session = get_sess(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인 필요")
    return session


def _run_with_pool(cc_id: str, func, *args):
    """
    풀에서 연결을 빌려 함수를 실행하고 반납한다.
    ThreadPoolExecutor 내부에서 사용 (pyodbc는 스레드 비안전)
    cc_id를 넘겨야 해당 센터 DB 풀을 사용한다.
    """
    with get_pool_conn(cc_id) as conn:
        return func(conn, *args)


def _pick_compare(session: dict):
    """
    세 번째 파이 패널(비교 차트)의 모드와 조회 함수를 결정한다.
      - s_id 없음(본사 전체)              → 브랜드별 비교 (brand)
      - s_id 있음 + 지사 사용(branch_yn=Y) → 지사별 비교 (branch)
      - s_id 있음 + 지사 미사용            → 결제수단 비중 (payment)
    반환: (mode, fetch_func)
    """
    s_id = session.get("s_id", "")
    branch_yn = session.get("branch_yn", "N")
    if s_id and branch_yn != "Y":
        return "payment", fetch_dash_hq_payment_mix
    return ("brand" if not s_id else "branch"), fetch_dash_hq_branch_compare


# ──────────────────────────────────────────────
# 매장 대시보드
# ★ [최적화] 4개 쿼리를 병렬 실행 + 캐시 적용
# ──────────────────────────────────────────────

@router.get("/shop")
def get_shop_dashboard(
    request: Request,
    bsn_dt: str = Query(default="", description="기준일 YYYY-MM-DD"),
    live: int = Query(default=0, description="1=당일 실시간(원장 bsn_mst 집계). 오늘 날짜가 아니면 무시됨"),
):
    """
    매장 대시보드 – 4개 데이터 세트를 병렬 조회하여 반환
    ★ Depends(get_db) 제거 → 각 스레드에서 별도 연결 사용 (병렬 쿼리 대응)
    ★ live=1 + bsn_dt=오늘 → 마감 전 원장(bsn_mst/bsn_gd) 실시간 집계 (모바일 전용, PC는 미사용)
    """
    session = _require_session(request)

    h_id    = session.get("h_id", "")
    s_id    = session.get("s_id", "")
    shop_id = session.get("shop_id", "")

    if not h_id or not s_id or not shop_id:
        username = session.get("username", "")
        cc_id = session.get("cc_id", "")
        raise HTTPException(
            status_code=400,
            detail=f"매장 정보(h_id/s_id/shop_id)가 없습니다. cc_user 테이블에 '{username}' 등록 여부 및 .env의 WEBCC_CENTER_DB_CONN_STR_{cc_id} 설정을 확인하세요."
        )

    if not bsn_dt:
        bsn_dt = date.today().strftime("%Y-%m-%d")

    is_live = bool(live) and bsn_dt == date.today().strftime("%Y-%m-%d")

    # ── 캐시 확인 (실시간 모드는 수동 새로고침이 항상 최신값을 받아야 하므로 캐시 미사용) ──
    cache_key = f"shop:{h_id}:{s_id}:{shop_id}:{bsn_dt}:{'live' if is_live else 'close'}"
    if not is_live:
        cached = _cache_get(cache_key)
        if cached:
            return cached

    try:
        cc_id = session.get("cc_id", "")
        if is_live:
            from datetime import timedelta
            yest_dt = (date.today() - timedelta(days=1)).strftime("%Y-%m-%d")
            with ThreadPoolExecutor(max_workers=4) as pool:
                f_summary  = pool.submit(_run_with_pool, cc_id, fetch_dash_today_summary_live,
                                         h_id, s_id, shop_id, bsn_dt)
                f_hourly   = pool.submit(_run_with_pool, cc_id, fetch_dash_hourly_live,
                                         h_id, s_id, shop_id, bsn_dt)
                f_weekly   = pool.submit(_run_with_pool, cc_id, fetch_dash_weekly,
                                         h_id, s_id, shop_id, yest_dt, 6)
                f_products = pool.submit(_run_with_pool, cc_id, fetch_dash_top_products_live,
                                         h_id, s_id, shop_id, bsn_dt)

            summary = f_summary.result()
            weekly = f_weekly.result()
            weekly.append({"bsn_dt": bsn_dt, "amt": summary.get("today_amt", 0),
                            "cnt": summary.get("today_cnt", 0)})

            result = {
                "bsn_dt":       bsn_dt,
                "summary":      summary,
                "hourly":       f_hourly.result(),
                "weekly":       weekly,
                "top_products": f_products.result(),
            }
        else:
            # ★ 4개 쿼리를 동시에 실행 (기존 직렬 → 병렬)
            with ThreadPoolExecutor(max_workers=4) as pool:
                f_summary  = pool.submit(_run_with_pool, cc_id, fetch_dash_today_summary,
                                         h_id, s_id, shop_id, bsn_dt)
                f_hourly   = pool.submit(_run_with_pool, cc_id, fetch_dash_hourly,
                                         h_id, s_id, shop_id, bsn_dt)
                f_weekly   = pool.submit(_run_with_pool, cc_id, fetch_dash_weekly,
                                         h_id, s_id, shop_id, bsn_dt)
                f_products = pool.submit(_run_with_pool, cc_id, fetch_dash_top_products,
                                         h_id, s_id, shop_id, bsn_dt)

            result = {
                "bsn_dt":       bsn_dt,
                "summary":      f_summary.result(),
                "hourly":       f_hourly.result(),
                "weekly":       f_weekly.result(),
                "top_products": f_products.result(),
            }

            _cache_set(cache_key, result, _get_ttl(bsn_dt))

        return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"대시보드 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 본사 대시보드 – 1단계: 요약 카드 (빠른 응답)
# ★ [최적화] 캐시 적용
# ──────────────────────────────────────────────

@router.get("/hq/summary")
def get_hq_summary(
    request: Request,
    bsn_dt: str = Query(default="", description="기준일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """
    [1단계] 요약 카드 데이터 – 1회 쿼리로 빠르게 응답
    프론트에서 먼저 호출하여 카드를 즉시 렌더링
    """
    session = _require_session(request)
    h_id = session.get("h_id", "")
    s_id = session.get("s_id", "")

    if not h_id:
        # 세션에 h_id가 없는 경우: cc_user 테이블에 해당 사용자 정보가 없거나
        # .env의 WEBCC_CENTER_DB_CONN_STR_* 설정이 잘못된 경우
        username = session.get("username", "")
        cc_id = session.get("cc_id", "")
        raise HTTPException(
            status_code=400,
            detail=f"본사 정보(h_id)가 없습니다. cc_user 테이블에 '{username}' 등록 여부 및 .env의 WEBCC_CENTER_DB_CONN_STR_{cc_id} 설정을 확인하세요."
        )
    if not bsn_dt:
        bsn_dt = date.today().strftime("%Y-%m-%d")

    # ── 캐시 확인 ──
    cache_key = f"hq_summary:{h_id}:{s_id}:{bsn_dt}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    try:
        summary = fetch_dash_hq_summary(conn, h_id, s_id, bsn_dt)
        result = {"bsn_dt": bsn_dt, "summary": summary}
        _cache_set(cache_key, result, _get_ttl(bsn_dt))
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"요약 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 본사 대시보드 – 2단계: 차트 4개 병렬 실행
# ★ [최적화] 캐시 적용
# ──────────────────────────────────────────────

@router.get("/hq/charts")
def get_hq_charts(
    request: Request,
    bsn_dt: str = Query(default="", description="기준일 YYYY-MM-DD"),
):
    """
    [2단계] 차트 데이터 4개를 병렬 실행하여 반환
    각 스레드에서 별도 DB 연결을 생성하므로 Depends(get_db) 불필요
    """
    session = _require_session(request)
    h_id = session.get("h_id", "")
    s_id = session.get("s_id", "")

    if not h_id:
        username = session.get("username", "")
        cc_id = session.get("cc_id", "")
        raise HTTPException(
            status_code=400,
            detail=f"본사 정보(h_id)가 없습니다. cc_user 테이블에 '{username}' 등록 여부 및 .env의 WEBCC_CENTER_DB_CONN_STR_{cc_id} 설정을 확인하세요."
        )
    if not bsn_dt:
        bsn_dt = date.today().strftime("%Y-%m-%d")

    # ── 캐시 확인 ──
    cache_key = f"hq_charts:{h_id}:{s_id}:{bsn_dt}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    cc_id = session.get("cc_id", "")
    cmp_mode, cmp_fetch = _pick_compare(session)
    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            f_rank    = pool.submit(_run_with_pool, cc_id, fetch_dash_hq_shop_rank,  h_id, s_id, bsn_dt)
            f_monthly = pool.submit(_run_with_pool, cc_id, fetch_dash_hq_monthly,    h_id, s_id, bsn_dt)
            f_cmp     = pool.submit(_run_with_pool, cc_id, cmp_fetch,                h_id, s_id, bsn_dt)
            f_delta   = pool.submit(_run_with_pool, cc_id, fetch_dash_hq_shop_delta, h_id, s_id, bsn_dt)

        result = {
            "shop_rank": f_rank.result(),
            "monthly":   f_monthly.result(),
            "branch":    {"mode": cmp_mode, "rows": f_cmp.result()},
            "delta":     f_delta.result(),
        }

        _cache_set(cache_key, result, _get_ttl(bsn_dt))
        return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"차트 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 본사 대시보드 – 매장 개점 현황 (항상 당일 기준)
#   상단 날짜 선택과 무관하게 "오늘" 만 조회한다.
#   → 차트 API와 분리하여 날짜를 바꿔도 재조회되지 않게 한다.
# ──────────────────────────────────────────────

@router.get("/hq/open-status")
def get_hq_open_status(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """당일 매장 개점 현황 (요약 + 매장 목록, 개점/마감 시간 포함)"""
    session = _require_session(request)
    h_id = session.get("h_id", "")
    s_id = session.get("s_id", "")

    if not h_id:
        username = session.get("username", "")
        cc_id = session.get("cc_id", "")
        raise HTTPException(
            status_code=400,
            detail=f"본사 정보(h_id)가 없습니다. cc_user 테이블에 '{username}' 등록 여부 및 .env의 WEBCC_CENTER_DB_CONN_STR_{cc_id} 설정을 확인하세요."
        )

    bsn_dt = date.today().strftime("%Y-%m-%d")   # ★ 항상 당일

    cache_key = f"hq_open:{h_id}:{s_id}:{bsn_dt}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    try:
        result = fetch_dash_hq_open_status(conn, h_id, s_id, bsn_dt)
        result["bsn_dt"] = bsn_dt
        _cache_set(cache_key, result, CACHE_TTL_TODAY)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"개점 현황 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 기존 /hq 엔드포인트 (하위호환)
# ★ [최적화] 캐시 적용
# ──────────────────────────────────────────────

@router.get("/hq")
def get_hq_dashboard(
    request: Request,
    bsn_dt: str = Query(default="", description="기준일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """기존 호환용 – summary는 전달받은 conn으로, 차트 4개는 병렬로 실행"""
    session = _require_session(request)
    h_id = session.get("h_id", "")
    s_id = session.get("s_id", "")

    if not h_id:
        username = session.get("username", "")
        cc_id = session.get("cc_id", "")
        raise HTTPException(
            status_code=400,
            detail=f"본사 정보(h_id)가 없습니다. cc_user 테이블에 '{username}' 등록 여부 및 .env의 WEBCC_CENTER_DB_CONN_STR_{cc_id} 설정을 확인하세요."
        )
    if not bsn_dt:
        bsn_dt = date.today().strftime("%Y-%m-%d")

    # ── 캐시 확인 ──
    cache_key = f"hq_full:{h_id}:{s_id}:{bsn_dt}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    cc_id = session.get("cc_id", "")
    cmp_mode, cmp_fetch = _pick_compare(session)
    try:
        summary = fetch_dash_hq_summary(conn, h_id, s_id, bsn_dt)

        with ThreadPoolExecutor(max_workers=4) as pool:
            f_rank    = pool.submit(_run_with_pool, cc_id, fetch_dash_hq_shop_rank,  h_id, s_id, bsn_dt)
            f_monthly = pool.submit(_run_with_pool, cc_id, fetch_dash_hq_monthly,    h_id, s_id, bsn_dt)
            f_cmp     = pool.submit(_run_with_pool, cc_id, cmp_fetch,                h_id, s_id, bsn_dt)
            f_delta   = pool.submit(_run_with_pool, cc_id, fetch_dash_hq_shop_delta, h_id, s_id, bsn_dt)

        result = {
            "bsn_dt":    bsn_dt,
            "summary":   summary,
            "shop_rank": f_rank.result(),
            "monthly":   f_monthly.result(),
            "branch":    {"mode": cmp_mode, "rows": f_cmp.result()},
            "delta":     f_delta.result(),
        }

        _cache_set(cache_key, result, _get_ttl(bsn_dt))
        return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"본사 대시보드 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 캐시 수동 초기화 (필요 시 관리자용)
# ──────────────────────────────────────────────

@router.delete("/cache")
def clear_dashboard_cache(request: Request):
    """대시보드 캐시 전체 초기화 (날짜 변경 직후 등 수동 갱신 필요 시)"""
    _require_session(request)
    with _cache_lock:
        count = len(_cache)
        _cache.clear()
    return {"ok": True, "cleared": count}
