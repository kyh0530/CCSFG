"""
매장 설정 주고받기 API (CubeStation 전용)

세션 로그인이 아니라 매장 토큰으로 인증한다(accdt_token_auth).
데이터는 전 매장 공용 인증 DB(CUBE_ACCDT)에 있다.

  GET  /api/shop-cfg/check     폴링. 요약 테이블 1행만 읽는다 (가볍다)
  GET  /api/shop-cfg/download  배포본 본문
  POST /api/shop-cfg/ack       적용 결과 보고
  POST /api/shop-cfg/upload    매장본 올리기 (개점·마감 백업)
  GET  /api/shop-cfg/ping      토큰·연결 확인

규격 문서: docs/shop_cfg_api.md
"""
import logging
from typing import Any, Dict

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response

from shop_cfg import cfg_store as C
from shop_cfg.accdt_token_auth import verify_cfg_token
from shop_cfg.cfg_accdt_db import accdt_conn

logger = logging.getLogger("shop_cfg.dn")

router = APIRouter(prefix="/api/shop-cfg", tags=["매장 설정 수수신 (CubeStation)"])

# 매장에 내려보내는 종류 (참조 관계 순서 — 매장/POS 가 먼저여야 버튼이 들어간다)
DN_KINDS = C.KIND_ORDER

# 전 매장 공용 종류 (매장에 속하지 않고 한 벌만 존재)
COMMON_KINDS = ["PRINTER", "COMPONENT_ENTRY"]

# 매장이 올릴 수 있는 종류 (공용 종류는 매장이 올리지 못한다)
UP_KINDS = set(DN_KINDS)

MAX_DOWNLOAD_BYTES = 8 * 1024 * 1024


def _owner_from_shop_payload(body: dict) -> dict:
    """매장본 SHOP 본문에서 소속 정보를 꺼낸다 (로컬 shop 행).

    인증 등록에는 본사·브랜드가 비어 있는 매장이 많지만, 매장 POS 가 실제로 쓰는
    값은 여기 들어 있다. master_data/accdt_snapshot_db.snapshot_shop_key 와 같은 자리를 읽는다.
    """
    rows = (body or {}).get("shop") or []
    if not rows:
        return {}
    r = rows[0]
    return {
        "h_id": str(r.get("h_id") or "").strip(),
        "s_id": str(r.get("s_id") or "").strip(),
        "shop_cc_id": str(r.get("shop_cc_id") or "").strip(),
    }


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for") or ""
    if fwd:
        return fwd.split(",")[0].strip()[:45]
    return (getattr(request.client, "host", "") or "")[:45]


# ── 폴링 ─────────────────────────────────────────────
@router.get("/check")
def get_check(response: Response, ctx: dict = Depends(verify_cfg_token)):
    """새 설정이 있는지 확인. 요약 테이블 PK 1행 + 종류별 메타(본문 제외).

    ⚠ 여기서 접속 시각을 쓰지 않는다. 전 매장이 5분마다 쓰기를 하면
      인증 DB 한 곳에 그대로 부하가 된다. 접속 기록은 download/ack 에서만 남긴다.
    """
    conn = accdt_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT CFG_SEQ, CFG_ETAG, READY_KIND_CNT, LAST_MOD_DT, DN_SEQ, APL_SEQ "
            "  FROM SHOP_CFG_STATE WITH(NOLOCK) WHERE SHOP_ACCDT_ID = ?",
            ctx["accdt_id"],
        )
        row = cur.fetchone()
        cfg_seq = int(row[0]) if row else 0
        etag = (row[1] or "") if row else ""

        kinds = []
        for m in C.load_kinds_meta(conn, ctx["accdt_id"]):
            if m.get("SRC_ST") != C.SRC_WEBCC or m.get("APPLY_ST") != "READY":
                continue
            kinds.append({
                "kind": m["BACKUP_KIND"], "ver": m["CFG_VER"], "etag": m["CFG_ETAG"],
                "row_cnt": m["ROW_CNT"], "dn_ver": m["DN_VER"], "apl_ver": m["APL_VER"],
                "mod_dt": m["MOD_DT"],
            })
        kinds.sort(key=lambda k: DN_KINDS.index(k["kind"]) if k["kind"] in DN_KINDS else 99)

        common = []
        for kind in COMMON_KINDS:
            cur.execute(
                "SELECT CFG_VER, CFG_ETAG, ROW_CNT, MOD_DT FROM SHOP_CFG_COMMON WITH(NOLOCK) "
                " WHERE BACKUP_KIND = ? AND LIVE_YN = 'Y' AND APPLY_ST = 'READY'",
                kind,
            )
            r = cur.fetchone()
            if r:
                common.append({"kind": kind, "ver": int(r[0]), "etag": r[1],
                               "row_cnt": r[2], "mod_dt": C.conv(r[3])})

        response.headers["Cache-Control"] = "no-store"
        if etag:
            response.headers["ETag"] = f'W/"{cfg_seq}"'
        return {
            "ok": True,
            "shop_nm": ctx["shop_nm"], "biz_no": ctx["biz_no"], "split_no": ctx["split_no"],
            "cfg_seq": cfg_seq, "etag": etag,
            "last_mod_dt": C.conv(row[3]) if row else None,
            "kinds": kinds,
            "common": common,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 다운로드 ─────────────────────────────────────────
@router.get("/download")
def get_download(
    request: Request,
    ctx: dict = Depends(verify_cfg_token),
    kinds: str = Query("", description="받을 종류 (콤마 구분, 비우면 READY 전체)"),
    since_ver: int = Query(0, description="이 버전보다 큰 것만"),
    include_common: str = Query("Y", description="공용 종류 포함 (Y/N)"),
):
    """배포본 본문. APPLY_ST='READY' 인 것만 내려간다.

    대리점이 작업 중인 초안(DRAFT)이 매장에 새면 안 된다.
    응답 순서는 참조 관계 순서다 — 매장·POS 가 먼저 들어가야 버튼을 넣을 수 있다.
    """
    want = [k.strip().upper() for k in (kinds or "").split(",") if k.strip()]
    conn = accdt_conn()
    try:
        cur = conn.cursor()
        items, skipped, total = [], [], 0

        for kind in DN_KINDS:
            if want and kind not in want:
                continue
            rec = C.load_kind(conn, ctx["accdt_id"], kind, C.SRC_WEBCC)
            if not rec:
                continue
            if rec.get("APPLY_ST") != "READY":
                skipped.append({"kind": kind, "reason": "not_ready"})
                continue
            ver = int(rec.get("CFG_VER") or 1)
            if since_ver and ver <= since_ver:
                skipped.append({"kind": kind, "reason": "unchanged"})
                continue

            fmt, text, raw = C.pack(rec["payload"])
            total += len(text)
            if total > MAX_DOWNLOAD_BYTES:
                skipped.append({"kind": kind, "reason": "too_large_split_request"})
                continue

            item = {"kind": kind, "ver": ver, "etag": rec.get("CFG_ETAG"),
                    "fmt": fmt, "row_cnt": rec.get("ROW_CNT"),
                    "mod_dt": rec.get("MOD_DT")}
            if fmt == C.FMT_GZIP:
                item["data_b64"] = text
            else:
                item["data"] = rec["payload"]
            items.append(item)

            cur.execute(
                "UPDATE SHOP_CFG_SNAPSHOT SET DN_VER = ?, DN_DT = GETDATE() "
                " WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ?",
                (ver, ctx["accdt_id"], kind, C.SRC_WEBCC),
            )

        if (include_common or "Y").upper() == "Y":
            for kind in COMMON_KINDS:
                if want and kind not in want:
                    continue
                rec = C.load_common(conn, kind)
                if not rec or rec.get("APPLY_ST") != "READY":
                    continue
                ver = int(rec.get("CFG_VER") or 1)
                if since_ver and ver <= since_ver:
                    continue
                fmt, text, raw = C.pack(rec["payload"])
                item = {"kind": kind, "ver": ver, "etag": rec.get("CFG_ETAG"),
                        "fmt": fmt, "row_cnt": rec.get("ROW_CNT"), "common": True}
                if fmt == C.FMT_GZIP:
                    item["data_b64"] = text
                else:
                    item["data"] = rec["payload"]
                items.append(item)

        cur.execute(
            "SELECT CFG_SEQ FROM SHOP_CFG_STATE WITH(NOLOCK) WHERE SHOP_ACCDT_ID = ?",
            ctx["accdt_id"],
        )
        r = cur.fetchone()
        cfg_seq = int(r[0]) if r else 0

        if items:
            cur.execute(
                "UPDATE SHOP_CFG_STATE SET DN_SEQ = ?, DN_DT = GETDATE(), "
                "       DN_POS_ID = ?, DN_TOOL_VER = ?, MOD_DT = GETDATE() "
                " WHERE SHOP_ACCDT_ID = ?",
                (cfg_seq, ctx.get("pos_id") or None, ctx.get("tool_ver") or None,
                 ctx["accdt_id"]),
            )
            C.write_log(cur, ctx["accdt_id"], ",".join(i["kind"] for i in items)[:20],
                        "DN", cfg_seq, pos_id=ctx.get("pos_id"),
                        tool_ver=ctx.get("tool_ver"), client_ip=_client_ip(request),
                        username=ctx["username"],
                        msg=f"{len(items)}종 다운로드")
        conn.commit()

        return {"ok": True, "cfg_seq": cfg_seq, "items": items, "skipped": skipped}
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"다운로드 오류: {e}") from e
    finally:
        conn.close()


# ── 적용 결과 보고 ───────────────────────────────────
@router.post("/ack")
def post_ack(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    ctx: dict = Depends(verify_cfg_token),
):
    """매장이 실제로 적용한 결과를 기록한다.

    이 값이 webCC 좌측 목록의 '적용됨' 표시를 채운다. 대리점이 원격 접속 없이
    설정이 내려갔는지 확인하게 해주는 것이 이 설계의 핵심이다.

    body: {cfg_seq, results: [{kind, ver, ok, row_cnt?, msg?}]}
    """
    results = payload.get("results") or []
    if not isinstance(results, list):
        raise HTTPException(status_code=400, detail="results 는 배열이어야 합니다.")

    conn = accdt_conn()
    try:
        cur = conn.cursor()
        ok_cnt = fail_cnt = 0
        for r in results[:50]:
            kind = (r.get("kind") or "").strip().upper()
            if kind not in UP_KINDS and kind not in COMMON_KINDS:
                continue
            ver = r.get("ver")
            good = bool(r.get("ok"))
            msg = (r.get("msg") or "")[:500]
            if kind in COMMON_KINDS:
                C.write_log(cur, ctx["accdt_id"], kind, "APL" if good else "FAIL",
                            ver, pos_id=ctx.get("pos_id"), tool_ver=ctx.get("tool_ver"),
                            client_ip=_client_ip(request), username=ctx["username"], msg=msg)
            else:
                cur.execute(
                    "UPDATE SHOP_CFG_SNAPSHOT "
                    "   SET APL_VER = ?, APL_DT = GETDATE(), APL_MSG = ? "
                    " WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ?",
                    (ver if good else None, msg or None,
                     ctx["accdt_id"], kind, C.SRC_WEBCC),
                )
                C.write_log(cur, ctx["accdt_id"], kind, "APL" if good else "FAIL",
                            ver, pos_id=ctx.get("pos_id"), tool_ver=ctx.get("tool_ver"),
                            client_ip=_client_ip(request), username=ctx["username"], msg=msg)
            ok_cnt += 1 if good else 0
            fail_cnt += 0 if good else 1

        if not fail_cnt:
            cur.execute(
                "UPDATE SHOP_CFG_STATE SET APL_SEQ = ?, APL_DT = GETDATE(), MOD_DT = GETDATE() "
                " WHERE SHOP_ACCDT_ID = ?",
                (payload.get("cfg_seq"), ctx["accdt_id"]),
            )
        conn.commit()
        return {"ok": True, "applied": ok_cnt, "failed": fail_cnt}
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"보고 오류: {e}") from e
    finally:
        conn.close()


# ── 매장본 올리기 ────────────────────────────────────
@router.post("/upload")
def post_upload(
    payload: Dict[str, Any] = Body(...),
    ctx: dict = Depends(verify_cfg_token),
):
    """개점·마감 설정 백업. SRC_ST='SHOP' 행으로 저장한다.

    배포본(WEBCC)과 다른 행이라 서로 덮지 않는다. 이 값이 있어야 webCC 화면에서
    '매장 현재 값' 을 보여주고, 배포본을 만들 때 기준(base)으로 쓸 수 있다.

    body: {kind, fmt, data | data_b64, row_cnt?, bsn_dt?, trigger?}
    """
    kind = (payload.get("kind") or "").strip().upper()
    if kind not in UP_KINDS and kind not in COMMON_KINDS:
        raise HTTPException(status_code=400, detail=f"올릴 수 없는 종류입니다: {kind}")

    fmt = (payload.get("fmt") or C.FMT_JSON).strip()
    if fmt == C.FMT_GZIP:
        body = C.unpack(fmt, payload.get("data_b64") or "")
    else:
        body = payload.get("data")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="본문이 없습니다.")

    # 인증 등록에 본사·브랜드가 비어 있으면 매장이 올린 본문 값을 쓴다.
    # 그래야 스냅샷 참조값이 NULL 인 채로 쌓이지 않는다.
    owner = _owner_from_shop_payload(body) if kind == "SHOP" else {}
    shop = {
        "accdt_id": ctx["accdt_id"], "biz_no": ctx["biz_no"],
        "split_no": ctx["split_no"], "shop_biz_no": ctx.get("shop_biz_no"),
        "h_id": ctx.get("h_id") or owner.get("h_id") or None,
        "s_id": ctx.get("s_id") or owner.get("s_id") or None,
    }

    conn = accdt_conn()
    try:
        # 공용 종류(프린터 기종·기능 카탈로그)는 매장별이 아니라 한 벌뿐이다.
        # 기준 매장 한 곳에서 한 번 올려 씨앗을 만들고, CC 마스터가 확인 후 배포한다.
        # 손으로 수십 컬럼을 입력하지 않기 위한 경로다 (표준 템플릿과 같은 사상).
        if kind in COMMON_KINDS:
            r = C.save_common(conn, kind, body, ctx["username"],
                              memo=f'{ctx["shop_nm"]}({ctx["biz_no"]}) 에서 수신')
            conn.commit()
            return {"ok": True, "changed": r["changed"], "ver": r["ver"], "common": True}

        r = C.save_kind(conn, shop, kind, body, ctx["username"], src_st=C.SRC_SHOP)

        if r["changed"]:
            cur = conn.cursor()
            cur.execute(
                "UPDATE SHOP_CFG_SNAPSHOT SET BSN_DT = ?, POS_ID = ?, TRIGGER_KIND = ? "
                " WHERE SHOP_ACCDT_ID = ? AND BACKUP_KIND = ? AND SRC_ST = ?",
                ((payload.get("bsn_dt") or "")[:8] or None,
                 ctx.get("pos_id") or None,
                 (payload.get("trigger") or "")[:20] or None,
                 ctx["accdt_id"], kind, C.SRC_SHOP),
            )
        conn.commit()
        return {"ok": True, "changed": r["changed"], "ver": r["ver"]}
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"업로드 오류: {e}") from e
    finally:
        conn.close()


# ── 연결 확인 ────────────────────────────────────────
@router.get("/ping")
def get_ping(ctx: dict = Depends(verify_cfg_token)):
    """토큰과 연결만 확인한다. 식별자를 그대로 돌려준다."""
    return {
        "ok": True, "accdt_id": ctx["accdt_id"], "biz_no": ctx["biz_no"],
        "split_no": ctx["split_no"], "shop_nm": ctx["shop_nm"],
        "tool_ver": ctx.get("tool_ver"), "pos_id": ctx.get("pos_id"),
    }
