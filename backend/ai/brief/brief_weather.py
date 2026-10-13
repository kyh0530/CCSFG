"""AI 매출 브리핑 - 기상청 단기예보 (오늘·내일 날씨)

· API: 공공데이터포털 기상청 단기예보 VilageFcstInfoService_2.0/getVilageFcst
       키는 기존 날씨 수집(weather_collector.py)과 같은 WEBCC_WEATHER_FCST_API_KEY (같은 서비스의 다른 기능)
· 격자: 매장 위경도(shop_lat/shop_lng, 매장등록 화면 카카오 지오코딩) → 기상청 격자(nx, ny).
        좌표가 없으면 매장 등록에서 고른 관측소(stn_id)의 격자, 그것도 없으면 예보를 말하지 않는다 (예전엔 서울).
        브리핑 설정(ai_brief_target.wthr_nx/ny)이 있으면 그 값.
· 캐시: 공통 DB ai_brief_weather (격자 × 날짜). 같은 격자 매장은 한 번만 받는다. 더 새 발표가 나오면 다시 받는다.
· 어제·과거 실제 날씨는 센터 DB SYS_WEATHER_DAILY (weather_collector.py 가 채움, 관측소 6곳) — brief_db.weather_hist
  매장이 관측소 6곳 중 한 곳에서 WX_STN_MAX_KM(20km) 안일 때만 쓴다 (station_for)
"""
import logging
import math
import os
from datetime import date, datetime, timedelta

from ai.brief import brief_store

log = logging.getLogger(__name__)

_URL = "http://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst"
_BASE_HOURS = (2, 5, 8, 11, 14, 17, 20, 23)       # 발표 시각 (각 +10분 뒤부터 조회 가능)

# 관측소 → 격자 (weather_collector.STN_TO_GRID 와 같은 값 — 그 파일은 실행 시 .env·로그 파일을 열어 import 하지 않는다)
STN_TO_GRID = {"108": (60, 127), "112": (55, 124), "133": (67, 100),
               "143": (89, 90), "156": (58, 74), "159": (98, 76)}

_SKY = {"1": "맑음", "3": "구름 많음", "4": "흐림"}
_PTY = {"1": "비", "2": "비나 눈", "3": "눈", "4": "소나기"}


def latlon_to_grid(lat: float, lon: float) -> tuple:
    """위경도 → 기상청 격자 (기상청 공개 변환식, LCC 투영)."""
    re_, grid = 6371.00877, 5.0
    slat1, slat2, olon, olat = 30.0, 60.0, 126.0, 38.0
    xo, yo = 43, 136
    rad = math.pi / 180.0
    re = re_ / grid
    s1, s2, ol, oa = slat1 * rad, slat2 * rad, olon * rad, olat * rad
    sn = math.tan(math.pi * 0.25 + s2 * 0.5) / math.tan(math.pi * 0.25 + s1 * 0.5)
    sn = math.log(math.cos(s1) / math.cos(s2)) / math.log(sn)
    sf = math.tan(math.pi * 0.25 + s1 * 0.5)
    sf = math.pow(sf, sn) * math.cos(s1) / sn
    ro = math.tan(math.pi * 0.25 + oa * 0.5)
    ro = re * sf / math.pow(ro, sn)
    ra = math.tan(math.pi * 0.25 + lat * rad * 0.5)
    ra = re * sf / math.pow(ra, sn)
    theta = lon * rad - ol
    if theta > math.pi:
        theta -= 2.0 * math.pi
    if theta < -math.pi:
        theta += 2.0 * math.pi
    theta *= sn
    return int(math.floor(ra * math.sin(theta) + xo + 0.5)), int(math.floor(ro - ra * math.cos(theta) + yo + 0.5))


# 실측 날씨를 모으는 관측소 6곳의 위치 (기상청 ASOS 지점 위경도) — 매장이 관측소에서 얼마나 떨어졌는지 잰다
STN_LATLON = {"108": (37.5714, 126.9658), "112": (37.4777, 126.6249), "133": (36.3720, 127.3721),
              "143": (35.8780, 128.6530), "156": (35.1729, 126.8916), "159": (35.1047, 129.0320)}


def _latlon(shop: dict):
    lat, lng = shop.get("shop_lat"), shop.get("shop_lng")
    return (lat, lng) if lat and lng and 33.0 < lat < 39.0 and 124.0 < lng < 132.0 else None


def _km(a: tuple, b: tuple) -> float:
    la1, lo1, la2, lo2 = (math.radians(x) for x in (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(h))


def station_for(shop: dict, max_km: float):
    """지난 날짜 실측 날씨에 쓸 관측소 → stn_id / 믿을 만한 관측소가 없으면 None (그 매장은 실측 날씨를 말하지 않는다).
    관측소가 6곳(서울·인천·대전·대구·광주·부산)뿐이라 수원·파주 매장에 서울 날씨를 말하던 것 (2026-10-02 사용자:
    6곳에 해당하지 않으면 안 나오는 게 좋다).
      · 매장 좌표가 있으면: 매장에 지정한 관측소, 아니면 가장 가까운 관측소가 max_km 안일 때만
      · 좌표가 없으면: 매장 등록에서 관측소를 직접 고른 매장만 (미지정은 예전처럼 서울로 보지 않는다)"""
    if not shop:
        return None
    set_stn = str(shop.get("stn_id") or "").strip() if shop.get("stn_set") else ""
    pos = _latlon(shop)
    if not pos:
        return set_stn or None
    if set_stn in STN_LATLON and _km(pos, STN_LATLON[set_stn]) <= max_km:
        return set_stn
    near = min(STN_LATLON, key=lambda s: _km(pos, STN_LATLON[s]))
    return near if _km(pos, STN_LATLON[near]) <= max_km else None


def grid_of(target: dict, shop: dict, max_km: float = 20):
    """오늘 예보를 받을 격자 → (nx, ny) / 위치를 모르면 None (예보를 말하지 않는다).
    브리핑 설정 격자 > 매장 좌표(그 동네 격자) > 믿을 만한 관측소의 격자. 예전엔 모르면 서울이었다."""
    if target.get("wthr_nx") and target.get("wthr_ny"):
        return int(target["wthr_nx"]), int(target["wthr_ny"])
    pos = _latlon(shop or {})
    if pos:
        return latlon_to_grid(*pos)
    stn = station_for(shop or {}, max_km)
    return STN_TO_GRID.get(stn) if stn else None


def latest_base(now: datetime) -> datetime:
    """지금 조회할 수 있는 가장 최근 발표 시각."""
    t = now - timedelta(minutes=10)
    for h in reversed(_BASE_HOURS):
        if t.hour >= h:
            return t.replace(hour=h, minute=0, second=0, microsecond=0)
    prev = t - timedelta(days=1)
    return prev.replace(hour=23, minute=0, second=0, microsecond=0)


def _fetch(nx: int, ny: int, base: datetime) -> list:
    key = (os.getenv("WEBCC_WEATHER_FCST_API_KEY", "") or "").strip()
    if not key:
        raise RuntimeError("날씨 API 키(WEBCC_WEATHER_FCST_API_KEY) 없음")
    import requests
    params = {"ServiceKey": key, "pageNo": "1", "numOfRows": "1000", "dataType": "JSON",
              "base_date": base.strftime("%Y%m%d"), "base_time": base.strftime("%H%M"), "nx": nx, "ny": ny}
    resp = requests.get(_URL, params=params, timeout=10)
    resp.raise_for_status()
    data = resp.json()
    header = data.get("response", {}).get("header", {})
    if header.get("resultCode") != "00":
        raise RuntimeError(f"날씨 API 오류 {header.get('resultCode')} {header.get('resultMsg')}")
    return data.get("response", {}).get("body", {}).get("items", {}).get("item", []) or []


def _summarize(items: list) -> dict:
    """{date_str: 하루 요약} — sky(낮 대표), rain/snow, pop_max, tmx, tmn, hours{hh: {tmp, pty, pop, sky}}."""
    days: dict = {}
    for it in items:
        d = it.get("fcstDate") or ""
        hh = int((it.get("fcstTime") or "0000")[:2])
        cat, val = it.get("category"), it.get("fcstValue")
        day = days.setdefault(f"{d[:4]}-{d[4:6]}-{d[6:8]}", {"hours": {}})
        h = day["hours"].setdefault(hh, {})
        if cat == "TMP":
            h["tmp"] = _f(val)
        elif cat == "PTY":
            h["pty"] = str(val)
        elif cat == "POP":
            h["pop"] = _f(val)
        elif cat == "SKY":
            h["sky"] = str(val)
        elif cat == "TMX":
            day["tmx"] = _f(val)
        elif cat == "TMN":
            day["tmn"] = _f(val)
    out = {}
    for d, day in days.items():
        hours = day["hours"]
        tmps = [h["tmp"] for h in hours.values() if h.get("tmp") is not None]
        tmx = day.get("tmx") if day.get("tmx") is not None else (max(tmps) if tmps else None)
        tmn = day.get("tmn") if day.get("tmn") is not None else (min(tmps) if tmps else None)
        biz = {k: v for k, v in hours.items() if 8 <= k <= 22}
        ptys = {h.get("pty") for h in biz.values() if h.get("pty") not in (None, "0")}
        pops = [h["pop"] for h in biz.values() if h.get("pop") is not None]
        skies = [h.get("sky") for k, h in biz.items() if 9 <= k <= 18 and h.get("sky")]
        sky = max(set(skies), key=skies.count) if skies else None
        out[d] = {
            "tmx": tmx, "tmn": tmn, "pop_max": max(pops) if pops else None,
            "rain": bool(ptys & {"1", "2", "4"}), "snow": bool(ptys & {"2", "3"}),
            "pty_nm": "·".join(sorted({_PTY[p] for p in ptys if p in _PTY})) or None,
            "sky_nm": _SKY.get(sky or "", None),
            "hours": {str(k): v for k, v in sorted(hours.items())},
        }
    return out


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def forecast(nx: int, ny: int, dates: list, now: datetime = None) -> dict:
    """{date_str: 하루 요약 or None}. 캐시가 최신 발표면 API 를 부르지 않는다. 실패하면 캐시(있으면)를 쓴다."""
    now = now or datetime.now()
    want = [d if isinstance(d, date) else datetime.strptime(d, "%Y-%m-%d").date() for d in dates]
    base = latest_base(now)
    try:
        cached = brief_store.get_weather(nx, ny, want)
    except Exception:
        cached = {}
    out = {d.isoformat(): (cached.get(d) or {}).get("data") for d in want}
    fresh = all(cached.get(d) and cached[d]["base_dt"] >= base for d in want if d >= base.date())
    if fresh and all(out.values()):
        return out
    try:
        days = _summarize(_fetch(nx, ny, base))
    except Exception as e:
        log.warning("날씨 예보 조회 실패 (%s,%s): %s", nx, ny, e)
        return out
    for d_str, summary in days.items():
        d = datetime.strptime(d_str, "%Y-%m-%d").date()
        try:
            brief_store.put_weather(nx, ny, d, base, summary)
        except Exception:
            pass
        if d_str in out:
            out[d_str] = summary
    return out


def describe(day: dict) -> str:
    """듣기용 한 줄: '비 예보, 강수확률 80%, 최고 18도' / '맑음, 최고 22도'."""
    if not day:
        return ""
    parts = []
    if day.get("pty_nm"):
        pop = day.get("pop_max")
        parts.append(f"{day['pty_nm']} 예보" + (f", 강수확률 {int(pop)}%" if pop else ""))
    elif day.get("sky_nm"):
        parts.append(day["sky_nm"])
    if day.get("tmx") is not None:
        parts.append(f"최고 {int(round(day['tmx']))}도")
    if day.get("tmn") is not None and day.get("tmn") <= 0:
        parts.append(f"최저 {int(round(day['tmn']))}도")
    return ", ".join(parts)
