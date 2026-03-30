"""
배달 영수증 파싱 템플릿 API 라우터 (CUBE_ACCDT DB)
- 템플릿 CRUD (테스트 파싱 제외)
- CC 아이디 전용 기능
"""
import os
import pyodbc
from fastapi import APIRouter, HTTPException, Query, Request
from common_db import get_conn
import bm_template_config_db as tpl_db

router = APIRouter(prefix="/api/bm-template", tags=["배달 영수증 템플릿"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _auth_conn() -> pyodbc.Connection:
    """CUBE_ACCDT 연결"""
    conn_str = os.getenv("WEBCC_AUTH_DB_CONN_STR", "")
    if not conn_str:
        raise HTTPException(status_code=500, detail="AUTH DB 설정 없음")
    conn = get_conn(conn_str)
    conn.timeout = 120
    return conn


# ── 템플릿 목록 ──────────────────────────────────
@router.get("/list")
def get_template_list(request: Request):
    _get_username(request)
    conn = _auth_conn()
    try:
        return tpl_db.fetch_templates(conn)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 템플릿 상세 ──────────────────────────────────
@router.get("/detail")
def get_template_detail(
    request: Request,
    tpl_id: str = Query(..., description="템플릿 ID"),
):
    _get_username(request)
    conn = _auth_conn()
    try:
        result = tpl_db.fetch_template_detail(conn, tpl_id)
        if not result:
            raise HTTPException(status_code=404, detail="템플릿 없음")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 템플릿 저장 ──────────────────────────────────
@router.post("/save")
def save_template(request: Request, body: dict):
    username = _get_username(request)
    conn = _auth_conn()
    try:
        return tpl_db.save_template(conn, body, username)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
    finally:
        conn.close()


# ── 템플릿 삭제 ──────────────────────────────────
@router.post("/delete")
def delete_template(request: Request, body: dict):
    username = _get_username(request)
    conn = _auth_conn()
    try:
        tpl_db.delete_template(conn, body['tpl_id'], username)
        return {"result": "ok"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
    finally:
        conn.close()
