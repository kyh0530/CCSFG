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

※ endpoint 로 기기를 찾을 때는 _find_sub_id() 를 쓴다 (해시 → 못 찾으면 본문 비교, 이후 수정·삭제는 PK id 로).
  해시 비교만 쓰면 이미 등록된 휴대폰을 못 찾아 INSERT → UX_push_sub_usrid_endpoint 중복 오류(2601) 가 났다
  (common_db.get_conn 이 문자열을 utf-8 varchar 로 보내 NVARCHAR 해시와 어긋남 등). 2026-10-01 AI 브리핑 알림 켜기에서 발견 —
  같은 기기로 다시 구독하면 재고 알림도 같은 오류였음. 그래도 중복이 나면 "이미 등록됨"으로 보고 넘어간다.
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


# ── 기기(endpoint) 찾기 ──

def _find_sub_id(cur, usrid: str, endpoint: str):
    """이 사용자의 기기 중 endpoint 가 같은 행 id (없으면 None).
    1) 해시 계산열로 찾고  2) 못 찾으면 이 사용자 기기들 안에서 endpoint 본문을 직접 비교한다.
    2026-10-01: 해시 비교만으로는 이미 등록된 휴대폰을 못 찾아 INSERT → 중복(2601) 이 났다
    (파라미터 인코딩·계산열 정의 차이). 사용자당 기기는 몇 대라 본문 비교 부담은 없다 (usrid 로 좁힌 뒤 비교)."""
    cur.execute("""
        SELECT id FROM push_subscription WITH(NOLOCK)
        WHERE usrid = ?
          AND endpoint_hash = CONVERT(VARBINARY(32), HASHBYTES('SHA2_256', CAST(? AS NVARCHAR(4000))))
    """, (usrid, endpoint))
    row = cur.fetchone()
    if row:
        return row[0]
    cur.execute("""
        SELECT id FROM push_subscription WITH(NOLOCK)
        WHERE usrid = ?
          AND CAST(endpoint AS NVARCHAR(4000)) = CAST(? AS NVARCHAR(4000))
    """, (usrid, endpoint))
    row = cur.fetchone()
    return row[0] if row else None


# ── 구독 조회 (해당 사용자의 현재 기기) ──

def fetch_subscription(conn: pyodbc.Connection, usrid: str, endpoint: str):
    """특정 사용자 + 특정 endpoint 구독 정보 1건"""
    cur = conn.cursor()
    sub_id = _find_sub_id(cur, usrid, endpoint)
    if sub_id is None:
        return None
    cur.execute("""
        SELECT id, usrid, h_id, s_id, shop_ids,
               endpoint, p256dh, auth,
               alert_stock_yn,
               cret_dt, mod_dt
        FROM push_subscription WITH(NOLOCK)
        WHERE id = ?
    """, (sub_id,))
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

    # 기존 구독 존재 여부 확인 (해시 → 못 찾으면 본문 비교)
    sub_id = _find_sub_id(cur, usrid, endpoint)

    if sub_id is not None:
        # UPDATE (PK 로)
        cur.execute("""
            UPDATE push_subscription
            SET h_id = ?, s_id = ?, shop_ids = ?,
                p256dh = ?, auth = ?,
                alert_stock_yn = ?,
                alert_hours = ?,
                mod_dt = GETDATE()
            WHERE id = ?
        """, (h_id, s_id, shop_ids, p256dh, auth,
              alert_stock_yn, alert_hours, sub_id))
    else:
        # INSERT
        try:
            cur.execute("""
                INSERT INTO push_subscription
                    (usrid, h_id, s_id, shop_ids, endpoint, p256dh, auth,
                     alert_stock_yn, alert_hours, cret_dt, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), GETDATE())
            """, (usrid, h_id, s_id, shop_ids, endpoint, p256dh, auth,
                  alert_stock_yn, alert_hours))
        except pyodbc.IntegrityError:
            # 위 두 방법으로도 못 찾았지만 같은 기기가 이미 등록돼 있다 (고유 인덱스 usrid+endpoint 해시)
            # → 등록은 이미 된 것으로 본다. 알림 종류·시간 설정은 update_alert_settings(사용자 단위)가 맞춘다.
            conn.rollback()
            return {"ok": True, "already": True}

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
    sub_id = _find_sub_id(cur, usrid, endpoint)
    if sub_id is None:
        return {"ok": True, "deleted": 0}
    cur.execute("DELETE FROM push_subscription WHERE id = ?", (sub_id,))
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
