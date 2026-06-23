"""
surem_send_db.py  –  SureM(슈어엠) 문자/알림톡 발송 어댑터

PB와 동일 발송사(SureM). PB는 별도 SMS 연결(SQLCA_SMS)에서
저장프로시저 dbo.SP_SMS_SEND_SUREM_CC 를 호출한다(uo_sms.sru of_send_sms_surem).
백엔드도 동일 SP를 정상 경로로 호출한다(=애플리케이션 정상 데이터 경로).

⚠ 실발송은 비용/외부 발송사 동작이므로 **환경변수로 게이트**:
  · WEBCC_SUREM_ENABLED   = 'Y' 이어야 실제 발송 (기본 N → dry-run)
  · WEBCC_SMS_DB_CONN_STR = SureM SP가 있는 SMS DB 연결문자열 (PB의 SQLCA_SMS)
  · WEBCC_SUREM_SENDER_TEL= 발신번호(사전 등록번호). 없으면 발송 차단(dry-run)
설정 전에는 항상 dry-run(미발송, 계획 건수만 반환)으로 동작 → 안전.

SP 파라미터(21 입력 + 2 출력, uo_sms.sru:454-477):
  p_id, shop_id, shop_ab_nm, shop_tel_nb(발신), callname, callphone(수신),
  subject, smf_msg, reqtime, result, kind(S/L/M/T), biztype, yellowid_key,
  templatecode, resend, button_name, button_url, retext, image_url, suserid,
  input_dt, @ret_no OUTPUT, @ret_msg OUTPUT
"""

import os
import pyodbc
from datetime import datetime
from common_db import get_conn


def surem_enabled() -> bool:
    return os.getenv("WEBCC_SUREM_ENABLED", "N").upper() == "Y"


def _sms_conn():
    cs = os.getenv("WEBCC_SMS_DB_CONN_STR", "")
    if not cs:
        return None
    try:
        return get_conn(cs, timeout=15)
    except Exception:
        return None


def _shop_name(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> str:
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT shop_nm FROM shop WITH(NOLOCK) WHERE h_id=? AND s_id=? AND shop_id=?",
            [h_id, s_id, shop_id])
        row = cur.fetchone()
        return (row[0] or '') if row else ''
    except Exception:
        return ''


def _exec_sp(cur, p_id, shop_id, shop_ab_nm, shop_tel_nb, callname, callphone,
             subject, smf_msg, reqtime, kind, biztype, yellowid_key, templatecode,
             button_name, button_url, image_url, suserid, input_dt):
    """SP 1회 호출 → (ret_no, ret_msg). 출력 파라미터는 SELECT로 회수."""
    sql = """
    DECLARE @ret_no INT = 0, @ret_msg NVARCHAR(400) = '';
    EXEC dbo.SP_SMS_SEND_SUREM_CC
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        @ret_no OUTPUT, @ret_msg OUTPUT;
    SELECT @ret_no AS ret_no, @ret_msg AS ret_msg;
    """
    params = [
        p_id, shop_id, shop_ab_nm, shop_tel_nb, callname, callphone,
        subject, smf_msg, reqtime, '',          # result(초기 공백)
        kind, biztype, yellowid_key, templatecode, '',  # resend
        button_name, button_url, '', image_url, suserid,  # retext 공백
        input_dt,
    ]
    cur.execute(sql, params)
    row = cur.fetchone()
    if not row:
        return 0, ''
    return int(row[0] or 0), (row[1] or '')


def send_campaign(main_conn, h_id, s_id, shop_id, p_id, suserid,
                  recipients, kind='S', subject='', msg='',
                  sender_tel='', sender_name='',
                  templatecode='', yellowid_key='', biztype='',
                  button_name='', button_url='', image_url='', reqtime=''):
    """
    recipients: [{cs_id, cs_nm, cs_mst_tel}] — 동의 필터는 호출 전(라우터)에서 적용.
    반환: {dry_run, planned, sent, failed, reason?, results[]}
    """
    if not sender_name:
        sender_name = _shop_name(main_conn, h_id, s_id, shop_id)
    if not sender_tel:
        sender_tel = os.getenv("WEBCC_SUREM_SENDER_TEL", "")

    enabled = surem_enabled()
    sms_conn = _sms_conn() if enabled else None
    dry = (not enabled) or (sms_conn is None) or (not sender_tel)

    if dry:
        reason = []
        if not enabled:
            reason.append("WEBCC_SUREM_ENABLED!=Y")
        if enabled and sms_conn is None:
            reason.append("WEBCC_SMS_DB_CONN_STR 미설정/연결실패")
        if not sender_tel:
            reason.append("발신번호(WEBCC_SUREM_SENDER_TEL) 미설정")
        if sms_conn is not None:
            try:
                sms_conn.close()
            except Exception:
                pass
        return {
            "dry_run": True,
            "planned": len(recipients),
            "sent": 0, "failed": 0,
            "reason": " / ".join(reason) or "발송 비활성화",
            "results": [],
        }

    sent = failed = 0
    results = []
    try:
        cur = sms_conn.cursor()
        for r in recipients:
            phone = (r.get('cs_mst_tel') or '').replace('-', '').strip()
            if not phone:
                failed += 1
                results.append({"cs_id": r.get('cs_id'), "ok": False, "msg": "번호없음"})
                continue
            try:
                ret_no, ret_msg = _exec_sp(
                    cur, p_id, shop_id, sender_name, sender_tel,
                    r.get('cs_nm', ''), phone, subject, msg, reqtime,
                    kind, biztype, yellowid_key, templatecode,
                    button_name, button_url, image_url, suserid,
                    datetime.now())
                if ret_no == 0:
                    sent += 1
                    results.append({"cs_id": r.get('cs_id'), "ok": True})
                else:
                    failed += 1
                    results.append({"cs_id": r.get('cs_id'), "ok": False, "msg": ret_msg})
            except Exception as ex:
                failed += 1
                results.append({"cs_id": r.get('cs_id'), "ok": False, "msg": str(ex)})
        sms_conn.commit()
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass

    return {
        "dry_run": False,
        "planned": len(recipients),
        "sent": sent,
        "failed": failed,
        "results": results,
    }


def send_personalized(main_conn, h_id, s_id, shop_id, p_id, suserid,
                      items, kind='T', subject='',
                      sender_tel='', sender_name='',
                      templatecode='', yellowid_key='', biztype='', reqtime=''):
    """
    수신자별로 **개별 메시지**(쿠폰코드 등)를 발송. 쿠폰 알림톡용.
    items: [{cs_id, cs_nm, cs_mst_tel, msg, ref}] — 각 항목이 자기 본문(msg) 보유.
    동의 필터는 호출 전(라우터)에서 적용. 게이트/연결은 send_campaign 과 동일.
    반환: {dry_run, planned, sent, failed, reason?, results[{cs_id, ref, ok, msg?}]}
    """
    if not sender_name:
        sender_name = _shop_name(main_conn, h_id, s_id, shop_id)
    if not sender_tel:
        sender_tel = os.getenv("WEBCC_SUREM_SENDER_TEL", "")

    enabled = surem_enabled()
    sms_conn = _sms_conn() if enabled else None
    dry = (not enabled) or (sms_conn is None) or (not sender_tel)

    if dry:
        reason = []
        if not enabled:
            reason.append("WEBCC_SUREM_ENABLED!=Y")
        if enabled and sms_conn is None:
            reason.append("WEBCC_SMS_DB_CONN_STR 미설정/연결실패")
        if not sender_tel:
            reason.append("발신번호(WEBCC_SUREM_SENDER_TEL) 미설정")
        if sms_conn is not None:
            try:
                sms_conn.close()
            except Exception:
                pass
        return {"dry_run": True, "planned": len(items), "sent": 0, "failed": 0,
                "reason": " / ".join(reason) or "발송 비활성화", "results": []}

    sent = failed = 0
    results = []
    try:
        cur = sms_conn.cursor()
        for it in items:
            phone = (it.get('cs_mst_tel') or '').replace('-', '').strip()
            ref = it.get('ref')
            if not phone:
                failed += 1
                results.append({"cs_id": it.get('cs_id'), "ref": ref, "ok": False, "msg": "번호없음"})
                continue
            try:
                ret_no, ret_msg = _exec_sp(
                    cur, p_id, shop_id, sender_name, sender_tel,
                    it.get('cs_nm', ''), phone, subject, it.get('msg', ''), reqtime,
                    kind, biztype, yellowid_key, templatecode,
                    '', '', '', suserid, datetime.now())
                if ret_no == 0:
                    sent += 1
                    results.append({"cs_id": it.get('cs_id'), "ref": ref, "ok": True})
                else:
                    failed += 1
                    results.append({"cs_id": it.get('cs_id'), "ref": ref, "ok": False, "msg": ret_msg})
            except Exception as ex:
                failed += 1
                results.append({"cs_id": it.get('cs_id'), "ref": ref, "ok": False, "msg": str(ex)})
        sms_conn.commit()
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass

    return {"dry_run": False, "planned": len(items), "sent": sent, "failed": failed, "results": results}
