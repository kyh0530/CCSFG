"""
customer_coupon_router.py  –  고객 쿠폰 API (/api/customer-coupon)

- GET  /master-list : 쿠폰 마스터 목록(+발급/사용 건수)
- POST /master-save : 쿠폰 마스터 저장(discount, _DCPN)
- POST /issue       : 고객 발행(세그먼트/수동/엑셀 → discount_coupon INSERT, 선택 발송)
- POST /send        : 발행분 알림톡 발송(미발송·동의자만)
- GET  /issued      : 사용현황 + KPI

발행/발송은 권한자(can_unmask)만. 목록 PII 마스킹. 발송은 SureM 미설정 시 dry-run.
"""

import os
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from common_db import get_db
from mask_utils import mask_name, mask_tel
from crm._crm_common import get_session, require_access, can_unmask, scope_shop_user
from crm.marketing_campaign_db import fetch_segment, fetch_filter_customers
from crm.customer_coupon_db import (
    fetch_coupon_masters, save_coupon_master, issue_coupons,
    fetch_unsent, mark_kakao_sent, fetch_issued, _get_master, build_coupon_msg,
    fetch_coupon_shop_list, fetch_coupon_shop_map, fetch_unsent_list,
)
from crm.surem_send_db import send_personalized, surem_enabled
from crm.sms_send_db import shop_account, classify_kind
from crm.sms_env_db import send_account   # SMS 환경등록 → 예전 방식 (2026-11-13 사용자 결정)

router = APIRouter(prefix="/api/customer-coupon", tags=["고객쿠폰"])


# ────────────────── 쿠폰 마스터 ──────────────────

@router.get("/master-list")
def get_master_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    use_yn: str = Query("ALL", description="ALL=전체 / Y=사용 / N=미사용"),
    fm_dt: str = Query("", description="쿠폰 유효기간 시작(겹침 필터)"),
    to_dt: str = Query("", description="쿠폰 유효기간 종료(겹침 필터)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    try:
        return {"rows": fetch_coupon_masters(conn, h_id, s_id, use_yn, fm_dt, to_dt)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"쿠폰 마스터 조회 오류: {e}") from e


class MasterSaveRequest(BaseModel):
    rows: list = []


@router.post("/master-save")
def post_master_save(
    request: Request, body: MasterSaveRequest,
    h_id: str = Query(...), s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    if not can_unmask(session):
        raise HTTPException(status_code=403, detail="쿠폰 마스터 저장 권한이 없습니다.")
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_coupon_master(conn, body.rows, session.get("username", ""), h_id, s_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"쿠폰 마스터 저장 오류: {e}") from e


# ────────────────── 적용 매장 (discount_shop) ──────────────────

@router.get("/shop-list")
def get_shop_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    b_id: str = Query("", description="지사 ID(선택)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """적용 매장 선택 패널용 매장 목록."""
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    try:
        return fetch_coupon_shop_list(conn, h_id, s_id, b_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


@router.get("/shop-map")
def get_shop_map(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """쿠폰-매장 매핑(discount_shop) 전체 목록(live_yn='Y')."""
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    try:
        return fetch_coupon_shop_map(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 매핑 조회 오류: {e}") from e


# ────────────────── 세그먼트 미리보기 ──────────────────

@router.get("/segment-preview")
def get_segment_preview(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    segment: str = Query(...),
    range_: str = Query("month", alias="range"),
    days: int = Query(90), warn_days: int = Query(30),
    vip_top: int = Query(300), min_amt: int = Query(0), min_vst: int = Query(0),
    csmr_id: str = Query(""), fm_dt: str = Query(""), to_dt: str = Query(""),
    unmask: str = Query("N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """세그먼트 대상 미리보기(모든 매장=ALL). PII 마스킹."""
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    do_unmask = (unmask == "Y") and can_unmask(session)
    opts = {'range': range_, 'days': days, 'warn_days': warn_days, 'vip_top': vip_top,
            'min_amt': min_amt, 'min_vst': min_vst, 'csmr_id': csmr_id,
            'fm_dt': fm_dt, 'to_dt': to_dt}
    try:
        res = fetch_segment(conn, h_id, s_id, 'ALL', segment, opts)
        if not do_unmask:
            for r in res['rows']:
                r['cs_nm'] = mask_name(r.get('cs_nm'))
                r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        res['can_unmask'] = can_unmask(session)
        res['surem_enabled'] = surem_enabled()
        return res
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세그먼트 조회 오류: {e}") from e


@router.get("/filter-preview")
def get_filter_preview(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    kw_nm: str = Query(""), kw_tel: str = Query(""), status: str = Query("A"),
    csmr_id: str = Query(""),
    bir_fm: str = Query(""), bir_to: str = Query(""),
    anr_fm: str = Query(""), anr_to: str = Query(""),
    join_fm: str = Query(""), join_to: str = Query(""),
    vst_fm: str = Query(""), vst_to: str = Query(""),
    amt_fm: str = Query(""), amt_to: str = Query(""),
    cnt_fm: str = Query(""), cnt_to: str = Query(""),
    pnt_fm: str = Query(""), pnt_to: str = Query(""),
    consent_only: str = Query("N"),
    unmask: str = Query("N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """복합 조건(PB w_customer_select_pop) 고객 미리보기(전 매장 ALL). PII 마스킹."""
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    do_unmask = (unmask == "Y") and can_unmask(session)
    opts = {
        'kw_nm': kw_nm, 'kw_tel': kw_tel, 'status': status, 'csmr_id': csmr_id,
        'bir_fm': bir_fm, 'bir_to': bir_to, 'anr_fm': anr_fm, 'anr_to': anr_to,
        'join_fm': join_fm, 'join_to': join_to, 'vst_fm': vst_fm, 'vst_to': vst_to,
        'amt_fm': amt_fm, 'amt_to': amt_to, 'cnt_fm': cnt_fm, 'cnt_to': cnt_to,
        'pnt_fm': pnt_fm, 'pnt_to': pnt_to, 'consent_only': (consent_only == 'Y'),
    }
    try:
        res = fetch_filter_customers(conn, h_id, s_id, 'ALL', opts)
        if not do_unmask:
            for r in res['rows']:
                r['cs_nm'] = mask_name(r.get('cs_nm'))
                r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        res['can_unmask'] = can_unmask(session)
        res['surem_enabled'] = surem_enabled()
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조건검색 오류: {e}") from e


# ────────────────── 발행 / 발송 ──────────────────

class IssueRequest(BaseModel):
    dst_id: str
    source: str = 'manual'        # manual / segment / excel
    cs_ids: list = []
    segment: str = ''
    opts: dict = {}
    send: bool = False            # 발행 직후 알림톡까지
    kind: str = 'T'               # T=알림톡 / S=SMS
    templatecode: str = 'CS_BASE_COUPON'
    yellowid_key: str = ''


def _resolve_cs_ids(conn, h_id, s_id, body: IssueRequest) -> list:
    if body.source == 'filter':
        res = fetch_filter_customers(conn, h_id, s_id, 'ALL', body.opts or {})
        return [r['cs_id'] for r in res['rows']]
    if body.source == 'segment':
        if not body.segment:
            raise ValueError("세그먼트를 선택하세요.")
        seg = fetch_segment(conn, h_id, s_id, 'ALL', body.segment, body.opts)
        return [r['cs_id'] for r in seg['rows']]
    # manual / excel : 클라이언트가 보낸 cs_id 목록
    return [str(x).strip() for x in (body.cs_ids or []) if str(x).strip()]


def _acct_shop_nm(acct) -> str:
    """발송 SMS 계정의 매장명(약칭 우선). 문자 상단 발신자 표기용."""
    if not acct:
        return ''
    return (acct.get('shop_ab_nm') or acct.get('shop_nm') or '').strip()


def _acct_sender(acct) -> str:
    """SMS 환경등록 계정이면 그 발신번호 (PB gst_sms_env.shop_tel_nb). 예전 방식 계정은 '' → 예전처럼 surem 기본 발신번호"""
    if not acct or not acct.get('env'):
        return ''
    return (acct.get('shop_tel_nb') or '').replace('-', '').strip()


def _do_send(conn, h_id, s_id, dst_id, p_id, shop_id, suserid, kind, templatecode,
             yellowid_key, shop_nm='', sender_tel=''):
    """미발송·동의자 발행분에 쿠폰 발송. shop_id = WebCC 접속 ID의 매장 → SMS 계정 SMS_SHOP(p_id, shop_id) 사용.
    shop_nm: 문자(SMS/LMS) 본문 상단에 [매장명] 발신자 표기(알림톡은 템플릿 고정이라 미적용)."""
    master = _get_master(conn, h_id, s_id, dst_id)
    if not master:
        raise ValueError("쿠폰 마스터를 찾을 수 없습니다.")
    avb_to = master.get('dst_to_dt') or '2099-01-01'
    unsent = fetch_unsent(conn, h_id, s_id, dst_id)
    items = []
    for r in unsent:
        if r.get('cs_sms_rcv_yn') != 'Y' or not (r.get('cs_mst_tel') or '').strip():
            continue
        msg = build_coupon_msg(master, r['cs_nm'], r['dstc_no'], avb_to)
        if kind != 'T' and shop_nm:   # 문자(SMS/LMS): 상단에 매장명(발신자) 표기
            msg = f"[{shop_nm}]\n{msg}"
        item = {
            'cs_id': r['cs_id'], 'cs_nm': r['cs_nm'], 'cs_mst_tel': r['cs_mst_tel'],
            'ref': r['dstc_no'], 'msg': msg,
        }
        if kind != 'T':          # 문자(SMS) 선택 시 본문 길이로 SMS(S)/LMS(M) 자동 분류
            item['kind'] = classify_kind(msg)
        items.append(item)
    if not items:
        return {"dry_run": not surem_enabled(), "planned": 0, "sent": 0, "failed": 0,
                "reason": "미발송·동의·유효번호 대상이 없습니다.", "results": []}

    yk = yellowid_key or os.getenv("WEBCC_SUREM_YELLOWID", "")
    res = send_personalized(
        conn, h_id, s_id, shop_id, p_id, suserid, items,
        kind=kind, templatecode=(templatecode if kind == 'T' else ''),
        yellowid_key=(yk if kind == 'T' else ''),
        sender_tel=sender_tel,   # SMS 환경등록의 발신번호 (없으면 surem 기본값)
    )
    if not res.get('dry_run'):
        ok_codes = [x['ref'] for x in res.get('results', []) if x.get('ok') and x.get('ref')]
        mark_kakao_sent(conn, h_id, s_id, dst_id, ok_codes)
    return res


@router.post("/issue")
def post_issue(
    request: Request, body: IssueRequest,
    h_id: str = Query(...), s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    if not can_unmask(session):
        raise HTTPException(status_code=403, detail="쿠폰 발행 권한이 없습니다.")
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    if not body.dst_id:
        raise HTTPException(status_code=400, detail="쿠폰을 선택하세요.")
    try:
        cs_ids = _resolve_cs_ids(conn, h_id, s_id, body)
        if not cs_ids:
            raise HTTPException(status_code=400, detail="발행 대상 고객이 없습니다.")
        result = issue_coupons(conn, h_id, s_id, body.dst_id, cs_ids,
                               session.get("username", ""), info=body.source)
        if body.send:
            acct = send_account(conn, session, h_id)   # SMS 환경등록 → cc_user SMS_ID/PW → 발송 매장 계정
            result['send'] = _do_send(
                conn, h_id, s_id, body.dst_id,
                (acct['p_id'] if acct else (session.get('p_id') or h_id)),
                (acct['shop_id'] if acct else (session.get('shop_id') or '')),
                session.get('username', ''),
                body.kind, body.templatecode, body.yellowid_key,
                shop_nm=_acct_shop_nm(acct), sender_tel=_acct_sender(acct))
        return result
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"쿠폰 발행 오류: {e}") from e


class SendRequest(BaseModel):
    dst_id: str
    kind: str = 'T'
    templatecode: str = 'CS_BASE_COUPON'
    yellowid_key: str = ''


@router.post("/send")
def post_send(
    request: Request, body: SendRequest,
    h_id: str = Query(...), s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    if not can_unmask(session):
        raise HTTPException(status_code=403, detail="쿠폰 발송 권한이 없습니다.")
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    if not body.dst_id:
        raise HTTPException(status_code=400, detail="쿠폰을 선택하세요.")
    try:
        acct = send_account(conn, session, h_id)   # SMS 환경등록 → cc_user SMS_ID/PW → 발송 매장 계정
        return _do_send(conn, h_id, s_id, body.dst_id,
                        (acct['p_id'] if acct else (session.get('p_id') or h_id)),
                        (acct['shop_id'] if acct else (session.get('shop_id') or '')),
                        session.get('username', ''),
                        body.kind, body.templatecode, body.yellowid_key,
                        shop_nm=_acct_shop_nm(acct), sender_tel=_acct_sender(acct))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"쿠폰 발송 오류: {e}") from e


@router.get("/unsent-list")
def get_unsent_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    dst_id: str = Query(..., description="쿠폰 ID"),
    unmask: str = Query("N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """재발송 대상 미리보기 목록 + 요약(미발송/발송가능 수). PII 마스킹."""
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    if not dst_id:
        raise HTTPException(status_code=400, detail="쿠폰을 선택하세요.")
    do_unmask = (unmask == "Y") and can_unmask(session)
    try:
        rows = fetch_unsent_list(conn, h_id, s_id, dst_id)
        if not do_unmask:
            for r in rows:
                r['cs_nm'] = mask_name(r.get('cs_nm'))
                r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        sendable = sum(1 for r in rows if r.get('sendable') == 'Y')
        return {'rows': rows, 'unsent': len(rows), 'sendable': sendable,
                'can_unmask': can_unmask(session), 'surem_enabled': surem_enabled()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"미발송 대상 조회 오류: {e}") from e


@router.get("/send-rate")
def get_send_rate(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """쿠폰 발송 비용 안내용: 매장 SMS 계정(p_id, 'ALL')의 단가·잔액.
    SureM 미설정/계정없음이면 값 null → 프론트는 비용 대략만 표시."""
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, session.get('shop_id') or 'ALL')
    try:
        acct = send_account(conn, session, h_id)   # SMS 환경등록 → cc_user SMS_ID/PW → 매장 SMS 계정
        return {
            "surem_enabled": surem_enabled(),
            "has_account": acct is not None,
            "kakao_uc": (acct.get('s_kakao_uc') if acct else None),
            "sms_uc": (acct.get('s_sms_uc') if acct else None),
            "lms_uc": (acct.get('s_lms_uc') if acct else None),
            "avb": (acct.get('avb') if acct else None),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"발송단가 조회 오류: {e}") from e


# ────────────────── 사용현황 ──────────────────

@router.get("/issued")
def get_issued(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    dst_id: str = Query("", description="빈값=전체 쿠폰"),
    use_filter: str = Query("ALL", description="ALL/Y/N"),
    fm_dt: str = Query("", description="발행일 시작"),
    to_dt: str = Query("", description="발행일 종료"),
    unmask: str = Query("N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    require_access(session)
    h_id, s_id, _ = scope_shop_user(session, h_id, s_id, 'ALL')
    do_unmask = (unmask == "Y") and can_unmask(session)
    try:
        result = fetch_issued(conn, h_id, s_id, dst_id, use_filter, fm_dt, to_dt)
        if not do_unmask:
            for r in result['rows']:
                r['cs_nm'] = mask_name(r.get('cs_nm'))
                r['cs_mst_tel'] = mask_tel(r.get('cs_mst_tel'))
        result['can_unmask'] = can_unmask(session)
        result['surem_enabled'] = surem_enabled()
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"쿠폰 사용현황 조회 오류: {e}") from e
