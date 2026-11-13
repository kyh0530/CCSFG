"""
sms_send_db.py  –  SMS 발송 화면 DB 로직 (PB w_sms_cret 발송/발송내역 포팅)

연결 분리:
  · 메인 POS DB(conn = Depends(get_db)) : customer 에서 수신번호/동의 재조회(resolve_recipients).
      팝업(CustomerSelectDialog)이 넘긴 전화는 마스킹이므로 절대 그대로 발송하지 않는다.
  · 원격 SMS DB(WEBCC_SMS_DB_CONN_STR)   : 발송내역(suredata_log) 조회 + 금일 발송번호 제외.
      실제 발송은 surem_send_db.send_campaign 이 담당(동일 SP). 미설정 시 빈 결과(dry-run 안전).

⚠ suredata_log.sms_dt 는 char(8) 'yyyymmdd' 로 가정한다(레거시 스키마 bsn_dt 등과 동일 관례).
   실 DB가 date/datetime 이면 아래 날짜 조건을 CAST(sms_dt AS date) 비교로 교체할 것.
"""

import os
import pyodbc
from common_db import get_conn
from crm._crm_common import conv


# ────────────────── 바이트 판정 / 문구 (백엔드가 최종 권위) ──────────────────

def sms_byte_len(text) -> int:
    """SMS 80byte 관례: non-ASCII(한글 등)=2, ASCII=1. (인코딩 실제 바이트수 아님)"""
    return sum(1 if ord(c) < 128 else 2 for c in (text or ''))


def classify_kind(text) -> str:
    """본문 길이로 SMS/LMS 자동 분류. 'S'=SMS(≤80byte) / 'M'=LMS(>80byte)."""
    return 'S' if sms_byte_len(text) <= 80 else 'M'


def wrap_ad(msg, reject_nb) -> str:
    """광고 문구 래핑: (광고)…무료거부{번호}. 정보통신망법 준수."""
    return f"(광고){msg or ''}\n무료거부{(reject_nb or '').strip()}"


# ────────────────── 메인 DB: 수신자 원본 재조회 ──────────────────

def resolve_recipients(conn: pyodbc.Connection, h_id, s_id, cs_ids):
    """
    cs_id 목록 → customer 에서 원본 전화/이름/동의 재조회.
    customer 는 (h_id, s_id, shop_id, cs_id) 키 → cs_id 가 매장별 중복 가능 → GROUP BY cs_id + MAX 로 1행 축약.
    반환: [{cs_id, cs_nm, cs_mst_tel, cs_sms_rcv_yn}]
    """
    ids = [str(x).strip() for x in (cs_ids or []) if str(x).strip()]
    if not ids:
        return []
    cur = conn.cursor()
    out = []
    for i in range(0, len(ids), 1000):          # IN 절 1000개 청크
        batch = ids[i:i + 1000]
        ph = ','.join(['?'] * len(batch))
        cur.execute(
            f"""SELECT c.cs_id,
                       MAX(ISNULL(c.cs_nm, ''))         AS cs_nm,
                       MAX(ISNULL(c.cs_mst_tel, ''))    AS cs_mst_tel,
                       MAX(ISNULL(c.cs_sms_rcv_yn, 'N')) AS cs_sms_rcv_yn
                  FROM customer c WITH(NOLOCK)
                 WHERE c.h_id = ? AND c.s_id = ? AND c.cs_id IN ({ph})
                 GROUP BY c.cs_id""",
            [h_id, s_id] + batch)
        cols = [d[0] for d in cur.description]
        for row in cur.fetchall():
            out.append({c: conv(v) for c, v in zip(cols, row)})
    return out


# ────────────────── 원격 SMS DB: 발송내역 / 금일제외 ──────────────────

def _open_sms_conn():
    """원격 SMS DB 연결(surem_send_db._sms_conn 미러). 미설정/실패 시 None."""
    cs = os.getenv("WEBCC_SMS_DB_CONN_STR", "")
    if not cs:
        return None
    try:
        return get_conn(cs, timeout=15)
    except Exception:
        return None


def fetch_today_sent_phones(p_id, shop_id):
    """금일 큐/발송된 수신번호(callphone) 집합 → 중복발송 방지. 실패(4/N)만 재발송 허용.
    SUREData(대기·진행) + suredata_log(완료) 모두. RESULT 코드 2/4·Y/N 관대 처리.
    날짜는 INTIME(char14 yyyymmddHHMMSS) 앞8자리 기준. conn None(미설정)이면 빈 set → 필터 무해."""
    sms_conn = _open_sms_conn()
    if sms_conn is None:
        return set()
    phones = set()
    try:
        shop_frag, sp = _shop_frag(shop_id)
        for table in ('SUREData', 'suredata_log'):   # 완료건은 log로 이동하므로 둘 다
            try:
                cur = sms_conn.cursor()
                cur.execute(
                    f"""SELECT DISTINCT callphone FROM {table} WITH(NOLOCK)
                         WHERE p_id = ? {shop_frag}
                           AND LEFT(intime, 8) = CONVERT(char(8), GETDATE(), 112)
                           AND result NOT IN ('4', 'N')""",
                    [p_id] + sp)
                for row in cur.fetchall():
                    ph = (row[0] or '').replace('-', '').strip()
                    if ph:
                        phones.add(ph)
            except Exception:
                continue   # log 테이블 없으면 skip
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass
    return phones


def fetch_history(p_id, shop_id, from_date, to_date):
    """발송내역: 대기·진행(SUREData) + 완료 아카이브(suredata_log) 통합 — cube_sms(d_suredata_shop_cnt_rtv)와
    동일 소스. RESULT 코드는 버전따라 2/4 또는 Y/N(프론트 관대 매핑). 날짜는 INTIME(char14) 범위(sargable).
    conn None(미설정)이면 []. suredata_log 없으면 SUREData만."""
    sms_conn = _open_sms_conn()
    if sms_conn is None:
        return []
    try:
        shop_frag, sp = _shop_frag(shop_id)
        fm = (from_date or '').replace('-', '') + '000000'   # yyyymmdd000000
        to = (to_date or '').replace('-', '') + '235959'
        cols_sql = ("seqno, intime, callname, callphone, subject, msg, kind, "
                    "reqtime, senttime, result, errcode, unitcost, shop_id, sms_dt")
        rows, seen = [], set()
        for table in ('SUREData', 'suredata_log'):   # 대기+완료 통합
            try:
                cur = sms_conn.cursor()
                cur.execute(
                    f"""SELECT {cols_sql} FROM {table} WITH(NOLOCK)
                         WHERE p_id = ? {shop_frag} AND intime BETWEEN ? AND ?""",
                    [p_id] + sp + [fm, to])
                cc = [d[0] for d in cur.description]
                for row in cur.fetchall():
                    d = {c: conv(v) for c, v in zip(cc, row)}
                    sq = d.get('seqno')     # 이동 중 양 테이블 중복 방지(seqno는 메시지 고유)
                    if sq is not None and sq in seen:
                        continue
                    seen.add(sq)
                    rows.append(d)
            except Exception:
                continue   # log 테이블 없거나 월별이면 skip
        rows.sort(key=lambda r: str(r.get('intime') or ''), reverse=True)
        return rows
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass


def _shop_frag(shop_id):
    """shop_id 가 ''/'ALL' 이면 조건 생략, 아니면 AND shop_id=?."""
    if not shop_id or shop_id == 'ALL':
        return '', []
    return 'AND shop_id = ?', [shop_id]


# ────────────────── 매장 SMS 계정 로그인 / 잔액 (SMS_SHOP, SMS DB) ──────────────────

# cube_sms 의 SMS_SHOP 컬럼 기준. 단가 s_*_uc, 잔액/누적 s_sms_*_amt.
_ACCOUNT_COLS = """
    p_id, shop_id, ISNULL(shop_nm,'') AS shop_nm, ISNULL(shop_ab_nm,'') AS shop_ab_nm,
    ISNULL(shop_tel_nb,'') AS shop_tel_nb,
    ISNULL(s_sms_uc,0) AS s_sms_uc, ISNULL(s_lms_uc,0) AS s_lms_uc, ISNULL(s_mms_uc,0) AS s_mms_uc,
    ISNULL(s_kakao_uc,0) AS s_kakao_uc, ISNULL(s_kakao_mkt_uc,0) AS s_kakao_mkt_uc,
    ISNULL(s_sms_avb_amt,0) AS avb, ISNULL(s_sms_acc_amt,0) AS acc,
    ISNULL(s_sms_use_amt,0) AS use_amt, ISNULL(s_sms_loss_amt,0) AS loss,
    ISNULL(live_yn,'Y') AS live_yn
"""


def _row_to_account(cur):
    cols = [d[0] for d in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return {c: conv(v) for c, v in zip(cols, row)}


def shop_login(sms_id, sms_pw):
    """SMS_SHOP 계정 로그인. (sms_id, sms_pw) 평문 일치 + live_yn='Y' 행 반환.
    미일치/SMS DB 미설정 → None. sms_pw 는 반환하지 않음(_ACCOUNT_COLS 에 없음)."""
    sid = (sms_id or '').strip()
    if not sid:
        return None
    sms_conn = _open_sms_conn()
    if sms_conn is None:
        return None
    try:
        cur = sms_conn.cursor()
        cur.execute(
            f"""SELECT TOP 1 {_ACCOUNT_COLS}
                  FROM SMS_SHOP WITH(NOLOCK)
                 WHERE sms_id = ? AND sms_pw = ? AND ISNULL(live_yn,'Y') = 'Y'""",
            [sid, sms_pw or ''])
        return _row_to_account(cur)
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass


def shop_account(p_id, shop_id):
    """(p_id, shop_id) 매장 계정 재조회(발송 재검증·서버 권위). 미설정/미존재 → None."""
    if not p_id or not shop_id:
        return None
    sms_conn = _open_sms_conn()
    if sms_conn is None:
        return None
    try:
        cur = sms_conn.cursor()
        cur.execute(
            f"""SELECT TOP 1 {_ACCOUNT_COLS}
                  FROM SMS_SHOP WITH(NOLOCK)
                 WHERE p_id = ? AND shop_id = ? AND ISNULL(live_yn,'Y') = 'Y'""",
            [p_id, shop_id])
        return _row_to_account(cur)
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass


def verify_shop_account(p_id, shop_id, sms_id, sms_pw):
    """[CCSFG 2026-11-12] SMS 환경등록 [검증] — PB uo_sms.of_id_check 그대로.
    SMS 서버 sms_shop 에서 (p_id, 매장코드) 1행을 찾아 ID·비밀번호가 같은지 본다. 맞으면 단가·금액 dict, 아니면 ValueError(PB 문구)."""
    shop_id, sms_id = (shop_id or '').strip(), (sms_id or '').strip()
    if not shop_id:
        raise ValueError("SMS 매장코드를 입력하세요.")
    if not sms_id:
        raise ValueError("SMS ID를 입력하세요.")
    if not sms_pw:
        raise ValueError("SMS 비밀번호를 입력하세요.")
    sms_conn = _open_sms_conn()
    if sms_conn is None:
        raise ValueError("SMS 서버에 연결할 수 없습니다. 관리자에게 문의하세요.")
    try:
        cur = sms_conn.cursor()
        cur.execute(
            f"""SELECT TOP 1 {_ACCOUNT_COLS}, ISNULL(sms_id,'') AS _id, ISNULL(sms_pw,'') AS _pw
                  FROM SMS_SHOP WITH(NOLOCK)
                 WHERE p_id = ? AND shop_id = ?""",
            [p_id or '', shop_id])
        acct = _row_to_account(cur)
    finally:
        try:
            sms_conn.close()
        except Exception:
            pass
    if acct is None:
        raise ValueError(f"요청하신 매장 코드가 SMS서버에 등록되지 않았습니다.({shop_id})")
    if str(acct.pop('_id')).strip() != sms_id:
        raise ValueError("등록된 SMS ID가 다릅니다. ID를 확인하시기 바랍니다.")
    if str(acct.pop('_pw')).strip() != sms_pw.strip():
        raise ValueError("등록된 SMS 비밀번호가 다릅니다. 비밀번호를 확인하시기 바랍니다.")
    return acct


def shop_balance(p_id, shop_id):
    """잔액/누적만 재조회(새로고침). 미존재 → None."""
    acc = shop_account(p_id, shop_id)
    if acc is None:
        return None
    return {k: acc[k] for k in ('p_id', 'shop_id', 'avb', 'acc', 'use_amt', 'loss')}


# 발송 kind → 매장 단가 컬럼 매핑 (사전 잔액체크용)
_KIND_UC = {'S': 's_sms_uc', 'L': 's_lms_uc', 'M': 's_lms_uc', 'T': 's_kakao_uc'}


def unit_cost_for(account: dict, kind: str):
    """계정 단가 dict 에서 kind 에 해당하는 단가. (LMS는 s_lms_uc)"""
    if not account:
        return 0
    return account.get(_KIND_UC.get(kind, 's_sms_uc'), 0) or 0


def session_shop_account(session, h_id=''):
    """WebCC 접속 ID의 발송용 SMS 계정 해석.
    ① cc_user 의 SMS_ID/SMS_PW(세션에 실림)로 조회(shop_login) — 명시 매핑 우선.
    ② 없으면 세션 (p_id, shop_id)로 조회(폴백, 구 방식).
    둘 다 없거나 SMS DB 미설정이면 None."""
    sid = (session.get('sms_id') or '').strip()
    if sid:
        acct = shop_login(sid, session.get('sms_pw') or '')
        if acct:
            return acct
    p_id = session.get('p_id') or h_id
    shop_id = session.get('shop_id') or ''
    if p_id and shop_id and shop_id != 'ALL':
        return shop_account(p_id, shop_id)
    return None
