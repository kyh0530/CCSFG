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
)
from crm.surem_send_db import send_personalized, surem_enabled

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


def _do_send(conn, h_id, s_id, dst_id, p_id, suserid, kind, templatecode, yellowid_key):
    """미발송·동의자 발행분에 쿠폰 알림톡 발송."""
    master = _get_master(conn, h_id, s_id, dst_id)
    if not master:
        raise ValueError("쿠폰 마스터를 찾을 수 없습니다.")
    avb_to = master.get('dst_to_dt') or '2099-01-01'
    unsent = fetch_unsent(conn, h_id, s_id, dst_id)
    items = []
    for r in unsent:
        if r.get('cs_sms_rcv_yn') != 'Y' or not (r.get('cs_mst_tel') or '').strip():
            continue
        items.append({
            'cs_id': r['cs_id'], 'cs_nm': r['cs_nm'], 'cs_mst_tel': r['cs_mst_tel'],
            'ref': r['dstc_no'],
            'msg': build_coupon_msg(master, r['cs_nm'], r['dstc_no'], avb_to),
        })
    if not items:
        return {"dry_run": not surem_enabled(), "planned": 0, "sent": 0, "failed": 0,
                "reason": "미발송·동의·유효번호 대상이 없습니다.", "results": []}

    yk = yellowid_key or os.getenv("WEBCC_SUREM_YELLOWID", "")
    res = send_personalized(
        conn, h_id, s_id, 'ALL', p_id, suserid, items,
        kind=kind, templatecode=(templatecode if kind == 'T' else ''),
        yellowid_key=(yk if kind == 'T' else ''),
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
            result['send'] = _do_send(
                conn, h_id, s_id, body.dst_id,
                session.get('p_id') or h_id, session.get('username', ''),
                body.kind, body.templatecode, body.yellowid_key)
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
        return _do_send(conn, h_id, s_id, body.dst_id,
                        session.get('p_id') or h_id, session.get('username', ''),
                        body.kind, body.templatecode, body.yellowid_key)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"쿠폰 발송 오류: {e}") from e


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
