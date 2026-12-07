"""
menu_router.py  –  메뉴 관련 API 라우터 (개정본)
- Depends 임포트 추가 및 문법 오류 수정
"""

import os
# 핵심: Depends를 fastapi 패키지에서 가져와야 합니다.
from fastapi import APIRouter, HTTPException, Depends, Request, Body
from common_db import get_db
from menu_db import (fetch_menus, fetch_favorites, fetch_file_save_perm, toggle_favorite, update_favorite_order,
                     menu_template_h_id, MENU_TEMPLATE_S_ID)

router = APIRouter(prefix="/api/menu", tags=["menu"])

@router.get("")
def get_menu(request: Request, platform: str = "P", ccu_st: str = "", db = Depends(get_db)):
    """
    좌측 메뉴 트리 조회 API
    - platform: 'P'=PC, 'M'=모바일 (프론트에서 자동 판별하여 전달)
    - ccu_st: 사용자 권한 ('S'=매장 → SHOP_RTV_YN='N' 메뉴 제외)
    - 세션에서 사용자의 본사(h_id)·기본 브랜드(s_id)를 꺼내 SUBSIDIARY 옵션 기반 필터링
    - 세션에 브랜드 정보 없으면(관리자·마스터 등) 필터 우회 → 전체 메뉴 노출
    - 업종(외식/유통) 메뉴는 접속 ID의 ccu_rtv_st(F/R/A)가 브랜드 업종보다 우선.
      미지정(빈값)이면 종전처럼 브랜드 업종 기준
    """
    platform = (platform or "P").upper()
    if platform not in ("P", "M"):
        platform = "P"

    # 세션에서 현재 사용자의 본사·기본 브랜드·화면보안 그룹 조회
    # (인증 누락 시에도 메뉴는 보여줘야 하므로 401 안 던짐)
    from main import _get_current_session
    session = _get_current_session(request) or {}
    current_h_id = (session.get("h_id") or "").strip()
    current_s_id = (session.get("s_id") or "").strip()
    current_sct_id = (session.get("sct_id") or "").strip()
    # 접속 ID 단위 업종 지정 (cc_user.ccu_rtv_st) — 'F'외식형 / 'R'유통형 / 'A'전체사용
    current_rtv_st = (session.get("sct_rtv_st") or "").strip()

    try:
        menus = fetch_menus(
            db_conn=db,
            h_id=menu_template_h_id(),   # CCSFG 메뉴 템플릿 (db_scripts/ccsfg_menu.sql)
            s_id=MENU_TEMPLATE_S_ID,
            platform=platform,
            ccu_st=ccu_st,
            current_h_id=current_h_id,
            current_s_id=current_s_id,
            sct_id=current_sct_id,
            rtv_st=current_rtv_st,
        )
        # [CCSFG 2026-12-07] 비즈니스 인사이트 — 주인 계정(CC·CCSFG·CUBE)에게만 (bi_menu.py)
        from common_db import is_cc_owner
        if platform == "P" and is_cc_owner(session):
            from bi_menu import bi_menu_tree
            menus = [m for m in menus if m.get("id") != "m_bi"] + [bi_menu_tree()]
        return menus
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"메뉴 조회 오류: {type(e).__name__}: {e}",
        ) from e


# ═══════════════════════════════════════════════════════════
#  즐겨찾기 API (사용자별 DB 저장)
# ═══════════════════════════════════════════════════════════

def _get_session_info(request: Request) -> dict:
    """세션에서 username, h_id 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return {
        "username": session.get("username", ""),
        "h_id": session.get("h_id", "ALL"),
    }


@router.get("/file-save")
def get_file_save_perm(request: Request, db=Depends(get_db)):
    """[CCSFG] 로그인 계정의 파일(엑셀) 저장 권한 — 화면은 fileSavePerm.js 가 엑셀 저장 직전에 확인"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        return fetch_file_save_perm(db, session.get("username", ""), session.get("h_id", ""), session.get("sct_id", ""))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"파일 저장 권한 조회 오류: {e}") from e


@router.get("/favorites")
def get_favorites(request: Request, db=Depends(get_db)):
    """현재 로그인 사용자의 즐겨찾기 메뉴 목록"""
    info = _get_session_info(request)
    try:
        return fetch_favorites(db, info["h_id"], info["username"])
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"즐겨찾기 조회 오류: {e}") from e


@router.post("/favorites")
def post_toggle_favorite(request: Request, menu_id: str = Body(..., embed=True), db=Depends(get_db)):
    """
    즐겨찾기 토글 (추가 ↔ 삭제)
    - Body: { "menu_id": "m_day_bsn_rtv" }
    - 반환: { "action": "added" | "removed", "menu_id": "..." }
    """
    info = _get_session_info(request)
    try:
        return toggle_favorite(db, info["h_id"], info["username"], menu_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"즐겨찾기 토글 오류: {e}") from e


@router.put("/favorites/order")
def put_favorite_order(request: Request, menu_ids: list = Body(..., embed=True), db=Depends(get_db)):
    """
    즐겨찾기 순서 일괄 변경 (드래그 후 호출)
    - Body: { "menu_ids": ["m_day_bsn_rtv", "m_stt_bsn_mst", ...] }
    """
    info = _get_session_info(request)
    try:
        return update_favorite_order(db, info["h_id"], info["username"], menu_ids)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"즐겨찾기 순서 변경 오류: {e}") from e