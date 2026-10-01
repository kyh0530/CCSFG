"""AI 공통 기반 - 음성 합성(TTS)

기능 코드는 synthesize() 만 쓴다. 엔진·단가는 공통 DB ai_model 행에서 온다.
  · engine_cd   OPENAI_TTS (OpenAI audio.speech, 키 OPENAI_API_KEY) / GOOGLE_TTS (Google Cloud REST, 키 GOOGLE_TTS_API_KEY)
  · 단가         extra_unit_kd = 'CHAR_1M', extra_unit_price = 100만 자당 USD  (토큰 단가 컬럼은 0)
  · 엔진 선정은 미결(2026-10-01, 한국어 음색·단가 비교 필요) → 쓰는 모델은 기능 설정값으로 고르고,
    여기에 엔진을 추가하면 코드 수정 없이 바꿀 수 있다.
패키지는 함수 안에서 import (openai / requests) — 없어도 webCC 는 기동한다.
"""
import base64
import time

from ai.core import ai_common_db, ai_config, ai_tts_ko
from ai.core.provider_openai import ProviderError

# 엔진별 고를 수 있는 목소리 (화면 선택지: 성별 → 목소리 타입). 첫 번째가 기본값.
# (목소리 ID, 성별 F/M, 타입) — 화면이 성별·타입 두 칸으로 고른다. 중성 목소리(alloy)는 2026-10-01 사용자 요청으로 뺐다.
VOICES = {
    "OPENAI_TTS": [
        ("nova", "F", "밝은 목소리"), ("shimmer", "F", "차분한 목소리"), ("coral", "F", "따뜻한 목소리"),
        ("sage", "F", "부드러운 목소리"),
        ("echo", "M", "차분한 목소리"), ("onyx", "M", "낮은 목소리"), ("ash", "M", "힘 있는 목소리"),
    ],
    # Google 은 목소리 등급마다 단가가 달라(뉴럴 $16 / 표준 $4) 모델 행을 등급별로 둔다 → 모델 ID 에
    # 'standard' 가 들어 있으면 표준 목소리, 아니면 뉴럴 목소리만 고를 수 있다.
    "GOOGLE_TTS": [
        ("ko-KR-Neural2-A", "F", "밝은 목소리"), ("ko-KR-Neural2-B", "F", "차분한 목소리"),
        ("ko-KR-Neural2-C", "M", "차분한 목소리"),
    ],
    "GOOGLE_TTS_STANDARD": [
        ("ko-KR-Standard-A", "F", "기본 목소리"), ("ko-KR-Standard-B", "F", "차분한 목소리"),
        ("ko-KR-Standard-C", "M", "기본 목소리"), ("ko-KR-Standard-D", "M", "낮은 목소리"),
    ],
}
GENDER_NM = {"F": "여성", "M": "남성"}

_GOOGLE_URL = "https://texttospeech.googleapis.com/v1/text:synthesize"


def _voice_key(model: dict) -> str:
    engine = (model or {}).get("engine_cd") or ""
    if engine == "GOOGLE_TTS" and "standard" in (model.get("model_id") or "").lower():
        return "GOOGLE_TTS_STANDARD"
    return engine


def voices_of(model_id: str) -> list:
    """[{voice_cd, gender, gender_nm, type_nm, voice_nm}] — 모델이 없거나 모르는 엔진이면 빈 목록."""
    m = ai_common_db.get_model(model_id) if model_id else None
    return [{"voice_cd": v, "gender": g, "gender_nm": GENDER_NM[g], "type_nm": t,
             "voice_nm": f"{GENDER_NM[g]} · {t}"} for v, g, t in VOICES.get(_voice_key(m), [])]


def pick_voice(model_id: str, voice: str) -> str:
    """고른 목소리가 이 엔진에 없으면 엔진 기본 목소리."""
    vs = [v["voice_cd"] for v in voices_of(model_id)]
    if not vs:
        return voice or ""
    return voice if voice in vs else vs[0]


def readiness(model_id: str) -> tuple:
    """음성 합성을 지금 쓸 수 있는지 → (가능, 사유). 화면 안내용 — 호출 없이 설정만 본다."""
    m = ai_common_db.get_model(model_id) if model_id else None
    if not m:
        return False, f"음성 모델 설정이 없습니다 ({model_id})"
    if (m.get("use_yn") or "N") != "Y":
        return False, f"음성 모델이 사용 중지돼 있습니다 ({model_id})"
    engine = m.get("engine_cd") or ""
    if engine not in ("OPENAI_TTS", "GOOGLE_TTS"):
        return False, f"음성 합성 엔진이 아닙니다 ({engine})"
    if not ai_config.api_key(engine):
        return False, ("서버에 OpenAI 키(OPENAI_API_KEY)가 없습니다" if engine == "OPENAI_TTS"
                       else "서버에 Google 음성 키(GOOGLE_TTS_API_KEY)가 없습니다")
    try:
        __import__("openai" if engine == "OPENAI_TTS" else "requests")
    except ImportError:
        return False, ("서버에 openai 패키지가 설치되지 않았습니다 (requirements_ai.txt)" if engine == "OPENAI_TTS"
                       else "서버에 requests 패키지가 없습니다")
    return True, ""


def user_message(err) -> str:
    """음성 합성 실패 → 화면용 쉬운 사유 (원문은 서버 기록에만). 매장 사장님이 보는 화면이라 회사명·코드를 감춘다.
    잔액 부족 오류도 429 가 붙어 오므로 잔액부터 본다."""
    s = str(err or "")
    low = s.lower()
    if any(k in low for k in ("insufficient_quota", "credit_balance", "billing")):
        return "음성 서비스 충전 잔액이 없습니다. 본사나 설치 대리점에 문의해 주세요."
    if any(k in low for k in ("invalid_api_key", "incorrect api key", "api key not valid", "authenticationerror",
                              "permissiondenied", "http 401", "http 403", "api 키 없음")):
        return "음성 서비스 설정에 문제가 있습니다. 본사나 설치 대리점에 문의해 주세요."
    if any(k in low for k in ("ratelimit", "429", "http 503", "overloaded", "resource_exhausted")):
        return "음성 서비스가 잠시 바쁩니다. 잠시 후 다시 눌러 주세요."
    if any(k in low for k in ("timeout", "connection", "접속 실패")):
        return "음성 서비스에 연결하지 못했습니다. 잠시 후 다시 눌러 주세요."
    if any(k in s for k in ("설정 없음", "사용 중지", "패키지", "엔진이 아닙니다")):
        return "음성 기능이 아직 준비되지 않았습니다. 본사나 설치 대리점에 문의해 주세요."
    return "잠시 후 다시 눌러 주세요."


def _openai(model_id: str, text: str, voice: str, speed: float, key: str, timeout: int) -> bytes:
    try:
        from openai import OpenAI
    except ImportError as e:
        raise ProviderError("openai 패키지가 설치되지 않았습니다 (requirements_ai.txt).") from e
    try:
        client = OpenAI(api_key=key, timeout=timeout, max_retries=1)
        resp = client.audio.speech.create(model=model_id, voice=voice, input=text,
                                          response_format="mp3", speed=speed)
        data = resp.read() if hasattr(resp, "read") else resp.content
    except Exception as e:
        raise ProviderError(f"OpenAI 음성 합성 실패 ({type(e).__name__}): {str(e)[:300]}") from e
    return data


def _google(text: str, voice: str, speed: float, key: str, timeout: int) -> bytes:
    try:
        import requests
    except ImportError as e:
        raise ProviderError("requests 패키지가 설치되지 않았습니다.") from e
    body = {
        "input": {"text": text},
        "voice": {"languageCode": "ko-KR", "name": voice},
        "audioConfig": {"audioEncoding": "MP3", "speakingRate": speed},
    }
    try:
        r = requests.post(_GOOGLE_URL, params={"key": key}, json=body, timeout=timeout)
    except Exception as e:
        raise ProviderError(f"Google 음성 합성 접속 실패 ({type(e).__name__})") from e
    if r.status_code != 200:
        raise ProviderError(f"Google 음성 합성 실패 (HTTP {r.status_code}): {r.text[:300]}")
    try:
        return base64.b64decode(r.json()["audioContent"])
    except Exception as e:
        raise ProviderError("Google 음성 합성 응답 형식이 다릅니다.") from e


def synthesize(model_id: str, text: str, voice: str = "", speed: float = 1.0, lang: str = "ko") -> dict:
    """텍스트 → MP3.
    lang='ko' 면 숫자를 한글 발음으로 바꿔 보낸다 (ai_tts_ko — '19시'→'저녁 일곱 시'). 화면 글은 그대로.
    반환 {audio: bytes, chars, cost_usd, engine_cd, model_id, voice, latency_ms}  (chars·요금은 실제 보낸 글 기준)
    실패 시 ProviderError (모델 없음·사용 중지·키 없음 포함). 공통 DB 장애는 AiDbError."""
    text = (text or "").strip()
    if lang == "ko":
        text = ai_tts_ko.to_speech(text)
    if not text:
        raise ProviderError("읽을 문장이 없습니다.")
    m = ai_common_db.get_model(model_id)
    if not m:
        raise ProviderError(f"{model_id}: 음성 모델 설정 없음")
    if (m.get("use_yn") or "N") != "Y":
        raise ProviderError(f"{model_id}: 사용 중지된 음성 모델")
    engine = m.get("engine_cd") or ""
    if engine not in ("OPENAI_TTS", "GOOGLE_TTS"):
        raise ProviderError(f"{model_id}: 음성 합성 엔진이 아닙니다 ({engine})")
    key = ai_config.api_key(engine)
    if not key:
        raise ProviderError(f"{model_id}: API 키 없음")
    voice = pick_voice(model_id, voice)
    speed = min(max(float(speed or 1.0), 0.5), 2.0)
    timeout = ai_config.timeout_sec()

    t0 = time.monotonic()
    if engine == "OPENAI_TTS":
        audio = _openai(model_id, text, voice, speed, key, timeout)
    else:
        audio = _google(text, voice, speed, key, timeout)
    if not audio:
        raise ProviderError(f"{model_id}: 빈 음성이 돌아왔습니다.")
    chars = len(text)
    price = float(m.get("extra_unit_price") or 0)          # 100만 자당 USD
    return {
        "audio": audio, "chars": chars, "cost_usd": round(chars * price / 1_000_000, 6),
        "engine_cd": engine, "model_id": model_id, "voice": voice,
        "latency_ms": int((time.monotonic() - t0) * 1000),
    }
