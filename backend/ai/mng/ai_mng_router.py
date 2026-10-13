"""AI 관리 (CC 전용) - FastAPI 라우터 (/api/ai-mng)

화면: frontend/src/AiMng.jsx (탭: 사용량 통계 / 프롬프트 / 엔진·모델 / 예외·한도 / 피드백 / 브리핑 단락 / 브리핑 설정)

전 매장의 AI 비용·품질을 바꾸는 설정이라 CC 마스터만 쓴다.
메뉴 숨김(Mdi.jsx CC_ONLY_MENUS)과 별개로 여기서도 403 으로 막는다 (ddl_change_mng_router.py 와 같은 이중 방어).
데이터는 MariaDB 공통 DB 에 있으므로 센터 DB(get_db)를 쓰지 않는다. 대리점 이름만 인증 DB 에서 읽는다.
"""
import json
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, HTTPException, Query, Request
from pydantic import BaseModel

from ai.brief import brief_core as bcore, brief_store as bstore
from ai.core import ai_common_db, ai_config, ai_prompt, ai_scope, ai_tts
from ai.core.ai_common_db import AiDbError
from ai.core.ai_engine import AiBusyError, AiEngineError
from ai.mng import ai_mng_db as db
from ai.translate import ai_translate_core as tcore

router = APIRouter(prefix="/api/ai-mng", tags=["AI 관리"])

# 프롬프트 샘플 테스트·피드백 승격을 지원하는 기능 (새 AI 기능이 생기면 여기에 추가)
# 기능별 샘플 테스트 (여러 세부 종류가 섞인 줄을 받아 기능이 알아서 나눠 돌린다)
_TESTERS = {tcore.FEATURE_CD: tcore.prompt_test_lines}
# 기능별 샘플 줄 표기: (종류, 원문) ↔ 화면 한 줄  (상품 다국어: "[분류] 홀케이크")
_SAMPLE_CODEC = {tcore.FEATURE_CD: (tcore.sample_line, tcore.parse_sample_line)}
_MANUAL_KEYS = {tcore.FEATURE_CD: tcore.manual_key_of}


def _get_session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _require_cc_master(request: Request) -> dict:
    session = _get_session(request)
    if not ai_scope.is_cc_master(session):
        raise HTTPException(status_code=403, detail="CC 마스터만 사용할 수 있습니다.")
    return session


def _username(session: dict) -> str:
    return (session.get("username") or "")[:30]


def _db_call(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except AiDbError as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


def _check_json(text: Optional[str], label: str) -> Optional[str]:
    if not text or not str(text).strip():
        return None
    try:
        v = json.loads(text)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"{label}는 JSON 형식이어야 합니다. 예) {{\"temperature\":0.2}}") from e
    if not isinstance(v, dict):
        raise HTTPException(status_code=400, detail=f"{label}는 {{ }} 로 감싼 JSON 이어야 합니다.")
    return json.dumps(v, ensure_ascii=False)


# ── 상태 (패키지·키·공통 DB) ───────────────────────────
@router.get("/health")
def get_health(request: Request):
    _require_cc_master(request)
    pkgs = {}
    for name in ("openai", "anthropic", "pymysql"):
        try:
            mod = __import__(name)
            pkgs[name] = getattr(mod, "__version__", "설치됨")
        except ImportError:
            pkgs[name] = None
    db_ok, db_err = False, ""
    try:
        with ai_common_db.conn_ctx() as conn:
            conn.cursor().execute("SELECT 1")
        db_ok = True
    except Exception as e:
        db_err = str(e)[:200]
    return {
        "ai_enabled": ai_config.ai_enabled(),
        "packages": pkgs,
        "keys": {"OPENAI": bool(ai_config.api_key("OPENAI")), "ANTHROPIC": bool(ai_config.api_key("ANTHROPIC"))},
        "db_ok": db_ok, "db_err": db_err,
        "timeout_sec": ai_config.timeout_sec(), "max_concurrent": ai_config.max_concurrent(),
    }


# ── 사용량 통계 ────────────────────────────────────────
@router.get("/stat")
def get_stat(
    request: Request,
    kind: str = Query("month", description="month / day / shop / shopday / partner / prompt"),
    fm: str = Query("", description="시작 연월 YYYYMM"),
    to: str = Query("", description="끝 연월 YYYYMM"),
    feature_cd: str = Query("", description="기능 (비우면 전체)"),
):
    _require_cc_master(request)
    now = datetime.now().strftime("%Y%m")
    fm = (fm or now)[:6]
    to = (to or now)[:6]
    if not (fm.isdigit() and to.isdigit()) or fm > to:
        raise HTTPException(status_code=400, detail="기간을 확인하세요.")
    rows = _db_call(db.stat, kind, fm, to, feature_cd)
    if kind == "partner" and rows:
        _attach_partner_names(rows)
    return {"rows": rows, "fm": fm, "to": to}


def _attach_partner_names(rows: list):
    ids = sorted({r["p_id"] for r in rows if r.get("p_id")})
    names = {}
    if ids:
        try:
            from shop_cfg.cfg_accdt_db import accdt_conn
            conn = accdt_conn()
            try:
                cur = conn.cursor()
                for i in range(0, len(ids), 500):
                    chunk = ids[i:i + 500]
                    cur.execute(f"SELECT p_id, p_nm FROM partner WITH(NOLOCK) "
                                f" WHERE p_id IN ({', '.join(['?'] * len(chunk))})", chunk)
                    for p_id, p_nm in cur.fetchall():
                        names[(p_id or "").strip()] = p_nm
            finally:
                conn.close()
        except Exception:
            pass
    for r in rows:
        r["p_nm"] = names.get((r.get("p_id") or "").strip(), "")


# ── 프롬프트 ───────────────────────────────────────────
@router.get("/prompt/kinds")
def get_prompt_kinds(request: Request):
    _require_cc_master(request)
    kinds = ai_prompt.registered_kinds()
    active = {}
    for f in sorted({k["feature_cd"] for k in kinds}):
        try:
            active[f] = db.active_versions(f)
        except AiDbError:
            active[f] = {}
    for k in kinds:
        k["versions"] = active.get(k["feature_cd"], {}).get(k["prompt_kd"], {"ACTIVE": None, "count": 0})
        k["testable"] = k["feature_cd"] in _TESTERS     # 샘플 테스트를 지원하는 기능만 화면에 테스트 칸을 낸다
    return {"kinds": kinds}


@router.get("/prompt/list")
def get_prompt_list(
    request: Request,
    feature_cd: str = Query(..., description="기능"),
    prompt_kd: str = Query(..., description="프롬프트 종류"),
):
    _require_cc_master(request)
    d = ai_prompt.default_of(feature_cd, prompt_kd)
    return {
        "rows": _db_call(db.prompt_list, feature_cd, prompt_kd),
        "default": ({"system_text": d["system_text"], "user_template": d["user_template"]} if d else None),
    }


class PromptSeedReq(BaseModel):
    feature_cd: str
    prompt_kd: str


@router.post("/prompt/seed")
def post_prompt_seed(request: Request, req: PromptSeedReq):
    """코드 기본 프롬프트(v0)를 DB 로 옮겨 사용중(ACTIVE)으로 만든다. 이미 버전이 있으면 거부.
    번호는 기능 단위(예전 종류별 버전보다 크게), 이전 사용중 버전은 종료하고 이전 버전 번역 저장본은 쓰지 않는다
    (2026-09-30 종류별 3개 → 기능당 1개로 합칠 때 예전 오역 저장본이 다시 쓰이지 않게)."""
    session = _require_cc_master(request)
    d = ai_prompt.default_of(req.feature_cd, req.prompt_kd)
    if not d:
        raise HTTPException(status_code=400, detail="기본 프롬프트가 없는 종류입니다.")
    if _db_call(db.prompt_list, req.feature_cd, req.prompt_kd):
        raise HTTPException(status_code=400, detail="이미 버전이 있습니다. 기존 버전을 복사해서 고치세요.")
    pid = _db_call(db.prompt_insert, req.feature_cd, req.prompt_kd, d["system_text"], d["user_template"],
                   None, None, "코드 기본 프롬프트로 시작", _username(session), status="ACTIVE",
                   raise_cache_ver=True)
    ai_common_db.invalidate_config()
    return {"ok": True, "prompt_id": pid}


class PromptSaveReq(BaseModel):
    prompt_id: Optional[int] = None      # 작성중(DRAFT) 버전 고치기. 없으면 새 버전
    feature_cd: str
    prompt_kd: str
    system_text: str
    user_template: str
    model_id: Optional[str] = None
    params_json: Optional[str] = None
    change_memo: Optional[str] = None


@router.post("/prompt/save")
def post_prompt_save(request: Request, req: PromptSaveReq):
    session = _require_cc_master(request)
    errs = ai_prompt.validate(req.feature_cd, req.prompt_kd, req.system_text, req.user_template)
    if errs:
        raise HTTPException(status_code=400, detail=" / ".join(errs))
    params = _check_json(req.params_json, "파라미터")
    if not (req.change_memo or "").strip():
        raise HTTPException(status_code=400, detail="바꾼 이유를 적어 주세요 (나중에 버전 비교할 때 필요합니다).")
    if req.prompt_id:
        p = _db_call(db.prompt_one, req.prompt_id)
        if not p or p["status"] != "DRAFT":
            raise HTTPException(status_code=400, detail="작성중(DRAFT) 버전만 고칠 수 있습니다. 새 버전으로 저장하세요.")
        _db_call(db.prompt_update_draft, req.prompt_id, req.system_text, req.user_template,
                 req.model_id, params, req.change_memo, _username(session))
        pid = req.prompt_id
    else:
        pid = _db_call(db.prompt_insert, req.feature_cd, req.prompt_kd, req.system_text, req.user_template,
                       req.model_id, params, req.change_memo, _username(session))
    ai_common_db.invalidate_config()
    return {"ok": True, "prompt_id": pid}


class PromptStatusReq(BaseModel):
    prompt_id: int
    action: str                           # activate / retire
    raise_cache_ver: bool = False         # 활성화 때 이전 버전 AI 캐시 무시


@router.post("/prompt/status")
def post_prompt_status(request: Request, req: PromptStatusReq):
    session = _require_cc_master(request)
    r = _db_call(db.prompt_set_status, req.prompt_id, req.action, _username(session), req.raise_cache_ver)
    ai_common_db.invalidate_config()
    return {"ok": True, **r}


class PromptTestReq(BaseModel):
    feature_cd: str
    prompt_kd: str
    prompt_id: Optional[int] = None       # 저장된 버전으로 테스트
    system_text: Optional[str] = None     # 또는 저장 전 편집 중인 내용으로 테스트
    user_template: Optional[str] = None
    model_id: Optional[str] = None
    params_json: Optional[str] = None
    texts: List[str] = []


@router.post("/prompt/test")
def post_prompt_test(request: Request, req: PromptTestReq):
    """샘플 원문으로 프롬프트를 실제 AI 에 돌려 결과만 보여준다. 상품 DB 에는 쓰지 않는다.
    비용은 사용량에 result_st='T' 로 남기고 매장 한도는 차감하지 않는다."""
    session = _require_cc_master(request)
    tester = _TESTERS.get(req.feature_cd)
    if not tester:
        raise HTTPException(status_code=400, detail="샘플 테스트를 지원하지 않는 기능입니다.")
    texts = [t for t in (req.texts or []) if t and t.strip()]
    if not texts:
        raise HTTPException(status_code=400, detail="테스트할 원문을 넣으세요.")
    if req.prompt_id:
        p = _db_call(db.prompt_one, req.prompt_id)
        if not p:
            raise HTTPException(status_code=404, detail="프롬프트를 찾을 수 없습니다.")
        prompt = {"prompt_id": p["prompt_id"], "prompt_ver": p["prompt_ver"], "system_text": p["system_text"],
                  "user_template": p["user_template"], "model_id": p.get("model_id"),
                  "params": ai_common_db.parse_json(p.get("params_json"))}
    else:
        errs = ai_prompt.validate(req.feature_cd, req.prompt_kd, req.system_text or "", req.user_template or "")
        if errs:
            raise HTTPException(status_code=400, detail=" / ".join(errs))
        prompt = {"prompt_id": None, "prompt_ver": -1, "system_text": req.system_text,
                  "user_template": req.user_template, "model_id": req.model_id or None,
                  "params": json.loads(_check_json(req.params_json, "파라미터") or "{}")}
    try:
        res = tester(prompt, texts)
    except (AiEngineError, AiBusyError) as e:
        raise HTTPException(status_code=502, detail=f"AI 호출 실패: {e}") from e
    except AiDbError as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    ai_common_db.insert_usage_log({
        "yyyymm": datetime.now().strftime("%Y%m"), "feature_cd": req.feature_cd, "prompt_kd": req.prompt_kd,
        "user_id": _username(session), "client_kd": "WEBCC", "engine_cd": res["engine_cd"],
        "model_id": res["model_id"], "fallback_yn": res["fallback_yn"], "prompt_id": prompt.get("prompt_id"),
        "prompt_ver": prompt.get("prompt_ver"), "req_cnt": len(res["rows"]), "ai_cnt": len(res["rows"]),
        "in_tokens": res["usage"]["in"], "out_tokens": res["usage"]["out"],
        "cached_tokens": res["usage"]["cached"], "cost_usd": res["cost_usd"], "latency_ms": res["latency_ms"],
        "result_st": "T", "cache_hit_cnt": 0, "skip_cnt": 0, "fail_cnt": 0, "retry_cnt": 0, "upd_cnt": 0,
        "extra_units": 0,
    })
    return res


# ── 샘플 ───────────────────────────────────────────────
@router.get("/sample/list")
def get_sample_list(request: Request, feature_cd: str = Query(...),
                    prompt_kd: str = Query("", description="(쓰지 않음 — 기능의 샘플 전체)")):
    """기능의 샘플 전체. line = 화면·테스트에 넣는 한 줄 (상품 다국어: 분류명은 '[분류] ' 를 앞에)."""
    _require_cc_master(request)
    rows = _db_call(db.sample_list, feature_cd)
    to_line = (_SAMPLE_CODEC.get(feature_cd) or (None, None))[0]
    for r in rows:
        r["line"] = to_line(r.get("prompt_kd"), r.get("src_text")) if to_line else r.get("src_text")
    return {"rows": rows}


@router.post("/sample/save")
def post_sample_save(request: Request, payload: Dict[str, Any] = Body(...)):
    """새 샘플은 화면 한 줄(line)로 받아 기능 규칙으로 종류·원문을 나눈다 ('[분류] 홀케이크' → MINOR / 홀케이크)."""
    session = _require_cc_master(request)
    if not payload.get("sample_id") and payload.get("line"):
        parse = (_SAMPLE_CODEC.get(payload.get("feature_cd")) or (None, None))[1]
        if parse:
            payload["prompt_kd"], payload["src_text"] = parse(payload["line"])
        else:
            payload["src_text"] = payload["line"]
    if not (payload.get("src_text") or "").strip():
        raise HTTPException(status_code=400, detail="원문을 넣으세요.")
    if not payload.get("sample_id") and not (payload.get("feature_cd") and payload.get("prompt_kd")):
        raise HTTPException(status_code=400, detail="기능과 종류가 필요합니다.")
    return {"ok": True, "sample_id": _db_call(db.sample_save, payload, _username(session))}


@router.post("/sample/delete")
def post_sample_delete(request: Request, payload: Dict[str, Any] = Body(...)):
    _require_cc_master(request)
    return {"ok": True, "deleted": _db_call(db.sample_delete, int(payload.get("sample_id") or 0))}


# ── 엔진·모델 / 기능 ───────────────────────────────────
@router.get("/model/list")
def get_model_list(request: Request):
    _require_cc_master(request)
    return {"rows": _db_call(db.model_list)}


@router.post("/model/save")
def post_model_save(request: Request, payload: Dict[str, Any] = Body(...)):
    session = _require_cc_master(request)
    if not (payload.get("model_id") or "").strip():
        raise HTTPException(status_code=400, detail="모델 ID 를 넣으세요.")
    if payload.get("engine_cd") not in ("OPENAI", "ANTHROPIC", "OPENAI_TTS", "GOOGLE_TTS"):
        raise HTTPException(status_code=400, detail="엔진은 OPENAI · ANTHROPIC · OPENAI_TTS · GOOGLE_TTS 입니다.")
    payload["params_json"] = _check_json(payload.get("params_json"), "기본 파라미터")
    _db_call(db.model_save, payload, _username(session))
    ai_common_db.invalidate_config()
    return {"ok": True}


@router.get("/feature/list")
def get_feature_list(request: Request):
    _require_cc_master(request)
    return {"rows": _db_call(db.feature_list)}


@router.post("/feature/save")
def post_feature_save(request: Request, payload: Dict[str, Any] = Body(...)):
    session = _require_cc_master(request)
    if not payload.get("feature_cd") or not payload.get("primary_model_id"):
        raise HTTPException(status_code=400, detail="기능과 주 모델이 필요합니다.")
    payload["params_json"] = _check_json(payload.get("params_json"), "파라미터")
    n = _db_call(db.feature_save, payload, _username(session))
    ai_common_db.invalidate_config()
    return {"ok": True, "changed": n}


# ── AI 매출 브리핑 단락 (보기·고치기) ─────────────────────
# 단락 마스터(ai_brief_section) — 코드와 짝인 칸(코드·집계 함수·분석/제안·대상·발동 종류)은 보기만,
# 이름·사용·시점·업종·조건 값·파라미터·우선순위·재발동 금지·문구·말투만 고친다. 저장하면 다음 브리핑부터 적용.
@router.get("/brief-section/list")
def get_brief_section_list(request: Request):
    _require_cc_master(request)
    return {
        "rows": _db_call(bstore.section_list_all),
        "slots": [{"slot_cd": s["slot_cd"], "slot_nm": s["slot_nm"]} for s in _db_call(bstore.slots)],
        "biz_types": _db_call(bstore.biz_types),
        "triggers": {k: {"nm": v[0], "hint": v[1]} for k, v in bcore.TRIGGER_TYPES.items()},
    }


@router.post("/brief-section/save")
def post_brief_section_save(request: Request, payload: Dict[str, Any] = Body(...)):
    session = _require_cc_master(request)
    cd = str(payload.get("section_cd") or "").strip()
    cur = _db_call(bstore.section_get, cd) if cd else None
    if not cur:
        raise HTTPException(status_code=404, detail="단락이 없습니다.")
    fields = _db_call(bcore.clean_section, cur, payload)
    n = _db_call(bstore.section_update, cd, fields, _username(session))
    return {"ok": True, "changed": n}


# ── AI 매출 브리핑 설정값 (브리핑 설정 탭) ─────────────────
# ai_brief_config — 화면에 내는 키·이름·범위는 코드(brief_store.CFG_SPEC), 값만 DB. 저장하면 다음 브리핑부터 적용.
@router.get("/brief-config/list")
def get_brief_config_list(request: Request):
    _require_cc_master(request)
    rows = _db_call(bstore.config_rows)
    items = []
    for s in bstore.CFG_SPEC:
        r = rows.get(s["key"]) or {}
        dflt = bstore.CFG_DEFAULTS.get(s["key"], "")
        items.append({**s, "value": r["cfg_val"] if r.get("cfg_val") is not None else dflt, "default": dflt,
                      "saved": bool(r), "mod_usrid": r.get("mod_usrid"), "mod_dt": r.get("mod_dt")})
    tts = [{"model_id": m["model_id"], "model_nm": m.get("model_nm") or m["model_id"], "use_yn": m.get("use_yn") or "N",
            "voices": ai_tts.voices_of(m["model_id"])}
           for m in _db_call(db.model_list) if m.get("engine_cd") in bcore.TTS_ENGINES]
    return {"items": items, "tts_models": tts}


@router.post("/brief-config/save")
def post_brief_config_save(request: Request, payload: Dict[str, Any] = Body(...)):
    session = _require_cc_master(request)
    vals = payload.get("values") or {}
    if not isinstance(vals, dict) or not vals:
        raise HTTPException(status_code=400, detail="바꾼 설정이 없습니다.")
    clean = _db_call(bcore.clean_config, vals)
    n = _db_call(bstore.config_save, clean, _username(session))
    return {"ok": True, "changed": n}


# ── AI 매출 브리핑 평가·메시지 (피드백 탭 > 매출 브리핑 평가) ──────
@router.get("/brief-feedback/list")
def get_brief_feedback_list(
    request: Request,
    fm: str = Query("", description="평가 시작일 YYYY-MM-DD (비우면 30일 전)"),
    to: str = Query("", description="평가 끝일 YYYY-MM-DD (비우면 오늘)"),
    feedback_st: str = Query("", description="G=도움됐어요 / B=별로예요 / 비우면 전체"),
    msg_only: str = Query("N", description="Y=메시지 있는 것만"),
    new_only: str = Query("N", description="Y=확인 안 한 것만"),
):
    _require_cc_master(request)
    try:
        to_d = datetime.strptime(to[:10], "%Y-%m-%d").date() if to else datetime.now().date()
        fm_d = datetime.strptime(fm[:10], "%Y-%m-%d").date() if fm else to_d - timedelta(days=29)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="기간은 YYYY-MM-DD 로 넣으세요.") from e
    if fm_d > to_d or (to_d - fm_d).days > 366:
        raise HTTPException(status_code=400, detail="기간을 확인하세요 (최대 1년).")
    rows = _db_call(bstore.feedback_list, fm_d, to_d, feedback_st, msg_only == "Y", new_only == "Y")
    sec_nm = {s["section_cd"]: s["section_nm"] for s in _db_call(bstore.section_list_all)}
    slot_nm = {s["slot_cd"]: s["slot_nm"] for s in _db_call(bstore.slots)}
    for r in rows:
        r["section_nms"] = [sec_nm.get(c.strip(), c.strip()) for c in (r.get("section_list") or "").split(",") if c.strip()]
        r["slot_nm"] = slot_nm.get(r.get("slot_cd") or "", r.get("slot_cd") or "")
    return {"rows": rows, "fm": fm_d.isoformat(), "to": to_d.isoformat()}


@router.post("/brief-feedback/review")
def post_brief_feedback_review(request: Request, payload: Dict[str, Any] = Body(...)):
    session = _require_cc_master(request)
    st = "N" if payload.get("review_st") == "N" else "Y"
    memo = payload.get("memo") if "memo" in payload else None
    n = _db_call(bstore.feedback_review, payload.get("fb_ids") or [], st, memo, _username(session))
    return {"ok": True, "changed": n}


# ── 예외 허용·차단 ─────────────────────────────────────
@router.get("/grant/list")
def get_grant_list(request: Request):
    _require_cc_master(request)
    return {"rows": _db_call(db.grant_list)}


@router.post("/grant/save")
def post_grant_save(request: Request, payload: Dict[str, Any] = Body(...)):
    session = _require_cc_master(request)
    if not (payload.get("cc_id") or "").strip() or not (payload.get("h_id") or "").strip():
        raise HTTPException(status_code=400, detail="센터와 본사를 넣으세요.")
    gid = _db_call(db.grant_save, payload, _username(session))
    return {"ok": True, "grant_id": gid}


@router.post("/grant/delete")
def post_grant_delete(request: Request, payload: Dict[str, Any] = Body(...)):
    _require_cc_master(request)
    return {"ok": True, "deleted": _db_call(db.grant_delete, int(payload.get("grant_id") or 0))}


# ── 수정 피드백 ────────────────────────────────────────
@router.get("/feedback/list")
def get_feedback_list(
    request: Request,
    feature_cd: str = Query("", description="기능"),
    review_st: str = Query("NEW", description="NEW / APPLIED / IGNORED (비우면 전체)"),
):
    _require_cc_master(request)
    return {"rows": _db_call(db.feedback_list, feature_cd, review_st)}


class FeedbackReviewReq(BaseModel):
    fb_ids: List[int]
    action: str            # apply = 공용 캐시로 승격 / ignore = 무시


@router.post("/feedback/review")
def post_feedback_review(request: Request, req: FeedbackReviewReq):
    """apply: 사용자 수정본을 공용(G) 캐시에 관리자 검수본(ADMIN)으로 올린다 → 모든 매장이 이 번역을 쓴다."""
    session = _require_cc_master(request)
    ids = [int(i) for i in (req.fb_ids or [])][:500]
    if not ids:
        raise HTTPException(status_code=400, detail="항목을 고르세요.")
    if req.action == "ignore":
        n = _db_call(db.feedback_mark, ids, "IGNORED", _username(session))
        return {"ok": True, "changed": n}
    if req.action != "apply":
        raise HTTPException(status_code=400, detail="알 수 없는 동작입니다.")
    rows = _db_call(db.feedback_rows, ids)
    from ai.core import ai_cache
    cache_rows = []
    for r in rows:
        key_fn = _MANUAL_KEYS.get(r["feature_cd"])
        if not key_fn:
            continue
        kind = (r["sub_key"] or "").split(":")[0]
        cache_rows.append({"scope_kd": "G", "scope_key": "", "sub_key": r["sub_key"],
                           "norm_key": key_fn(kind, r["src_text"] or ""), "src_text": r["src_text"],
                           "result_text": r["user_text"], "source_kd": "ADMIN", "verified_yn": "Y",
                           "cret_usrid": _username(session), "_feature": r["feature_cd"]})
    by_feature = {}
    for c in cache_rows:
        by_feature.setdefault(c.pop("_feature"), []).append(c)
    for f, lst in by_feature.items():
        _db_call(ai_cache.put_many, f, lst)
    n = _db_call(db.feedback_mark, ids, "APPLIED", _username(session))
    return {"ok": True, "changed": n}
