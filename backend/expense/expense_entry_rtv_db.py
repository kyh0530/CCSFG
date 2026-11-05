"""
expense_entry_rtv_db.py  –  입출금 분석 조회 DB 모듈 (입출금관리 > 일자별 분석 · 계정/일자별 분석)  [CCSFG 2026-10-21]

PB 원본 (ccexpense.pbl, 조회 전용 — ue_save·update 없음). 인자 모두 (h_id, s_id, shop_id, fm_dt, to_dt, epse_dps_yn, live_yn)
  w_expense_entry_day '일자별 분석'      탭 '세부내역' d_expense_entry_day      — 입출금 한 건씩
  w_expense_entry     '계정/일자별 분석' 탭 '계정별'   d_expense_entry_id       — 계정별 건수·입금·출금 합계
                                         탭 '일자별'   d_expense_entry_day_sum  — 일자별 〃
  PB ue_retrieve: 브랜드·매장 필수(f_msg 402·401), epse_dps_yn = 라디오 전체 '' / 입금 'Y' / 출금 'N'
    live_yn: 일자별 분석은 '전체조회' 체크 'Y'(삭제한 내역까지) / 아니면 'N'(사용 중만) — SQL: live_yn = CASE :live_yn WHEN 'Y' THEN live_yn ELSE 'Y' END
             계정/일자별 분석은 PB 가 항상 'Y' 를 넘김 → 삭제한 내역도 합계에 들어감 (PB 그대로, 개발 이력에 기록)
PB SQL 그대로 실행(pbdw), 화면은 PbGrid (frontend/src/ExpenseEntryRtv.jsx).

개인정보 (d_expense_entry_day 에 일용직 칸이 보임):
  - 전화번호(suser_tel_nb) 가운데 가림 (mask_utils.mask_tel)
  - 'suser_rgst_nb' 칸: PB 제목 '주민번호'(이 화면) / '전자문서번호'(매장별 입출금 분석) — 같은 칸을 두 용도로 씀.
    값이 주민번호 꼴(숫자 13자리)이면 앞 6자리만 남기고 가림, 그 외(문서 번호 등)는 그대로.
DB 부하: EXPENSE_ENTRY Seek (docs/tools/pbdw_check.py) — 매장 필수라 매장 조건이 항상 걸림.
"""

import pyodbc

from mask_utils import mask_tel
from pbdw import pbdw_db

DW = {
    "day": "d_expense_entry_day",
    "id": "d_expense_entry_id",
    "day_sum": "d_expense_entry_day_sum",
}


def mask_rgst(v):
    """주민번호 꼴(숫자 13자리)이면 900101-******* , 아니면 그대로"""
    s = "" if v is None else str(v).strip()
    digits = "".join(c for c in s if c.isdigit())
    if len(digits) == 13 and len(s) <= 14:
        return digits[:6] + "-*******"
    return v


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str,
          epse_dps_yn: str, live_yn: str) -> dict:
    dw = DW[kind]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt,
            "epse_dps_yn": epse_dps_yn, "live_yn": live_yn}
    keep = pbdw_db.visible_columns(dw)
    rows = [_mask_row({k: v for k, v in r.items() if k in keep}) for r in pbdw_db.retrieve(conn, dw, args)]
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


def _mask_row(r: dict) -> dict:
    """일용직 전화·주민번호 꼴 가림 — 일자별 분석·매장별 입출금 분석 공통"""
    if r.get("expense_entry_suser_tel_nb"):
        r["expense_entry_suser_tel_nb"] = mask_tel(r["expense_entry_suser_tel_nb"])
    if r.get("expense_entry_suser_rgst_nb"):
        r["expense_entry_suser_rgst_nb"] = mask_rgst(r["expense_entry_suser_rgst_nb"])
    return r


# ───────── 매장별 입출금 분석 (w_expense_entry_shop_rtv) — 조회 탭 5개 [2026-10-26] ─────────
# PB ue_retrieve: 본사만 필수(브랜드·매장 빈값·'ALL' 허용), 인자 (h, s, shop, 시작, 끝, epse_dps_yn, live_yn)
#   탭1 계정별 d_expense_entry_id_shop_rtv · 탭2 일자별 d_expense_entry_day_sum_shop_rtv (라디오 입금/출금/전체 + '전체조회')
#   탭3 매장별 세부 내역 d_expense_entry_shop_dtl_rtv — '결제예정' 체크 시 기간 = 예정 시작 2개월 전 ~ 예정 끝 달 말일(PB)
#   탭4 결제내역 d_expense_entry_shop_dtl_amt_rtv (+ 결제예정 기간 cfm_dt·cfm_to_dt, PB 는 live_yn '' 로 부름)
#   탭5 미등록 통장 내역 d_bank_entry_compare_shop → _day(고른 매장) → _dtl(고른 일자)
#   화면 거르기(ue_filter_all)는 프론트에서. 저장(탭3 정산 확인·통장매칭 정산·전표 생성)은 2단계.
# 매장 'ALL' 은 EXPENSE_ENTRY 를 매장 목록 IN 으로(seek_shops), 브랜드가 비면 브랜드별로 나눠 조회.
# 응답: 보이는 칸 + 거르기·예금주 파일·인쇄에 쓰는 칸, 일용직 전화·주민번호 꼴은 가림(_mask_row)
SHOP_DW = {
    "id": "d_expense_entry_id_shop_rtv",
    "day_sum": "d_expense_entry_day_sum_shop_rtv",
    "dtl": "d_expense_entry_shop_dtl_rtv",
    "amt": "d_expense_entry_shop_dtl_amt_rtv",
    "bank_shop": "d_bank_entry_compare_shop",
    "bank_day": "d_bank_entry_compare_day",
    "bank_dtl": "d_bank_entry_compare_dtl",
}
PRINT_DW = "d_expense_entry_shop_dtl_rtv_print"
_SHOP_EXTRA = {"shop_memo", "eps_nm", "expense_entry_memo", "epse_trd_nm", "epse_out_amt", "epse_pay_amt",
               "epse_crg_cfm_dt", "epse_cfm_yn", "dpte_bill_no", "epse_crg_cfm_st", "expense_entry_epse_crg_st",
               "epse_bankbook_yn", "epse_bank_nm", "epse_anum", "epse_bank_onr_nm", "h_id", "s_id", "shop_id", "bsn_dt"}


def fetch_shop(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str,
               epse_dps_yn: str = "", live_yn: str = "N", cfm_dt: str = None, cfm_to_dt: str = None) -> dict:
    from common_db import brand_ids_for_seek
    dw = SHOP_DW[kind]
    base = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    if kind in ("id", "day_sum", "dtl", "amt"):
        base.update({"epse_dps_yn": epse_dps_yn, "live_yn": live_yn})
    if kind == "amt":
        base.update({"live_yn": "", "cfm_dt": cfm_dt, "cfm_to_dt": cfm_to_dt})
    if kind == "bank_shop":
        base["b_id"] = b_id
    if kind == "bank_dtl":
        base = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt}
    keep = pbdw_db.visible_columns(dw) | _SHOP_EXTRA
    if kind == "dtl":   # [내역 인쇄] 양식이 쓰는 칸도
        keep |= pbdw_db.visible_columns(PRINT_DW)
    rows = []
    brands = [s_id] if kind in ("bank_day", "bank_dtl") else brand_ids_for_seek(conn, h_id, s_id)
    for sid in brands:
        args = {**base, "s_id": sid}
        seek = pbdw_db.seek_shops_for(conn, dw, h_id, sid, shop_id) if shop_id == "ALL" else None
        rows += [_mask_row({k: v for k, v in r.items() if k in keep}) for r in pbdw_db.retrieve(conn, dw, args, seek_shops=seek)]
    return {"dw": dw, "args": {**base}, "rows": rows, "nested": {}}


# ───────── 일용직 근태조회 (w_suw_expense_cret, 근태관리) — 조회 전용 [2026-10-26] ─────────
# PB: 보이는 탭 '일자별 일용 근태 조회' d_suw_expense_entry_day (h, s, shop, 시작, 끝, live_yn) — 브랜드 필수(f_msg 402), 매장 'ALL' 허용
#   live_yn: 라디오 정상 'Y'(기본) / 취소 'N' / 전체 'A'. 탭2 '월별 근태 등록'은 PB 에서 숨김, 저장·신규는 PB 가 막아 둠(f_msg 604·601)
#   일용직 계정(expense.EPS_SUSER_YN = 'Y')의 입출금 — 전화·주민번호 꼴은 가림(_mask_row, 일자별 분석과 같음)
SUW_DW = "d_suw_expense_entry_day"


def fetch_suw_day(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, live_yn: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt, "live_yn": live_yn}
    keep = pbdw_db.visible_columns(SUW_DW)
    seek = pbdw_db.seek_shops_for(conn, SUW_DW, h_id, s_id, shop_id) if shop_id == "ALL" else None
    rows = [_mask_row({k: v for k, v in r.items() if k in keep}) for r in pbdw_db.retrieve(conn, SUW_DW, args, seek_shops=seek)]
    return {"dw": SUW_DW, "args": args, "rows": rows, "nested": {}}
