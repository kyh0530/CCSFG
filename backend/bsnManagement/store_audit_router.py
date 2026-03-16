"""
store_audit_router.py – Store Audit 체크리스트 분석 라우터
- 인증: _get_username (main._get_current_session)
- 파라미터: Query()로 명시
- def 사용 (async 금지)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from bsnManagement.store_audit_db import (
    fetch_audit_summary,
    fetch_audit_by_shop,
    fetch_audit_by_category,
    fetch_audit_fail_ranking,
    fetch_checklist,
    fetch_audit_entries,
    save_audit_entries,
    _resolve_audit_keys,
)
import logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/audit", tags=["Store Audit"])


# ── 인증 헬퍼 ──
def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ──────────────────────────────────────────────
# 분석 리포트: KPI 요약
# ──────────────────────────────────────────────
@router.get("/report/summary")
def get_audit_summary(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    sa_st:   str = Query("D",   description="점검유형 D/W/M"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """KPI 요약: 합격률, 점검완료 매장수, 불합격수, 취약항목"""
    _get_username(request)
    try:
        return fetch_audit_summary(conn, h_id, s_id, shop_id, sa_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"KPI 요약 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 분석 리포트: 매장별 합격률
# ──────────────────────────────────────────────
@router.get("/report/by-shop")
def get_audit_by_shop(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    sa_st:   str = Query("D",   description="점검유형 D/W/M"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장별 점검 현황 (차트 + 그리드)"""
    _get_username(request)
    try:
        return fetch_audit_by_shop(conn, h_id, s_id, shop_id, sa_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 분석 리포트: 카테고리별 합격률 추이
# ──────────────────────────────────────────────
@router.get("/report/by-category")
def get_audit_by_category(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    sa_st:   str = Query("D",   description="점검유형 D/W/M"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """카테고리(대분류)별 주간 합격률 히트맵"""
    _get_username(request)
    try:
        return fetch_audit_by_category(conn, h_id, s_id, shop_id, sa_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카테고리별 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 분석 리포트: 항목별 불합격 순위
# ──────────────────────────────────────────────
@router.get("/report/fail-ranking")
def get_audit_fail_ranking(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    sa_st:   str = Query("D",   description="점검유형 D/W/M"),
    fm_dt:   str = Query(..., description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="종료일 YYYY-MM-DD"),
    top_n:   int = Query(10, description="상위 N개"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """불합격률 높은 항목 TOP N"""
    _get_username(request)
    try:
        return fetch_audit_fail_ranking(conn, h_id, s_id, shop_id, sa_st, fm_dt, to_dt, top_n)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"불합격 순위 조회 오류: {e}") from e


# ══════════════════════════════════════════════
# 모바일 점검 작성용 API
# ══════════════════════════════════════════════

@router.get("/checklist")
def get_checklist(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    sa_st:   str = Query("D", description="점검유형 T/D/W/M"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """점검유형별 체크항목 목록 조회 (대분류>소분류>항목 트리)"""
    _get_username(request)
    try:
        audit_h, audit_s = _resolve_audit_keys(conn, h_id, s_id, sa_st)
        logger.info(f"[checklist] 요청: h_id={h_id}, s_id={s_id}, sa_st={sa_st} → resolve: h_id={audit_h}, s_id={audit_s}")
        result = fetch_checklist(conn, h_id, s_id, shop_id, sa_st)
        logger.info(f"[checklist] 결과: {len(result)}건")
        return result
    except Exception as e:
        logger.error(f"[checklist] 오류: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"체크리스트 조회 오류: {e}") from e


@router.get("/result")
def get_audit_result(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    sa_st:   str = Query("D", description="점검유형 D/W/M"),
    sae_dt:  str = Query(..., description="점검일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """기존 점검 결과 조회 (수정모드 진입용)"""
    _get_username(request)
    try:
        return fetch_audit_entries(conn, h_id, s_id, shop_id, sa_st, sae_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"점검결과 조회 오류: {e}") from e


@router.post("/save")
def post_audit_save(
    request: Request,
    body: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """
    점검 결과 저장
    body: { h_id, s_id, shop_id, sa_st, sae_dt, sae_no, items: [{sa_no, live_yn}, ...] }
    """
    username = _get_username(request)
    try:
        h_id = body['h_id']
        s_id = body['s_id']
        shop_id = body['shop_id']
        sa_st = body['sa_st']
        sae_dt = body['sae_dt']
        sae_no = body['sae_no']
        items = body.get('items', [])
        ccu_id = body.get('ccu_id', username)

        if not items:
            raise HTTPException(status_code=400, detail="저장할 항목이 없습니다.")

        saved = save_audit_entries(
            conn, h_id, s_id, shop_id, sa_st, sae_dt, sae_no,
            ccu_id, username, items,
        )
        return {"saved": saved, "message": f"{saved}건 저장 완료"}
    except KeyError as e:
        raise HTTPException(status_code=400, detail=f"필수 파라미터 누락: {e}") from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"점검 저장 오류: {e}") from e
