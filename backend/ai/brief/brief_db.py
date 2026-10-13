"""AI 매출 브리핑 - 센터 DB(SQL Server) 조회 (SELECT 전용)

규칙
  · 모든 SELECT 에 WITH(NOLOCK). 매장 단위는 (h_id, s_id, shop_id, bsn_dt) 키 Seek, 본사 단위는 shop 을 기준으로
    매장마다 Seek 되게 JOIN 한다 (dashboard_db.fetch_open_rows 와 같은 방식). #temp 금지 → CTE 1회 + Python 집계.
  · 순매출 (2026-10-01 사용자 확정): 원장 b_real_amt - b_dst_amt / 마감 sb_real_amt - sb_dst_amt
    상품·시간대도 같은 원리 (bg_real_amt - bg_dst_amt, sbg_real_amt - sbg_dst_amt)
  · 원장(bsn_mst/bsn_gd) 취소 제외: live_yn='Y' AND ISNULL(B_CRG_CHG_YN,'N')<>'Y' (+ 상품 bg_odr_st<>'D')
    — dashboard_db._LIVE_FILTER 와 같은 관례. 매출 확정 시각 = COALESCE(b_crg_dt, b_odr_dt)
  · 시간 = 영업일 0시 기준 경과 시간 (같은 날 0~23, 다음날 새벽 결제는 24+) — rt_sales_mix_db._hourly_sql 과 같음
  · 날짜 파라미터는 'YYYY-MM-DD' 문자열, 반환 날짜 키도 같은 문자열
"""
from datetime import date, datetime
from decimal import Decimal

_LIVE = "AND m.live_yn = 'Y' AND ISNULL(m.B_CRG_CHG_YN, 'N') <> 'Y'"
_HR = "DATEDIFF(HOUR, m.bsn_dt, COALESCE(m.b_crg_dt, m.b_odr_dt))"


def _ds(v) -> str:
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    return str(v or "")[:10]


def _num(v):
    if v is None:
        return 0
    if isinstance(v, Decimal):
        return int(v) if v == int(v) else float(v)
    return v


def _rows(cur) -> list:
    cols = [d[0].lower() for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def _one(cur) -> dict:
    cols = [d[0].lower() for d in cur.description]
    r = cur.fetchone()
    return dict(zip(cols, r)) if r else {}


def _ph(n: int) -> str:
    return ", ".join(["?"] * n)


# ── 매장·브랜드 ──────────────────────────────────────
def shop_info(conn, h_id: str, s_id: str, shop_id: str) -> dict:
    """매장명·관측소·좌표·개업일·상품 마스터 기준. 좌표 컬럼(근태 기능 때 추가)이 없는 센터는 좌표 없이.
    stn_set = 매장 등록에서 관측소를 직접 골랐는지 (미지정이면 실측 날씨를 서울로 대신하지 않는다 — brief_weather.station_for)."""
    cur = conn.cursor()
    base = ("shop_nm, stn_id, shop_open_dt, "
            "ISNULL(goods_report_st, 'S') AS goods_report_st")
    try:
        cur.execute(f"SELECT TOP 1 {base}, shop_lat, shop_lng FROM shop WITH(NOLOCK) "
                    " WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop_id)
        r = _one(cur)
    except Exception:
        cur = conn.cursor()
        cur.execute(f"SELECT TOP 1 {base} FROM shop WITH(NOLOCK) "
                    " WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop_id)
        r = _one(cur)
    if not r:
        return {}
    r["goods_shop"] = shop_id if (r.get("goods_report_st") or "S") == "S" else "ALL"
    for k in ("shop_lat", "shop_lng"):
        r[k] = float(r[k]) if r.get(k) not in (None, "") else None
    raw = str(r.get("stn_id") or "").strip()
    r["stn_set"] = bool(raw)
    r["stn_id"] = raw or "108"
    return r


def brand_info(conn, h_id: str, s_id: str) -> dict:
    cur = conn.cursor()
    cur.execute("SELECT TOP 1 s_nm FROM subsidiary WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
    return _one(cur)


def brand_shops(conn, h_id: str, s_id: str) -> list:
    cur = conn.cursor()
    cur.execute("SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) "
                " WHERE h_id = ? AND s_id = ? AND shop_id <> 'ALL' AND live_yn = 'Y'", h_id, s_id)
    return _rows(cur)


# ── 일 매출 ──────────────────────────────────────────
def close_state(conn, h_id: str, s_id: str, shop_id: str, bsn_dt: str) -> str:
    """'NONE'=그날 개점 기록 없음 / 'OPEN'=영업 중(미마감) / 'CLOSED'=마감.
    SB_DT 는 개점 때 영업일 자정으로 채워지므로 SB_DT > CRET_DT 일 때만 마감 (dashboard_db.fetch_open_rows 와 같은 판정)."""
    cur = conn.cursor()
    cur.execute("SELECT TOP 1 sb_dt, cret_dt FROM stt_bsn_mst WITH(NOLOCK) "
                " WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?", h_id, s_id, shop_id, bsn_dt)
    r = _one(cur)
    if not r:
        return "NONE"
    if r.get("sb_dt") and r.get("cret_dt") and r["sb_dt"] > r["cret_dt"]:
        return "CLOSED"
    return "OPEN"


def daily_sales(conn, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """마감 집계 일별 {date: {amt, cnt}} (stt_bsn_mst, 키 범위 Seek)."""
    cur = conn.cursor()
    cur.execute("""
        SELECT bsn_dt, SUM(sb_real_amt - sb_dst_amt) AS amt, SUM(sb_ord_cnt) AS cnt
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt >= ? AND bsn_dt <= ?
           AND live_yn = 'Y'
         GROUP BY bsn_dt
    """, h_id, s_id, shop_id, fm_dt, to_dt)
    return {_ds(r["bsn_dt"]): {"amt": _num(r["amt"]), "cnt": _num(r["cnt"])} for r in _rows(cur)}


def sales_history(conn, h_id: str, s_id: str, shop_id: str, before_dt: str) -> dict:
    """개업 후 첫 매출일·최고 일매출 (before_dt 전까지). 매장 한 곳의 행만 키 Seek."""
    cur = conn.cursor()
    cur.execute("""
        WITH d AS (
            SELECT bsn_dt, SUM(sb_real_amt - sb_dst_amt) AS amt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt < ? AND live_yn = 'Y'
             GROUP BY bsn_dt
        )
        SELECT MIN(bsn_dt) AS first_dt, MAX(amt) AS max_amt, COUNT(*) AS day_cnt FROM d WHERE amt > 0
    """, h_id, s_id, shop_id, before_dt)
    r = _one(cur)
    return {"first_dt": _ds(r.get("first_dt")) if r.get("first_dt") else None,
            "max_amt": _num(r.get("max_amt")), "day_cnt": _num(r.get("day_cnt"))}


def live_sales(conn, h_id: str, s_id: str, shop_id: str, bsn_dt: str, until: datetime = None) -> dict:
    """원장 일 매출 {amt, cnt} — until 을 주면 그 시각까지 결제분만 (점심 브리핑 '같은 시각까지' 비교)."""
    cur = conn.cursor()
    cut = "AND COALESCE(m.b_crg_dt, m.b_odr_dt) <= ?" if until else ""
    params = [h_id, s_id, shop_id, bsn_dt] + ([until] if until else [])
    cur.execute(f"""
        SELECT ISNULL(SUM(m.b_real_amt - m.b_dst_amt), 0) AS amt, COUNT(*) AS cnt
          FROM bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ? AND m.bsn_dt = ?
           {cut}
           {_LIVE}
    """, *params)
    r = _one(cur)
    return {"amt": _num(r.get("amt")), "cnt": _num(r.get("cnt"))}


def hourly(conn, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """원장 시간별 {(date, hr): {amt, cnt}} — hr 는 영업일 0시 기준 경과 시간."""
    cur = conn.cursor()
    cur.execute(f"""
        SELECT m.bsn_dt, {_HR} AS hr,
               ISNULL(SUM(m.b_real_amt - m.b_dst_amt), 0) AS amt, COUNT(*) AS cnt
          FROM bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ?
           AND m.bsn_dt >= ? AND m.bsn_dt <= ?
           {_LIVE}
         GROUP BY m.bsn_dt, {_HR}
    """, h_id, s_id, shop_id, fm_dt, to_dt)
    out = {}
    for r in _rows(cur):
        hr = r.get("hr")
        hr = 0 if hr is None or hr < 0 else int(hr)
        b = out.setdefault((_ds(r["bsn_dt"]), hr), {"amt": 0, "cnt": 0})
        b["amt"] += _num(r["amt"])
        b["cnt"] += _num(r["cnt"])
    return out


# ── 상품 ─────────────────────────────────────────────
def item_daily(conn, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    """마감 상품 일별 [{bsn_dt, gd_id, qty, amt}] (stt_bsn_gd)."""
    cur = conn.cursor()
    cur.execute("""
        SELECT bsn_dt, gd_id, SUM(sbg_real_qty) AS qty, SUM(sbg_real_amt - sbg_dst_amt) AS amt
          FROM stt_bsn_gd WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt >= ? AND bsn_dt <= ?
         GROUP BY bsn_dt, gd_id
    """, h_id, s_id, shop_id, fm_dt, to_dt)
    return [{"bsn_dt": _ds(r["bsn_dt"]), "gd_id": r["gd_id"], "qty": _num(r["qty"]), "amt": _num(r["amt"])}
            for r in _rows(cur)]


def item_live(conn, h_id: str, s_id: str, shop_id: str, bsn_dt: str, until: datetime = None) -> dict:
    """원장 상품별 {gd_id: {qty, amt}} (마감 전 오늘)."""
    cur = conn.cursor()
    cut = "AND COALESCE(m.b_crg_dt, m.b_odr_dt) <= ?" if until else ""
    params = [h_id, s_id, shop_id, bsn_dt] + ([until] if until else [])
    cur.execute(f"""
        SELECT g.gd_id, ISNULL(SUM(g.bg_qty), 0) AS qty, ISNULL(SUM(g.bg_real_amt - g.bg_dst_amt), 0) AS amt
          FROM bsn_gd g WITH(NOLOCK)
          JOIN bsn_mst m WITH(NOLOCK)
            ON m.h_id = g.h_id AND m.s_id = g.s_id AND m.shop_id = g.shop_id
           AND m.bsn_dt = g.bsn_dt AND m.bsn_no = g.bsn_no
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ? AND g.bsn_dt = ?
           AND g.live_yn = 'Y' AND g.bg_odr_st <> 'D'
           {cut}
           {_LIVE}
         GROUP BY g.gd_id
    """, *params)
    return {r["gd_id"]: {"qty": _num(r["qty"]), "amt": _num(r["amt"])} for r in _rows(cur)}


def item_qty_split(conn, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, dates: list) -> dict:
    """기간 안 상품별 수량을 '지정 날짜들'과 '나머지'로 나눠 {gd_id: {in_qty, all_qty}} (날씨 같은 날 비교)."""
    if not dates:
        return {}
    dates = dates[:900]
    cur = conn.cursor()
    cur.execute(f"""
        SELECT gd_id,
               SUM(CASE WHEN bsn_dt IN ({_ph(len(dates))}) THEN sbg_real_qty ELSE 0 END) AS in_qty,
               SUM(sbg_real_qty) AS all_qty
          FROM stt_bsn_gd WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt >= ? AND bsn_dt <= ?
         GROUP BY gd_id
    """, *dates, h_id, s_id, shop_id, fm_dt, to_dt)
    return {r["gd_id"]: {"in_qty": _num(r["in_qty"]), "all_qty": _num(r["all_qty"])} for r in _rows(cur)}


def item_last_sale(conn, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    """원장 상품별·날짜별 마지막 판매 시각(영업일 0시 기준 분)과 수량 [{bsn_dt, gd_id, last_min, qty}]."""
    cur = conn.cursor()
    cur.execute(f"""
        SELECT g.bsn_dt, g.gd_id,
               MAX(DATEDIFF(MINUTE, m.bsn_dt, COALESCE(m.b_crg_dt, m.b_odr_dt))) AS last_min,
               ISNULL(SUM(g.bg_qty), 0) AS qty
          FROM bsn_gd g WITH(NOLOCK)
          JOIN bsn_mst m WITH(NOLOCK)
            ON m.h_id = g.h_id AND m.s_id = g.s_id AND m.shop_id = g.shop_id
           AND m.bsn_dt = g.bsn_dt AND m.bsn_no = g.bsn_no
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND g.bsn_dt >= ? AND g.bsn_dt <= ?
           AND g.live_yn = 'Y' AND g.bg_odr_st <> 'D'
           {_LIVE}
         GROUP BY g.bsn_dt, g.gd_id
    """, h_id, s_id, shop_id, fm_dt, to_dt)
    return [{"bsn_dt": _ds(r["bsn_dt"]), "gd_id": r["gd_id"], "last_min": _num(r["last_min"]),
             "qty": _num(r["qty"])} for r in _rows(cur)]


def goods_names(conn, h_id: str, s_id: str, goods_shop: str, gd_ids: list) -> dict:
    """{gd_id: {gd_nm, gdmr_id}} — goods_shop 은 shop.goods_report_st 규칙('S'=매장, 그 외 'ALL')."""
    ids = list(dict.fromkeys(i for i in gd_ids if i))[:500]
    if not ids:
        return {}
    cur = conn.cursor()
    cur.execute(f"SELECT gd_id, gd_nm, gdmr_id FROM goods WITH(NOLOCK) "
                f" WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id IN ({_ph(len(ids))})",
                h_id, s_id, goods_shop, *ids)
    return {r["gd_id"]: {"gd_nm": (r.get("gd_nm") or "").strip(), "gdmr_id": r.get("gdmr_id")}
            for r in _rows(cur)}


def minors(conn, h_id: str, s_id: str, goods_shop: str) -> list:
    """상품 소분류 [{gdmr_id, gdmr_nm}] — 분류명 낱말로 음료·디저트·주류 등을 가른다."""
    cur = conn.cursor()
    cur.execute("SELECT gdmr_id, gdmr_nm FROM goods_minor WITH(NOLOCK) "
                " WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, goods_shop)
    return [{"gdmr_id": r["gdmr_id"], "gdmr_nm": (r.get("gdmr_nm") or "").strip()} for r in _rows(cur)]


def receipt_mix(conn, h_id: str, s_id: str, shop_id: str, goods_shop: str, fm_dt: str, to_dt: str,
                a_cond: str, a_params: list, b_cond: str = "1 = 0", b_params: list = None,
                hr_from: int = None, hr_to: int = None) -> dict:
    """영수증 단위 구성 {receipts, with_a, only_a, with_a_b}.
    a_cond / b_cond: 상품 라인 조건 SQL (예: 'gd.gdmr_id IN (?, ?)' / 'g.gd_id = ?') — 호출부가 만든 고정 문자열만.
    hr_from~hr_to: 영수증 시각(영업일 0시 기준 시) 범위 [from, to)."""
    hr_cond, hr_params = "", []
    if hr_from is not None:
        hr_cond += " AND hr >= ?"
        hr_params.append(int(hr_from))
    if hr_to is not None:
        hr_cond += " AND hr < ?"
        hr_params.append(int(hr_to))
    cur = conn.cursor()
    cur.execute(f"""
        WITH r AS (
            SELECT g.bsn_dt, g.bsn_no,
                   COUNT(*) AS line_cnt,
                   SUM(CASE WHEN {a_cond} THEN 1 ELSE 0 END) AS a_cnt,
                   SUM(CASE WHEN {b_cond} THEN 1 ELSE 0 END) AS b_cnt,
                   MIN({_HR}) AS hr
              FROM bsn_gd g WITH(NOLOCK)
              JOIN bsn_mst m WITH(NOLOCK)
                ON m.h_id = g.h_id AND m.s_id = g.s_id AND m.shop_id = g.shop_id
               AND m.bsn_dt = g.bsn_dt AND m.bsn_no = g.bsn_no
              LEFT JOIN goods gd WITH(NOLOCK)
                ON gd.h_id = g.h_id AND gd.s_id = g.s_id AND gd.shop_id = ? AND gd.gd_id = g.gd_id
             WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
               AND g.bsn_dt >= ? AND g.bsn_dt <= ?
               AND g.live_yn = 'Y' AND g.bg_odr_st <> 'D'
               {_LIVE}
             GROUP BY g.bsn_dt, g.bsn_no
        )
        SELECT COUNT(*) AS receipts,
               ISNULL(SUM(CASE WHEN a_cnt > 0 THEN 1 ELSE 0 END), 0) AS with_a,
               ISNULL(SUM(CASE WHEN a_cnt > 0 AND a_cnt = line_cnt THEN 1 ELSE 0 END), 0) AS only_a,
               ISNULL(SUM(CASE WHEN a_cnt > 0 AND b_cnt > 0 THEN 1 ELSE 0 END), 0) AS with_a_b
          FROM r
         WHERE 1 = 1 {hr_cond}
    """, *a_params, *(b_params or []), goods_shop, h_id, s_id, shop_id, fm_dt, to_dt, *hr_params)
    r = _one(cur)
    return {k: _num(r.get(k)) for k in ("receipts", "with_a", "only_a", "with_a_b")}


# ── 날씨 (센터 DB SYS_WEATHER_DAILY — weather_collector.py 가 채움) ──
def weather_hist(conn, stn_id: str, fm_dt: str, to_dt: str) -> dict:
    """{date: {weather_cd, max_ta, min_ta, src}} — obs_dt 는 'yyyy-MM-dd' 문자열 (인덱스 stn_id, obs_dt)."""
    cur = conn.cursor()
    try:
        cur.execute("SELECT obs_dt, weather_cd, max_ta, min_ta, data_source FROM SYS_WEATHER_DAILY WITH(NOLOCK) "
                    " WHERE stn_id = ? AND obs_dt >= ? AND obs_dt <= ?", stn_id, fm_dt, to_dt)
    except Exception:
        return {}
    out = {}
    for r in _rows(cur):
        out[str(r["obs_dt"])[:10]] = {
            "weather_cd": (r.get("weather_cd") or "").strip(),
            "max_ta": float(r["max_ta"]) if r.get("max_ta") is not None else None,
            "min_ta": float(r["min_ta"]) if r.get("min_ta") is not None else None,
            "src": (r.get("data_source") or "").strip(),
        }
    return out


def holidays(conn, fm_dt: str, to_dt: str) -> dict:
    """{yyyy-mm-dd: {nm, weekend, kind}} — sys_holiday (센터 공통 공휴일, h_id 없음). holiday_date 범위.
    is_weekend='Y' = 주말에 겹친 휴일 / 대체공휴일은 따로 행 (holiday_nm '대체공휴일')."""
    cur = conn.cursor()
    try:
        cur.execute("SELECT holiday_date, holiday_nm, is_weekend, holiday_type FROM sys_holiday WITH(NOLOCK) "
                    " WHERE holiday_date >= ? AND holiday_date <= ?", fm_dt, to_dt)
    except Exception:
        return {}
    out = {}
    for r in _rows(cur):
        d = r["holiday_date"]
        key = d.isoformat()[:10] if hasattr(d, "isoformat") else str(d)[:10]
        out[key] = {"nm": (r.get("holiday_nm") or "").strip(),
                    "weekend": (r.get("is_weekend") or "N").strip().upper() == "Y",
                    "kind": (r.get("holiday_type") or "").strip()}
    return out


# ── 본사(브랜드) ─────────────────────────────────────
def brand_daily(conn, h_id: str, s_id: str, fm_dt: str, to_dt: str) -> dict:
    """{shop_id: {date: {amt, cnt}}} — shop 기준으로 매장마다 (h_id, s_id, shop_id, bsn_dt) Seek."""
    cur = conn.cursor()
    cur.execute("""
        SELECT m.shop_id, m.bsn_dt, SUM(m.sb_real_amt - m.sb_dst_amt) AS amt, SUM(m.sb_ord_cnt) AS cnt
          FROM shop sh WITH(NOLOCK)
          JOIN stt_bsn_mst m WITH(NOLOCK)
            ON m.h_id = sh.h_id AND m.s_id = sh.s_id AND m.shop_id = sh.shop_id
           AND m.bsn_dt >= ? AND m.bsn_dt <= ?
         WHERE sh.h_id = ? AND sh.s_id = ? AND sh.shop_id <> 'ALL' AND sh.live_yn = 'Y'
           AND m.live_yn = 'Y'
         GROUP BY m.shop_id, m.bsn_dt
    """, fm_dt, to_dt, h_id, s_id)
    out = {}
    for r in _rows(cur):
        out.setdefault(r["shop_id"], {})[_ds(r["bsn_dt"])] = {"amt": _num(r["amt"]), "cnt": _num(r["cnt"])}
    return out


def brand_items(conn, h_id: str, s_id: str, fm_dt: str, split_dt: str, to_dt: str) -> dict:
    """브랜드 전 매장 상품별 수량 {gd_id: {cur_qty, prev_qty, cur_amt}} — cur = split_dt~to_dt, prev = fm_dt~split_dt 전날."""
    cur = conn.cursor()
    cur.execute("""
        SELECT g.gd_id,
               SUM(CASE WHEN g.bsn_dt >= ? THEN g.sbg_real_qty ELSE 0 END) AS cur_qty,
               SUM(CASE WHEN g.bsn_dt <  ? THEN g.sbg_real_qty ELSE 0 END) AS prev_qty,
               SUM(CASE WHEN g.bsn_dt >= ? THEN g.sbg_real_amt - g.sbg_dst_amt ELSE 0 END) AS cur_amt
          FROM shop sh WITH(NOLOCK)
          JOIN stt_bsn_gd g WITH(NOLOCK)
            ON g.h_id = sh.h_id AND g.s_id = sh.s_id AND g.shop_id = sh.shop_id
           AND g.bsn_dt >= ? AND g.bsn_dt <= ?
         WHERE sh.h_id = ? AND sh.s_id = ? AND sh.shop_id <> 'ALL' AND sh.live_yn = 'Y'
         GROUP BY g.gd_id
    """, split_dt, split_dt, split_dt, fm_dt, to_dt, h_id, s_id)
    return {r["gd_id"]: {"cur_qty": _num(r["cur_qty"]), "prev_qty": _num(r["prev_qty"]),
                         "cur_amt": _num(r["cur_amt"])} for r in _rows(cur)}


def brand_new_goods(conn, h_id: str, s_id: str, since_dt: str) -> list:
    """브랜드 공통 상품(shop_id='ALL') 중 since_dt 이후 등록 [gd_id] — 신메뉴 반응."""
    cur = conn.cursor()
    cur.execute("SELECT gd_id FROM goods WITH(NOLOCK) "
                " WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND cret_dt >= ? AND live_yn = 'Y'",
                h_id, s_id, since_dt)
    return [r["gd_id"] for r in _rows(cur)]
