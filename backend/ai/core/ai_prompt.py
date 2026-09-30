"""AI 공통 기반 - 프롬프트 관리

프롬프트(지시문)는 코드가 아니라 공통 DB(ai_prompt)에서 버전 관리한다.
  DRAFT(작성중) → ACTIVE(사용중) → RETIRED(종료)
프롬프트는 **기능당 하나**(prompt_kd='MAIN', 2026-09-30 사용자 결정) — 상품 다국어는 상품명·분류명·상품설명을
한 지시문의 절로 두고 {{target}} 으로 구분한다. 경상비 영수증·음성 상품등록 등도 기능마다 하나씩.
버전 번호는 기능 단위로 매기고 ACTIVE 는 기능당 1개. 수정은 새 버전으로 만든다(이전 버전 보존 → 언제든 되돌리기).
(2026-09-30 전의 NAME/MINOR/DESC 종류별 버전은 DB 에 기록으로만 남는다)
실제 요청 일부에만 새 버전을 쓰던 TEST(A/B, traffic_pct) 는 2026-09-30 뺐다 — 확인은 샘플 테스트로 한다.
(ai_prompt.traffic_pct 컬럼은 남아 있지만 쓰지 않는다)

코드에 남기는 것 (안전장치)
  · 출력 JSON 스키마·결과 검증 — 기능 core 파일 (translate/ai_translate_core.py 등)
  · 기본 프롬프트(v0) — DB 에 ACTIVE 가 없거나 MariaDB 장애일 때 이것으로 동작.
    기능 core 가 register_default() 로 등록한다. 관리 화면 [기본 프롬프트로 v1 만들기] 의 원본이기도 하다.

자리표시자: {{이름}}. 기능별로 허용 이름과 필수 이름을 등록하고, 저장할 때 검사한다.
치환 값은 호출하는 쪽이 만든 문자열이다 (번역 대상 목록은 JSON 문자열 → 상품명 속 지시문이 구조를 깨지 못함).
"""
import re

from ai.core import ai_common_db

_VAR_RE = re.compile(r"\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}")

# (feature_cd, prompt_kd) → {system_text, user_template, allowed:set, required:set, label}
_DEFAULTS: dict = {}


def register_default(feature_cd: str, prompt_kd: str, *, label: str, system_text: str,
                     user_template: str, allowed_vars, required_vars, sample_hint: str = ""):
    """기능의 기본 프롬프트(v0) 등록. 프롬프트는 기능당 하나(prompt_kd='MAIN')로 둔다 (2026-09-30) —
    기능 안의 세부 대상(상품명·분류명 등)은 {{target}} 같은 변수로 알려준다.
    sample_hint: 관리 화면 샘플 테스트 입력 안내 (기능별 줄 표기 규칙)."""
    _DEFAULTS[(feature_cd, prompt_kd)] = {
        "label": label,
        "system_text": system_text.strip(),
        "user_template": user_template.strip(),
        "allowed": set(allowed_vars),
        "required": set(required_vars),
        "sample_hint": sample_hint,
    }


def default_of(feature_cd: str, prompt_kd: str):
    return _DEFAULTS.get((feature_cd, prompt_kd))


def registered_kinds(feature_cd: str = None) -> list:
    """관리 화면 목록용: [{feature_cd, prompt_kd, label, allowed, required}]"""
    out = []
    for (f, k), d in _DEFAULTS.items():
        if feature_cd and f != feature_cd:
            continue
        out.append({"feature_cd": f, "prompt_kd": k, "label": d["label"],
                    "allowed": sorted(d["allowed"]), "required": sorted(d["required"]),
                    "sample_hint": d.get("sample_hint") or ""})
    return out


def _v0(feature_cd: str, prompt_kd: str) -> dict:
    d = _DEFAULTS.get((feature_cd, prompt_kd))
    if not d:
        raise KeyError(f"기본 프롬프트가 없습니다: {feature_cd}/{prompt_kd}")
    return {"prompt_id": None, "prompt_ver": 0, "status": "CODE",
            "system_text": d["system_text"], "user_template": d["user_template"],
            "model_id": None, "params": {}}


def pick(feature_cd: str, prompt_kd: str) -> dict:
    """이번 요청에 쓸 프롬프트: 사용중(ACTIVE) 버전, 없으면 코드 기본(v0).

    MariaDB 를 못 읽어도 v0 로 동작한다 (번역 자체는 ai_guard 가 DB 장애 시 막는다).
    """
    try:
        rows = ai_common_db.list_live_prompts(feature_cd, prompt_kd)
    except Exception:
        rows = []
    chosen = next((r for r in rows if r["status"] == "ACTIVE"), None)
    if not chosen:
        return _v0(feature_cd, prompt_kd)
    return {
        "prompt_id": chosen["prompt_id"], "prompt_ver": chosen["prompt_ver"], "status": chosen["status"],
        "system_text": chosen["system_text"], "user_template": chosen["user_template"],
        "model_id": chosen.get("model_id") or None,
        "params": ai_common_db.parse_json(chosen.get("params_json")),
    }


def render(template: str, variables: dict) -> str:
    """{{이름}} 치환. 모르는 이름은 빈 문자열 (저장 시 validate 로 이미 걸러짐)."""
    return _VAR_RE.sub(lambda m: str(variables.get(m.group(1), "")), template or "")


def validate(feature_cd: str, prompt_kd: str, system_text: str, user_template: str) -> list:
    """저장 전 검사. 문제 목록(빈 목록이면 통과)."""
    errs = []
    d = _DEFAULTS.get((feature_cd, prompt_kd))
    if not d:
        return [f"등록되지 않은 프롬프트 종류입니다: {feature_cd}/{prompt_kd}"]
    if not (system_text or "").strip():
        errs.append("시스템 지시문이 비어 있습니다.")
    if not (user_template or "").strip():
        errs.append("사용자 메시지 틀이 비어 있습니다.")
    used_sys = set(_VAR_RE.findall(system_text or ""))
    used_usr = set(_VAR_RE.findall(user_template or ""))
    unknown = (used_sys | used_usr) - d["allowed"]
    if unknown:
        errs.append("쓸 수 없는 자리표시자: " + ", ".join("{{%s}}" % u for u in sorted(unknown))
                    + " (쓸 수 있는 것: " + ", ".join("{{%s}}" % a for a in sorted(d["allowed"])) + ")")
    missing = d["required"] - used_usr
    if missing:
        errs.append("사용자 메시지 틀에 꼭 있어야 하는 자리표시자가 없습니다: "
                    + ", ".join("{{%s}}" % m for m in sorted(missing)))
    return errs
