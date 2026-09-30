"""AI 공통 기반 - 사용자 수정 피드백

사용자가 AI 결과를 손으로 고쳐 저장하면
  1. ai_feedback 에 (원문, 수정 전 AI 값, 수정 후 값, 프롬프트 버전) 을 남긴다 → 버전별 "사용자 수정률" · 프롬프트 개선 근거
  2. 브랜드(B) 캐시에 MANUAL 로 저장한다 → 그 브랜드는 다음부터 고친 값을 그대로 재사용
공용(G) 캐시 승격은 AI 관리 화면 > 수정 피드백 탭에서 검수 후에만 한다.

어떤 값을 "AI 값" 으로 볼지(꼬리표 조합 등)는 기능마다 다르므로 기능 core 가 계산해서 넘긴다.
이 모듈은 기록만 한다. 호출부는 반드시 try/except 로 감싸 본 작업(저장)에 영향이 없게 한다.
"""
from ai.core import ai_cache, ai_common_db


def record(feature_cd: str, ctx: dict, edits: list):
    """edits: [{sub_key, src_text, manual_key, user_text, ai_text?, prompt_ver?, model_id?}]
    ctx: {cc_id, h_id, s_id, shop_id, user_id}

    · ai_text 가 있고 user_text 와 다를 때만 ai_feedback 에 남긴다 (AI 를 안 쓴 수동 입력은 피드백이 아님)
    · user_text 는 모두 브랜드 캐시(MANUAL)로 저장 (manual_key = 원문 전체의 정규화 키)
    """
    if not edits:
        return {"feedback": 0, "manual": 0}
    brand = ai_cache.brand_scope(ctx.get("cc_id", ""), ctx.get("h_id", ""), ctx.get("s_id", ""))
    fb_rows, cache_rows = [], []
    for e in edits:
        user_text = (e.get("user_text") or "").strip()
        if not user_text or not e.get("manual_key"):
            continue
        cache_rows.append({
            "scope_kd": "B", "scope_key": brand, "sub_key": e["sub_key"],
            "norm_key": e["manual_key"], "src_text": e.get("src_text"),
            "result_text": user_text, "source_kd": "MANUAL", "cret_usrid": ctx.get("user_id"),
        })
        ai_text = (e.get("ai_text") or "").strip()
        if ai_text and ai_text != user_text:
            fb_rows.append((
                feature_cd, e["sub_key"][:30], ctx.get("cc_id"), ctx.get("h_id"), ctx.get("s_id"),
                ctx.get("shop_id"), (ctx.get("user_id") or "")[:30],
                (e.get("src_text") or "")[:1000], ai_text[:2000], user_text[:2000],
                e.get("prompt_ver"), e.get("model_id"),
            ))
    if cache_rows:
        ai_cache.put_many(feature_cd, cache_rows)
    if fb_rows:
        with ai_common_db.conn_ctx() as conn:
            cur = conn.cursor()
            cur.executemany(
                "INSERT INTO ai_feedback (feature_cd, sub_key, cc_id, h_id, s_id, shop_id, user_id, "
                "                         src_text, ai_text, user_text, prompt_ver, model_id) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                fb_rows,
            )
    return {"feedback": len(fb_rows), "manual": len(cache_rows)}
