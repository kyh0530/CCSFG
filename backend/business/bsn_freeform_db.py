"""
bsn_freeform_db.py  –  영업일보 DB 모듈 (매출분석 > 영업일보)

PB 원본: w_bsn_freeform (ccBsn_stt.pbl) · 세부 내역 w_bsn_freeform_sh_popup · 도레 정보 입력 w_bsn_freeform_info_cret
         마감 판단·처리 f_bsn_close (ccshop.pbl)
양식은 PB DataWindow 를 그대로 실행·표시한다 (pbdw 엔진: SRD SQL 원본 실행 + 하위 양식).
창 스크립트가 하던 일은 여기서 같은 SQL 로 한다:
  - SH 일보(ue_form_sh_new): 근무현황(dw_7)·일용직·지출/시재·선수/미수·상품권·봉사료·선불카드·월평균 → 1행에 채움
  - ART 양식(ue_form_busan_art): 제목이 기본값이면 이전 날짜의 제목을 가져와 보여 줌
  - PTM(기간별): 분류 연동 ID 1·2 의 분류명을 하위 양식 제목 앞에 붙임
  - 저장(ue_save): 마감 확인(f_bsn_close 'C','ALL') 후 수정한 칸만 STT_BSN_MST UPDATE
  - 마감(p_1): f_bsn_close 'C' 확인 → 'F','ALL'
  - 도레 정보 입력: STT_BSN_MST(날씨·메모·사용자메모1·2) UPDATE + BSN_TARGET 월 목표 INSERT/UPDATE
DB 부하: 모든 SQL 은 PB 원본 그대로이며 docs/tools/pbdw_check.py 로 FMTONLY·SHOWPLAN 확인(원장 Seek).
"""

import calendar
from datetime import date

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

# ── 양식 목록 (PB dw_form_ts / dw_form_ts_2 의 ImportString 순서·이름 그대로) ──
FORMS_DAY = [  # 1번 탭 '영업일보' — 인자 (h_id, s_id, shop_id, fm_dt[, to_dt])
    {"id": "FORM_CUBE", "nm": "CC 기본 일보", "dw": "d_form_cube_main"},
    {"id": "FORM_SH_NEW", "nm": "SH 일보", "dw": "d_form_sh_new"},
    {"id": "FORM_RAMIES", "nm": "MPK 일보", "dw": "d_form_mpk_ramies"},
    {"id": "FORM_DORE", "nm": "DR 일보", "dw": "d_form_dore_main"},
    {"id": "FORM_BUSAN_ART1", "nm": "ART ", "dw": "d_form_busan_art"},
    {"id": "FORM_BUSAN_ART2", "nm": "ART_DETAIL", "dw": "d_form_busan_art2"},
]
FORMS_TERM = [  # 2번 탭 '영업일보[기간별]'
    {"id": "FORM_AK", "nm": "AK 일보", "dw": "d_form_ak"},
    {"id": "FORM_BJG", "nm": "BJ 영업일보", "dw": "d_form_bjg"},
    {"id": "FORM_HIS2", "nm": "HIS 영업일보2", "dw": "d_form_his2"},
    {"id": "FORM_HIS2", "nm": "DSB 영업일보2", "dw": "d_form_his2"},
    {"id": "FORM_KIHA", "nm": "KIHA 영업일보", "dw": "d_form_kiha"},
    {"id": "FORM_PTM", "nm": "PTM 영업일보", "dw": "d_form_ptm", "hidden": True},  # 목록엔 없고 H17001 기본값
]
# 본사별 기본 양식 (PB ue_post_constructor / constructor 의 Choose Case sct.h_id)
DEFAULT_DAY = {"SHINHWA": "FORM_SH_NEW", "MPK": "FORM_RAMIES", "H17011": "FORM_BUSAN_ART1", "CC15003": "FORM_DORE"}
DEFAULT_TERM = {"AKFOOD": "FORM_AK", "CH15003": "FORM_BJG", "H17001": "FORM_PTM", "H18005": "FORM_HIS2", "H19008": "FORM_KIHA"}

# 화면 클릭 → 세부 내역 팝업 제목 (PB dw_1.clicked, SH 계열 양식)
SH_POPUP = {
    "r_sb_svc_crg_amt": "봉사료", "sb_svc_crg_amt": "봉사료",
    "r_cash_in": "현금 수입계", "compute_7": "현금 수입계",
    "r_curr_mm_sun": "당월 매출", "curr_mm_sum_amt": "당월 매출",
    "r_dst_amt": "할인 내역", "dst_amt": "할인 내역", "t_18": "할인 내역",
    "r_sb_mlt_amt": "시식", "sb_mlt_amt": "시식",
    "r_ppc_out_amt": "선불카드 사용", "ppc_out_amt": "선불카드 사용",
    "r_ppc_in_amt": "선불카드 적립", "ppc_in_amt": "선불카드 적립",
    "r_sb_cs_pnt_amt": "포인트 사용", "stt_bsn_mst_sb_cs_pnt_amt": "포인트 사용", "cal_add_pnt_sum": "포인트 사용",
    "r_bct_out_pre_amt": "선수금 내역", "bct_out_pre_amt": "선수금 내역", "bct_in_pre_amt": "선수금 내역",
    "r_bct_in_def_amt": "외상금 내역", "bct_in_def_amt": "외상금 내역", "bct_out_def_amt": "외상금 내역",
    "r_bec_out_amt": "상품권 내역", "bec_out_amt": "상품권 내역",
    "dw_6": "입출금 현황",
    "r_sog_real_amt": "사입 당일", "r_curr_mon_amt": "사입 당월 미수", "r_bf_mon_amt": "사입 전월 미수",
    "dw_7": "근태 현황", "t_55": "근태 현황",
}
# 화면 클릭 → 메모 입력 (PB w_memo_cret) — 제목
MEMO_FIELDS = {
    "SH": {"sb_to_cash_amt": "금일마감시재", "stt_bsn_mst_memo": "기타 특이사항", "sb_user_memo_1": "본사결제입금액",
           "sb_user_memo_2": "주류통장잔액", "sb_user_memo_3": "시재송금", "sb_user_memo_4": "현금시재전달",
           "sb_user_memo_5": "빌사용 No."},
    "ART": {"sb_user_memo_1": "제목 입력", "sb_user_memo_2": "머릿말", "sb_user_memo_3": "꼬릿말",
            "sb_user_memo_4": "제목1", "sb_user_memo_5": "제목2"},
}


# ── 느린 원본 SQL 바꿔 끼우기 (결과 같음) ──
def _fast_sql():
    """[2026-12-10 신화푸드 회신: ART·AK 일보 조회 안 됨] 두 양식의 하위 SQL 이 120초를 넘겨 끊겼다.
      · ART 판매점 수입: 직전 영업일 = MAX(bsn_dt) 를 STT_BSN_GD × SHOP 조인 전체에서 구함 → 매장마다 키로 마지막 1줄만(TOP 1)
      · AK 카드사별·전표: 인자에 브랜드가 없어 (본사, 브랜드, 매장, 일자) 키를 본사까지만 씀 → 매장의 브랜드를 SHOP 에서 찾아 조건 추가"""
    import re
    src = {k: load_spec(k)["retrieve"] for k in ("d_form_busan_art_sub2", "d_form_ak_sub1", "d_form_ak_sub3")}
    out = {}
    s, n = re.subn(r"\(\s*select\s+Max\(bsn_dt\).*?BSN_DT\s*<\s*:fm_dt\s*\)", """(select max(m.bsn_dt)
                          from SHOP s1 with(nolock)
                         cross apply (select top 1 g1.bsn_dt from STT_BSN_GD g1 with(nolock)
                                       where g1.h_id = s1.h_id and g1.s_id = s1.s_id and g1.shop_id = s1.shop_id and g1.bsn_dt < :fm_dt
                                       order by g1.bsn_dt desc) m
                         where s1.h_id = :h_id and s1.s_id = :s_id
                           and s1.shop_id = CASE ISNULL(:shop_id, 'ALL') WHEN 'ALL' THEN s1.shop_id ELSE :shop_id END)""",
                   src["d_form_busan_art_sub2"], flags=re.S | re.I)
    assert n == 1, "d_form_busan_art_sub2"
    out["d_form_busan_art_sub2"] = s + "\nOPTION (RECOMPILE)"
    brand = "(SELECT S2.S_ID FROM SHOP S2 WITH(NOLOCK) WHERE S2.H_ID = :h_id AND S2.SHOP_ID = :shop_id)"
    s, n = re.subn(r"AND SBM\.SHOP_ID = :shop_id", f"AND SBM.SHOP_ID = :shop_id AND SBM.S_ID IN {brand} AND SHOP.H_ID = :h_id AND SHOP.SHOP_ID = :shop_id",
                   src["d_form_ak_sub1"])
    s, n2 = re.subn(r"AND SBC\.SBC_ST = 'SDB'", f"AND SBC.SBC_ST = 'SDB' AND SBC.H_ID = :h_id AND SBC.SHOP_ID = :shop_id AND SBC.S_ID IN {brand}"
                                               " AND SBC.BSN_DT Between :fm_dt and :to_dt", s)
    assert n == 7 and n2 == 1, f"d_form_ak_sub1 {n} {n2}"
    out["d_form_ak_sub1"] = s + "\nOPTION (RECOMPILE)"
    s, n = re.subn(r"AND SBC\.SHOP_ID = :shop_id", f"AND SBC.SHOP_ID = :shop_id AND SBC.S_ID IN {brand}", src["d_form_ak_sub3"])
    assert n == 1, "d_form_ak_sub3"
    out["d_form_ak_sub3"] = s + "\nOPTION (RECOMPILE)"
    return out


pbdw_db.OVERRIDE_SQL.update(_fast_sql())


def form_of(tab: int, form_id: str) -> dict:
    lst = FORMS_DAY if tab == 1 else FORMS_TERM
    for f in lst:
        if f["id"] == form_id:
            return f
    raise ValueError(f"영업일보 양식 오류: {form_id}")


def _one(cur):
    r = cur.fetchone()
    return list(r) if r else None


def _num(v):
    if v is None:
        return None
    return int(v) if float(v) == int(v) else float(v)


# ───────────────────────── 조회 ─────────────────────────
def fetch_day(conn: pyodbc.Connection, form_id: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """1번 탭. PB: FORM_CUBE 만 (fm_dt, to_dt) 5인자, 나머지 (fm_dt) 4인자"""
    f = form_of(1, form_id)
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt}
    if any(a["name"] == "to_dt" for a in load_spec(f["dw"])["args"]):
        args["to_dt"] = to_dt or fm_dt
    rep = pbdw_db.build_report(conn, f["dw"], args)
    if not rep["rows"]:
        return {"form": form_id, "report": rep, "empty": True}
    if form_id == "FORM_SH_NEW":
        _sh_new_extras(conn, rep, h_id, s_id, shop_id, fm_dt)
    elif form_id in ("FORM_BUSAN_ART1", "FORM_BUSAN_ART2"):
        _art_title(conn, rep, form_id, h_id, s_id, fm_dt)
    return {"form": form_id, "report": rep, "empty": False}


def fetch_term(conn: pyodbc.Connection, form_id: str, his_term: bool, h_id: str, s_id: str, b_id: str, shop_id: str,
               fm_dt: str, to_dt: str) -> dict:
    """2번 탭. PB: HIS2·PTM 은 (h_id, s_id, b_id, shop_id, fm, to), 나머지 (h_id, s_id, shop_id, fm, to)"""
    f = form_of(2, form_id)
    dw = f["dw"]
    if form_id == "FORM_HIS2":
        dw = "d_form_his3" if his_term else "d_form_his2"  # rb_2 기간별 → his3, rb_1 일자별 → his2(to = fm)
        if not his_term:
            to_dt = fm_dt
    args = {"h_id": h_id, "s_id": s_id, "b_id": b_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rep = pbdw_db.build_report(conn, dw, args)
    out = {"form": form_id, "report": rep, "empty": not rep["rows"]}
    if form_id == "FORM_PTM" and rep["rows"]:
        cur = conn.cursor()
        cur.execute("""
            SELECT MIN(CASE WHEN if_id = '1' THEN gdmr_nm END), MIN(CASE WHEN if_id = '2' THEN gdmr_nm END)
              FROM goods_minor WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND live_yn = 'Y'""", h_id, s_id)
        n1, n2 = (_one(cur) or [None, None])
        # PB: dw_2.object.dw_2.object.first_cash_t.text = 분류명1 + 기존 글자 …
        out["textPrefix"] = {"dw_2": {"first_cash_t": n1 or "", "first_card_t": n1 or "", "first_qty_t": n1 or "",
                                      "second_cash_t": n2 or "", "second_card_t": n2 or "", "second_qty_t": n2 or ""}}
    return out


def _sh_new_extras(conn, rep: dict, h_id: str, s_id: str, shop_id: str, fm_dt: str):
    """PB ue_form_sh_new 의 SQL 들 → dw_1 1행·dw_7 1행에 값 채움 (PB 와 같은 순서·규칙)"""
    row = rep["rows"][0]
    cur = conn.cursor()

    # 근무현황 (cur_suw_sum_new) — 1→_1, 2→_2, 3→_4 (PB: _3 은 일용직 자리), 4번째부터 버림
    cur.execute("""
        SELECT ISNULL(SUSERMR.cmn_nm, '') AS NM,
               SUM(CASE WHEN (ISNULL(SUWS_ST, '') <> 'A' AND ISNULL(suws_st, '') <> 'O') OR ISNULL(suser_work.suws_id, '') = '' THEN 1 ELSE 0 END) AS CNT,
               SUM(CASE WHEN ISNULL(suws_st, '') <> 'O' OR ISNULL(suser_work.suws_id, '') = '' THEN 1 ELSE 0 END) AS ALLCNT
          FROM suser_work WITH(NOLOCK)
          JOIN (SELECT suser.h_id, suser.s_id, suser.shop_id, suser_id, ISNULL(cmn_nm, '기타') cmn_nm, ISNULL(common.sort_no, 999) AS sortno
                  FROM suser WITH(NOLOCK)
                  LEFT OUTER JOIN common WITH(NOLOCK)
                    ON common.h_id = suser.h_id AND common.s_id = 'ALL' AND common.shop_id = 'ALL'
                   AND common.cmnp_id = '1' AND common.live_yn = 'Y'
                   AND common.cmn_id = ISNULL(suser_attb_id1, '') AND common.cmnm_id = 'SUSER_ATTB1'
                   AND ISNULL(COMMON.SORT_NO, 0) <> 0) AS SUSERMR
            ON SUSERMR.h_id = suser_work.h_id AND SUSERMR.s_id = suser_work.s_id
           AND SUSERMR.shop_id = suser_work.shop_id AND SUSERMR.suser_id = suser_work.suser_id
          LEFT OUTER JOIN SUSER_WORK_SKD WITH(NOLOCK)
            ON suser_work.h_id = SUSER_WORK_SKD.H_ID AND suser_work.S_id = SUSER_WORK_SKD.S_ID
           AND SUSER_WORK_SKD.SHOP_ID = 'ALL' AND ISNULL(suser_work.SUWS_id, '') = SUSER_WORK_SKD.SUWS_id
         WHERE suser_work.h_id = ? AND suser_work.s_id = ? AND suser_work.shop_id = ? AND suser_work.suw_dt = ?
         GROUP BY ISNULL(SUSERMR.cmn_nm, ''), sortno
         ORDER BY sortno""", h_id, s_id, shop_id, fm_dt)
    suw = {}
    for li, (nm, cnt, allcnt) in enumerate(cur.fetchall(), start=1):
        slot = {1: 1, 2: 2, 3: 4}.get(li)
        if not slot:
            continue
        suw[f"susermr_nm_{slot}"] = nm
        suw[f"susermr_cnts_{slot}"] = allcnt if allcnt is not None else 0   # 매장 전직원 수
        suw[f"susermr_cnt_{slot}"] = cnt if cnt is not None else 0
    suw["susermr_nm_4"] = "기타"
    # 일용직 (suser_arbeit, suw_no = 999)
    cur.execute("""
        SELECT COUNT(suser_work.live_yn)
          FROM shop WITH(NOLOCK), suser_arbeit WITH(NOLOCK), suser_work WITH(NOLOCK)
         WHERE shop.h_id = suser_arbeit.h_id AND shop.s_id = suser_arbeit.s_id AND shop.shop_id = suser_arbeit.shop_id
           AND suser_work.h_id = suser_arbeit.h_id AND suser_work.s_id = suser_arbeit.s_id
           AND suser_work.shop_id = suser_arbeit.shop_id AND suser_work.SUSER_ID = suser_arbeit.sua_id
           AND suser_work.h_id = ? AND suser_work.s_id = ? AND suser_work.shop_id = ? AND suser_work.suw_dt = ?
           AND suser_work.suw_no = 999 AND suser_work.live_yn = 'Y'""", h_id, s_id, shop_id, fm_dt)
    suw["susermr_nm_3"] = "일용직"
    suw["susermr_cnts_3"] = (_one(cur) or [0])[0]
    # PB 는 susermr_cnt_3(일용직 근무인원)을 채우지 않는다 → 비어 있음(null)
    rep["nested"]["dw_7"] = {**rep["nested"].get("dw_7", {"dw": "d_form_sh_suw_sum2", "args": {}, "nested": {}}), "rows": [suw]}

    # 입출금: CASH_OUT_1 · CASH_OUT_2 · CASH_IN_SHOP(→ 상품권 현금 판매 자리 bec_in_cash_amt)
    cur.execute("""
        SELECT ISNULL(SUM(CASE WHEN expense.info = 'CASH_OUT_1' THEN ISNULL(expense_entry.epse_real_amt, 0) ELSE 0 END), 0),
               ISNULL(SUM(CASE WHEN expense.info = 'CASH_OUT_2' THEN ISNULL(expense_entry.epse_real_amt, 0) ELSE 0 END), 0),
               ISNULL(SUM(CASE WHEN expense.info = 'CASH_IN_SHOP' THEN ISNULL(expense_entry.epse_real_amt, 0) ELSE 0 END), 0)
          FROM expense_entry WITH(NOLOCK), expense WITH(NOLOCK)
         WHERE expense_entry.h_id = expense.h_id AND expense_entry.s_id = expense.s_id AND expense.shop_id = 'ALL'
           AND expense_entry.eps_id = expense.eps_id
           AND expense_entry.h_id = ? AND expense_entry.s_id = ? AND expense_entry.shop_id = ?
           AND expense_entry.live_yn = 'Y' AND expense_entry.bsn_dt = ?""", h_id, s_id, shop_id, fm_dt)
    cash_out_1, cash_out_2, bec_in_cash_amt = (_num(x) for x in _one(cur))

    # 선수금·미수금 (PB 원본의 BCT_ST = 'i' 소문자 그대로)
    cur.execute("""
        SELECT ISNULL(SUM(BCT_IN_PRE_TML_AMT), 0), ISNULL(SUM(BCT_IN_PRE_CARD_AMT), 0), ISNULL(SUM(BCT_IN_PRE_CASH_AMT), 0),
               ISNULL(SUM(BCT_IN_PRE_ONL_AMT), 0), ISNULL(SUM(BCT_IN_DEF_TML_AMT), 0), ISNULL(SUM(BCT_IN_DEF_CARD_AMT), 0),
               ISNULL(SUM(BCT_IN_DEF_CASH_AMT), 0), ISNULL(SUM(BCT_IN_DEF_ONL_AMT), 0), ISNULL(SUM(BCT_IN_PRE_AMT), 0),
               ISNULL(SUM(BCT_IN_DEF_AMT), 0), ISNULL(SUM(BCT_OUT_PRE_AMT), 0), ISNULL(SUM(BCT_OUT_DEF_AMT), 0)
          FROM (SELECT CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'D' AND ISNULL(BA_NO, '') = '' THEN SUM(ISNULL(BCT_PRE_AMT, 0)) END AS BCT_IN_PRE_TML_AMT,
                       CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'D' AND ISNULL(BA_NO, '') <> '' THEN SUM(ISNULL(BCT_PRE_AMT, 0)) END AS BCT_IN_PRE_CARD_AMT,
                       CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'C' THEN SUM(ISNULL(BCT_PRE_AMT, 0)) END AS BCT_IN_PRE_CASH_AMT,
                       CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'O' THEN SUM(ISNULL(BCT_PRE_AMT, 0)) END AS BCT_IN_PRE_ONL_AMT,
                       CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'D' AND ISNULL(BA_NO, '') = '' THEN SUM(ISNULL(BCT_DEF_AMT, 0)) END AS BCT_IN_DEF_TML_AMT,
                       CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'D' AND ISNULL(BA_NO, '') <> '' THEN SUM(ISNULL(BCT_DEF_AMT, 0)) END AS BCT_IN_DEF_CARD_AMT,
                       CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'C' THEN SUM(ISNULL(BCT_DEF_AMT, 0)) END AS BCT_IN_DEF_CASH_AMT,
                       CASE WHEN BCT_ST = 'I' AND BCT_CRG_ST = 'O' THEN SUM(ISNULL(BCT_DEF_AMT, 0)) END AS BCT_IN_DEF_ONL_AMT,
                       CASE WHEN BCT_ST = 'i' THEN SUM(ISNULL(BCT_PRE_AMT, 0)) ELSE 0 END AS bct_in_pre_amt,
                       CASE WHEN BCT_ST = 'i' THEN SUM(ISNULL(BCT_DEF_AMT, 0)) ELSE 0 END AS bct_in_def_amt,
                       CASE WHEN BCT_ST = 'O' THEN SUM(ISNULL(BCT_PRE_AMT, 0)) ELSE 0 END AS BCT_OUT_PRE_AMT,
                       CASE WHEN BCT_ST = 'O' THEN SUM(ISNULL(BCT_DEF_AMT, 0)) ELSE 0 END AS BCT_OUT_DEF_AMT
                  FROM BSN_CS_TICK WITH(NOLOCK), SHOP WITH(NOLOCK)
                 WHERE BSN_CS_TICK.H_ID = SHOP.H_ID AND BSN_CS_TICK.S_ID = SHOP.S_ID AND BSN_CS_TICK.SHOP_ID = SHOP.SHOP_ID
                   AND BSN_CS_TICK.H_ID = ? AND BSN_CS_TICK.S_ID = ? AND BSN_CS_TICK.SHOP_ID = ? AND BSN_CS_TICK.BSN_DT = ?
                   AND BSN_CS_TICK.LIVE_YN = 'Y' AND ISNULL(BSN_CS_TICK.bct_crg_st, '') <> 'T'
                 GROUP BY BCT_ST, BCT_CRG_ST, BA_NO) AS BCT""", h_id, s_id, shop_id, fm_dt)
    keys = ["bct_in_pre_tml_amt", "bct_in_pre_card_amt", "bct_in_pre_cash_amt", "bct_in_pre_onl_amt",
            "bct_in_def_tml_amt", "bct_in_def_card_amt", "bct_in_def_cash_amt", "bct_in_def_onl_amt",
            "bct_in_pre_amt", "bct_in_def_amt", "bct_out_pre_amt", "bct_out_def_amt"]
    row.update(dict(zip(keys, (_num(x) for x in _one(cur)))))

    # 상품권 판매 (현금 판매는 위 CASH_IN_SHOP 값 — PB 에서 BEC_IN_CASH_AMT 조회가 주석 처리됨)
    cur.execute("""
        SELECT ISNULL(SUM(BEC_IN_TML_AMT), 0), ISNULL(SUM(BEC_IN_CARD_AMT), 0), ISNULL(SUM(BEC_IN_TICK_AMT), 0), ISNULL(SUM(BEC_IN_AMT), 0)
          FROM (SELECT CASE WHEN bec_st = 'C' AND bec_crg_st = 'D' AND ISNULL(bec_apv_yn, 'N') = 'N' THEN SUM(ISNULL(bec_amt, 0)) ELSE 0 END AS BEC_IN_TML_AMT,
                       CASE WHEN bec_st = 'C' AND bec_crg_st = 'D' AND ISNULL(bec_apv_yn, 'N') = 'Y' THEN SUM(ISNULL(bec_amt, 0)) ELSE 0 END AS BEC_IN_CARD_AMT,
                       CASE WHEN bec_st = 'C' AND bec_crg_st = 'C' THEN SUM(ISNULL(bec_amt, 0)) ELSE 0 END AS BEC_IN_CASH_AMT,
                       CASE WHEN bec_st = 'C' AND bec_crg_st = 'R' THEN SUM(ISNULL(bec_amt, 0)) ELSE 0 END AS BEC_IN_TICK_AMT,
                       SUM(ISNULL(bec_amt, 0)) AS BEC_IN_AMT
                  FROM bsn_etc_crg WITH(NOLOCK)
                 WHERE bsn_etc_crg.h_id = ? AND bsn_etc_crg.s_id = ? AND bsn_etc_crg.shop_id = ? AND bsn_etc_crg.bsn_dt = ?
                   AND bsn_etc_crg.live_yn = 'Y'
                 GROUP BY bec_st, bec_crg_st, bec_apv_yn) AS BEC""", h_id, s_id, shop_id, fm_dt)
    t, c, k, a = (_num(x) for x in _one(cur))
    row.update({"bec_in_tml_amt": t, "bec_in_card_amt": c, "bec_in_cash_amt": bec_in_cash_amt,
                "bec_in_tick_amt": k, "bec_in_amt": a})

    # 상품권 회수
    cur.execute("""
        SELECT ISNULL(SUM(bc_amt), 0) FROM bsn_crg WITH(NOLOCK)
         WHERE bsn_crg.h_id = ? AND bsn_crg.s_id = ? AND bsn_crg.shop_id = ? AND bsn_crg.bsn_dt = ?
           AND bsn_crg.bc_st = 'G' AND BSN_CRG.LIVE_YN = 'Y'""", h_id, s_id, shop_id, fm_dt)
    row["bec_out_amt"] = _num(_one(cur)[0])

    # 봉사료 (goods.gd_ref_id = 'SVC_CRG' — gd_st = 'S' 일반 봉사료 / 그 외 상품 봉사료)
    cur.execute("""
        SELECT ISNULL(SUM(SVC_CRG_AMT), 0), ISNULL(SUM(GD_SVC_CRG_AMT), 0), ISNULL(SUM(SVC_CRG_CNT), 0), ISNULL(SUM(GD_SVC_CRG_CNT), 0)
          FROM (SELECT CASE WHEN goods.gd_st = 'S' THEN SUM(bg_svc_crg_amt) ELSE 0 END AS SVC_CRG_AMT,
                       CASE WHEN goods.gd_st <> 'S' THEN SUM(bg_real_amt) ELSE 0 END AS GD_SVC_CRG_AMT,
                       CASE WHEN goods.gd_st = 'S' THEN COUNT(bsn_gd.gd_id) ELSE 0 END AS SVC_CRG_CNT,
                       CASE WHEN goods.gd_st <> 'S' THEN COUNT(bsn_gd.gd_id) ELSE 0 END AS GD_SVC_CRG_CNT
                  FROM bsn_gd WITH(NOLOCK), goods WITH(NOLOCK), bsn_mst WITH(NOLOCK)
                 WHERE bsn_gd.h_id = goods.h_id AND bsn_gd.s_id = goods.s_id AND bsn_gd.gd_id = goods.gd_id
                   AND goods.shop_id = 'ALL' AND goods.gd_ref_id = 'SVC_CRG'
                   AND bsn_gd.h_id = ? AND bsn_gd.s_id = ? AND bsn_gd.shop_id = ? AND bsn_gd.bsn_dt = ?
                   AND bsn_gd.h_id = BSN_MST.h_id AND bsn_gd.s_id = BSN_MST.s_id AND bsn_gd.shop_id = BSN_MST.shop_id
                   AND bsn_gd.bsn_dt = BSN_MST.bsn_dt AND bsn_gd.bsn_no = BSN_MST.bsn_no
                   AND bsn_gd.live_yn = 'Y' AND bsn_gd.bg_odr_st <> 'D' AND BSN_MST.LIVE_YN = 'Y'
                 GROUP BY goods.gd_st) AS BG_SVC_CRG""", h_id, s_id, shop_id, fm_dt)
    row.update(dict(zip(["svc_crg_amt", "gd_svc_crg_amt", "svc_crg_cnt", "gd_svc_crg_cnt"], (_num(x) for x in _one(cur)))))

    # 선불카드 (s_id = 'ALL' — PB 원본)
    cur.execute("""
        SELECT ISNULL(SUM(ppc_out_amt), 0), ISNULL(SUM(ppc_in_amt), 0), ISNULL(SUM(ppc_in_cash_amt), 0),
               ISNULL(SUM(ppc_in_card_amt), 0), ISNULL(SUM(ppc_in_tml_amt), 0), ISNULL(SUM(ppc_in_onl_amt), 0)
          FROM (SELECT SUM(CASE WHEN ppce_st = 'U' THEN ppce_amt ELSE 0 END) AS ppc_out_amt,
                       SUM(CASE WHEN ppce_st = 'S' THEN ppce_amt ELSE 0 END) AS ppc_in_amt,
                       SUM(CASE WHEN ppce_st = 'S' AND bc_st = 'C' THEN ppce_amt ELSE 0 END) AS ppc_in_cash_amt,
                       SUM(CASE WHEN ppce_st = 'S' AND bc_st = 'D' AND ISNULL(ba_no, '') <> '' THEN ppce_amt ELSE 0 END) AS ppc_in_card_amt,
                       SUM(CASE WHEN ppce_st = 'S' AND bc_st = 'D' AND ISNULL(ba_no, '') = '' THEN ppce_amt ELSE 0 END) AS ppc_in_tml_amt,
                       SUM(CASE WHEN ppce_st = 'S' AND bc_st = 'O' THEN ppce_amt ELSE 0 END) AS ppc_in_onl_amt
                  FROM prepaid_card_entry WITH(NOLOCK)
                 WHERE prepaid_card_entry.h_id = ? AND prepaid_card_entry.s_id = 'ALL'
                   AND prepaid_card_entry.shop_id = ? AND prepaid_card_entry.bsn_dt = ?
                   AND prepaid_card_entry.live_yn = 'Y') AS pp_amt""", h_id, shop_id, fm_dt)
    row.update(dict(zip(["ppc_out_amt", "ppc_in_amt", "ppc_in_cash_amt", "ppc_in_card_amt", "ppc_in_tml_amt", "ppc_in_onl_amt"],
                        (_num(x) for x in _one(cur)))))

    # 전월·당월 일평균 / 당월 합계 (PB 는 last_mm_sum_amt 를 화면에 채우지 않는다)
    cur.execute("""
        SELECT ISNULL(AVG(sb_real_amt), 0) FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt BETWEEN DATEADD(mm, -1, DATEADD(dd, -DAY(?) + 1, ?)) AND DATEADD(mm, 0, DATEADD(dd, -DAY(?) + 1, ?)) - 1""",
                h_id, s_id, shop_id, *[_dt(fm_dt)] * 4)
    row["last_mm_avg_amt"] = _num(_one(cur)[0])
    cur.execute("""
        SELECT ISNULL(AVG(sb_real_amt), 0), ISNULL(SUM(sb_real_amt), 0) - ISNULL(SUM(sb_dst_amt), 0) FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt BETWEEN DATEADD(mm, 0, DATEADD(dd, -DAY(?) + 1, ?)) AND ?""", h_id, s_id, shop_id, *[_dt(fm_dt)] * 3)
    avg_, sum_ = _one(cur)
    row["curr_mm_avg_amt"] = _num(avg_)
    row["curr_mm_sum_amt"] = _num(sum_)

    # 현금지출 = dw_6(지출 하위 양식)의 epse_sum_cash_amt (= sum(epse_cash_amt for all))
    d6 = rep["nested"].get("dw_6", {}).get("rows", [])
    row["cash_out"] = sum(x.get("epse_cash_amt") or 0 for x in d6 if x.get("epse_cash_amt") is not None) if d6 else None
    row["cash_out_1"] = cash_out_1
    row["cash_out_2"] = cash_out_2


def _dt(s: str):
    return pbdw_db._conv_arg(s, "datetime")


def _art_title(conn, rep: dict, form_id: str, h_id: str, s_id: str, fm_dt: str):
    """PB ue_form_busan_art: 제목이 기본값('제목'/'제목1')이면 이전 날짜 중 제목이 있는 마지막 날의 제목을 보여 줌"""
    row = rep["rows"][0]
    if not ((form_id == "FORM_BUSAN_ART1" and row.get("sb_user_memo_1") == "제목")
            or (form_id == "FORM_BUSAN_ART2" and row.get("sb_user_memo_4") == "제목1")):
        return
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1 ISNULL(sb_user_memo_1, ''), ISNULL(sb_user_memo_2, ''), ISNULL(sb_user_memo_3, ''),
                     ISNULL(sb_user_memo_4, ''), ISNULL(sb_user_memo_5, '')
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND (sb_user_memo_1 IS NOT NULL AND sb_user_memo_1 <> '') AND bsn_dt < ?
         ORDER BY bsn_dt DESC""", h_id, s_id, _dt(fm_dt))
    r = _one(cur)
    if not r or r[0] == "":
        return
    if form_id == "FORM_BUSAN_ART1":
        row.update({"sb_user_memo_1": r[0], "sb_user_memo_2": r[1], "sb_user_memo_3": r[2]})
    else:
        row.update({"sb_user_memo_4": r[3], "sb_user_memo_5": r[4]})
    row["_carried"] = True   # 화면에서 바뀐 값으로 표시 (PB: 이 값이 저장 대상이 됨)


# ───────────────────────── 마감 (f_bsn_close) ─────────────────────────
def close_check(conn, h_id: str, s_id: str, shop_id: str, bsn_dt: str, kind: str = "ALL") -> int:
    """f_bsn_close(…, 'C', kind) — 0 = 저장·마감 가능, -1 = 이미 마감.
    kind 'ALL'(영업일보) · 'SUW'(근태 — 본사 줄이 M 이면 매장 줄의 bbc_suw_st 를 봄, 사용: suser_work/suw_cret_db.py)"""
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(bsn_close_yn, 'N') FROM headquarters WITH(NOLOCK) WHERE h_id = ?", h_id)
    r = _one(cur)
    if not r or r[0] == "N":
        return 0
    cur.execute("""SELECT ISNULL(bbc_st, 'N') FROM bs_bsn_close WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND bsn_dt = ?""", h_id, _dt(bsn_dt))
    r = _one(cur)
    st = r[0] if r else ""
    if st in ("Y", "T"):
        return -1
    if st == "M" and kind in ("ALL", "SUW"):
        col = "bbc_suw_st" if kind == "SUW" else "bbc_st"
        cur.execute(f"""SELECT ISNULL({col}, 'N') FROM bs_bsn_close WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?""", h_id, s_id, shop_id, _dt(bsn_dt))
        r = _one(cur)
        return 0 if (r and r[0] == "M") else -1
    return 0


def close_do(conn, h_id: str, s_id: str, shop_id: str, bsn_dt: str, user: str, kind: str = "ALL") -> None:
    """f_bsn_close(…, 'F', kind) — PB 와 같이 기존 bs_bsn_close 행만 갱신 (행이 없으면 바뀌는 것 없음)
    kind 'ALL'(영업일보 마감) · 'SUW'(근태 ERP 전송 뒤 근태 마감 — 사용: suser_work/suw_cret_db.py)"""
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(bsn_close_yn, 'N') FROM headquarters WITH(NOLOCK) WHERE h_id = ?", h_id)
    r = _one(cur)
    if not r or r[0] == "N":
        return
    d = _dt(bsn_dt)
    try:
        if kind == "SUW":
            cur.execute("""
                UPDATE bs_bsn_close
                   SET bbc_suw_st = 'Y',
                       info = RIGHT(ISNULL(info, '') + 'CC_TECL' + '(' + ? + CONVERT(varchar(20), GETDATE(), 120) + ')', 200),
                       bbc_ccu_id = ?, bbc_suw_mod_dt = GETDATE(), mod_dt = GETDATE(), mod_usrid = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?""",
                        user, user, user, h_id, s_id, shop_id, d)
        else:
            cur.execute("""
            UPDATE bs_bsn_close
               SET bbc_bsn_st = 'Y', bbc_so_st = 'Y', bbc_eps_st = 'Y',
                   info = RIGHT(ISNULL(info, '') + 'CC_TACL' + '(' + ? + CONVERT(varchar(20), GETDATE(), 120) + ')', 200),
                   bbc_ccu_id = ?, bbc_bsn_mod_dt = GETDATE(), bbc_so_mod_dt = GETDATE(), bbc_eps_mod_dt = GETDATE(),
                   mod_dt = GETDATE(), mod_usrid = ?
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND ISNULL(bbc_suw_st, '') <> 'Y'""",
                        user, user, user, h_id, s_id, shop_id, d)
        conn.commit()
        cur.execute("""
            UPDATE bs_bsn_close
               SET bbc_st = 'Y',
                   info = RIGHT(ISNULL(info, '') + 'CC_ACL' + '(' + ? + CONVERT(varchar(20), GETDATE(), 120) + ')', 200)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?
               AND ISNULL(bbc_bsn_st, 'Y') = 'Y' AND ISNULL(bbc_so_st, 'Y') = 'Y'
               AND ISNULL(bbc_eps_st, 'Y') = 'Y' AND ISNULL(bbc_suw_st, 'Y') = 'Y'""", user, h_id, s_id, shop_id, d)
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def close_reopen(conn, h_id: str, bsn_dt) -> None:
    """f_bsn_close(…, 'M', …) — 본사가 마감 관리를 쓰면(headquarters.bsn_close_yn) 그날 본사 전체 줄(s·shop 'ALL')을 수동 해제 'M' 으로.
    commit 은 부르는 쪽이 한다 (PB 는 함수 안에서 commit — 웹은 매장 줄 저장과 한 번에).
    사용: business/bsn_close_db.py (등록 마감 관리·근태 마감 관리 — 매장 줄을 해제·수정하면)"""
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(bsn_close_yn, 'N') FROM headquarters WITH(NOLOCK) WHERE h_id = ?", h_id)
    r = _one(cur)
    if not r or r[0] == "N":
        return
    cur.execute("UPDATE bs_bsn_close SET bbc_st = 'M' WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND bsn_dt = ?",
                h_id, bsn_dt if hasattr(bsn_dt, "year") else _dt(bsn_dt))


# ───────────────────────── 저장 (ue_save) ─────────────────────────
def save_memo(conn, form_id: str, h_id: str, s_id: str, shop_id: str, bsn_dt: str, values: dict, user: str) -> int:
    """화면에서 바꾼 칸만 UPDATE (양식 DataWindow 의 update=yes 컬럼만 허용). 반환: 바뀐 행 수"""
    f = form_of(1, form_id)
    spec = load_spec(f["dw"])
    if spec.get("update", "").lower() != "stt_bsn_mst":
        raise ValueError("저장할 수 없는 양식입니다.")
    allow = {c["name"]: c["dbname"].split(".")[-1] for c in spec["columns"] if c["update"] and not c["key"]}
    # 컬럼 바이트 수 (sys.columns 확인: MEMO varchar(2000), SB_USER_MEMO_1~5 varchar(100))
    limits = {"memo": 2000, **{f"sb_user_memo_{i}": 100 for i in range(1, 6)}}
    titles = {**MEMO_FIELDS["ART"], **MEMO_FIELDS["SH"]} if form_id == "FORM_SH_NEW" else {**MEMO_FIELDS["SH"], **MEMO_FIELDS["ART"]}
    check_varchar_bytes([(titles.get(k.lower(), k), v, limits[allow[k.lower()].lower()])
                         for k, v in values.items() if k.lower() in allow and allow[k.lower()].lower() in limits])
    sets, params = [], []
    for k, v in values.items():
        col = allow.get(k.lower())
        if not col or col.lower() in ("mod_usrid", "mod_dt"):
            continue
        if k.lower() == "sb_to_cash_amt":
            try:
                v = None if v in (None, "") else float(str(v).replace(",", ""))
            except ValueError:
                raise ValueError("숫자만 입력 가능합니다.") from None
        sets.append(f"{col} = ?")
        params.append(v)
    if not sets:
        return 0
    if "stt_bsn_mst_mod_usrid" in allow:   # PB: 수정된 행이면 수정자·수정일시도 함께
        sets += ["mod_usrid = ?", "mod_dt = GETDATE()"]
        params.append(user)
    cur = conn.cursor()
    try:
        # PB 키: h_id, s_id, shop_id, bsn_dt (조회 화면의 shop_id 는 ISNULL(if_id, shop_id) 이지만 매장 ID 로 갱신)
        cur.execute(f"UPDATE stt_bsn_mst SET {', '.join(sets)} WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?",
                    params + [h_id, s_id, shop_id, _dt(bsn_dt)])
        n = cur.rowcount
        conn.commit()
        return n
    except Exception:
        conn.rollback()
        raise


# ───────────────────────── 도레 정보 입력 (w_bsn_freeform_info_cret) ─────────────────────────
def dore_info_get(conn, h_id: str, s_id: str, shop_id: str, bsn_dt: str) -> dict:
    cur = conn.cursor()
    d = _dt(bsn_dt)
    cur.execute("""SELECT bt_bsn_amt FROM bsn_target WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bt_st = 'M'
                      AND bt_no = REPLACE(CONVERT(varchar(7), ?, 112), '-', '')""", h_id, s_id, shop_id, d)
    r = _one(cur)
    target = _num(r[0]) if r else 0
    cur.execute("""SELECT wt_id, memo, sb_user_memo_1, sb_user_memo_2 FROM stt_bsn_mst WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?""", h_id, s_id, shop_id, d)
    r = _one(cur) or [None, None, None, None]
    return {"wt_id": r[0], "memo": r[1], "sbm_sb_user_memo_1": r[2], "sbm_sb_user_memo_2": r[3], "bsn_target_amt": target,
            "target_label": f"{bsn_dt[:4]}년{bsn_dt[5:7]}"[:8] + "월 목표금엑"}   # PB 문구 그대로(오타 포함)


def dore_info_save(conn, h_id: str, s_id: str, shop_id: str, bsn_dt: str, v: dict, user: str) -> None:
    # 컬럼 바이트 수 (sys.columns 확인): WT_ID varchar(10), MEMO varchar(2000), SB_USER_MEMO_1·2 varchar(100)
    check_varchar_bytes([("날씨", v.get("wt_id"), 10), ("기온", v.get("sbm_sb_user_memo_1"), 100),
                         ("미세먼지", v.get("sbm_sb_user_memo_2"), 100), ("특이사항", v.get("memo"), 2000)])
    amt = v.get("bsn_target_amt")
    try:
        amt = None if amt in (None, "") else float(str(amt).replace(",", ""))
    except ValueError:
        raise ValueError("목표금액은 숫자만 입력할 수 있습니다.") from None
    cur = conn.cursor()
    d = _dt(bsn_dt)
    try:
        cur.execute("""UPDATE stt_bsn_mst SET wt_id = ?, memo = ?, sb_user_memo_1 = ?, sb_user_memo_2 = ?,
                              mod_dt = GETDATE(), mod_usrid = ?
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?""",
                    v.get("wt_id"), v.get("memo"), v.get("sbm_sb_user_memo_1"), v.get("sbm_sb_user_memo_2"), user,
                    h_id, s_id, shop_id, d)
        cur.execute("""SELECT bt_bsn_amt FROM bsn_target WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bt_st = 'M'
                          AND bt_no = REPLACE(CONVERT(varchar(7), ?, 112), '-', '')""", h_id, s_id, shop_id, d)
        if cur.fetchone() is None:
            cur.execute("""INSERT INTO bsn_target (H_ID, S_ID, SHOP_ID, BT_ST, BT_NO, BT_BSN_AMT, LIVE_YN, CRET_USRID, CRET_DT)
                           VALUES (?, ?, ?, 'M', REPLACE(CONVERT(varchar(7), ?, 112), '-', ''), ?, 'Y', ?, GETDATE())""",
                        h_id, s_id, shop_id, d, amt, user)
        else:
            cur.execute("""UPDATE bsn_target SET BT_BSN_AMT = ?, mod_dt = GETDATE(), mod_usrid = ?
                            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bt_st = 'M'
                              AND bt_no = REPLACE(CONVERT(varchar(7), ?, 112), '-', '')""", amt, user, h_id, s_id, shop_id, d)
        conn.commit()
    except Exception:
        conn.rollback()
        raise


# ───────────────────────── 세부 내역 팝업 (w_bsn_freeform_sh_popup) ─────────────────────────
POPUP = {  # 제목: (DataWindow, 인자 유형) — PB ue_retrieve 의 Choose Case
    "봉사료": ("d_bsn_svc_crg_term_rtv", "HSSFT"),
    "현금 수입계": ("d_shop_money_rtv_type1", "ELSE"),
    "당월 매출": ("d_stt_bsn_mst", "HSBSFT"),
    "시식": ("d_bsn_mlt_gd_term", "HSBSFT"),
    "선불카드 사용": ("d_bsn_mst_etc_rtv", "ELSE"),
    "선불카드 적립": ("d_prepaid_card_entry_save_rtv", "ELSE"),
    "포인트 사용": ("d_bsn_cs_pnt_shop_sum_rtv", "ELSE"),
    "선수금 내역": ("d_bsn_cs_tick_shop_term_sum_rtv", "ELSE"),
    "외상금 내역": ("d_bsn_cs_tick_shop_term_sum_rtv", "ELSE"),
    "입출금 현황": ("d_expense_entry_shop_dtl_rtv", "EPSE"),
    "사입 당일": ("d_hq_so_goods_term_rtv", "SOG"),
    "할인 내역": ("d_dst_bm_rtv", "ELSE"),
    "상품권 내역": ("d_kakao_bsn_crg", "ELSE"),
    "사입 당월 미수": ("d_sog_trd_sum_sode_compare", "SOD"),
    "사입 전월 미수": ("d_sog_trd_sum_sode_compare", "SOD"),
    "근태 현황": ("d_suw_cret", "SUW"),
}


def popup_default_dates(title: str, bsn_dt: str) -> tuple:
    """팝업을 처음 열 때 기간 (PB: 처음 열 때만 바꿈 — ib_click = False)"""
    d = date.fromisoformat(bsn_dt[:10])
    last = lambda x: x.replace(day=calendar.monthrange(x.year, x.month)[1])  # noqa: E731
    if title in ("당월 매출", "사입 당월 미수", "근태 현황"):
        f = d.replace(day=1)
        return f.isoformat(), last(f).isoformat()
    if title == "사입 전월 미수":
        f = (d.replace(day=1) - __import__("datetime").timedelta(days=1)).replace(day=1)
        return f.isoformat(), last(f).isoformat()
    return d.isoformat(), d.isoformat()


def fetch_popup(conn, title: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    if title not in POPUP:
        raise ValueError(f"세부 내역 종류 오류: {title}")
    dw, typ = POPUP[title]
    a = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    if typ in ("HSBSFT", "SOG"):
        a["b_id"] = ""
    elif typ == "EPSE":
        a.update({"epse_dps_yn": "", "live_yn": "Y"})
    elif typ == "SOD":
        a.update({"sode_id": fm_dt[:4] + fm_dt[5:7], "trd_id": "", "memo": "", "trd_crg_dt": ""})
    rep = pbdw_db.build_report(conn, dw, a)
    out = {"title": title, "report": rep, "fm_dt": fm_dt, "to_dt": to_dt, "dddw": {}, "hide": [], "dateLocked": typ == "SOD"}
    cur = conn.cursor()
    if typ == "SOG":
        # PB: 숨김 컬럼 + 대분류·소분류·거래처 거르기(ue_filter) — 화면에서 거름. live_yn = 'Y' 행만
        out["hide"] = ["shop_shop_nm", "gd_prs_per", "sog_odr_qty", "sog_rcv_qty", "gdspt_id", "info",
                       "soe_dlr_vehicle_id", "sog_jc_st"]
        rep["rows"] = [r for r in rep["rows"] if (r.get("live_yn") or "") == "Y"]
        out["filters"] = _sog_filters(conn, h_id, s_id)
    elif typ == "SOD":
        # trd_id dddw: d_trader_dddw_list_hq (h_id, s_id, 'ALL')
        rows = pbdw_db.retrieve(conn, "d_trader_dddw_list_hq", {"h_id": h_id, "s_id": s_id, "shop_id": "ALL"})
        out["dddw"]["trd_id"] = _dddw_map("d_sog_trd_sum_sode_compare", "trd_id", rows)
    elif typ == "SUW":
        # PB ue_suws: suws_dt_01~31 의 dddw 목록 = suser_work_skd (h_id, s_id, 'ALL', live_yn = 'Y') + ('', '@') — 근태 일정 등록과 공용
        from suser_work.suw_cret_db import suws_dt_dddw   # 순환 참조 방지(suw_cret_db 가 이 모듈의 close_check 를 씀)
        out["dddw"].update(suws_dt_dddw(conn, h_id, s_id))
    return out


def _dddw_map(dw: str, col: str, rows: list) -> dict:
    spec = load_spec(dw)
    o = next((x for x in spec["objects"] if x["type"] == "column" and (x.get("column") == col or x.get("name") == col)), {})
    dc = str(o.get("dddw.datacolumn") or "").lower()
    disp = str(o.get("dddw.displaycolumn") or "").lower()
    return {str(r.get(dc, "")).strip(): r.get(disp) for r in rows} if dc and disp else {}


def _sog_filters(conn, h_id: str, s_id: str) -> dict:
    """사입 당일 거르기 목록 (PB dw_gd_ts·dw_trd_ts)
    대분류 d_so_major_dddw_list(h_id, s_id) · 거래처 uo_trader_rtv(ib_sorder) = d_trader_dddw_list_sorder(h_id, 'ALL', 'ALL')"""
    major = pbdw_db.retrieve(conn, "d_so_major_dddw_list", {"h_id": h_id, "s_id": s_id})
    trader = pbdw_db.retrieve(conn, "d_trader_dddw_list_sorder", {"h_id": h_id, "s_id": "ALL", "shop_id": "ALL"})
    return {"major": major, "trader": trader}


def fetch_so_minor(conn, h_id: str, s_id: str, gdmj_id: str) -> list:
    return pbdw_db.retrieve(conn, "d_so_minor_dddw_list_arg", {"h_id": h_id, "s_id": s_id, "gdmj_id": gdmj_id})
