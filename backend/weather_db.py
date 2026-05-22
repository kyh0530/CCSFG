"""
weather_db.py
날씨 조회 - DB 함수 (읽기 전용)
"""
import pyodbc


def fetch_user_stn_id(conn: pyodbc.Connection, ccu_st: str,
                      h_id: str, s_id: str, b_id: str, shop_id: str) -> str:
    """
    사용자 권한(ccu_st)에 따라 소속 테이블에서 stn_id 조회
    - H: HEADQUARTERS, B: SUBSIDIARY, R: BRANCH, S: SHOP
    - 그 외 또는 NULL → 서울(108) 기본값
    """
    DEFAULT_STN = "108"
    cur = conn.cursor()
    stn_id = None

    if ccu_st == "H" and h_id:
        cur.execute(
            "SELECT stn_id FROM HEADQUARTERS WITH(NOLOCK) "
            "WHERE h_id = CAST(? AS VARCHAR(20))",
            h_id,
        )
        row = cur.fetchone()
        if row and row[0]:
            stn_id = str(row[0]).strip()

    elif ccu_st == "B" and h_id and s_id:
        cur.execute(
            "SELECT stn_id FROM SUBSIDIARY WITH(NOLOCK) "
            "WHERE h_id = CAST(? AS VARCHAR(20)) AND s_id = CAST(? AS VARCHAR(20))",
            h_id, s_id,
        )
        row = cur.fetchone()
        if row and row[0]:
            stn_id = str(row[0]).strip()

    elif ccu_st == "R" and h_id and s_id and b_id:
        cur.execute(
            "SELECT stn_id FROM BRANCH WITH(NOLOCK) "
            "WHERE h_id = CAST(? AS VARCHAR(20)) AND s_id = CAST(? AS VARCHAR(20)) "
            "AND b_id = CAST(? AS VARCHAR(20))",
            h_id, s_id, b_id,
        )
        row = cur.fetchone()
        if row and row[0]:
            stn_id = str(row[0]).strip()

    elif ccu_st == "S" and h_id and s_id and shop_id:
        cur.execute(
            "SELECT stn_id FROM SHOP WITH(NOLOCK) "
            "WHERE h_id = CAST(? AS VARCHAR(20)) AND s_id = CAST(? AS VARCHAR(20)) "
            "AND shop_id = CAST(? AS VARCHAR(20))",
            h_id, s_id, shop_id,
        )
        row = cur.fetchone()
        if row and row[0]:
            stn_id = str(row[0]).strip()

    return stn_id or DEFAULT_STN


def fetch_latest_weather(conn: pyodbc.Connection, stn_id: str) -> dict:
    """
    DB에서 최신 날씨 1건 조회
    - data_source='R'이면 실시간, 'A'이면 확정
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1
            d.obs_dt,
            d.stn_id,
            s.stn_nm,
            d.avg_ta,
            d.sum_rn,
            d.avg_rhm,
            d.weather_cd,
            CASE d.weather_cd
                WHEN 'SUNNY'      THEN N'맑음'
                WHEN 'CLOUDY'     THEN N'흐림'
                WHEN 'RAIN'       THEN N'비'
                WHEN 'SNOW'       THEN N'눈'
                WHEN 'HEAVY_RAIN' THEN N'폭우'
                ELSE N'맑음'
            END AS weather_nm,
            ISNULL(d.data_source, 'A') AS data_source
        FROM SYS_WEATHER_DAILY d WITH(NOLOCK)
        JOIN SYS_WEATHER_STATION s WITH(NOLOCK) ON d.stn_id = s.stn_id
        WHERE d.stn_id = CAST(? AS VARCHAR(10))
        ORDER BY d.obs_dt DESC
    """, stn_id)

    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return {
            "obs_dt": "",
            "stn_id": stn_id,
            "stn_nm": "",
            "avg_ta": None,
            "weather_cd": "SUNNY",
            "weather_nm": "맑음",
            "source": "none",
        }

    result = {}
    for col, val in zip(columns, row):
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        if val is not None and isinstance(val, str):
            val = val.strip()
        result[col] = val

    # 프론트에서 구분용: R→realtime, A→db
    ds = result.pop("data_source", "A")
    result["source"] = "realtime" if ds == "R" else "db"

    return result


def fetch_weather_stations(conn: pyodbc.Connection) -> list:
    """
    기상관측소 목록 (매장 등록 화면 드롭다운용)
    - SYS_WEATHER_STATION 의 모든 활성 관측소
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT stn_id, stn_nm
          FROM SYS_WEATHER_STATION WITH(NOLOCK)
         ORDER BY stn_id
    """)
    cols = [d[0].lower() for d in cur.description]
    return [
        {col: (val.strip() if isinstance(val, str) else val) for col, val in zip(cols, row)}
        for row in cur.fetchall()
    ]
