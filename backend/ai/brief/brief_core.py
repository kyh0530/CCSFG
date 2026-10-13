"""AI 매출 브리핑 - 생성 흐름 (대상 1곳 × 시점 1개 = 브리핑 1건)

  ① 센터 DB(짧게): AI 사용 허용(AiJob.for_batch.open — 인증 DB SHOP_AI_YN) → 이력 행 잡기 → 단락 고르기·집계
  ② 센터 DB 연결 없이: AI 문장화(ai_engine.call_json) → 검증(입력에 없는 숫자·길이) → 실패 시 템플릿 문장
     공용 통장(AI_AMT)이 바닥났으면 AI·음성 없이 템플릿 글만 (gen_st='Q')
  ③ 음성 합성(ai_tts) → 파일 저장(WEBCC_BRIEF_AUDIO_DIR) → 이력(ai_brief_log) → 사용량 기록(ai_usage_log, 통장 차감)

계산·판정은 brief_sections(서버), 문장 다듬기만 AI. AI 는 새 숫자·원인·조언을 만들지 않는다 → 검증으로 막는다.
"""
import json
import logging
import os
import random
import re
import zlib
from datetime import date, datetime, time, timedelta
from time import monotonic

from ai.brief import brief_store
from ai.brief.brief_sections import (BriefCtx, HANDLERS, WEEKDAYS, day_context, holiday_calendar, holiday_text,
                                      josa, params_of, time_txt, weather_context, weekday_ok)
from ai.core import ai_common_db, ai_engine, ai_prompt, ai_tts
from ai.core.ai_common_db import AiDbError
from ai.core.ai_engine import AiBusyError, AiEngineError
from ai.core.ai_errors import AiDenied
from ai.core.ai_guard import AiJob
from ai.core.provider_openai import ProviderError
from common_db import get_pool_conn

log = logging.getLogger(__name__)

FEATURE_CD = "SALES_BRIEF"
PROMPT_KD = "MAIN"

# 화면에서 날짜를 골라 듣는 방식 (2026-10-01 사용자 — 배치·알림 관리 부담 대신)
#   지난 날짜 = 그날의 일일 보고(DAY) 하나 / 오늘 = 영업 시작(MORNING)·중간 보고(LUNCH)·마감 보고(CLOSE)
DAY_SLOT = "DAY"
TODAY_SLOTS = ("MORNING", "LUNCH", "CLOSE")

# 출력 스키마 (코드 고정)
SCHEMA = {
    "type": "object",
    "properties": {"text": {"type": "string", "description": "브리핑 전체 문장"}},
    "required": ["text"],
    "additionalProperties": False,
}

_SYSTEM_V0 = """
너는 외식업 매장 사장님에게 매출 브리핑을 들려주는 비서다. 지금은 {{slot_nm}}이다.

[말투]
- 존댓말. 인사로 시작해 맺음말로 끝나는, 귀로 듣는 하나의 이야기로 말한다.
- target 이 hq 이면 매장 사장님이 아니라 본사 담당자에게 말한다.
- 귀로 듣는 글이다. 표, 목록 기호, 괄호, 영문 약어, 이모지를 쓰지 않는다.

[숫자와 사실]
- 주어진 JSON 의 숫자와 사실만 쓴다. 새 숫자, 원인, 조언을 만들지 않는다.
- 금액, 건수, 비율, 시각은 각 항목에 이미 써 둔 글자(say 와 이름이 _txt 로 끝나는 값, 예: "약 132만 원", "12% 줄었습니다")를 그대로 옮긴다. 다른 형태로 바꾸거나 다시 계산하지 않는다.
- 날짜는 date_txt 를 쓴다. 이 브리핑이 다루는 날은 data_day 로 부른다. 지난 날짜 일일 보고에서 그날을 '어제'나 '오늘'이라고 하지 않는다.
- 숫자는 원래 붙어 있던 대상·기간과 함께 옮긴다. 예를 들어 '최근 한 주 매출이 3주 전보다 36% 줄었다'를 '어제 36% 줄었다'로 바꾸지 않는다.
- 매장·메뉴 이름은 주어진 그대로 쓴다. 줄이거나 비슷한 이름끼리 합치지 않는다.

[구성]
- sections 순서대로 이어진 하나의 브리핑으로 말한다. 각 단락의 say 가 그 단락의 사실이다. 문장은 자연스럽게 다듬되 사실과 숫자는 그대로 둔다.
- type 이 suggest 인 단락은 근거(say)를 먼저 말하고, suggestion 의 제안을 전한다. 무엇을 하라는 뜻은 그대로 두되 suggestion 문장을 그대로 읽지 말고 매번 새로운 표현으로 다듬는다. 제안을 새로 만들거나 덧붙이지 않는다.
- tone 이 있는 단락은 그 말투로 말한다.
- data_until 이 있으면(중간 보고) 그 rule 대로 몇 시까지 집계한 매출인지 인사 바로 다음에 꼭 말한다.
- day_context.holiday 가 있으면 그 안의 rule 대로 휴일을 짧게 알려 준다. 단락 say 에 휴일 때문에 비교가 다를 수 있다는 말이 있으면 빼지 않는다.
- 맨 끝에 closing 의 guide 에 맞는 끝인사를 tone 의 느낌으로 한두 문장 붙인다. 매출이 오르면 칭찬, 줄면 다독이며 격려한다. 매번 새로운 표현을 쓰고, 숫자는 넣지 않는다.
- 전체 {{max_chars}}자 이내.

[자유롭게 할 것]
- 인사말, 단락을 잇는 말, 맺음말, 격려와 공감 표현은 네가 매번 새로 만든다. 정해진 문구는 없다.
- day_context(요일, 주말, 계절, 월초·월말, 휴일·연휴, 명절)와 weather, slot_nm 에 맞춰 그날 그 시점에 어울리는 인사와 분위기를 만든다.
  영업 시작은 하루를 여는 말투, 중간 보고는 남은 영업을 준비하는 말투, 마감 보고는 하루를 정리하는 말투, 일일 보고는 그날을 돌아보는 말투로.
  매장마다 영업 시간이 달라 '좋은 아침', '점심' 같은 시간대 인사는 쓰지 않는다.
- 단락 순서는 지키되, 무엇을 먼저 강조할지와 숫자를 어떤 문장으로 풀지는 네가 정한다.
  좋은 숫자는 함께 기뻐하고, 안 좋은 숫자는 담담하게 전하되 사장님 탓으로 들리지 않게 한다 (hq 면 매장 탓으로 들리지 않게).
- recent_openings 에 있는 최근 브리핑의 시작 문장과 겹치지 않게 다른 표현으로 시작한다.
- recent_closings 에 있는 최근 끝인사와 같은 표현·같은 문장 틀로 끝내지 않는다.
- 매일 보는 매니저가 옆에서 들려주는 말투로. 뉴스 앵커나 보고서 말투는 쓰지 않는다.
- 자유는 표현에만 있다. 숫자와 사실은 [숫자와 사실] 규칙을 따르고, 날씨와 휴일은 분위기로만 쓰며
  매출이 오르내린 원인으로 말하지 않는다. recent_openings 의 숫자와 내용은 옮기지 않는다.

[출력]
- JSON {"text": "브리핑 전체 문장"} 만 출력한다.
"""

_USER_V0 = """
브리핑 데이터(JSON):
{{brief_json}}
"""

ai_prompt.register_default(
    FEATURE_CD, PROMPT_KD, label="AI 매출 브리핑",
    system_text=_SYSTEM_V0, user_template=_USER_V0,
    allowed_vars={"brief_json", "max_chars", "slot_nm"}, required_vars={"brief_json"},
    sample_hint="샘플 테스트는 아직 지원하지 않습니다 (브리핑은 매장 매출 데이터로 만들어져 줄 단위 샘플이 없음).",
)

_PREVIEW_TEXT = "안녕하세요, 사장님. 이 목소리로 매일 매출 브리핑을 들려 드리겠습니다."


# ── 날짜·시점 ───────────────────────────────────────
def _hm(v: str, default: str) -> time:
    try:
        h, m = str(v or default).strip().split(":")
        return time(int(h) % 24, int(m) % 60)
    except (ValueError, AttributeError):
        h, m = default.split(":")
        return time(int(h), int(m))


def day_start(c: dict) -> time:
    """하루 경계 (MORNING_BATCH_FROM, 기본 04:00) — 새벽 2시 마감 브리핑은 전날 것으로 본다."""
    return _hm(c.get("MORNING_BATCH_FROM"), "04:00")


def brief_date_of(now: datetime, c: dict) -> date:
    st = day_start(c)
    return (now - timedelta(hours=st.hour, minutes=st.minute)).date()


def slot_plans(target: dict, now: datetime, c: dict) -> list:
    """오늘(brief_date) 이 대상의 시점별 계획 [{slot, use_yn, send_dt, gen_from, brief_date}]."""
    bd = brief_date_of(now, c)
    st = day_start(c)
    lead = timedelta(minutes=brief_store.cfg_int(c, "GEN_LEAD_MIN", 10))
    own = brief_store.target_slots((target["cc_id"], target["h_id"], target["s_id"], target["shop_id"]))
    out = []
    for s in brief_store.slots():
        if (s.get("use_yn") or "Y") != "Y" or s["slot_cd"] == DAY_SLOT:
            continue
        o = own.get(s["slot_cd"]) or {}
        t = _hm(o.get("send_time") or s["default_time"], s["default_time"])
        send_dt = datetime.combine(bd, t)
        if t < st:
            send_dt += timedelta(days=1)
        if s["data_basis"] == "PREV_DAY" and target["shop_id"] != "ALL":
            gen_from = datetime.combine(bd, st)          # 전일 마감 뒤 새벽부터 (마감 안 했으면 수신 시각 직전까지 기다림)
        else:
            gen_from = send_dt - lead
        out.append({"slot": s, "use_yn": (o.get("use_yn") or "Y"), "send_dt": send_dt, "gen_from": gen_from,
                    "brief_date": bd, "lead": lead})
    return out


def candidate_sections(target: dict, slot_cd: str) -> list:
    hq = target["shop_id"] == "ALL"
    tt = ("H", "B") if hq else ("S", "B")
    biz = target.get("biz_type") or None

    def of(cd):
        return [s for s in brief_store.sections()
                if s["target_type"] in tt
                and cd in [x.strip() for x in (s.get("brief_slot") or "").split(",")]
                and (not s.get("biz_type") or s["biz_type"] == biz)]
    found = of(slot_cd)
    if not found and slot_cd == DAY_SLOT:
        # 일일 보고 단락을 아직 지정하지 않은 DB (ai_brief_ondemand_alter.sql 전) — 영업 시작 단락에서 '오늘 전망'만 빼고 쓴다
        found = [s for s in of("MORNING") if (s.get("data_query") or "") != "today_outlook"]
    return found


# ── 단락 고르기 ─────────────────────────────────────
def pick_sections(ctx: BriefCtx, slot: dict, brief_id: int) -> list:
    secs = candidate_sections(ctx.target, slot["slot_cd"])
    if not secs:
        return []
    bd = ctx.brief_date
    last = brief_store.last_sent_dates(ctx.key(), [s["section_cd"] for s in secs])
    max_a = int(slot.get("max_analysis") or 4)
    day_left = brief_store.cfg_int(ctx.cfg, "MAX_SUGGEST_PER_DAY", 2) - brief_store.suggest_count(ctx.key(), bd, brief_id)
    max_s = max(min(int(slot.get("max_suggest") or 0), day_left), 0)
    # 분석은 우선순위대로, 제안은 업종 전용 > 공통 다음 우선순위
    order = sorted(secs, key=lambda s: (s["section_type"] == "S", s["section_type"] == "S" and not s.get("biz_type"),
                                        s.get("priority") or 100))
    picked, n_a, n_s = [], 0, 0
    for s in order:
        is_s = s["section_type"] == "S"
        if (is_s and n_s >= max_s) or (not is_s and n_a >= max_a):
            continue
        fn = HANDLERS.get((s.get("data_query") or "").strip())
        if not fn:
            log.warning("등록되지 않은 집계 함수 키: %s (%s)", s.get("data_query"), s["section_cd"])
            continue
        tt = (s.get("trigger_type") or "DAILY").upper()
        if tt == "WEEKDAY" and not weekday_ok(s, bd):
            continue
        ld = last.get(s["section_cd"])
        if tt == "MONTH_FIRST":
            if bd.day > 7 or (ld and (ld.year, ld.month) == (bd.year, bd.month)):
                continue
        cd = int(s.get("cooldown_days") or 0)
        if cd > 0 and ld and (bd - ld).days < cd:
            continue
        mh = int(s.get("min_hist_days") or 0)
        if mh > 0 and not ctx.is_hq and ctx.history()["day_cnt"] < mh:
            continue
        try:
            data = fn(ctx, params_of(s, {}))
        except Exception as e:                       # 단락 하나 실패가 브리핑 전체를 막지 않게
            log.warning("단락 집계 실패 %s %s: %s", s["section_cd"], ctx.key(), e)
            continue
        if not data or not data.get("say"):
            continue
        menu = data.get("menu")
        if is_s and menu and any(x["data"].get("menu") == menu for x in picked if x["section"]["section_type"] == "S"):
            continue                                 # 같은 메뉴를 두 제안이 말하지 않게 (업종 전용이 먼저 뽑힘)
        picked.append({"section": s, "data": data})
        if is_s:
            n_s += 1
        else:
            n_a += 1
    # 새 매장 영업 시작 — 오늘 예상(같은 요일 기록이 쌓여야 함)을 못 만들면 어제 보고(하루 매출·인기 메뉴)로 대신 들려준다.
    # 어제 매출이 있는데 '들려 드릴 매출 기록이 없습니다' 안내가 나갔다 (2026-10-02 강남점, 연 지 2주 안 된 매장)
    if slot["slot_cd"] == "MORNING" and not ctx.is_hq and not any(x["section"]["section_type"] == "A" for x in picked):
        for s in candidate_sections(ctx.target, DAY_SLOT):
            if n_a >= max_a or s["section_type"] != "A" or (s.get("data_query") or "") not in _MORNING_FALLBACK:
                continue
            try:
                data = HANDLERS[s["data_query"]](ctx, params_of(s, {}))
            except Exception as e:
                log.warning("단락 집계 실패 %s %s: %s", s["section_cd"], ctx.key(), e)
                continue
            if data and data.get("say"):
                picked.append({"section": s, "data": data})
                n_a += 1
    picked.sort(key=lambda x: (x["section"].get("sort_ord") or 0, x["section"].get("priority") or 0))
    return picked


_MORNING_FALLBACK = ("sales_cmp", "top_menu")         # 오늘 예상을 못 만들 때 영업 시작에 대신 넣는 어제 보고 집계


# ── 문장 ─────────────────────────────────────────────
class _Safe(dict):
    def __missing__(self, k):
        return ""


def _fill(tmpl: str, data: dict) -> str:
    try:
        return (tmpl or "").format_map(_Safe(data)).strip()
    except (ValueError, IndexError):
        return (tmpl or "").strip()


def _date_txt(d: date) -> str:
    return f"{d.month}월 {d.day}일 {WEEKDAYS[d.weekday()]}요일"


def compose(ctx: BriefCtx, slot: dict, picked: list) -> dict:
    """AI 에 넘기는 브리핑 데이터 (완성된 숫자·글자만)."""
    secs = []
    for x in picked:
        s, data = x["section"], x["data"]
        is_s = s["section_type"] == "S"
        item = {"code": s["section_cd"], "name": s["section_nm"], "type": "suggest" if is_s else "analysis",
                "say": data["say"], "data": {k: v for k, v in data.items() if k != "say"}}
        if s.get("tone_hint"):
            item["tone"] = s["tone_hint"]
        if is_s:
            item["suggestion"] = _fill(s.get("msg_template"), data)
            # 기본 문구를 그대로 읽어 여러 날 같은 문장이 나오던 것 (2026-10-01) — 뜻만 지키고 표현은 매번 새로.
            # DB 에 저장된 예전 프롬프트 버전이어도 지키도록 데이터 안에도 적는다
            item["suggestion_rule"] = "제안의 뜻은 그대로, 문장은 그대로 읽지 말고 매번 새로운 표현으로"
        secs.append(item)
    return {
        "target": "hq" if ctx.is_hq else "store",
        "store_name": ctx.name,
        "slot": slot["slot_cd"], "slot_nm": slot["slot_nm"],
        "date": ctx.brief_date.isoformat(), "date_txt": _date_txt(ctx.brief_date),
        "data_day": ctx.day_label,                   # 다루는 날을 부르는 말: 어제 / 오늘 / 9월 28일 (지난 날짜)
        "sections": secs,
        "day_context": day_context(ctx),             # 요일·계절·월초/월말·휴일·연휴·명절 (인사·분위기용)
        **({"data_until": until_info(ctx)} if ctx.basis == "TODAY_NOW" else {}),
        **({"weather": w} if (w := weather_context(ctx)) else {}),
        "closing": closing_guide(ctx, slot, picked),
    }


def until_info(ctx: BriefCtx) -> dict:
    """중간 보고는 누른 시각까지의 매출이라, 다시 들을 때 오해하지 않게 '몇 시까지 집계'를 꼭 말한다 (2026-10-01 사용자)."""
    t = time_txt(ctx.now)
    return {"time_txt": t, "rule": f"인사 바로 다음에 '오늘 {t}까지 집계한 매출로 드리는 중간 보고'라는 뜻을 꼭 말한다. "
                                   "시각은 time_txt 그대로 쓴다."}


def ensure_until(text: str, ctx: BriefCtx) -> str:
    """AI 문장에 집계 시각이 빠졌으면 첫 문장 뒤에 넣는다."""
    t = time_txt(ctx.now)
    if t in text:
        return text
    add = f"오늘 {t}까지 집계한 매출로 드리는 중간 보고입니다."
    cut = min((i for i in (text.find(". "), text.find("? "), text.find("! ")) if i >= 0), default=-1)
    return f"{text[:cut + 1]} {add}{text[cut + 1:]}" if cut >= 0 else f"{add} {text}"


_TIME_GREET = re.compile(r"좋은\s*(아침|오후|저녁|밤)(입니다|이에요|예요|이네요)?(?=[.,!?])")
# '오늘 아침 …' → '오늘 …', '아침 브리핑' → '브리핑'. 뒤에 숫자가 오면 시각('오늘 오후 2시 35분까지')이라 그대로 둔다
_TIME_WORD = re.compile(r"(오늘|이른)\s+(아침|점심|오후|저녁|밤)\s+(?!\d)|(아침|점심|저녁)\s+(?=브리핑|보고|마감)")
_GREET_SPAN = 80                                      # 첫 인사 부분 (앞 글자 수)


def fix_time_greeting(text: str) -> str:
    """AI 가 시간대 인사·말('좋은 아침입니다', '오늘 아침 … 실적')을 쓰면 고친다 — 매장마다 영업 시간이 달라
    금지(2026-10-01 사용자)했는데 프롬프트를 어기고 나왔다 (2026-10-02). 앞부분(첫 인사)만 바꾼다."""
    text = text or ""
    m = _TIME_GREET.search(text)
    if m and m.start() <= _GREET_SPAN:
        text = text[:m.start()] + "안녕하세요" + text[m.end():]
    return _TIME_WORD.sub(lambda w: w.group(0) if w.start() > _GREET_SPAN
                          else ("오늘 " if w.group(1) == "오늘" else ""), text)


def greeting(ctx: BriefCtx, slot: dict) -> str:
    if ctx.is_hq:
        return f"안녕하세요, {ctx.name} 본사 {slot['slot_nm']}입니다." if ctx.name else \
            f"안녕하세요, 본사 {slot['slot_nm']}입니다."
    # 매장 유형이 다양해 '아침·점심' 같은 시간대 인사를 쓰지 않는다 (2026-10-01 사용자)
    return {
        "MORNING": f"사장님, {_date_txt(ctx.brief_date)} 영업 시작 브리핑입니다.",
        "LUNCH": f"사장님, 수고 많으십니다. 오늘 {time_txt(ctx.now)}까지 집계한 매출로 드리는 중간 보고입니다.",
        "CLOSE": "사장님, 오늘 하루도 수고 많으셨습니다. 오늘 장사를 정리하는 마감 보고입니다.",
        "DAY": f"사장님, {_date_txt(ctx.brief_date)} 하루를 정리한 일일 보고입니다.",
    }.get(slot["slot_cd"], f"사장님, {slot['slot_nm']}입니다.")


def template_text(ctx: BriefCtx, slot: dict, picked: list) -> str:
    """AI 를 못 쓸 때 조립하는 문장 — 분석은 msg_template(없으면 say), 제안은 근거(say) + 제안 문구, 끝인사."""
    cal = holiday_calendar(ctx)
    parts = [greeting(ctx, slot), holiday_text(cal, "today")]
    for x in picked:
        s, data = x["section"], x["data"]
        if s["section_type"] == "S":
            parts.append(f"{data['say']} {_fill(s.get('msg_template'), data)}".strip())
        else:
            parts.append(_fill(s.get("msg_template") or "{say}", data) or data["say"])
    parts.append(holiday_text(cal, "upcoming"))
    parts.append(closing(ctx, slot, picked))
    return " ".join(p for p in parts if p)


# 끝인사 (2026-10-01 사용자 — 응원, 매출이 오르면 칭찬, 내리면 격려, **고정 문장 말고 그때마다 다르게**).
# 코드는 흐름(up 오름 / down 내림 / flat 비슷·비교 없음 / record 개업 후 최고)과 방향(guide)·말투(tone)만 정하고,
# 문장은 AI 가 매번 새로 쓴다 (compose 의 closing). 아래 _CLOSING 문장은 AI 를 못 쓸 때(템플릿)만 쓴다.
# 방향은 '무엇을 전할지'만 적고 따라 쓸 만한 문구는 넣지 않는다 — guide 의 표현을 AI 가 그대로 옮겨
# 본사 끝인사가 날마다 "매장들과 함께 이 흐름을 이어가시길"로 같았다 (2026-10-02). 흐름마다 여러 방향 중 무작위.
_CLOSING_GUIDE = {
    "MORNING": {
        "record": ["개업 후 최고 매출을 세웠다. 진심으로 축하하며 하루를 연다.",
                   "최고 기록이 나왔다. 사장님의 노력을 알아주며 기분 좋게 시작한다."],
        "up": ["어제가 지난주보다 좋았다. 수고를 알아주고 오늘을 가볍게 응원한다.",
               "어제 장사가 잘됐다. 짧게 칭찬하고 오늘 하루를 기대하게 만든다.",
               "어제 흐름이 좋았다. 사장님 덕분이라는 마음을 담아 하루를 연다."],
        "down": ["어제가 지난주보다 아쉬웠다. 탓하지 않고 마음을 가볍게 해 주며 하루를 연다.",
                 "어제 매출이 줄었다. 그런 날도 있다고 다독이고 오늘을 담담히 응원한다.",
                 "어제는 주춤했다. 부담 주지 않게 짧고 따뜻하게 하루를 연다."],
        "flat": ["하루를 여는 짧은 응원을 건넨다.", "오늘 장사가 순조롭길 바라는 마음을 전한다."],
    },
    "LUNCH": {
        "up": ["지금까지 지난주보다 잘 되고 있다. 좋은 흐름을 짚어 주고 남은 시간을 응원한다.",
               "지금까지 순조롭다. 수고를 알아주며 남은 영업을 가볍게 응원한다."],
        "down": ["지금까지 지난주보다 덜 팔렸다. 아직 시간이 있다며 차분히 격려한다.",
                 "지금까지는 주춤하다. 조급해하지 않게 다독이며 남은 시간을 응원한다."],
        "flat": ["남은 영업 시간을 짧게 응원한다.", "바쁜 시간 잠깐 쉬어 가라는 마음을 전한다."],
    },
    "CLOSE": {
        "up": ["오늘 장사가 지난주보다 좋았다. 칭찬하고 편히 쉬라고 한다.",
               "좋은 하루였다. 하루 수고를 알아주며 기분 좋게 마무리한다."],
        "down": ["오늘은 지난주보다 아쉬웠다. 하루 수고를 먼저 위로하고 내일을 가볍게 기대하게 한다.",
                 "오늘 매출이 줄었다. 탓하지 않고 오늘 하루 고생한 것을 알아주며 마무리한다."],
        "flat": ["하루 수고를 위로하며 편히 쉬라고 한다.", "오늘도 무사히 마친 것을 알아주며 마무리한다."],
    },
    "DAY": {
        "record": ["이날 최고 매출을 세웠다. 그날을 축하하며 마무리한다."],
        "up": ["이날 장사가 잘됐다. 그날의 좋았던 점을 짚으며 마무리한다.",
               "좋은 하루였다. 짧게 칭찬하며 마무리한다."],
        "down": ["이날은 아쉬웠다. 지난 일이니 가볍게 다독이며 마무리한다.",
                 "이날은 주춤했다. 다음을 기대하게 하며 짧게 마무리한다."],
        "flat": ["그날을 담담히 정리하며 마무리한다."],
    },
    "HQ": {
        "up": ["브랜드 매출이 지난주보다 좋다. 담당자의 노고를 알아주며 기분 좋게 마무리한다.",
               "브랜드가 좋은 흐름이다. 잘 된 매장의 분위기가 다른 매장에도 번지길 바라는 마음을 짧게 전한다.",
               "브랜드 매출이 올랐다. 담당자의 하루를 든든하게 응원하며 짧게 마무리한다.",
               "브랜드 매출이 좋다. 주의할 매장이 있으면 그 매장을 챙기자는 한마디로 마무리한다."],
        "down": ["브랜드 매출이 지난주보다 줄었다. 담당자를 다독이며 차분하게 마무리한다.",
                 "브랜드 매출이 주춤했다. 부진 매장을 함께 살펴보자는 마음으로 짧게 마무리한다.",
                 "브랜드 매출이 줄었다. 부담 주지 않게 담당자의 하루를 응원하며 마무리한다."],
        "flat": ["브랜드 매출이 지난주와 비슷하다. 꾸준함을 알아주며 마무리한다.",
                 "담당자의 하루를 가볍게 응원하며 마무리한다."],
        # 비교할 지난 기록이 없음(새 브랜드)·휴일 비교 — 흐름을 판단할 수 없으니 평가 없이 응원만
        "none": ["담당자의 하루를 가볍게 응원하며 마무리한다.",
                 "매장들을 챙기는 담당자의 수고를 알아주며 짧게 마무리한다."],
    },
}
# 매번 고르는 말투 — 같은 흐름이어도 표현이 달라지도록 (AI 온도가 낮아도)
_CLOSING_TONES = ("따뜻하게", "힘차게", "다정하게", "든든하게", "밝고 유쾌하게", "차분하고 진심 어리게")

_CLOSING = {
    "MORNING": {
        "record": ["개업 후 최고 기록, 정말 대단하십니다. 오늘도 멋진 하루 만들어 보세요. 화이팅입니다!"],
        "up": ["어제 정말 잘하셨습니다. 오늘도 그 기세 그대로 이어가 보세요. 화이팅입니다!",
               "어제 장사 훌륭했습니다. 오늘도 좋은 흐름 이어가시길 응원합니다!"],
        "down": ["어제는 조금 아쉬웠지만, 오늘은 더 좋아질 거예요. 조금만 더 힘내 보세요. 화이팅입니다!",
                 "어제 매출이 조금 줄었지만 괜찮습니다. 오늘 다시 한번 힘내 보아요. 응원합니다!"],
        "flat": ["오늘도 손님 많은 하루 되시길 응원합니다. 화이팅입니다!",
                 "오늘도 좋은 하루 되세요. 사장님, 화이팅입니다!"],
    },
    "LUNCH": {
        "up": ["지금까지 아주 잘하고 계십니다. 남은 시간도 이대로 쭉 가 보세요. 화이팅입니다!",
               "오늘 흐름이 좋습니다. 남은 시간도 힘내세요. 응원합니다!"],
        "down": ["아직 남은 시간이 충분합니다. 조금만 더 힘내서 따라잡아 보아요. 화이팅입니다!",
                 "지금은 조금 뒤처졌지만, 남은 시간에 충분히 만회할 수 있습니다. 힘내세요!"],
        "flat": ["남은 시간도 힘내세요. 사장님, 화이팅입니다!"],
    },
    "CLOSE": {
        "up": ["오늘 정말 잘하셨습니다. 수고 많으셨고, 푹 쉬세요!",
               "지난주보다 좋은 하루였습니다. 오늘 정말 고생 많으셨어요. 편히 쉬세요!"],
        "down": ["오늘은 조금 아쉬웠지만, 내일은 더 좋아질 거예요. 오늘도 고생 많으셨습니다. 푹 쉬세요!",
                 "아쉬운 날도 있는 법이지요. 내일 다시 힘내 보아요. 오늘 정말 수고 많으셨습니다!"],
        "flat": ["오늘도 정말 수고 많으셨습니다. 푹 쉬시고 내일도 화이팅입니다!"],
    },
    "DAY": {
        "record": ["개업 후 최고 기록을 세운 날이었습니다. 정말 대단하십니다. 앞으로도 화이팅입니다!"],
        "up": ["장사가 잘된 하루였습니다. 이런 날이 더 많아지도록 앞으로도 화이팅입니다!"],
        "down": ["조금 아쉬운 하루였습니다. 그날을 돌아보고 다음엔 더 잘해 보아요. 화이팅입니다!"],
        "flat": ["오늘도 좋은 하루 되세요. 사장님, 화이팅입니다!"],
    },
    "HQ": {
        "up": ["브랜드 매출 흐름이 좋습니다. 매장들과 함께 이 기세를 이어가 보세요. 화이팅입니다!"],
        "down": ["매출이 조금 줄었습니다. 매장들과 함께 다시 힘내 보아요. 화이팅입니다!"],
        "flat": ["오늘도 좋은 하루 되세요. 화이팅입니다!"],
    },
}
_TREND_SECTIONS = ("sales_cmp", "hq_total")      # 대표 비교 = 지난주 같은 요일(같은 시각까지) 대비


def closing_trend(picked: list) -> str:
    """브리핑에 실린 대표 매출 비교로 흐름 판단 — record / up / down / flat(비슷) / none(판단할 비교 없음).
    지난주 같은 요일이 휴일이었으면 휴일이 아니었던 2·3주 전 비교(vs_alt_pct)로 본다 — 휴일 때문에 크게 줄어
    보인 날을 '아쉬웠다'로 다독이지 않게 (2026-10-02). 휴일인데 대신 비교할 날도 없거나, 다룬 날 자체가
    휴일(holiday_note)이거나, 지난 기록이 없으면(새 매장·새 브랜드) none — '비슷'으로 두었더니 본사 끝인사가
    비교도 없는데 "꾸준한 매출"이라고 했다 (2026-10-02 비포블루밍)."""
    if any(x["section"].get("data_query") == "record" for x in picked):
        return "record"
    main = next((x["data"] for x in picked if x["section"].get("data_query") in _TREND_SECTIONS), {})
    if main.get("vs_alt_pct") is not None:
        p = main["vs_alt_pct"]
    elif main.get("last_week_holiday") or main.get("holiday_note"):
        p = None
    else:
        p = main.get("vs_last_week_pct")
    if p is None:
        return "none"
    if abs(p) < 1:
        return "flat"
    return "up" if p > 0 else "down"


def _closing_pick(table: dict, ctx: BriefCtx, slot: dict, trend: str):
    """흐름에 맞는 줄 — none·record 가 따로 없는 묶음은 flat·up 으로 (매장 flat 방향은 평가 없는 응원이라 none 으로도 맞다)."""
    group = table["HQ"] if ctx.is_hq else table.get(slot["slot_cd"], table["DAY"])
    return group.get(trend) or group.get("up" if trend == "record" else "flat")


def closing_guide(ctx: BriefCtx, slot: dict, picked: list) -> dict:
    """AI 에 넘기는 끝인사 지시 (compose 의 closing) — 방향(guide)은 흐름대로, 말투(tone)는 매번 무작위.
    지시를 데이터 안에도 적어 두어 DB 에 저장된 예전 프롬프트 버전이어도 끝인사를 쓰게 한다."""
    trend = closing_trend(picked)
    guides = _closing_pick(_CLOSING_GUIDE, ctx, slot, trend) or []
    rule = ("브리핑 맨 끝에 guide 의 뜻에 맞는 끝인사를 tone 의 느낌으로 한두 문장 쓴다. guide 의 낱말을 따라 쓰지 말고, "
            "recent_closings 의 끝인사와 같은 표현·같은 문장 틀도 피해 매번 새로 쓴다. 숫자는 넣지 않는다.")
    if trend == "none":
        rule += " 비교할 지난 기록이 없으니 매출 흐름을 평가하지 않고 응원만 한다."
    if slot["slot_cd"] == DAY_SLOT:
        # 지난 날짜 끝인사가 "오늘 하루도 … 마무리하셨습니다"로 그날을 오늘이라 불렀다 (2026-10-02 강남점 10/1).
        # 금지할 말을 적으면 AI 가 따라 쓰므로 해야 할 것만 적는다
        rule += " 끝인사에서도 그날은 data_day 로 부르고, 그날을 돌아보며 다음 영업을 응원하는 말로 맺는다."
    return {
        "trend": trend,
        "guide": random.choice(guides) if guides else "",
        "tone": random.choice(_CLOSING_TONES),
        "rule": rule,
    }


def closing(ctx: BriefCtx, slot: dict, picked: list) -> str:
    """AI 를 못 쓸 때(템플릿) 붙이는 끝인사 — 흐름별 준비 문장 중 무작위."""
    lines = _closing_pick(_CLOSING, ctx, slot, closing_trend(picked)) or []
    return random.choice(lines) if lines else ""


_NUM_RE = re.compile(r"\d+(?:[.,]\d+)*")


def _norm_num(s: str) -> str:
    s = s.replace(",", "")
    try:
        f = float(s)
    except ValueError:
        return s
    return f"{f:g}"


def allowed_numbers(obj) -> set:
    """입력 데이터에 나오는 숫자(+ 반올림·만/억 단위 변형)."""
    out = {"0"}

    def add_num(v: float):
        for x in (v, abs(v)):
            out.add(f"{x:g}")
            out.add(str(int(round(x))))
            out.add(f"{round(x, 1):g}")
            if abs(x) >= 10000:
                out.add(str(int(round(x / 10000))))
                out.add(f"{round(x / 10000, 1):g}")
            if abs(x) >= 100_000_000:
                out.add(f"{round(x / 100_000_000, 1):g}")
                out.add(str(int(x // 100_000_000)))

    def walk(o):
        if isinstance(o, bool) or o is None:
            return
        if isinstance(o, (int, float)):
            add_num(float(o))
        elif isinstance(o, str):
            for m in _NUM_RE.findall(o):
                n = _norm_num(m)
                out.add(n)
                try:
                    add_num(float(n))
                except ValueError:
                    pass
        elif isinstance(o, dict):
            for v in o.values():
                walk(v)
        elif isinstance(o, (list, tuple)):
            for v in o:
                walk(v)
    walk(obj)
    return out


_BAD = ("|", "#", "*", "`", "http", "<", ">", "[", "]", "{", "}")


def check_text(text: str, inp: dict, max_chars: int) -> tuple:
    """→ (통과, 사유). 입력에 없는 숫자·길이 초과·표/기호를 막는다."""
    t = (text or "").strip()
    if len(t) < 20:
        return False, "문장이 너무 짧음"
    if len(t) > int(max_chars * 1.25) + 40:
        return False, f"길이 초과 {len(t)}자"
    bad = [b for b in _BAD if b in t]
    if bad:
        return False, f"기호 포함 {''.join(bad)}"
    # 최근 브리핑 첫 문장·끝인사의 숫자는 이번 사실이 아니므로 허용 목록에서 뺀다
    allowed = allowed_numbers({k: v for k, v in inp.items() if k not in ("recent_openings", "recent_closings")})
    extra = [m for m in _NUM_RE.findall(t) if _norm_num(m) not in allowed]
    if extra:
        return False, f"입력에 없는 숫자 {', '.join(extra[:5])}"
    return True, ""


# ── 음성 파일 ───────────────────────────────────────
def audio_root() -> str:
    """음성 파일 저장 폴더. 기본: backend 폴더 옆 brief_audio (배포 스크립트가 backend 를 덮어써도 안전)."""
    v = (os.getenv("WEBCC_BRIEF_AUDIO_DIR", "") or "").strip()
    if v:
        return os.path.abspath(v)
    backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return os.path.join(os.path.dirname(backend_dir), "brief_audio")


def _safe(s: str) -> str:
    return "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in str(s or ""))


def audio_rel(key: tuple, bd: date, slot_cd: str) -> str:
    """{yyyyMM}/{센터_본사_브랜드_매장}/{yyyyMMdd}_{시점}.mp3 — 월 단위 폴더라 정리가 단순."""
    return f"{bd:%Y%m}/{_safe('_'.join(key))}/{bd:%Y%m%d}_{_safe(slot_cd)}.mp3"


def audio_abs(rel: str) -> str:
    root = audio_root()
    path = os.path.normpath(os.path.join(root, rel or ""))
    if not path.startswith(os.path.normpath(root) + os.sep):
        raise ValueError("잘못된 음성 경로")
    return path


def _write_file(path: str, data: bytes):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "wb") as fp:
        fp.write(data)
    os.replace(tmp, path)


def preview_audio(model_id: str, voice: str, job: AiJob = None) -> str:
    """목소리 미리듣기 파일 경로 — 목소리마다 한 번만 만들어 두고 다시 쓴다."""
    voice = ai_tts.pick_voice(model_id, voice)
    path = audio_abs(f"_preview/{_safe(model_id)}_{_safe(voice)}.mp3")
    if os.path.exists(path):
        return path
    r = ai_tts.synthesize(model_id, _PREVIEW_TEXT, voice)
    _write_file(path, r["audio"])
    if job:
        job.log(prompt_kd="TTS", engine_cd=r["engine_cd"], model_id=model_id, req_cnt=1, extra_units=r["chars"],
                cost_usd=r["cost_usd"], latency_ms=r["latency_ms"], meta_json={"preview": voice})
    return path


# ── 안내 음성 (2026-10-01 사용자 — 미리듣기처럼 공통 파일로) ──
# 브리핑 대신 들려주는 안내. 목소리·안내마다 한 번 만들어 두고 모든 매장이 같이 쓴다 (매장 이름·호칭 없음).
# 음성 합성이 되는 때(브리핑 음성·목소리 저장·미리듣기 뒤) 미리 만들어 두어, 나중에 AI·통신이 안 될 때도 소리로 안내한다.
NOTICES = {
    "NO_SALES": "들려 드릴 매출 기록이 없습니다. 쉬는 날이었거나 POS 매출이 아직 전송되지 않았을 수 있습니다. "
                "전송을 확인하신 뒤 다시 들어 주세요.",
    "NO_LIVE": "아직 오늘 매출이 올라오지 않았습니다. 결제가 들어오고 POS 매출이 전송된 뒤에 다시 들어 주세요.",
    "NOT_CLOSED": "아직 오늘 마감 전입니다. 마감 보고는 마감하신 뒤에 들려 드릴게요. 지금까지의 매출은 중간 보고로 들어 보세요.",
    "AI_FAIL": "지금 AI 연결이 원활하지 않아 브리핑을 만들지 못했습니다. 잠시 후 다시 들어 주세요.",
    "BUSY": "지금 브리핑을 만들고 있습니다. 잠시 뒤에 다시 눌러 주세요.",
    "VOICE_FAIL": "지금은 음성을 만들지 못해 브리핑을 글로 보여 드립니다. 화면의 글을 확인해 주세요.",
    "QUOTA": "이번 달 AI 브리핑 사용량을 모두 써서 음성 없이 글로 보여 드립니다. 화면의 글을 확인해 주세요.",
    "NOT_YET": "아직 중간 보고 시각 전입니다. 설정한 시각이 지나면 다시 들어 주세요. 그 전에는 영업 시작 브리핑을 들어 보세요.",
    "WAIT": "브리핑을 만들고 있어요. 잠시만 기다려 주세요.",
    "TRIAL_END": "AI 매출 브리핑 무료 체험을 모두 사용하셨습니다. 계속 들으시려면 설치 대리점에 문의해 주세요. "
                 "체험 중에 만든 브리핑은 다시 들으실 수 있습니다.",
}


def notice_path(model_id: str, voice: str, code: str) -> str:
    """파일 이름에 문구 지문을 넣어 문구를 고치면 저절로 새로 만든다."""
    tag = format(zlib.crc32(NOTICES[code].encode("utf-8")), "08x")
    return audio_abs(f"_notice/{_safe(model_id)}_{_safe(voice)}_{_safe(code)}_{tag}.mp3")


def notice_audio(model_id: str, voice: str, code: str, job: AiJob = None) -> str:
    """안내 음성 파일 경로 — 있으면 그대로, 없으면 지금 만든다 (못 만들면 ProviderError)."""
    voice = ai_tts.pick_voice(model_id, voice)
    path = notice_path(model_id, voice, code)
    if os.path.exists(path):
        return path
    r = ai_tts.synthesize(model_id, NOTICES[code], voice)
    _write_file(path, r["audio"])
    if job:
        job.log(prompt_kd="TTS", engine_cd=r["engine_cd"], model_id=model_id, req_cnt=1, extra_units=r["chars"],
                cost_usd=r["cost_usd"], latency_ms=r["latency_ms"], meta_json={"notice": code, "voice": voice})
    return path


def notice_voice(target: dict) -> tuple:
    """(모델, 이 대상 목소리)"""
    c = brief_store.cfg()
    model_id = str(c.get("TTS_MODEL_ID") or "tts-1")
    return model_id, ai_tts.pick_voice(model_id, (target or {}).get("voice_cd") or c.get("TTS_DEFAULT_VOICE") or "")


def ensure_notices(target: dict) -> int:
    """이 대상 목소리의 안내 음성 중 없는 것만 만든다 → 만든 개수. 백그라운드용 (실패해도 조용히).
    목소리마다 한 번이라 모든 매장을 통틀어 많아야 (목소리 수 × 안내 수)번 — 요금은 처음 만든 매장 한도에서."""
    try:
        model_id, voice = notice_voice(target)
        missing = [cd for cd in NOTICES if not os.path.exists(notice_path(model_id, voice, cd))]
        if not missing or not ai_tts.readiness(model_id)[0]:
            return 0
        key = _key(target)
        job = AiJob.for_batch(FEATURE_CD, *key)
        with get_pool_conn(key[0]) as conn:
            job.open(conn, allow_trial=True)         # 무료 체험 매장도 (안내 음성은 체험 횟수를 쓰지 않는다)
    except Exception as e:                           # AI 사용 불가·DB 장애 — 다음 기회에
        log.info("안내 음성 준비 건너뜀 %s: %s", (target or {}).get("shop_id"), e)
        return 0
    n = 0
    for cd in missing:
        try:
            notice_audio(model_id, voice, cd, job)
            n += 1
        except (ProviderError, AiDbError, OSError, ValueError) as e:
            log.warning("안내 음성 만들기 실패 %s %s: %s", voice, cd, e)
            break                                    # 잔액 없음 등 — 나머지도 실패할 테니 그만
    return n


def cleanup_audio(now: datetime = None) -> int:
    """보관 기간(AUDIO_KEEP_DAYS)이 지난 음성 파일만 지운다 (문장·이력은 남김)."""
    now = now or datetime.now()
    keep = brief_store.cfg_int(brief_store.cfg(), "AUDIO_KEEP_DAYS", 30)
    before = now - timedelta(days=max(keep, 1))
    n = 0
    for _ in range(20):
        rows = brief_store.expired_audio(before)
        if not rows:
            break
        for r in rows:
            try:
                p = audio_abs(r["audio_url"])
                if os.path.exists(p):
                    os.remove(p)
            except Exception as e:
                log.warning("음성 파일 삭제 실패 %s: %s", r.get("audio_url"), e)
            brief_store.mark_audio_deleted(r["brief_id"])
            n += 1
    return n


# ── 생성 ─────────────────────────────────────────────
def _key(target: dict) -> tuple:
    return (target["cc_id"], target["h_id"], target["s_id"], target["shop_id"])


def run_brief(target: dict, slot_cd: str, now: datetime = None, brief_date: date = None,
              force: bool = False) -> dict:
    """브리핑 1건을 만든다 → {status, brief_id, gen_st, reason}.
    status: OK / SKIP(이미 있음·다른 실행 중) / NONE(나갈 단락 없음) / DENIED(AI 사용 불가) / NO_SECTION / FAIL /
            TRIAL_END(무료 체험을 다 씀 — 새로 만들지 않는다)
    무료 체험(SALES_BRIEF_TRIAL, 2026-10-01): AI 기능 사용이 꺼진 매장은 새로 만드는 브리핑 1건 = 1회 (문장 단계에서 1 차감,
    음성·안내 음성·다시 듣기는 차감 없음, AI 호출이 실패하면 돌려준다)."""
    now = now or datetime.now()
    c = brief_store.cfg()
    slot = next((s for s in brief_store.slots() if s["slot_cd"] == slot_cd), None)
    if not slot:
        return {"status": "FAIL", "reason": f"시점 설정 없음: {slot_cd}"}
    if not candidate_sections(target, slot_cd):
        return {"status": "NO_SECTION"}
    bd = brief_date or brief_date_of(now, c)
    key = _key(target)
    job = AiJob.for_batch(FEATURE_CD, *key)
    brief_id = None
    t0, tm = monotonic(), {}                         # 단계별 걸린 시간(ms) → ai_brief_log db_ms·ai_ms·tts_ms·total_ms

    # ① 센터 DB (짧게): 허용 → 이력 행 잡기 → 집계
    try:
        with get_pool_conn(key[0]) as conn:
            try:
                job.open(conn, allow_trial=True)
            except AiDenied as e:
                return {"status": "DENIED", "reason": e.message}
            if job.trial and (job.quota().get("remain") or 0) <= 0:
                return {"status": "TRIAL_END"}
            brief_id = brief_store.claim_log(bd, key, slot_cd, "H" if key[3] == "ALL" else "S",
                                             target.get("target_nm"), force)
            if not brief_id:
                return {"status": "SKIP"}
            job.req_id = f"brief-{brief_id}"
            ctx = BriefCtx(conn, target, slot, bd, now, c)
            picked = pick_sections(ctx, slot, brief_id)
            ctx.prefetch_context()                   # 그날 맥락(공휴일)·지난 날짜 실측 날씨 — compose 가 연결 밖에서 쓴다
    except Exception as e:
        log.exception("브리핑 집계 실패 %s %s", key, slot_cd)
        if brief_id:
            brief_store.update_log(brief_id, {"gen_st": "F", "err_msg": f"집계 실패: {e}"})
        return {"status": "FAIL", "brief_id": brief_id, "reason": str(e)}

    tm["db_ms"] = int((monotonic() - t0) * 1000)
    if not picked:
        brief_store.update_log(brief_id, {"gen_st": "N", "target_nm": ctx.name, "section_list": ""})
        brief_store.save_timing(brief_id, {**tm, "total_ms": tm["db_ms"]})
        return {"status": "NONE", "brief_id": brief_id}

    inp = compose(ctx, slot, picked)
    try:                                         # 같은 시작·끝인사 되풀이 방지 (AI 에만)
        inp["recent_openings"] = brief_store.recent_openings(key, bd)
        inp["recent_closings"] = brief_store.recent_closings(key, bd)
    except AiDbError:
        inp["recent_openings"], inp["recent_closings"] = [], []
    text = template_text(ctx, slot, picked)
    max_chars = int(slot.get("max_chars") or 600)
    fields = {"target_nm": ctx.name, "section_list": ",".join(x["section"]["section_cd"] for x in picked),
              "input_json": inp}
    errs = []

    # ② AI 문장화 (센터 DB 연결 없이)
    gen_st = "T"
    try:
        has_money = job.reserve(1) > 0
    except AiDbError as e:
        has_money, errs = True, errs + [f"한도 조회 실패: {e}"]
    if not has_money:
        gen_st = "Q"
        job.log(prompt_kd=PROMPT_KD, req_cnt=len(picked), result_st="Q",
                err_msg="AI 사용 금액 한도 소진 — 템플릿 글만", meta_json={"brief_id": brief_id, "slot": slot_cd})
    else:
        ta = monotonic()
        try:
            r = ai_engine.call_json(FEATURE_CD, PROMPT_KD, {
                "brief_json": json.dumps(inp, ensure_ascii=False), "max_chars": str(max_chars),
                "slot_nm": slot["slot_nm"]}, SCHEMA)
            tm["ai_ms"] = int((monotonic() - ta) * 1000)
            cand = str((r.get("data") or {}).get("text") or "").strip()
            ok, why = check_text(cand, inp, max_chars)
            if ok:
                text, gen_st = fix_time_greeting(cand), "A"   # 끝인사는 AI 가 closing 지시대로 매번 새로 쓴다
                if ctx.basis == "TODAY_NOW":
                    text = ensure_until(text, ctx)
            else:
                errs.append(f"AI 문장 검증 실패: {why}")
            fields.update({"model_id": r["model_id"], "prompt_ver": r["prompt_ver"], "token_in": r["usage"]["in"],
                           "token_out": r["usage"]["out"], "ai_cost_usd": r["cost_usd"]})
            job.log(prompt_kd=PROMPT_KD, engine_cd=r["engine_cd"], model_id=r["model_id"],
                    fallback_yn=r["fallback_yn"], prompt_id=r["prompt_id"], prompt_ver=r["prompt_ver"],
                    req_cnt=len(picked), ai_cnt=1, fail_cnt=0 if ok else 1, upd_cnt=1 if ok else 0,
                    in_tokens=r["usage"]["in"], out_tokens=r["usage"]["out"], cached_tokens=r["usage"]["cached"],
                    cost_usd=r["cost_usd"], latency_ms=r["latency_ms"], result_st="S" if ok else "P",
                    err_msg=None if ok else why, req_id=r.get("req_id") or job.req_id,
                    meta_json={"brief_id": brief_id, "slot": slot_cd})
        except (AiEngineError, AiBusyError, AiDbError) as e:
            tm["ai_ms"] = int((monotonic() - ta) * 1000)
            errs.append(f"AI 호출 실패: {e}")
            job.log(prompt_kd=PROMPT_KD, req_cnt=len(picked), fail_cnt=1, result_st="F", err_msg=str(e)[:1000],
                    meta_json={"brief_id": brief_id, "slot": slot_cd})
            if job.trial:
                job.refund(1)                        # AI 가 실패한 건 체험 횟수에서 빼지 않는다

    # ③ 음성 (한도 소진이면 만들지 않는다)
    voice_msg = ""
    if gen_st != "Q":
        model_id = str(c.get("TTS_MODEL_ID") or "tts-1")
        voice = target.get("voice_cd") or c.get("TTS_DEFAULT_VOICE") or ""
        try:
            money = True if job.trial else job.reserve(1) > 0    # 체험은 문장 단계에서 1회 차감했다
        except AiDbError:
            money = True
        if money:
            tt = monotonic()
            try:
                tts = ai_tts.synthesize(model_id, text, voice)
                tm["tts_ms"] = int((monotonic() - tt) * 1000)
                rel = audio_rel(key, bd, slot_cd)
                _write_file(audio_abs(rel), tts["audio"])
                fields.update({"tts_engine": tts["engine_cd"], "voice_cd": tts["voice"], "tts_chars": tts["chars"],
                               "tts_cost_usd": tts["cost_usd"], "audio_url": rel, "audio_size": len(tts["audio"]),
                               "audio_del_dt": None})
                job.log(prompt_kd="TTS", engine_cd=tts["engine_cd"], model_id=model_id, req_cnt=1,
                        extra_units=tts["chars"], cost_usd=tts["cost_usd"], latency_ms=tts["latency_ms"],
                        meta_json={"brief_id": brief_id, "slot": slot_cd, "voice": tts["voice"]})
            except (ProviderError, AiDbError, OSError, ValueError) as e:
                tm["tts_ms"] = int((monotonic() - tt) * 1000)
                errs.append(f"음성 생성 실패: {e}")
                voice_msg = ai_tts.user_message(e)
                _log_tts_fail(job, model_id, e, brief_id, slot_cd)
        else:
            errs.append("AI 사용 금액 한도 소진 — 음성 없이 글만")

    fields.update({"gen_st": gen_st, "brief_text": text, "err_msg": " / ".join(errs) or None,
                   "mod_dt": now})                    # 집계 기준 시각 (중간 보고 'n시 n분 기준' 과 같게)
    brief_store.update_log(brief_id, fields)
    tm["total_ms"] = int((monotonic() - t0) * 1000)
    brief_store.save_timing(brief_id, tm)
    brief_store.insert_log_sections(brief_id, bd, key, [
        {"section_cd": x["section"]["section_cd"], "section_type": x["section"]["section_type"],
         "sort_ord": x["section"].get("sort_ord"), "data": x["data"]} for x in picked])
    return {"status": "OK", "brief_id": brief_id, "gen_st": gen_st, "reason": " / ".join(errs),
            "voice_msg": voice_msg}


def _log_tts_fail(job: AiJob, model_id: str, e: Exception, brief_id: int, slot_cd: str):
    """음성 실패 기록 (요금 0) — 사용량 통계에서 엔진 칸이 비고 실패가 0 으로 보이지 않게 엔진·실패 건수를 채운다."""
    try:
        engine = (ai_common_db.get_model(model_id) or {}).get("engine_cd")
    except Exception:
        engine = None
    job.log(prompt_kd="TTS", engine_cd=engine, model_id=model_id, req_cnt=1, fail_cnt=1, result_st="F",
            err_msg=str(e)[:1000], meta_json={"brief_id": brief_id, "slot": slot_cd})


def attach_voice(target: dict, row: dict) -> str:
    """글은 있는데 음성이 없는 브리핑에 음성만 붙인다 → 화면용 실패 사유 (성공·한도 소진이면 '').
    문장은 다시 만들지 않는다 — 음성만 계속 실패할 때(OpenAI 잔액 없음 등) 누를 때마다 문장 AI 요금이
    다시 빠지던 것을 막는다 (2026-10-01)."""
    c = brief_store.cfg()
    key = _key(target)
    brief_id, slot_cd = row["brief_id"], row["slot_cd"]
    bd = row["brief_date"]
    if not isinstance(bd, date):
        bd = datetime.strptime(str(bd)[:10], "%Y-%m-%d").date()
    job = AiJob.for_batch(FEATURE_CD, *key)
    try:
        with get_pool_conn(key[0]) as conn:
            job.open(conn, allow_trial=True)
    except AiDenied as e:
        return e.message
    job.req_id = f"brief-{brief_id}"
    try:
        if not job.trial and job.reserve(1) <= 0:        # 체험은 이미 만든 브리핑에 음성만 붙이는 거라 차감 없음
            return ""
    except AiDbError:
        pass
    model_id = str(c.get("TTS_MODEL_ID") or "tts-1")
    voice = target.get("voice_cd") or c.get("TTS_DEFAULT_VOICE") or ""
    try:
        tts = ai_tts.synthesize(model_id, row.get("brief_text") or "", voice)
        rel = audio_rel(key, bd, slot_cd)
        _write_file(audio_abs(rel), tts["audio"])
    except (ProviderError, AiDbError, OSError, ValueError) as e:
        _log_tts_fail(job, model_id, e, brief_id, slot_cd)
        return ai_tts.user_message(e)
    brief_store.update_log(brief_id, keep_mod=True, fields={"tts_engine": tts["engine_cd"], "voice_cd": tts["voice"],
                                      "tts_chars": tts["chars"], "tts_cost_usd": tts["cost_usd"], "audio_url": rel,
                                      "audio_size": len(tts["audio"]), "audio_del_dt": None})
    job.log(prompt_kd="TTS", engine_cd=tts["engine_cd"], model_id=model_id, req_cnt=1,
            extra_units=tts["chars"], cost_usd=tts["cost_usd"], latency_ms=tts["latency_ms"],
            meta_json={"brief_id": brief_id, "slot": slot_cd, "voice": tts["voice"], "attach": True})
    return ""


# ── 화면에서 날짜를 골라 듣기 (배치 없이 그 자리에서 만들기) ──
def slot_open_dt(target: dict, slot_cd: str, bd: date, c: dict = None):
    """그 시점을 들을 수 있는 시각 = 설정의 수신 시각(없으면 시점 기본 시각). 하루 경계(04:00) 전 시각은 다음 날 새벽."""
    c = c or brief_store.cfg()
    s = next((x for x in brief_store.slots() if x["slot_cd"] == slot_cd), None)
    if not s:
        return None
    try:
        own = brief_store.target_slots(_key(target)).get(slot_cd) or {}
    except AiDbError:
        own = {}
    t = _hm(own.get("send_time") or s.get("default_time"), s.get("default_time") or "14:30")
    dt = datetime.combine(bd, t)
    return dt + timedelta(days=1) if t < day_start(c) else dt


def today_slot(conn, target: dict, bd: date, now: datetime = None) -> str:
    """오늘 처음 골라 둘 종류 — 매장 영업 상태로 (매장 유형마다 영업시간이 달라서).
    개점 전 = 영업 시작 / 영업 중 = 중간 보고(설정한 중간 보고 시각 전이면 영업 시작) / 마감 = 마감 보고.
    본사(브랜드)는 영업 시작만."""
    if target["shop_id"] == "ALL":
        return "MORNING"
    from ai.brief import brief_db
    state = brief_db.close_state(conn, target["h_id"], target["s_id"], target["shop_id"], bd.strftime("%Y-%m-%d"))
    if state == "CLOSED":
        return "CLOSE"
    if state == "OPEN":
        open_dt = slot_open_dt(target, "LUNCH", bd)
        return "MORNING" if open_dt and (now or datetime.now()) < open_dt else "LUNCH"
    return "MORNING"


def available_slots(target: dict, is_today: bool) -> list:
    """이 대상이 고를 수 있는 종류 (단락이 있는 것만) — 오늘: 영업 시작·중간·마감 / 지난 날짜: 일일 보고."""
    cds = TODAY_SLOTS if is_today else (DAY_SLOT,)
    return [cd for cd in cds if candidate_sections(target, cd)]


def make_brief(target: dict, slot_cd: str, bd: date, now: datetime = None) -> dict:
    """저장된 브리핑이 쓸 만하면 그대로, 아니면 지금 만든다 → {status, row, reason}.
    다시 만드는 경우: 처음 / 만들다 실패(F) / 오늘의 중간·마감 보고가 REGEN_MIN 분 지남(그새 매출이 바뀜) /
    오늘 나갈 단락이 없었는데 REGEN_MIN 분 지남.
    음성이 없는데 음성을 만들 수 있게 됐으면(키 설정 뒤 등) 문장은 그대로 두고 음성만 붙인다(attach_voice).
    voice_msg = 음성을 못 만든 쉬운 사유 (화면 안내용)."""
    now = now or datetime.now()
    c = brief_store.cfg()
    key = _key(target)
    row = brief_store.get_log(bd, key, slot_cd)
    today = brief_date_of(now, c)
    regen = timedelta(minutes=brief_store.cfg_int(c, "REGEN_MIN", 60))
    if row and row["gen_st"] != "P":
        age = now - (row.get("mod_dt") or row.get("cret_dt") or now)
        stale = bd == today and (slot_cd in ("LUNCH", "CLOSE") or row["gen_st"] == "N") and age > regen
        no_voice = (row["gen_st"] in ("A", "T") and not row.get("audio_url") and not row.get("audio_del_dt")
                    and ai_tts.readiness(str(c.get("TTS_MODEL_ID") or "tts-1"))[0])
        if row["gen_st"] in ("A", "T", "Q", "N") and not stale:
            if not no_voice:
                return {"status": "OK", "row": row}
            msg = attach_voice(target, row)
            return {"status": "OK", "row": brief_store.get_log(bd, key, slot_cd) or row, "voice_msg": msg}
    res = run_brief(target, slot_cd, now=now, brief_date=bd, force=bool(row and row["gen_st"] != "P"))
    if res.get("status") in ("DENIED", "NO_SECTION", "FAIL", "TRIAL_END"):
        return {"status": res["status"], "reason": res.get("reason") or ""}
    if res.get("status") == "SKIP":
        return {"status": "BUSY"}
    return {"status": "OK", "row": brief_store.get_log(bd, key, slot_cd), "voice_msg": res.get("voice_msg") or ""}


# ── 푸시 ─────────────────────────────────────────────
def _auth_conn():
    from common_db import get_conn
    conn_str = (os.getenv("WEBCC_AUTH_DB_CONN_STR", "") or "").strip()
    if not conn_str:
        raise RuntimeError("인증 DB 설정(WEBCC_AUTH_DB_CONN_STR) 없음")
    conn = get_conn(conn_str)
    conn.timeout = 30
    return conn


def push_brief(target: dict, row: dict) -> int:
    """브리핑 알림 ("○○ 브리핑을 들어 보세요"). 수신 = 설정에서 시점을 체크해 저장한 사용자(ai_brief_push)의 기기
    (인증 DB push_subscription). 누르면 그 날짜·종류가 골라진 브리핑 화면이 열리고, 그때 만들어 재생한다.
    발송은 stock_alert.send_push 와 같은 방식 (그 파일은 import 하면 .env·로그 파일을 열어 따로 둔다)."""
    key = _key(target)
    users = brief_store.push_users(key)
    sent = 0
    if users:
        try:
            from pywebpush import webpush, WebPushException
        except ImportError:
            log.warning("pywebpush 미설치 — 브리핑 알림 생략")
            return 0
        slot = next((s for s in brief_store.slots() if s["slot_cd"] == row["slot_cd"]), {})
        slot_nm = slot.get("slot_nm") or "브리핑"
        who = f"{row.get('target_nm') or ''} 본사" if key[3] == "ALL" else "사장님"
        bd = row["brief_date"]
        bd = bd.isoformat() if hasattr(bd, "isoformat") else str(bd)[:10]
        payload = json.dumps({
            "title": "AI 매출 브리핑",
            "body": f"{who}, {slot_nm} 브리핑을 들어 보세요. 누르면 바로 들려 드립니다.",
            "tag": f"brief_{row['slot_cd']}",
            "url": f"/webcc-mobile/?open=_ai_brief&d={bd}&slot={row['slot_cd']}",
        }, ensure_ascii=False)
        claims = {"sub": os.getenv("VAPID_SUBJECT", "mailto:admin@cube-tech.co.kr")}
        vapid = os.getenv("VAPID_PRIVATE_KEY", "")
        conn = _auth_conn()
        try:
            cur = conn.cursor()
            ids = users[:500]
            cur.execute(f"SELECT id, usrid, endpoint, p256dh, auth FROM push_subscription WITH(NOLOCK) "
                        f" WHERE usrid IN ({', '.join(['?'] * len(ids))})", *ids)
            subs = cur.fetchall()
            for sub_id, usrid, endpoint, p256dh, auth in subs:
                try:
                    webpush(subscription_info={"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}},
                            data=payload, vapid_private_key=vapid, vapid_claims=dict(claims),
                            ttl=6 * 3600, headers={"Urgency": "high"})
                    sent += 1
                except WebPushException as e:
                    code = getattr(getattr(e, "response", None), "status_code", None)
                    if code in (404, 410):          # 만료된 구독 정리 — 해시 대신 방금 읽은 행 id 로
                        try:
                            cur.execute("DELETE FROM push_subscription WHERE id = ?", sub_id)
                            conn.commit()
                        except Exception:
                            pass
                    else:
                        log.warning("브리핑 알림 실패 %s: %s", usrid, e)
                except Exception as e:
                    log.warning("브리핑 알림 오류 %s: %s", usrid, e)
        finally:
            conn.close()
    brief_store.update_log(row["brief_id"], {"push_dt": datetime.now(), "push_cnt": sent}, keep_mod=True)
    return sent


# ── 관리 화면 (PC AI 관리 > 브리핑 단락) ──────────────────
# 발동 종류 → (화면 이름, 조건 값 안내). 종류 자체는 코드와 짝이라 화면에서 바꾸지 않고 값만 고친다.
TRIGGER_TYPES = {
    "DAILY": ("매일", "조건 없음 — 데이터가 있으면 나갑니다"),
    "WEEKDAY": ("요일", "요일 코드를 콤마로: MON,TUE,WED,THU,FRI,SAT,SUN"),
    "MONTH_FIRST": ("월초", "매달 1~7일 중 처음 한 번 (값 없음)"),
    "WEATHER": ("날씨", "RAIN(비) · SNOW(눈) · HEAT>=33(폭염 기준 도) · COLD<=-5(한파 기준 도) 를 콤마로"),
    "METRIC": ("지표 조건", "이름=값 콤마 — 값만 바꾸세요 (이름은 코드와 짝)"),
    "TREND": ("추세 조건", "이름=값 콤마 — 값만 바꾸세요 (이름은 코드와 짝)"),
}
_WD = ("MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN")
_WEATHER_RE = re.compile(r"^(RAIN|SNOW|HEAT(>=-?\d+(\.\d+)?)?|COLD(<=-?\d+(\.\d+)?)?)$")
_KV_RE = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*)=(.+)$")


def _kv_keys(v: str) -> set:
    return {m.group(1) for p in (v or "").split(",") if (m := _KV_RE.match(p.strip()))}


def _int_in(v, label: str, lo: int, hi: int) -> int:
    try:
        n = int(str(v).strip())
    except (TypeError, ValueError):
        raise ValueError(f"{label}{josa(label, ('은', '는'))} 숫자로 넣으세요.")
    if not lo <= n <= hi:
        raise ValueError(f"{label}{josa(label, ('은', '는'))} {lo}~{hi} 사이로 넣으세요.")
    return n


def _text(v, label: str, max_len: int, required: bool = False):
    s = str(v or "").strip()
    if required and not s:
        raise ValueError(f"{label}{josa(label, ('을', '를'))} 넣으세요.")
    if len(s) > max_len:
        raise ValueError(f"{label}{josa(label, ('은', '는'))} {max_len}자 이내로 넣으세요. (지금 {len(s)}자)")
    return s or None


def clean_section(cur: dict, p: dict) -> dict:
    """화면에서 고친 단락 값 검증 → UPDATE 할 값. 틀리면 ValueError(화면에 그대로 보여 줄 문구).
    cur: 지금 DB 행 (발동 종류·조건 이름 비교용)."""
    out = {
        "section_nm": _text(p.get("section_nm"), "단락 이름", 50, required=True),
        "use_yn": "N" if p.get("use_yn") == "N" else "Y",
        "priority": _int_in(p.get("priority"), "우선순위", 0, 9999),
        "sort_ord": _int_in(p.get("sort_ord") or 0, "표시 순서", 0, 9999),
        "cooldown_days": _int_in(p.get("cooldown_days") or 0, "재발동 금지 일수", 0, 365),
        "min_hist_days": _int_in(p.get("min_hist_days") or 0, "최소 영업 일수", 0, 3650),
        "tone_hint": _text(p.get("tone_hint"), "말투", 200),
        "memo": _text(p.get("memo"), "메모", 500),
    }
    # 시점
    codes = [c.strip().upper() for c in str(p.get("brief_slot") or "").split(",") if c.strip()]
    known = [s["slot_cd"] for s in brief_store.slots()]
    bad = [c for c in codes if c not in known]
    if not codes:
        raise ValueError("나가는 시점을 하나 이상 고르세요.")
    if bad:
        raise ValueError(f"모르는 시점: {', '.join(bad)}")
    out["brief_slot"] = ",".join(c for c in known if c in codes)
    # 업종
    biz = str(p.get("biz_type") or "").strip().upper()
    if biz and biz not in {b["biz_type"] for b in brief_store.biz_types()}:
        raise ValueError(f"모르는 업종: {biz}")
    out["biz_type"] = biz or None
    # 집계 파라미터 (JSON)
    dp = str(p.get("data_params") or "").strip()
    if dp:
        try:
            obj = json.loads(dp)
        except ValueError:
            raise ValueError('집계 파라미터는 JSON 형식이어야 합니다. 예) {"top_n": 3}')
        if not isinstance(obj, dict):
            raise ValueError("집계 파라미터는 { } 로 감싼 JSON 이어야 합니다.")
        dp = json.dumps(obj, ensure_ascii=False)
    out["data_params"] = dp or None
    # 발동 조건 값 (종류별 형식)
    tt = (cur.get("trigger_type") or "DAILY").upper()
    tv = ",".join(x.strip() for x in str(p.get("trigger_value") or "").split(",") if x.strip())
    if len(tv) > 200:
        raise ValueError("발동 조건은 200자 이내로 넣으세요.")
    parts = tv.split(",") if tv else []
    if tt == "WEEKDAY":
        parts = [x.upper() for x in parts]
        if not parts or any(x not in _WD for x in parts):
            raise ValueError("요일 조건은 MON,TUE,WED,THU,FRI,SAT,SUN 중에서 콤마로 넣으세요.")
        tv = ",".join(parts)
    elif tt == "WEATHER":
        parts = [x.upper().replace(" ", "") for x in parts]
        if not parts or any(not _WEATHER_RE.match(x) for x in parts):
            raise ValueError("날씨 조건은 RAIN, SNOW, HEAT>=33, COLD<=-5 형식을 콤마로 넣으세요.")
        tv = ",".join(parts)
    elif tt in ("METRIC", "TREND"):
        if any(not _KV_RE.match(x) for x in parts):
            raise ValueError("조건은 이름=값 형식을 콤마로 넣으세요. 예) weeks=3,drop_pct=15")
        extra = _kv_keys(tv) - _kv_keys(cur.get("trigger_value"))
        if _kv_keys(cur.get("trigger_value")) and extra:
            raise ValueError(f"조건 이름은 바꿀 수 없습니다 (값만): {', '.join(sorted(extra))} — "
                             f"쓸 수 있는 이름: {', '.join(sorted(_kv_keys(cur.get('trigger_value'))))}")
    out["trigger_value"] = tv or None
    # 기본 문구 ({변수} 짝 확인)
    mt = _text(p.get("msg_template"), "기본 문구", 500)
    if mt:
        try:
            mt.format_map(_Safe())
        except (ValueError, IndexError):
            raise ValueError("기본 문구의 { } 짝이 맞지 않습니다. 변수는 {say} 처럼 씁니다.")
    out["msg_template"] = mt
    return out


# ── 관리 화면 (PC AI 관리 > 브리핑 설정) ──────────────────
_HM_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
TTS_ENGINES = ("OPENAI_TTS", "GOOGLE_TTS")


def clean_config(vals: dict) -> dict:
    """화면에서 고친 설정값 {키: 값} 검증 → 저장할 {키: 글자}. 틀리면 ValueError(화면에 그대로 보여 줄 문구).
    화면에 내지 않는 키는 받지 않는다."""
    spec = {s["key"]: s for s in brief_store.CFG_SPEC}
    bad = [k for k in vals if k not in spec]
    if bad:
        raise ValueError(f"고칠 수 없는 설정입니다: {', '.join(bad)}")
    out = {}
    for k, v in vals.items():
        s, label = spec[k], spec[k]["label"]
        kind = s["kind"]
        if kind == "int":
            out[k] = str(_int_in(v, label, s["min"], s["max"]))
        elif kind == "time":
            t = str(v or "").strip()
            if len(t) == 4 and t[1] == ":":
                t = "0" + t
            if not _HM_RE.match(t):
                raise ValueError(f"{label}{josa(label, ('은', '는'))} 04:00 처럼 넣으세요.")
            if not s["min"] <= t <= s["max"]:
                raise ValueError(f"{label}{josa(label, ('은', '는'))} {s['min']}~{s['max']} 사이로 넣으세요.")
            out[k] = t
        elif kind == "kw":
            words = list(dict.fromkeys(w.strip() for w in re.split(r"[,，\n]", str(v or "")) if w.strip()))
            if not words:
                raise ValueError(f"{label} 낱말을 하나 이상 넣으세요.")
            long_w = [w for w in words if len(w) > 20]
            if long_w:
                raise ValueError(f"{label} 낱말이 너무 깁니다: {long_w[0]} (20자 이내)")
            joined = ",".join(words)
            if len(joined) > brief_store.CFG_VAL_MAX:
                raise ValueError(f"{label} 낱말은 모두 합쳐 {brief_store.CFG_VAL_MAX}자 이내로 넣으세요. (지금 {len(joined)}자)")
            out[k] = joined
        else:                                         # tts_model / tts_voice — 아래에서 짝을 맞춰 본다
            out[k] = str(v or "").strip()
    if "TTS_MODEL_ID" in out or "TTS_DEFAULT_VOICE" in out:
        c = brief_store.cfg()
        model_id = out.get("TTS_MODEL_ID", c.get("TTS_MODEL_ID"))
        m = ai_common_db.get_model(model_id) if model_id else None
        if not m or m.get("engine_cd") not in TTS_ENGINES:
            raise ValueError(f"음성 모델이 엔진·모델 탭에 없습니다: {model_id}")
        if "TTS_MODEL_ID" in out and (m.get("use_yn") or "N") != "Y":
            raise ValueError("사용 안 함인 음성 모델입니다. 엔진·모델 탭에서 먼저 사용으로 바꾸세요.")
        voice = out.get("TTS_DEFAULT_VOICE", c.get("TTS_DEFAULT_VOICE"))
        vs = [x["voice_cd"] for x in ai_tts.voices_of(model_id)]
        if vs and voice not in vs:
            raise ValueError("이 음성 모델에 없는 목소리입니다. 기본 목소리를 다시 고르세요.")
    return out
