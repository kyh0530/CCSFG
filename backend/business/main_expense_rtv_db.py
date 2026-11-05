"""
main_expense_rtv_db.py  –  수도광열비 분석 DB 모듈 (경영관리 > 수도광열비 분석)  [CCSFG 2026-10-22]

PB 원본: w_main_expense_rtv (ccBussiness_Etc.pbl) — 탭 3개
  탭1 '수도광열비 현황'   d_main_expense_rtv (h, s, shop, 1/1, 12/31) — 그래프(관리비·전기료·가스료·수도료 월별, 만원)
                          + 하위 d_main_expense_grid (같은 인자). 브랜드·매장 필수(PB f_msg 402·401), 연도(em_month yyyy)
  탭2 '수도광열비 등록'   d_main_expense_entry_cret — 저장 화면이라 CLAUDE.md §25 S 결과 후
  탭3 '매장별 통합 조회'  d_main_expense_hq_rtv (h, s, shop, 기간) — 그리드, 매장 'ALL' 허용

SQL 보정 (OVERRIDE_SQL):
  d_main_expense_hq_rtv 는 SELECT 와 GROUP BY 에 같은 식 isnull(epse_crg_cfm_dt, :to_dt) 가 있다.
  값을 인자로 보내면 두 자리가 다른 인자라 SQL Server 가 '집계 함수나 GROUP BY 절에 없음'(8120) 오류를 낸다
  → GROUP BY 쪽만 원래 칸 epse_crg_cfm_dt 로 (보이는 값 같음. 날짜가 빈 줄과 끝 날짜인 줄이 한 줄로 합쳐지지 않는 것만 다름).
DB 부하 (CLAUDE.md §22):
  EXPENSE_ENTRY 기본 키 (H, S, SHOP, BSN_DT, EPS_NO) — 탭1 은 브랜드·매장을 골라 Seek.
  탭3 매장 'ALL' 은 브랜드 매장 목록 IN(seek_shops), 브랜드가 비면 브랜드별로 나눠 조회.
"""

import re

import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW_YEAR = "d_main_expense_rtv"
DW_HQ = "d_main_expense_hq_rtv"

_GRP = re.compile(r"(group\s+by.*?)isnull\(\s*epse_crg_cfm_dt\s*,\s*:to_dt\s*\)", re.I | re.S)
_sql = load_spec(DW_HQ)["retrieve"]
assert _GRP.search(_sql), f"{DW_HQ}: GROUP BY 의 isnull(epse_crg_cfm_dt, :to_dt) 를 찾지 못함 — PB 원본이 바뀌었는지 확인"
pbdw_db.OVERRIDE_SQL[DW_HQ] = _GRP.sub(lambda m: m.group(1) + "epse_crg_cfm_dt", _sql)


def fetch_year(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, year: str) -> dict:
    """탭1 — PbReport 용 {dw, args, rows, nested}"""
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": f"{year}-01-01", "to_dt": f"{year}-12-31"}
    return pbdw_db.build_report(conn, DW_YEAR, args)


def fetch_hq(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """탭3 — PbGrid 용 {dw, args, rows}"""
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
        if not ids:
            continue
        args = {"h_id": h_id, "s_id": sid, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        rows += pbdw_db.retrieve(conn, DW_HQ, args, seek_shops=ids if shop_id == "ALL" else None)
    return {"dw": DW_HQ, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}, "rows": rows}


# ───────── 탭 '수도광열비 등록' (d_main_expense_entry_cret · EXPENSE_ENTRY) — [2026-10-23 사용자 지시: S 결과 없이 저장 화면 진행] ─────────
# PB tabpage_2:
#   조회 (h, s, shop, 기간) 수도광열비 구분(eps_main_st)이 있는 계정의 입출금(live_yn 'Y'). 브랜드 필수.
#   고칠 수 있는 칸: 계정(목록 d_main_expense_dddw_list)·메모·결제 유형·금액(epse_real_amt)·업체명·사업자번호·은행명·계좌번호·예금주.
#   [엑셀 등록] wf_excel_insert: 엑셀(매장ID·일자·계정명·업체명·금액·…·메모) → 매장으로 브랜드·매장명, 계정명으로 계정 ID 를 찾아 새 줄
#     (epse_st 'G', epse_tm 지금, epse_dps_yn 'N', epse_biz_st 'B', epse_crg_st 'X', epse_amt = epse_real_amt = 금액, 세액·할인 0, pos_id = 로그인 ID, live_yn 'Y').
#     PB 는 엑셀의 은행명·계좌번호·예금주를 옮기지 않는다 — PB 그대로(표에서 직접 고칠 수 있음).
#   [삭제] 고른 줄 바로 DELETE (ue_delete → ue_save('D')). PB [신규]는 키(일자·순번)를 넣을 칸이 없어 저장되지 않는 구조라 웹에는 두지 않음.
# 순번(eps_no, smallint): PB 는 브랜드 전체 음수 eps_no 의 MAX − 1 부터 하나씩 내려가 같은 (매장, 일자)의 기존 음수 번호와 겹칠 수 있다(키 중복 오류)
#   → 같은 (h, s, 매장, 일자) 안의 가장 작은 음수 − 1 부터 (키 (H,S,SHOP,BSN_DT,EPS_NO) 앞부분 Seek, 겹침 없음). 음수 = 본사 입력분(POS 는 양수)이라는 PB 규칙은 같음.
DW_REG = "d_main_expense_entry_cret"
DW_ACC = "d_main_expense_dddw_list"
CRG_ST = {"C": "현금", "D": "신용카드", "O": "온라인", "P": "상품권", "R": "외상", "M": "적립금결제", "H": "체크카드", "X": "기타"}
_TEXT = {"memo": ("메모(내역)", 200), "epse_trd_nm": ("업체명", 50), "epse_trd_biz_no": ("사업자번호", 15),
         "epse_bank_nm": ("은행명", 50), "epse_anum": ("계좌번호", 50), "epse_bank_onr_nm": ("예금주", 50)}   # sys.columns varchar 바이트
_REG_KEEP = {"expense_entry_h_id": "h_id", "expense_entry_s_id": "s_id", "expense_entry_shop_id": "shop_id", "bsn_dt": "bsn_dt",
             "expense_entry_eps_no": "eps_no", "shop_shop_nm": "shop_nm", "expense_entry_eps_id": "eps_id", "expense_entry_memo": "memo",
             "expense_entry_epse_crg_st": "epse_crg_st", "expense_entry_epse_real_amt": "epse_real_amt",
             "expense_entry_epse_trd_nm": "epse_trd_nm", "expense_entry_epse_trd_biz_no": "epse_trd_biz_no",
             "epse_bank_nm": "epse_bank_nm", "epse_anum": "epse_anum", "epse_bank_onr_nm": "epse_bank_onr_nm",
             "expense_entry_cret_usrid": "cret_usrid", "expense_entry_cret_dt": "cret_dt",
             "expense_entry_mod_usrid": "mod_usrid", "expense_entry_mod_dt": "mod_dt"}


def fetch_reg(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW_REG, args, seek_shops=pbdw_db.seek_shops_for(conn, DW_REG, h_id, s_id, shop_id))
    out = []
    for r in rows:
        d = {new: r.get(old) for old, new in _REG_KEEP.items()}
        for k in ("bsn_dt", "cret_dt", "mod_dt"):
            if hasattr(d.get(k), "isoformat"):
                d[k] = d[k].isoformat()
        out.append(d)
    return {"rows": out}


def fetch_accounts(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """계정 목록 (PB dddw d_main_expense_dddw_list — 수도광열비 구분이 있는 사용 계정)"""
    rows = pbdw_db.retrieve(conn, DW_ACC, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id})
    return sorted([{"eps_id": r.get("eps_id"), "eps_nm": r.get("eps_nm"), "sort_no": r.get("sort_no")} for r in rows],
                  key=lambda x: (x["sort_no"] or 0, str(x["eps_id"] or "")))


def _amt(label: str, v):
    if v is None or str(v).strip() == "":
        raise ValueError(f"{label} 금액을 입력하세요.")
    try:
        f = round(float(str(v).replace(",", "")), 2)
    except (TypeError, ValueError):
        raise ValueError(f"{label} 금액은 숫자만 입력할 수 있습니다. ('{v}')") from None
    if abs(f) > 9999999999.99:
        raise ValueError(f"{label} 금액이 너무 큽니다. ('{v}')")
    return f


def _texts(row: dict, label: str) -> dict:
    from common_db import check_varchar_bytes
    vals = {}
    for k, (nm, b) in _TEXT.items():
        if k in row:
            v = row.get(k)
            v = None if v is None else str(v)
            check_varchar_bytes([(f"{label} {nm}", v, b)])
            vals[k] = v
    return vals


def save_reg(conn: pyodbc.Connection, h_id: str, s_id: str, user_id: str, rows: list, deletes: list, scope_check=None) -> dict:
    """rows: 고친 줄 {shop_id, bsn_dt, eps_no, 칸…} / 새 줄 {_new, _line, shop_id, bsn_dt, eps_nm, epse_trd_nm, epse_amt, memo}
    deletes: [{shop_id, bsn_dt, eps_no}] — 한 트랜잭션. s_id = 위에서 고른 브랜드(PB 도 그 브랜드 계정으로 찾음)"""
    import re as _re
    upd = ins = dele = 0
    cur = conn.cursor()
    next_no = {}
    try:
        for i, r in enumerate(rows or [], 1):
            shop = str(r.get("shop_id") or "").strip()
            dt = str(r.get("bsn_dt") or "").strip()[:10]
            if r.get("_new"):
                ln = r.get("_line") or i
                label = f"{ln}라인"
                if not shop:
                    raise ValueError(f"{ln}라인의 매장 ID를 입력하시기 바랍니다. 매장 ID는 필수값 입니다.")   # PB 문구
                if not _re.fullmatch(r"\d{4}-\d{2}-\d{2}", dt):
                    raise ValueError(f"{label} 일자는 YYYY-MM-DD(예: 2026-10-01) 로 입력하세요. ({r.get('bsn_dt')})")
                cur.execute("SELECT s_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop)
                if not cur.fetchone():
                    raise ValueError(f"{ln} 라인의 매장 ID가 잘못 되었습니다.\n확인 하시기 바랍니다.({shop})")   # PB 문구 (고른 브랜드의 매장이어야 함)
                if scope_check:
                    scope_check(h_id, s_id, shop)
                eps_nm = str(r.get("eps_nm") or "").strip()
                cur.execute("SELECT eps_id FROM expense WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id IN ('ALL', ?) "
                            "AND live_yn = 'Y' AND eps_nm = ?", h_id, s_id, shop, eps_nm)
                hit = cur.fetchone()
                if not hit:
                    raise ValueError(f"{ln} 라인의 계정명이 잘못 되었습니다.\n확인 하시기 바랍니다.({eps_nm})")   # PB 문구
                amt = _amt(label, r.get("epse_amt"))
                tx = _texts({"memo": r.get("memo"), "epse_trd_nm": r.get("epse_trd_nm")}, label)
                key = (shop, dt)
                if key not in next_no:
                    cur.execute("SELECT MIN(eps_no) FROM expense_entry WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? "
                                "AND bsn_dt = ? AND eps_no < 0", h_id, s_id, shop, dt)
                    m = cur.fetchone()
                    mn = m[0] if m and m[0] is not None and not isinstance(m[0], str) else 0
                    next_no[key] = int(mn) - 1
                no = next_no[key]
                if no < -32768:
                    raise ValueError(f"{label} 그날 입력 건수가 너무 많습니다.")
                next_no[key] = no - 1
                cur.execute(
                    "INSERT INTO expense_entry (h_id, s_id, shop_id, bsn_dt, eps_no, eps_id, epse_dps_yn, epse_tm, epse_st, epse_crg_st, "
                    "pos_id, epse_amt, epse_tax_amt, epse_dst_amt, epse_real_amt, epse_trd_nm, epse_biz_st, memo, live_yn, cret_usrid, cret_dt) "
                    "VALUES (?, ?, ?, ?, ?, ?, 'N', GETDATE(), 'G', 'X', ?, ?, 0, 0, ?, ?, 'B', ?, 'Y', ?, GETDATE())",
                    h_id, s_id, shop, dt, no, hit[0], str(user_id)[:10], amt, amt, tx.get("epse_trd_nm"), tx.get("memo"), user_id)
                ins += 1
                continue
            label = f"{i}번째 줄({shop} {dt})"
            try:
                no = int(r.get("eps_no"))
            except (TypeError, ValueError):
                raise ValueError(f"{label} 순번이 없습니다. 다시 조회해 주세요.") from None
            if scope_check:
                scope_check(h_id, s_id, shop)
            sets, vals = [], []
            if "eps_id" in r:
                cur.execute("SELECT COUNT(*) FROM expense WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id IN ('ALL', ?) "
                            "AND live_yn = 'Y' AND eps_main_st IS NOT NULL AND eps_main_st <> '' AND eps_id = ?", h_id, s_id, shop, r.get("eps_id"))
                c = cur.fetchone()
                if not c or not c[0]:
                    raise ValueError(f"{label} 계정을 목록에서 고르세요.")
                sets.append("eps_id = ?"); vals.append(r.get("eps_id"))
            if "epse_crg_st" in r:
                if r.get("epse_crg_st") not in CRG_ST:
                    raise ValueError(f"{label} 결제 유형을 목록에서 고르세요.")
                sets.append("epse_crg_st = ?"); vals.append(r.get("epse_crg_st"))
            if "epse_real_amt" in r:
                sets.append("epse_real_amt = ?"); vals.append(_amt(label, r.get("epse_real_amt")))
            for k, v in _texts(r, label).items():
                sets.append(f"{k} = ?"); vals.append(v)
            if not sets:
                continue
            cur.execute(f"UPDATE expense_entry SET {', '.join(sets)}, mod_usrid = ?, mod_dt = GETDATE() "
                        "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?",
                        *vals, user_id, h_id, s_id, shop, dt, no)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for d in deletes or []:
            shop = str(d.get("shop_id") or "").strip()
            dt = str(d.get("bsn_dt") or "").strip()[:10]
            try:
                no = int(d.get("eps_no"))
            except (TypeError, ValueError):
                raise ValueError("삭제할 줄의 키가 없습니다.") from None
            if not (shop and _re.fullmatch(r"\d{4}-\d{2}-\d{2}", dt)):
                raise ValueError("삭제할 줄의 키가 없습니다.")
            if scope_check:
                scope_check(h_id, s_id, shop)
            cur.execute("DELETE FROM expense_entry WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?",
                        h_id, s_id, shop, dt, no)
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd, "inserted": ins, "deleted": dele}
