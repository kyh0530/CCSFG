"""AI 매출 브리핑 - 단락 집계 함수 레지스트리

ai_brief_section.data_query 에는 SQL 문이 아니라 여기 HANDLERS 에 등록된 키만 들어간다 (2026-10-01 사용자 결정).
  · 핸들러(ctx, p) → 단락 데이터 dict (나가지 않으면 None). 계산·판정은 전부 여기서 하고 AI 는 문장만 다듬는다.
  · p = 코드 기본값 ⊕ data_params(JSON) ⊕ trigger_value('키=값' 콤마 목록) — 임계값은 DB 만 고쳐 튜닝
  · 데이터에는 숫자와 함께 듣기용 글자(*_txt)와 기본 문장(say)을 넣는다. AI 는 *_txt 를 그대로 쓰고,
    AI 가 실패하면 say(+ 제안 문구)로 브리핑을 조립한다.
  · 센터 DB 조회는 BriefCtx 의 loader 로 브리핑 1건에 한 번씩만 (brief_db, 모두 SELECT · NOLOCK)

날짜
  brief_date = 브리핑 날짜 / data_date = 집계 대상 영업일 (영업 시작=전날, 중간·마감 보고=당일, 일일 보고=그날)
  end_date   = 과거 비교에 쓰는 마지막 '끝난' 영업일 (영업 시작·일일 보고=data_date, 중간·마감 보고=data_date 전날)
  시점 이름(2026-10-01 사용자): 영업 시작(MORNING) · 중간 보고(LUNCH) · 마감 보고(CLOSE) · 일일 보고(DAY, 지난 날짜)
  — 매장 유형이 다양해 아침·점심·저녁 같은 시간대 말을 쓰지 않는다.
  주(week) 비교는 end_date 에서 거꾸로 7일씩 자른 블록 (w0 = 최근 7일)
"""
import json
import logging
import re
from datetime import date, datetime, timedelta
from statistics import median

from ai.brief import brief_db, brief_weather

log = logging.getLogger(__name__)

WEEKDAYS = "월화수목금토일"
_WD_CODE = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]


# ── 글자 만들기 (듣기용) ─────────────────────────────
def ds(d: date) -> str:
    return d.strftime("%Y-%m-%d")


def won(v) -> str:
    v = int(round(float(v or 0)))
    if abs(v) < 10000:
        return f"{v:,}원"
    if abs(v) < 100_000:                       # 객단가 등 — 만 단위로만 줄이면 11,450원이 '약 1만 원'이 된다
        k = int(round(v / 1000))
        man, chun = divmod(abs(k), 10)
        sign = "-" if k < 0 else ""
        return f"약 {sign}{man}만 원" if not chun else f"약 {sign}{man}만 {chun}천 원"
    if abs(v) < 100_000_000:
        return f"약 {int(round(v / 10000)):,}만 원"
    eok = round(v / 100_000_000, 1)
    return f"약 {eok:g}억 원"


def pct(a, b):
    a, b = float(a or 0), float(b or 0)
    return None if b <= 0 else int(round((a - b) / b * 100))


def share(a, b):
    a, b = float(a or 0), float(b or 0)
    return None if b <= 0 else round(a / b * 100, 1)


def pct_txt(p) -> str:
    return f"{abs(p):g}%"


def cmp_txt(p, ref: str) -> str:
    """'지난주 같은 요일보다 12% 줄었습니다' / '…과 비슷합니다' / 비교할 과거 데이터가 없으면 '' —
    "기록은 없습니다" 같은 말은 브리핑에서 빼고 금액만 말한다 (2026-10-01 사용자)."""
    if p is None:
        return ""
    if abs(p) < 1:
        return f"{ref}{josa(ref, ('과', '와'))} 비슷합니다"
    return f"{ref}보다 {abs(p)}% {'늘었습니다' if p > 0 else '줄었습니다'}"


def _period(h: int) -> tuple:
    """(때, 12시간제 시) — 24 이상은 다음 날 새벽 (자정 넘어 마감하는 매장)."""
    h = int(h)
    if h >= 24:
        h -= 24
    if h == 0:
        return "밤", 12
    if h < 5:
        return "새벽", h
    if h < 12:
        return "오전", h
    if h == 12:
        return "낮", 12
    if h < 18:
        return "오후", h - 12
    if h < 21:
        return "저녁", h - 12
    return "밤", h - 12


def hour_txt(h: int) -> str:
    """'저녁 7시' — 24시간제(19시)는 듣기에 어색하다 (2026-10-01 사용자)."""
    p, h12 = _period(h)
    return f"{p} {h12}시"


def time_txt(dt) -> str:
    """'오후 2시 35분' / 정각이면 '오후 2시' — 중간 보고 '몇 시까지 집계' 말할 때."""
    p, h12 = _period(dt.hour)
    return f"{p} {h12}시" + (f" {dt.minute}분" if dt.minute else "")


def range_txt(h1: int, h2: int) -> str:
    """'오후 2시부터 5시까지' — 때가 같으면 뒤쪽은 생략."""
    p1, a = _period(h1)
    p2, b = _period(h2)
    return f"{p1} {a}시부터 {b if p1 == p2 else f'{p2} {b}'}시까지"


def amt_cmp(amt_txt: str, cmp: str) -> str:
    """'약 132만 원으로 지난주 같은 요일보다 12% 줄었습니다' / 비교가 없으면 '약 132만 원입니다'."""
    return f"{amt_txt}으로 {cmp}" if cmp else f"{amt_txt}입니다"


def drop_none_cmp(data: dict, pct_key: str, keys: tuple):
    """비교 % 가 없으면(과거 데이터 없음) 비교 관련 값을 AI 입력에서 뺀다 — '지난주 0원' 같은 말이 나오지 않게."""
    if data.get(pct_key) is None:
        for k in (pct_key, *keys):
            data.pop(k, None)


def josa(word: str, pair: tuple) -> str:
    """받침 따라 조사: josa('카페라떼', ('은','는'))."""
    if not word:
        return pair[1]
    ch = word[-1]
    if "가" <= ch <= "힣":
        return pair[0] if (ord(ch) - 0xAC00) % 28 else pair[1]
    return pair[1]


_NM_PREFIX = re.compile(r"^[A-Za-z0-9]{1,6}\)\s*")


def speak_nm(s: str) -> str:
    """메뉴·매장 이름을 귀로 듣는 말로 — '다산점(에스프레소바)' → '다산점 에스프레소바', '아메리카노.' → '아메리카노',
    'INC)초리조 파스타' → '초리조 파스타'. 괄호를 AI 가 지우다 '다산점'(다른 매장)과 섞이던 것 (2026-10-02)."""
    s = _NM_PREFIX.sub("", (s or "").strip())
    s = re.sub(r"\s*\(([^()]*)\)\s*", lambda m: f" {m.group(1)} ", s).replace("(", " ").replace(")", " ")
    s = re.sub(r"[.\s]+$", "", s)
    return re.sub(r"\s+", " ", s).strip()


def names_txt(names: list) -> str:
    names = [n for n in names if n]
    return ", ".join(names)


def about_qty(v) -> int:
    """어림수 — 296 → 300, 49 → 50, 7 → 7. 지난 평균을 1개 단위까지 말하면 처방처럼 들린다 (2026-10-02 사용자)."""
    v = float(v or 0)
    if v < 10:
        return max(1, int(v + 0.5))
    step = 5 if v < 100 else 10 if v < 1000 else 50
    return int(v / step + 0.5) * step


_HAS_LETTER = re.compile(r"[가-힣A-Za-z]")
# 메뉴가 아닌 판매 줄 (컵 선택·포장재·보증금) — 0원이 아니어도 뺀다. 단락 data_params 의 skip_kw 로 바꿀 수 있다
_PREP_SKIP_KW = "다회용컵,일회용컵,투고컵,개인컵,머그컵,종이컵,텀블러,봉투,쇼핑백,빨대,캐리어,보증금,포장비,배달비,배달팁"


def md_txt(d: date) -> str:
    return f"{d.month}월 {d.day}일 {WEEKDAYS[d.weekday()]}요일"


# ── 공휴일 (sys_holiday, 2026-10-01 사용자) ────────────
def hol_nm(nm: str) -> str:
    """'어린이날/부처님오신날' → '어린이날과 부처님오신날' (귀로 듣는 글이라 기호 없이)."""
    parts = [x.strip() for x in (nm or "").split("/") if x.strip()]
    out = ""
    for i, p in enumerate(parts):
        out += p + (f"{josa(p, ('과', '와'))} " if i < len(parts) - 1 else "")
    return out


def hol_word(nm: str) -> str:
    """'개천절 휴일' / '대체공휴일' / '추석 연휴' — 이름만으로 쉬는 날인지 들리게."""
    nm = hol_nm(nm)
    return nm if nm.endswith(("공휴일", "연휴", "휴일")) else f"{nm} 휴일"


def holiday_note(ctx: "BriefCtx", d: date, c: date, label: str) -> str:
    """다룬 날(d)만 휴일이면 '평소와 차이가 있을 수 있다' 한 마디. 둘 다 휴일이면 같은 조건이라 말하지 않는다.
    비교일(c)만 휴일인 경우는 비교 문장 자체를 바꾼다 (holiday_ref — '추석 휴일이었던 지난주 같은 요일보다…')."""
    hd, hc = ctx.holiday(d), ctx.holiday(c)
    if hd and not hc:
        w = hol_word(hd["nm"])
        return f"{label}{josa(label, ('은', '는'))} {w}{josa(w, ('이라', '라'))} 평소와 차이가 있을 수 있습니다."
    return ""


def alt_cmp_txt(p, ref: str) -> str:
    """'휴일이 아니었던 2주 전 같은 요일보다는 11% 늘었습니다' — 앞 문장(휴일과 비교)과 대비되게 '는'을 붙인다."""
    t = cmp_txt(p, ref)
    return t.replace(f"{ref}보다 ", f"{ref}보다는 ", 1).replace(f"{ref}과 ", f"{ref}과는 ", 1).replace(
        f"{ref}와 ", f"{ref}와는 ", 1)


def holiday_ref(ctx: "BriefCtx", d: date, c: date):
    """지난주 같은 요일(c)이 휴일이고 다룬 날(d)은 휴일이 아니면 → {word, ref_prefix, alt, alt_label}, 아니면 None.
    주말에 겹친 휴일(추석 토요일 등)도 매출이 평소와 크게 달라 포함한다 (2026-10-02 사용자).
    alt = 휴일이 아니었던 2주 전(그것도 휴일이면 3주 전) 같은 요일 — 대신 한 번 더 비교할 날. 없으면 None."""
    hd, hc = ctx.holiday(d), ctx.holiday(c)
    if not hc or hd:
        return None
    w = hol_word(hc["nm"])
    out = {"word": w, "ref_prefix": f"{w}{josa(w, ('이었던', '였던'))} ", "alt": None, "alt_label": ""}
    for k in (2, 3):
        alt = d - timedelta(days=7 * k)
        if not ctx.holiday(alt):
            out.update(alt=alt, alt_label=f"{k}주 전")
            break
    return out


def _hol_runs(hol: dict, today: date) -> list:
    """오늘부터 휴일을 쉬는 묶음으로: 이어진 날이거나 사이가 주말뿐이면 한 묶음 (개천절 토 + 대체공휴일 월).
    → [{dates, start, end}] — start·end 는 앞뒤 주말까지 넓힌 쉬는 기간 (시작은 내일보다 앞당기지 않음)."""
    days = sorted(d for d in (date.fromisoformat(k) for k in hol) if d >= today)
    runs = []
    for d in days:
        if runs:
            last = runs[-1]["dates"][-1]
            if all((last + timedelta(days=i)).weekday() >= 5 for i in range(1, (d - last).days)):
                runs[-1]["dates"].append(d)
                continue
        runs.append({"dates": [d]})
    for r in runs:
        s, e = r["dates"][0], r["dates"][-1]
        # 평일 휴일이 끼어 있을 때만 앞뒤 주말까지 쉬는 기간으로 본다 (토요일 현충일만 있으면 그날 하루)
        if any(not hol[ds(d)]["weekend"] for d in r["dates"]):
            while (e + timedelta(days=1)).weekday() >= 5:
                e += timedelta(days=1)
            while (s - timedelta(days=1)).weekday() >= 5 and s - timedelta(days=1) > today:
                s -= timedelta(days=1)
        r["start"], r["end"] = s, e
    return runs


def _run_nm(hol: dict, r: dict) -> str:
    names = [hol_nm(hol[ds(d)]["nm"]) for d in r["dates"]]
    main = [n for n in names if not n.endswith("공휴일")] or names
    nm = max(main, key=main.count)
    return f"{nm} 연휴" if (r["end"] - r["start"]).days >= 2 and not nm.endswith("연휴") else nm


def holiday_calendar(ctx: "BriefCtx"):
    """AI 에 넘기는 휴일 달력 (compose 의 holiday) — 없으면 None.
    today: 오늘이 휴일 (영업 시작·중간·마감 보고) / upcoming: 다가오는 쉬는 묶음 최대 2개 (영업 시작·마감 보고)."""
    if ctx.basis == "DATE":
        return None                                  # 지난 날짜 일일 보고는 매출 비교 단락의 휴일 한 마디로 충분
    hol = ctx.holidays()
    if not hol:
        return None
    today = ctx.brief_date
    out = {}
    h = hol.get(ds(today))
    if h:
        out["today"] = {"date_txt": md_txt(today), "name": hol_nm(h["nm"])}
    if ctx.basis in ("PREV_DAY", "TODAY_FINAL"):
        ups = []
        for r in _hol_runs(hol, today):
            if r["dates"][0] == today:               # 오늘이 든 묶음은 today 로 말한다
                continue
            span = (r["end"] - r["start"]).days + 1
            ups.append({"name": _run_nm(hol, r), "from_txt": md_txt(r["start"]),
                        "to_txt": md_txt(r["end"]) if span > 1 else "", "days": span,
                        "days_left": (r["start"] - today).days})
        if ups:
            out["upcoming"] = ups[:2]
    if not out:
        return None
    out["rule"] = ("휴일 정보다. today 가 있으면 인사 다음에 오늘이 무슨 날인지 짧게 말한다. upcoming 은 끝인사 바로 앞에서 "
                   "가장 가까운 것 하나를 날짜(from_txt, to_txt)와 이름 그대로 말하고, 손님 흐름이 평소와 다를 수 있으니 "
                   "미리 준비하시라고 한마디 한다. days_left 가 1 이면 '내일'이라고 해도 된다. 새 숫자는 만들지 않는다.")
    return out


# ── 그날 맥락·날씨 (AI 인사·분위기용, 2026-10-01 사용자 프롬프트 [자유롭게 할 것]) ──
_SEASON = {12: "겨울", 1: "겨울", 2: "겨울", 3: "봄", 4: "봄", 5: "봄", 6: "여름", 7: "여름", 8: "여름",
           9: "가을", 10: "가을", 11: "가을"}
_FESTIVE = ("설날", "추석")
_WX_NM = {"SUNNY": "맑음", "CLOUDY": "흐림", "RAIN": "비", "HEAVY_RAIN": "많은 비", "SNOW": "눈"}


def day_context(ctx: "BriefCtx") -> dict:
    """요일·주말·계절·월초/월말·휴일·연휴·명절 — 지난 날짜 일일 보고는 그날, 그 밖에는 오늘(브리핑 날짜) 기준.
    공휴일은 ctx.holidays() 캐시를 쓴다 (센터 DB 연결 안에서 prefetch_context 로 미리 읽음)."""
    d = ctx.data_date if ctx.basis == "DATE" else ctx.brief_date
    nxt = date(d.year + (d.month == 12), d.month % 12 + 1, 1)
    last_day = (nxt - timedelta(days=1)).day
    out = {"date_txt": md_txt(d), "weekday": f"{WEEKDAYS[d.weekday()]}요일", "weekend": d.weekday() >= 5,
           "season": _SEASON[d.month]}
    if d.day <= 3:
        out["month_part"] = "월초"
    elif d.day > last_day - 3:
        out["month_part"] = "월말"
    names = []
    if ctx.basis == "DATE":
        h = ctx.holiday(d)
        if h:
            out["holiday_name"] = hol_nm(h["nm"])
            names.append(out["holiday_name"])
    else:
        cal = holiday_calendar(ctx)
        if cal:
            out["holiday"] = cal
            names += [cal["today"]["name"]] if cal.get("today") else []
            names += [u["name"] for u in cal.get("upcoming") or []]
    fest = next((f for f in _FESTIVE if any(f in n for n in names)), None)
    if fest:
        out["festive"] = fest
    return out


def weather_context(ctx: "BriefCtx"):
    """날씨 한 줄 — 오늘 브리핑은 예보('비 예보, 강수확률 80%, 최고 18도'), 지난 날짜는 그날 실측. 못 읽으면 None.
    분위기에만 쓰고 매출이 오르내린 원인으로 말하지 않는다 (프롬프트).
    본사(브랜드) 브리핑은 매장 위치가 없어 늘 서울 날씨가 됐다 — 매장이 여러 지역이면 틀린 말이라 넣지 않는다 (2026-10-02)."""
    if ctx.is_hq:
        return None
    try:
        if ctx.basis == "DATE":
            w = ctx.wx_hist().get(ds(ctx.data_date))
            if not w:
                return None
            parts = [_WX_NM.get(w.get("weather_cd") or "", "")]
            if w.get("max_ta") is not None:
                parts.append(f"최고 {int(round(w['max_ta']))}도")
            desc = ", ".join(p for p in parts if p)
            return {"kind": "실측", "desc": desc} if desc else None
        desc = brief_weather.describe(ctx.forecast(ctx.brief_date))
        return {"kind": "예보", "desc": desc} if desc else None
    except Exception as e:                           # 날씨는 곁들이는 정보 — 브리핑은 그대로
        log.info("날씨 맥락 건너뜀 %s: %s", ctx.key(), e)
        return None


def holiday_text(cal: dict, part: str) -> str:
    """AI 를 못 쓸 때(템플릿) 휴일 문장 — part='today' (인사 뒤) / 'upcoming' (끝인사 앞, 가장 가까운 것 하나)."""
    if not cal:
        return ""
    if part == "today" and cal.get("today"):
        return f"오늘은 {cal['today']['name']}입니다."
    if part == "upcoming" and cal.get("upcoming"):
        u = cal["upcoming"][0]
        when = "내일" if u["days_left"] == 1 else u["from_txt"]
        if u["to_txt"]:
            return f"{when}부터 {u['to_txt']}까지 {u['name']}입니다. 손님 흐름이 평소와 다를 수 있으니 미리 준비해 두세요."
        return (f"{when}{josa(when, ('은', '는'))} {u['name']}입니다. "
                f"손님 흐름이 평소와 다를 수 있으니 미리 준비해 두세요.")
    return ""


# ── 컨텍스트 (브리핑 1건) ────────────────────────────
class BriefCtx:
    def __init__(self, conn, target: dict, slot: dict, brief_date: date, now: datetime, cfg: dict):
        self.conn = conn
        self.target = target
        self.cc_id, self.h_id, self.s_id, self.shop_id = (target["cc_id"], target["h_id"], target["s_id"],
                                                          target["shop_id"])
        self.is_hq = self.shop_id == "ALL"
        self.slot = slot
        self.basis = slot.get("data_basis") or "PREV_DAY"
        self.brief_date = brief_date
        self.now = now
        self.cfg = cfg
        # PREV_DAY=아침(전날 데이터) / TODAY_NOW·TODAY_FINAL=오늘 / DATE=지난 날짜 그날 하루 (2026-10-01 화면에서 날짜를 골라 듣기)
        self.data_date = brief_date - timedelta(days=1) if self.basis == "PREV_DAY" else brief_date
        self.end_date = self.data_date if self.basis in ("PREV_DAY", "DATE") else self.data_date - timedelta(days=1)
        # 듣는 사람 기준 날짜 말: 아침 '어제' / 오늘 브리핑 '오늘' / 지난 날짜 '9월 28일'
        self.day_label = ("어제" if self.basis == "PREV_DAY" else
                          f"{self.data_date.month}월 {self.data_date.day}일" if self.basis == "DATE" else "오늘")
        self.biz_type = target.get("biz_type") or None
        self._c: dict = {}
        self.shop = {} if self.is_hq else (brief_db.shop_info(conn, self.h_id, self.s_id, self.shop_id) or {})
        self.brand = brief_db.brand_info(conn, self.h_id, self.s_id) or {}
        self.name = (self.brand.get("s_nm") or "") if self.is_hq else (self.shop.get("shop_nm") or "")

    def key(self) -> tuple:
        return (self.cc_id, self.h_id, self.s_id, self.shop_id)

    def _get(self, k, loader):
        if k not in self._c:
            self._c[k] = loader()
        return self._c[k]

    # 마감 여부
    def closed(self, d: date) -> bool:
        return self._get(("closed", d), lambda: brief_db.close_state(
            self.conn, self.h_id, self.s_id, self.shop_id, ds(d)) == "CLOSED")

    def daily(self) -> dict:
        return self._get("daily", lambda: brief_db.daily_sales(
            self.conn, self.h_id, self.s_id, self.shop_id, ds(self.end_date - timedelta(days=420)),
            ds(self.data_date)))

    def live(self, d: date, until: datetime = None) -> dict:
        return self._get(("live", d, until), lambda: brief_db.live_sales(
            self.conn, self.h_id, self.s_id, self.shop_id, ds(d), until))

    def needs_live(self, d: date) -> bool:
        """data_date 가 아직 마감 전이면 원장으로 본다."""
        return d == self.data_date and not self.closed(d)

    def day(self, d: date) -> dict:
        if self.needs_live(d):
            return self.live(d)
        return self.daily().get(ds(d)) or {"amt": 0, "cnt": 0}

    def history(self) -> dict:
        return self._get("hist", lambda: brief_db.sales_history(
            self.conn, self.h_id, self.s_id, self.shop_id, ds(self.data_date)))

    def hourly(self) -> dict:
        """최근 28일(end_date 까지) 원장 시간별."""
        return self._get("hourly", lambda: brief_db.hourly(
            self.conn, self.h_id, self.s_id, self.shop_id, ds(self.end_date - timedelta(days=27)),
            ds(self.end_date)))

    def items(self) -> list:
        """최근 35일(end_date 까지) 마감 상품 일별."""
        return self._get("items", lambda: brief_db.item_daily(
            self.conn, self.h_id, self.s_id, self.shop_id, ds(self.end_date - timedelta(days=34)),
            ds(self.end_date)))

    def day_items(self, d: date, until: datetime = None) -> dict:
        """{gd_id: {qty, amt}} — 마감 전이면 원장, 끝났으면 마감 집계."""
        if self.needs_live(d) or until:
            return self._get(("items_live", d, until), lambda: brief_db.item_live(
                self.conn, self.h_id, self.s_id, self.shop_id, ds(d), until))
        key = ds(d)
        if self.end_date - timedelta(days=34) <= d <= self.end_date:
            rows = [r for r in self.items() if r["bsn_dt"] == key]
        else:                                          # 캐시 범위 밖 (마감한 오늘 등)
            rows = self._get(("items_d", d), lambda: brief_db.item_daily(self.conn, self.h_id, self.s_id,
                                                                          self.shop_id, key, key))
        return {r["gd_id"]: {"qty": r["qty"], "amt": r["amt"]} for r in rows}

    def names(self, gd_ids) -> dict:
        cache = self._c.setdefault("names", {})
        miss = [g for g in gd_ids if g and g not in cache]
        if miss:
            goods_shop = self.shop.get("goods_shop") or "ALL"
            found = brief_db.goods_names(self.conn, self.h_id, self.s_id, goods_shop, miss)
            if self.is_hq or goods_shop != "ALL":
                rest = [g for g in miss if g not in found]
                if rest:
                    found.update(brief_db.goods_names(self.conn, self.h_id, self.s_id, "ALL", rest))
            for g in miss:
                rec = found.get(g) or {"gd_nm": "", "gdmr_id": None}
                cache[g] = {**rec, "gd_nm": speak_nm(rec.get("gd_nm"))}
        return {g: cache.get(g) for g in gd_ids}

    def nm(self, gd_id) -> str:
        return (self.names([gd_id]).get(gd_id) or {}).get("gd_nm") or ""

    def cat_minors(self, cat: str) -> list:
        """분류명 낱말(ai_brief_config CAT_KW_*)로 고른 소분류 ID."""
        def load():
            kws = [k.strip() for k in str(self.cfg.get(f"CAT_KW_{cat}", "")).split(",") if k.strip()]
            rows = brief_db.minors(self.conn, self.h_id, self.s_id, self.shop.get("goods_shop") or "ALL")
            return [r["gdmr_id"] for r in rows if any(k in r["gdmr_nm"] for k in kws)]
        return self._get(("cat", cat), load)

    def cat_keywords(self, cat: str) -> list:
        return [k.strip() for k in str(self.cfg.get(f"CAT_KW_{cat}", "")).split(",") if k.strip()]

    def wx_max_km(self) -> float:
        try:
            return float(str(self.cfg.get("WX_STN_MAX_KM") or 20).strip())
        except ValueError:
            return 20.0

    def wx_hist(self) -> dict:
        """센터 DB 실측 날씨 (매장 관측소) 최근 200일. 믿을 만한 관측소가 없으면 빈 dict — 날씨 맥락·날씨 단락이 빠진다."""
        def load():
            stn = None if self.is_hq else brief_weather.station_for(self.shop, self.wx_max_km())
            if not stn:
                return {}
            return brief_db.weather_hist(self.conn, stn, ds(self.end_date - timedelta(days=200)), ds(self.data_date))
        return self._get("wx_hist", load)

    def forecast(self, d: date) -> dict:
        def load():
            g = brief_weather.grid_of(self.target, self.shop, self.wx_max_km())
            if not g:                                 # 매장 위치를 몰라 예보를 말하지 않는다
                return {}
            days = [self.brief_date - timedelta(days=1), self.brief_date, self.brief_date + timedelta(days=1)]
            return brief_weather.forecast(g[0], g[1], days, self.now)
        return (self._get("fcst", load) or {}).get(ds(d))

    def holidays(self) -> dict:
        """공휴일 sys_holiday {yyyy-mm-dd: {nm, weekend}} — 비교일(7일 전)부터 앞으로 HOLIDAY_AHEAD_DAYS(10)일.
        곁들이는 정보라 못 읽으면 빈 dict (브리핑은 그대로). 센터 DB 를 쓰므로 run_brief 가 연결 안에서 미리 부른다."""
        def load():
            try:
                ahead = int(str(self.cfg.get("HOLIDAY_AHEAD_DAYS") or 10).strip())
            except ValueError:
                ahead = 10
            try:
                return brief_db.holidays(self.conn, ds(self.data_date - timedelta(days=28)),   # 대신 비교할 2·3주 전까지
                                         ds(self.brief_date + timedelta(days=max(ahead, 1))))
            except Exception as e:
                log.warning("공휴일 조회 실패 %s: %s", self.key(), e)
                return {}
        return self._get("holidays", load)

    def holiday(self, d: date):
        return self.holidays().get(ds(d))

    def prefetch_context(self):
        """compose(그날 맥락·날씨)가 쓰는 센터 DB 자료를 연결 안에서 미리 읽어 둔다 — 공휴일, 지난 날짜면 그날 실측 날씨.
        (예보는 기상청·MariaDB 캐시라 연결 밖에서 읽어도 된다)"""
        self.holidays()
        if self.basis == "DATE" and not self.is_hq:      # 본사는 날씨를 쓰지 않는다 (weather_context)
            try:
                self.wx_hist()
            except Exception as e:
                log.info("실측 날씨 조회 실패 %s: %s", self.key(), e)
                self._c["wx_hist"] = {}

    def cutoff(self):
        """'같은 시각까지' 비교 기준 — 점심(TODAY_NOW)과 아직 마감 안 한 마감 브리핑."""
        if self.basis == "TODAY_NOW" or (self.basis == "TODAY_FINAL" and not self.closed(self.data_date)):
            return self.now
        return None

    def week_blocks(self, n: int = 4) -> list:
        """[(시작, 끝)] w0=최근 7일 … end_date 기준."""
        return [(self.end_date - timedelta(days=7 * k + 6), self.end_date - timedelta(days=7 * k)) for k in range(n)]

    def op_hours(self) -> list:
        """영업시간(판매 데이터 추정): 최근 28일 중 매출이 있는 날의 절반 이상에서 팔린 시간."""
        def load():
            hh = self.hourly()
            days = {d for (d, _h), v in hh.items() if v["amt"] > 0}
            if not days:
                return []
            cnt = {}
            for (d, h), v in hh.items():
                if v["amt"] > 0:
                    cnt[h] = cnt.get(h, 0) + 1
            return sorted(h for h, c in cnt.items() if c >= len(days) / 2)
        return self._get("op_hours", load)

    def close_hour(self):
        """마감 시각(판매 데이터 추정): 날마다 마지막으로 팔린 시간의 중앙값 + 1."""
        def load():
            last = {}
            for (d, h), v in self.hourly().items():
                if v["amt"] > 0:
                    last[d] = max(last.get(d, -1), h)
            return int(median(last.values())) + 1 if len(last) >= 7 else None
        return self._get("close_hr", load)


# ── 파라미터 ─────────────────────────────────────────
def params_of(section: dict, defaults: dict) -> dict:
    p = dict(defaults)
    try:
        dp = json.loads(section.get("data_params") or "{}")
        if isinstance(dp, dict):
            p.update(dp)
    except (TypeError, ValueError):
        pass
    tv = (section.get("trigger_value") or "").strip()
    if (section.get("trigger_type") or "") == "WEATHER":
        p["conds"] = [c.strip().upper() for c in tv.split(",") if c.strip()]
    else:
        for part in tv.split(","):
            if "=" in part:
                k, v = part.split("=", 1)
                try:
                    p[k.strip()] = float(v.strip())
                except ValueError:
                    p[k.strip()] = v.strip()
    return p


def weekday_ok(section: dict, d: date) -> bool:
    codes = [c.strip().upper() for c in (section.get("trigger_value") or "").split(",") if c.strip()]
    return not codes or _WD_CODE[d.weekday()] in codes


def _cond_of(conds: list, day: dict, max_ta=None, min_ta=None):
    """날씨 조건 목록 중 처음 맞는 것 → ('RAIN', '비 오는') / None.
    day: 예보 요약 or 실측 {weather_cd, max_ta, min_ta}."""
    for c in conds:
        name = c.split(">")[0].split("<")[0]
        th = None
        if ">=" in c or "<=" in c:
            try:
                th = float(c.split("=")[-1])
            except ValueError:
                th = None
        if name == "RAIN" and day.get("rain"):
            return "RAIN", "비 오는"
        if name == "SNOW" and day.get("snow"):
            return "SNOW", "눈 오는"
        if name == "HEAT" and max_ta is not None and max_ta >= (th if th is not None else 33):
            return "HEAT", "무더운"
        if name == "COLD" and min_ta is not None and min_ta <= (th if th is not None else -5):
            return "COLD", "매우 추운"
    return None


def _hist_matches(ctx: BriefCtx, cond: str, th: dict, fm: date, to: date) -> set:
    """실측 날씨에서 cond 에 맞는 날짜 집합."""
    out = set()
    for d_str, w in ctx.wx_hist().items():
        if not (ds(fm) <= d_str <= ds(to)):
            continue
        wc = w.get("weather_cd") or ""
        if cond == "RAIN" and wc in ("RAIN", "HEAVY_RAIN"):
            out.add(d_str)
        elif cond == "SNOW" and wc == "SNOW":
            out.add(d_str)
        elif cond == "HEAT" and w.get("max_ta") is not None and w["max_ta"] >= th.get("HEAT", 33):
            out.add(d_str)
        elif cond == "COLD" and w.get("min_ta") is not None and w["min_ta"] <= th.get("COLD", -5):
            out.add(d_str)
    return out


def _thresholds(conds: list) -> dict:
    th = {}
    for c in conds:
        for name in ("HEAT", "COLD"):
            if c.startswith(name) and "=" in c:
                try:
                    th[name] = float(c.split("=")[-1])
                except ValueError:
                    pass
    return th


# ══════════════════════════════════════════════════
# 분석 단락
# ══════════════════════════════════════════════════
def h_sales_cmp(ctx: BriefCtx, p: dict):
    """영업 시작(전날 매출) / 중간 보고(지금까지) / 마감 보고 / 일일 보고(지난 날짜) — 전주 같은 요일(같은 시각까지) 대비."""
    d = ctx.data_date
    c = d - timedelta(days=7)
    cut = ctx.cutoff()
    if cut:
        cur, prev = ctx.live(d, cut), ctx.live(c, cut - timedelta(days=7))
        ref = "지난주 같은 요일 같은 시각"
    else:
        cur, prev = ctx.day(d), ctx.day(c)
        ref = "지난주 같은 요일"
    if cur["amt"] <= 0 and cur["cnt"] <= 0:
        return None
    sales, cnt = cur["amt"], cur["cnt"]
    ticket = sales / cnt if cnt else 0
    p_sales = pct(sales, prev["amt"])
    href = holiday_ref(ctx, d, c)                     # 지난주 같은 요일이 휴일이면 비교 문장을 바꾼다
    day_word = ctx.day_label
    when = f"{day_word} {time_txt(cut)}까지" if (cut and ctx.basis == "TODAY_NOW") else (
        f"오늘 지금까지" if cut else day_word)
    data = {
        "day_txt": day_word, "when_txt": when, "sales": sales, "sales_txt": won(sales),
        "cnt": cnt, "cnt_txt": f"{int(cnt):,}건", "ticket": round(ticket), "ticket_txt": won(ticket),
        "last_week_sales": prev["amt"], "last_week_sales_txt": won(prev["amt"]),
        "vs_last_week_pct": p_sales, "cmp_txt": cmp_txt(p_sales, (href["ref_prefix"] if href else "") + ref),
        "final_yn": "N" if cut else "Y",
    }
    alt_say = ""
    if href and p_sales is not None:
        data["last_week_holiday"] = href["word"]
        if href["alt"]:                               # 휴일이 아니었던 2·3주 전 같은 요일과도 비교
            a = href["alt"]
            altv = ctx.live(a, cut - (d - a)) if cut else ctx.day(a)
            p_alt = pct(sales, altv["amt"])
            if p_alt is not None:
                same = "같은 요일 같은 시각" if cut else "같은 요일"
                data["vs_alt_pct"] = p_alt
                data["alt_cmp_txt"] = alt_cmp_txt(p_alt, f"휴일이 아니었던 {href['alt_label']} {same}")
                alt_say = f" {data['alt_cmp_txt']}."
        if not alt_say:
            alt_say = " 휴일과 비교한 것이라 차이가 크게 보일 수 있습니다."
    data["say"] = (f"{when} 매출은 {amt_cmp(data['sales_txt'], data['cmp_txt'])}.{alt_say} "
                   f"결제는 {data['cnt_txt']}, 객단가는 {data['ticket_txt']}입니다.")
    drop_none_cmp(data, "vs_last_week_pct", ("cmp_txt", "last_week_sales", "last_week_sales_txt"))
    note = holiday_note(ctx, d, c, day_word) if p_sales is not None else ""   # 비교가 있을 때만 휴일 한 마디
    if note:
        data["holiday_note"] = note
        data["say"] += " " + note
    return data


def h_top_menu(ctx: BriefCtx, p: dict):
    """판매 상위 메뉴 (+ 평소 같은 요일보다 급증한 메뉴)."""
    top_n = int(p.get("top_n", 3))
    d = ctx.data_date
    cut = ctx.cutoff()
    items = ctx.day_items(d, cut if ctx.basis == "TODAY_NOW" else None)
    ranked = sorted(((g, v) for g, v in items.items() if v["amt"] > 0), key=lambda x: (-x[1]["amt"], -x[1]["qty"]))
    if not ranked:
        return None
    top_ids = [g for g, _ in ranked[:top_n]]
    names = ctx.names(top_ids)
    top = [names[g]["gd_nm"] for g in top_ids if names.get(g) and names[g]["gd_nm"]]
    if not top:
        return None
    day_word = "오늘 지금까지" if cut else ctx.day_label
    data = {"day_txt": day_word, "top": top, "top_txt": names_txt(top), "surge_txt": ""}
    if p.get("surge", True) and not (ctx.basis == "TODAY_NOW"):
        ratio, min_qty = float(p.get("surge_ratio", 1.8)), float(p.get("surge_min_qty", 10))
        same = [d - timedelta(days=7 * k) for k in range(1, 5)]
        avg = {}
        for dd in same:
            for g, v in ctx.day_items(dd).items():
                avg[g] = avg.get(g, 0) + v["qty"] / len(same)
        best = None
        for g, v in sorted(items.items(), key=lambda x: -x[1]["qty"])[:15]:
            a = avg.get(g, 0)
            if a > 0 and v["qty"] >= min_qty and v["qty"] >= ratio * a:
                if not best or v["qty"] / a > best[1] / best[2]:
                    best = (g, v["qty"], a)
        if best:
            nm = ctx.nm(best[0])
            if nm:
                data.update({"surge_menu": nm, "surge_qty": int(best[1]), "surge_avg": int(round(best[2])),
                             "surge_qty_txt": f"{int(best[1]):,}개", "surge_avg_txt": f"{int(round(best[2])):,}개"})
                data["surge_txt"] = (f" 평소보다 많이 팔린 메뉴는 {nm}{josa(nm, ('으로', '로'))}, "
                                     f"{data['surge_qty_txt']}가 나갔습니다. 최근 4주 같은 요일 평균은 "
                                     f"{data['surge_avg_txt']}였습니다.")
    data["say"] = f"{day_word} 가장 많이 팔린 메뉴는 {data['top_txt']}입니다.{data['surge_txt']}"
    return data


def h_weather_effect(ctx: BriefCtx, p: dict):
    """어제 비·눈·폭염·한파였으면 — 같은 날씨 날의 과거 평균 대비 매출."""
    conds = p.get("conds") or ["RAIN", "SNOW", "HEAT>=33", "COLD<=-5"]
    th = _thresholds(conds)
    d = ctx.data_date
    w = ctx.wx_hist().get(ds(d)) or {}
    fc = ctx.forecast(d) or {}
    day = {"rain": (w.get("weather_cd") in ("RAIN", "HEAVY_RAIN")) or fc.get("rain"),
           "snow": (w.get("weather_cd") == "SNOW") or fc.get("snow")}
    max_ta = w.get("max_ta") if w.get("max_ta") is not None else fc.get("tmx")
    min_ta = w.get("min_ta") if w.get("min_ta") is not None else fc.get("tmn")
    hit = _cond_of(conds, day, max_ta, min_ta)
    if not hit:
        return None
    cond, cond_word = hit
    fm, to = ctx.end_date - timedelta(days=180), d - timedelta(days=1)
    same_days = _hist_matches(ctx, cond, th, fm, to)
    daily = ctx.daily()
    same = [daily[x]["amt"] for x in same_days if daily.get(x, {}).get("amt", 0) > 0]
    other = [v["amt"] for x, v in daily.items() if ds(fm) <= x <= ds(to) and x not in same_days and v["amt"] > 0]
    if len(same) < int(p.get("min_days", 3)) or len(other) < 10:
        return None
    sales = ctx.day(d)["amt"]
    if sales <= 0:
        return None
    same_avg, other_avg = sum(same) / len(same), sum(other) / len(other)
    p1, p2 = pct(sales, same_avg), pct(same_avg, other_avg)
    data = {"cond": cond, "cond_txt": cond_word, "sales_txt": won(sales), "same_days": len(same),
            "same_avg": round(same_avg), "same_avg_txt": won(same_avg), "vs_same_pct": p1,
            "normal_avg_txt": won(other_avg), "same_vs_normal_pct": p2}
    dl = ctx.day_label
    data["say"] = (f"{dl}{josa(dl, ('은', '는'))} {cond_word} 날이었습니다. {dl} 매출 {data['sales_txt']}은 최근 6개월 {cond_word} 날 평균 "
                   f"{data['same_avg_txt']}{josa(data['same_avg_txt'], ('과', '와'))} "
                   f"{'비슷했습니다' if p1 is None or abs(p1) < 1 else f'비교해 {abs(p1)}% ' + ('높았습니다' if p1 > 0 else '낮았습니다')}.")
    if p2 is not None and abs(p2) >= 5:
        data["say"] += (f" 이 매장은 {cond_word} 날 매출이 평소보다 {abs(p2)}% "
                        f"{'높은' if p2 > 0 else '낮은'} 편입니다.")
    return data


def _busy_window(ctx: BriefCtx, dates: set, from_hr: int = None):
    """dates 의 시간별 매출을 합쳐 가장 바쁜 2시간 → (시작시, 끝시) or None."""
    by_h = {}
    for (d, h), v in ctx.hourly().items():
        if d in dates and (from_hr is None or h >= from_hr):
            by_h[h] = by_h.get(h, 0) + v["amt"]
    if not by_h:
        return None
    best = max(by_h, key=lambda h: by_h.get(h, 0) + by_h.get(h + 1, 0))
    return best, best + 2


def h_today_outlook(ctx: BriefCtx, p: dict):
    """오늘 요일·날씨, 최근 4주 같은 요일 평균 매출과 바쁜 시간대."""
    today = ctx.brief_date
    wd = WEEKDAYS[today.weekday()]
    same = [today - timedelta(days=7 * k) for k in range(1, 5)]
    daily = ctx.daily()
    amts = [daily[ds(x)]["amt"] for x in same if daily.get(ds(x), {}).get("amt", 0) > 0]
    if len(amts) < 2:
        return None
    avg = sum(amts) / len(amts)
    busy = _busy_window(ctx, {ds(x) for x in same})
    fc = ctx.forecast(today)
    wx = brief_weather.describe(fc)
    data = {"weekday": wd, "weather_txt": wx, "avg_sales": round(avg), "avg_sales_txt": won(avg),
            "period_txt": "최근 4주"}
    s = f"오늘은 {wd}요일" + (f"이고 날씨는 {wx}입니다. " if wx else "입니다. ")
    s += f"최근 4주 {wd}요일 평균 매출은 {data['avg_sales_txt']}"
    if busy:
        data["busy_txt"] = range_txt(*busy)
        s += f"이고, {data['busy_txt']}가 가장 바빴습니다."
    else:
        s += "입니다."
    data["say"] = s
    return data


def h_prep_forecast(ctx: BriefCtx, p: dict):
    """영업 시작 — 오늘 준비용 예측 (2026-10-02 사용자: 아침엔 어제 보고 말고 과거 데이터로 오늘 준비).
    최근 weeks(4)주 같은 요일 중 휴일·매출 없는 날을 빼고(빠지면 한 주 더 거슬러) →
    예상 매출(중앙값)·범위·결제 건수, 평소 나간 양(참고치), 바쁜 시간, 요즘 흐름.
    p: weeks · drink_n(많이 나간 음료 이름 수, 2) · menu_n(음료 외 수량 말할 메뉴 수, 3) · skip_kw(메뉴 아닌 판매 줄 낱말)"""
    if ctx.is_hq:
        return None
    weeks = int(p.get("weeks", 4))
    drink_n, menu_n = int(p.get("drink_n", 2)), int(p.get("menu_n", 3))
    today = ctx.brief_date
    wd = WEEKDAYS[today.weekday()]
    daily = ctx.daily()
    days = []
    for k in range(1, weeks + 3):
        d = today - timedelta(days=7 * k)
        v = daily.get(ds(d)) or {}
        if not ctx.holiday(d) and v.get("amt", 0) > 0:
            days.append((d, v))
        if len(days) >= weeks:
            break
    if len(days) < 2:
        return None
    amts = sorted(v["amt"] for _, v in days)
    exp = median(amts)
    lo, hi = amts[0], amts[-1]
    cnt = round(median(v.get("cnt", 0) for _, v in days))
    data = {"weekday": wd, "weeks": len(days), "exp_sales": round(exp), "exp_sales_txt": won(exp),
            "low_sales_txt": won(lo), "high_sales_txt": won(hi).replace("약 ", ""), "exp_cnt": cnt,
            "exp_cnt_txt": f"{cnt:,}건"}
    s = (f"오늘 {wd}요일은 {data['exp_sales_txt']} 안팎의 매출이 예상됩니다. 휴일을 뺀 최근 {len(days)}주 {wd}요일은 "
         f"{data['low_sales_txt']}에서 {data['high_sales_txt']} 사이였고, 결제는 {data['exp_cnt_txt']} 정도였습니다.")
    # 요즘 흐름: 최근 2주 vs 그 전 2주 (같은 요일)
    if len(days) >= 4:
        tr = pct(days[0][1]["amt"] + days[1][1]["amt"], days[2][1]["amt"] + days[3][1]["amt"])
        if tr is not None and abs(tr) >= 10:
            data["recent_trend_pct"] = tr
            s += f" 최근 2주 {wd}요일은 그 전 2주보다 {abs(tr)}% {'많았' if tr > 0 else '적었'}습니다."
    # 평소 나간 양 — '이만큼 준비하라'가 아니라 참고치 (2026-10-02 사용자: 과거 수량을 그대로 준비하라니 이상하다)
    #  · 0원 줄(컵 선택·구분용 ★★★)이 수량 1~3위를 차지했다 → 다른 메뉴 단락처럼 금액 0 이하 제외 + 기호 이름·skip_kw 제외
    #  · 음료는 주문 받고 만든다 → 메뉴별 잔 수 대신 하루 음료 잔 수(컵·얼음·우유 기준)와 많이 나간 이름만
    #  · 미리 만드는 상품(음료 외)만 메뉴별 수량, 어림수로
    want = {ds(d) for d, _ in days}
    qty, amt = {}, {}
    for r in ctx.items():
        if r["bsn_dt"] in want:
            qty[r["gd_id"]] = qty.get(r["gd_id"], 0) + float(r.get("qty") or 0)
            amt[r["gd_id"]] = amt.get(r["gd_id"], 0) + float(r.get("amt") or 0)
    cand = sorted((g for g, q in qty.items() if q > 0 and amt.get(g, 0) > 0), key=lambda g: -qty[g])[:300]
    names = ctx.names(cand)
    skip = [k.strip().replace(" ", "") for k in str(p.get("skip_kw") or _PREP_SKIP_KW).split(",") if k.strip()]
    try:
        drink = set(ctx.cat_minors("DRINK"))
    except Exception:
        drink = set()
    n_days = len(days)
    drinks, made, drink_qty = [], [], 0.0
    for g in cand:
        rec = names.get(g) or {}
        nm = rec.get("gd_nm") or ""
        if not _HAS_LETTER.search(nm) or any(k in nm.replace(" ", "") for k in skip):
            continue
        if rec.get("gdmr_id") in drink:
            drink_qty += qty[g]
            drinks.append(nm)
        else:
            made.append((nm, qty[g] / n_days))
    if drinks and drink_qty / n_days >= 1:
        dq = about_qty(drink_qty / n_days)
        data.update({"drink_day_qty": dq, "drink_day_txt": f"{dq:,}잔쯤", "drink_top": drinks[:drink_n],
                     "drink_top_txt": names_txt(drinks[:drink_n])})
        s += (f" 평소 {wd}요일엔 음료가 하루 {data['drink_day_txt']} 나갔고, 가장 많이 나간 음료는 "
              f"{data['drink_top_txt']}입니다.")
    menu = [{"menu": nm, "qty": about_qty(a), "unit": "개"} for nm, a in made[:menu_n] if a >= 0.5]
    if menu:
        data["prep_menu"] = menu
        data["prep_menu_txt"] = ", ".join(f"{m['menu']} {m['qty']:,}개쯤" for m in menu)
        s += f" {'음료 말고는' if 'drink_day_txt' in data else f'평소 {wd}요일엔'} {data['prep_menu_txt']} 나갔습니다."
    if "drink_day_txt" in data or menu:
        # 금지할 말('준비하세요' 등)을 rule 에 적으면 AI 가 그 말을 따라 쓴다 (brief 138 "10개쯤 준비하시면 좋겠습니다")
        # → 해야 할 것만 적는다. data_params 의 rule 로 배포 없이 바꿀 수 있다.
        data["rule"] = str(p.get("rule") or (
            "이 단락은 오늘 흐름을 미리 알려 주는 정보다. 수량은 '평소 이 요일엔 이 정도 나갔다' 또는 '이 정도 나갈 것 "
            "같다'처럼 사실과 예상으로만 말하고, 이 단락에는 권유나 할 일을 붙이지 않는다. 이름과 수량은 주어진 글자 "
            "그대로 쓰고, 더하거나 다시 어림하지 않는다."))
    busy = _busy_window(ctx, want)
    if busy:
        data["busy_txt"] = range_txt(*busy)
        s += f" 가장 바쁜 시간은 {data['busy_txt']}입니다."
    try:                                              # 오늘 예보 (오늘 전망 단락이 하던 것 — 준비에 필요)
        wx = brief_weather.describe(ctx.forecast(today))
    except Exception:
        wx = ""
    if wx:
        data["weather_txt"] = wx
        s += f" 오늘 날씨는 {wx}입니다."
    h = ctx.holiday(today)
    if h:
        w = hol_word(h["nm"])
        s += f" 다만 오늘은 {w}{josa(w, ('이라', '라'))} 평소 {wd}요일과 다를 수 있습니다."
    data["say"] = s
    return data


def h_weekly_cmp(ctx: BriefCtx, p: dict):
    """지난주(월~일) 매출, 전주 대비, 가장 좋았던·약했던 요일."""
    end = ctx.end_date
    end = end - timedelta(days=(end.weekday() + 1) % 7)     # 가장 가까운 지난 일요일
    start = end - timedelta(days=6)
    daily = ctx.daily()
    cur = {start + timedelta(days=i): (daily.get(ds(start + timedelta(days=i))) or {}).get("amt", 0) for i in range(7)}
    prev = sum((daily.get(ds(start - timedelta(days=7 - i))) or {}).get("amt", 0) for i in range(7))
    total = sum(cur.values())
    if total <= 0:
        return None
    open_days = {k: v for k, v in cur.items() if v > 0}
    best = max(open_days, key=open_days.get)
    worst = min(open_days, key=open_days.get)
    p_w = pct(total, prev)
    data = {"week_sales": total, "week_sales_txt": won(total), "prev_week_sales_txt": won(prev),
            "vs_prev_week_pct": p_w, "cmp_txt": cmp_txt(p_w, "그 전주"),
            "best_day": WEEKDAYS[best.weekday()], "best_sales_txt": won(open_days[best]),
            "worst_day": WEEKDAYS[worst.weekday()], "worst_sales_txt": won(open_days[worst])}
    data["say"] = (f"지난주 매출은 {amt_cmp(data['week_sales_txt'], data['cmp_txt'])}. "
                   f"가장 좋았던 날은 {data['best_day']}요일 {data['best_sales_txt']}, "
                   f"가장 약했던 날은 {data['worst_day']}요일 {data['worst_sales_txt']}입니다.")
    drop_none_cmp(data, "vs_prev_week_pct", ("cmp_txt", "prev_week_sales_txt"))
    return data


def h_monthly_cmp(ctx: BriefCtx, p: dict):
    """지난달 결산 — 전월·전년 동월 대비, 월 베스트 메뉴."""
    first = ctx.brief_date.replace(day=1)
    last = first - timedelta(days=1)
    m_from = last.replace(day=1)
    pm_last = m_from - timedelta(days=1)
    pm_from = pm_last.replace(day=1)
    try:
        ly_from, ly_last = m_from.replace(year=m_from.year - 1), last.replace(year=last.year - 1)
    except ValueError:                                # 2월 29일
        ly_from, ly_last = m_from.replace(year=m_from.year - 1), last.replace(year=last.year - 1, day=28)
    daily = ctx.daily()

    def tot(a, b):
        return sum(v["amt"] for k, v in daily.items() if ds(a) <= k <= ds(b))
    cur, prev, ly = tot(m_from, last), tot(pm_from, pm_last), tot(ly_from, ly_last)
    if cur <= 0:
        return None
    rows = brief_db.item_daily(ctx.conn, ctx.h_id, ctx.s_id, ctx.shop_id, ds(m_from), ds(last))
    by = {}
    for r in rows:
        by[r["gd_id"]] = by.get(r["gd_id"], 0) + r["amt"]
    best_nm = ""
    if by:
        best_nm = ctx.nm(max(by, key=by.get))
    m = last.month
    data = {"month": m, "month_txt": f"{m}월", "month_sales": cur, "month_sales_txt": won(cur),
            "vs_prev_month_pct": pct(cur, prev), "vs_last_year_pct": pct(cur, ly),
            "prev_cmp_txt": cmp_txt(pct(cur, prev), "그 전달"),
            "ly_cmp_txt": cmp_txt(pct(cur, ly), "작년 같은 달"), "best_menu": best_nm}
    data["say"] = f"지난달 {m}월 매출은 {amt_cmp(data['month_sales_txt'], data['prev_cmp_txt'])}."
    if data["ly_cmp_txt"]:
        data["say"] += f" {data['ly_cmp_txt']}."
    drop_none_cmp(data, "vs_prev_month_pct", ("prev_cmp_txt",))
    drop_none_cmp(data, "vs_last_year_pct", ("ly_cmp_txt",))
    if best_nm:
        data["say"] += f" 지난달 가장 많이 팔린 메뉴는 {best_nm}입니다."
    return data


def h_record(ctx: BriefCtx, p: dict):
    """최고 매출 경신 — 개업 후 / 올해."""
    d = ctx.data_date
    sales = ctx.day(d)["amt"]
    if sales <= 0:
        return None
    hist = ctx.history()
    if hist["day_cnt"] >= int(p.get("min_days", 30)) and sales > float(hist["max_amt"] or 0):
        kind = "개업 후"
    else:
        year_vals = [v["amt"] for k, v in ctx.daily().items() if k.startswith(str(d.year)) and k < ds(d)
                     and v["amt"] > 0]
        if len(year_vals) < int(p.get("year_min_days", 60)) or sales <= max(year_vals):
            return None
        kind = "올해"
    day_word = ctx.day_label
    data = {"record_kind": kind, "sales": sales, "sales_txt": won(sales)}
    data["say"] = f"축하드립니다. {day_word} 매출이 {kind} 가장 높은 기록을 세웠습니다."
    return data


def h_afternoon_outlook(ctx: BriefCtx, p: dict):
    """중간 보고 — 남은 영업시간 날씨, 지난주 같은 요일 이 시각 이후 매출과 바쁜 시간."""
    cut = ctx.now
    d = ctx.data_date
    lw = d - timedelta(days=7)
    full = ctx.daily().get(ds(lw)) or ctx.live(lw)
    upto = ctx.live(lw, cut - timedelta(days=7))
    rest = max(full["amt"] - upto["amt"], 0)
    cut_hr = int((cut - datetime.combine(d, datetime.min.time())).total_seconds() // 3600)
    busy = _busy_window(ctx, {ds(lw)}, from_hr=cut_hr)
    fc = ctx.forecast(ctx.brief_date) or {}
    pm = {int(h): v for h, v in (fc.get("hours") or {}).items() if int(h) >= cut.hour}
    rain = any(v.get("pty") not in (None, "0") for v in pm.values())
    pops = [v["pop"] for v in pm.values() if v.get("pop") is not None]
    tmps = [v["tmp"] for v in pm.values() if v.get("tmp") is not None]
    wx = ""
    if pm:
        wx = ("비 소식이 있습니다" if rain else "비 소식은 없습니다")
        if pops and rain:
            wx += f". 강수확률은 최고 {int(max(pops))}%입니다"
        if tmps:
            wx += f". 이후 최고 기온은 {int(round(max(tmps)))}도입니다"
    if rest <= 0 and not wx:
        return None
    data = {"weather_txt": wx, "last_week_rest_sales": rest, "last_week_rest_txt": won(rest)}
    s = f"앞으로 남은 시간에는 {wx}. " if wx else ""
    if rest > 0:
        s += f"지난주 같은 요일에는 이 시각 이후에 {data['last_week_rest_txt']}이 더 팔렸"
        if busy:
            data["busy_txt"] = range_txt(*busy)
            s += f"고, {data['busy_txt']}가 가장 바빴습니다."
        else:
            s += "습니다."
    data["say"] = s.strip()
    return data


def h_tomorrow_outlook(ctx: BriefCtx, p: dict):
    """마감 — 내일 요일·날씨 예보, 지난주 같은 요일 매출."""
    tm = ctx.brief_date + timedelta(days=1)
    wd = WEEKDAYS[tm.weekday()]
    lw = tm - timedelta(days=7)
    lw_amt = (ctx.daily().get(ds(lw)) or {}).get("amt", 0)
    wx = brief_weather.describe(ctx.forecast(tm))
    if not wx and lw_amt <= 0:
        return None
    data = {"weekday": wd, "weather_txt": wx, "last_week_sales": lw_amt, "last_week_sales_txt": won(lw_amt)}
    s = f"내일은 {wd}요일" + (f"이고 날씨는 {wx}입니다." if wx else "입니다.")
    if lw_amt > 0:
        s += f" 지난주 {wd}요일 매출은 {data['last_week_sales_txt']}이었습니다."
    data["say"] = s
    return data


# ── 본사(브랜드) ─────────────────────────────────────
def _brand(ctx: BriefCtx, days: int) -> dict:
    return ctx._get(("brand", days), lambda: brief_db.brand_daily(
        ctx.conn, ctx.h_id, ctx.s_id, ds(ctx.end_date - timedelta(days=days - 1)), ds(ctx.end_date)))


def _shop_names(ctx: BriefCtx) -> dict:
    return ctx._get("shop_nms", lambda: {r["shop_id"]: speak_nm(r.get("shop_nm") or r["shop_id"])
                                         for r in brief_db.brand_shops(ctx.conn, ctx.h_id, ctx.s_id)})


def h_hq_total(ctx: BriefCtx, p: dict):
    d, c = ds(ctx.end_date), ds(ctx.end_date - timedelta(days=7))
    bd = _brand(ctx, 28)                              # 28일 — 부진 경보와 같은 캐시, 휴일이면 2·3주 전과도 비교
    cur = sum((v.get(d) or {}).get("amt", 0) for v in bd.values())
    prev = sum((v.get(c) or {}).get("amt", 0) for v in bd.values())
    shops = sum(1 for v in bd.values() if (v.get(d) or {}).get("amt", 0) > 0)
    if cur <= 0:
        return None
    pw = pct(cur, prev)
    href = holiday_ref(ctx, ctx.end_date, ctx.end_date - timedelta(days=7))
    data = {"brand": ctx.name, "sales": cur, "sales_txt": won(cur), "vs_last_week_pct": pw,
            "cmp_txt": cmp_txt(pw, (href["ref_prefix"] if href else "") + "지난주 같은 요일"),
            "shop_cnt": shops, "shop_cnt_txt": f"{shops}곳"}
    alt_say = ""
    if href and pw is not None:
        data["last_week_holiday"] = href["word"]
        if href["alt"]:
            a = ds(href["alt"])
            p_alt = pct(cur, sum((v.get(a) or {}).get("amt", 0) for v in bd.values()))
            if p_alt is not None:
                data["vs_alt_pct"] = p_alt
                data["alt_cmp_txt"] = alt_cmp_txt(p_alt, f"휴일이 아니었던 {href['alt_label']} 같은 요일")
                alt_say = f" {data['alt_cmp_txt']}."
        if not alt_say:
            alt_say = " 휴일과 비교한 것이라 차이가 크게 보일 수 있습니다."
    data["say"] = (f"{ctx.day_label} {ctx.name or '전체'} 매장 매출 합계는 {amt_cmp(data['sales_txt'], data['cmp_txt'])}."
                   f"{alt_say} 영업한 매장은 {data['shop_cnt_txt']}입니다.")
    drop_none_cmp(data, "vs_last_week_pct", ("cmp_txt",))
    note = (holiday_note(ctx, ctx.end_date, ctx.end_date - timedelta(days=7), ctx.day_label)
            if pw is not None else "")
    if note:
        data["holiday_note"] = note
        data["say"] += " " + note
    return data


def h_hq_rank(ctx: BriefCtx, p: dict):
    top_n, min_shops = int(p.get("top_n", 3)), int(p.get("min_shops", 4))
    d, c = ds(ctx.end_date), ds(ctx.end_date - timedelta(days=7))
    nm = _shop_names(ctx)
    rows = []
    for sid, v in _brand(ctx, 8).items():
        a, b = (v.get(d) or {}).get("amt", 0), (v.get(c) or {}).get("amt", 0)
        if a > 0 and b > 0 and sid in nm:
            rows.append((sid, pct(a, b)))
    if len(rows) < min_shops:
        return None
    rows.sort(key=lambda x: -x[1])
    up = [(nm[s], x) for s, x in rows[:top_n] if x > 0]
    down = [(nm[s], x) for s, x in reversed(rows[-top_n:]) if x < 0]
    if not up and not down:
        return None

    def txt(lst, word):
        return ", ".join(f"{n} {abs(x)}% {word}" for n, x in lst)
    data = {"up": [{"shop": n, "pct": x} for n, x in up], "down": [{"shop": n, "pct": x} for n, x in down],
            "up_txt": txt(up, "증가"), "down_txt": txt(down, "감소")}
    href = holiday_ref(ctx, ctx.end_date, ctx.end_date - timedelta(days=7))
    ref = f"{href['ref_prefix'] if href else ''}지난주 같은 요일보다"   # 휴일과 비교한 순위임을 앞 문장에서 밝힌다
    parts = []
    if up:
        parts.append(f"{ref} 많이 오른 매장은 {data['up_txt']}입니다.")
    if down:
        parts.append(f"많이 내린 매장은 {data['down_txt']}입니다." if up else f"{ref} 많이 내린 매장은 {data['down_txt']}입니다.")
    if href:
        data["last_week_holiday"] = href["word"]
    data["say"] = " ".join(parts)
    return data


def h_hq_alert(ctx: BriefCtx, p: dict):
    weeks, drop = int(p.get("weeks", 3)), float(p.get("drop_pct", -10))
    blocks = ctx.week_blocks(weeks + 1)
    nm = _shop_names(ctx)
    hits = []
    for sid, v in _brand(ctx, 7 * (weeks + 1)).items():
        tots = [sum(x["amt"] for k, x in v.items() if ds(a) <= k <= ds(b)) for a, b in blocks]
        if tots[-1] <= 0 or sid not in nm:
            continue
        if all(tots[i] < tots[i + 1] for i in range(weeks)):
            dp = pct(tots[0], tots[-1])
            if dp is not None and dp <= drop:
                hits.append((nm[sid], dp))
    if not hits:
        return None
    hits.sort(key=lambda x: x[1])
    hits = hits[:3]
    # 비율은 '이번 주 매출이 {weeks}주 전 주보다 몇 % 줄었나' — 어제 하루 감소로 오해되지 않게 기간을 붙인다 (2026-10-02)
    data = {"shops": [{"shop": n, "pct": x} for n, x in hits], "weeks": weeks,
            "shops_txt": ", ".join(f"{n} {weeks}주 전보다 주간 매출 {abs(x)}% 감소" for n, x in hits)}
    data["say"] = (f"{weeks}주 연속 주간 매출이 줄어든 매장이 있습니다. "
                   + " ".join(f"{n}{josa(n, ('은', '는'))} 최근 한 주 매출이 {weeks}주 전보다 {abs(x)}% 줄었습니다."
                              for n, x in hits))
    return data


def h_hq_menu(ctx: BriefCtx, p: dict):
    top_n, min_qty = int(p.get("top_n", 3)), float(p.get("min_qty", 20))
    end = ctx.end_date - timedelta(days=(ctx.end_date.weekday() + 1) % 7)
    split, fm = end - timedelta(days=6), end - timedelta(days=13)
    items = brief_db.brand_items(ctx.conn, ctx.h_id, ctx.s_id, ds(fm), ds(split), ds(end))
    rows = [(g, v["cur_qty"], v["prev_qty"]) for g, v in items.items()
            if v["cur_amt"] > 0 and max(v["cur_qty"], v["prev_qty"]) >= min_qty and v["prev_qty"] > 0]
    ups = sorted((r for r in rows if r[1] > r[2]), key=lambda r: -(r[1] - r[2]) / r[2])[:top_n]
    downs = sorted((r for r in rows if r[1] < r[2]), key=lambda r: (r[1] - r[2]) / r[2])[:top_n]
    new_ids = set(brief_db.brand_new_goods(ctx.conn, ctx.h_id, ctx.s_id,
                                           ds(end - timedelta(days=int(p.get("new_days", 28))))))
    news = sorted(((g, v["cur_qty"]) for g, v in items.items() if g in new_ids and v["cur_qty"] > 0),
                  key=lambda x: -x[1])[:2]
    names = ctx.names([r[0] for r in ups + downs] + [g for g, _ in news])
    nmf = lambda g: (names.get(g) or {}).get("gd_nm") or ""
    up_l = [(nmf(g), pct(c, pv)) for g, c, pv in ups if nmf(g)]
    dn_l = [(nmf(g), pct(c, pv)) for g, c, pv in downs if nmf(g)]
    nw_l = [(nmf(g), int(q)) for g, q in news if nmf(g)]
    if not (up_l or dn_l or nw_l):
        return None
    data = {"up_txt": ", ".join(f"{n} {abs(x)}% 증가" for n, x in up_l),
            "down_txt": ", ".join(f"{n} {abs(x)}% 감소" for n, x in dn_l),
            "new_txt": ", ".join(f"{n} {q:,}개" for n, q in nw_l)}
    parts = []
    if up_l:
        parts.append(f"지난주 전체 매장에서 판매가 늘어난 메뉴는 {data['up_txt']}입니다.")
    if dn_l:
        parts.append(f"줄어든 메뉴는 {data['down_txt']}입니다.")
    if nw_l:
        parts.append(f"새로 나온 메뉴는 지난주 {data['new_txt']}가 팔렸습니다.")
    data["say"] = " ".join(parts)
    return data


# ══════════════════════════════════════════════════
# 제안 단락 (근거 숫자 say + 제안 문구 msg_template)
# ══════════════════════════════════════════════════
def _week_hour_shares(ctx: BriefCtx, h_from: int, h_to: int, weeks: int = 4) -> list:
    """주 블록별 [h_from, h_to) 시간 매출 비중(%)."""
    hh = ctx.hourly()
    out = []
    for a, b in ctx.week_blocks(weeks):
        tot = part = 0
        for (d, h), v in hh.items():
            if ds(a) <= d <= ds(b):
                tot += v["amt"]
                if h_from <= h < h_to:
                    part += v["amt"]
        out.append(share(part, tot))
    return out


def h_idle_hour(ctx: BriefCtx, p: dict):
    """영업시간 중 특정 2시간대 매출 비중이 4주 연속 7% 미만."""
    weeks, max_share, win = int(p.get("weeks", 4)), float(p.get("max_share", 7)), int(p.get("window", 2))
    hours = ctx.op_hours()
    if len(hours) < win + 2:
        return None
    inner = hours[1:-1]                               # 문 연 첫 시간·마지막 시간은 원래 적다 → 제외
    best = None
    for h in inner:
        if any(x not in hours for x in range(h, h + win)) or (h + win - 1) > inner[-1]:
            continue
        shares = _week_hour_shares(ctx, h, h + win, weeks)
        if any(s is None for s in shares) or not all(s < max_share for s in shares):
            continue
        avg = sum(shares) / len(shares)
        if not best or avg < best[1]:
            best = (h, avg)
    if not best:
        return None
    h, avg = best
    data = {"hour_from": h, "hour_to": h + win, "hour_range_txt": range_txt(h, h + win),
            "share_pct": round(avg, 1), "share_txt": pct_txt(round(avg))}
    data["say"] = (f"최근 4주 동안 {data['hour_range_txt']} 매출이 하루 매출의 {data['share_txt']}에 그쳤습니다.")
    return data


def _weekly_item_qty(ctx: BriefCtx, weeks: int) -> dict:
    """{gd_id: [w0, w1, …]} 최근 주부터 + 금액 합 (0원 상품 제외용)."""
    blocks = ctx.week_blocks(weeks)
    out, amt = {}, {}
    for r in ctx.items():
        for i, (a, b) in enumerate(blocks):
            if ds(a) <= r["bsn_dt"] <= ds(b):
                out.setdefault(r["gd_id"], [0] * weeks)[i] += r["qty"]
                amt[r["gd_id"]] = amt.get(r["gd_id"], 0) + r["amt"]
                break
    return {g: v for g, v in out.items() if amt.get(g, 0) > 0}


def h_menu_trend(ctx: BriefCtx, p: dict):
    """메뉴 판매량 연속 하락(dir=down) / 연속 급증(dir=up)."""
    down = (p.get("dir") or "down") == "down"
    weeks = int(p.get("weeks", 3 if down else 2))
    wq = _weekly_item_qty(ctx, weeks + 1)
    best = None
    for g, q in wq.items():
        seq = list(reversed(q))                       # 오래된 주 → 최근 주
        if down:
            if seq[0] < float(p.get("min_qty", 10)) or not all(seq[i] > seq[i + 1] for i in range(weeks)):
                continue
            if seq[-1] <= 0:                          # 지난주 0개 = 판매를 멈춘 메뉴(시즌 메뉴 내림·품절)일 가능성이 커
                continue                              # '메뉴판 위치를 바꿔 보라'는 제안이 엉뚱해진다 (2026-10-02 파인 콜라다)
            ch = pct(seq[-1], seq[0])
            if ch is None or ch > float(p.get("drop_pct", -30)):
                continue
            if not best or ch < best[1]:
                best = (g, ch, seq)
        else:
            rise = float(p.get("rise_pct", 30))
            if seq[0] < float(p.get("min_qty", 5)):
                continue
            chs = [pct(seq[i + 1], seq[i]) for i in range(weeks)]
            if any(c is None or c < rise for c in chs):
                continue
            if not best or chs[-1] > best[1]:
                best = (g, chs[-1], seq)
    if not best:
        return None
    g, ch, seq = best
    menu = ctx.nm(g)
    if not menu:
        return None
    data = {"menu": menu, "weekly_qty": seq, "change_pct": ch, "first_qty_txt": f"{int(seq[0]):,}개",
            "last_qty_txt": f"{int(seq[-1]):,}개"}
    if down:
        data["say"] = (f"{menu}{josa(menu, ('은', '는'))} {weeks}주 연속 판매가 줄어 주당 {data['first_qty_txt']}에서 "
                       f"{data['last_qty_txt']}로 {abs(ch)}% 줄었습니다.")
    else:
        data["say"] = (f"{menu}{josa(menu, ('은', '는'))} {weeks}주 연속 판매가 크게 늘어 지난주 "
                       f"{data['last_qty_txt']}가 팔렸습니다.")
    return data


def h_add_on(ctx: BriefCtx, p: dict):
    """상위 메뉴 주문의 단품 결제 비율 70% 이상."""
    wq = _weekly_item_qty(ctx, 4)
    if not wq:
        return None
    g = max(wq, key=lambda x: sum(wq[x]))
    a, b = ctx.end_date - timedelta(days=27), ctx.end_date
    mix = brief_db.receipt_mix(ctx.conn, ctx.h_id, ctx.s_id, ctx.shop_id, ctx.shop.get("goods_shop") or "ALL",
                               ds(a), ds(b), "g.gd_id = ?", [g])
    if mix["with_a"] < int(p.get("min_receipts", 30)):
        return None
    r = share(mix["only_a"], mix["with_a"])
    if r is None or r < float(p.get("single_pct", 70)):
        return None
    menu = ctx.nm(g)
    if not menu:
        return None
    data = {"menu": menu, "single_pct": round(r), "single_txt": pct_txt(round(r)), "orders": mix["with_a"]}
    data["say"] = (f"가장 많이 팔리는 {menu} 주문의 {data['single_txt']}가 이 메뉴 하나만 결제한 주문이었습니다.")
    return data


def h_weak_day(ctx: BriefCtx, p: dict):
    """특정 요일 매출이 4주 내내 그 주의 최저."""
    weeks = int(p.get("weeks", 4))
    daily = ctx.daily()
    mins, ratios = [], []
    for a, b in ctx.week_blocks(weeks):
        days = {(a + timedelta(days=i)): (daily.get(ds(a + timedelta(days=i))) or {}).get("amt", 0) for i in range(7)}
        open_d = {k: v for k, v in days.items() if v > 0}
        if len(open_d) < 5:
            return None
        lo = min(open_d, key=open_d.get)
        mins.append(lo.weekday())
        ratios.append(pct(open_d[lo], sum(open_d.values()) / len(open_d)))
    if len(set(mins)) != 1:
        return None
    wd = WEEKDAYS[mins[0]]
    avg_r = int(round(sum(ratios) / len(ratios)))
    data = {"weekday": wd, "vs_week_avg_pct": avg_r}
    data["say"] = f"최근 {weeks}주 내내 {wd}요일 매출이 가장 낮았습니다. 그 주 평균보다 {abs(avg_r)}% 낮습니다."
    return data


def h_weather_menu(ctx: BriefCtx, p: dict):
    """오늘 비·폭염·한파 예보 + 과거 같은 날씨에 판매가 늘었던 메뉴 (cat 을 주면 그 분류만)."""
    conds = p.get("conds") or ["RAIN", "SNOW", "HEAT>=33", "COLD<=-5"]
    th = _thresholds(conds)
    fc = ctx.forecast(ctx.brief_date)
    if not fc:
        return None
    hit = _cond_of(conds, fc, fc.get("tmx"), fc.get("tmn"))
    if not hit:
        return None
    cond, cond_word = hit
    fm, to = ctx.end_date - timedelta(days=180), ctx.end_date
    daily = ctx.daily()
    sale_days = {k for k, v in daily.items() if ds(fm) <= k <= ds(to) and v["amt"] > 0}
    wdays = sorted(_hist_matches(ctx, cond, th, fm, to) & sale_days)
    n_in, n_out = len(wdays), len(sale_days) - len(wdays)
    if n_in < int(p.get("min_days", 3)) or n_out < 10:
        return None
    split = brief_db.item_qty_split(ctx.conn, ctx.h_id, ctx.s_id, ctx.shop_id, ds(fm), ds(to), wdays)
    rise, min_avg = float(p.get("rise_pct", 20)), float(p.get("min_avg", 3))
    cands = []
    for g, v in split.items():
        a_in = v["in_qty"] / n_in
        a_out = (v["all_qty"] - v["in_qty"]) / n_out
        if a_in >= min_avg and a_out > 0:
            ch = pct(a_in, a_out)
            if ch is not None and ch >= rise:
                cands.append((g, ch, a_in))
    if not cands:
        return None
    cands.sort(key=lambda x: (-x[1] * min(x[2], 30)))
    cat = p.get("cat")
    if cat:
        kws = ctx.cat_keywords(cat)
        cat_m = set(ctx.cat_minors(cat))
        names = ctx.names([g for g, _, _ in cands[:40]])
        cands = [c for c in cands[:40]
                 if (names.get(c[0]) or {}).get("gdmr_id") in cat_m
                 or any(k in ((names.get(c[0]) or {}).get("gd_nm") or "") for k in kws if len(k) >= 2)]
        if not cands:
            return None
    g, ch, _ = cands[0]
    menu = ctx.nm(g)
    if not menu:
        return None
    data = {"cond": cond, "cond_txt": cond_word, "menu": menu, "rise_pct": ch, "rise_txt": pct_txt(ch),
            "weather_txt": brief_weather.describe(fc)}
    data["say"] = (f"오늘 {cond_word} 날씨가 예보돼 있습니다. 최근 6개월 {cond_word} 날에는 {menu}{josa(menu, ('이', '가'))} "
                   f"평소보다 {data['rise_txt']} 더 팔렸습니다.")
    return data


def h_ticket_trend(ctx: BriefCtx, p: dict):
    """객단가 4주 연속 하락(건수 유지) / 결제 건수 4주 연속 하락(객단가 유지)."""
    mode = p.get("mode") or "ticket"
    weeks, tol = int(p.get("weeks", 4)), float(p.get("tol_pct", 10))
    daily = ctx.daily()
    amt, cnt = [], []
    for a, b in reversed(ctx.week_blocks(weeks)):     # 오래된 주 → 최근 주
        rows = [v for k, v in daily.items() if ds(a) <= k <= ds(b)]
        amt.append(sum(r["amt"] for r in rows))
        cnt.append(sum(r["cnt"] for r in rows))
    if min(cnt) <= 0:
        return None
    tk = [a / c for a, c in zip(amt, cnt)]
    falling = lambda s: all(s[i] > s[i + 1] for i in range(len(s) - 1))
    if mode == "ticket":
        ch = pct(cnt[-1], cnt[0])
        if not falling(tk) or ch is None or abs(ch) > tol:
            return None
        data = {"ticket_from_txt": won(tk[0]), "ticket_to_txt": won(tk[-1]), "change_pct": pct(tk[-1], tk[0])}
        data["say"] = (f"최근 {weeks}주 연속 객단가가 줄어 {data['ticket_from_txt']}에서 {data['ticket_to_txt']}가 "
                       f"됐습니다. 결제 건수는 비슷합니다.")
    else:
        ch = pct(tk[-1], tk[0])
        if not falling(cnt) or ch is None or abs(ch) > tol:
            return None
        data = {"cnt_from_txt": f"{int(cnt[0]):,}건", "cnt_to_txt": f"{int(cnt[-1]):,}건",
                "change_pct": pct(cnt[-1], cnt[0])}
        data["say"] = (f"최근 {weeks}주 연속 결제 건수가 줄어 주당 {data['cnt_from_txt']}에서 {data['cnt_to_txt']}가 "
                       f"됐습니다. 객단가는 비슷합니다.")
    return data


def h_receipt_mix(ctx: BriefCtx, p: dict):
    """영수증 구성 — mode only(시간대 음료 단품) / with_b(음료+디저트 동시구매) / any(주류 동시주문)."""
    mode = p.get("mode") or "any"
    a_m = ctx.cat_minors(p.get("a_cat") or "DRINK")
    if not a_m:
        return None
    b_m = ctx.cat_minors(p["b_cat"]) if p.get("b_cat") else []
    a_cond = f"gd.gdmr_id IN ({', '.join(['?'] * len(a_m))})"
    b_cond = f"gd.gdmr_id IN ({', '.join(['?'] * len(b_m))})" if b_m else "1 = 0"
    a, b = ctx.end_date - timedelta(days=27), ctx.end_date
    hr_from, hr_to = p.get("hr_from"), p.get("hr_to")
    tot_share = None
    if mode == "only" and hr_from is not None:
        tot_share = share(sum(v["amt"] for (d, h), v in ctx.hourly().items() if int(hr_from) <= h < int(hr_to)),
                          sum(v["amt"] for v in ctx.hourly().values()))
        if tot_share is None or tot_share < float(p.get("share_min", 25)):
            return None
    mix = brief_db.receipt_mix(ctx.conn, ctx.h_id, ctx.s_id, ctx.shop_id, ctx.shop.get("goods_shop") or "ALL",
                               ds(a), ds(b), a_cond, a_m, b_cond, b_m,
                               int(hr_from) if hr_from is not None else None,
                               int(hr_to) if hr_to is not None else None)
    if mode == "only":
        r = share(mix["only_a"], mix["receipts"])
        if tot_share is None or mix["receipts"] < int(p.get("min_receipts", 30)) or r is None \
                or r < float(p.get("ratio_min", 80)):
            return None
        data = {"share_pct": round(tot_share), "share_txt": pct_txt(round(tot_share)),
                "ratio_pct": round(r), "ratio_txt": pct_txt(round(r)), "hour_range_txt": range_txt(int(hr_from), int(hr_to))}
        data["say"] = (f"{data['hour_range_txt']} 매출이 하루의 {data['share_txt']}를 차지하고, 이 시간 주문의 "
                       f"{data['ratio_txt']}가 음료만 결제했습니다.")
    elif mode == "with_b":
        if not b_m:
            return None
        r = share(mix["with_a_b"], mix["with_a"])
        if mix["with_a"] < int(p.get("min_receipts", 50)) or r is None or r >= float(p.get("ratio_max", 10)):
            return None
        data = {"ratio_pct": r, "ratio_txt": pct_txt(round(r, 1) if r < 10 else round(r))}
        data["say"] = f"최근 4주 음료 주문 가운데 디저트를 함께 산 주문은 {data['ratio_txt']}뿐입니다."
    else:
        r = share(mix["with_a"], mix["receipts"])
        if mix["with_a"] <= 0 or mix["receipts"] < int(p.get("min_receipts", 50)) or r is None \
                or r >= float(p.get("ratio_max", 15)):
            return None
        data = {"ratio_pct": r, "ratio_txt": pct_txt(round(r))}
        data["say"] = f"최근 4주 주문 가운데 주류가 함께 나간 주문은 {data['ratio_txt']}입니다."
    return data


def h_season_temp(ctx: BriefCtx, p: dict):
    """최고기온 25도 이상 / 10도 이하로 처음 들어선 날 (카페 시즌 메뉴)."""
    hot, cold, days = float(p.get("hot", 25)), float(p.get("cold", 10)), int(p.get("days", 7))
    fc = ctx.forecast(ctx.brief_date)
    if not fc or fc.get("tmx") is None:
        return None
    tmx = fc["tmx"]
    hist = ctx.wx_hist()
    prev = [hist.get(ds(ctx.brief_date - timedelta(days=i)), {}).get("max_ta") for i in range(1, days + 1)]
    prev = [x for x in prev if x is not None]
    if len(prev) < max(3, days // 2):
        return None
    if tmx >= hot and all(x < hot for x in prev):
        kind, drink, word = "HOT", "아이스", f"올라 처음으로 {int(hot)}도를 넘습니다"
    elif tmx <= cold and all(x > cold for x in prev):
        kind, drink, word = "COLD", "따뜻한", f"내려 처음으로 {int(cold)}도 아래입니다"
    else:
        return None
    data = {"season": kind, "season_drink": drink, "tmx": int(round(tmx)), "tmx_txt": f"{int(round(tmx))}도"}
    data["say"] = f"오늘 최고 기온이 {data['tmx_txt']}로 {word}."
    return data


def h_hour_share(ctx: BriefCtx, p: dict):
    """시간대 매출 비중 조건 (ranges 모두 만족) — 일반음식점 점심 쏠림·브레이크타임, 주점 이른 저녁."""
    ranges = p.get("ranges") or []
    if not ranges:
        return None
    hh = ctx.hourly()
    tot = sum(v["amt"] for v in hh.values())
    if tot <= 0:
        return None
    around = p.get("open_around")
    if around:
        hours = ctx.op_hours()
        if not (any(h < int(around[0]) for h in hours) and any(h >= int(around[1]) for h in hours)):
            return None
    parts, vals = [], []
    for r in ranges:
        f, t = int(r["from"]), int(r["to"])
        s = share(sum(v["amt"] for (d, h), v in hh.items() if f <= h < t), tot)
        ok = s is not None and (s >= float(r["pct"]) if r.get("op") == "ge" else s < float(r["pct"]))
        if not ok:
            return None
        vals.append({"range_txt": range_txt(f, t), "share_pct": s})
        parts.append(f"{range_txt(f, t)}가 {pct_txt(round(s, 1) if s < 10 else round(s))}")
    data = {"ranges": vals, "share_txt": ", ".join(parts)}
    data["say"] = f"최근 4주 매출 가운데 {data['share_txt']}를 차지합니다."
    return data


def h_close_share(ctx: BriefCtx, p: dict):
    """마감 전 2시간 매출 비중 5% 미만 (베이커리)."""
    ch = ctx.close_hour()
    hours = int(p.get("hours", 2))
    if ch is None:
        return None
    hh = ctx.hourly()
    tot = sum(v["amt"] for v in hh.values())
    s = share(sum(v["amt"] for (d, h), v in hh.items() if ch - hours <= h < ch), tot)
    if s is None or s >= float(p.get("max_share", 5)):
        return None
    data = {"hour_range_txt": range_txt(ch - hours, ch), "share_pct": s, "share_txt": pct_txt(round(s, 1))}
    data["say"] = f"마감 전 {hours}시간인 {data['hour_range_txt']} 매출이 하루의 {data['share_txt']}뿐입니다."
    return data


def h_sellout(ctx: BriefCtx, p: dict):
    """특정 빵의 마지막 판매 시각이 3일 연속 마감 3시간 이전."""
    days, early, min_qty = int(p.get("days", 3)), int(p.get("early_hours", 3)), float(p.get("min_qty", 3))
    ch = ctx.close_hour()
    if ch is None:
        return None
    a, b = ctx.end_date - timedelta(days=days - 1), ctx.end_date
    rows = brief_db.item_last_sale(ctx.conn, ctx.h_id, ctx.s_id, ctx.shop_id, ds(a), ds(b))
    by = {}
    for r in rows:
        by.setdefault(r["gd_id"], []).append(r)
    limit = (ch - early) * 60
    cands = [(g, sum(r["last_min"] for r in rs) / len(rs)) for g, rs in by.items()
             if len(rs) >= days and all(r["qty"] >= min_qty and r["last_min"] <= limit for r in rs)]
    if not cands:
        return None
    cat = p.get("cat")
    if cat:
        cat_m = set(ctx.cat_minors(cat))
        if cat_m:
            names = ctx.names([g for g, _ in cands])
            cands = [c for c in cands if (names.get(c[0]) or {}).get("gdmr_id") in cat_m]
    if not cands:
        return None
    g, avg_min = min(cands, key=lambda x: x[1])
    menu = ctx.nm(g)
    if not menu:
        return None
    last_h = int(avg_min // 60)
    data = {"menu": menu, "last_hour_txt": hour_txt(last_h), "close_hour_txt": hour_txt(ch)}
    data["say"] = (f"{menu}{josa(menu, ('은', '는'))} 최근 {days}일 동안 {data['last_hour_txt']}쯤 마지막으로 팔렸습니다. "
                   f"마감인 {data['close_hour_txt']}보다 {early}시간 넘게 일찍 다 팔리는 것 같습니다.")
    return data


def h_weekday_ratio(ctx: BriefCtx, p: dict):
    """요일 묶음 평균 매출 비교 — 주말이 평일의 1.5배 이상 / 월~목이 금·토의 40% 미만."""
    a_days, b_days = set(p.get("a_days") or []), set(p.get("b_days") or [])
    a_nm, b_nm = p.get("a_nm") or "주말", p.get("b_nm") or "평일"
    fm = ctx.end_date - timedelta(days=27)
    a_v, b_v = [], []
    for k, v in ctx.daily().items():
        if k < ds(fm) or k > ds(ctx.end_date) or v["amt"] <= 0:
            continue
        wd = datetime.strptime(k, "%Y-%m-%d").weekday()
        if wd in a_days:
            a_v.append(v["amt"])
        elif wd in b_days:
            b_v.append(v["amt"])
    if len(a_v) < 3 or len(b_v) < 3:
        return None
    a_avg, b_avg = sum(a_v) / len(a_v), sum(b_v) / len(b_v)
    r = a_avg / b_avg if b_avg > 0 else None
    th = float(p.get("ratio", 1.5))
    if r is None or not (r >= th if (p.get("op") or "ge") == "ge" else r < th):
        return None
    data = {"a_avg_txt": won(a_avg), "b_avg_txt": won(b_avg), "ratio": round(r, 1)}
    if r >= 1:
        data["ratio_txt"] = f"{round(r, 1):g}배"
        data["say"] = (f"최근 4주 {a_nm} 하루 평균 매출이 {data['a_avg_txt']}으로 "
                       f"{b_nm}의 {data['b_avg_txt']}보다 {data['ratio_txt']} 많습니다.")
    else:
        data["ratio_txt"] = pct_txt(int(round(r * 100)))
        data["say"] = (f"최근 4주 {a_nm} 하루 평균 매출이 {data['a_avg_txt']}으로 "
                       f"{b_nm} 평균 {data['b_avg_txt']}의 {data['ratio_txt']} 수준입니다.")
    return data


HANDLERS = {
    # 분석
    "sales_cmp": h_sales_cmp, "top_menu": h_top_menu, "weather_effect": h_weather_effect,
    "today_outlook": h_today_outlook, "prep_forecast": h_prep_forecast, "weekly_cmp": h_weekly_cmp, "monthly_cmp": h_monthly_cmp,
    "record": h_record, "afternoon_outlook": h_afternoon_outlook, "tomorrow_outlook": h_tomorrow_outlook,
    "hq_total": h_hq_total, "hq_rank": h_hq_rank, "hq_alert": h_hq_alert, "hq_menu": h_hq_menu,
    # 제안
    "idle_hour": h_idle_hour, "menu_trend": h_menu_trend, "add_on": h_add_on, "weak_day": h_weak_day,
    "weather_menu": h_weather_menu, "ticket_trend": h_ticket_trend, "receipt_mix": h_receipt_mix,
    "season_temp": h_season_temp, "hour_share": h_hour_share, "close_share": h_close_share,
    "sellout": h_sellout, "weekday_ratio": h_weekday_ratio,
}
