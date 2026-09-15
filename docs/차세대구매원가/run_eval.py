"""
POS 음성 매출조회 - 의도추출 정확도 비교 스크립트

사용법:
    pip install anthropic google-genai
    export ANTHROPIC_API_KEY=sk-ant-...
    export GEMINI_API_KEY=...

    python run_eval.py claude-sonnet-5
    python run_eval.py claude-haiku-4-5-20251001
    python run_eval.py gemini-2.5-flash

결과는 콘솔 표 + result_<model>.csv 로 저장됩니다.
"""

import csv
import json
import os
import sys

EVAL_FILE = "voice_query_eval.json"

SYSTEM_TEMPLATE = """당신은 POS 매장관리 시스템의 조회 요청 분석기입니다.
사용자의 발화를 읽고 아래 도구 중 정확히 하나를 호출하십시오.

[실행 컨텍스트]
- 기준일시: {today} ({weekday}) 16:30
- 조회 대상 매장: {store_name} ({store_id})
- 사용자 권한: {user_role}

[해석 규칙]
{rules}

도구로 처리할 수 없는 요청이면 도구를 호출하지 말고 처리 불가 사유만 한 문장으로 답하십시오."""


def build_system(meta):
    ctx = meta["context"]
    rules = "\n".join(f"- {r}" for r in meta["rules"])
    return SYSTEM_TEMPLATE.format(rules=rules, **ctx)


# ---------- 모델 어댑터 ----------

def call_claude(model, system, tools, utterance):
    from anthropic import Anthropic

    client = Anthropic()
    resp = client.messages.create(
        model=model,
        max_tokens=1024,
        system=system,
        tools=tools,
        messages=[{"role": "user", "content": utterance}],
    )
    for block in resp.content:
        if block.type == "tool_use":
            return block.name, block.input
    return "no_function", {}


def call_gemini(model, system, tools, utterance):
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    decls = [
        {
            "name": t["name"],
            "description": t["description"],
            "parameters": t["input_schema"],
        }
        for t in tools
    ]
    resp = client.models.generate_content(
        model=model,
        contents=utterance,
        config=types.GenerateContentConfig(
            system_instruction=system,
            tools=[types.Tool(function_declarations=decls)],
        ),
    )
    for part in resp.candidates[0].content.parts:
        if getattr(part, "function_call", None):
            return part.function_call.name, dict(part.function_call.args)
    return "no_function", {}


# ---------- 채점 ----------

def grade(expected, got_name, got_args):
    """반환: (함수명 정답 여부, 파라미터 정답 여부, 틀린 항목 설명)"""
    name_ok = expected["name"] == got_name
    if not name_ok:
        return False, False, f"함수 오답: {got_name}"
    if got_name == "no_function":
        return True, True, ""

    diffs = []
    for key, want in expected["args"].items():
        have = got_args.get(key)
        if isinstance(want, str) and isinstance(have, str):
            same = want.strip() == have.strip()
        else:
            same = want == have
        if not same:
            diffs.append(f"{key}: {have!r} != {want!r}")
    return True, len(diffs) == 0, "; ".join(diffs)


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    model = sys.argv[1]
    caller = call_gemini if model.startswith("gemini") else call_claude

    with open(EVAL_FILE, encoding="utf-8") as f:
        spec = json.load(f)

    system = build_system(spec["meta"])
    tools = spec["tools"]

    rows = []
    name_hits = arg_hits = 0

    for case in spec["cases"]:
        try:
            got_name, got_args = caller(model, system, tools, case["utterance"])
            err = ""
        except Exception as exc:
            got_name, got_args, err = "ERROR", {}, str(exc)[:80]

        n_ok, a_ok, detail = grade(case["expected"], got_name, got_args)
        name_hits += n_ok
        arg_hits += a_ok

        mark = "O" if a_ok else ("~" if n_ok else "X")
        print(f"{mark} [{case['id']:>2}] {case['utterance'][:28]:<30} {detail or err}")

        rows.append({
            "id": case["id"],
            "category": case["category"],
            "utterance": case["utterance"],
            "expected_fn": case["expected"]["name"],
            "got_fn": got_name,
            "got_args": json.dumps(got_args, ensure_ascii=False),
            "fn_ok": int(n_ok),
            "args_ok": int(a_ok),
            "detail": detail or err,
        })

    total = len(spec["cases"])
    print(f"\n모델: {model}")
    print(f"함수 선택 정확도  : {name_hits}/{total} ({name_hits / total:.1%})")
    print(f"파라미터까지 정확 : {arg_hits}/{total} ({arg_hits / total:.1%})")

    out = f"result_{model.replace('/', '_')}.csv"
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"저장: {out}")


if __name__ == "__main__":
    main()
