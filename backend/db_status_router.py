"""
db_status_router.py  -  [CCSFG 2026-12-03] DB 상태 API (주인 계정 CC·CCSFG·CUBE 전용, 그 외 403) / DB: db_status_db.py
  GET /api/db-status/servers            : 고를 수 있는 센터 (ddl_change_mng_db.list_servers — 연결 문자열이 있는 것만)
  GET /api/db-status/summary?cc_id=     : 지금 상태 (시스템 정보만, 가벼움 — 화면 자동 새로고침)
  GET /api/db-status/jobs?cc_id=&h_id=  : SQL Agent 작업·예약 작업 기록 (누를 때만)
  POST /api/db-status/kill              : 일반 사용자 접속 하나 끊기 (2026-12-10 사용자 지시) - 규칙·재확인·기록은 db.kill_session, 안 되면 400 과 이유
  GET /api/db-status/log?days=          : 막힘·오래 걸린 실행 기록 10일 (2026-12-10 사용자 지시) - 서버 파일만 읽음, 기록은 db_watch.py
  GET /api/db-status/online             : 지금 웹에 접속한 사람 (2026-12-17 사용자 지시) - 서버 메모리의 로그인 세션만 읽음(DB 조회 없음), online_users.py
연결: get_db 가 아니라 고른 센터로 짧게 열고 닫는다(주인 계정 도구 — 로그인 센터와 다른 서버도 봄, DDL 관리와 같은 방식).
      쿼리 제한 30초.
"""

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

import db_status_db as db
import db_watch
import online_users
from common_db import get_conn, is_cc_owner
from ddl_change_mng_db import _server_conn_str, list_servers

router = APIRouter(prefix="/api/db-status", tags=["DB 상태(주인 계정)"])


def _owner(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="아이디 CC·CCSFG 계정만 볼 수 있습니다.")
    return session


def _open(cc_id: str):
    cs = _server_conn_str(cc_id)
    if not cs:
        raise HTTPException(status_code=400, detail=f"센터 '{cc_id}' 연결 정보가 없습니다.")
    conn = get_conn(cs, timeout=10)
    conn.timeout = 30
    return conn


@router.get("/servers")
def get_servers(request: Request):
    _owner(request)
    return list_servers()


@router.get("/summary")
def get_summary(request: Request, cc_id: str = Query(...)):
    _owner(request)
    conn = _open(cc_id)
    try:
        return db.summary(conn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB 상태 조회 오류: {e}") from e
    finally:
        try:
            conn.rollback()
            conn.close()
        except Exception:
            pass


@router.get("/log")
def get_log(request: Request, days: int = Query(10, ge=1, le=10)):
    _owner(request)
    try:
        return db_watch.read(days)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"기록 조회 오류: {e}") from e


@router.get("/online")
def get_online(request: Request):
    me = _owner(request)
    from main import SESSION_TIMEOUT_SEC, _sessions   # 순환 참조 방지
    return online_users.listing(_sessions, SESSION_TIMEOUT_SEC, me)


class KillBody(BaseModel):
    cc_id: str
    sid: int
    login_time: str


@router.post("/kill")
def post_kill(request: Request, body: KillBody):
    session = _owner(request)
    conn = _open(body.cc_id)
    try:
        return {"message": db.kill_session(conn, body.sid, body.login_time, session.get("username", ""), body.cc_id)}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세션 끊기 오류: {e}") from e
    finally:
        try:
            conn.close()
        except Exception:
            pass


@router.get("/jobs")
def get_jobs(request: Request, cc_id: str = Query(...), h_id: str = Query("SHINHWA")):
    _owner(request)
    conn = _open(cc_id)
    try:
        return db.jobs(conn, h_id or "SHINHWA")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"예약 작업 조회 오류: {e}") from e
    finally:
        try:
            conn.rollback()
            conn.close()
        except Exception:
            pass
