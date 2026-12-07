"""
weather_collector.py
기상청 날씨 데이터 수집기 (실시간 + ASOS 확정 통합)

사용법:
  python weather_collector.py                # 기본: 실시간(오늘) + ASOS(어제)
  python weather_collector.py --realtime     # 실시간만
  python weather_collector.py --asos         # ASOS 확정만
  python weather_collector.py --start 20260101 --end 20260131  # ASOS 기간 지정
  python weather_collector.py --backfill 365 # ASOS 과거 일괄
  python weather_collector.py --test         # 연결 테스트

윈도우 작업 스케줄러 (3회):
  06:10  python weather_collector.py          ← 실시간 + ASOS 확정
  10:00  python weather_collector.py          ← 실시간 + ASOS 확정
  17:00  python weather_collector.py          ← 실시간 + ASOS 확정

  프로그램: D:\\webCC\\backend\\venv\\Scripts\\python.exe
  인수:     D:\\webCC\\backend\\weather_collector.py
  시작위치: D:\\webCC\\backend

[CCSFG 2026-12-07] 센터 DB 날씨가 11-15 에서 멈춤(webCC 서버 예약 작업이 돌지 않은 것으로 봄) → CCSFG 서버가 직접 수집
  - 예약 등록: docs/deploy/server/weather_task.ps1 (작업 'CCSFG-Weather', E:\\CCSFG\\backend)
  - 저장할 센터: .env WEBCC_WEATHER_CENTER_IDS (비우면 WEBCC_CENTER_IDS 전부)
  - 기상청 API 가 가끔 500(APPLICATION_ERROR)을 내므로 3번까지 다시 시도, 기본 실행의 ASOS 는 7일 전~어제(빠진 날 메움, 저장은 날짜·관측소별 지우고 넣기라 겹쳐도 같음)
  - 기록 파일: logs\\weather_collector.log
"""

import os
import requests
import pyodbc
import argparse
import time
import logging
from datetime import datetime, timedelta
from dotenv import load_dotenv

# ============================================================
# .env 로드 → 설정 자동 구성
# ============================================================
load_dotenv()

# 기상청 API 키
ASOS_API_KEY = os.getenv("WEBCC_WEATHER_API_KEY", "")
FCST_API_KEY = os.getenv("WEBCC_WEATHER_FCST_API_KEY", "")

# API URL
ASOS_URL = "http://apis.data.go.kr/1360000/AsosDalyInfoService/getWthrDataList"
ULTRA_SRT_URL = "http://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst"

# 수집 대상 관측소 (주요 6곳)
TARGET_STATIONS = {
    "108": "서울",
    "112": "인천",
    "133": "대전",
    "143": "대구",
    "156": "광주",
    "159": "부산",
}

# 관측소(stn_id) → 초단기실황 격자좌표(nx, ny) 매핑
STN_TO_GRID = {
    "108": {"nx": 60, "ny": 127},
    "112": {"nx": 55, "ny": 124},
    "133": {"nx": 67, "ny": 100},
    "143": {"nx": 89, "ny": 90},
    "156": {"nx": 58, "ny": 74},
    "159": {"nx": 98, "ny": 76},
}


def _load_db_servers():
    servers = []
    center_ids = os.getenv("WEBCC_WEATHER_CENTER_IDS", "") or os.getenv("WEBCC_CENTER_IDS", "")
    for cid in center_ids.split(","):
        cid = cid.strip()
        if not cid:
            continue
        env_key = f"WEBCC_CENTER_DB_CONN_STR_{cid.replace('-', '_')}"
        conn_str = os.getenv(env_key, "")
        if conn_str:
            servers.append({"name": cid, "conn_str": conn_str})
    return servers


DB_SERVERS = _load_db_servers()

_LOG_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs")
os.makedirs(_LOG_DIR, exist_ok=True)
_LOG_FILE = os.path.join(_LOG_DIR, "weather_collector.log")
RETRY = 3


def _get_json(url, params, timeout):
    """기상청 API 호출 — 500·연결 오류는 2초·4초 쉬고 다시 (3번까지). 결과 코드가 00 이 아니면 None"""
    last = None
    for i in range(RETRY):
        try:
            resp = requests.get(url, params=params, timeout=timeout)
            resp.raise_for_status()
            data = resp.json()
            if data.get("response", {}).get("header", {}).get("resultCode") == "00":
                return data
            last = data.get("response", {}).get("header", {}).get("resultMsg", "결과 코드 오류")
        except Exception as e:
            last = e
        if i < RETRY - 1:
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"{RETRY}번 시도 실패: {str(last).split('?')[0]}")   # 주소 뒤(API 키)는 기록하지 않음

# ============================================================
# 로깅
# ============================================================
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler(_LOG_FILE, encoding="utf-8"),
    ],
)
log = logging.getLogger(__name__)


# ============================================================
# 공통: DB 저장 (DELETE + INSERT, data_source 포함)
# ============================================================
def save_one(cur, obs_dt, stn_id, avg_ta, max_ta, min_ta, sum_rn,
             avg_rhm, avg_ws, sum_ss_hr, iscs, weather_cd, data_source):
    """단일 레코드 DELETE + INSERT"""
    cur.execute(
        "DELETE FROM SYS_WEATHER_DAILY "
        "WHERE obs_dt = CAST(? AS VARCHAR(10)) AND stn_id = CAST(? AS VARCHAR(10))",
        obs_dt, stn_id,
    )
    cur.execute("""
        INSERT INTO SYS_WEATHER_DAILY
            (obs_dt, stn_id, avg_ta, max_ta, min_ta, sum_rn,
             avg_rhm, avg_ws, sum_ss_hr, iscs, weather_cd, data_source)
        VALUES (CAST(? AS VARCHAR(10)), CAST(? AS VARCHAR(10)),
                ?, ?, ?, ?, ?, ?, ?,
                CAST(? AS NVARCHAR(100)), CAST(? AS VARCHAR(10)),
                CAST(? AS CHAR(1)))
    """,
        obs_dt, stn_id,
        avg_ta, max_ta, min_ta, sum_rn,
        avg_rhm, avg_ws, sum_ss_hr, iscs, weather_cd, data_source,
    )


# ============================================================
# ASOS 확정 데이터 수집
# ============================================================
def classify_weather(sum_rn, min_ta, sum_ss_hr):
    sum_rn = float(sum_rn or 0)
    min_ta = float(min_ta or 0)
    sum_ss_hr = float(sum_ss_hr or 0)
    if sum_rn >= 30:
        return "HEAVY_RAIN"
    elif sum_rn > 0:
        return "SNOW" if min_ta <= 2 else "RAIN"
    elif sum_ss_hr > 6:
        return "SUNNY"
    else:
        return "CLOUDY"


def fetch_asos_api(stn_id, start_dt, end_dt):
    """ASOS 일자료 API 호출"""
    params = {
        "ServiceKey": ASOS_API_KEY,
        "pageNo": "1", "numOfRows": "999", "dataType": "JSON",
        "dataCd": "ASOS", "dateCd": "DAY",
        "startDt": start_dt, "endDt": end_dt, "stnIds": stn_id,
    }
    try:
        data = _get_json(ASOS_URL, params, 30)
        items = data.get("response", {}).get("body", {}).get("items", {}).get("item", [])
        if isinstance(items, dict):
            items = [items]
        return items or []
    except Exception as e:
        log.error(f"  ASOS API 오류 - {stn_id}: {e}")
        return []


def save_asos(conn, items, stn_id):
    """ASOS 데이터 DB 저장 (data_source='A')"""
    cur = conn.cursor()
    saved = 0
    for item in items:
        obs_dt = item.get("tm", "")
        if not obs_dt:
            continue

        def to_val(key):
            v = item.get(key)
            return None if v is None or v == "" or v == " " else v

        avg_ta = to_val("avgTa")
        max_ta = to_val("maxTa")
        min_ta = to_val("minTa")
        sum_rn = to_val("sumRn")
        avg_rhm = to_val("avgRhm")
        avg_ws = to_val("avgWs")
        sum_ss_hr = to_val("sumSsHr")
        iscs = to_val("iscs")
        weather_cd = classify_weather(sum_rn, min_ta, sum_ss_hr)

        try:
            save_one(cur, obs_dt, stn_id, avg_ta, max_ta, min_ta, sum_rn,
                     avg_rhm, avg_ws, sum_ss_hr, iscs, weather_cd, "A")
            saved += 1
        except pyodbc.Error as e:
            log.warning(f"    ASOS DB 오류 ({obs_dt}, {stn_id}): {e}")
    conn.commit()
    return saved


# ============================================================
# 초단기실황 실시간 수집
# ============================================================
def fetch_realtime_api(stn_id):
    """초단기실황 API 호출 → 현재 날씨 dict 반환"""
    grid = STN_TO_GRID.get(stn_id)
    if not grid:
        return None

    now = datetime.now()
    if now.minute < 40:
        now = now - timedelta(hours=1)
    base_date = now.strftime("%Y%m%d")
    base_time = now.strftime("%H00")

    params = {
        "ServiceKey": FCST_API_KEY,
        "pageNo": "1", "numOfRows": "10", "dataType": "JSON",
        "base_date": base_date, "base_time": base_time,
        "nx": grid["nx"], "ny": grid["ny"],
    }
    try:
        data = _get_json(ULTRA_SRT_URL, params, 10)
        items = data.get("response", {}).get("body", {}).get("items", {}).get("item", [])
        if not items:
            return None

        values = {}
        for item in items:
            values[item["category"]] = item["obsrValue"]

        temp = float(values.get("T1H", 0))
        pty = int(values.get("PTY", 0))
        reh = values.get("REH")
        rn1 = values.get("RN1")

        if pty == 0:
            weather_cd = "SUNNY"
        elif pty in (1, 4):
            weather_cd = "RAIN"
        elif pty == 2:
            weather_cd = "RAIN"
        elif pty == 3:
            weather_cd = "SNOW"
        else:
            weather_cd = "CLOUDY"

        obs_dt = f"{base_date[:4]}-{base_date[4:6]}-{base_date[6:]}"
        return {
            "obs_dt": obs_dt, "avg_ta": temp, "weather_cd": weather_cd,
            "avg_rhm": reh, "sum_rn": rn1,
        }
    except Exception as e:
        log.error(f"  실시간 API 오류 - {stn_id}: {e}")
        return None


def save_realtime(conn, rt_data, stn_id):
    """
    실시간 데이터 DB 저장 (data_source='R')
    단, 같은 날짜에 ASOS 확정('A')이 이미 있으면 덮어쓰지 않음
    """
    cur = conn.cursor()
    obs_dt = rt_data["obs_dt"]

    # ASOS 확정 데이터가 있는지 확인
    cur.execute(
        "SELECT data_source FROM SYS_WEATHER_DAILY WITH(NOLOCK) "
        "WHERE obs_dt = CAST(? AS VARCHAR(10)) AND stn_id = CAST(? AS VARCHAR(10))",
        obs_dt, stn_id,
    )
    row = cur.fetchone()
    if row and row[0] and str(row[0]).strip() == "A":
        # 확정 데이터가 이미 있으면 실시간으로 덮어쓰지 않음
        return 0

    try:
        save_one(cur, obs_dt, stn_id,
                 rt_data["avg_ta"], None, None, rt_data.get("sum_rn"),
                 rt_data.get("avg_rhm"), None, None, None,
                 rt_data["weather_cd"], "R")
        conn.commit()
        return 1
    except pyodbc.Error as e:
        log.warning(f"    실시간 DB 오류 ({obs_dt}, {stn_id}): {e}")
        return 0


# ============================================================
# 메인 수집 로직
# ============================================================
def get_connections():
    connections = []
    for svr in DB_SERVERS:
        try:
            conn = pyodbc.connect(svr["conn_str"], timeout=10)
            connections.append({"name": svr["name"], "conn": conn})
            log.info(f"  DB 연결 성공: {svr['name']}")
        except pyodbc.Error as e:
            log.error(f"  DB 연결 실패: {svr['name']} - {e}")
    return connections


def close_connections(connections):
    for db in connections:
        try:
            db["conn"].close()
        except Exception:
            pass


def collect_realtime():
    """초단기실황 → 오늘 날씨 DB 저장"""
    log.info("── 실시간 수집 시작 ──")
    connections = get_connections()
    if not connections:
        return

    for stn_id, stn_nm in TARGET_STATIONS.items():
        rt = fetch_realtime_api(stn_id)
        if not rt:
            log.info(f"  [{stn_nm}] 실시간 데이터 없음")
            continue

        log.info(f"  [{stn_nm}] {rt['avg_ta']}℃ {rt['weather_cd']}")
        for db in connections:
            try:
                cnt = save_realtime(db["conn"], rt, stn_id)
                if cnt:
                    log.info(f"    → {db['name']}: 실시간 저장")
                else:
                    log.info(f"    → {db['name']}: 확정 데이터 있어 스킵")
            except Exception as e:
                log.error(f"    → {db['name']}: 실시간 저장 실패 - {e}")
        time.sleep(0.3)

    close_connections(connections)
    log.info("── 실시간 수집 완료 ──")


def collect_asos(start_dt, end_dt):
    """ASOS 확정 일자료 → DB 저장"""
    log.info(f"── ASOS 수집 시작: {start_dt} ~ {end_dt} ──")
    connections = get_connections()
    if not connections:
        return

    for stn_id, stn_nm in TARGET_STATIONS.items():
        items = fetch_asos_api(stn_id, start_dt, end_dt)
        if not items:
            log.info(f"  [{stn_nm}] ASOS 데이터 없음")
            time.sleep(0.3)
            continue

        log.info(f"  [{stn_nm}] ASOS {len(items)}건")
        for db in connections:
            try:
                saved = save_asos(db["conn"], items, stn_id)
                log.info(f"    → {db['name']}: {saved}건 저장")
            except Exception as e:
                log.error(f"    → {db['name']}: ASOS 저장 실패 - {e}")
        time.sleep(0.5)

    close_connections(connections)
    log.info("── ASOS 수집 완료 ──")


def collect_all():
    """기본 실행: 실시간(오늘) + ASOS(어제) 동시 수집"""
    log.info(f"{'='*50}")
    log.info(f"날씨 수집 시작: {datetime.now().strftime('%Y-%m-%d %H:%M')}")
    log.info(f"{'='*50}")

    # 1. 실시간 (오늘 현재 날씨)
    collect_realtime()

    # 2. ASOS 확정 (7일 전 ~ 어제, 빠진 데이터 보완 — CCSFG 2026-12-07: 2일 → 7일, 며칠 못 돌아도 저절로 메움)
    week_ago = (datetime.now() - timedelta(days=7)).strftime("%Y%m%d")
    yesterday = (datetime.now() - timedelta(days=1)).strftime("%Y%m%d")
    collect_asos(week_ago, yesterday)

    log.info(f"{'='*50}")
    log.info("수집 완료")
    log.info(f"{'='*50}")


# ============================================================
# 테스트
# ============================================================
def test_connection():
    log.info("=== 연결 테스트 ===")

    # ASOS 테스트
    yesterday = (datetime.now() - timedelta(days=1)).strftime("%Y%m%d")
    log.info(f"1. ASOS API - 서울(108), {yesterday}")
    items = fetch_asos_api("108", yesterday, yesterday)
    if items:
        item = items[0]
        log.info(f"   ✅ ASOS 성공 - {item.get('tm')}, {item.get('avgTa')}℃")
    else:
        log.warning("   ⚠️ ASOS 데이터 없음 (아직 미확정일 수 있음)")

    # 실시간 테스트
    log.info("2. 초단기실황 API - 서울(108)")
    rt = fetch_realtime_api("108")
    if rt:
        log.info(f"   ✅ 실시간 성공 - {rt['obs_dt']} {rt['avg_ta']}℃ {rt['weather_cd']}")
    else:
        log.error("   ❌ 실시간 실패 - FCST API Key 확인")

    # DB 테스트
    log.info("3. DB 연결")
    for svr in DB_SERVERS:
        try:
            conn = pyodbc.connect(svr["conn_str"], timeout=10)
            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) FROM SYS_WEATHER_STATION WITH(NOLOCK)")
            cnt = cur.fetchone()[0]
            log.info(f"   ✅ {svr['name']}: 연결 성공 (관측소 {cnt}건)")
            conn.close()
        except pyodbc.Error as e:
            log.error(f"   ❌ {svr['name']}: 연결 실패 - {e}")

    log.info("=== 테스트 완료 ===")


# ============================================================
# 엔트리포인트
# ============================================================
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="기상청 날씨 데이터 수집기")
    parser.add_argument("--start", help="ASOS 시작일 (yyyyMMdd)")
    parser.add_argument("--end", help="ASOS 종료일 (yyyyMMdd)")
    parser.add_argument("--backfill", type=int, help="ASOS 과거 N일 일괄")
    parser.add_argument("--realtime", action="store_true", help="실시간만 수집")
    parser.add_argument("--asos", action="store_true", help="ASOS 확정만 수집 (어제)")
    parser.add_argument("--test", action="store_true", help="연결 테스트")
    args = parser.parse_args()

    if args.test:
        test_connection()

    elif args.realtime:
        collect_realtime()

    elif args.asos:
        yesterday = (datetime.now() - timedelta(days=1)).strftime("%Y%m%d")
        collect_asos(yesterday, yesterday)

    elif args.backfill:
        today = datetime.now()
        start = today - timedelta(days=args.backfill)
        current = start
        log.info(f"=== Backfill: 과거 {args.backfill}일 ===")
        while current < today:
            chunk_end = min(current + timedelta(days=30), today - timedelta(days=1))
            collect_asos(current.strftime("%Y%m%d"), chunk_end.strftime("%Y%m%d"))
            current = chunk_end + timedelta(days=1)
            time.sleep(1)

    elif args.start and args.end:
        collect_asos(args.start, args.end)

    else:
        # 기본: 실시간 + ASOS 동시
        collect_all()
