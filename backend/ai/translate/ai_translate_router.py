"""상품 다국어 번역 - FastAPI 라우터 (/api/ai-translate)

화면: frontend/src/GoodsAiTrans.jsx (메뉴 "상품 다국어 자동전환", 상품관리 > 상품PLU 관리 아래)
      번역 실행 창은 frontend/src/AiTranslateDialog.jsx

⚠ 이 라우터는 Depends(get_db) 를 쓰지 않는다 (CLAUDE.md §2 관례의 예외).
  AI 호출은 수 초~45초 걸리는데 그동안 센터 DB 풀 연결(기본 8개)을 잡고 있으면 다른 화면이 막힌다.
  그래서 get_pool_conn(cc_id) 를 ① 권한·원문 조회 ② UPDATE 두 번 짧게 쓰고, AI 호출은 그 사이에 한다.

흐름 (요청 1건 = 행 batch_size 개 이하, 화면이 나눠서 순서대로 보낸다)
  ① 범위 → 기능 on/off → AI 사용 허용(인증 DB SHOP_AI_YN) 또는 무료 체험 → 한도 결정  (ai_guard.AiJob.open)
  ② 원문을 서버가 다시 읽는다 (화면이 보낸 텍스트는 믿지 않는다)
  ③ (무료 체험이면 남은 체험 개수만큼만 행을 고른다) → 캐시 → 한도 예약 → AI → 검증 → 환불  (ai_translate_core)
  ④ 번역 컬럼만 UPDATE → 바뀐 행을 다시 읽어 돌려준다 (화면은 이 값으로 목록을 고친다)
  ⑤ 종류(상품명/상품설명/분류명)별로 사용량 기록

무료 체험: AI 기능 사용이 꺼진 매장도 매장당 1회 20행(ai_feature GOODS_TRANS_TRIAL)까지 실제 반영.
  반영된 행 수로 센다 (저장된 번역 재사용분 포함 — 캐시로 전체를 무료로 받지 못하게).
  다 쓰면 "사용하려면 설치 대리점에 연락하세요" 안내만 한다 (구독은 오프라인 관리).
"""
from typing import List

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from ai.core import ai_scope
from ai.core.ai_common_db import AiDbError
from ai.core.ai_errors import AiDenied
from ai.core.ai_guard import AiJob
from ai.translate import ai_translate_core as core
from ai.translate import ai_translate_db as tdb
from common_db import get_pool_conn

router = APIRouter(prefix="/api/ai-translate", tags=["AI 다국어 번역"])

_KIND_OF_TARGET = {"name": core.KIND_NAME, "desc": core.KIND_DESC}


def _get_session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _http(e: AiDenied) -> HTTPException:
    return HTTPException(status_code=e.status_code, detail=e.message)


def _targets_payload(kind_list, col_specs) -> dict:
    """화면에 알려줄 대상별 사용 가능 언어·최대 길이. 컬럼이 없으면 None."""
    out = {}
    for key, kind in kind_list:
        specs = core.usable_specs(kind, col_specs)
        out[key] = ({lang: int(sp["max"]) for lang, sp in specs.items()} if specs else None)
    return out


def _client_quota(q: dict) -> dict:
    """매장 화면에 내보낼 한도 정보. 금액 한도(AMT)는 매장 계정에게 원 대신 **사용 비율(%)** 로만 준다 (2026-09-30).
    구독료를 낸 매장이 "왜 3천원밖에 못 쓰냐"고 오해하지 않게 — 내부 계산은 그대로 원이다.
    본사(CC) 계정은 원 그대로(매장 한도 안내 포함)."""
    if q.get("unit") != "AMT" or q.get("cc"):
        return q
    out = {**q, "unit": "PCT"}
    if q.get("unlimited"):
        return {**out, "used": None, "limit": -1, "remain": None}
    lim = float(q.get("limit") or 0)
    used_pct = min(round(float(q.get("used") or 0) / lim * 100, 2), 100.0) if lim > 0 else 100.0
    return {**out, "used": used_pct, "limit": 100, "remain": round(max(100.0 - used_pct, 0.0), 2)}


def _trial_message(job: AiJob, q: dict) -> str:
    return (f"AI 기능을 사용하지 않는 매장이라 무료 체험 중입니다. 매장당 {q['limit']}개까지 실제로 반영되며 "
            f"남은 체험은 {q['remain']}개입니다. 계속 쓰려면 {job.contact_message().replace('사용하려면 ', '')}")


# ── 상태 (화면·번역 창을 열 때) ───────────────────────
@router.get("/status")
def get_status(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL=브랜드 공통)"),
    kind: str = Query("goods", description="goods=상품 / minor=분류"),
):
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    job = AiJob(session, core.FEATURE_CD, cc_id, h_id, s_id, shop_id)
    try:
        with get_pool_conn(cc_id) as conn:
            if kind == "minor":
                col_specs = tdb.column_specs(conn, cc_id, "GOODS_MINOR")
                targets = _targets_payload([("minor", core.KIND_MINOR)], col_specs)
            else:
                col_specs = tdb.column_specs(conn, cc_id, "GOODS")
                targets = _targets_payload([("name", core.KIND_NAME), ("desc", core.KIND_DESC)], col_specs)
            dn = tdb.fetch_dn_scope(conn, h_id, s_id, shop_id)
            try:
                job.open(conn, allow_trial=True)
            except AiDenied as e:
                return {"allowed": False, "reason": e.message, "targets": targets, **dn}
            q = job.quota()
            if job.trial:
                job.contact_message(conn)          # 대리점 조회 (센터 DB 연결이 있을 때)
                if not q["remain"]:
                    return {"allowed": False, "trial": True, "targets": targets, **dn,
                            "reason": f"무료 체험 {q['limit']}개를 모두 쓰셨습니다. {job.contact_message()}"}
        cq = _client_quota(q)
        return {
            "allowed": True, "reason": "", "targets": targets, **dn,
            "batch_size": job.feature["batch_size"], "trial": job.trial,
            "trial_msg": _trial_message(job, q) if job.trial else "",
            "used": cq["used"], "limit": cq["limit"], "remain": cq["remain"], "unlimited": cq["unlimited"],
            "unit": cq["unit"],            # AMT = 원(본사 계정만) / PCT = 사용 비율(매장 계정) / ITEM = 건
            "cc": bool(q.get("cc")), "store_limit": q.get("store_limit"),   # 본사 계정: 매장 한도 안내용
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 번역 상태 조회 오류: {e}") from e


# ── 목록 (상품 다국어 자동전환 화면) ──────────────────
@router.get("/list")
def get_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL=브랜드 공통)"),
    kind: str = Query("goods", description="goods=상품 / minor=분류"),
):
    """매장의 상품(또는 소분류) 전체와 현재 번역값. AI 사용 여부와 관계없이 볼 수 있다
    (번역 준비율을 보고 흥미를 갖게 하는 화면 — 번역 실행만 허용·체험으로 막는다)."""
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    is_minor = (kind == "minor")
    table = "GOODS_MINOR" if is_minor else "GOODS"
    try:
        with get_pool_conn(cc_id) as conn:
            try:
                ai_scope.check_scope(session, h_id, s_id, shop_id, conn)
            except AiDenied as e:
                raise _http(e) from e
            col_specs = tdb.column_specs(conn, cc_id, table)
            kinds = [core.KIND_MINOR] if is_minor else [core.KIND_NAME, core.KIND_DESC]
            cols = [core.TARGET_COLS[k][lg] for k in kinds for lg in core.usable_specs(k, col_specs)]
            rows = tdb.fetch_trans_list(conn, table, h_id, s_id, shop_id, cols)
        return {"rows": rows, "cols": cols}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class TranslateReq(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    ids: List[str]                       # 상품이면 gd_id, 분류면 gdmr_id
    targets: List[str] = ["name"]        # 상품: name(상품명) / desc(상품설명)
    langs: List[str] = ["en", "zh", "ja"]
    mode: str = "empty"                  # empty=빈 칸만 / overwrite=덮어쓰기
    include_unused: bool = False         # 미사용(live_yn='N') 도 번역
    req_id: str = ""


def _run(request: Request, req: TranslateReq, table: str) -> dict:
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    langs = [lg for lg in core.LANGS if lg in (req.langs or [])]
    mode = "overwrite" if req.mode == "overwrite" else "empty"
    ids = list(dict.fromkeys(i.strip() for i in (req.ids or []) if i and i.strip()))
    if not ids:
        raise HTTPException(status_code=400, detail="번역할 항목이 없습니다.")
    if not langs:
        raise HTTPException(status_code=400, detail="번역할 언어를 고르세요.")
    is_minor = (table == "GOODS_MINOR")
    kinds = ([core.KIND_MINOR] if is_minor else
             [_KIND_OF_TARGET[t] for t in (req.targets or []) if t in _KIND_OF_TARGET])
    if not kinds:
        raise HTTPException(status_code=400, detail="번역할 대상(상품명·상품설명)을 고르세요.")
    pk_col = "gdmr_id" if is_minor else "gd_id"
    username = (session.get("username") or "")[:20]

    job = AiJob(session, core.FEATURE_CD, cc_id, req.h_id, req.s_id, req.shop_id, req_id=req.req_id)

    # ① 권한 · ② 원문 (센터 DB 짧게)
    try:
        with get_pool_conn(cc_id) as conn:
            job.open(conn, allow_trial=True)
            if job.trial:
                job.contact_message(conn)          # 체험 소진 안내용 대리점 조회
            if len(ids) > job.feature["batch_size"]:
                raise HTTPException(status_code=400,
                                    detail=f"한 번에 {job.feature['batch_size']}개까지 보낼 수 있습니다.")
            col_specs = tdb.column_specs(conn, cc_id, table)
            specs_by_kind = {k: {lg: sp for lg, sp in core.usable_specs(k, col_specs).items() if lg in langs}
                             for k in kinds}
            read_cols = []
            for k in kinds:
                read_cols += [core.TARGET_COLS[k][lg] for lg in specs_by_kind[k]]
            if is_minor:
                rows = tdb.fetch_minor_sources(conn, req.h_id, req.s_id, req.shop_id, ids, read_cols)
            else:
                rows = tdb.fetch_goods_sources(conn, req.h_id, req.s_id, req.shop_id, ids, read_cols)
    except AiDenied as e:
        if e.status_code == 403 and e.result_st == "A":
            job.log_denied(e, req_cnt=len(ids))
        raise _http(e) from e

    # ③-1 종류별 번역 대상 고르기
    items_by_kind, skipped = {}, []
    for k in kinds:
        specs = specs_by_kind[k]
        if not specs:
            continue
        src_col = core.SOURCE_COL[k]
        items = []
        for r in rows:
            if not req.include_unused and (r.get("live_yn") or "Y") != "Y":
                continue
            src = r.get(src_col) or ""
            why = core.skip_reason(k, src, None if is_minor else r)
            if why:
                # 상품설명 원문(Memo)이 없는 건 "번역하지 않는 상품"으로 세지 않는다
                # (설명까지 체크하면 원문 없는 상품 수백 개가 제외로 잡혀 오해를 부름 — 목록엔 "원문 없음"으로 보임)
                if not (k == core.KIND_DESC and why == "원문 없음"):
                    skipped.append({"id": r[pk_col], "kind": k, "reason": why})
                continue
            need = [lg for lg in specs
                    if mode == "overwrite" or not (r.get(core.TARGET_COLS[k][lg]) or "").strip()]
            if need:
                items.append({"key": r[pk_col], "text": src, "langs": need})
        items_by_kind[k] = items

    # ③-2 무료 체험: 남은 체험 개수만큼만 행을 고른다 (반영 행 단위, 저장된 번역 재사용분도 셈)
    row_reserved, trial_cut = 0, 0
    if job.trial:
        keys = list(dict.fromkeys(it["key"] for k in kinds for it in items_by_kind.get(k, [])))
        try:
            row_reserved = job.reserve(len(keys), unit="ROW")
        except AiDbError as e:
            raise HTTPException(status_code=503, detail=f"AI 공통 DB 를 사용할 수 없습니다. ({e})") from e
        if keys and not row_reserved:
            q = job.quota()
            e = AiDenied(f"무료 체험 {q['limit']}개를 모두 쓰셨습니다. {job.contact_message()}", 403, "Q")
            job.log_denied(e, req_cnt=len(ids))
            raise _http(e)
        allowed = set(keys[:row_reserved])
        trial_cut = len(keys) - row_reserved
        items_by_kind = {k: [it for it in v if it["key"] in allowed] for k, v in items_by_kind.items()}

    # ③-3 번역
    per_kind = {}
    for k, items in items_by_kind.items():
        try:
            per_kind[k] = core.translate_texts(job, k, items, specs_by_kind[k])
        except AiDbError as e:     # 한도 예약 중 공통 DB 장애
            job.refund(row_reserved, unit="ROW")
            raise HTTPException(status_code=503, detail=f"AI 공통 DB 를 사용할 수 없습니다. ({e})") from e

    # ④ UPDATE (센터 DB 짧게) → 바뀐 행 다시 읽기
    # 지금 저장된 번역과 같은 칸은 저장하지 않는다 (2026-09-30) — 프롬프트를 바꿔 "다시 번역해서 바꾸기"를 해도
    # 결과가 같으면 행을 건드리지 않아 mod_dt 가 바뀌지 않는다(바뀐 상품만 매장 POS·키오스크로 내려가게).
    # 비교값은 ② 에서 원문과 함께 읽은 현재 번역값이라 추가 조회가 없다.
    upd_map, translated_keys = {}, set()
    src_by_id = {r[pk_col]: r for r in rows}
    for k, res in per_kind.items():
        for key, vals in res["values"].items():
            translated_keys.add(key)
            cur_row = src_by_id.get(key, {})
            diff = {core.TARGET_COLS[k][lg]: v for lg, v in vals.items()
                    if (v or "").strip() != (cur_row.get(core.TARGET_COLS[k][lg]) or "").strip()}
            if not diff:
                continue
            u = upd_map.setdefault(key, {"id": key, "cols": {}, "src": {}})
            u["cols"].update(diff)
            src_col = core.SOURCE_COL[k]
            u["src"][src_col] = cur_row.get(src_col) or ""
    same_cnt = len(translated_keys - set(upd_map))
    changed, fresh = [], []
    if upd_map:
        try:
            with get_pool_conn(cc_id) as conn:
                changed = tdb.update_translations(conn, table, pk_col, req.h_id, req.s_id, req.shop_id,
                                                  list(upd_map.values()), mode, username)
                if changed:
                    out_cols = sorted({c for u in upd_map.values() for c in u["cols"]})
                    fetch = tdb.fetch_minor_sources if is_minor else tdb.fetch_goods_sources
                    fresh = fetch(conn, req.h_id, req.s_id, req.shop_id, changed, out_cols)
                    fresh = [{pk_col: r[pk_col], **{c: r.get(c) for c in out_cols}} for r in fresh]
        except Exception as e:
            # 번역은 끝났는데 반영만 실패 — 사용량은 기록하고 오류로 알린다
            job.refund(row_reserved, unit="ROW")
            for k, res in per_kind.items():
                _log_kind(job, k, res, 0, err=f"DB 반영 실패: {e}")
            raise HTTPException(status_code=500, detail=f"번역은 끝났지만 저장하지 못했습니다: {e}") from e

    # 무료 체험: 실제로 반영되지 않은 행은 돌려준다
    job.refund(row_reserved - len(changed), unit="ROW")

    # ⑤ 기록
    changed_set = set(changed)
    for k, res in per_kind.items():
        _log_kind(job, k, res, sum(1 for key in res["values"] if key in changed_set))

    total = {"req": len(ids), "updated": len(changed), "skip_rule": len(skipped),
             "cache_hit": 0, "ai": 0, "fail": 0, "quota_skip": trial_cut,
             "same": same_cnt}          # 번역했지만 지금 저장된 값과 같아 저장하지 않은 행
    errors = []
    for res in per_kind.values():
        total["cache_hit"] += res["stats"]["cache_hit"]
        total["ai"] += res["stats"]["ai"]
        total["fail"] += res["stats"]["fail"]
        total["quota_skip"] += res["stats"]["skip"]
        errors += res["errors"]
    q = job.quota()
    exhausted = bool(not q["unlimited"] and (q["remain"] or 0) <= 0)
    return {
        "updated": fresh, "stats": total, "skipped": skipped[:50],
        "errors": errors[:5],
        "quota": {**_client_quota(q), "exhausted": exhausted,
                  "contact": job.contact_message() if (job.trial and exhausted) else ""},
    }


def _log_kind(job: AiJob, kind: str, res: dict, upd_cnt: int, err: str = None):
    st = res["stats"]
    if not st["req"] and not err:
        return                      # 이 종류는 번역할 항목이 없었다 (이미 다 채워짐 등)
    eng = res.get("engine") or {}
    if err:
        result_st = "F"
    elif st["fail"] or st["skip"]:
        result_st = "P" if (st["ai"] or st["cache_hit"]) else ("Q" if st["skip"] else "F")
    else:
        result_st = "S"
    job.log(
        prompt_kd=kind, engine_cd=eng.get("engine_cd") or ("CACHE" if st["cache_hit"] else None),
        model_id=eng.get("model_id"), fallback_yn=eng.get("fallback_yn") or "N",
        prompt_id=eng.get("prompt_id"), prompt_ver=eng.get("prompt_ver"),
        req_cnt=st["req"], cache_hit_cnt=st["cache_hit"], ai_cnt=st["ai"], skip_cnt=st["skip"],
        fail_cnt=st["fail"], retry_cnt=st["retry"], upd_cnt=upd_cnt,
        in_tokens=res["usage"]["in"], out_tokens=res["usage"]["out"],
        cached_tokens=res["usage"]["cached"], cost_usd=round(res["usage"]["cost"], 6),
        latency_ms=res["usage"]["latency"], result_st=result_st,
        err_msg=err or ("; ".join(res["errors"])[:1000] if res["errors"] else None),
        req_id=eng.get("req_id") or job.req_id,
    )


@router.post("/goods")
def post_goods(request: Request, req: TranslateReq):
    try:
        return _run(request, req, "GOODS")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 번역 오류: {e}") from e


@router.post("/minor")
def post_minor(request: Request, req: TranslateReq):
    try:
        return _run(request, req, "GOODS_MINOR")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI 번역 오류: {e}") from e
