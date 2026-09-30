"""AI 공통 기반 - 범용 결과 캐시 (ai_cache)

같은 원문을 다시 AI 에 보내지 않기 위한 캐시. 비용보다 **결과 일관성·속도**가 주된 목적.
  scope_kd G = 공용 (AI 결과 · 관리자 검수본) — 모든 매장이 같이 쓴다
  scope_kd B = 브랜드 (사용자 수정본 MANUAL) — scope_key = 'cc_id|h_id|s_id', 그 브랜드만
조회는 B 가 G 보다 우선. 공용 캐시에 사용자 수정본을 넣지 않는다 (한 매장의 잘못된 수정이 전국에 퍼지지 않게).
ai_feature.cache_min_ver 보다 낮은 프롬프트 버전의 AI 결과는 무시 (프롬프트를 고친 뒤 새로 번역되게).
MANUAL / ADMIN 캐시는 버전과 관계없이 유지.
"""
import hashlib

from ai.core import ai_common_db


def brand_scope(cc_id: str, h_id: str, s_id: str) -> str:
    return f"{cc_id}|{h_id}|{s_id}"[:60]


def key_hash(norm_key: str) -> str:
    return hashlib.sha256((norm_key or "").encode("utf-8")).hexdigest()


def get_many(feature_cd: str, sub_keys, norm_keys, brand_key: str = None, min_ver: int = 0) -> dict:
    """→ {(sub_key, norm_key): {'text','scope_kd','source_kd','prompt_ver','model_id'}}

    적중한 행은 hit_cnt 를 한 번에 올린다 (요청당 UPDATE 1회).
    """
    sub_keys = sorted(set(sub_keys))
    norm_keys = sorted(set(k for k in norm_keys if k))
    if not sub_keys or not norm_keys:
        return {}
    by_hash = {key_hash(k): k for k in norm_keys}
    hashes = list(by_hash)
    params = [feature_cd, *sub_keys, *hashes]
    scope_sql = "(scope_kd = 'G' AND scope_key = '')"
    if brand_key:
        scope_sql = f"({scope_sql} OR (scope_kd = 'B' AND scope_key = %s))"
        params.append(brand_key)
    out, hit_ids = {}, []
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT cache_id, scope_kd, sub_key, key_hash, result_text, source_kd, prompt_ver, model_id "
            "  FROM ai_cache "
            f" WHERE feature_cd = %s AND sub_key IN ({', '.join(['%s'] * len(sub_keys))}) "
            f"   AND key_hash IN ({', '.join(['%s'] * len(hashes))}) AND {scope_sql}",
            params,
        )
        for r in cur.fetchall() or []:
            if r["source_kd"] == "AI" and int(r["prompt_ver"] or 0) < int(min_ver or 0):
                continue
            k = (r["sub_key"], by_hash.get(r["key_hash"]))
            prev = out.get(k)
            if prev and prev["scope_kd"] == "B":
                continue            # 브랜드 캐시가 이미 있으면 공용은 무시
            out[k] = {"text": r["result_text"], "scope_kd": r["scope_kd"], "source_kd": r["source_kd"],
                      "prompt_ver": r["prompt_ver"], "model_id": r["model_id"], "_id": r["cache_id"]}
        hit_ids = [v["_id"] for v in out.values()]
        if hit_ids:
            cur.execute(
                "UPDATE ai_cache SET hit_cnt = hit_cnt + 1, last_hit_dt = NOW() "
                f" WHERE cache_id IN ({', '.join(['%s'] * len(hit_ids))})",
                hit_ids,
            )
    return out


def put_many(feature_cd: str, rows: list):
    """rows: [{scope_kd, scope_key, sub_key, norm_key, src_text, result_text, source_kd,
               model_id?, prompt_ver?, cret_usrid?, verified_yn?}]

    공용(G) AI 결과는 관리자 검수본(ADMIN)·검수완료(verified_yn='Y')를 덮어쓰지 않는다.
    브랜드(B) 사용자 수정본은 항상 최신 값으로 덮어쓴다.
    """
    if not rows:
        return
    vals = []
    for r in rows:
        text = (r.get("result_text") or "").strip()
        if not text:
            continue
        vals.append((
            feature_cd, r["scope_kd"], (r.get("scope_key") or "")[:60], r["sub_key"][:30],
            key_hash(r["norm_key"]), (r.get("norm_key") or "")[:500], (r.get("src_text") or "")[:1000],
            text[:2000], r.get("source_kd") or "AI", r.get("model_id"), r.get("prompt_ver"),
            (r.get("cret_usrid") or "")[:30] or None,
            "Y" if r.get("verified_yn") == "Y" else "N",
        ))
    if not vals:
        return
    # 보호 조건: 기존 행이 공용 검수본(ADMIN 또는 verified)이고, 새 값이 관리자 값(ADMIN)이 아니면 유지.
    # ON DUPLICATE KEY UPDATE 는 왼쪽부터 차례로 갱신되고 뒤 식은 갱신된 값을 본다 →
    # 조건에 쓰는 source_kd · verified_yn 은 반드시 맨 마지막에 갱신한다.
    keep = ("(scope_kd = 'G' AND VALUES(source_kd) <> 'ADMIN' "
            "AND (source_kd = 'ADMIN' OR verified_yn = 'Y'))")
    with ai_common_db.conn_ctx() as conn:
        cur = conn.cursor()
        cur.executemany(
            "INSERT INTO ai_cache (feature_cd, scope_kd, scope_key, sub_key, key_hash, norm_key, src_text, "
            "                      result_text, source_kd, model_id, prompt_ver, cret_usrid, verified_yn) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) "
            "ON DUPLICATE KEY UPDATE "
            f"  result_text = IF({keep}, result_text, VALUES(result_text)), "
            f"  model_id    = IF({keep}, model_id, VALUES(model_id)), "
            f"  prompt_ver  = IF({keep}, prompt_ver, VALUES(prompt_ver)), "
            "  src_text    = VALUES(src_text), "
            "  mod_dt      = NOW(), "
            f"  verified_yn = IF(VALUES(source_kd) = 'ADMIN', VALUES(verified_yn), IF({keep}, verified_yn, 'N')), "
            f"  source_kd   = IF({keep}, source_kd, VALUES(source_kd))",
            vals,
        )
