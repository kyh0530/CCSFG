"""AI 공통 기반 - 엔진 호출

기능 코드는 이 모듈의 call_json() 만 쓴다. 모델·파라미터·프롬프트는 모두 공통 DB 에서 온다.
  · 모델 순서: 프롬프트 버전의 model_id(실험용 재정의) 또는 기능의 주 모델 → 기능의 폴백 모델
  · 파라미터:  모델 기본값 → 기능 값 → 프롬프트 버전 값 순으로 덮어씀
  · 폴백: 주 모델이 실패(오류·타임아웃·JSON 아님·거부)하면 폴백 모델로 한 번 더. 사용 중지·키 없는 모델은 건너뜀
  · 동시 호출 제한: WEBCC_AI_MAX_CONCURRENT (uvicorn 단일 프로세스 전체 공유). 15초 안에 자리가 안 나면 AiBusyError
  · 비용: 호출 당시 ai_model 단가로 계산해 돌려준다 (로그에 스냅샷)
"""
import threading
import time

from ai.core import ai_common_db, ai_config, ai_prompt
from ai.core import provider_anthropic, provider_openai
from ai.core.provider_openai import ProviderError

_PROVIDERS = {"OPENAI": provider_openai.call, "ANTHROPIC": provider_anthropic.call}


class AiEngineError(Exception):
    """사용할 수 있는 모델이 모두 실패."""


class AiBusyError(Exception):
    """동시 호출 자리가 없음 (잠시 후 다시)."""


_sem_lock = threading.Lock()
_sem = None
_sem_size = 0


def _semaphore():
    global _sem, _sem_size
    size = ai_config.max_concurrent()
    with _sem_lock:
        if _sem is None or _sem_size != size:
            _sem = threading.BoundedSemaphore(size)
            _sem_size = size
        return _sem


def _cost(model: dict, usage: dict) -> float:
    inp = float(model.get("in_price_1m") or 0)
    out = float(model.get("out_price_1m") or 0)
    cached_price = model.get("cached_price_1m")
    cached = float(cached_price) if cached_price is not None else inp
    return round((usage["in"] * inp + usage["cached"] * cached + usage["out"] * out) / 1_000_000, 6)


def resolve(feature_cd: str, prompt_kd: str, prompt_override: dict = None) -> dict:
    """이번 호출에 쓸 기능·프롬프트·모델 순서 (호출 없이 계산만)."""
    feature = ai_common_db.get_feature(feature_cd)
    prompt = prompt_override or ai_prompt.pick(feature_cd, prompt_kd)
    primary = prompt.get("model_id") or feature["primary_model_id"]
    chain = [primary]
    fb = feature.get("fallback_model_id")
    if fb and fb != primary:
        chain.append(fb)
    return {"feature": feature, "prompt": prompt, "chain": chain}


def call_json(feature_cd: str, prompt_kd: str, variables: dict, schema: dict,
              prompt_override: dict = None) -> dict:
    """구조화 JSON 호출.

    반환 {data, usage{in,cached,out}, engine_cd, model_id, fallback_yn, prompt_id, prompt_ver,
          cost_usd, latency_ms, req_id, errors[]}
    실패 시 AiEngineError / AiBusyError. 공통 DB 장애는 AiDbError.
    """
    r = resolve(feature_cd, prompt_kd, prompt_override)
    feature, prompt, chain = r["feature"], r["prompt"], r["chain"]
    system = ai_prompt.render(prompt["system_text"], variables)
    user = ai_prompt.render(prompt["user_template"], variables)
    timeout = ai_config.timeout_sec()

    sem = _semaphore()
    if not sem.acquire(timeout=15):
        raise AiBusyError("AI 요청이 몰려 있습니다. 잠시 후 다시 시도하세요.")
    try:
        errors = []
        for idx, model_id in enumerate(chain):
            model = ai_common_db.get_model(model_id)
            if not model:
                errors.append(f"{model_id}: 모델 설정 없음")
                continue
            if (model.get("use_yn") or "N") != "Y":
                errors.append(f"{model_id}: 사용 중지된 모델")
                continue
            fn = _PROVIDERS.get(model.get("engine_cd"))
            if not fn:
                errors.append(f"{model_id}: 지원하지 않는 엔진 {model.get('engine_cd')}")
                continue
            key = ai_config.api_key(model["engine_cd"])
            if not key:
                errors.append(f"{model_id}: API 키 없음")
                continue
            params = {**model["params"], **feature["params"], **(prompt.get("params") or {})}
            t0 = time.monotonic()
            try:
                data, usage, req_id = fn(model_id, system, user, schema, params, key, timeout)
            except ProviderError as e:
                errors.append(f"{model_id}: {e}")
                continue
            return {
                "data": data, "usage": usage,
                "engine_cd": model["engine_cd"], "model_id": model_id,
                "fallback_yn": "Y" if idx > 0 else "N",
                "prompt_id": prompt.get("prompt_id"), "prompt_ver": prompt.get("prompt_ver", 0),
                "cost_usd": _cost(model, usage),
                "latency_ms": int((time.monotonic() - t0) * 1000),
                "req_id": (str(req_id)[:64] if req_id else None),
                "errors": errors,
            }
        raise AiEngineError(" / ".join(errors) or "사용할 수 있는 AI 모델이 없습니다.")
    finally:
        sem.release()
