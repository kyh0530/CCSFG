"""
dev_history_router.py  –  [CCSFG] 개발 이력 (아이디 CC·CCSFG 전용, 2026-10-16 사용자 지시)

예전 프로그램(PB)과 달라진 점·바로잡은 점·개발 사정은 사용자 매뉴얼에 쓰지 않고 backend/dev_history_data.py 의 ENTRIES 에 쓴다.
사용자 매뉴얼(frontend/public/manual)은 누구나 열 수 있는 정적 파일이라, 이 내용은 서버에서 계정 확인 후에만 내준다.
  GET /api/dev-history : 아이디가 정확히 'CC'·'CCSFG' 인 CC 계정(common_db.is_cc_owner)만, 그 외 403 / 비로그인 401
  GET /api/dev-history/manual : [2026-11-19] 매뉴얼 '바뀐 내용'(전에는 매뉴얼 6장) — backend/manual_history_data.py 의 ITEMS, 권한 같음
화면: frontend/src/DevHistory.jsx (Mdi 왼쪽 메뉴 맨 아래 [개발 이력], 아이디 CC·CCSFG 에게만 보임)
내용 파일이 .py 인 이유: 백엔드 배포 스크립트가 *.py 만 운영으로 복사한다. 파일은 import 하지 않고 ENTRIES 값만 읽는다
(ast.literal_eval — 코드 실행 없음, 요청마다 읽어 고치면 재시작 없이 반영).
"""

import ast
import os

from fastapi import APIRouter, HTTPException, Request

from common_db import is_cc_owner

router = APIRouter(prefix="/api/dev-history", tags=["개발 이력(CC 전용)"])
_DIR = os.path.dirname(os.path.abspath(__file__))
_FILE = os.path.join(_DIR, "dev_history_data.py")
_MANUAL_FILE = os.path.join(_DIR, "manual_history_data.py")


def _read_entries(path: str = _FILE, name: str = "ENTRIES") -> list:
    with open(path, encoding="utf-8") as f:
        tree = ast.parse(f.read(), filename=path)
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            return ast.literal_eval(node.value)
    return []


def _check_owner(request: Request):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="아이디 CC·CCSFG 계정만 볼 수 있습니다.")


@router.get("")
def get_history(request: Request):
    _check_owner(request)
    try:
        return _read_entries()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"개발 이력을 읽지 못했습니다: {e}") from e


@router.get("/manual")
def get_manual_history(request: Request):
    """매뉴얼 '바뀐 내용' — 사용자 관점 한 줄씩 (주인 계정만)"""
    _check_owner(request)
    try:
        return _read_entries(_MANUAL_FILE, "ITEMS")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매뉴얼 바뀐 내용을 읽지 못했습니다: {e}") from e
