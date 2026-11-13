"""
sms_send_router.py  –  SMS 발송 API (/api/sms-send)  (PB w_sms_cret 발송/발송내역 포팅)

- GET  /config  : 발신번호(HEADQUARTERS.SMS_TEL_NB)·무료거부번호·SureM 활성 프리필
- POST /send    : SMS/LMS 대량 발송(80byte 자동분류, 광고 wrap, 금일제외, 예약)
- GET  /history : 발송내역(원격 suredata_log) — 비권한자는 수신번호 가운데 마스킹
- [CCSFG 2026-11-12, PB 그대로] SMS 환경등록·즐겨찾기 문자 (crm/sms_env_db.py)
  GET /env · POST /env/verify · POST /env/save · GET /forms · POST /forms/save
  발송·발송내역·설정은 로그인 계정의 SMS 환경등록(매장코드·발신번호·매장명·수신 거부 번호)을 먼저 쓴다 (PB gst_sms_env).
  환경등록이 없으면 예전 방식(cc_user SMS_ID/PW → 세션 매장). 예전 '매장계정 로그인'(/shop-login, cc_user 저장)은 PB 에 없어 없앰.

발송은 권한자(can_unmask)만. 수신번호는 팝업의 마스킹 전화를 신뢰하지 않고
cs_id 로 customer 를 서버 재조회(resolve_recipients). SureM 미설정 시 dry-run.
"""

import os
from datetime import datetime
import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from common_db import get_db
from mask_utils import mask_tel
from crm._crm_common import get_session, require_access, can_unmask, scope_shop_user
from crm.sms_send_db import (
    resolve_recipients, fetch_today_sent_phones, fetch_history,
    sms_byte_len, classify_kind, wrap_ad,
    shop_balance, shop_account, unit_cost_for, session_shop_account, verify_shop_account,
)
from crm.sms_env_db import REJECT_NB, fetch_env, fetch_forms, save_env, save_forms, send_account, stored_pw
from crm.surem_send_db import send_campaign, send_campaign_bulk, surem_enabled

router = APIRouter(prefix="/api/sms-send", tags=["SMS발송"])

# 이 건수 초과면 대량(벌크) 경로 사용. 이하는 건별 SP(수신자명·건별결과 유지). env로 조정.
SMS_BULK_THRESHOLD = int(os.getenv("WEBCC_SMS_BULK_THRESHOLD", "200"))


# ────────────────── 설정 프리필 ──────────────────

@router.get("/config")
def get_config(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, session.get('shop_id') or 'ALL')
    try:
        # WebCC 접속 ID의 매장 SMS 계정 자동 조회(cc_user SMS_ID/PW 우선 → 프론트가 발신/귀속/잔액에 자동 사용)
        shop = send_account(conn, session, h_id)
        cur = conn.cursor()
        cur.execute("SELECT ISNULL(sms_tel_nb, '') FROM headquarters WITH(NOLOCK) WHERE h_id = ?", h_id)
        row = cur.fetchone()
        return {
            "sender_tel": (row[0].strip() if row and row[0] else ""),
            "reject_nb": (shop or {}).get('reject_nb') or os.getenv("WEBCC_SUREM_REJECT_NB", ""),
            "surem_enabled": surem_enabled(),
            "can_send": can_unmask(session),
            "shop": shop,
            "env": bool(shop and shop.get('env')),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SMS 설정 조회 오류: {e}") from e


# ────────────────── 발송 ──────────────────

class SendRequest(BaseModel):
    sender_tel: str = ''
    msg: str = ''
    recipients: list = []          # [{cs_id?, cs_nm?, cs_mst_tel?}]
    ad_yn: str = 'N'
    reject_nb: str = ''
    reserve_yn: str = 'N'
    reserve_dt: str = ''           # 'YYYY-MM-DD HH:MM' (datetime-local)
    exclude_today_yn: str = 'Y'
    consent_only_yn: str = 'Y'     # 미동의 cs_id 제외(기본 Y). 수동/엑셀은 항상 허용
    sms_shop: dict = {}            # 매장계정 로그인 시 {p_id, shop_id} — 서버 재검증 후 발신/귀속 강제



def _to_reqtime(reserve_dt: str) -> str:
    """'YYYY-MM-DD HH:MM[:SS]' → 'yyyymmddHHMM'+'00'(=14자, SUREData.REQTIME char(14)). 파싱실패/과거면 ''."""
    s = (reserve_dt or '').strip().replace('T', ' ')
    dt = None
    for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%d %H:%M'):
        try:
            dt = datetime.strptime(s, fmt)
            break
        except ValueError:
            continue
    if dt is None or dt <= datetime.now():
        return ''
    return dt.strftime('%Y%m%d%H%M') + '00'   # 초는 '00' 고정(14자)


@router.post("/send")
def post_send(
    request: Request, body: SendRequest,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query('ALL'),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    if not can_unmask(session):
        raise HTTPException(status_code=403, detail="SMS 발송 권한이 없습니다.")
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)
    p_id = session.get('p_id') or h_id
    suserid = session.get('username', '')

    # 1) 검증
    body_msg = (body.msg or '').strip()
    if len(body_msg) < 10:
        raise HTTPException(status_code=400, detail="본문은 10자 이상 입력하세요.")

    # 발송 계정: SMS 환경등록(PB) → 없으면 cc_user SMS_ID/PW → 세션 매장. 발신번호/귀속(p_id, shop_id)을 서버 값으로 강제.
    #   (body.sms_shop 은 더 받지 않음 — 화면이 아무 매장 계정이나 지정할 수 있던 것을 막음)
    shop_acct = send_account(conn, session, h_id)
    if shop_acct:
        p_id, shop_id = shop_acct['p_id'], shop_acct['shop_id']

    # 발신번호: 매장계정 로그인 시 shop_tel_nb 우선, 없으면 화면 입력값
    sender = ''
    if shop_acct:
        sender = (shop_acct.get('shop_tel_nb') or '').replace('-', '').strip()
    if not sender:
        sender = (body.sender_tel or '').replace('-', '').strip()
    if len(sender) < 7:
        raise HTTPException(status_code=400, detail="발신번호를 확인하세요(7자리 이상).")
    ad = (body.ad_yn == 'Y')
    if ad and shop_acct and shop_acct.get('env'):
        body.reject_nb = shop_acct.get('reject_nb') or body.reject_nb   # PB: 환경등록의 수신 거부 번호
    if ad and not (body.reject_nb or '').strip():
        raise HTTPException(status_code=400, detail="광고 문구에는 무료거부번호가 필요합니다.")

    try:
        # 2) cs_id군 / 수동·엑셀군 분리 + cs_id군 원본 재조회(마스킹 전화 미신뢰)
        cs_ids = [str(r.get('cs_id')).strip() for r in body.recipients if r.get('cs_id')]
        manuals = [{'cs_id': '', 'cs_nm': '', 'cs_mst_tel': (r.get('cs_mst_tel') or '')}
                   for r in body.recipients if not r.get('cs_id') and r.get('cs_mst_tel')]
        resolved = resolve_recipients(conn, h_id, s_id, cs_ids) if cs_ids else []

        # 3) 동의 필터(cs_id군만). 수동/엑셀은 항상 허용
        consent_only = (body.consent_only_yn == 'Y')
        excluded_consent = 0
        cust = []
        for r in resolved:
            if consent_only and r.get('cs_sms_rcv_yn') != 'Y':
                excluded_consent += 1
                continue
            cust.append(r)

        # 4) 전화 정규화 + 중복/빈번호 제거
        seen, deduped = set(), []
        for r in (cust + manuals):
            ph = (r.get('cs_mst_tel') or '').replace('-', '').strip()
            if not ph or ph in seen:
                continue
            seen.add(ph)
            deduped.append({**r, 'cs_mst_tel': ph})

        # 5) 금일 발송번호 제외(원격 suredata_log; 미설정 시 빈 set → 무해)
        excluded_today = 0
        if body.exclude_today_yn == 'Y':
            sent_today = fetch_today_sent_phones(p_id, shop_id)
            before = len(deduped)
            deduped = [r for r in deduped if r['cs_mst_tel'] not in sent_today]
            excluded_today = before - len(deduped)

        if not deduped:
            raise HTTPException(status_code=400, detail="발송 대상이 없습니다(동의/중복/금일제외 후 0건).")

        # 6) 광고 wrap → 최종본문으로 kind 재판정(백엔드 권위)
        final_msg = wrap_ad(body_msg, body.reject_nb) if ad else body_msg
        kind = classify_kind(final_msg)

        # 6.5) 매장계정 로그인 시 예상비용 산출 + (실발송 설정 시) 잔액 사전 체크
        est_cost = None
        if shop_acct:
            est_cost = len(deduped) * (unit_cost_for(shop_acct, kind) or 0)
            avb = float(shop_acct.get('avb') or 0)
            if surem_enabled() and avb < est_cost:
                raise HTTPException(status_code=400,
                    detail=f"잔액 부족: 예상비용 {est_cost:,.0f}원 > 가용잔액 {avb:,.0f}원")

        # 7) 예약
        if body.reserve_yn == 'Y':
            reqtime = _to_reqtime(body.reserve_dt)
            if not reqtime:
                raise HTTPException(status_code=400, detail="예약 일시가 올바르지 않습니다(미래 시각만).")
            result_code = 'R'
        else:
            reqtime, result_code = '00000000000000', '0'   # 즉시발송: PB와 동일(빈값 아님 — SP가 reqtime 컬럼 기대)

        # 8) 발송. 소량=건별 SP(수신자명·건별결과 유지) / 대량(>임계)=벌크 SP(왕복 급감). 미설정 시 dry-run.
        sender_name = (shop_acct.get('shop_ab_nm') or '') if shop_acct else ''
        if len(deduped) > SMS_BULK_THRESHOLD:
            summary = send_campaign_bulk(
                conn, h_id, s_id, shop_id, p_id, suserid,
                phones=[r['cs_mst_tel'] for r in deduped], kind=kind, subject='', msg=final_msg,
                sender_tel=sender, sender_name=sender_name, reqtime=reqtime, result=result_code)
            summary['bulk'] = True
        else:
            summary = send_campaign(
                conn, h_id, s_id, shop_id, p_id, suserid,
                recipients=deduped, kind=kind, subject='', msg=final_msg,
                sender_tel=sender, sender_name=sender_name, reqtime=reqtime, result=result_code)
        summary.update({
            "kind": kind,
            "byte_len": sms_byte_len(final_msg),
            "excluded_consent": excluded_consent,
            "excluded_today": excluded_today,
            "reserved": (body.reserve_yn == 'Y'),
        })
        if shop_acct:
            summary.update({"sender_tel": sender, "estimated_cost": est_cost, "shop_avb": shop_acct.get('avb')})
        return summary
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SMS 발송 오류: {e}") from e


# ────────────────── 발송내역 ──────────────────

@router.get("/history")
def get_history_api(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query('ALL'),
    fromDate: str = Query(...), toDate: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, shop_id = scope_shop_user(session, h_id, s_id, shop_id)
    p_id = session.get('p_id') or h_id
    try:
        env = fetch_env(conn, session.get('username') or '')
        if env and env.get('sms_shop_id'):
            shop_id = env['sms_shop_id']   # PB tabpage_3: (p_id, 환경등록 매장코드)
        rows = fetch_history(p_id, shop_id, fromDate, toDate)
        # 고객 정보관리와 같은 방식: 권한자는 원본(화면이 가운데 가림, 선택 행만 전체 표시),
        # 비권한자는 서버에서 가린 값만.
        allow = can_unmask(session)
        if not allow:
            for r in rows:
                r['callphone'] = mask_tel(r.get('callphone'))
        return {"rows": rows, "surem_enabled": surem_enabled(), "can_unmask": allow}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"발송내역 조회 오류: {e}") from e


# ────────────────── 매장 SMS 잔액 (SMS_SHOP) ──────────────────

@router.get("/shop-balance")
def get_shop_balance(request: Request, h_id: str = Query(''), conn: pyodbc.Connection = Depends(get_db)):
    """지금 발송 계정(환경등록 → cc_user → 세션 매장)의 잔액 새로고침 — 다른 매장 계정은 볼 수 없다"""
    session = get_session(request)
    require_access(session)
    try:
        acct = send_account(conn, session, h_id)
        if acct is None:
            raise HTTPException(status_code=404, detail="매장 계정을 찾을 수 없습니다.")
        bal = shop_balance(acct['p_id'], acct['shop_id'])
        if bal is None:
            raise HTTPException(status_code=404, detail="매장 계정을 찾을 수 없습니다.")
        return bal
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"잔액 조회 오류: {e}") from e


# ────────────────── SMS 환경등록 · 즐겨찾기 문자 (PB w_sms_cret, crm/sms_env_db.py) ──────────────────
# 모두 로그인 계정(ccu_id) 자기 행만 읽고 쓴다 (PB: where ccu_id = sct.ccu_id)

def _ccu(request: Request):
    session = get_session(request)
    require_access(session)
    ccu_id = session.get('username') or ''
    if not ccu_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session, ccu_id


@router.get("/env")
def get_env(request: Request, conn: pyodbc.Connection = Depends(get_db)):
    _, ccu_id = _ccu(request)
    try:
        return {"env": fetch_env(conn, ccu_id), "reject_nb": REJECT_NB}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


def _verify(conn, session, ccu_id, body: dict):
    shop, sid = str(body.get('sms_shop_id') or '').strip(), str(body.get('sms_id') or '').strip()
    pw = str(body.get('sms_pw') or '')
    if not pw and shop:
        pw = stored_pw(conn, ccu_id, shop)   # 비워 두면 저장된 비밀번호
    acct = verify_shop_account(session.get('p_id') or session.get('h_id') or '', shop, sid, pw)
    return acct, pw


@router.post("/env/verify")
def post_env_verify(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    session, ccu_id = _ccu(request)
    try:
        acct, _ = _verify(conn, session, ccu_id, body)
        return {**acct, "sms_reject_nb": REJECT_NB}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"검증 오류: {e}") from e


@router.post("/env/save")
def post_env_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    session, ccu_id = _ccu(request)
    try:
        _, pw = _verify(conn, session, ccu_id, body)   # PB 는 [검증] 여부만 봄 — 서버가 다시 확인
        return save_env(conn, ccu_id, {**body, "sms_pw": pw}, session.get('username', ''))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


def _need_env(conn, ccu_id):
    env = fetch_env(conn, ccu_id)
    if not env or not env.get('sms_shop_id'):
        raise HTTPException(status_code=400, detail="SMS 환경등록을 먼저 진행하세요.")   # PB 문구
    return env


@router.get("/forms")
def get_forms(request: Request, conn: pyodbc.Connection = Depends(get_db)):
    _, ccu_id = _ccu(request)
    env = _need_env(conn, ccu_id)
    try:
        return {"rows": fetch_forms(conn, ccu_id, env['sms_shop_id'])}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/forms/save")
def post_forms_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    session, ccu_id = _ccu(request)
    env = _need_env(conn, ccu_id)
    try:
        return save_forms(conn, ccu_id, env['sms_shop_id'], env.get('shop_tel_nb') or '',
                          list(body.get('rows') or []), session.get('username', ''))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
