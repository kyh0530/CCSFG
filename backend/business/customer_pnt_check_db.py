"""
customer_pnt_check_db.py  –  고객포인트 검증 DB 모듈 (환경관리 > 고객포인트 검증)  [CCSFG 2026-11-05]

PB 원본: w_customer_pnt_check (ccCustomer.pbl) / 메뉴 m_cs_pnt_check — 개발자용 포인트 정비 도구 (PB 메뉴는 suserid CC 만, 창은 A·P)
  왼쪽 dw_cs d_customer_pnt_check_main(h) — 본사 고객 전부(CUSTOMER 133만 행) + 이름·전화·ID·포인트 조건 거르기
  오른쪽 dw_1 d_customer_entry_pnt_check_detail(h, cs_id) — 고른 고객의 포인트 내역(CUSTOMER_ENTRY 1,349만 행), 정렬 일자↑·영수증번호↓
  [포인트 검수](PB cb_3): 내역을 위에서부터 다시 계산 — 첫 줄 누적=유효=적립, 이후 사용 포인트가 0 인 줄은 유효 = 앞 줄 유효 + 적립(누적도 같은 값),
                         사용한 줄은 그대로 / 고객 적립 합계 = 마지막 줄 누적, 유효 포인트 = 마지막 줄 유효  (꺼진(live N) 줄의 적립은 0 으로 봄 — PB SQL)
  [저장]: 내역(CUSTOMER_ENTRY)·고객(CUSTOMER) 고친 값 저장, 고객 줄은 mod
웹에서 바꾼 것 (운영 고객 자료를 직접 고치는 도구라 범위를 좁힘):
  - 권한: 아이디가 CC·CCSFG 인 주인 계정만 (common_db.is_cc_owner — 개발 이력·SQL 보기와 같음)
  - 고객 목록: 본사 고객 전부 대신 공용 고객 찾기(/api/customer-pick/customers — 서버 검색, 가린 값)
  - 한 번에 고객 한 명: [포인트 검수]도 고른 고객만 (PB 는 목록의 모든 고객을 돌며 계산 — 'customer_entry 풀스캔' 경고가 있던 기능)
  - 고칠 수 있는 칸: 고객 = 적립·사용·유효 포인트 / 내역 = 적립·사용·누적·유효 포인트·사용 여부·Memo (PB 는 모든 칸)
    내역 새 줄 넣기는 뺌(PB 번호 계산이 그날 본사 줄 번호 하나에서 빼는 방식이라 겹칠 수 있음)
  - 저장은 바뀐 칸만 (PB 화면은 꺼진 줄의 적립을 0 으로 보여 줘, 그 줄을 고치면 적립이 0 으로 저장되던 것을 막음)
"""

from decimal import Decimal

import pyodbc

from common_db import check_varchar_bytes
from mask_utils import mask_customer_cols

ENTRY_COLS = ["h_id", "s_id", "b_id", "shop_id", "bsn_dt", "cse_no", "cs_id", "cse_input_st", "cse_st", "cse_dt", "cse_bsn_dt", "cse_bsn_no",
              "cse_amt", "cse_add_pnt", "cse_use_pnt", "cse_acc_pnt", "cse_avb_pnt", "live_yn", "memo", "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"]
ENTRY_EDIT = ("cse_add_pnt", "cse_use_pnt", "cse_acc_pnt", "cse_avb_pnt", "live_yn", "memo")
CS_EDIT = ("cs_add_pnt", "cs_use_pnt", "cs_avb_pnt")
_EKEY = "h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND cse_no = ?"
_LABEL = {"cse_add_pnt": "적립", "cse_use_pnt": "사용", "cse_acc_pnt": "누적", "cse_avb_pnt": "유효",
          "cs_add_pnt": "적립 포인트", "cs_use_pnt": "사용 포인트", "cs_avb_pnt": "유효 포인트"}


def _v(v):
    if hasattr(v, "isoformat"):
        return v.isoformat()
    if isinstance(v, Decimal):
        return int(v) if v == int(v) else float(v)
    return v


def fetch(conn: pyodbc.Connection, h_id: str, cs_id: str, unmask: bool = False) -> dict:
    cur = conn.cursor()
    cur.execute("SELECT cs_id, s_id, shop_id, cs_nm, cs_mst_tel, live_yn, ISNULL(cs_add_pnt, 0), ISNULL(cs_use_pnt, 0), ISNULL(cs_avb_pnt, 0), "
                "mod_usrid, mod_dt FROM customer WITH(NOLOCK) WHERE h_id = ? AND cs_id = ?", h_id, cs_id)
    r = cur.fetchone()
    if not r:
        raise ValueError("고객을 찾을 수 없습니다. 다시 조회하세요.")
    cs = mask_customer_cols(dict(zip(["cs_id", "s_id", "shop_id", "cs_nm", "cs_mst_tel", "live_yn", "cs_add_pnt", "cs_use_pnt", "cs_avb_pnt",
                                      "mod_usrid", "mod_dt"], [_v(x) for x in r])), unmask=unmask)
    # PB d_customer_entry_pnt_check_detail — (h, cs_id) 인덱스 customer_entry_sp, 꺼진 줄 적립은 0 으로 보임
    sel = ", ".join("CASE WHEN live_yn = 'N' THEN 0 ELSE cse_add_pnt END" if c == "cse_add_pnt" else c for c in ENTRY_COLS)
    cur.execute(f"SELECT {sel}, cse_add_pnt FROM customer_entry WITH(NOLOCK) WHERE h_id = ? AND cs_id = ? ORDER BY bsn_dt, cse_bsn_no DESC",
                h_id, cs_id)
    rows = []
    for x in cur.fetchall():
        d = {c: _v(v) for c, v in zip(ENTRY_COLS, x)}
        d["_raw_add"] = _v(x[len(ENTRY_COLS)])   # 꺼진 줄의 실제 적립 (저장 때 덮지 않게)
        rows.append(d)
    return {"customer": cs, "rows": rows, "args": {"h_id": h_id, "cs_id": cs_id}}


def recompute(rows: list) -> tuple:
    """PB cb_3 '포인트 검수' — rows 는 화면 순서(일자↑·영수증번호↓). 반환: (고친 rows, 고객 적립 합계, 유효 포인트)"""
    out, avb, acc = [], 0, 0
    for i, r in enumerate(rows):
        n = dict(r)
        add = float(n.get("cse_add_pnt") or 0)
        use = float(n.get("cse_use_pnt") or 0)
        if i == 0:
            n["cse_acc_pnt"], n["cse_avb_pnt"] = add, add
        elif use == 0:
            n["cse_avb_pnt"] = avb + add
            n["cse_acc_pnt"] = avb + add
        avb, acc = float(n.get("cse_avb_pnt") or 0), float(n.get("cse_acc_pnt") or 0)
        out.append(n)
    return out, acc, avb


def _num(label, v):
    try:
        return round(float(str(v if v not in (None, "") else 0).replace(",", "")), 2)
    except ValueError:
        raise ValueError(f"{label}은(는) 숫자로 입력하세요.") from None


def save(conn: pyodbc.Connection, h_id: str, user_id: str, cs_id: str, customer: dict, entries: list) -> dict:
    """customer: {cs_add_pnt, cs_use_pnt, cs_avb_pnt} 중 바뀐 칸 / entries: [{_line, s_id, shop_id, bsn_dt, cse_no, 바뀐 칸…}]"""
    cur = conn.cursor()
    upd = 0
    try:
        for i, e in enumerate(entries or [], 1):
            ln = e.get("_line") or i
            sets, p = [], []
            for c in ENTRY_EDIT:
                if c not in e:
                    continue
                if c == "live_yn":
                    v = "N" if str(e[c] or "Y").upper() == "N" else "Y"
                elif c == "memo":
                    v = str(e[c] or "").strip() or None
                    if v:
                        check_varchar_bytes([(f"{ln}Line Memo", v, 200)])
                else:
                    v = _num(f"{ln}Line {_LABEL[c]}", e[c])
                sets.append(f"{c} = ?")
                p.append(v)
            if not sets:
                continue
            cur.execute(f"UPDATE customer_entry SET {', '.join(sets)}, mod_usrid = ?, mod_dt = GETDATE() WHERE {_EKEY} AND cs_id = ?",
                        *p, user_id, h_id, str(e.get("s_id") or ""), str(e.get("shop_id") or ""), str(e.get("bsn_dt") or "")[:19].replace("T", " "),
                        int(e.get("cse_no")), cs_id)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        sets, p = [], []
        for c in CS_EDIT:
            if c in (customer or {}):
                sets.append(f"{c} = ?")
                p.append(_num(_LABEL[c], customer[c]))
        if sets:   # PB ue_dw_validation — 고친 고객 줄 mod
            cur.execute(f"UPDATE customer SET {', '.join(sets)}, mod_usrid = ?, mod_dt = GETDATE() WHERE h_id = ? AND cs_id = ?", *p, user_id, h_id, cs_id)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd}
