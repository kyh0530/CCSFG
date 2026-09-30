"""AI 공통 기반 - OpenAI 호출 (공식 SDK openai 3.x)

chat.completions + response_format(json_schema, strict) 로 스키마에 맞는 JSON 만 받는다.
2026-09-29 openai 3.20.0 시그니처 확인: response_format / max_completion_tokens / temperature 지원.
"""
import json
import threading

_clients: dict = {}
_lock = threading.Lock()


class ProviderError(Exception):
    """호출 실패 (다음 모델로 폴백할 수 있는 오류)."""


def _client(api_key: str, timeout: int):
    try:
        from openai import OpenAI
    except ImportError as e:
        raise ProviderError("openai 패키지가 설치되지 않았습니다 (requirements_ai.txt).") from e
    key = (api_key, timeout)
    with _lock:
        c = _clients.get(key)
        if c is None:
            # 재시도는 1회만 — 기본값(2회 × 10분)이면 한 요청이 수십 분 걸릴 수 있다
            c = OpenAI(api_key=api_key, timeout=timeout, max_retries=1)
            _clients[key] = c
        return c


def call(model_id: str, system: str, user: str, schema: dict, params: dict,
         api_key: str, timeout: int):
    """→ (data: dict, usage: {'in','cached','out'}, request_id)"""
    client = _client(api_key, timeout)
    kwargs = {
        "model": model_id,
        "messages": [{"role": "system", "content": system},
                     {"role": "user", "content": user}],
        "response_format": {"type": "json_schema",
                            "json_schema": {"name": "result", "schema": schema, "strict": True}},
        "max_completion_tokens": int(params.get("max_tokens") or 4000),
    }
    if params.get("temperature") is not None:
        kwargs["temperature"] = float(params["temperature"])
    try:
        resp = client.chat.completions.create(**kwargs)
    except Exception as e:
        raise ProviderError(f"OpenAI 호출 실패 ({type(e).__name__}): {str(e)[:300]}") from e

    choice = resp.choices[0]
    if choice.finish_reason == "length":
        raise ProviderError("OpenAI 응답이 길이 제한에 걸려 잘렸습니다.")
    msg = choice.message
    if getattr(msg, "refusal", None):
        raise ProviderError(f"OpenAI 가 응답을 거부했습니다: {str(msg.refusal)[:200]}")
    try:
        data = json.loads(msg.content or "")
    except ValueError as e:
        raise ProviderError("OpenAI 응답이 JSON 형식이 아닙니다.") from e

    u = resp.usage
    prompt_t = int(getattr(u, "prompt_tokens", 0) or 0)
    details = getattr(u, "prompt_tokens_details", None)
    cached = int(getattr(details, "cached_tokens", 0) or 0) if details else 0
    usage = {"in": max(prompt_t - cached, 0), "cached": cached,
             "out": int(getattr(u, "completion_tokens", 0) or 0)}
    return data, usage, getattr(resp, "_request_id", None) or getattr(resp, "id", None)
