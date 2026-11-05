"""
stt_bsn_mst_router.py  –  마감 매출 분석 API 라우터

PB 원본: w_stt_bsn_mst (ERP 전송 기능 제거)
- 조회 + 엑셀 일괄 등록(INSERT) + 선택 행 삭제(DELETE — 그날 매출 원장·마감 집계 전체)
- 등록/삭제는 대리점 이상 권한(CC마스터 / 관리자 A / 대리점·파트너 P)만 허용
- DB 쿼리는 stt_bsn_mst_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from business.stt_bsn_mst_db import (
    fetch_stt_bsn_mst,
    validate_excel_rows,
    bulk_insert_stt_bsn_mst,
    bulk_delete_stt_bsn_mst,
)

router = APIRouter(prefix="/api", tags=["stt_bsn_mst"])

# CC 마스터/관리자 계정(ccu_st 없이 auth_type만 보유)
from common_db import CC_AUTH_TYPES as _CC_MASTER  # [CCSFG] CC 계정 종류 공통 (common_db)

# 마감 매출 등록·삭제 허용 권한 (대리점 이상)
#   A = 관리자 / P = 대리점(파트너)
_MANAGE_ST = ("A", "P")


def _get_session(request: Request) -> dict:
    """세션 조회 (순환 참조 방지를 위해 함수 내부 import)"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    return _get_session(request).get("username", "")


def _require_manage(request: Request) -> dict:
    """등록·삭제 권한 검사 – 대리점 이상만 통과. 프론트 탭 숨김의 이중 방어."""
    session = _get_session(request)
    if session.get("auth_type") in _CC_MASTER:
        return session
    if session.get("ccu_st") in _MANAGE_ST:
        return session
    raise HTTPException(
        status_code=403,
        detail="마감 매출 등록·삭제는 대리점 이상 권한에서만 가능합니다.",
    )


def _check_hq_scope(conn: pyodbc.Connection, session: dict, h_id: str):
    """대리점(P) 계정은 담당 본사만 다룰 수 있도록 제한 (파라미터 조작 방지).

    CC마스터와 관리자(A)는 전체 본사를 다루므로 검사 대상이 아니다
    (common_shop_db.fetch_headquarters 의 본사 드롭다운 범위와 동일).
    """
    if session.get("ccu_st") != "P":
        return

    p_id = (session.get("p_id") or "").strip()
    if not p_id:
        raise HTTPException(status_code=403, detail="대리점 정보가 없습니다.")
    cur = conn.cursor()
    cur.execute(
        "SELECT TOP 1 1 FROM HEADQUARTERS WITH(NOLOCK) WHERE H_ID = ? AND P_ID = ?",
        h_id, p_id,
    )
    if cur.fetchone() is None:
        raise HTTPException(status_code=403, detail="담당 본사가 아닙니다.")


@router.get("/stt-bsn-mst")
def get_stt_bsn_mst(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query("", description="브랜드 ID (빈값=전체)"),
    b_id: str = Query("", description="지사 ID (빈값=전체)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt: str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt: str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """마감 매출 분석 조회"""
    _get_username(request)  # 인증 확인

    try:
        return fetch_stt_bsn_mst(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"마감 매출 조회 오류: {e}",
        ) from e


# ── 엑셀 미리보기 검증 (매장 존재 여부 + 기존 등록 여부) ──
class ExcelKey(BaseModel):
    shop_id: str = ""
    bsn_dt: str = ""


class ExcelValidateBody(BaseModel):
    h_id: str
    s_id: str
    keys: list[ExcelKey] = []


@router.post("/stt-bsn-mst/excel-validate")
def post_excel_validate(
    body: ExcelValidateBody,
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """엑셀 업로드 직후 검증용 – 브랜드 매장 목록과 이미 등록된 (매장, 일자) 반환"""
    session = _require_manage(request)
    if not body.h_id or not body.s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        _check_hq_scope(conn, session, body.h_id)
        keys = [{"shop_id": k.shop_id, "bsn_dt": k.bsn_dt} for k in body.keys]
        return validate_excel_rows(conn, body.h_id, body.s_id, keys)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"검증 오류: {e}") from e


# ── 엑셀 일괄 등록 ──
class ExcelInsertBody(BaseModel):
    h_id: str
    s_id: str
    rows: list[dict] = []


@router.post("/stt-bsn-mst/excel-insert")
def post_excel_insert(
    body: ExcelInsertBody,
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """마감 매출 엑셀 일괄 등록 (STT_BSN_MST INSERT 전용)"""
    session = _require_manage(request)
    if not body.h_id or not body.s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not body.rows:
        raise HTTPException(status_code=400, detail="등록할 데이터가 없습니다.")
    try:
        _check_hq_scope(conn, session, body.h_id)
        username = session.get("username", "")
        return bulk_insert_stt_bsn_mst(conn, body.h_id, body.s_id, body.rows, username)
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"등록 오류: {e}") from e


# ── 선택 행 삭제 ──
class DeleteKey(BaseModel):
    s_id: str = ""
    shop_id: str = ""
    bsn_dt: str = ""


class DeleteBody(BaseModel):
    h_id: str
    s_id: str = ""
    keys: list[DeleteKey] = []


@router.post("/stt-bsn-mst/delete")
def post_delete(
    body: DeleteBody,
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """조회 그리드에서 선택한 (매장, 일자)의 마감 매출 + 그날 매출 원장·마감 집계 전체 삭제"""
    session = _require_manage(request)
    if not body.h_id:
        raise HTTPException(status_code=400, detail="본사 정보가 없습니다.")
    if not body.keys:
        raise HTTPException(status_code=400, detail="삭제할 자료를 선택하세요.")
    try:
        _check_hq_scope(conn, session, body.h_id)
        keys = [{"s_id": k.s_id, "shop_id": k.shop_id, "bsn_dt": k.bsn_dt} for k in body.keys]
        return bulk_delete_stt_bsn_mst(conn, body.h_id, keys, body.s_id,
                                       username=session.get("username", ""))
    except HTTPException:
        raise
    except ValueError as e:   # 삭제 기간 초과
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
