"""
pbdw_router.py  –  PB DataWindow 배치 사양 API  [CCSFG 공통]
GET /api/pbdw/specs?dws=d_form_sh_new,d_form_bjg  → { 이름(소문자): 사양 } (하위 양식 사양도 함께)
SQL 은 보내지 않는다 (pbdw_db.public_spec). backend/pbdw/srd 에 있는 DataWindow 만 허용.
"""

import re

from fastapi import APIRouter, HTTPException, Query, Request

from pbdw import srd_parser
from pbdw.pbdw_db import public_spec

router = APIRouter(prefix="/api/pbdw", tags=["PB DataWindow 사양"])


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/specs")
def get_specs(request: Request, dws: str = Query(..., description="DataWindow 이름 (쉼표 구분)")):
    _get_username(request)
    out, todo = {}, [d.strip() for d in dws.split(",") if d.strip()]
    try:
        while todo:
            dw = todo.pop()
            if not re.fullmatch(r"\w{1,80}", dw) or dw.lower() in out:
                continue
            if not srd_parser.exists(dw):
                raise HTTPException(status_code=404, detail=f"DataWindow 없음: {dw}")
            s = public_spec(dw)
            out[dw.lower()] = s
            todo += [x for x in s["subs"] if x not in out]
        return out
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"사양 오류: {e}") from e
