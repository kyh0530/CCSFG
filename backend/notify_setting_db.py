"""
notify_setting_db.py – 푸시 알림 구독 관리 DB 함수

테이블: push_subscription (usrid별 기기(endpoint) 1:N 구조)

  CREATE TABLE push_subscription (
      id             INT IDENTITY(1,1) PRIMARY KEY,  -- PK (자동증가)
      usrid          NVARCHAR(50)   NOT NULL,         -- 사용자 ID (suser.usrid)
      h_id           NVARCHAR(20)   NOT NULL,         -- 본사 ID
      s_id           NVARCHAR(20)   NOT NULL,         -- 브랜드 ID
      shop_ids       NVARCHAR(500)  NOT NULL DEFAULT 'ALL',  -- 구독 매장 ('ALL' 또는 쉼표 구분: 'SHOP01,SHOP03')
      endpoint       NVARCHAR(MAX)  NOT NULL,         -- Web Push endpoint URL (브라우저/기기별 고유)
      endpoint_hash  AS CONVERT(VARBINARY(32), HASHBYTES('SHA2_256', endpoint)) PERSISTED,  -- endpoint SHA-256 해시 (인덱스용 계산열)
      p256dh         NVARCHAR(200)  NOT NULL,         -- Push 암호화 공개키 (브라우저가 생성)
      auth           NVARCHAR(100)  NOT NULL,         -- Push 인증 시크릿 (브라우저가 생성)
      alert_stock_yn CHAR(1)        NOT NULL DEFAULT 'N',  -- 재고 부족 알림 수신 여부 (Y/N)
      alert_hours    NVARCHAR(100)  NOT NULL DEFAULT '09,10,11,12,13,14,15,16,17,18,19,20,21',  -- 알림 받을 시간 (쉼표 구분, 00~23 중 선택)
      cret_dt        DATETIME       NOT NULL DEFAULT GETDATE(),  -- 최초 구독일시
      mod_dt         DATETIME       NOT NULL DEFAULT GETDATE()   -- 최종 설정 변경일시
  );

  -- usrid(100B) + endpoint_hash(32B) = 132B (900B 제한 이내)
  CREATE UNIQUE INDEX UX_push_sub_usrid_endpoint
      ON push_subscription (usrid, endpoint_hash);
"""

import pyodbc
from datetime import datetime
from decimal import Decimal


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


# ── 구독 조회 (해당 사용자의 현재 기기) ──

def fetch_subscription(conn: pyodbc.Connection, usrid: str, endpoint: str):
    """특정 사용자 + 특정 endpoint 구독 정보 1건"""
    cur = conn.cursor()
    cur.execute("""
        SELECT id, usrid, h_id, s_id, shop_ids,
               endpoint, p256dh, auth,
               alert_stock_yn,
               cret_dt, mod_dt
        FROM push_subscription WITH(NOLOCK)
        WHERE usrid = ?
          AND endpoint_hash = CONVERT(VARBINARY(32), HASHBYTES('SHA2_256', ?))
    """, (usrid, endpoint))
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return {col: _convert_value(val) for col, val in zip(columns, row)}


def fetch_user_settings(conn: pyodbc.Connection, usrid: str):
    """사용자의 알림 설정 요약 (기기 무관, 가장 최근 설정 기준)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1 alert_stock_yn, shop_ids, alert_hours
        FROM push_subscription WITH(NOLOCK)
        WHERE usrid = ?
        ORDER BY mod_dt DESC
    """, (usrid,))
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return {col: _convert_value(val) for col, val in zip(columns, row)}


# ── 구독 등록/갱신 ──

def upsert_subscription(conn: pyodbc.Connection, usrid: str, h_id: str, s_id: str,
                         endpoint: str, p256dh: str, auth: str,
                         shop_ids: str = 'ALL',
                         alert_stock_yn: str = 'Y',
                         alert_hours: str = '09,10,11,12,13,14,15,16,17,18,19,20,21'):
    """구독 등록 또는 갱신 (endpoint 기준 UPSERT)"""
    cur = conn.cursor()

    # 기존 구독 존재 여부 확인 (endpoint_hash로 인덱스 활용)
    cur.execute("""
        SELECT id FROM push_subscription WITH(NOLOCK)
        WHERE usrid = ?
          AND endpoint_hash = CONVERT(VARBINARY(32), HASHBYTES('SHA2_256', ?))
    """, (usrid, endpoint))
    row = cur.fetchone()

    if row:
        # UPDATE
        cur.execute("""
            UPDATE push_subscription
            SET h_id = ?, s_id = ?, shop_ids = ?,
                p256dh = ?, auth = ?,
                alert_stock_yn = ?,
                alert_hours = ?,
                mod_dt = GETDATE()
            WHERE usrid = ?
              AND endpoint_hash = CONVERT(VARBINARY(32), HASHBYTES('SHA2_256', ?))
        """, (h_id, s_id, shop_ids, p256dh, auth,
              alert_stock_yn, alert_hours, usrid, endpoint))
    else:
        # INSERT
        cur.execute("""
            INSERT INTO push_subscription
                (usrid, h_id, s_id, shop_ids, endpoint, p256dh, auth,
                 alert_stock_yn, alert_hours, cret_dt, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), GETDATE())
        """, (usrid, h_id, s_id, shop_ids, endpoint, p256dh, auth,
              alert_stock_yn, alert_hours))

    conn.commit()
    return {"ok": True}


# ── 알림 설정만 변경 (endpoint 없이, 해당 사용자 전체 기기 일괄) ──

def update_alert_settings(conn: pyodbc.Connection, usrid: str,
                          alert_stock_yn: str = None,
                          shop_ids: str = None,
                          alert_hours: str = None):
    """알림 ON/OFF, 구독 매장, 알림 시간 변경 (사용자의 모든 기기에 일괄 적용)"""
    set_parts = []
    params = []
    if alert_stock_yn is not None:
        set_parts.append("alert_stock_yn = ?")
        params.append(alert_stock_yn)
    if shop_ids is not None:
        set_parts.append("shop_ids = ?")
        params.append(shop_ids)
    if alert_hours is not None:
        set_parts.append("alert_hours = ?")
        params.append(alert_hours)
    if not set_parts:
        return {"ok": True, "updated": 0}

    set_parts.append("mod_dt = GETDATE()")
    params.append(usrid)

    cur = conn.cursor()
    cur.execute(f"""
        UPDATE push_subscription
        SET {', '.join(set_parts)}
        WHERE usrid = ?
    """, params)
    conn.commit()
    return {"ok": True, "updated": cur.rowcount}


# ── 구독 해제 (특정 기기) ──

def delete_subscription(conn: pyodbc.Connection, usrid: str, endpoint: str):
    """특정 기기 구독 해제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM push_subscription
        WHERE usrid = ?
          AND endpoint_hash = CONVERT(VARBINARY(32), HASHBYTES('SHA2_256', ?))
    """, (usrid, endpoint))
    conn.commit()
    return {"ok": True, "deleted": cur.rowcount}


# ── 매장 목록 조회 (구독 매장 선택용) ──

def fetch_shops_for_notify(conn: pyodbc.Connection, h_id: str, s_id: str,
                           only_shop_id: str = None):
    """알림 설정 화면용 매장 목록
    only_shop_id: 매장 권한(S/U)일 때 본인 매장만 조회"""
    cur = conn.cursor()
    if only_shop_id:
        cur.execute("""
            SELECT shop_id, shop_nm
            FROM shop WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
              AND live_yn = 'Y'
        """, (h_id, s_id, only_shop_id))
    else:
        cur.execute("""
            SELECT shop_id, shop_nm
            FROM shop WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ?
              AND live_yn = 'Y'
            ORDER BY ISNULL(sort_no, 888), shop_nm
        """, (h_id, s_id))
    return _rows_to_dicts(cur)
