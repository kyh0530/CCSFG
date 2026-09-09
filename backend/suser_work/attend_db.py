"""모바일 출퇴근 - DB 함수
지오펜싱(매장 좌표 기준 반경) + 디바이스 정보 기록.
스케줄 보정·지각/조퇴 판단은 추후 확장 (현재는 실제 시각 그대로 저장).
"""
from __future__ import annotations
from datetime import datetime, date
from decimal import Decimal
from math import asin, cos, radians, sin, sqrt
from typing import Any, Dict, Optional

import pyodbc


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """두 GPS 좌표 간 거리(m). Haversine 공식."""
    r = 6371000.0  # 지구 반지름(m)
    p1, p2 = radians(lat1), radians(lat2)
    dp = radians(lat2 - lat1)
    dl = radians(lng2 - lng1)
    a = sin(dp / 2) ** 2 + cos(p1) * cos(p2) * sin(dl / 2) ** 2
    c = 2 * asin(sqrt(a))
    return r * c


def _to_float(v) -> Optional[float]:
    if v is None:
        return None
    if isinstance(v, Decimal):
        return float(v)
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def fetch_shop_geo(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> Optional[Dict[str, Any]]:
    """매장 좌표·반경 조회. 좌표 미등록(NULL)이면 None 반환."""
    cur = conn.cursor()
    cur.execute(
        "SELECT TOP 1 shop_lat, shop_lng, ISNULL(shop_geo_radius, 100) AS radius, shop_nm "
        "FROM shop WITH(NOLOCK) "
        "WHERE h_id = ? AND s_id = ? AND shop_id = ?",
        (h_id, s_id, shop_id),
    )
    row = cur.fetchone()
    if not row:
        return None
    lat = _to_float(row[0])
    lng = _to_float(row[1])
    if lat is None or lng is None:
        return None  # 좌표 미등록 매장 → 출퇴근 불가
    return {
        "lat": lat,
        "lng": lng,
        "radius": int(row[2] or 100),
        "shop_nm": str(row[3]).strip() if row[3] else "",
    }


def _date_to_str(d) -> str:
    """date/datetime/문자열 → 'YYYY-MM-DD' 문자열 변환.
    레거시 'SQL Server' ODBC 드라이버는 datetime.date 객체 바인딩을 지원하지 않음 (HYC00).
    SQL Server는 'YYYY-MM-DD' 문자열을 자동으로 datetime으로 캐스팅하므로 안전."""
    if d is None:
        return ""
    if hasattr(d, 'strftime'):
        return d.strftime('%Y-%m-%d')
    return str(d)[:10]


def fetch_today_work(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                     suser_id: str, work_date, started_only: bool = False) -> Optional[Dict[str, Any]]:
    """당일 SUSER_WORK 마지막 레코드 (SUW_NO 최대) 조회.

    started_only=True 면 '실제로 출근한' 행(SUW_FM_TM IS NOT NULL)만 본다.
    근무표에서 시프트만 배정된 행은 SUW_FM_TM이 비어 있는데, 이를 걸러내지 않으면
    출근하지도 않은 직원이 '근무중'으로 보인다.
    """
    cur = conn.cursor()
    cur.execute(
        """
        SELECT TOP 1
               SUW_NO, SUW_DT, SUW_FM_TM, SUW_TO_TM, SUW_REAL_FM_TM, SUW_REAL_TO_TM,
               SUW_FM_LAT, SUW_FM_LNG, SUW_TO_LAT, SUW_TO_LNG,
               SUW_HIS
          FROM SUSER_WORK WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ?
           AND SUW_DT = ?
           AND ISNULL(LIVE_YN, 'Y') = 'Y'
           AND (? = 0 OR SUW_FM_TM IS NOT NULL)
         ORDER BY SUW_NO DESC
        """,
        (h_id, s_id, shop_id, suser_id, _date_to_str(work_date),
         1 if started_only else 0),
    )
    row = cur.fetchone()
    if not row:
        return None
    cols = [d[0] for d in cur.description]
    def _conv(v):
        if v is None:
            return None
        if hasattr(v, 'isoformat'):
            return v.isoformat()
        if isinstance(v, Decimal):
            return float(v)
        return v
    return {c: _conv(v) for c, v in zip(cols, row)}


def _append_his(prev: Optional[str], line: str) -> str:
    """SUW_HIS에 한 줄 추가. 500자 한계라 오래된 줄은 자동 절단."""
    base = (prev or "").strip()
    new = f"{base}\n{line}" if base else line
    return new[-500:]


def check_in(conn: pyodbc.Connection, *,
             h_id: str, s_id: str, shop_id: str, suser_id: str,
             lat: float, lng: float, accuracy: int,
             ip: str, dev_id: str = "") -> Dict[str, Any]:
    """출근 처리.
    1) 매장 좌표 조회 + 거리 검증
    2) 당일 '출근했는데 아직 퇴근 안 한' 기록 있으면 에러 (이미 출근 상태)
    3) 근무표에서 시프트만 배정된 행(출근시간 비어 있음)이 있으면 그 행을 채운다.
       없으면 SUSER_WORK INSERT (SUW_NO = MAX+1)
       → 시프트 배정과 실제 출퇴근이 한 행으로 유지되어 조회 화면에서 시프트가 같이 보인다.
    """
    geo = fetch_shop_geo(conn, h_id, s_id, shop_id)
    if not geo:
        raise ValueError("매장 좌표가 등록되지 않았습니다. 관리자에게 문의하세요.")

    dist = int(round(haversine_m(geo['lat'], geo['lng'], lat, lng)))
    if dist > geo['radius']:
        raise ValueError(
            f"매장에서 {dist}m 떨어져 있습니다. "
            f"출근 허용 반경({geo['radius']}m) 안에서 다시 시도하세요."
        )

    now = datetime.now()
    today = now.date()
    today_s = _date_to_str(today)            # 레거시 드라이버 바인딩용 문자열
    now_s = now.strftime('%Y-%m-%d %H:%M:%S')  # datetime도 문자열로 안전 변환

    cur = conn.cursor()
    # 당일 '출근 후 미퇴근' 기록 확인 (근무표 배정만 된 행은 출근이 아니므로 제외)
    cur.execute(
        "SELECT TOP 1 SUW_NO FROM SUSER_WORK WITH(NOLOCK) "
        "WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ? "
        "  AND SUW_DT = ? AND SUW_FM_TM IS NOT NULL AND SUW_TO_TM IS NULL "
        "  AND ISNULL(LIVE_YN, 'Y') = 'Y'",
        (h_id, s_id, shop_id, suser_id, today_s),
    )
    if cur.fetchone():
        raise ValueError("이미 출근 상태입니다. 퇴근 후 다시 출근하세요.")

    his = _append_his(
        None,
        f"[{now:%Y-%m-%d %H:%M:%S}] 출근 (거리:{dist}m, GPS정확도:{accuracy}m)"
    )

    # 근무표에서 배정만 된 행(출퇴근 모두 비어 있음) 찾기 → 있으면 그 행에 출근 기록
    cur.execute(
        "SELECT TOP 1 SUW_NO FROM SUSER_WORK WITH(NOLOCK) "
        "WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ? "
        "  AND SUW_DT = ? AND SUW_FM_TM IS NULL AND SUW_TO_TM IS NULL "
        "  AND ISNULL(LIVE_YN, 'Y') = 'Y' "     # 삭제(LIVE_YN='N')된 행은 재사용하지 않음
        "ORDER BY SUW_NO",
        (h_id, s_id, shop_id, suser_id, today_s),
    )
    skd_row = cur.fetchone()

    if skd_row:
        suw_no = int(skd_row[0])
        cur.execute(
            """
            UPDATE SUSER_WORK
               SET SUW_FM_TM      = ?,
                   SUW_REAL_FM_TM = ?,
                   SUW_FM_LAT     = ?,
                   SUW_FM_LNG     = ?,
                   SUW_FM_ACC     = ?,
                   SUW_FM_DIST    = ?,
                   SUW_FM_DEVID   = ?,
                   SUW_FM_IP      = ?,
                   SUW_HIS        = ?,
                   LIVE_YN        = 'Y',
                   MOD_USRID      = ?,
                   MOD_DT         = GETDATE()
             WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ?
               AND SUW_DT = ? AND SUW_NO = ?
            """,
            (now_s, now_s,
             lat, lng, accuracy, dist,
             (dev_id or None), ip[:45],
             his, suser_id,
             h_id, s_id, shop_id, suser_id, today_s, suw_no),
        )
    else:
        # SUW_NO 채번 (당일 MAX + 1)
        cur.execute(
            "SELECT ISNULL(MAX(SUW_NO), 0) + 1 FROM SUSER_WORK WITH(NOLOCK) "
            "WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ? AND SUW_DT = ?",
            (h_id, s_id, shop_id, suser_id, today_s),
        )
        suw_no = int(cur.fetchone()[0])

        cur.execute(
            """
            INSERT INTO SUSER_WORK
                (H_ID, S_ID, SHOP_ID, SUSER_ID, SUW_DT, SUW_NO,
                 SUW_FM_TM, SUW_REAL_FM_TM,
                 SUW_FM_LAT, SUW_FM_LNG, SUW_FM_ACC, SUW_FM_DIST,
                 SUW_FM_DEVID, SUW_FM_IP,
                 SUW_HIS, LIVE_YN, CRET_USRID, CRET_DT)
            VALUES (?, ?, ?, ?, ?, ?,
                    ?, ?,
                    ?, ?, ?, ?,
                    ?, ?,
                    ?, 'Y', ?, GETDATE())
            """,
            (h_id, s_id, shop_id, suser_id, today_s, suw_no,
             now_s, now_s,
             lat, lng, accuracy, dist,
             (dev_id or None), ip[:45],
             his, suser_id),
        )
    conn.commit()

    return {
        "ok": True,
        "suw_no": suw_no,
        "suw_dt": today.isoformat(),
        "suw_fm_tm": now.isoformat(),
        "distance_m": dist,
        "shop_nm": geo['shop_nm'],
    }


def check_out(conn: pyodbc.Connection, *,
              h_id: str, s_id: str, shop_id: str, suser_id: str,
              lat: float, lng: float, accuracy: int,
              ip: str, dev_id: str = "") -> Dict[str, Any]:
    """퇴근 처리.
    1) 매장 좌표 + 거리 검증
    2) 당일 미퇴근 기록 조회 → 없으면 에러
    3) SUSER_WORK UPDATE (SUW_TO_TM 외 + 총분/위치/디바이스 기록)
    """
    geo = fetch_shop_geo(conn, h_id, s_id, shop_id)
    if not geo:
        raise ValueError("매장 좌표가 등록되지 않았습니다. 관리자에게 문의하세요.")

    dist = int(round(haversine_m(geo['lat'], geo['lng'], lat, lng)))
    if dist > geo['radius']:
        raise ValueError(
            f"매장에서 {dist}m 떨어져 있습니다. "
            f"퇴근 허용 반경({geo['radius']}m) 안에서 다시 시도하세요."
        )

    now = datetime.now()
    today = now.date()
    today_s = _date_to_str(today)
    now_s = now.strftime('%Y-%m-%d %H:%M:%S')

    cur = conn.cursor()
    cur.execute(
        # 근무표 배정만 된 행(SUW_FM_TM 비어 있음)은 퇴근 대상이 아니므로 제외
        "SELECT TOP 1 SUW_NO, SUW_FM_TM, SUW_HIS "
        "FROM SUSER_WORK WITH(NOLOCK) "
        "WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ? "
        "  AND SUW_DT = ? AND SUW_FM_TM IS NOT NULL AND SUW_TO_TM IS NULL "
        "  AND ISNULL(LIVE_YN, 'Y') = 'Y' "
        "ORDER BY SUW_NO DESC",
        (h_id, s_id, shop_id, suser_id, today_s),
    )
    row = cur.fetchone()
    if not row:
        raise ValueError("오늘 출근 기록이 없습니다. 먼저 출근하세요.")

    suw_no = int(row[0])
    fm_tm = row[1]
    prev_his = row[2]

    tot_min = 0
    if fm_tm:
        tot_min = max(0, int((now - fm_tm).total_seconds() / 60))

    his = _append_his(
        prev_his,
        f"[{now:%Y-%m-%d %H:%M:%S}] 퇴근 (거리:{dist}m, 총:{tot_min}분)"
    )

    cur.execute(
        """
        UPDATE SUSER_WORK
           SET SUW_TO_TM = ?,
               SUW_REAL_TO_TM = ?,
               SUW_TOT_TM = ?,
               SUW_TO_LAT = ?,
               SUW_TO_LNG = ?,
               SUW_TO_ACC = ?,
               SUW_TO_DIST = ?,
               SUW_TO_DEVID = ?,
               SUW_TO_IP = ?,
               SUW_HIS = ?,
               MOD_USRID = ?,
               MOD_DT = GETDATE()
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ?
           AND SUW_DT = ? AND SUW_NO = ?
        """,
        (now_s, now_s, tot_min,
         lat, lng, accuracy, dist,
         (dev_id or None), ip[:45],
         his, suser_id,
         h_id, s_id, shop_id, suser_id, today_s, suw_no),
    )
    conn.commit()

    return {
        "ok": True,
        "suw_no": suw_no,
        "suw_dt": today.isoformat(),
        "suw_to_tm": now.isoformat(),
        "tot_min": tot_min,
        "distance_m": dist,
        "shop_nm": geo['shop_nm'],
    }


def fetch_today_status(conn: pyodbc.Connection, *,
                       h_id: str, s_id: str, shop_id: str, suser_id: str) -> Dict[str, Any]:
    """오늘 출퇴근 상태 조회 (버튼 토글용).
    상태: 'NONE'(미출근) / 'IN'(출근, 미퇴근) / 'OUT'(퇴근 완료)
    근무표에 시프트만 배정된 행은 출근으로 보지 않는다 (started_only=True).
    """
    today = date.today()
    last = fetch_today_work(conn, h_id, s_id, shop_id, suser_id, today, started_only=True)
    if not last:
        return {"status": "NONE", "today": today.isoformat()}
    status = "OUT" if last.get("SUW_TO_TM") else "IN"
    return {
        "status": status,
        "today": today.isoformat(),
        "suw_no": last.get("SUW_NO"),
        "suw_fm_tm": last.get("SUW_FM_TM"),
        "suw_to_tm": last.get("SUW_TO_TM"),
    }
