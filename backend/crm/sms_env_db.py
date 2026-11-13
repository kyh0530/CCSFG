"""
sms_env_db.py  –  고객관리 > SMS 의 'SMS 환경등록' 탭 · 발송 탭 '즐겨찾기 문자'  (PB w_sms_cret 그대로)  [CCSFG 2026-11-12]
화면: frontend/src/SmsSend.jsx · 라우터: crm/sms_send_router.py (/env·/env/verify·/env/save·/forms·/forms/save)
발송 계정 send_account(): SMS 발송(sms_send_router)·고객쿠폰 발송(customer_coupon_router) 공용

PB 원본 (ccCustomer.pbl w_sms_cret)
  SMS 환경등록 (tabpage_4, d_sms_cret 외부 양식) → 센터 DB SMS_ENV (키 CCU_ID·SMS_SHOP_ID)
    ue_get_sms_info : SELECT TOP 1 … FROM sms_env WHERE ccu_id = 로그인 계정
    b_1 [검증]      : SMS 서버 sms_shop (p_id, 매장코드) 의 ID·비밀번호 확인 → 단가·금액 표시, 수신 거부 번호 = 080-139-5510 (큐브 고정)
    ue_save         : 검증 안 했으면 '저장하려면 검증작업을 먼저 진행 하세요.', 발신자 전화번호 없으면 '…반드시 입력하세요.'
                      (ccu_id, 매장코드) 행이 있으면 UPDATE, 없으면 INSERT (업체 SUREM, bsn_ccl_yn 등 'N', live_yn 'Y')
  즐겨찾기 문자 (tabpage_1 dw_fmsg, d_sms_form_all_rtv) → SMS_FORM (키 CCU_ID·SMS_SHOP_ID·SMF_ID)
    조회 (ccu_id, 매장코드, live_yn 'Y', smf_st 'N'). 없으면 '자주쓰는 문자 1~9' 빈 칸 9개 (PB 9개 고정)
    b_save : 새 칸 INSERT (smf_id = 순번, smf_st 'N', shop_tel_nb = 환경등록 발신번호), 있던 칸 UPDATE
  발송 탭은 이 환경등록의 매장코드·발신번호·매장명·수신 거부 번호로 보낸다 (PB gst_sms_env)

웹에서 바꾼 점(개발 이력에 기록):
  - 비밀번호는 화면에 돌려주지 않는다. 비워 두고 [검증]·[저장]하면 저장된 비밀번호를 쓴다.
  - 저장할 때 서버가 다시 검증한다 (PB 는 화면 표시 값만 봄).
  - 환경등록 행이 여러 개면 가장 최근에 고친 행 (PB 는 TOP 1 순서 없음).
  - PB 양식의 '기본 발송 문구' 칸은 PB 도 저장하지 않아 옮기지 않음.
"""

from datetime import datetime

import pyodbc

from common_db import check_varchar_bytes
from crm.sms_send_db import session_shop_account, shop_account

REJECT_NB = "080-139-5510"   # PB ue_sms_check: 무료 수신번호는 큐브 고정
FORM_COUNT = 9               # PB: 즐겨찾기는 9개로 고정

# 글자 한도(바이트) = sys.columns SMS_ENV / SMS_FORM varchar 길이 — 화면 maxBytes 와 같게
ENV_BYTES = {"sms_shop_id": (10, "매장코드"), "sms_id": (20, "ID"), "sms_pw": (20, "Password"),
             "shop_tel_nb": (20, "발신자 전화번호"), "shop_ab_nm": (50, "문자 발송 매장명")}
FORM_BYTES = {"smf_nm": (200, "즐겨찾기 이름"), "smf_msg": (400, "즐겨찾기 문자")}


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _env_row(conn, ccu_id, sms_shop_id=None, with_pw=False):
    cur = conn.cursor()
    sql = ("SELECT TOP 1 sms_shop_id, sms_use_yn, sms_trd_id, sms_id, sms_pw, shop_tel_nb, ISNULL(shop_ab_nm, ''), sms_reject_nb"
           "  FROM sms_env WITH(NOLOCK) WHERE ccu_id = ?")
    args = [ccu_id]
    if sms_shop_id is not None:
        sql += " AND sms_shop_id = ?"
        args.append(sms_shop_id)
    cur.execute(sql + " ORDER BY ISNULL(mod_dt, cret_dt) DESC", *args)
    r = cur.fetchone()
    if not r:
        return None
    out = {"sms_shop_id": _s(r[0]), "sms_use_yn": _s(r[1]) or "Y", "sms_trd_id": _s(r[2]) or "SUREM",
           "sms_id": _s(r[3]), "has_pw": bool(_s(r[4])), "shop_tel_nb": _s(r[5]), "shop_ab_nm": _s(r[6]),
           "sms_reject_nb": _s(r[7])}
    if with_pw:
        out["sms_pw"] = _s(r[4])
    return out


def fetch_env(conn: pyodbc.Connection, ccu_id: str):
    """로그인 계정의 SMS 환경등록 1행 (비밀번호 빼고). 없으면 None"""
    return _env_row(conn, ccu_id) if ccu_id else None


def stored_pw(conn: pyodbc.Connection, ccu_id: str, sms_shop_id: str) -> str:
    """[검증]·[저장] 때 비밀번호 칸을 비워 두면 저장된 비밀번호를 쓴다 (같은 계정·매장코드)"""
    r = _env_row(conn, ccu_id, sms_shop_id, with_pw=True)
    return r["sms_pw"] if r else ""


def save_env(conn: pyodbc.Connection, ccu_id: str, row: dict, user: str) -> dict:
    """PB ue_save — 검증은 라우터가 먼저 한다 (verify_shop_account)"""
    v = {"sms_shop_id": _s(row.get("sms_shop_id")), "sms_id": _s(row.get("sms_id")), "sms_pw": _s(row.get("sms_pw")),
         "sms_use_yn": "N" if _s(row.get("sms_use_yn")) == "N" else "Y",
         "shop_tel_nb": _s(row.get("shop_tel_nb")), "shop_ab_nm": _s(row.get("shop_ab_nm")), "sms_reject_nb": REJECT_NB}
    if not v["shop_tel_nb"]:
        raise ValueError("저장하려면 발신자 전화번호를 반드시 입력하세요.")   # PB 문구
    check_varchar_bytes([(lb, v.get(c), n) for c, (n, lb) in ENV_BYTES.items()])
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    try:
        cur.execute("SELECT COUNT(*) FROM sms_env WITH(NOLOCK) WHERE ccu_id = ? AND sms_shop_id = ?", ccu_id, v["sms_shop_id"])
        if cur.fetchone()[0]:
            cur.execute("UPDATE sms_env SET sms_use_yn = ?, sms_id = ?, sms_pw = ?, shop_tel_nb = ?, shop_ab_nm = ?, sms_reject_nb = ?,"
                        " mod_dt = ?, mod_usrid = ? WHERE ccu_id = ? AND sms_shop_id = ?",
                        v["sms_use_yn"], v["sms_id"], v["sms_pw"], v["shop_tel_nb"], v["shop_ab_nm"], v["sms_reject_nb"],
                        now, user, ccu_id, v["sms_shop_id"])
            mode = "updated"
        else:
            cur.execute("INSERT INTO sms_env (ccu_id, sms_shop_id, sms_use_yn, sms_trd_id, sms_id, sms_pw, bsn_ccl_yn, bg_ccl_yn,"
                        " crg_mod_yn, crg_tml_yn, bsn_rtn_yn, shop_tel_nb, shop_ab_nm, sms_reject_nb, sbm_yn, live_yn, cret_usrid, cret_dt)"
                        " VALUES (?, ?, ?, 'SUREM', ?, ?, 'N', 'N', 'N', 'N', 'N', ?, ?, ?, 'N', 'Y', ?, ?)",
                        ccu_id, v["sms_shop_id"], v["sms_use_yn"], v["sms_id"], v["sms_pw"],
                        v["shop_tel_nb"], v["shop_ab_nm"], v["sms_reject_nb"], user, now)
            mode = "inserted"
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {mode: 1}


def fetch_forms(conn: pyodbc.Connection, ccu_id: str, sms_shop_id: str) -> list:
    """d_sms_form_all_rtv 그대로. 저장된 칸이 없으면 PB 처럼 빈 칸 9개 (_new)"""
    cur = conn.cursor()
    cur.execute("SELECT smf_id, smf_nm, smf_msg, shop_tel_nb FROM sms_form WITH(NOLOCK)"
                " WHERE ccu_id = ? AND sms_shop_id = ? AND live_yn = 'Y' AND smf_st = 'N'", ccu_id, sms_shop_id)
    rows = [{"smf_id": _s(r[0]), "smf_nm": _s(r[1]), "smf_msg": _s(r[2]), "shop_tel_nb": _s(r[3])} for r in cur.fetchall()]
    if not rows:
        return [{"smf_id": str(i), "smf_nm": f"자주쓰는 문자 {i}", "smf_msg": "", "shop_tel_nb": "", "_new": True}
                for i in range(1, FORM_COUNT + 1)]
    rows.sort(key=lambda r: (0, int(r["smf_id"])) if r["smf_id"].isdigit() else (1, r["smf_id"]))
    return rows


def save_forms(conn: pyodbc.Connection, ccu_id: str, sms_shop_id: str, shop_tel_nb: str, rows: list, user: str) -> dict:
    """PB dw_fmsg b_save — 새 칸 INSERT, 있던 칸 UPDATE"""
    if not rows:
        raise ValueError("변경된 즐겨찾기 문자가 없습니다.")   # PB 문구
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    ins = upd = 0
    try:
        for r in rows:
            sid = _s(r.get("smf_id"))
            if not sid:
                raise ValueError("즐겨찾기 번호가 없습니다. 다시 조회하세요.")
            nm, msg = _s(r.get("smf_nm")), str(r.get("smf_msg") or "")
            check_varchar_bytes([(f"{sid}번 {lb}", v, n) for (n, lb), v in
                                 ((FORM_BYTES["smf_nm"], nm), (FORM_BYTES["smf_msg"], msg))])
            if r.get("_new"):
                cur.execute("INSERT INTO sms_form (ccu_id, sms_shop_id, smf_id, smf_st, smf_nm, smf_msg, shop_tel_nb, live_yn, cret_usrid, cret_dt)"
                            " VALUES (?, ?, ?, 'N', ?, ?, ?, 'Y', ?, ?)",
                            ccu_id, sms_shop_id, sid, nm, msg, shop_tel_nb or "", user, now)
                ins += 1
            else:
                cur.execute("UPDATE sms_form SET smf_nm = ?, smf_msg = ?, mod_dt = ?, mod_usrid = ?"
                            " WHERE ccu_id = ? AND sms_shop_id = ? AND smf_id = ?",
                            nm, msg, now, user, ccu_id, sms_shop_id, sid)
                if cur.rowcount != 1:
                    raise ValueError(f"{sid}번 즐겨찾기가 없습니다. 다시 조회하세요.")
                upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


# ────────────────── 발송 계정 (PB: SMS 환경등록 우선) — SMS 발송·고객쿠폰 공용 ──────────────────

def env_account(conn: pyodbc.Connection, session: dict, h_id: str = ''):
    """로그인 계정의 SMS 환경등록 → SMS 서버 매장 계정(단가·잔액) + 환경등록의 발신번호·매장명·수신 거부 번호.
    환경등록이 없거나 SMS 서버에 그 매장코드가 없으면 None."""
    env = fetch_env(conn, session.get('username') or '')
    if not env or not env.get('sms_shop_id'):
        return None
    acct = shop_account(session.get('p_id') or h_id, env['sms_shop_id'])
    if not acct:
        return None
    return {**acct,
            'shop_tel_nb': env.get('shop_tel_nb') or acct.get('shop_tel_nb') or '',
            'shop_ab_nm': env.get('shop_ab_nm') or acct.get('shop_ab_nm') or '',
            'reject_nb': env.get('sms_reject_nb') or '', 'env': True}


def send_account(conn: pyodbc.Connection, session: dict, h_id: str = ''):
    """발송 계정: SMS 환경등록 → 없으면 예전 webCC 방식(cc_user SMS_ID/PW → 세션 매장) — 2026-11-13 사용자 결정 '예전 방식 남김'"""
    return env_account(conn, session, h_id) or session_shop_account(session, h_id)
