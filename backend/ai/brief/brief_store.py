"""AI 매출 브리핑 - 공통 DB(MariaDB webcc_ai) 의 ai_brief_* 테이블

테이블 정의: db_scripts/ai_brief_mariadb_create.sql
연결은 ai_common_db.conn_ctx() (요청마다 짧게, autocommit). 마스터·설정은 60초 메모리 캐시.
MariaDB(InnoDB) 는 읽기가 쓰기를 막지 않으므로 SQL Server 의 WITH(NOLOCK) 규칙은 해당 없다.

대상 키 = (cc_id, h_id, s_id, shop_id). 본사(브랜드)용 브리핑은 shop_id = 'ALL'.
"""
import json
import re
import threading
import time
from datetime import date, datetime, timedelta

from ai.core import ai_common_db
from ai.core.ai_common_db import conn_ctx, jsonable

_TTL = 60
_lock = threading.Lock()
_cache: dict = {}


def _cached(key, loader):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and hit[0] > now:
            return hit[1]
    value = loader()
    with _lock:
        _cache[key] = (now + _TTL, value)
    return value


def invalidate():
    with _lock:
        _cache.clear()


def _key_where(alias: str = "") -> str:
    a = f"{alias}." if alias else ""
    return f"{a}cc_id = %s AND {a}h_id = %s AND {a}s_id = %s AND {a}shop_id = %s"


# ── 설정값 · 마스터 ───────────────────────────────────
CFG_DEFAULTS = {
    "AUDIO_KEEP_DAYS": "30",
    "MORNING_BATCH_FROM": "04:00",
    "MAX_SUGGEST_PER_DAY": "2",
    "HISTORY_DAYS": "7",
    "TTS_MODEL_ID": "tts-1",
    "TTS_DEFAULT_VOICE": "nova",
    "GEN_LEAD_MIN": "10",
    "LATE_LIMIT_MIN": "120",
    "MAX_PAST_DAYS": "30",
    "REGEN_MIN": "60",
    "BIZ_HOURS_SRC": "SALES",
    "CAT_KW_DRINK": "커피,음료,라떼,티,차,에이드,스무디,주스,쥬스,음료수,드링크,콜드브루,에스프레소,논커피,프라페,쉐이크",
    "CAT_KW_DESSERT": "디저트,케이크,케익,쿠키,마카롱,베이커리,빵,와플,크로플,브라우니,타르트,파이,스콘,도넛,베이글,조각",
    "CAT_KW_BREAD": "빵,베이커리,브레드,식빵,바게트,크루아상,크로와상,베이글,도넛,파이,케이크,케익,쿠키,스콘,타르트",
    "CAT_KW_ALCOHOL": "주류,술,맥주,소주,와인,막걸리,사케,하이볼,칵테일,위스키,생맥,전통주,맥주류",
    "CAT_KW_JEONTANG": "전,부침,빈대떡,파전,탕,찌개,전골,국물,어묵",
    "HOLIDAY_AHEAD_DAYS": "10",
    "WX_STN_MAX_KM": "20",
}

# 관리 화면(AI 관리 > 브리핑 설정)에 내는 설정값 — 묶음·이름·범위·설명. 화면 순서 그대로.
# 여기 없는 키(미결인 BIZ_HOURS_SRC, 배치를 없애며 안 쓰게 된 GEN_LEAD_MIN, 화면에 안 쓰이는 HISTORY_DAYS)는 내지 않는다.
# kind: int(min~max) / time(HH:MM, min~max) / kw(쉼표 낱말 목록) / tts_model / tts_voice
_G_DAY, _G_BODY, _G_VOICE, _G_PUSH, _G_KW = "날짜와 다시 만들기", "브리핑 내용", "음성", "알림", "상품 분류 낱말"
_KW_HINT = "상품 소분류 이름에 이 낱말이 들어 있으면 {}로 봅니다. 쉼표로 나눠 적습니다. 쓰는 곳: {}"
CFG_SPEC = [
    {"key": "MORNING_BATCH_FROM", "group": _G_DAY, "label": "하루가 바뀌는 시각", "kind": "time", "min": "00:00",
     "max": "10:00", "hint": "이 시각 전에 누르면 전날 영업으로 봅니다. 새벽에 마감하는 매장 때문에 두는 값입니다 "
                             "(04:00 이면 새벽 2시에 누른 마감 보고는 전날 것)."},
    {"key": "MAX_PAST_DAYS", "group": _G_DAY, "label": "지난 날짜 고르는 기간", "kind": "int", "min": 1, "max": 90,
     "unit": "일", "hint": "오늘부터 며칠 전 날짜까지 일일 보고를 고를 수 있는지. 음성 보관 기간과 같게 두세요."},
    {"key": "REGEN_MIN", "group": _G_DAY, "label": "다시 만드는 간격", "kind": "int", "min": 5, "max": 720,
     "unit": "분", "hint": "오늘의 중간·마감 보고를 다시 누르면 만든 지 이만큼 지났을 때 새 매출로 다시 만듭니다. "
                          "그 전에는 저장된 음성을 들려줍니다."},
    {"key": "MAX_SUGGEST_PER_DAY", "group": _G_BODY, "label": "하루 제안 수", "kind": "int", "min": 0, "max": 5,
     "unit": "개", "hint": "하루 모든 시점을 합쳐 나가는 제안 단락 수. 0 이면 제안 없이 분석만."},
    {"key": "HOLIDAY_AHEAD_DAYS", "group": _G_BODY, "label": "다가오는 휴일 안내", "kind": "int", "min": 1,
     "max": 30, "unit": "일", "hint": "오늘부터 이 일수 안의 공휴일·연휴를 미리 알려 줍니다."},
    {"key": "WX_STN_MAX_KM", "group": _G_BODY, "label": "지난 날씨 쓰는 거리", "kind": "int", "min": 5, "max": 50,
     "unit": "km", "hint": "지난 날짜의 실제 날씨는 관측소 6곳(서울·인천·대전·대구·광주·부산) 자료입니다. 매장이 관측소에서 "
                          "이 거리 안일 때만 말합니다. 매장 좌표가 없으면 매장 등록에서 관측소를 직접 고른 매장만."},
    {"key": "TTS_MODEL_ID", "group": _G_VOICE, "label": "음성 모델", "kind": "tts_model",
     "hint": "엔진·모델 탭에 등록된 음성 모델 중에서 고릅니다. 새로 만드는 브리핑부터 적용됩니다."},
    {"key": "TTS_DEFAULT_VOICE", "group": _G_VOICE, "label": "기본 목소리", "kind": "tts_voice",
     "hint": "매장이 목소리를 고르지 않았을 때 쓰는 목소리."},
    {"key": "AUDIO_KEEP_DAYS", "group": _G_VOICE, "label": "음성 파일 보관", "kind": "int", "min": 1, "max": 365,
     "unit": "일", "hint": "지나면 음성 파일만 지우고 문장과 이력은 남깁니다."},
    {"key": "LATE_LIMIT_MIN", "group": _G_PUSH, "label": "늦은 알림 막기", "kind": "int", "min": 10, "max": 720,
     "unit": "분", "hint": "알림 시각이 이만큼 지나면 그날 그 알림은 보내지 않습니다 (서버가 멈췄다 켜질 때 뒤늦은 알림 방지)."},
    {"key": "CAT_KW_DRINK", "group": _G_KW, "label": "음료", "kind": "kw",
     "hint": _KW_HINT.format("음료", "오늘 예상의 음료 잔 수, 카페 제안(음료만 결제·디저트 함께)")},
    {"key": "CAT_KW_DESSERT", "group": _G_KW, "label": "디저트", "kind": "kw",
     "hint": _KW_HINT.format("디저트", "카페 디저트 함께 주문 제안")},
    {"key": "CAT_KW_BREAD", "group": _G_KW, "label": "빵", "kind": "kw",
     "hint": _KW_HINT.format("빵", "베이커리 이른 품절 제안")},
    {"key": "CAT_KW_ALCOHOL", "group": _G_KW, "label": "주류", "kind": "kw",
     "hint": _KW_HINT.format("주류", "주류 함께 주문 제안")},
    {"key": "CAT_KW_JEONTANG", "group": _G_KW, "label": "전·탕류", "kind": "kw",
     "hint": _KW_HINT.format("전·탕류", "주점 비 오는 날 제안 (상품 이름도 봅니다)")},
]
CFG_VAL_MAX = 200          # ai_brief_config.cfg_val VARCHAR(200)


def cfg() -> dict:
    def load():
        with conn_ctx() as conn:
            cur = conn.cursor()
            cur.execute("SELECT cfg_key, cfg_val FROM ai_brief_config")
            return {r["cfg_key"]: r["cfg_val"] for r in (cur.fetchall() or [])}
    try:
        rows = _cached("cfg", load)
    except Exception:
        rows = {}
    return {**CFG_DEFAULTS, **{k: v for k, v in rows.items() if v is not None}}


def cfg_int(c: dict, key: str, default: int) -> int:
    try:
        return int(str(c.get(key, default)).strip())
    except (TypeError, ValueError):
        return default


def config_rows() -> dict:
    """관리 화면용 {cfg_key: {cfg_val, mod_usrid, mod_dt}} (캐시 없이 — 방금 고친 값이 바로 보이게)."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT cfg_key, cfg_val, mod_usrid, mod_dt FROM ai_brief_config")
        return {r["cfg_key"]: dict(r) for r in (cur.fetchall() or [])}


def config_save(vals: dict, usrid: str) -> int:
    """검증된 {cfg_key: 값} 저장 — 행이 없던 키(코드 기본값만 쓰던 것)는 이름·설명을 memo 로 넣어 만든다.
    이 서버의 캐시를 바로 비워 다음 브리핑부터 적용."""
    if not vals:
        return 0
    spec = {s["key"]: s for s in CFG_SPEC}
    usrid = (usrid or "")[:30] or None
    n = 0
    with conn_ctx() as conn:
        cur = conn.cursor()
        for k, v in vals.items():
            s = spec.get(k) or {}
            memo = f"{s.get('label', k)} — {s.get('hint', '')}"[:500]
            cur.execute("INSERT INTO ai_brief_config (cfg_key, cfg_val, memo, mod_usrid) VALUES (%s, %s, %s, %s) "
                        "ON DUPLICATE KEY UPDATE cfg_val = VALUES(cfg_val), mod_usrid = VALUES(mod_usrid)",
                        (k, v, memo, usrid))
            n += 1
    invalidate()
    return n


_DAY_SLOT_DEFAULT = {"slot_cd": "DAY", "slot_nm": "일일 보고", "data_basis": "DATE", "default_time": "00:00",
                     "max_analysis": 4, "max_suggest": 2, "max_chars": 600, "sort_ord": 40, "use_yn": "Y"}


def slots() -> list:
    """시점 마스터. 지난 날짜 '일일 보고'(DAY) 행이 아직 없으면(ai_brief_ondemand_alter.sql 전) 코드 기본값으로 붙인다."""
    def load():
        with conn_ctx() as conn:
            cur = conn.cursor()
            cur.execute("SELECT slot_cd, slot_nm, data_basis, default_time, max_analysis, max_suggest, "
                        "       max_chars, sort_ord, use_yn FROM ai_brief_slot ORDER BY sort_ord, slot_cd")
            rows = [dict(r) for r in (cur.fetchall() or [])]
        if not any(r["slot_cd"] == "DAY" for r in rows):
            rows.append(dict(_DAY_SLOT_DEFAULT))
        return rows
    return _cached("slots", load)


def sections() -> list:
    def load():
        with conn_ctx() as conn:
            cur = conn.cursor()
            cur.execute(
                "SELECT section_cd, section_nm, section_type, target_type, biz_type, data_query, data_params, "
                "       trigger_type, trigger_value, priority, brief_slot, sort_ord, tone_hint, msg_template, "
                "       cooldown_days, min_hist_days "
                "  FROM ai_brief_section WHERE use_yn = 'Y' ORDER BY priority, sort_ord, section_cd")
            return [dict(r) for r in (cur.fetchall() or [])]
    return _cached("sections", load)


# ── 관리 화면 (PC AI 관리 > 브리핑 단락, CC 마스터) ──────
# 고칠 수 있는 칸만. 단락 코드·집계 함수 키·분석/제안·대상·발동 종류는 코드와 짝이라 화면에서 바꾸지 않는다.
SECTION_EDIT_COLS = ("section_nm", "biz_type", "data_params", "trigger_value", "priority", "brief_slot", "sort_ord",
                     "tone_hint", "msg_template", "cooldown_days", "min_hist_days", "use_yn", "memo")


def section_list_all() -> list:
    """사용 안 함까지 전체 (캐시 없이 — 방금 고친 값이 바로 보이게)."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT section_cd, section_nm, section_type, target_type, biz_type, data_query, data_params, "
            "       trigger_type, trigger_value, priority, brief_slot, sort_ord, tone_hint, msg_template, "
            "       cooldown_days, min_hist_days, use_yn, memo, mod_usrid, mod_dt "
            "  FROM ai_brief_section ORDER BY section_type, target_type, priority, sort_ord, section_cd")
        return [dict(r) for r in (cur.fetchall() or [])]


def section_get(section_cd: str):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT section_cd, section_type, target_type, data_query, trigger_type, trigger_value "
                    "  FROM ai_brief_section WHERE section_cd = %s", (section_cd,))
        r = cur.fetchone()
        return dict(r) if r else None


def section_update(section_cd: str, fields: dict, usrid: str) -> int:
    """검증된 값으로 UPDATE → 바뀐 행 수. 이 서버의 캐시를 바로 비워 다음 브리핑부터 적용."""
    data = {k: fields[k] for k in SECTION_EDIT_COLS if k in fields}
    if not data:
        return 0
    data["mod_usrid"] = (usrid or "")[:30] or None
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"UPDATE ai_brief_section SET {', '.join(f'{k} = %s' for k in data)} WHERE section_cd = %s",
                    (*data.values(), section_cd))
        n = cur.rowcount
    invalidate()
    return n


def biz_types() -> list:
    def load():
        with conn_ctx() as conn:
            cur = conn.cursor()
            cur.execute("SELECT biz_type, biz_nm FROM ai_brief_biz_type WHERE use_yn = 'Y' ORDER BY sort_ord")
            return [dict(r) for r in (cur.fetchall() or [])]
    return _cached("biz", load)


# ── 대상 설정 ────────────────────────────────────────
def get_target(key: tuple):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT cc_id, h_id, s_id, shop_id, target_kd, target_nm, brief_use_yn, voice_cd, biz_type, "
                    f"       wthr_nx, wthr_ny FROM ai_brief_target WHERE {_key_where()}", key)
        r = cur.fetchone()
        return dict(r) if r else None


def save_target(key: tuple, target_kd: str, target_nm: str, fields: dict, usrid: str):
    """fields: brief_use_yn / voice_cd / biz_type (있는 것만 바꾼다)."""
    allowed = {k: fields[k] for k in ("brief_use_yn", "voice_cd", "biz_type", "wthr_nx", "wthr_ny") if k in fields}
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT IGNORE INTO ai_brief_target (cc_id, h_id, s_id, shop_id, target_kd, target_nm, cret_usrid, mod_usrid) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
            (*key, target_kd, (target_nm or "")[:100] or None, usrid, usrid))
        sets = ["target_nm = COALESCE(%s, target_nm)", "mod_usrid = %s"]
        params = [(target_nm or "")[:100] or None, usrid]
        for k, v in allowed.items():
            sets.append(f"{k} = %s")
            params.append(v)
        cur.execute(f"UPDATE ai_brief_target SET {', '.join(sets)} WHERE {_key_where()}", (*params, *key))


def target_slots(key: tuple) -> dict:
    """{slot_cd: {use_yn, send_time}} — 행이 없는 시점은 시점 마스터 기본값."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT slot_cd, use_yn, send_time FROM ai_brief_target_slot WHERE {_key_where()}", key)
        return {r["slot_cd"]: dict(r) for r in (cur.fetchall() or [])}


def save_target_slots(key: tuple, rows: list, usrid: str):
    with conn_ctx() as conn:
        cur = conn.cursor()
        for r in rows:
            cur.execute(
                "INSERT INTO ai_brief_target_slot (cc_id, h_id, s_id, shop_id, slot_cd, use_yn, send_time, mod_usrid) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s) "
                "ON DUPLICATE KEY UPDATE use_yn = VALUES(use_yn), send_time = VALUES(send_time), "
                "                        mod_usrid = VALUES(mod_usrid)",
                (*key, r["slot_cd"], r["use_yn"], r.get("send_time") or None, usrid))


def list_active_targets(cc_ids: list) -> list:
    """브리핑을 켠 대상 (이 서버의 센터만)."""
    if not cc_ids:
        return []
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT t.cc_id, t.h_id, t.s_id, t.shop_id, t.target_kd, t.target_nm, t.voice_cd, t.biz_type, "
            "       t.wthr_nx, t.wthr_ny "
            "  FROM ai_brief_target t "
            f" WHERE t.brief_use_yn = 'Y' AND t.cc_id IN ({', '.join(['%s'] * len(cc_ids))}) "
            " ORDER BY t.cc_id, t.h_id, t.s_id, t.shop_id",
            tuple(cc_ids))
        return [dict(r) for r in (cur.fetchall() or [])]


def list_brand_targets(cc_id: str, h_id: str, s_id: str) -> list:
    """본사 화면의 매장 선택용 — 브리핑을 켠 매장."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT shop_id, target_nm FROM ai_brief_target "
                    " WHERE cc_id = %s AND h_id = %s AND s_id = %s AND shop_id <> 'ALL' AND brief_use_yn = 'Y' "
                    " ORDER BY target_nm, shop_id", (cc_id, h_id, s_id))
        return [dict(r) for r in (cur.fetchall() or [])]


# ── 이력 ─────────────────────────────────────────────
_LOG_LIST_COLS = ("brief_id, brief_date, cc_id, h_id, s_id, shop_id, slot_cd, target_kd, target_nm, gen_st, "
                  "section_list, brief_text, audio_url, audio_size, audio_sec, audio_del_dt, push_dt, "
                  "play_yn, play_dt, play_cnt, feedback_st, cret_dt, mod_dt")


def get_log(brief_date: date, key: tuple, slot_cd: str):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT {_LOG_LIST_COLS} FROM ai_brief_log "
                    f" WHERE brief_date = %s AND {_key_where()} AND slot_cd = %s", (brief_date, *key, slot_cd))
        r = cur.fetchone()
        return dict(r) if r else None


def _recent_texts(key: tuple, before: date, limit: int) -> list:
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT brief_text FROM ai_brief_log "
                    f" WHERE {_key_where()} AND brief_date >= %s AND brief_date <= %s "
                    f"   AND gen_st IN ('A', 'T') AND brief_text IS NOT NULL "
                    f" ORDER BY mod_dt DESC, brief_id DESC LIMIT %s",
                    (*key, before - timedelta(days=14), before + timedelta(days=14), limit))
        return [(r.get("brief_text") or "").strip() for r in (cur.fetchall() or [])]


def _sentences(t: str) -> list:
    return [x.strip() for x in re.split(r"(?<=[.!?])\s+", t or "") if x.strip()]


def recent_openings(key: tuple, before: date, n: int = 5) -> list:
    """이 대상 최근 브리핑의 첫 문장 (최근 14일·최근에 만든 순 n개) — AI 가 같은 시작을 되풀이하지 않게."""
    out = []
    for t in _recent_texts(key, before, n * 2):
        s = (_sentences(t) or [""])[0][:80]
        if s and s not in out:
            out.append(s)
    return out[:n]


def recent_closings(key: tuple, before: date, n: int = 5) -> list:
    """이 대상 최근 브리핑의 끝인사(마지막 두 문장) — 같은 끝인사를 되풀이하지 않게 (2026-10-02 사용자:
    본사 끝인사가 거의 같다). 지난 날짜를 골라 들어도 최근에 만든 것 기준이라 날짜 범위는 앞뒤 14일."""
    out = []
    for t in _recent_texts(key, before, n * 2):
        s = " ".join(_sentences(t)[-2:])[:160]
        if s and s not in out:
            out.append(s)
    return out[:n]


def get_log_by_id(brief_id: int):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT {_LOG_LIST_COLS}, input_json, err_msg FROM ai_brief_log WHERE brief_id = %s",
                    (brief_id,))
        r = cur.fetchone()
        return dict(r) if r else None


def list_logs(key: tuple, fm_dt: date, to_dt: date) -> list:
    """화면 목록 (만들고 있는 중 P · 내용 없음 N · 알림만 보내고 아직 안 만든 R 은 뺀다)."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT {_LOG_LIST_COLS} FROM ai_brief_log "
                    f" WHERE {_key_where()} AND brief_date BETWEEN %s AND %s AND gen_st NOT IN ('P', 'N', 'R') "
                    f" ORDER BY brief_date DESC, cret_dt DESC", (*key, fm_dt, to_dt))
        return [jsonable(r) for r in (cur.fetchall() or [])]


_STALE_MIN = 15     # 만들다 멈춘(P) 행을 다시 가져가는 시간
_RETRY_MIN = 30     # 집계 실패(F) 행을 다시 만들어 보는 간격 (집계 단계 실패라 AI 요금은 들지 않았다)


def claim_log(brief_date: date, key: tuple, slot_cd: str, target_kd: str, target_nm: str,
              force: bool = False):
    """이 브리핑을 만들 권리를 잡는다 → brief_id (이미 만들어졌거나 다른 실행이 만드는 중이면 None).
    멈춘 P(15분)·실패한 F(30분) 행은 다시 가져간다. force=True 면 이미 만든 것도 다시 만든다 (CC 수동 실행)."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT IGNORE INTO ai_brief_log (brief_date, cc_id, h_id, s_id, shop_id, slot_cd, target_kd, target_nm, gen_st) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'P')",
            (brief_date, *key, slot_cd, target_kd, (target_nm or "")[:100] or None))
        if cur.rowcount == 1:
            return cur.lastrowid
        now = datetime.now()
        cond = "1 = 1" if force else "((gen_st = 'P' AND mod_dt < %s) OR (gen_st = 'F' AND mod_dt < %s))"
        params = (brief_date, *key, slot_cd) + (() if force else (now - timedelta(minutes=_STALE_MIN),
                                                                   now - timedelta(minutes=_RETRY_MIN)))
        cur.execute(
            f"UPDATE ai_brief_log SET gen_st = 'P', err_msg = NULL "
            f" WHERE brief_date = %s AND {_key_where()} AND slot_cd = %s AND {cond}", params)
        if cur.rowcount != 1:
            return None
        cur.execute(f"SELECT brief_id FROM ai_brief_log WHERE brief_date = %s AND {_key_where()} AND slot_cd = %s",
                    (brief_date, *key, slot_cd))
        r = cur.fetchone()
        if r and force:
            cur.execute("DELETE FROM ai_brief_log_section WHERE brief_id = %s", (r["brief_id"],))
        return r["brief_id"] if r else None


def claim_push(brief_date: date, key: tuple, slot_cd: str, target_kd: str, target_nm: str):
    """이 시점 알림을 보낼 권리를 잡는다 → brief_id (이미 보냈으면 None). 여러 서버·재시작에도 한 번만 보내게
    DB 에서 원자적으로 잡는다. 브리핑을 아직 안 만들었으면 gen_st='R'(알림만 감) 자리 행을 만든다 —
    사용자가 알림을 눌러 들으면 그때 이 행에 만든다 (brief_core.make_brief)."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT IGNORE INTO ai_brief_log (brief_date, cc_id, h_id, s_id, shop_id, slot_cd, target_kd, target_nm, "
            "                                 gen_st, push_dt) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'R', NOW())",
            (brief_date, *key, slot_cd, target_kd, (target_nm or "")[:100] or None))
        if cur.rowcount == 1:
            return cur.lastrowid
        cur.execute(f"UPDATE ai_brief_log SET push_dt = NOW(), mod_dt = mod_dt "
                    f" WHERE brief_date = %s AND {_key_where()} AND slot_cd = %s AND push_dt IS NULL",
                    (brief_date, *key, slot_cd))
        if cur.rowcount != 1:
            return None
        cur.execute(f"SELECT brief_id FROM ai_brief_log WHERE brief_date = %s AND {_key_where()} AND slot_cd = %s",
                    (brief_date, *key, slot_cd))
        r = cur.fetchone()
        return r["brief_id"] if r else None


_LOG_UPD_COLS = ("gen_st", "target_nm", "section_list", "input_json", "brief_text", "model_id", "prompt_ver",
                 "token_in", "token_out", "ai_cost_usd", "tts_engine", "voice_cd", "tts_chars", "tts_cost_usd",
                 "audio_url", "audio_size", "audio_sec", "audio_del_dt", "push_dt", "push_cnt", "err_msg",
                 "mod_dt")       # mod_dt: 만든 브리핑은 집계 기준 시각으로 명시 (중간 보고 'n시 n분 기준' 표시·재생성 판단)


def update_log(brief_id: int, fields: dict, keep_mod: bool = False):
    """keep_mod=True 면 mod_dt(만든 시각)를 그대로 둔다 — 음성만 붙이기·알림 기록처럼 브리핑 내용이 그대로인 갱신.
    mod_dt 는 '중간·마감 보고 60분 뒤 다시 만들기' 판단과 '몇 시 기준' 표시에 쓰인다 (ON UPDATE 라 명시적으로 막는다)."""
    data = {k: v for k, v in fields.items() if k in _LOG_UPD_COLS}
    if not data:
        return
    if isinstance(data.get("input_json"), (dict, list)):
        data["input_json"] = json.dumps(data["input_json"], ensure_ascii=False, default=str)
    if data.get("err_msg"):
        data["err_msg"] = str(data["err_msg"])[:1000]
    if data.get("section_list"):
        data["section_list"] = str(data["section_list"])[:500]
    with conn_ctx() as conn:
        cur = conn.cursor()
        keep = ", mod_dt = mod_dt" if keep_mod else ""
        cur.execute(f"UPDATE ai_brief_log SET {', '.join(f'{k} = %s' for k in data)}{keep} WHERE brief_id = %s",
                    (*data.values(), brief_id))


_TIMING_COLS = ("db_ms", "ai_ms", "tts_ms", "total_ms")


def save_timing(brief_id: int, tm: dict):
    """단계별 걸린 시간(ms) — ai_brief_log db_ms·ai_ms·tts_ms·total_ms (ai_brief_timing_alter.sql, 2026-10-02).
    브리핑 저장과 따로 UPDATE 해서, 컬럼을 아직 안 만들었어도 브리핑은 영향 없이 넘어간다. 만든 시각(mod_dt)은 그대로."""
    data = {k: int(tm[k]) for k in _TIMING_COLS if tm.get(k) is not None}
    if not brief_id or not data:
        return
    try:
        with conn_ctx() as conn:
            conn.cursor().execute(
                f"UPDATE ai_brief_log SET {', '.join(f'{k} = %s' for k in data)}, mod_dt = mod_dt WHERE brief_id = %s",
                (*data.values(), brief_id))
    except Exception:
        pass                                          # 시간 기록 실패는 브리핑과 상관없다


def insert_log_sections(brief_id: int, brief_date: date, key: tuple, rows: list):
    if not rows:
        return
    with conn_ctx() as conn:
        cur = conn.cursor()
        for r in rows:
            cur.execute(
                "INSERT IGNORE INTO ai_brief_log_section (brief_id, section_cd, brief_date, cc_id, h_id, s_id, shop_id, "
                "                                         section_type, sort_ord, data_json) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                (brief_id, r["section_cd"], brief_date, *key, r["section_type"], r.get("sort_ord") or 0,
                 json.dumps(r.get("data") or {}, ensure_ascii=False, default=str)))


def last_sent_dates(key: tuple, section_cds: list) -> dict:
    """{section_cd: 마지막으로 나간 brief_date} — 재발동 금지·매월 첫 브리핑 판정."""
    if not section_cds:
        return {}
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            f"SELECT s.section_cd, MAX(s.brief_date) AS last_dt FROM ai_brief_log_section s "
            f" WHERE {_key_where('s')} AND s.section_cd IN ({', '.join(['%s'] * len(section_cds))}) "
            f" GROUP BY s.section_cd", (*key, *section_cds))
        return {r["section_cd"]: r["last_dt"] for r in (cur.fetchall() or [])}


def suggest_count(key: tuple, brief_date: date, exclude_brief_id: int = None) -> int:
    """이날 다른 시점 브리핑에 이미 나간 제안 단락 수 (하루 제안 상한)."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT COUNT(*) AS n FROM ai_brief_log_section s "
                    f" WHERE {_key_where('s')} AND s.brief_date = %s AND s.section_type = 'S' "
                    f"   AND s.brief_id <> %s", (*key, brief_date, exclude_brief_id or 0))
        r = cur.fetchone()
        return int(r["n"] or 0) if r else 0


def mark_play(brief_id: int, owner: bool):
    """재생 횟수 +1. owner(브리핑 대상 본인)일 때만 청취 여부·첫 청취 시각을 남긴다."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        if owner:
            cur.execute("UPDATE ai_brief_log SET play_cnt = play_cnt + 1, play_yn = 'Y', mod_dt = mod_dt, "
                        "       play_dt = COALESCE(play_dt, NOW()) WHERE brief_id = %s", (brief_id,))
        else:
            cur.execute("UPDATE ai_brief_log SET play_cnt = play_cnt + 1, mod_dt = mod_dt WHERE brief_id = %s",
                        (brief_id,))


def set_feedback(brief_id: int, feedback_st: str, usrid: str):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("UPDATE ai_brief_log SET feedback_st = %s, feedback_dt = NOW(), feedback_usrid = %s, mod_dt = mod_dt "
                    " WHERE brief_id = %s", (feedback_st, (usrid or "")[:30], brief_id))


# ── 평가 + 메시지 (ai_brief_feedback, 사람마다 1행 — 2026-10-01) ──
def save_feedback(row: dict, usrid: str, usr_kd: str, feedback_st: str, msg):
    """평가(G/B)와 선택 메시지. 같은 사람이 다시 누르면 고친다 (메시지를 보내면 다시 '새로' 상태)."""
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO ai_brief_feedback (brief_id, usrid, usr_kd, cc_id, h_id, s_id, shop_id, brief_date, slot_cd, "
            "                               target_nm, feedback_st, msg) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) "
            "ON DUPLICATE KEY UPDATE feedback_st = VALUES(feedback_st), "
            "  review_st = IF(VALUES(msg) IS NULL, review_st, 'N'), "
            "  msg = COALESCE(VALUES(msg), msg), fb_dt = NOW()",
            (row["brief_id"], (usrid or "")[:30], (usr_kd or "")[:5] or None, row["cc_id"], row["h_id"], row["s_id"],
             row["shop_id"], row.get("brief_date"), row.get("slot_cd"), (row.get("target_nm") or "")[:100] or None,
             feedback_st, msg or None))


def feedback_list(fm: date, to: date, feedback_st: str = "", msg_only: bool = False, new_only: bool = False,
                  limit: int = 500) -> list:
    """AI 관리 > 피드백 > 매출 브리핑 평가 — 평가 시각 범위 (ix_ai_brief_feedback_dt) + 그 브리핑 문장."""
    where, args = ["f.fb_dt >= %s", "f.fb_dt < %s"], [fm, to + timedelta(days=1)]
    if feedback_st in ("G", "B"):
        where.append("f.feedback_st = %s")
        args.append(feedback_st)
    if msg_only:
        where.append("f.msg IS NOT NULL AND f.msg <> ''")
    if new_only:
        where.append("f.review_st = 'N'")
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT f.fb_id, f.brief_id, f.usrid, f.usr_kd, f.cc_id, f.h_id, f.s_id, f.shop_id, f.brief_date, "
            "       f.slot_cd, f.target_nm, f.feedback_st, f.msg, f.fb_dt, f.review_st, f.review_memo, "
            "       f.review_usrid, f.review_dt, l.gen_st, l.brief_text, l.section_list, l.model_id, l.prompt_ver "
            "  FROM ai_brief_feedback f LEFT JOIN ai_brief_log l ON l.brief_id = f.brief_id "
            f" WHERE {' AND '.join(where)} ORDER BY f.fb_dt DESC LIMIT %s", (*args, limit))
        return [jsonable(dict(r)) for r in (cur.fetchall() or [])]


def feedback_review(fb_ids: list, review_st: str, memo, usrid: str) -> int:
    """[확인함]/[다시 새로] + 관리자 메모 (memo None 이면 메모는 그대로)."""
    ids = [int(x) for x in fb_ids if str(x).strip().isdigit()][:500]
    if not ids:
        return 0
    with conn_ctx() as conn:
        cur = conn.cursor()
        sets = "review_st = %s, review_usrid = %s, review_dt = NOW()"
        args = [review_st, (usrid or "")[:30]]
        if memo is not None:
            sets += ", review_memo = %s"
            args.append((memo or "").strip()[:500] or None)
        cur.execute(f"UPDATE ai_brief_feedback SET {sets} WHERE fb_id IN ({', '.join(['%s'] * len(ids))})",
                    (*args, *ids))
        return cur.rowcount


def expired_audio(before: datetime, limit: int = 500) -> list:
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("SELECT brief_id, audio_url FROM ai_brief_log "
                    " WHERE cret_dt < %s AND audio_url IS NOT NULL ORDER BY cret_dt LIMIT %s", (before, limit))
        return [dict(r) for r in (cur.fetchall() or [])]


def mark_audio_deleted(brief_id: int):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute("UPDATE ai_brief_log SET audio_url = NULL, audio_del_dt = NOW(), mod_dt = mod_dt WHERE brief_id = %s",
                    (brief_id,))


# ── 푸시 수신 ────────────────────────────────────────
def push_users(key: tuple) -> list:
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT usrid FROM ai_brief_push WHERE {_key_where()} AND use_yn = 'Y'", key)
        return [r["usrid"] for r in (cur.fetchall() or [])]


def push_on(usrid: str, key: tuple) -> bool:
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT use_yn FROM ai_brief_push WHERE usrid = %s AND {_key_where()}", (usrid, *key))
        r = cur.fetchone()
        return bool(r and r["use_yn"] == "Y")


def save_push(usrid: str, key: tuple, use_yn: str):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO ai_brief_push (usrid, cc_id, h_id, s_id, shop_id, use_yn) VALUES (%s, %s, %s, %s, %s, %s) "
            "ON DUPLICATE KEY UPDATE use_yn = VALUES(use_yn)", (usrid[:50], *key, use_yn))


# ── 날씨 예보 캐시 ───────────────────────────────────
def get_weather(nx: int, ny: int, dates: list) -> dict:
    """{fcst_date(date): {base_dt, data}}"""
    if not dates:
        return {}
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT fcst_date, base_dt, data_json FROM ai_brief_weather "
                    f" WHERE nx = %s AND ny = %s AND fcst_date IN ({', '.join(['%s'] * len(dates))})",
                    (nx, ny, *dates))
        return {r["fcst_date"]: {"base_dt": r["base_dt"], "data": ai_common_db.parse_json(r["data_json"])}
                for r in (cur.fetchall() or [])}


def put_weather(nx: int, ny: int, fcst_date: date, base_dt: datetime, data: dict):
    with conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO ai_brief_weather (nx, ny, fcst_date, base_dt, data_json) VALUES (%s, %s, %s, %s, %s) "
            "ON DUPLICATE KEY UPDATE base_dt = VALUES(base_dt), data_json = VALUES(data_json)",
            (nx, ny, fcst_date, base_dt, json.dumps(data, ensure_ascii=False)))
