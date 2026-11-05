"""
mask_router.py  –  [CCSFG 2026-10-23] 엑셀 내보내기 개인정보 가리기 API
고객관리 화면의 [엑셀 전환]은 화면이 가진 행을 이 API 로 보내 가린 값을 받아 파일을 만든다
(원본 보기 권한자가 원본을 보고 있어도 엑셀에는 '*' — 사용자 지시 2026-10-23).
가리기 규칙은 mask_utils 한 곳(PC·모바일·서버 공통) — 화면에 복사하지 않는다(CLAUDE.md §4).
DB 를 쓰지 않는다(받은 행만 바꿔 돌려줌).
"""

from fastapi import APIRouter, Body, HTTPException, Request

from mask_utils import mask_rows_for_export

router = APIRouter(prefix="/api/mask", tags=["개인정보 가리기"])
_MAX_ROWS = 100000


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.post("/export-rows")
def post_export_rows(request: Request, body: dict = Body(...)):
    _get_username(request)
    rows = body.get("rows") or []
    if not isinstance(rows, list):
        raise HTTPException(status_code=400, detail="rows 형식 오류")
    if len(rows) > _MAX_ROWS:
        raise HTTPException(status_code=400, detail=f"한 번에 {_MAX_ROWS:,}줄까지 내보낼 수 있습니다.")
    try:
        return {"rows": mask_rows_for_export(rows, body.get("extra") or {})}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"가리기 오류: {e}") from e
