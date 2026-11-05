"""
customer_mng_rtv_router.py  –  고객 포인트 소멸 API
PB 원본: w_customer_mng_rtv / DB: customer_mng_rtv_db.py

개인정보 권한은 webCC 고객관리(master_data/customer_cret_router.py)와 같은 함수 (가입 고객 분석과 같음):
  _can_unmask(원본 보기 권한자) · _scope_shop_user(매장 S·U 계정 매장 고정)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_mng_rtv_db import fetch_list
from business.customer_rtv_common import session_of as _session   # 인증·원본 보기 공통

router = APIRouter(prefix="/api/customer-mng", tags=["고객 포인트 소멸"])
_MON = re.compile(r"\d{4}-\d{2}")
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/list")
def get_list(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             month: str = Query(..., description="조회월 YYYY-MM"),
             kw_nm: str = Query(""), kw_tel: str = Query(""), kw_id: str = Query(""),
             live: str = Query("A", description="A 전체 / Y 가입 / N 탈퇴"),
             join_fm: str = Query("", description="가입일 시작 (체크했을 때만)"), join_to: str = Query(""),
             unmask: str = Query("N", description="원본 Y/N (권한자만)"),
             conn: pyodbc.Connection = Depends(get_db)):
    from master_data.customer_cret_router import _can_unmask, _scope_shop_user
    session = _session(request)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not _MON.fullmatch(month):
        raise HTTPException(status_code=400, detail="조회월 형식 오류 (YYYY-MM)")
    if (join_fm and not _DT.fullmatch(join_fm)) or (join_to and not _DT.fullmatch(join_to)) or live not in ("A", "Y", "N"):
        raise HTTPException(status_code=400, detail="조건 형식 오류")
    do_unmask = unmask == "Y"
    if do_unmask and not _can_unmask(session):
        raise HTTPException(status_code=403, detail="고객 원본 조회 권한이 없습니다.")
    h_id, s_id, shop_id = _scope_shop_user(session, h_id, s_id, shop_id)
    try:
        d = fetch_list(conn, h_id, s_id or "", shop_id or "ALL", month, kw_nm.strip(), kw_tel.strip(), kw_id.strip(),
                       live, join_fm, join_to, do_unmask)
        d["can_unmask"] = _can_unmask(session)
        return d
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
