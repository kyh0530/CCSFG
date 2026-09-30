"""
kiosk_ctrl_db.py – 키오스크 원격 제어 DB 함수

매장 키오스크(CubeStation)에 원격 명령을 등록하고, heartbeat/마지막 명령을
조회한다. CubeStation 측은 5분 주기로 CSTATION_CMD 테이블을 폴링하여
PENDING 명령을 SENT → DONE/FAIL로 전환한다.

테이블: CSTATION_CMD (참조: h:/a.dev/CubeStation/참조/CSTATION_CMD.sql)
"""
import json
import pyodbc
from decimal import Decimal

# ─── heartbeat를 제외한 일반 명령 타입 ───
CMD_TYPES_USER = ('pc_restart', 'kiosk_stop', 'kiosk_restart')


def _conv(val):
    """pyodbc → JSON 안전 변환: datetime→isoformat, Decimal→int/float."""
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _parse_info_json(raw):
    """info_json NVARCHAR 파싱. 실패 시 원문 문자열 유지."""
    if not raw:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return raw


def fetch_last_status(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> dict:
    """
    매장 1곳의 '마지막 명령 1건' + heartbeat 정보를 함께 조회한다.
    반환:
        {
          "last_cmd":   { cmd_id, cmd_type, status, reg_dt, sent_dt, exec_dt, result_msg } or None,
          "heartbeat":  { last_poll_dt, last_realtime_dt, info_json(dict) } or None
        }
    """
    cur = conn.cursor()

    # 1) 마지막 일반 명령 1건 (heartbeat 제외)
    cur.execute("""
        SELECT TOP 1
            cmd_id, cmd_type, status,
            reg_dt, sent_dt, exec_dt,
            result_msg, reg_id
          FROM CSTATION_CMD WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND cmd_type <> 'heartbeat'
         ORDER BY cmd_id DESC
    """, (h_id, s_id, shop_id))
    cols = [d[0] for d in cur.description]
    row = cur.fetchone()
    last_cmd = {c: _conv(v) for c, v in zip(cols, row)} if row else None

    # 2) heartbeat row (매장당 1건)
    cur.execute("""
        SELECT sent_dt, last_realtime_dt, info_json
          FROM CSTATION_CMD WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND cmd_type = 'heartbeat'
    """, (h_id, s_id, shop_id))
    hb_row = cur.fetchone()
    heartbeat = None
    if hb_row:
        heartbeat = {
            'last_poll_dt':     _conv(hb_row[0]),
            'last_realtime_dt': _conv(hb_row[1]),
            'info_json':        _parse_info_json(hb_row[2]),
        }

    return {'last_cmd': last_cmd, 'heartbeat': heartbeat}


def register_cmd(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    cmd_type: str, reg_id: str,
) -> dict:
    """
    원격 명령을 등록한다.
    1) 해당 매장의 이전 PENDING/SENT 일반 명령을 CANCEL로 전환
    2) 신규 명령 INSERT (status='PENDING')
    반환: { cmd_id, status: 'PENDING' }
    """
    if cmd_type not in CMD_TYPES_USER:
        raise ValueError(f"허용되지 않은 cmd_type: {cmd_type}")

    cur = conn.cursor()

    # 1) 진행 중(PENDING/SENT) 일반 명령 취소
    cur.execute("""
        UPDATE CSTATION_CMD
           SET status = 'CANCEL',
               exec_dt = GETDATE(),
               result_msg = '신규 명령으로 취소됨'
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND cmd_type <> 'heartbeat'
           AND status IN ('PENDING', 'SENT')
    """, (h_id, s_id, shop_id))

    # 2) 신규 명령 INSERT (+ SCOPE_IDENTITY 반환)
    cur.execute("""
        INSERT INTO CSTATION_CMD (h_id, s_id, shop_id, cmd_type, reg_id)
        VALUES (?, ?, ?, ?, ?);
        SELECT CAST(SCOPE_IDENTITY() AS BIGINT) AS cmd_id;
    """, (h_id, s_id, shop_id, cmd_type, reg_id))

    # 첫 resultset(UPDATE/INSERT) 스킵 → SELECT SCOPE_IDENTITY() 결과로 이동
    while cur.description is None:
        if not cur.nextset():
            break
    row = cur.fetchone()
    cmd_id = int(row[0]) if row and row[0] is not None else None

    conn.commit()
    return {'cmd_id': cmd_id, 'status': 'PENDING'}
