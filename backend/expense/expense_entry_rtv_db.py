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
               "epse_bankbook_yn", "epse_bank_nm", "epse_anum", "epse_bank_onr_nm", "h_id", "s_id", "shop_id", "bsn_dt",
               "expense_entry_h_id", "expense_entry_shop_id"}   # [2026-11-13] 줄 키 (전표생성·첨부파일 창)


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


# ── [CCSFG 2026-11-13] 매장별 세부 내역 [전표생성] — PB w_expense_entry_shop_rtv pb_1 · wf_dpte_bill_cret 그대로 ──
#   조건(PB): 표에 보이는 줄이 있어야 · CFM '승인' 으로 거른 상태 · 부서 선택 · 확인 후
#   표에 보이는 줄 중 기안전표번호(dpte_bill_no)가 없는 줄마다 DEPARTMENT_ENTRY 1건:
#     기안일 = 결제예정 시작일(dp_1), 기안번호 = 그날 MAX(dpte_no)+1 …, s_id 'ALL', 매장 = 그 줄 매장, 부서 = 고른 부서,
#     상태 dpte_st 'E', 등록유형 dpte_cret_st 'E', 명칭·세부명칭 = 계정명, 내용 = 메모, 금액 = 출금액,
#     기안 확정일·계산서일(etax_dt) = 결제예정일, 사업자번호 = 업체 사업자번호, 은행·계좌·예금주·업체, memo = 기안문서번호(suser_rgst_nb), sort_no 1
#   그 줄 EXPENSE_ENTRY.dpte_bill_no = 'YYYYMMDD' + 기안번호 3자리. 만들 줄이 없으면 '기안 전표 생성 자료가 없습니다.'
#   웹에서 바꾼 점: 화면이 보낸 줄의 키로 서버가 다시 읽어 만든다(화면 값 믿지 않음), CFM 승인이 아닌 줄·이미 번호가 있는 줄은 건너뜀,
#     같은 줄을 동시에 두 번 만들지 않게 UPDATE 에 '번호 없음' 조건, 글자 길이 확인.
_BILL_SQL = """
SELECT e.h_id, e.s_id, e.shop_id, e.bsn_dt, e.eps_no, ISNULL(x.eps_nm, '') AS eps_nm, ISNULL(e.memo, '') AS memo,
       CASE WHEN ISNULL(e.epse_dps_yn, 'Y') = 'N' THEN e.epse_real_amt ELSE 0 END AS epse_out_amt,
       ISNULL(e.epse_crg_cfm_dt, e.bsn_dt) AS cfm_dt, ISNULL(e.epse_bank_nm, '') AS bank_nm, ISNULL(e.epse_anum, '') AS anum,
       ISNULL(e.epse_bank_onr_nm, '') AS onr_nm, e.epse_trd_biz_no AS biz_no, e.epse_trd_nm AS trd_nm, e.suser_rgst_nb AS edoc_no,
       ISNULL(e.dpte_bill_no, '') AS dpte_bill_no, ISNULL(e.epse_cfm_yn, 'N') AS epse_cfm_yn
  FROM expense_entry e WITH(NOLOCK)
  OUTER APPLY (SELECT TOP 1 eps_nm FROM expense WITH(NOLOCK)
                WHERE expense.h_id = e.h_id AND expense.s_id = e.s_id AND expense.eps_id = e.eps_id AND expense.shop_id = 'ALL') x
 WHERE e.h_id = ? AND e.s_id = ? AND e.shop_id = ? AND e.bsn_dt = ? AND e.eps_no = ?
"""
DPTE_BYTES = {"dpte_nm": (100, "계정명"), "dpte_content": (1000, "메모"), "memo": (200, "기안문서번호"),
              "epse_bank_nm": (50, "은행"), "epse_anum": (50, "계좌번호"), "epse_bank_onr_nm": (50, "예금주"),
              "epse_trd_biz_no": (15, "사업자번호"), "epse_trd_nm": (50, "업체명")}


def create_dpte_bills(conn: pyodbc.Connection, h_id: str, dpt_id: str, cret_dt: str, keys: list, user: str) -> dict:
    from datetime import datetime
    from common_db import check_varchar_bytes
    if not keys:
        raise ValueError("조회된 자료가 없습니다.")   # PB 문구
    if not dpt_id:
        raise ValueError("전표생성을 하려면 반드시 부서선택을 해야합니다.")   # PB 문구
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    src = []
    for k in keys:
        cur.execute(_BILL_SQL, h_id, str(k.get("s_id") or ""), str(k.get("shop_id") or ""), str(k.get("bsn_dt") or "")[:10], int(k.get("eps_no") or 0))
        cols = [d[0].lower() for d in cur.description]
        r = cur.fetchone()
        if r:
            src.append(dict(zip(cols, r)))
    todo = [r for r in src if not str(r["dpte_bill_no"]).strip() and str(r["epse_cfm_yn"]).strip() == "Y"]
    if not todo:
        raise ValueError("기안 전표 생성 자료가 없습니다.")   # PB 문구
    cur.execute("SELECT ISNULL(MAX(dpte_no), 0) FROM department_entry WITH(NOLOCK) WHERE h_id = ? AND dpte_dt = ?", h_id, cret_dt)
    no = int(cur.fetchone()[0] or 0)
    made = 0
    try:
        for r in todo:
            no += 1
            v = {"dpte_nm": str(r["eps_nm"] or "").strip(), "dpte_content": str(r["memo"] or ""), "memo": (str(r["edoc_no"] or "").strip() or None),
                 "epse_bank_nm": str(r["bank_nm"] or "").strip() or None, "epse_anum": str(r["anum"] or "").strip() or None,
                 "epse_bank_onr_nm": str(r["onr_nm"] or "").strip() or None, "epse_trd_biz_no": (str(r["biz_no"] or "").strip() or None),
                 "epse_trd_nm": (str(r["trd_nm"] or "").strip() or None)}
            check_varchar_bytes([(f"{str(r['bsn_dt'])[:10]} {r['eps_no']}번 {lb}", v.get(c), n) for c, (n, lb) in DPTE_BYTES.items()])
            cur.execute("""
                INSERT INTO department_entry
                       (h_id, s_id, shop_id, dpte_dt, dpte_no, dpt_id, dpte_st, dpte_nm, dpte_sub_nm, dpte_content, dpte_notice_amt,
                        dpte_cfm_dt, etax_dt, dpte_mst_trd_biz_no, dpte_cret_st, sort_no, live_yn, cret_dt, cret_usrid, dpte_cret_usrid,
                        epse_bank_nm, epse_anum, epse_bank_onr_nm, epse_trd_biz_no, epse_trd_nm, memo)
                VALUES (?, 'ALL', ?, ?, ?, ?, 'E', ?, ?, ?, ?, ?, ?, ?, 'E', 1, 'Y', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, h_id, r["shop_id"], cret_dt, no, dpt_id, v["dpte_nm"], v["dpte_nm"], v["dpte_content"], r["epse_out_amt"],
                 r["cfm_dt"], r["cfm_dt"], v["epse_trd_biz_no"], now, user, user,
                 v["epse_bank_nm"], v["epse_anum"], v["epse_bank_onr_nm"], v["epse_trd_biz_no"], v["epse_trd_nm"], v["memo"])
            bill = cret_dt.replace("-", "") + f"{no:03d}"
            cur.execute("""
                UPDATE expense_entry SET dpte_bill_no = ?, mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ? AND (dpte_bill_no IS NULL OR dpte_bill_no = '')
            """, bill, user, now, r["h_id"], r["s_id"], r["shop_id"], r["bsn_dt"], r["eps_no"])
            if cur.rowcount != 1:
                raise ValueError(f"{str(r['bsn_dt'])[:10]} {r['eps_no']}번: 이미 전표가 만들어졌습니다. 다시 조회하세요.")
            made += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"created": made, "skipped": len(keys) - made}


# ── [CCSFG 2026-11-16] 매장별 세부 내역 저장(PB ue_save tabpage_3) · [통장매칭 정산](PB pb_6) ──
#   저장 칸(PB d_expense_entry_shop_dtl_rtv 의 입력 칸): 통장 epse_bankbook_yn · 결제예정일 epse_crg_cfm_dt(CFM 승인 줄은 PB 잠김) ·
#     CFM epse_cfm_yn · 증빙여부 info · 전자문서번호 suser_rgst_nb · 통장 일련번호 be_no · 은행명 · 계좌번호 · 예금주  → 고친 줄 UPDATE + mod
#   통장매칭 정산: '결제예정' 체크 + 시작=끝 하루, 그날 통장 거래(d_bank_entry_cret, 입출금 대상 sb_epse_yn='Y') 중
#     ① 같은 매장·같은 출금액·아직 안 쓴(be_finish_yn<>'Y') 거래 → ② 없으면 거래 상대 이름 = 예금주·같은 금액 거래
#     맞으면 입출금 be_no·epse_bankbook_yn 'Y', 통장 거래 be_finish_yn 'Y'·be_finish_id 'EXPENSE_ENTRY'. 이미 매칭된 줄은 건드리지 않음.
#   웹에서 바꾼 점: ② 에도 '아직 안 쓴 거래' 조건(PB 는 없어 한 거래가 두 줄에 매칭될 수 있음), 서버가 줄 키로 다시 읽어 매칭,
#     PB 통장 거래 SQL 의 SHOP_BANKBOOK_ENTRY 조인(표시용 분류명, 전체 훑음)은 매칭에 안 쓰여 뺌.
DTL_BYTES = {"info": (200, "증빙여부"), "suser_rgst_nb": (20, "전자문서번호"), "epse_bank_nm": (50, "은행명"),
             "epse_anum": (50, "계좌번호"), "epse_bank_onr_nm": (50, "예금주")}
_KEY_SQL = """
SELECT e.h_id, e.s_id, e.shop_id, e.bsn_dt, e.eps_no,
       CASE WHEN ISNULL(e.epse_dps_yn, 'Y') = 'N' THEN e.epse_real_amt ELSE 0 END AS epse_out_amt,
       ISNULL(e.epse_bank_onr_nm, '') AS onr_nm, ISNULL(e.epse_bankbook_yn, 'N') AS bankbook_yn
  FROM expense_entry e WITH(NOLOCK)
 WHERE e.h_id = ? AND e.s_id = ? AND e.shop_id = ? AND e.bsn_dt = ? AND e.eps_no = ?
"""
_BANK_SQL = """
SELECT be.biz_id, be.be_no, BB.shop_id, ISNULL(be.be_tr_nm, '') AS be_tr_nm, ISNULL(be.be_out_amt, 0) AS be_out_amt,
       ISNULL(be.be_finish_yn, 'N') AS be_finish_yn
  FROM bank_entry be WITH(NOLOCK)
  JOIN (SELECT shop.h_id, shop.shop_id, sb_anum, ISNULL(sb_in_view_yn, 'N') AS sb_in_view_yn, ISNULL(sb_out_view_yn, 'N') AS sb_out_view_yn,
               ISNULL(sb_epse_yn, 'N') AS sb_epse_yn
          FROM shop WITH(NOLOCK), shop_bankbook WITH(NOLOCK)
         WHERE shop.h_id = shop_bankbook.h_id AND shop.s_id = shop_bankbook.s_id AND shop.shop_id = shop_bankbook.shop_id
           AND shop_bankbook.live_yn = 'Y' AND shop.h_id = ?) BB ON be.be_anum = BB.sb_anum AND be.h_id = BB.h_id
 WHERE be.h_id = ? AND be.s_id = 'ALL' AND be.shop_id = 'ALL' AND be.be_dt BETWEEN ? AND ? AND be.live_yn = 'Y'
   AND ISNULL(be.be_in_amt, 0) = CASE WHEN BB.sb_in_view_yn = 'N' THEN 0 ELSE ISNULL(be.be_in_amt, 0) END
   AND ISNULL(be.be_out_amt, 0) = CASE WHEN BB.sb_out_view_yn = 'N' THEN 0 ELSE ISNULL(be.be_out_amt, 0) END
   AND BB.sb_epse_yn = 'Y'
"""


def _key_args(h_id, k):
    return h_id, str(k.get("s_id") or ""), str(k.get("shop_id") or ""), str(k.get("bsn_dt") or "")[:10], int(k.get("eps_no") or 0)


def save_dtl(conn: pyodbc.Connection, h_id: str, rows: list, user: str) -> dict:
    from datetime import datetime
    from common_db import check_varchar_bytes
    if not rows:
        raise ValueError("변경된 자료가 없습니다.")
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    n = 0
    try:
        for r in rows:
            key = _key_args(h_id, r)
            lb = f"{key[3]} {key[4]}번"
            v = {k: (str(r.get(k) or "").strip() or None) for k in DTL_BYTES}
            check_varchar_bytes([(f"{lb} {nm}", v[k], nb) for k, (nb, nm) in DTL_BYTES.items()])
            be = str(r.get("be_no") if r.get("be_no") is not None else "").replace(",", "").strip()
            if be and not be.isdigit():
                raise ValueError(f"{lb} 통장 일련번호는 숫자로 입력하세요.")
            cfm_dt = str(r.get("epse_crg_cfm_dt") or "")[:10] or None
            cur.execute("""
                UPDATE expense_entry
                   SET epse_bankbook_yn = ?, epse_crg_cfm_dt = ?, epse_cfm_yn = ?, info = ?, suser_rgst_nb = ?, be_no = ?,
                       epse_bank_nm = ?, epse_anum = ?, epse_bank_onr_nm = ?, mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?
            """, "Y" if r.get("epse_bankbook_yn") == "Y" else "N", cfm_dt, "Y" if r.get("epse_cfm_yn") == "Y" else "N",
                 v["info"], v["suser_rgst_nb"], int(be) if be else None, v["epse_bank_nm"], v["epse_anum"], v["epse_bank_onr_nm"],
                 user, now, *key)
            if cur.rowcount != 1:
                raise ValueError(f"{lb}: 자료가 없습니다. 다시 조회하세요.")
            n += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": n}


def bankbook_match(conn: pyodbc.Connection, h_id: str, cfm_dt: str, keys: list, apply: bool, user: str) -> dict:
    from datetime import datetime
    cur = conn.cursor()
    cur.execute(_BANK_SQL, h_id, h_id, cfm_dt, cfm_dt)
    cols = [d[0].lower() for d in cur.description]
    bank = [dict(zip(cols, r)) for r in cur.fetchall()]
    if not bank:
        raise ValueError("통장 거래 내역이 없습니다.")   # PB 문구
    pairs = []
    for k in keys:
        cur.execute(_KEY_SQL, *_key_args(h_id, k))
        kc = [d[0].lower() for d in cur.description]
        row = cur.fetchone()
        if not row:
            continue
        e = dict(zip(kc, row))
        if str(e["bankbook_yn"]).strip() == "Y":
            continue   # 매칭된 것은 안 건드림 (PB)
        amt = float(e["epse_out_amt"] or 0)
        free = [b for b in bank if str(b["be_finish_yn"]).strip() != "Y" and float(b["be_out_amt"] or 0) == amt]
        hit = next((b for b in free if str(b["shop_id"]).strip() == str(e["shop_id"]).strip()), None) \
            or next((b for b in free if str(b["be_tr_nm"]).strip() == str(e["onr_nm"]).strip()), None)
        if hit:
            hit["be_finish_yn"] = "Y"
            pairs.append((e, hit))
    if not apply:
        return {"matched": len(pairs)}
    if not pairs:
        raise ValueError("매칭 내역이 없습니다.")   # PB 문구
    now = datetime.now().replace(microsecond=0)
    try:
        for e, b in pairs:
            cur.execute("""
                UPDATE expense_entry SET be_no = ?, epse_bankbook_yn = 'Y', mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ? AND ISNULL(epse_bankbook_yn, 'N') <> 'Y'
            """, b["be_no"], user, now, e["h_id"], e["s_id"], e["shop_id"], e["bsn_dt"], e["eps_no"])
            if cur.rowcount != 1:
                raise ValueError("다른 사람이 먼저 매칭했습니다. 다시 조회하세요.")
            cur.execute("""
                UPDATE bank_entry SET be_finish_yn = 'Y', be_finish_id = 'EXPENSE_ENTRY', mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND biz_id = ? AND be_no = ? AND ISNULL(be_finish_yn, 'N') <> 'Y'
            """, user, now, h_id, b["biz_id"], b["be_no"])
            if cur.rowcount != 1:
                raise ValueError("통장 거래가 이미 다른 내역에 쓰였습니다. 다시 조회하세요.")
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"matched": len(pairs)}
