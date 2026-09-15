"""
POS 공용 마스터 - API 라우터

프린터 기종과 기능 카탈로그는 운영 중인 모든 POS 가 같은 목록을 쓴다.
매장별로 둘 이유가 없어 인증 DB에 한 벌만 두고 전 매장이 같은 것을 받아간다.

전 매장에 영향을 주므로 CC 마스터만 접근한다.
"""
from typing import Any, Dict

from fastapi import APIRouter, Body, HTTPException, Query, Request

from shop_cfg import pos_common_cret_db as db
from shop_cfg.cfg_accdt_db import accdt_conn, is_cc_master

router = APIRouter(prefix="/api/pos-common-cret", tags=["POS 공용 마스터"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _cc_only(request: Request) -> dict:
    """전 매장에 영향을 주는 화면이라 CC 마스터만 허용한다."""
    session = _session(request)
    if not is_cc_master(session):
        raise HTTPException(status_code=403, detail="POS 공용 마스터는 CC 마스터만 다룰 수 있습니다.")
    return session


@router.get("/meta")
def get_meta(request: Request):
    """그리드 컬럼 정의. 화면은 이걸 받아 표를 그린다."""
    _cc_only(request)
    try:
        return {"kinds": db.kind_meta()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/list")
def get_list(
    request: Request,
    kind: str = Query(..., description="PRINTER | COMPONENT_ENTRY"),
):
    _cc_only(request)
    conn = accdt_conn()
    try:
        return db.fetch_common(conn, kind.strip().upper())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


@router.post("/save")
def post_save(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    session = _cc_only(request)
    kind = (payload.get("kind") or "").strip().upper()
    rows = payload.get("rows")
    if not isinstance(rows, list):
        raise HTTPException(status_code=400, detail="rows 는 배열이어야 합니다.")

    conn = accdt_conn()
    try:
        return db.save_common_rows(conn, kind, rows, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
    finally:
        conn.close()


@router.post("/publish")
def post_publish(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    """배포. 전 매장이 다음 확인 때 받아간다."""
    session = _cc_only(request)
    kind = (payload.get("kind") or "").strip().upper()
    conn = accdt_conn()
    try:
        return db.publish_common_kind(conn, kind, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"배포 오류: {e}") from e
    finally:
        conn.close()
