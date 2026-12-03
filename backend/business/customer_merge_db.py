"""
customer_merge_db.py  –  고객통합 DB 모듈 (환경관리 > 고객통합)  [CCSFG 2026-11-05]

PB 원본: w_customer_merge_cret (ccCustomer.pbl) / 메뉴 m_customer_merge_cret — 개발자용 정비 도구 (PB 창 A·P)
  dw_cs d_customer_merge_cret(h) — 통합신청(CS_MERGE_ST 'A')한 고객과 전화번호(숫자만)가 같은 사용 중 고객 (고객 분류 C00001 제외)
  [통합신청한](cb_2) 전화번호로 / [이름 같고 전번 같은](cb_1) 이름+전화번호로 묶음 — 묶음의 첫 고객이 기준
    기준 고객: 유효·적립 포인트 += 나머지 고객 유효 포인트, 방문 수·매출 += 나머지 고객 값
    나머지 고객: 유효 0, 적립 -= 유효, 사용 안 함(live N), 통합ID(cs_merge_id) = 기준 고객
    포인트 내역(CUSTOMER_ENTRY, 매장 'ALL'·오늘): 기준 고객 줄 적립·유효 += , 금액 += / 나머지 고객 줄 적립 = −유효, 금액 = −매출
  저장 때 내역 번호 = 그날 본사(매장 ALL) 내역 번호에서 1씩 뺌 (PB ue_dw_validation)
웹에서 바꾼 것 (운영 고객 자료를 합치는 도구라 범위를 좁힘):
  - 권한: 아이디가 CC·CCSFG 인 주인 계정만 (common_db.is_cc_owner)
  - 두 단계: [미리보기](묶음·결과 값, 저장 안 함) → [통합 실행](고른 묶음만, 서버가 DB 값으로 다시 계산해 한 트랜잭션)
  - 기준 고객: PB 는 SQL 순서의 첫 고객(정해지지 않음) → 통합신청('A')한 고객 먼저, 그다음 고객ID 순
  - 혼자인 묶음은 건너뜀 (PB 는 기준 고객에 0 원짜리 내역 줄을 넣음)
  - 내역 번호: PB 는 그날 본사 줄 번호 하나(줄이 여럿이면 오류)에서 뺌 → 그날 그 브랜드 매장 ALL 줄의 가장 작은 번호(없으면 0)에서 1씩 뺌
  - 개인정보: 이름·전화는 가린 값 (mask_utils)
부하: PB SQL 은 본사 고객(133만 행)을 전화번호 식으로 비교해 훑음 — 버튼을 눌렀을 때 한 번, CC 주인 계정만 (백로그 성능 메모)
"""

from datetime import datetime
from decimal import Decimal

import pyodbc

from mask_utils import mask_customer_cols

_TEL = "LTRIM(RTRIM(REPLACE(REPLACE(REPLACE(cs_mst_tel, '-', ''), ' ', ''), '.', '')))"
_COLS = ["cs_id", "s_id", "shop_id", "cs_nm", "cs_mst_tel", "cs_avb_pnt", "cs_add_pnt", "cs_vst_cnt", "cs_bsn_amt", "cs_merge_st", "live_yn"]


def _n(v):
    if isinstance(v, Decimal):
        return int(v) if v == int(v) else float(v)
    return v or 0


def _candidates(conn, h_id: str) -> list:
    """PB d_customer_merge_cret — 통합신청 고객과 전화번호가 같은 사용 중 고객"""
    cur = conn.cursor()
    cur.execute(f"""SELECT c.cs_id, c.s_id, c.shop_id, c.cs_nm, {_TEL.replace('cs_mst_tel', 'c.cs_mst_tel')} AS tel,
                           ISNULL(c.cs_avb_pnt, 0), ISNULL(c.cs_add_pnt, 0), ISNULL(c.cs_vst_cnt, 0), ISNULL(c.cs_bsn_amt, 0), ISNULL(c.cs_merge_st, ''), c.live_yn
                      FROM customer c WITH(NOLOCK)
                     WHERE c.h_id = ? AND c.csmr_id <> 'C00001' AND c.live_yn = 'Y'
                       AND {_TEL.replace('cs_mst_tel', 'c.cs_mst_tel')} IN (
                           SELECT {_TEL} FROM customer WITH(NOLOCK)
                            WHERE h_id = ? AND csmr_id <> 'C00001' AND live_yn = 'Y' AND REPLACE(cs_mst_tel, '-', '') <> '' AND cs_merge_st = 'A')""",
                h_id, h_id)
    return [dict(zip(_COLS, [_n(x) if i >= 5 and i <= 8 else x for i, x in enumerate(r)])) for r in cur.fetchall()]


def _groups(rows: list, by_name: bool) -> list:
    """묶음 — 기준 고객 = 통합신청('A') 먼저, 고객ID 순 (PB 는 SQL 순서의 첫 고객)"""
    g = {}
    for r in rows:
        k = (str(r["cs_nm"] or "").strip(), r["cs_mst_tel"]) if by_name else (r["cs_mst_tel"],)
        g.setdefault(k, []).append(r)
    out = []
    for k, members in g.items():
        if len(members) < 2:   # 혼자인 묶음은 건너뜀
            continue
        members.sort(key=lambda r: (0 if r["cs_merge_st"] == "A" else 1, str(r["cs_id"])))
        out.append(members)
    out.sort(key=lambda m: str(m[0]["cs_id"]))
    return out


def _plan(group: list) -> dict:
    """기준 고객·나머지 고객의 바뀐 값 (PB cb_1·cb_2 계산)"""
    m = dict(group[0])
    after = {"cs_avb_pnt": m["cs_avb_pnt"], "cs_add_pnt": m["cs_add_pnt"], "cs_vst_cnt": m["cs_vst_cnt"], "cs_bsn_amt": m["cs_bsn_amt"]}
    entry = {"cse_add_pnt": 0, "cse_avb_pnt": 0, "cse_amt": 0}
    others = []
    for o in group[1:]:
        avb, amt = o["cs_avb_pnt"], o["cs_bsn_amt"]
        after["cs_avb_pnt"] += avb
        after["cs_add_pnt"] += avb
        after["cs_vst_cnt"] += o["cs_vst_cnt"]
        after["cs_bsn_amt"] += amt
        entry["cse_add_pnt"] += avb
        entry["cse_avb_pnt"] += avb
        entry["cse_amt"] += amt
        others.append({**o, "after": {"cs_avb_pnt": 0, "cs_add_pnt": o["cs_add_pnt"] - avb, "live_yn": "N", "cs_merge_id": m["cs_id"]},
                       "entry": {"cse_add_pnt": -avb, "cse_avb_pnt": 0, "cse_amt": -amt}})
    return {"master": {**m, "after": after, "entry": entry}, "others": others}


def preview(conn: pyodbc.Connection, h_id: str, by_name: bool, unmask: bool = False) -> dict:
    groups = _groups(_candidates(conn, h_id), by_name)
    plans = []
    for grp in groups:
        p = _plan(grp)
        for c in [p["master"], *p["others"]]:
            c.update(mask_customer_cols({"cs_nm": c["cs_nm"], "cs_mst_tel": c["cs_mst_tel"]}, unmask=unmask))
        plans.append(p)
    return {"groups": plans, "count": sum(1 + len(p["others"]) for p in plans)}


def execute(conn: pyodbc.Connection, h_id: str, user_id: str, by_name: bool, masters: list) -> dict:
    """masters: 통합할 묶음의 기준 고객 ID — 서버가 지금 DB 값으로 묶음을 다시 만들어 그 묶음만 저장"""
    want = {str(x).strip() for x in masters or [] if str(x).strip()}
    if not want:
        raise ValueError("통합할 묶음을 고르세요.")
    groups = [g for g in _groups(_candidates(conn, h_id), by_name) if str(g[0]["cs_id"]) in want]
    if len(groups) != len(want):
        raise ValueError("고른 묶음이 바뀌었습니다. [미리보기]를 다시 누르세요.")
    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    cur = conn.cursor()
    nos = {}
    merged = 0
    done = 0
    try:
        for gi, grp in enumerate(groups, 1):
            p = _plan(grp)
            for c in [p["master"], *p["others"]]:
                s_id = c["s_id"]
                if s_id not in nos:   # 그날 그 브랜드 매장 ALL 내역의 가장 작은 번호 (PB: 그날 본사 줄 번호)
                    cur.execute("SELECT ISNULL(MIN(cse_no), 0) FROM customer_entry WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND bsn_dt = ?",
                                h_id, s_id, today)
                    nos[s_id] = min(0, int(cur.fetchone()[0] or 0))
                nos[s_id] -= 1
                e = c["entry"]
                cur.execute("INSERT INTO customer_entry (h_id, s_id, shop_id, bsn_dt, cse_no, cs_id, cse_amt, cse_add_pnt, cse_avb_pnt, cse_cash_amt, "
                            "cse_cash_rct_amt, cse_etc_amt, cse_card_amt, cse_day_stt_amt, cse_day_stt_ivt_amt, cse_ivt_amt, live_yn, memo, cret_usrid, cret_dt) "
                            "VALUES (?, ?, 'ALL', ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, 'Y', ?, ?, GETDATE())",
                            h_id, s_id, today, nos[s_id], c["cs_id"], e["cse_amt"], e["cse_add_pnt"], e["cse_avb_pnt"],
                            f"고객통합 {p['master']['cs_id']}", user_id)
            a = p["master"]["after"]
            cur.execute("UPDATE customer SET cs_avb_pnt = ?, cs_add_pnt = ?, cs_vst_cnt = ?, cs_bsn_amt = ?, mod_usrid = ?, mod_dt = GETDATE() "
                        "WHERE h_id = ? AND cs_id = ?", a["cs_avb_pnt"], a["cs_add_pnt"], a["cs_vst_cnt"], a["cs_bsn_amt"], user_id, h_id, p["master"]["cs_id"])
            for o in p["others"]:
                a = o["after"]
                cur.execute("UPDATE customer SET cs_avb_pnt = 0, cs_add_pnt = ?, live_yn = 'N', cs_merge_id = ?, mod_usrid = ?, mod_dt = GETDATE() "
                            "WHERE h_id = ? AND cs_id = ? AND live_yn = 'Y'", a["cs_add_pnt"], a["cs_merge_id"], user_id, h_id, o["cs_id"])
                merged += 1
            conn.commit()   # [2026-12-03 잠금] 묶음마다 커밋 — 전에는 고른 묶음 전부를 한 트랜잭션에 넣어 끝날 때까지 그 고객들을 잡아 포스 포인트 적립이 기다렸다
            done = gi
    except Exception as e:
        conn.rollback()
        if done:
            raise RuntimeError(f"{done}묶음은 통합했고, {done + 1}번째 묶음에서 멈췄습니다. [미리보기]를 다시 눌러 남은 묶음을 확인하세요. ({e})") from e
        raise
    return {"groups": len(groups), "merged": merged}
