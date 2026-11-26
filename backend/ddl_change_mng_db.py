"""
DB 변경관리(DDL 등록) - DB 함수
CC 슈퍼 관리자 전용. DDL_CHANGE_MST/DDL_CHANGE_DTL은 센터 DB(CUBECENTER)가 아니라
전 센터 공용 인증 DB(CUBE_ACCDT, WEBCC_AUTH_DB_CONN_STR)에 있다.
적용(실행)만 사용자가 고른 센터(CC1/CC2/...)의 CUBECENTER DB에 개별 접속해서 수행한다.
"""
import os
import re
from datetime import datetime
from decimal import Decimal

from common_db import get_conn


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def _accdt_conn():
    """전 센터 공용 인증/등록 DB(CUBE_ACCDT) 연결. 센터 DB와 별개."""
    conn_str = os.getenv("WEBCC_AUTH_DB_CONN_STR", "")
    if not conn_str:
        raise RuntimeError("DB 설정 필요: WEBCC_AUTH_DB_CONN_STR")
    return get_conn(conn_str)


# ═══════════════════════════════════════════════════════════
#  센터(서버) 목록
# ═══════════════════════════════════════════════════════════

def _server_conn_str(cid: str) -> str:
    """그 센터의 연결 문자열 — 정확히 그 이름만 (common_db.get_center_conn_str 는 없으면 첫 센터(CC1)로 대신해
    DDL 이 엉뚱한 서버에 실행될 수 있어 여기서는 쓰지 않는다, 2026-11-19)"""
    safe_id = "".join([c if c.isalnum() else "_" for c in (cid or "").upper()])
    return os.getenv(f"WEBCC_CENTER_DB_CONN_STR_{safe_id}", "") if safe_id else ""


def list_servers() -> list:
    """적용 대상으로 고를 수 있는 센터 목록 (연결문자열이 설정된 것만).
    weather_collector.py의 _load_db_servers()와 동일 패턴 – 배치 스크립트에 커플링하지
    않기 위해 이 모듈 안에 독립 구현.
    [CCSFG 2026-11-19] WEBCC_DDL_EXTRA_IDS(예: CCSFG = 신규 DB 서버) 도 목록에 — WEBCC_CENTER_IDS 에 넣으면
    로그인 센터·AI·풀 연결에도 잡히므로 DDL 적용 대상만 따로 둔다. 연결 문자열은 같은 규칙 WEBCC_CENTER_DB_CONN_STR_<ID>."""
    servers, seen = [], set()
    ids = os.getenv("WEBCC_CENTER_IDS", "").split(",") + os.getenv("WEBCC_DDL_EXTRA_IDS", "").split(",")
    for cid in ids:
        cid = cid.strip().upper()
        if not cid or cid in seen:
            continue
        seen.add(cid)
        if _server_conn_str(cid):
            servers.append({"cc_id": cid})
    return servers


# ═══════════════════════════════════════════════════════════
#  DDL_CHANGE_MST / DTL 조회
# ═══════════════════════════════════════════════════════════

def fetch_list(status: str = "") -> list:
    # 컬럼은 SELECT에 쓴 대소문자 그대로 cur.description에 나온다 (테이블 정의는 대문자여도
    # 소문자로 써야 프론트가 기대하는 소문자 키의 JSON이 나옴 — goods_cret_db.py 등 기존 관례와 동일).
    conn = _accdt_conn()
    try:
        cur = conn.cursor()
        base_sql = """
        SELECT seq, title, target_table, status,
               req_usrid, req_dt, appr_usrid, appr_dt
          FROM DDL_CHANGE_MST WITH(NOLOCK)
         WHERE live_yn = 'Y'
        """
        if status:
            cur.execute(base_sql + " AND status = ? ORDER BY seq DESC", status)
        else:
            cur.execute(base_sql + " ORDER BY seq DESC")
        return _rows_to_dicts(cur)
    finally:
        conn.close()


def fetch_detail(seq: int) -> dict:
    conn = _accdt_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT seq, title, target_table, ddl_sql, rollback_sql, reason, status,
                   req_usrid, req_dt, appr_usrid, appr_dt, mod_usrid, mod_dt
              FROM DDL_CHANGE_MST WITH(NOLOCK)
             WHERE seq = ? AND live_yn = 'Y'
            """,
            seq,
        )
        rows = _rows_to_dicts(cur)
        if not rows:
            return None
        detail = rows[0]

        cur.execute(
            """
            SELECT cc_id, exec_status, exec_usrid, exec_dt, exec_msg
              FROM DDL_CHANGE_DTL WITH(NOLOCK)
             WHERE seq = ?
             ORDER BY cc_id
            """,
            seq,
        )
        detail["servers"] = _rows_to_dicts(cur)
        return detail
    finally:
        conn.close()


# ═══════════════════════════════════════════════════════════
#  등록 / 수정 / 승인·반려
# ═══════════════════════════════════════════════════════════

def create_request(data: dict, username: str) -> int:
    conn = _accdt_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO DDL_CHANGE_MST
                (TITLE, TARGET_TABLE, DDL_SQL, ROLLBACK_SQL, REASON,
                 STATUS, REQ_USRID, REQ_DT)
            OUTPUT INSERTED.SEQ
            VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, GETDATE())
            """,
            (
                data.get("title", ""),
                data.get("target_table") or None,
                data.get("ddl_sql", ""),
                data.get("rollback_sql") or None,
                data.get("reason") or None,
                username,
            ),
        )
        seq = cur.fetchone()[0]
        conn.commit()
        return seq
    finally:
        conn.close()


def update_request(seq: int, data: dict, username: str) -> dict:
    conn = _accdt_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT STATUS FROM DDL_CHANGE_MST WITH(NOLOCK) WHERE SEQ = ? AND LIVE_YN = 'Y'",
            seq,
        )
        row = cur.fetchone()
        if not row:
            raise ValueError("존재하지 않는 요청입니다.")
        if row[0] != "DRAFT":
            raise ValueError("등록(DRAFT) 상태에서만 수정할 수 있습니다.")

        cur.execute(
            """
            UPDATE DDL_CHANGE_MST
               SET TITLE = ?, TARGET_TABLE = ?, DDL_SQL = ?, ROLLBACK_SQL = ?, REASON = ?,
                   MOD_USRID = ?, MOD_DT = GETDATE()
             WHERE SEQ = ?
            """,
            (
                data.get("title", ""),
                data.get("target_table") or None,
                data.get("ddl_sql", ""),
                data.get("rollback_sql") or None,
                data.get("reason") or None,
                username,
                seq,
            ),
        )
        conn.commit()
        return {"seq": seq, "updated": True}
    finally:
        conn.close()


def change_status(seq: int, new_status: str, username: str) -> dict:
    """DRAFT -> APPROVED/REJECTED, APPROVED -> REJECTED(승인 취소) 만 허용."""
    if new_status not in ("APPROVED", "REJECTED"):
        raise ValueError("잘못된 상태값입니다.")

    conn = _accdt_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT STATUS FROM DDL_CHANGE_MST WITH(NOLOCK) WHERE SEQ = ? AND LIVE_YN = 'Y'",
            seq,
        )
        row = cur.fetchone()
        if not row:
            raise ValueError("존재하지 않는 요청입니다.")
        cur_status = row[0]
        if cur_status == "REJECTED":
            raise ValueError("반려된 요청은 상태를 변경할 수 없습니다.")
        if new_status == "APPROVED" and cur_status != "DRAFT":
            raise ValueError("등록(DRAFT) 상태에서만 승인할 수 있습니다.")

        cur.execute(
            """
            UPDATE DDL_CHANGE_MST
               SET STATUS = ?, APPR_USRID = ?, APPR_DT = GETDATE(),
                   MOD_USRID = ?, MOD_DT = GETDATE()
             WHERE SEQ = ?
            """,
            (new_status, username, username, seq),
        )
        conn.commit()
        return {"seq": seq, "status": new_status}
    finally:
        conn.close()


# ═══════════════════════════════════════════════════════════
#  적용(실행) — 승인된 건을 선택한 센터들에 실제 실행
# ═══════════════════════════════════════════════════════════

def _split_batches(ddl_sql: str) -> list:
    """SQL Server 스크립트의 GO 배치 구분자 기준으로 분리 (GO는 T-SQL 명령이 아니라
    sqlcmd/SSMS 전용 구분자라 pyodbc로 그대로 실행 불가)."""
    parts = re.split(r"(?im)^\s*GO\s*$", ddl_sql)
    return [p.strip() for p in parts if p and p.strip()]


def apply_to_servers(seq: int, cc_ids: list, username: str) -> list:
    """승인된 DDL을 선택한 센터들에 순서대로 적용. 한 센터가 실패해도 나머지는 계속
    진행하고, 서버별 결과를 DDL_CHANGE_DTL에 기록 후 리스트로 반환."""
    if not cc_ids:
        raise ValueError("적용할 서버를 선택하세요.")

    accdt = _accdt_conn()
    try:
        cur = accdt.cursor()
        cur.execute(
            "SELECT STATUS, DDL_SQL FROM DDL_CHANGE_MST WITH(NOLOCK) WHERE SEQ = ? AND LIVE_YN = 'Y'",
            seq,
        )
        row = cur.fetchone()
        if not row:
            raise ValueError("존재하지 않는 요청입니다.")
        status, ddl_sql = row[0], row[1]
        if status != "APPROVED":
            raise ValueError("승인(APPROVED) 상태인 요청만 적용할 수 있습니다.")

        batches = _split_batches(ddl_sql)
        if not batches:
            raise ValueError("실행할 DDL 내용이 없습니다.")
    finally:
        accdt.close()

    results = []
    allowed = {s["cc_id"] for s in list_servers()}   # 화면 목록에 있는 서버만 (없는 이름이 CC1 로 대신 실행되지 않게)
    for cc_id in cc_ids:
        cc_id = (cc_id or "").strip().upper()
        if not cc_id:
            continue
        if cc_id not in allowed:
            results.append({"cc_id": cc_id, "exec_status": "FAILED", "exec_msg": "적용 대상 목록에 없는 서버입니다 (.env 연결 문자열 확인)."})
            continue

        # PENDING 상태로 먼저 기록 (실행 도중 서버가 죽어도 시도 흔적이 남도록)
        _upsert_dtl(seq, cc_id, "PENDING", username, None)

        try:
            target_conn_str = _server_conn_str(cc_id)
            if not target_conn_str:
                raise RuntimeError(f"'{cc_id}' 연결 문자열이 설정되어 있지 않습니다.")
            target_conn = get_conn(target_conn_str)
            try:
                target_conn.timeout = 120  # §10 이중 보호
                tcur = target_conn.cursor()
                for batch in batches:
                    tcur.execute(batch)
                target_conn.commit()
                msg = f"{len(batches)}개 배치 실행 완료"
                _upsert_dtl(seq, cc_id, "SUCCESS", username, msg)
                results.append({"cc_id": cc_id, "exec_status": "SUCCESS", "exec_msg": msg})
            except Exception as e:
                try:
                    target_conn.rollback()
                except Exception:
                    pass
                err = f"{type(e).__name__}: {e}"[:2000]
                _upsert_dtl(seq, cc_id, "FAILED", username, err)
                results.append({"cc_id": cc_id, "exec_status": "FAILED", "exec_msg": err})
            finally:
                target_conn.close()
        except Exception as e:
            # 연결 자체 실패 등 (target_conn 생성 전 예외)
            err = f"{type(e).__name__}: {e}"[:2000]
            _upsert_dtl(seq, cc_id, "FAILED", username, err)
            results.append({"cc_id": cc_id, "exec_status": "FAILED", "exec_msg": err})

    return results


def _upsert_dtl(seq: int, cc_id: str, exec_status: str, username: str, exec_msg: str):
    conn = _accdt_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT 1 FROM DDL_CHANGE_DTL WITH(NOLOCK) WHERE SEQ = ? AND CC_ID = ?",
            (seq, cc_id),
        )
        exists = cur.fetchone() is not None
        if exists:
            cur.execute(
                """
                UPDATE DDL_CHANGE_DTL
                   SET EXEC_STATUS = ?, EXEC_USRID = ?, EXEC_DT = GETDATE(), EXEC_MSG = ?
                 WHERE SEQ = ? AND CC_ID = ?
                """,
                (exec_status, username, exec_msg, seq, cc_id),
            )
        else:
            cur.execute(
                """
                INSERT INTO DDL_CHANGE_DTL (SEQ, CC_ID, EXEC_STATUS, EXEC_USRID, EXEC_DT, EXEC_MSG)
                VALUES (?, ?, ?, ?, GETDATE(), ?)
                """,
                (seq, cc_id, exec_status, username, exec_msg),
            )
        conn.commit()
    finally:
        conn.close()
