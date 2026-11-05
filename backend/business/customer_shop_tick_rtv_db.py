"""
customer_shop_tick_rtv_db.py  –  매장 선/미수 현황 DB 모듈 (고객관리 > 매장 선/미수 현황)

PB 원본: w_customer_shop_tick_rtv (ccCustomer.pbl) — 조회 전용 5탭 (2026-10-20 사용자 결정: webCC CustomerCredit 대신 PB 그대로)
  탭1 '미수 고객 내역'   d_bsn_cs_tick_shop_rtv           (h, s, shop)            — 고객별 미수·선수 잔액(기간 없음)
  탭2 '매장별 미수 내역' d_bsn_cs_tick_shop_term_rtv      (h, s, shop, fm, to)    — 브랜드 필수(PB f_msg 402)
  탭3 '미수 세부 내역'   d_bsn_cs_tick_shop_term_list_rtv (h, s, shop, fm, to)    — 결제수단 체크·고객명 검색, 줄마다 [내역보기]
        → 팝업 d_bsn_cs_tick_shop_term_list_rtv_pop (h, s, shop, fm_dt=그 줄 일자, bct_no=그 줄 번호) — PB w_customer_shop_tick_rtv_pop
  탭4 '고객별 잔액현황'  d_bsn_cs_tick_shop_term_sum_rtv  (h, s, shop, fm, to)    — 0원 제외 체크 3개·고객명 검색
  탭5 '월별 내역'        d_bsn_cs_tick_shop_month_rtv     (h, s, shop, 월 1일, 말일) — 교차표(매장 × 날짜, 미수·입금) → 여기서 펼침
PB SQL 그대로(pbdw). 탭1~4·팝업은 PbGrid, 탭5 는 DataGrid.

PB ue_filter (결과 안 거르기) — 이름을 가려 보내므로 서버에서 원래 값으로 거른다:
  탭3: 고객명 LIKE '%X%', 결제수단 bct_crg_st IN (체크한 것: 사용 S·현금 C·카드 D·온라인 O)
  탭4: 고객명, 매장 잔액(cal_bal)≠0 · 실 선수금 잔액(cal_pre_amt)≠0 · 실 미수금 잔액(cal_tick_amt)≠0 — PB 계산식 그대로
개인정보: 보이는 칸(+계산식이 쓰는 칸·팝업에 필요한 키)만, 고객명·전화·이관 대상 이름 가림. 원본은 권한자 요청 때만.
"""

import pyodbc

from mask_utils import mask_customer_cols, mask_name
from pbdw import pbdw_db

DW = {1: "d_bsn_cs_tick_shop_rtv", 2: "d_bsn_cs_tick_shop_term_rtv", 3: "d_bsn_cs_tick_shop_term_list_rtv",
      4: "d_bsn_cs_tick_shop_term_sum_rtv", 5: "d_bsn_cs_tick_shop_month_rtv"}
DW_POP = "d_bsn_cs_tick_shop_term_list_rtv_pop"
_EXTRA_MASK = {"trans_nm": mask_name}                       # 이관 대상 고객 이름
_POP_KEYS = ("shop_shop_id", "bsn_dt", "bsn_cs_tick_bct_no")  # 탭3 [내역보기] 에 필요한 키 (화면에는 안 보임)


def _n(v) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def _cal(r: dict) -> dict:
    """PB 탭4 계산식: cal_bal = ABS(out + pre_out + trans_out - trans_in - in - pre_in), cal_pre_amt / cal_tick_amt = cs_shop_tick_amt 음수/양수의 절댓값"""
    t = _n(r.get("cs_shop_tick_amt"))
    return {"cal_bal": abs(_n(r.get("out_amt")) + _n(r.get("pre_out_amt")) + _n(r.get("trans_out_amt"))
                           - _n(r.get("trans_in_amt")) - _n(r.get("in_amt")) - _n(r.get("pre_in_amt"))),
            "cal_pre_amt": abs(t) if t < 0 else 0, "cal_tick_amt": abs(t) if t > 0 else 0}


def fetch_tab(conn: pyodbc.Connection, tab: int, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str,
              kw_nm: str, crg: list, nz_bal: bool, nz_pre: bool, nz_tick: bool, unmask: bool) -> dict:
    dw = DW[tab]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id} if tab == 1 else \
           {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    raw = pbdw_db.retrieve(conn, dw, args, by_name=(tab == 5),      # 교차표는 SQL 결과 칸 이름으로
                           seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))   # [2026-10-21] 선/미수 원장 매장 목록 IN
    kw = kw_nm.upper()
    out = []
    for r in raw:
        if tab in (3, 4) and kw and kw not in str(r.get("cs_nm") or "").upper():
            continue
        if tab == 3 and crg and (r.get("bsn_cs_tick_bct_crg_st") or "").strip() not in crg:
            continue
        if tab == 4 and (nz_bal or nz_pre or nz_tick):
            c = _cal(r)
            if (nz_bal and c["cal_bal"] == 0) or (nz_pre and c["cal_pre_amt"] == 0) or (nz_tick and c["cal_tick_amt"] == 0):
                continue
        out.append(r)
    if tab == 5:
        return {"dw": dw, "args": args, **_pivot(out)}
    keep = pbdw_db.visible_columns(dw, extra=_POP_KEYS if tab == 3 else ())
    rows = [mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask, extra=_EXTRA_MASK) for r in out]
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


def _pivot(src: list) -> dict:
    """PB 교차표: columns = bsn_dt(일 'DD'), rows = (shop_id, shop_nm), values = 미수(out_amt)·입금(in_amt) + 매장별 합계(crosstabsum)
    SQL 결과 칸 이름(by_name): shop_id, shop_nm, bsn_dt, out_amt, in_amt"""
    days = sorted({str(r.get("bsn_dt") or "").strip() for r in src if r.get("bsn_dt") is not None})
    rows = {}
    for r in src:
        key = (r.get("shop_id"), r.get("shop_nm"))
        row = rows.setdefault(key, {"shop_shop_id": key[0], "shop_shop_nm": key[1], "tot_out": 0, "tot_in": 0})
        d = str(r.get("bsn_dt") or "").strip()
        o, i = _n(r.get("out_amt")), _n(r.get("in_amt"))
        row[f"d{d}_out"] = row.get(f"d{d}_out", 0) + o
        row[f"d{d}_in"] = row.get(f"d{d}_in", 0) + i
        row["tot_out"] += o
        row["tot_in"] += i
    out = sorted(rows.values(), key=lambda x: (str(x["shop_shop_id"] or ""), str(x["shop_shop_nm"] or "")))   # PB sort
    return {"days": days, "rows": out}


def fetch_pop(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str, bct_no: int, unmask: bool) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": bsn_dt, "bct_no": bct_no}
    keep = pbdw_db.visible_columns(DW_POP)
    rows = [mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask, extra=_EXTRA_MASK)
            for r in pbdw_db.retrieve(conn, DW_POP, args)]
    return {"dw": DW_POP, "args": args, "rows": rows, "nested": {}}
