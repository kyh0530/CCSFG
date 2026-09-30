"""AI 공통 기반 - Anthropic(Claude) 호출 (공식 SDK anthropic 1.x)

messages.create + output_config.format(json_schema) 로 스키마에 맞는 JSON 만 받는다.
2026-09-29 anthropic 1.9.0 시그니처 확인:
  · output_config 지원
  · temperature 인자가 없다 (1.x 에서 제거) → 모델이 받는 경우 extra_body 로 보낸다.
    Claude Haiku 4.5 는 temperature 를 받는 모델이다. 최신 Opus 계열은 temperature 를 보내면 400 이므로
    그런 모델로 바꿀 때는 ai_model.params_json 에서 temperature 를 빼야 한다.
"""
import json
import threading

from ai.core.provider_openai import ProviderError

_clients: dict = {}
_lock = threading.Lock()


def _client(api_key: str, timeout: int):
    try:
        from anthropic import Anthropic
    except ImportError as e:
        raise ProviderError("anthropic 패키지가 설치되지 않았습니다 (requirements_ai.txt).") from e
    key = (api_key, timeout)
    with _lock:
        c = _clients.get(key)
        if c is None:
            c = Anthropic(api_key=api_key, timeout=timeout, max_retries=1)
            _clients[key] = c
        return c


def call(model_id: str, system: str, user: str, schema: dict, params: dict,
         api_key: str, timeout: int):
    """→ (data: dict, usage: {'in','cached','out'}, request_id)"""
    client = _client(api_key, timeout)
    kwargs = {
        "model": model_id,
        "max_tokens": int(params.get("max_tokens") or 4000),
        "system": system,
        "messages": [{"role": "user", "content": user}],
        "output_config": {"format": {"type": "json_schema", "schema": schema}},
    }
    extra = {}
    if params.get("temperature") is not None:
        extra["temperature"] = float(params["temperature"])
    if extra:
        kwargs["extra_body"] = extra
    try:
        resp = client.messages.create(**kwargs)
    except Exception as e:
        raise ProviderError(f"Anthropic 호출 실패 ({type(e).__name__}): {str(e)[:300]}") from e

    if resp.stop_reason == "max_tokens":
        raise ProviderError("Anthropic 응답이 길이 제한에 걸려 잘렸습니다.")
    if resp.stop_reason == "refusal":
        raise ProviderError("Anthropic 이 응답을 거부했습니다.")
    text = "".join(getattr(b, "text", "") for b in resp.content if getattr(b, "type", "") == "text")
    try:
        data = json.loads(text)
    except ValueError as e:
        raise ProviderError("Anthropic 응답이 JSON 형식이 아닙니다.") from e

    u = resp.usage
    usage = {"in": int(getattr(u, "input_tokens", 0) or 0),
             "cached": int(getattr(u, "cache_read_input_tokens", 0) or 0),
             "out": int(getattr(u, "output_tokens", 0) or 0)}
    return data, usage, getattr(resp, "_request_id", None) or getattr(resp, "id", None)
