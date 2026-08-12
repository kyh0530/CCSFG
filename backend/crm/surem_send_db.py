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
             button_name, button_url, image_url, suserid, input_dt, result='',
             sp_name='SP_SMS_SEND_SUREM_CC'):
    """SP 1회 호출 → (ret_no, ret_msg). 출력 파라미터는 SELECT로 회수.
    result: ''(기본, 쿠폰 경로 무변경) / '0'(즉시발송) / 'R'(예약발송, reqtime 필수).
    sp_name: 발송 SP명(내부 상수만 전달 — SMS발송은 SP_SMS_SEND_SUREM_CDPOS, 쿠폰은 기본 _CC)."""
    sql = f"""
    DECLARE @ret_no INT = 0, @ret_msg NVARCHAR(2000) = '';
    EXEC dbo.{sp_name}
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        @ret_no OUTPUT, @ret_msg OUTPUT;
    SELECT @ret_no AS ret_no, @ret_msg AS ret_msg;
    """
    params = [
        p_id, shop_id, shop_ab_nm, shop_tel_nb, callname, callphone,
        subject, smf_msg, reqtime, result,      # result('' 기본/'0' 즉시/'R' 예약)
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
                  button_name='', button_url='', image_url='', reqtime='',
                  result=''):
    """
    recipients: [{cs_id, cs_nm, cs_mst_tel}] — 동의 필터는 호출 전(라우터)에서 적용.
    result: '0'(즉시발송) / 'R'(예약발송, reqtime='yyyymmddHHMMSS00'). 반환: {dry_run, planned, sent, failed, reason?, results[]}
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
        # 신규 SP(SP_SMS_SEND_SUREM_CDPOS)가 자체 BEGIN TRAN/COMMIT/ROLLBACK 관리 →
        # 외부 트랜잭션을 열지 않도록 autocommit=True (건당 원자적 커밋)
        sms_conn.autocommit = True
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
                    datetime.now(), result, sp_name='SP_SMS_SEND_SUREM_CDPOS')
                if ret_no == 0:
                    sent += 1
                    results.append({"cs_id": r.get('cs_id'), "ok": True})
                else:
                    failed += 1
                    results.append({"cs_id": r.get('cs_id'), "ok": False, "msg": ret_msg})
            except Exception as ex:
                failed += 1
                results.append({"cs_id": r.get('cs_id'), "ok": False, "msg": str(ex)})
        # autocommit=True 이므로 별도 commit 불요(SP 내부에서 커밋)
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


def _exec_sp_bulk(cur, p_id, shop_id, shop_ab_nm, shop_tel_nb, subject, smf_msg, reqtime,
                  result, kind, biztype, yellowid_key, templatecode, image_url,
                  callphones_csv, suserid, input_dt):
    """대량 발송 SP(SP_SMS_SEND_SUREM_CDPOS_BULK) 1회 호출 → (ret_no, ret_msg, sent_cnt)."""
    sql = """
    DECLARE @ret_no INT = 0, @ret_msg NVARCHAR(2000) = '', @sent_cnt INT = 0;
    EXEC dbo.SP_SMS_SEND_SUREM_CDPOS_BULK
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        @ret_no OUTPUT, @ret_msg OUTPUT, @sent_cnt OUTPUT;
    SELECT @ret_no AS ret_no, @ret_msg AS ret_msg, @sent_cnt AS sent_cnt;
    """
    params = [
        p_id, shop_id, shop_ab_nm, shop_tel_nb, subject, smf_msg, reqtime, result, kind,
        biztype, yellowid_key, templatecode, '',   # resend
        image_url, callphones_csv, suserid, input_dt,
    ]
    cur.execute(sql, params)
    row = cur.fetchone()
    if not row:
        return 0, '', 0
    return int(row[0] or 0), (row[1] or ''), int(row[2] or 0)


def send_campaign_bulk(main_conn, h_id, s_id, shop_id, p_id, suserid,
                       phones, kind='S', subject='', msg='',
                       sender_tel='', sender_name='',
                       templatecode='', yellowid_key='', biztype='',
                       image_url='', reqtime='', result='', chunk=1000):
    """
    대량 발송(동일 문구). phones: [정규화 수신번호] — 동의/중복/금일제외는 호출 전(라우터)에서 적용.
    1,000건 청크로 SP_SMS_SEND_SUREM_CDPOS_BULK 호출(왕복=청크수) → 만 건도 수 초.
    ※ 대량 모드는 수신자명(CALLNAME) 미포함. 반환은 send_campaign 과 동일 형태.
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
        return {"dry_run": True, "planned": len(phones), "sent": 0, "failed": 0,
                "reason": " / ".join(reason) or "발송 비활성화", "results": []}

    sent = failed = 0
    fail_msgs = []
    try:
        sms_conn.autocommit = True   # 청크 SP가 자체 트랜잭션 관리
        cur = sms_conn.cursor()
        for i in range(0, len(phones), chunk):
            batch = [p for p in phones[i:i + chunk] if p]
            if not batch:
                continue
            csv = ','.join(batch)
            try:
                ret_no, ret_msg, cnt = _exec_sp_bulk(
                    cur, p_id, shop_id, sender_name, sender_tel,
                    subject, msg, reqtime, result, kind, biztype, yellowid_key, templatecode,
                    image_url, csv, suserid, datetime.now())
                if ret_no == 0:
                    sent += cnt
                    if cnt < len(batch):
                        failed += (len(batch) - cnt)
                else:
                    failed += len(batch)
                    fail_msgs.append(ret_msg)
            except Exception as ex:
                failed += len(batch)
                fail_msgs.append(str(ex))
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass

    out = {"dry_run": False, "planned": len(phones), "sent": sent, "failed": failed, "results": []}
    if fail_msgs:
        uniq = list(dict.fromkeys(fail_msgs))
        out["reason"] = " / ".join(uniq)
        out["results"] = [{"ok": False, "msg": m} for m in uniq]
    return out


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
        sms_conn.autocommit = True   # CDPOS SP가 자체 트랜잭션(BEGIN TRAN/COMMIT) 관리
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
                    (it.get('kind') or kind), biztype, yellowid_key, templatecode,
                    '', '', '', suserid, datetime.now(),
                    sp_name='SP_SMS_SEND_SUREM_CDPOS')   # 알림톡/문자 모두 원자적 SP로 통일(item.kind 우선)
                if ret_no == 0:
                    sent += 1
                    results.append({"cs_id": it.get('cs_id'), "ref": ref, "ok": True})
                else:
                    failed += 1
                    results.append({"cs_id": it.get('cs_id'), "ref": ref, "ok": False, "msg": ret_msg})
            except Exception as ex:
                failed += 1
                results.append({"cs_id": it.get('cs_id'), "ref": ref, "ok": False, "msg": str(ex)})
        # autocommit=True + CDPOS SP 내부 커밋 → 별도 commit 불요
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass

    return {"dry_run": False, "planned": len(items), "sent": sent, "failed": failed, "results": results}
