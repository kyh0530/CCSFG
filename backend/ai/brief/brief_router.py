"""AI 매출 브리핑 - FastAPI 라우터 (/api/ai-brief)

화면: mobile-frontend/src/BriefCard.jsx (대시보드 맨 위 "브리핑 듣기"), BriefMobile.jsx (브리핑 듣기·설정)
브리핑은 화면에서 날짜(오늘이면 종류)를 골라 누를 때 만든다 (/make — 한 번 만든 건 저장된 문장·음성 재생).
설정에서 체크한 시각에는 brief_push 가 "들어 보세요" 알림만 보낸다 (배치 없음, 2026-10-01).

⚠ 이 라우터는 Depends(get_db) 를 쓰지 않는다 (CLAUDE.md §2·§20 의 AI 라우터 예외).
  음성 미리듣기·CC 수동 생성은 AI·음성 호출(수 초~수십 초)이 있어 그동안 센터 DB 풀 연결을 잡지 않도록
  get_pool_conn(cc_id) 를 권한 확인 때만 짧게 쓴다. 나머지 조회도 같은 방식으로 맞췄다.

권한: 모든 요청은 ai_scope.check_scope (매장 계정은 자기 매장, 본사는 자기 브랜드, 대리점은 담당 본사).
      브리핑 켜기·미리듣기는 AI 사용 허용(인증 DB SHOP_AI_YN) 매장만. 매장 화면에는 금액(원)을 보이지 않는다.
"""
import logging
import os
import re
from datetime import timedelta, datetime
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel

from ai.brief import brief_core as core
from ai.brief import brief_db, brief_store
from ai.core import ai_scope, ai_tts
from ai.core.ai_common_db import AiDbError
from ai.core.ai_errors import AiDenied
from ai.core.ai_guard import AiJob
from ai.core.provider_openai import ProviderError
from common_db import get_pool_conn

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ai-brief", tags=["AI 매출 브리핑"])

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def _get_session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _http(e: AiDenied) -> HTTPException:
    return HTTPException(status_code=e.status_code, detail=e.message)


def _db_err(e: Exception) -> HTTPException:
    return HTTPException(status_code=503, detail=f"AI 공통 DB 를 사용할 수 없습니다. ({e})")


def _norm_shop(shop_id: str) -> str:
    return (shop_id or "").strip() or "ALL"


def _check(session: dict, cc_id: str, h_id: str, s_id: str, shop_id: str, need_ai: bool = False):
    """범위 확인(+ AI 사용 허용) → (job or None, 이름). 센터 DB 는 이 안에서만 잡는다."""
    with get_pool_conn(cc_id) as conn:
        if need_ai:
            job = AiJob(session, core.FEATURE_CD, cc_id, h_id, s_id, shop_id, client_kd="MOBILE")
            job.open(conn, allow_trial=True)        # AI 기능 사용이 꺼진 매장은 무료 체험 (SALES_BRIEF_TRIAL)
        else:
            job = None
            ai_scope.check_scope(session, h_id, s_id, shop_id, conn)
        if shop_id == "ALL":
            name = (brief_db.brand_info(conn, h_id, s_id) or {}).get("s_nm") or ""
        else:
            name = (brief_db.shop_info(conn, h_id, s_id, shop_id) or {}).get("shop_nm") or ""
    return job, name


def _allowed(session: dict, cc_id: str, h_id: str, s_id: str, shop_id: str) -> dict:
    """AI 사용 허용 여부 (꺼져 있으면 예외 없이 사유). 범위 밖이면 AiDenied 를 그대로 올린다.
    AI 기능 사용이 꺼진 매장은 무료 체험 → trial·남은 횟수·안내 (다 써도 카드는 보이게 — 체험 중 만든 건 다시 듣기)."""
    with get_pool_conn(cc_id) as conn:
        ai_scope.check_scope(session, h_id, s_id, shop_id, conn)
        job = AiJob(session, core.FEATURE_CD, cc_id, h_id, s_id, shop_id, client_kd="MOBILE")
        try:
            job.open(conn, allow_trial=True)
        except AiDenied as e:
            if e.status_code != 403:
                raise
            return {"allowed": False, "reason": e.message}
        if not job.trial:
            return {"allowed": True, "reason": ""}
        q = job.quota()
        contact = job.contact_message(conn).replace("사용하려면 ", "")
    limit, remain = int(q.get("limit") or 0), int(q.get("remain") or 0)
    msg = (f"무료 체험 중이에요. 새로 만드는 브리핑 {limit}회까지 들을 수 있고 {remain}회 남았습니다. "
           f"계속 쓰시려면 {contact}" if remain > 0 else
           f"무료 체험 {limit}회를 모두 쓰셨습니다. 계속 쓰시려면 {contact} 체험 중에 만든 브리핑은 다시 들으실 수 있습니다.")
    return {"allowed": True, "reason": "", "trial": True, "trial_limit": limit, "trial_remain": remain,
            "trial_msg": msg}


def _is_owner(session: dict, shop_id: str) -> bool:
    """브리핑 대상 본인 (청취 여부 기록용) — 매장 브리핑은 그 매장 계정, 본사 브리핑은 매장 계정이 아닌 사람."""
    ccu_st = (session.get("ccu_st") or "").strip()
    if shop_id == "ALL":
        return ccu_st not in ("S", "U")
    return ccu_st in ("S", "U") and (session.get("shop_id") or "").strip() == shop_id


def _slot_view(key: tuple) -> list:
    """설정 화면의 알림 시점 (영업 시작·중간 보고·마감 보고). 지난 날짜용 일일 보고는 알림이 없어 뺀다.
    저장한 적 없는 시점은 꺼진 것으로 보여 준다 (알림은 사용자가 체크해 저장했을 때만)."""
    own = brief_store.target_slots(key)
    out = []
    for s in brief_store.slots():
        if (s.get("use_yn") or "Y") != "Y" or s["slot_cd"] == core.DAY_SLOT:
            continue
        o = own.get(s["slot_cd"]) or {}
        out.append({"slot_cd": s["slot_cd"], "slot_nm": s["slot_nm"], "default_time": s["default_time"],
                    "use_yn": o.get("use_yn") or "N", "send_time": o.get("send_time") or s["default_time"]})
    return out


def _register_device(session: dict, usrid: str, h_id: str, s_id: str, shop_id: str,
                     endpoint: str, p256dh: str, auth: str):
    """이 휴대폰을 알림 받을 기기로 등록 (인증 DB push_subscription — 기존 알림 설정과 같은 표).
    이미 있는 기기면 키만 새로, 재고 알림 등 다른 설정은 그대로."""
    import notify_setting_db as nsd
    conn = core._auth_conn()
    try:
        cur_sub = nsd.fetch_subscription(conn, usrid, endpoint)
        if cur_sub:
            hours = (nsd.fetch_user_settings(conn, usrid) or {}).get("alert_hours") \
                or "09,10,11,12,13,14,15,16,17,18,19,20,21"
            nsd.upsert_subscription(conn, usrid, cur_sub["h_id"], cur_sub["s_id"], endpoint,
                                    p256dh or cur_sub.get("p256dh") or "", auth or cur_sub.get("auth") or "",
                                    cur_sub.get("shop_ids") or "ALL", cur_sub.get("alert_stock_yn") or "N", hours)
        else:                                 # 새 기기: 재고 알림은 끈 채로 등록
            nsd.upsert_subscription(conn, usrid, session.get("h_id") or h_id, session.get("s_id") or s_id,
                                    endpoint, p256dh or "", auth or "", session.get("shop_id") or shop_id, "N")
    finally:
        conn.close()


def _parse_date(s: str):
    try:
        return datetime.strptime((s or "")[:10], "%Y-%m-%d").date()
    except ValueError as e:
        raise HTTPException(status_code=400, detail="날짜는 YYYY-MM-DD 로 넣으세요.") from e


def _view(row: dict) -> dict:
    r = dict(row)
    r["has_audio"] = bool(r.pop("audio_url", None))
    for k in ("input_json", "err_msg"):
        r.pop(k, None)
    return r


# ── 상태 (대시보드 카드) ─────────────────────────────
@router.get("/status")
def get_status(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=본사·브랜드 브리핑)"),
):
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    shop_id = _norm_shop(shop_id)
    try:
        allow = _allowed(session, cc_id, h_id, s_id, shop_id)
        key = (cc_id, h_id, s_id, shop_id)
        tgt = brief_store.get_target(key) or {}
        c = brief_store.cfg()
        bd = core.brief_date_of(datetime.now(), c)
        days = brief_store.cfg_int(c, "HISTORY_DAYS", 7)
        rows = [_view(r) for r in brief_store.list_logs(key, bd - timedelta(days=days - 1), bd)]
        today = [r for r in rows if r["brief_date"] == bd.isoformat()]
        username = (session.get("username") or "")
        try:
            push_on = brief_store.push_on(username, key) if username else False
        except AiDbError:
            push_on = False        # 알림 표(ai_brief_push)가 없거나 못 읽어도 카드는 보이게
        # 날짜를 골라 듣기: 오늘 고를 수 있는 종류와 처음 골라 둘 종류(매장 영업 상태로)
        target = {"cc_id": cc_id, "h_id": h_id, "s_id": s_id, "shop_id": shop_id, "biz_type": tgt.get("biz_type")}
        slot_nm = {s["slot_cd"]: s["slot_nm"] for s in brief_store.slots()}
        today_cds = core.available_slots(target, True)
        today_slot = today_cds[0] if today_cds else None
        if allow["allowed"] and len(today_cds) > 1:
            with get_pool_conn(cc_id) as conn:
                sug = core.today_slot(conn, target, bd, datetime.now())
            today_slot = sug if sug in today_cds else today_cds[0]
        return {
            **allow, "is_hq": shop_id == "ALL",
            "brief_use_yn": tgt.get("brief_use_yn") or "N", "voice_cd": tgt.get("voice_cd"),
            "biz_type": tgt.get("biz_type"),
            "slots": _slot_view(key), "today": today, "latest": rows[0] if rows else None,
            "push_on": push_on,
            "today_date": bd.isoformat(), "max_past_days": brief_store.cfg_int(c, "MAX_PAST_DAYS", 30),
            "today_slots": [{"slot_cd": cd, "slot_nm": slot_nm.get(cd, cd)} for cd in today_cds],
            "today_slot": today_slot, "day_slot_nm": slot_nm.get(core.DAY_SLOT, "일일 보고"),
        }
    except AiDenied as e:
        raise _http(e) from e
    except HTTPException:
        raise
    except AiDbError as e:
        raise _db_err(e) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브리핑 상태 조회 오류: {e}") from e


@router.get("/history")
def get_history(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=본사·브랜드 브리핑)"),
    days: int = Query(7, ge=1, le=31, description="최근 며칠"),
    brief_date: str = Query("", description="이 날짜만 (YYYY-MM-DD, 비우면 최근 며칠)"),
):
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    shop_id = _norm_shop(shop_id)
    try:
        _check(session, cc_id, h_id, s_id, shop_id)
        key = (cc_id, h_id, s_id, shop_id)
        if brief_date:
            d = _parse_date(brief_date)
            rows = brief_store.list_logs(key, d, d)
        else:
            bd = core.brief_date_of(datetime.now(), brief_store.cfg())
            rows = brief_store.list_logs(key, bd - timedelta(days=days - 1), bd)
        return {"rows": [_view(r) for r in rows]}
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"지난 브리핑 조회 오류: {e}") from e


class MakeReq(BaseModel):
    h_id: str
    s_id: str
    shop_id: str = "ALL"
    brief_date: str                      # YYYY-MM-DD — 오늘 ~ MAX_PAST_DAYS 일 전
    slot_cd: Optional[str] = None        # 오늘만: MORNING(영업 시작)/LUNCH(중간 보고)/CLOSE(마감 보고). 지난 날짜는 무시(일일 보고)


_cleanup_day = {"d": None}


def _cleanup_once():
    """음성 보관 기간 정리 — 배치를 돌리지 않으므로 하루 한 번 /make 뒤에 (응답 뒤 BackgroundTasks)."""
    d = datetime.now().date()
    if _cleanup_day["d"] == d:
        return
    _cleanup_day["d"] = d
    try:
        core.cleanup_audio()
    except Exception:
        pass


@router.post("/make")
def post_make(request: Request, req: MakeReq, background: BackgroundTasks):
    """고른 날짜(와 오늘이면 종류)의 브리핑 — 저장된 게 있으면 그대로, 없으면 지금 만든다 (AI·음성 10~30초).
    배치·알림 대신 화면에서 그때그때 만드는 방식 (2026-10-01 사용자). 비용은 그 매장 AI 사용 한도에서 빠진다.
    AI 호출 동안 센터 DB 연결을 잡지 않는다 (run_brief 가 집계 때만 짧게 쓴다)."""
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    shop_id = _norm_shop(req.shop_id)
    c = brief_store.cfg()
    now = datetime.now()
    today = core.brief_date_of(now, c)
    d = _parse_date(req.brief_date)
    max_past = brief_store.cfg_int(c, "MAX_PAST_DAYS", 30)
    if d > today:
        raise HTTPException(status_code=400, detail="오늘까지만 들을 수 있습니다.")
    if d < today - timedelta(days=max_past):
        raise HTTPException(status_code=400, detail=f"최근 {max_past}일까지만 들을 수 있습니다.")
    try:
        job, _nm = _check(session, cc_id, req.h_id, req.s_id, shop_id, need_ai=True)
        key = (cc_id, req.h_id, req.s_id, shop_id)
        target = brief_store.get_target(key) or {"cc_id": cc_id, "h_id": req.h_id, "s_id": req.s_id,
                                                 "shop_id": shop_id, "target_kd": "H" if shop_id == "ALL" else "S"}
        is_today = d == today
        slots_ok = core.available_slots(target, is_today)
        if is_today:
            slot_cd = req.slot_cd if req.slot_cd in core.TODAY_SLOTS else None
            if not slot_cd:
                with get_pool_conn(cc_id) as conn:
                    slot_cd = core.today_slot(conn, target, d, now)
        else:
            slot_cd = core.DAY_SLOT
        if slot_cd not in slots_ok:
            raise HTTPException(status_code=400, detail="이 종류는 만들 수 있는 내용이 없습니다.")
        # 중간 보고는 설정한 시각(없으면 기본 14:30) 전에는 만들지 않는다 — 일찍 만든 걸 다시 들으면 같은 내용이라
        # (2026-10-01 사용자). 그 전에는 영업 시작 브리핑을 듣게 안내
        if is_today and slot_cd == "LUNCH":
            open_dt = core.slot_open_dt(target, "LUNCH", d, c)
            if open_dt and now < open_dt:
                return {**_notice_reply("NOT_YET", slot_cd),
                        "message": f"중간 보고는 {core.time_txt(open_dt)}부터 들으실 수 있어요. 그 전에는 영업 시작 "
                                   f"브리핑을 들어 보세요. (시각은 설정 탭 '브리핑 알림'에서 바꿀 수 있습니다)"}
        # 마감 보고를 마감 전에 누르면 만들지 않고 안내 (2026-10-01 사용자 — 지금까지는 중간 보고로)
        if is_today and slot_cd == "CLOSE" and shop_id != "ALL":
            with get_pool_conn(cc_id) as conn:
                state = brief_db.close_state(conn, req.h_id, req.s_id, shop_id, d.strftime("%Y-%m-%d"))
            if state != "CLOSED":
                return _notice_reply("NOT_CLOSED", slot_cd)
        res = core.make_brief(target, slot_cd, d, now)
        background.add_task(_cleanup_once)
        st = res.get("status")
        if st == "BUSY":
            return _notice_reply("BUSY", slot_cd)
        if st == "TRIAL_END":                        # 무료 체험을 다 씀 — 새로 만들지 않고 대리점 안내
            with get_pool_conn(cc_id) as conn:
                contact = job.contact_message(conn).replace("사용하려면 ", "")
            q = job.quota()
            return {**_notice_reply("TRIAL_END", slot_cd), "trial": True, "trial_remain": 0,
                    "message": f"무료 체험 {q.get('limit')}회를 모두 쓰셨습니다. 계속 쓰시려면 {contact}"}
        if st == "DENIED":
            raise HTTPException(status_code=403, detail=res.get("reason") or "AI 기능을 쓸 수 없는 매장입니다.")
        if st != "OK" or not res.get("row"):
            log.warning("브리핑 만들기 실패 %s %s %s: %s", key, d, slot_cd, res.get("reason"))
            return _notice_reply("AI_FAIL", slot_cd)
        row = res["row"]
        out = _view(row)
        # 브리핑 대신(또는 글과 함께) 들려줄 안내 음성 — notice 코드로 화면이 /notice 를 재생
        if row["gen_st"] == "N":
            out["notice"] = "NO_LIVE" if slot_cd == "LUNCH" else "NO_SALES"
            out["message"] = core.NOTICES[out["notice"]]
        elif row["gen_st"] == "Q":
            out["notice"] = "QUOTA"
            out["message"] = core.NOTICES["QUOTA"]
        elif not out["has_audio"]:
            out["notice"] = "VOICE_FAIL"
            out["message"] = f"음성을 만들지 못해 글로만 보여 드립니다. {res.get('voice_msg') or ''}".strip()
        if out["has_audio"]:
            background.add_task(core.ensure_notices, target)   # 음성이 되는 지금 안내 음성도 미리
        resp = {"brief": out, "slot_cd": slot_cd}
        if job is not None and job.trial:                      # 무료 체험 남은 횟수 (화면 표시 갱신용)
            resp.update(trial=True, trial_remain=int(job.quota().get("remain") or 0))
        return resp
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브리핑 만들기 오류: {e}") from e


def _notice_reply(code: str, slot_cd: str) -> dict:
    """브리핑 없이 안내만 (마감 전·만드는 중·AI 연결 실패) — 오류 대신 200 으로 보내 화면이 안내 음성을 튼다."""
    return {"brief": None, "slot_cd": slot_cd, "notice": code, "message": core.NOTICES[code]}


@router.get("/notice")
def get_notice(
    request: Request,
    code: str = Query(..., description="안내 코드 (NO_SALES·NO_LIVE·NOT_CLOSED·AI_FAIL·BUSY·VOICE_FAIL·QUOTA)"),
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
):
    """안내 음성 — 이 대상 목소리로 미리 만들어 둔 공통 파일 (재생은 무료). 없으면 지금 만들어 보고,
    그래도 안 되면 404 (화면은 글만 보여 준다)."""
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    code = (code or "").strip().upper()
    if code not in core.NOTICES:
        raise HTTPException(status_code=404, detail="모르는 안내입니다.")
    shop_id = _norm_shop(shop_id)
    try:
        _check(session, cc_id, h_id, s_id, shop_id)
        key = (cc_id, h_id, s_id, shop_id)
        target = brief_store.get_target(key) or {"cc_id": cc_id, "h_id": h_id, "s_id": s_id, "shop_id": shop_id}
        model_id, voice = core.notice_voice(target)
        path = core.notice_path(model_id, voice, code)
        if not os.path.exists(path):
            job, _nm = _check(session, cc_id, h_id, s_id, shop_id, need_ai=True)
            path = core.notice_audio(model_id, voice, code, job)
        return FileResponse(path, media_type="audio/mpeg", headers={"Cache-Control": "private, no-cache"})
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except ProviderError as e:
        log.warning("안내 음성 없음 %s %s: %s", code, shop_id, e)
        raise HTTPException(status_code=404, detail="안내 음성이 없습니다.") from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"안내 음성 오류: {e}") from e


def _load_log(session: dict, brief_id: int) -> dict:
    row = brief_store.get_log_by_id(brief_id)
    if not row:
        raise HTTPException(status_code=404, detail="브리핑이 없습니다.")
    cc_id = ai_scope.resolve_center(session)
    if row["cc_id"] != cc_id and not ai_scope.is_cc_master(session):
        raise HTTPException(status_code=403, detail="이 브리핑을 볼 권한이 없습니다.")
    _check(session, row["cc_id"], row["h_id"], row["s_id"], row["shop_id"])
    return row


@router.get("/audio")
def get_audio(request: Request, brief_id: int = Query(..., description="브리핑 ID")):
    """저장된 음성 파일 (재생은 이 파일로만 — 다시 들어도 음성 합성 비용 없음)."""
    session = _get_session(request)
    try:
        row = _load_log(session, brief_id)
        if not row.get("audio_url"):
            raise HTTPException(status_code=404, detail="음성이 없습니다 (보관 기간이 지났거나 만들지 못함).")
        path = core.audio_abs(row["audio_url"])
        if not os.path.exists(path):
            raise HTTPException(status_code=404, detail="음성 파일을 찾을 수 없습니다.")
        # no-cache: 휴대폰이 저장본을 쓰되 매번 서버에 바뀌었는지 묻는다 (안 바뀌면 304 로 전송 없음).
        # 중간·마감 보고는 같은 brief_id 로 다시 만들어 같은 주소라, 하루 캐시면 예전 음성이 나왔다.
        return FileResponse(path, media_type="audio/mpeg", headers={"Cache-Control": "private, no-cache"})
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"음성 조회 오류: {e}") from e


class BriefIdReq(BaseModel):
    brief_id: int
    feedback_st: Optional[str] = None     # G=도움됐어요 / B=별로예요
    message: Optional[str] = None         # 평가와 함께 남기는 선택 메시지 (300자)


@router.post("/play")
def post_play(request: Request, req: BriefIdReq):
    session = _get_session(request)
    try:
        row = _load_log(session, req.brief_id)
        brief_store.mark_play(req.brief_id, _is_owner(session, row["shop_id"]))
        return {"ok": True}
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"청취 기록 오류: {e}") from e


@router.post("/feedback")
def post_feedback(request: Request, req: BriefIdReq):
    session = _get_session(request)
    if req.feedback_st not in ("G", "B"):
        raise HTTPException(status_code=400, detail="평가는 G(도움됐어요) 또는 B(별로예요)입니다.")
    msg = (req.message or "").strip()
    if len(msg) > 300:
        raise HTTPException(status_code=400, detail="메시지는 300자까지 남길 수 있습니다.")
    try:
        row = _load_log(session, req.brief_id)
        usrid = session.get("username") or ""
        brief_store.set_feedback(req.brief_id, req.feedback_st, usrid)       # 브리핑 행 (화면 표시용 마지막 평가)
        try:                                                                  # 사람마다 평가·메시지 (AI 관리에서 모아 봄)
            brief_store.save_feedback(row, usrid, (session.get("ccu_st") or "").strip(), req.feedback_st, msg)
        except AiDbError as e:
            log.warning("브리핑 평가 메시지 저장 실패 (ai_brief_feedback 없음? ai_brief_trial_feedback.sql): %s", e)
            if msg:
                raise
        return {"ok": True}
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"평가 저장 오류: {e}") from e


# ── 설정 ─────────────────────────────────────────────
@router.get("/meta")
def get_meta(request: Request):
    """설정 화면 선택지: 업종·목소리·시점."""
    _get_session(request)
    try:
        c = brief_store.cfg()
        model_id = str(c.get("TTS_MODEL_ID") or "tts-1")
        tts_ready, tts_reason = ai_tts.readiness(model_id)
        return {"biz_types": brief_store.biz_types(), "voices": ai_tts.voices_of(model_id),
                "tts_ready": tts_ready, "tts_reason": tts_reason,   # 음성 합성 준비 (안 됐으면 브리핑은 글로만)
                "default_voice": ai_tts.pick_voice(model_id, c.get("TTS_DEFAULT_VOICE") or ""),
                "slots": [{"slot_cd": s["slot_cd"], "slot_nm": s["slot_nm"], "default_time": s["default_time"]}
                          for s in brief_store.slots() if (s.get("use_yn") or "Y") == "Y"]}
    except AiDbError as e:
        raise _db_err(e) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"설정 정보 조회 오류: {e}") from e


class SlotIn(BaseModel):
    slot_cd: str
    use_yn: str = "Y"
    send_time: Optional[str] = None


class SettingsReq(BaseModel):
    h_id: str
    s_id: str
    shop_id: str = "ALL"
    brief_use_yn: Optional[str] = None
    voice_cd: Optional[str] = None
    biz_type: Optional[str] = None
    slots: Optional[List[SlotIn]] = None
    endpoint: Optional[str] = None       # 이 휴대폰 알림 구독 (시점을 하나라도 체크했을 때)
    p256dh: Optional[str] = None
    auth: Optional[str] = None


@router.post("/settings")
def post_settings(request: Request, req: SettingsReq, background: BackgroundTasks):
    """목소리·업종·알림 시점 저장. 시점을 하나라도 체크하면 그 시각에 알림을 보낸다
    (brief_use_yn='Y' + 이 사용자를 알림 받는 사람으로, 기기 정보가 오면 기기 등록). 모두 끄면 알림도 끈다.
    ('브리핑 도착 알림' 따로 켜는 칸은 2026-10-01 사용자 요청으로 없앴다)"""
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    shop_id = _norm_shop(req.shop_id)
    key = (cc_id, req.h_id, req.s_id, shop_id)
    usrid = (session.get("username") or "")[:30]
    try:
        any_on = any(s.use_yn != "N" for s in (req.slots or []))
        _job, name = _check(session, cc_id, req.h_id, req.s_id, shop_id, need_ai=any_on)
        fields = {}
        if req.slots is not None:
            fields["brief_use_yn"] = "Y" if any_on else "N"
        elif req.brief_use_yn in ("Y", "N"):
            fields["brief_use_yn"] = req.brief_use_yn
        if req.voice_cd is not None:
            model_id = str(brief_store.cfg().get("TTS_MODEL_ID") or "tts-1")
            voices = [v["voice_cd"] for v in ai_tts.voices_of(model_id)]
            if req.voice_cd and voices and req.voice_cd not in voices:
                raise HTTPException(status_code=400, detail="고를 수 없는 목소리입니다.")
            fields["voice_cd"] = req.voice_cd or None
        if req.biz_type is not None:
            codes = [b["biz_type"] for b in brief_store.biz_types()]
            if req.biz_type and req.biz_type not in codes:
                raise HTTPException(status_code=400, detail="없는 업종입니다.")
            fields["biz_type"] = req.biz_type or None
        rows = []
        slot_cds = {s["slot_cd"] for s in brief_store.slots()}
        for s in req.slots or []:
            if s.slot_cd not in slot_cds:
                raise HTTPException(status_code=400, detail=f"없는 시점입니다: {s.slot_cd}")
            if s.send_time and not _TIME_RE.match(s.send_time):
                raise HTTPException(status_code=400, detail="수신 시각은 HH:MM 으로 넣으세요.")
            rows.append({"slot_cd": s.slot_cd, "use_yn": "N" if s.use_yn == "N" else "Y",
                         "send_time": s.send_time or None})
        brief_store.save_target(key, "H" if shop_id == "ALL" else "S", name, fields, usrid)
        if rows:
            brief_store.save_target_slots(key, rows, usrid)
        device = False
        if req.slots is not None and usrid:
            if any_on and req.endpoint:
                _register_device(session, usrid, req.h_id, req.s_id, shop_id, req.endpoint, req.p256dh, req.auth)
                device = True
            brief_store.save_push(usrid, key, "Y" if any_on else "N")
        if req.voice_cd:                             # 고른 목소리의 안내 음성을 미리 (없는 것만)
            background.add_task(core.ensure_notices, {"cc_id": cc_id, "h_id": req.h_id, "s_id": req.s_id,
                                                      "shop_id": shop_id, "voice_cd": req.voice_cd})
        return {"ok": True, "push": any_on, "device": device}
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브리핑 설정 저장 오류: {e}") from e


@router.get("/voice-preview")
def get_voice_preview(
    request: Request,
    background: BackgroundTasks,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    voice_cd: str = Query("", description="목소리"),
):
    """목소리 미리듣기 — 목소리마다 한 번 만들어 파일로 두고 다시 쓴다 (처음 1회만 요금)."""
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    try:
        job, _nm = _check(session, cc_id, h_id, s_id, _norm_shop(shop_id), need_ai=True)
        model_id = str(brief_store.cfg().get("TTS_MODEL_ID") or "tts-1")
        path = core.preview_audio(model_id, voice_cd, job)
        background.add_task(core.ensure_notices, {"cc_id": cc_id, "h_id": h_id, "s_id": s_id,
                                                  "shop_id": _norm_shop(shop_id), "voice_cd": voice_cd})
        return FileResponse(path, media_type="audio/mpeg", headers={"Cache-Control": "private, max-age=604800"},
                            background=background)
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except ProviderError as e:
        log.warning("목소리 미리듣기 실패 %s %s: %s", cc_id, voice_cd, e)     # 원문은 서버 기록에만
        raise HTTPException(status_code=502, detail=ai_tts.user_message(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"미리듣기 오류: {e}") from e


# ── 본사: 브리핑을 켠 매장 ───────────────────────────
@router.get("/shops")
def get_shops(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
):
    session = _get_session(request)
    cc_id = ai_scope.resolve_center(session)
    try:
        _check(session, cc_id, h_id, s_id, "ALL")
        return {"rows": brief_store.list_brand_targets(cc_id, h_id, s_id)}
    except AiDenied as e:
        raise _http(e) from e
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


# ── CC 마스터: 지금 바로 만들기 (시범 운영 확인용) ────
class RunReq(BaseModel):
    h_id: str
    s_id: str
    shop_id: str = "ALL"
    slot_cd: str = "MORNING"
    push: bool = False


@router.post("/run")
def post_run(request: Request, req: RunReq):
    """오늘 이 시점 브리핑을 지금 다시 만든다 (이미 있으면 덮어씀). 비용은 그 매장 통장에서 빠진다."""
    session = _get_session(request)
    if not ai_scope.is_cc_master(session):
        raise HTTPException(status_code=403, detail="CC 마스터만 실행할 수 있습니다.")
    cc_id = ai_scope.resolve_center(session)
    shop_id = _norm_shop(req.shop_id)
    try:
        key = (cc_id, req.h_id, req.s_id, shop_id)
        tgt = brief_store.get_target(key) or {"cc_id": cc_id, "h_id": req.h_id, "s_id": req.s_id,
                                              "shop_id": shop_id}
        res = core.run_brief(tgt, req.slot_cd, force=True)
        if res.get("status") == "OK" and req.push:
            row = brief_store.get_log_by_id(res["brief_id"])
            res["push_cnt"] = core.push_brief(tgt, row)
        return res
    except AiDbError as e:
        raise _db_err(e) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브리핑 생성 오류: {e}") from e
