"""
shop_info_rtv_router.py  –  매장 정보 조회 API  [CCSFG 2026-11-04]
PB 원본: w_shop_info_cret / DB·FTP: shop_info_rtv_db.py
  GET /api/shop-info/list?h_id=                                  첨부 문서가 있는 매장 (d_ftp_shop)
  GET /api/shop-info/file?h_id=&s_id=&shop_id=&no=1~5&view=     첨부파일 내려받기(view=true 면 브라우저에서 열기)
권한: 로그인 + 계정 범위(check_session_scope). PB 는 권한 검사 없이 본사 전 매장 — 웹은 매장 계정이면 자기 매장만.
"""

import ftplib
import logging
import mimetypes
from urllib.parse import quote

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from common_db import _extract_cc_id_from_request, check_session_scope, get_db, get_pool_conn
from master_data.shop_info_rtv_db import fetch_list, fetch_target, ftp_get, safe_name

router = APIRouter(prefix="/api/shop-info", tags=["매장 정보 조회"])
logger = logging.getLogger(__name__)


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _own_shop(session) -> str:
    return str(session.get("shop_id") or "") if str(session.get("ccu_st") or "") in ("S", "U") else ""


@router.get("/list")
def get_list(request: Request, h_id: str = Query(..., description="본사 ID"), conn: pyodbc.Connection = Depends(get_db)):
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    own = _own_shop(session)
    check_session_scope(session, h_id, str(session.get("s_id") or ""), own or "ALL")
    try:
        d = fetch_list(conn, h_id)
        if own:   # 매장 계정은 자기 매장만
            d["rows"] = [r for r in d["rows"] if str(r.get("shop_shop_id") or "").strip() == own]
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/file")
def get_file(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query(..., description="브랜드 ID"),
             shop_id: str = Query(..., description="매장 ID"), no: int = Query(..., ge=1, le=5, description="첨부파일 번호"),
             view: bool = Query(False, description="true = 브라우저에서 열기(미리보기)")):
    session = _session(request)
    check_session_scope(session, h_id, s_id, shop_id)
    own = _own_shop(session)
    if own and own != shop_id:
        raise HTTPException(status_code=403, detail="사용 권한이 없습니다.")
    # 예외: Depends(get_db) 대신 풀 연결을 짧게 빌린다 — FTP 받기(최대 30초) 동안 센터 DB 세션을 잡지 않게 (CLAUDE.md §0-4)
    try:
        with get_pool_conn(_extract_cc_id_from_request(request)) as conn:
            cfg, name = fetch_target(conn, h_id, s_id, shop_id, no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    if not name:
        raise HTTPException(status_code=404, detail="파일이 존재 하지 않습니다!")   # PB 문구
    if not safe_name(name):
        raise HTTPException(status_code=400, detail="파일 이름이 올바르지 않습니다.")
    if not cfg:
        raise HTTPException(status_code=404, detail="등록된 FTP 정보가 없습니다.\nFTP 환경 설정을 확인하세요.")   # PB 문구
    try:
        data = ftp_get(cfg, h_id, name)
    except ftplib.error_perm as e:
        if str(e).startswith("530"):
            raise HTTPException(status_code=502, detail="FTP 로그인에 실패했습니다. FTP 환경 설정(아이디·비밀번호)을 확인하세요.") from e
        raise HTTPException(status_code=404, detail=f"FTP 에 파일이 없습니다. ({h_id}\\SHOP\\{name})") from e
    except ValueError as e:
        raise HTTPException(status_code=413, detail=str(e)) from e
    except Exception as e:
        logger.exception("[shop-info] FTP 받기 실패")
        raise HTTPException(status_code=502, detail=f"FTP 접속에 실패 하였습니다! 인터넷 및 서버 환경을 점검하세요. ({e})") from e
    ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
    disp = "inline" if view else "attachment"
    return Response(content=data, media_type=ctype,
                    headers={"Content-Disposition": f"{disp}; filename*=UTF-8''{quote(name)}", "Cache-Control": "no-store"})
