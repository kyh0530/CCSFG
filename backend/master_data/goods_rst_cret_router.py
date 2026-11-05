"""
goods_rst_cret_router.py  –  상품 예약 등록 API  [CCSFG 2026-10-28]
PB 원본: w_goods_rst_cret / DB: goods_rst_cret_db.py
  GET  /api/goods-rst/list?h_id=&s_id=&fm_dt=&to_dt=                 예약 목록
  GET  /api/goods-rst/detail?h_id=&s_id=&rst_cret_no=&shop_id=&rbk_cret_no=   예약 정보 + 예약 상품 + 복원 데이터
  POST /api/goods-rst/save                                           예약 상품 줄 추가·수정·삭제
  POST /api/goods-rst/cancel                                         예약 취소
  POST /api/goods-rst/excel/create                                   엑셀로 새 예약 만들기 (2단계)
  POST /api/goods-rst/restore                                        고른 예약의 백업으로 상품 되돌리기 (2단계, SP)
권한: 로그인 + 계정 범위(common_db.check_session_scope) — 매장 계정은 자기 매장 줄만
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from master_data.goods_rst_cret_db import cancel, create_from_excel, fetch_detail, fetch_list, restore, save_detail

router = APIRouter(prefix="/api/goods-rst", tags=["상품 예약 등록"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _need(h_id: str, s_id: str):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")    # PB f_msg(403)
    if not s_id or s_id == "ALL":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")  # PB f_msg(402)


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID (필수)"),
             fm_dt: str = Query(..., description="예약일 시작"), to_dt: str = Query(..., description="예약일 끝"),
             conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need(h_id, s_id)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, str(session.get("shop_id") or "ALL"))
    try:
        return fetch_list(conn, h_id, s_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/detail")
def get_detail(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query("", description="브랜드 ID"),
               rst_cret_no: int = Query(..., description="예약 번호"), shop_id: str = Query("ALL", description="매장 (ALL=전체)"),
               rbk_cret_no: int = Query(0, description="복원 번호 (0=없음)"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    _need(h_id, s_id)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return fetch_detail(conn, h_id, s_id, rst_cret_no, shop_id, rbk_cret_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rst_cret_no, rows(새 줄·고친 줄), deletes(지울 줄 번호)}"""
    session = _session(request)
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    _need(h_id, s_id)
    try:
        no = int(body.get("rst_cret_no"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="예약을 고르세요.") from None
    rows, deletes = body.get("rows") or [], body.get("deletes") or []
    if not rows and not deletes:
        raise HTTPException(status_code=400, detail="저장할 자료가 없습니다.")   # PB f_msg(207)
    shops = {str(r.get("shop_id") or "").strip() or "ALL" for r in rows} or {"ALL"}
    for shop in shops:
        check_session_scope(session, h_id, s_id, shop)
    if deletes:
        check_session_scope(session, h_id, s_id, "ALL")   # 지우기는 본사·브랜드 계정만 (매장 계정은 줄 매장을 서버가 다시 읽지 않으므로)
    try:
        return save_detail(conn, h_id, s_id, no, session.get("username", ""), rows, deletes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/cancel")
def post_cancel(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rst_cret_no} — 예약 전체를 취소하므로 본사·브랜드 계정만"""
    session = _session(request)
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    _need(h_id, s_id)
    check_session_scope(session, h_id, s_id, "ALL")
    try:
        n = cancel(conn, h_id, s_id, int(body.get("rst_cret_no")), session.get("username", ""))
        return {"canceled": n}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"취소 오류: {e}") from e


@router.post("/excel/create")
def post_excel_create(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rst_dt('YYYY-MM-DD HH:MM'), rst_st('I'|'U'), rows(엑셀 줄)} — 여러 매장 예약이라 본사·브랜드 계정만"""
    session = _session(request)
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    _need(h_id, s_id)
    check_session_scope(session, h_id, s_id, "ALL")
    try:
        return create_from_excel(conn, h_id, s_id, session.get("username", ""), str(body.get("rst_dt") or ""),
                                 str(body.get("rst_st") or "").strip().upper(), body.get("rows") or [])
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/restore")
def post_restore(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """body: {h_id, s_id, rbk_cret_nos[]} — 여러 매장 상품을 되돌리므로 본사·브랜드 계정만"""
    session = _session(request)
    h_id, s_id = str(body.get("h_id") or "").strip(), str(body.get("s_id") or "").strip()
    _need(h_id, s_id)
    check_session_scope(session, h_id, s_id, "ALL")
    nos = [n for n in (body.get("rbk_cret_nos") or []) if str(n).strip().isdigit() and int(n) > 0]
    if not nos:
        raise HTTPException(status_code=400, detail="복원할 데이터를 체크하세요.")   # PB 문구
    try:
        return {"restored": restore(conn, h_id, s_id, nos)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 백업 데이터 복구에 실패하였습니다: {e}") from e
