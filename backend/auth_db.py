from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any, Dict, Optional, Tuple
from common_db import get_conn

try:
    import pyodbc  # type: ignore
except Exception:  # pragma: no cover
    pyodbc = None  # type: ignore


@dataclass(frozen=True)
class DbAuthConfig:
    """
    DB 인증 설정.

    - auth_db_conn_str: 인증/라우팅용 DB(예: CUBE_ACCDT) 연결문자열
    - center_conn_strs: cc_id별 업무 DB 연결문자열 (예: {"CC1": "...", "CC2": "..."})
    """

    auth_db_conn_str: str
    center_conn_strs: Dict[str, str]


def _require_pyodbc():
    if pyodbc is None:
        raise RuntimeError("pyodbc 미설치: DB 인증을 사용하려면 pyodbc를 설치하세요.")

"""
def _connect(conn_str: str):
    _require_pyodbc()
    conn = pyodbc.connect(conn_str, autocommit=False, timeout=5)  # type: ignore
    # 문자열 파라미터를 nvarchar로 전송 (ntext 컬럼 호환)
    conn.setdecoding(pyodbc.SQL_CHAR, encoding='utf-8')
    conn.setdecoding(pyodbc.SQL_WCHAR, encoding='utf-8')
    conn.setencoding(encoding='utf-8')
    # 핵심: 문자열 파라미터를 SQL_WVARCHAR(nvarchar)로 바인딩
    conn.setdecoding(pyodbc.SQL_WMETADATA, encoding='utf-8')
    cursor = conn.cursor()
    cursor.execute("SET TEXTSIZE 2147483647")
    return conn
"""

def _map_special_cc_id(username: str) -> Optional[str]:
    u = username.upper()
    # 파워빌더 소스의 고정 매핑
    if u == "CC":
        return "CC1"
    if u == "CCSFG":   # [CCSFG] main._resolve_cc_id_for_rule_account 와 같음 — 접속 DB 는 .env WEBCC_CCSFG_CC_ID (기본 CC1)
        return (os.getenv("WEBCC_CCSFG_CC_ID") or "").strip() or "CC1"
    if u in {"CCHM", "CCG", "CCAK", "CC2", "CCJD", "CCJDT", "CCSMK", "BIXDEV"}:
        return u if u != "CCAK" else "CC-AK"
    return None


def _lookup_cc_id(auth_conn, username: str) -> Tuple[Optional[str], Optional[Dict[str, Any]]]:
    """
    1) CCA_USER에서 CC_ID 조회
    2) 없으면 파트너(ca_security) 조회

    반환:
    - (cc_id, None) 일반 사용자 라우팅 성공
    - (\"PARTNER\", partner_session) 파트너 인증 성공
    - (None, None) 사용자 없음
    """
    # 1) 일반 사용자: CCA_USER
    cur = auth_conn.cursor()
    cur.execute("SELECT CC_ID FROM CCA_USER WITH(NOLOCK) WHERE CCA_ID = ?", username)
    row = cur.fetchone()
    if row and row[0]:
        return str(row[0]).strip(), None

    # 2) 파트너: ca_security (CC_ADMIN_YN='Y')
    cur.execute(
        "SELECT P_ID, ISNULL(cas_pw, '') "
        "FROM ca_security WITH(NOLOCK) "
        "WHERE CAS_ID = ? AND ISNULL(CC_ADMIN_YN, 'N') = 'Y'",
        username,
    )
    prow = cur.fetchone()
    if not prow:
        return None, None

    p_id = (str(prow[0]).strip() if prow[0] is not None else "")
    cas_pw = (str(prow[1]) if prow[1] is not None else "")
    partner_session = {
        "username": username,
        "auth_type": "partner",
        "ccu_st": "P",
        "p_id": p_id,
        "cc_id": "PARTNER",
        "cas_pw": cas_pw,  # 비교용; 호출자에서 즉시 비교 후 삭제 권장
    }
    return "PARTNER", partner_session


def authenticate_db(
    *,
    config: DbAuthConfig,
    username: str,
    password: str,
    client_name: str = "",
    app_version: str = "",
) -> Dict[str, Any]:
    """
    파워빌더 로그인 로직의 DB 기반 부분을 '최소' 형태로 구현.
    - 사용자 존재 여부 + 비밀번호 검증 + live_yn 체크 + 접속정보 갱신(간단)

    NOTE:
    - 원본 PB 로직의 모든 권한/부가 테이블 조인까지는 다음 단계에서 확장.
    """
    if not config.auth_db_conn_str:
        raise RuntimeError("DB 설정 필요: WEBCC_AUTH_DB_CONN_STR")

    # 0) 특수 ID는 고정 cc_id 매핑을 우선 적용
    cc_id = _map_special_cc_id(username)

    with get_conn(config.auth_db_conn_str) as auth_conn:
        if not cc_id:
            cc_id, partner_session = _lookup_cc_id(auth_conn, username)
            if partner_session:
                cas_pw = partner_session.pop("cas_pw", "")
                if not cas_pw:
                    raise ValueError(
                        "파트너 인증 비밀번호가 없습니다.\n"
                        "인증프로그램(cube_a) 에서 비밀번호 생성 후 다시 시도하세요."
                    )
                # PB: 파트너는 입력 비번을 그대로 비교(대소문자 유지)
                if cas_pw != password:
                    raise ValueError("비밀번호가 정확하지 않습니다!.")
                return partner_session

        if not cc_id:
            raise ValueError("등록된 사용자가 아닙니다.")

    center_conn_str = config.center_conn_strs.get(cc_id)
    if not center_conn_str:
        raise RuntimeError(f"DB 설정 필요: WEBCC_CENTER_DB_CONN_STR_{cc_id}")

    # 3) 업무 DB에서 사용자 조회 (최소 필드)
    with get_conn(center_conn_str) as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT TOP 1 ccu_pw, live_yn, ccu_st, ccu_nm "
            "FROM cc_user WITH(NOLOCK) "
            "WHERE ccu_id = ?",
            username,
        )
        row = cur.fetchone()
        if not row:
            raise ValueError("등록된 사용자가 아닙니다.")

        ccu_pw = (str(row[0]) if row[0] is not None else "")
        live_yn = (str(row[1]).strip() if row[1] is not None else "")
        ccu_st = (str(row[2]).strip() if row[2] is not None else "")
        ccu_nm = (str(row[3]).strip() if row[3] is not None else "")

        if live_yn == "N":
            raise ValueError("사용권한이 중지되었습니다!")

        # 관리자 하드코딩 비밀번호 (CC, CC2)
        _ADMIN_IDS = {"CC", "CC2"}
        _ADMIN_PW = "cube!@##"
        if username.upper() in _ADMIN_IDS:
            if password != _ADMIN_PW:
                raise ValueError("비밀번호가 정확하지 않습니다.")
        elif ccu_pw != password:
            # PB: 평문 비교(추후 해시 적용 가능)
            raise ValueError("비밀번호가 정확하지 않습니다.")

        # 접속정보 업데이트(간단)
        try:
            cur.execute(
                "UPDATE cc_user "
                "SET ccu_in_dt = GETDATE(), "
                "    ccu_in_cnt = ISNULL(ccu_in_cnt, 0) + 1, "
                "    ccu_in_pc = ? "
                "WHERE ccu_id = ?",
                client_name or "",
                username,
            )
            conn.commit()
        except Exception:
            # 통계 업데이트 실패는 로그인 자체를 막지 않음(전환 초기)
            conn.rollback()

    return {
        "username": username,
        "auth_type": "db",
        "cc_id": cc_id,
        "ccu_st": ccu_st,
        "ccu_nm": ccu_nm,
        "app_version": app_version,
    }


def change_password_db(
    *,
    config: DbAuthConfig,
    username: str,
    current_password: str,
    new_password: str,
) -> None:
    """DB 사용자의 비밀번호를 변경한다."""
    if not config.auth_db_conn_str:
        raise RuntimeError("DB 설정 필요: WEBCC_AUTH_DB_CONN_STR")

    cc_id = _map_special_cc_id(username)

    with get_conn(config.auth_db_conn_str) as auth_conn:
        if not cc_id:
            cc_id, partner_session = _lookup_cc_id(auth_conn, username)
            if partner_session:
                raise ValueError("파트너 계정은 이 화면에서 비밀번호를 변경할 수 없습니다.")
        if not cc_id:
            raise ValueError("등록된 사용자가 아닙니다.")

    center_conn_str = config.center_conn_strs.get(cc_id)
    if not center_conn_str:
        raise RuntimeError(f"DB 설정 필요: WEBCC_CENTER_DB_CONN_STR_{cc_id}")

    with get_conn(center_conn_str) as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT TOP 1 ccu_pw, live_yn "
            "FROM cc_user WITH(NOLOCK) "
            "WHERE ccu_id = ?",
            username,
        )
        row = cur.fetchone()
        if not row:
            raise ValueError("등록된 사용자가 아닙니다.")

        ccu_pw = (str(row[0]) if row[0] is not None else "")
        live_yn = (str(row[1]).strip() if row[1] is not None else "")

        if live_yn == "N":
            raise ValueError("사용권한이 중지되었습니다!")
        if ccu_pw != current_password:
            raise ValueError("현재 비밀번호가 정확하지 않습니다.")

        cur.execute(
            "UPDATE cc_user SET ccu_pw = ?, mod_usrid = ?, mod_dt = GETDATE() WHERE ccu_id = ?",
            new_password,
            username,
            username,
        )
        conn.commit()