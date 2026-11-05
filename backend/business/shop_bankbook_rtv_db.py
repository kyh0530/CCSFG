"""
shop_bankbook_rtv_db.py  –  통장거래 현황 DB 모듈 (경영관리 > 통장거래 현황)  [CCSFG 2026-10-22]

PB 원본: w_shop_bankbook_rtv (ccBussiness_Etc.pbl) — 보이는 탭 3개 (탭3 '매장별 합계'·탭4 '카드 발행 현황'은 PB 에서 숨김)
  탭1 '통장 거래 내역'   d_bank_entry_cret (h, s, shop, 기간) + 화면 거르기(ue_filter) + '최종 반영 시간'
  탭2 '계좌별 잔액 내역' d_bank_entry_sum_rtv (h, s, b, shop, 기간) — 입출금 관리자(epse_admin_yn)만 (PB ue_security)
  탭1 저장 save_list · 탭5 '매장별 통장 등록' fetch_book·save_book · [거래내역 계정분류] 팝업 fetch_match·fetch_minor·save_match·save_minor (2026-10-23)

SQL 보정:
  d_bank_entry_cret 는 본사의 모든 매장 통장 거래를 읽고 PB 화면이 매장 조건으로 거른다(ue_filter: shop_s_id·shop_shop_id·shop_b_id).
  그대로 두면 매장 계정도 다른 매장 거래를 받게 되므로, 같은 매장 조건을 통장 목록(BB) 안에 넣어 서버에서 거른다(OVERRIDE_SQL).
  보이는 결과는 PB 와 같다(PB 도 같은 조건으로 거른 뒤 보여 줌). 지사(b_id)는 SQL 인자에 없어 아래에서 거른다.
  응답은 보이는 칸 + 거르기 칸만 (visible_columns).
DB 부하 (CLAUDE.md §22):
  BANK_ENTRY(64만 행) 기본 키는 (H_ID, BIZ_ID, BE_NO) 뿐이라 계좌·날짜로 찾지 못한다 → 인덱스 (H_ID, BE_ANUM, BE_DT) 를
  db_scripts/ccsfg_perf_index.sql 에 추가(사용자 실행). 통장 목록(SHOP_BANKBOOK 수백 행)에서 계좌별로 찾아 들어가게 된다.
"""

import re

import pyodbc

from common_db import shop_ids_or_none
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW_LIST = "d_bank_entry_cret"
DW_SUM = "d_bank_entry_sum_rtv"

_BB_AT = "and shop_bankbook.live_yn = 'Y'"
_BB_ADD = ("\n                      and shop.h_id = :h_id"
           "\n                      and shop.s_id = CASE ISNULL(:s_id, '') WHEN '' THEN shop.s_id ELSE ISNULL(:s_id, '') END"
           "\n                      and shop.shop_id = CASE ISNULL(:shop_id, 'ALL') WHEN 'ALL' THEN shop.shop_id ELSE ISNULL(:shop_id, 'ALL') END")
_sql = load_spec(DW_LIST)["retrieve"]
assert _sql.count(_BB_AT) == 1, f"{DW_LIST}: 통장 목록 조건을 찾지 못함 — PB 원본이 바뀌었는지 확인"
pbdw_db.OVERRIDE_SQL[DW_LIST] = _sql.replace(_BB_AT, _BB_AT + _BB_ADD)

# d_bank_entry_sum_rtv: 기초·기말 잔액(MINBE·MAXBE) 파생 표는 BANK_ENTRY 줄마다 '그 계좌의 최대 날짜'·'그날 최대 번호'를
# 다시 찾고, ROW_NUMBER() 때문에 바깥 본사 조건도 안으로 못 들어가 모든 본사를 계산한다(예상 비용 2.6만~2.8만).
# 같은 뜻 = (본사, 사업자, 계좌)마다 기준일 전(기초: < 시작일, 기말: <= 종료일) 마지막 거래 1줄(날짜 → 번호 큰 순)의 잔액
# → PARTITION BY 계좌 ORDER BY BE_DT DESC, BE_NO DESC 의 첫 줄로 바꾼다. BE_NO 는 (H_ID, BIZ_ID) 안에서 유일(기본 키)이라 고르는 줄이 같다.
# 파생 표는 SB.H_ID(= :H_ID)로만 이어 붙고 rownum 칸은 쓰지 않으므로 안에 H_ID = :H_ID 를 넣어도 결과가 같다.
_SUB = re.compile(r"\(SELECT ROW_NUMBER\(\) OVER \(ORDER BY be_no desc\) rownum,.*?\) AS (MINBE|MAXBE)", re.S)


def _last_blc(m):
    which = m.group(1)
    cond = "BE_DT < :FM_DT" if which == "MINBE" else "BE_DT <= :TO_DT"
    pre = "MIN" if which == "MINBE" else "MAX"
    return (f"(SELECT H_ID, BIZ_ID, BE_ANUM {pre}BE_ANUM, BE_BLC_AMT {pre}AMT "
            f"FROM (SELECT H_ID, BIZ_ID, BE_ANUM, BE_BLC_AMT, "
            f"ROW_NUMBER() OVER (PARTITION BY H_ID, BIZ_ID, BE_ANUM ORDER BY BE_DT DESC, BE_NO DESC) AS RN "
            f"FROM BANK_ENTRY WITH(NOLOCK) WHERE H_ID = :H_ID AND {cond}) AS LB "
            f"WHERE RN = 1) AS {which}")


_sql = load_spec(DW_SUM)["retrieve"]
assert [m.group(1) for m in _SUB.finditer(_sql)] == ["MINBE", "MAXBE"], f"{DW_SUM}: 잔액 파생 표를 찾지 못함 — PB 원본이 바뀌었는지 확인"
pbdw_db.OVERRIDE_SQL[DW_SUM] = _SUB.sub(_last_blc, _sql)

# 화면 거르기(PB ue_filter)에 쓰는 칸 — 보이는 칸과 함께 보낸다
_FILTER_COLS = {"biz_id", "be_no", "shop_s_id", "shop_shop_id", "be_epse_incl_yn",   # 저장 키·범위 확인 (2026-10-23)
                "shop_b_id", "be_anum_replace", "bank_nm", "be_finish_yn", "be_finish_id", "be_tr_nm", "be_tr_st",
                "be_nm", "shop_memo", "be_in_amt", "be_out_amt", "sb_group_nm"}


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW_LIST, args, seek_shops=shop_ids_or_none(conn, h_id, s_id, shop_id))
    if b_id:   # PB ue_filter: shop_b_id = 지사
        rows = [r for r in rows if (r.get("shop_b_id") or "") == b_id]
    keep = pbdw_db.visible_columns(DW_LIST) | _FILTER_COLS
    rows = [{k: v for k, v in r.items() if k in keep} for r in rows]
    # PB ue_retrieve: select max(isnull(mod_dt, cret_dt)) from bank_entry where h_id = 본사 → '최종 반영 시간'
    cur = conn.cursor()
    cur.execute("SELECT MAX(ISNULL(mod_dt, cret_dt)) FROM bank_entry WITH(NOLOCK) WHERE h_id = ?", h_id)
    r = cur.fetchone()
    last = r[0].isoformat() if r and r[0] is not None and hasattr(r[0], "isoformat") else None
    return {"dw": DW_LIST, "args": {**args, "b_id": b_id}, "rows": rows, "last_dt": last}


def fetch_sum(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "b_id": b_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW_SUM, args, seek_shops=shop_ids_or_none(conn, h_id, s_id, shop_id))
    return {"dw": DW_SUM, "args": args, "rows": rows}


# ───────── 저장 — [2026-10-23 사용자 지시: S 결과 없이 저장 화면 진행] ─────────
# PB ue_save: 탭1(d_bank_entry_cret)·탭5(d_shop_bankbook_cret)만, 입출금 관리자(epse_admin_yn)만 — 라우터에서 검사.
# PB 의 [신규]·[삭제](조상 창 ue_new·ue_delete)는 비어 있다 → 두 탭 모두 있는 줄 고치기만. 고친 줄은 mod_usrid·mod_dt.
# 칸 길이는 sys.columns(varchar 바이트).
DW_BOOK = "d_shop_bankbook_cret"
DW_MATCH = "d_shopbook_entry_cret_pop"
DW_MINOR = "d_shopbook_minor_cret_pop"
DW_MINOR_LIST = "d_shop_bankbook_minor_dddw_list"
FINISH_ID = {"": "", "SUSER_WORK_ARBEIT": "일용직 급여", "EXPENSE_ENTRY": "입출금"}   # PB be_finish_id ddlb
FIND_ST = {"E": "내역문구", "B": "계좌별칭", "K": "키워드"}                        # PB sbe_find_st
MINOR_ST = {"J": "자금", "S": "손익"}                                              # PB sbmr_st


def _yn(label: str, v) -> str:
    v = str(v or "N").strip().upper()
    if v not in ("Y", "N"):
        raise ValueError(f"{label} 값은 Y 또는 N 이어야 합니다. ('{v}')")
    return v


def _txt(label: str, v, max_bytes: int, required: bool = False):
    from common_db import check_varchar_bytes
    s = None if v is None else str(v)
    if required and not (s or "").strip():
        raise ValueError(f"{label}을(를) 입력하세요.")
    check_varchar_bytes([(label, s, max_bytes)])
    return s if (s or "") != "" else None


def _small(label: str, v):
    if v is None or str(v).strip() == "":
        return None
    try:
        n = int(float(str(v).replace(",", "")))
    except (TypeError, ValueError):
        raise ValueError(f"{label}은(는) 숫자만 입력할 수 있습니다. ('{v}')") from None
    if not -32768 <= n <= 32767:
        raise ValueError(f"{label}은(는) -32,768 ~ 32,767 사이로 입력하세요. ('{v}')")
    return n


def save_list(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, scope_check=None) -> dict:
    """탭1 — rows: [{biz_id, be_no, shop_s_id, shop_shop_id, be_nm, be_tr_nm, be_finish_id, be_finish_yn, be_epse_incl_yn}]
    PB 수정 칸(tabsequence): 계좌명·거래 내역·매칭유형·매칭·입출금 강제 제외. 그룹명(sb_group_nm)은 PB 에서 입력돼도 저장 칸이 아니라 뺌."""
    upd = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            label = f"{i}번째 줄(거래 일련 번호 {r.get('be_no')})"
            biz = str(r.get("biz_id") or "").strip()
            try:
                no = int(r.get("be_no"))
            except (TypeError, ValueError):
                raise ValueError(f"{label} 키가 없습니다. 다시 조회해 주세요.") from None
            if not biz:
                raise ValueError(f"{label} 키가 없습니다. 다시 조회해 주세요.")
            if scope_check:
                scope_check(h_id, r.get("shop_s_id") or "", r.get("shop_shop_id") or "ALL")
            fid = str(r.get("be_finish_id") or "").strip()
            if fid not in FINISH_ID:
                raise ValueError(f"{label} 매칭유형을 목록에서 고르세요.")
            vals = [_txt(f"{label} 계좌명", r.get("be_nm"), 50, True), _txt(f"{label} 거래 내역", r.get("be_tr_nm"), 50, True),
                    fid or None, _yn(f"{label} 매칭", r.get("be_finish_yn")), _yn(f"{label} 입출금 강제 제외", r.get("be_epse_incl_yn"))]
            cur.execute("UPDATE bank_entry SET be_nm = ?, be_tr_nm = ?, be_finish_id = ?, be_finish_yn = ?, be_epse_incl_yn = ?, "
                        "mod_usrid = ?, mod_dt = GETDATE() WHERE h_id = ? AND biz_id = ? AND be_no = ?",
                        *vals, user_id, h_id, biz, no)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd}


_BOOK_COLS = ("h_id", "s_id", "b_id", "shop_id", "shop_shop_nm", "sb_anum", "sb_anum_replace", "sb_nm", "bank_nm", "sb_epse_yn",
              "sb_open_dt", "sb_in_view_yn", "sb_out_view_yn", "live_yn", "info", "sb_group_nm", "memo", "bank_id", "shop_memo",
              "cret_usrid", "cret_dt", "mod_usrid", "mod_dt", "shop_sort_no")


def fetch_book(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str) -> dict:
    """탭5 '매장별 통장 등록' — d_shop_bankbook_cret 원본 SQL (SHOP_BANKBOOK 기본 키 H_ID 앞부분). 보이는 칸 + 거르기·키 칸만."""
    args = {"h_id": h_id, "s_id": s_id, "b_id": b_id, "shop_id": shop_id}
    out = []
    for r in pbdw_db.retrieve(conn, DW_BOOK, args):
        d = {k: r.get(k) for k in _BOOK_COLS}
        for k in ("sb_open_dt", "cret_dt", "mod_dt"):
            if hasattr(d.get(k), "isoformat"):
                d[k] = d[k].isoformat()
        out.append(d)
    return {"rows": out}


def save_book(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, scope_check=None) -> dict:
    """탭5 — rows: [{s_id, shop_id, old_sb_anum, sb_anum, sb_nm, sb_epse_yn, sb_in_view_yn, sb_out_view_yn, live_yn, info, sb_group_nm, memo}]
    PB updatekeyinplace=yes: 계좌번호(키)도 고칠 수 있다 → 원래 계좌번호로 찾아 바꾼다. 같은 매장에 이미 있는 계좌번호로는 못 바꾼다(키 중복)."""
    upd = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            sid = str(r.get("s_id") or "").strip()
            shop = str(r.get("shop_id") or "").strip()
            old = str(r.get("old_sb_anum") or "").strip()
            label = f"{i}번째 줄({r.get('shop_shop_nm') or shop} {old})"
            if not (sid and shop and old):
                raise ValueError(f"{label} 키가 없습니다. 다시 조회해 주세요.")
            if scope_check:
                scope_check(h_id, sid, shop)
            anum = (_txt(f"{label} 계좌번호", r.get("sb_anum"), 20, True) or "").strip()
            if anum != old:
                cur.execute("SELECT COUNT(*) FROM shop_bankbook WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sb_anum = ?",
                            h_id, sid, shop, anum)
                c = cur.fetchone()
                if c and c[0]:
                    raise ValueError(f"{label} 계좌번호 {anum} 은(는) 이 매장에 이미 있습니다.")
            vals = [anum, _txt(f"{label} 계좌명", r.get("sb_nm"), 50),
                    _yn(f"{label} 입출금 관리", r.get("sb_epse_yn")), _yn(f"{label} 입금 조회", r.get("sb_in_view_yn")),
                    _yn(f"{label} 출금 조회", r.get("sb_out_view_yn")), _yn(f"{label} 사용", r.get("live_yn")),
                    _txt(f"{label} 예금명", r.get("info"), 200), _txt(f"{label} 그룹명", r.get("sb_group_nm"), 100),
                    _txt(f"{label} Memo", r.get("memo"), 200)]
            cur.execute("UPDATE shop_bankbook SET sb_anum = ?, sb_nm = ?, sb_epse_yn = ?, sb_in_view_yn = ?, sb_out_view_yn = ?, "
                        "live_yn = ?, info = ?, sb_group_nm = ?, memo = ?, mod_usrid = ?, mod_dt = GETDATE() "
                        "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sb_anum = ?",
                        *vals, user_id, h_id, sid, shop, old)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd}


# ── [거래내역 계정분류] 팝업 (w_shop_bankbook_minor_cret_pop): 탭 '계정 매칭 등록'·'계정 분류 등록' ──
# 본사 단위 표(s_id·shop_id 'ALL'). 번호(sbe_no·sbmr_no)는 자동 번호(IDENTITY, sys.columns). PB [신규] = 새 줄(h, 'ALL', 'ALL', live 'Y'),
# [삭제]는 PB 에 스크립트가 없어 동작하지 않음 → 웹도 없음(사용 칸을 끈다).
# 조회는 PB 그대로 h_id 만 — 두 표는 기본 키가 번호뿐이라 본사 조건은 거르기(행 수가 적은 기준 표, 인덱스 추가 불필요).
def _rows(conn, dw: str, h_id: str, cols: tuple) -> list:
    out = []
    for r in pbdw_db.retrieve(conn, dw, {"h_id": h_id}):
        d = {k: r.get(k) for k in cols}
        for k in ("cret_dt", "mod_dt"):
            if hasattr(d.get(k), "isoformat"):
                d[k] = d[k].isoformat()
        out.append(d)
    return out


def fetch_match(conn: pyodbc.Connection, h_id: str) -> dict:
    return {"rows": _rows(conn, DW_MATCH, h_id, ("sbe_no", "sbe_nm", "sbe_find_st", "sbmr_no", "live_yn", "sort_no",
                                                  "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"))}


def fetch_minor(conn: pyodbc.Connection, h_id: str) -> dict:
    return {"rows": _rows(conn, DW_MINOR, h_id, ("sbmr_no", "sbmr_nm", "sbmr_st", "sort_no", "live_yn",
                                                  "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"))}


def fetch_minor_list(conn: pyodbc.Connection, h_id: str) -> list:
    """계정 분류 목록 (PB dddw d_shop_bankbook_minor_dddw_list — 사용 중·본사 공통 + 빈 줄)"""
    rows = pbdw_db.retrieve(conn, DW_MINOR_LIST, {"h_id": h_id})
    out = [{"sbmr_no": r.get("sbmr_no"), "sbmr_nm": r.get("sbmr_nm"), "sort_no": r.get("sort_no")} for r in rows]
    return sorted(out, key=lambda x: (x["sort_no"] if x["sort_no"] is not None else 0, str(x["sbmr_nm"] or "")))


def _no_or_none(label: str, v):
    if v is None or str(v).strip() in ("", "0"):
        return None
    try:
        return int(float(v))
    except (TypeError, ValueError):
        raise ValueError(f"{label} 계정 분류를 목록에서 고르세요.") from None


def save_match(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list) -> dict:
    """rows: 고친 줄 {sbe_no, 칸…} / 새 줄 {_new, _line, 칸…} — PB ue_dw_validation 문구 그대로"""
    upd = ins = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            st = str(r.get("sbe_find_st") or "").strip()
            if not st:
                raise ValueError(f"{ln}Line에 매칭 유형을 선택하세요.")
            if st not in FIND_ST:
                raise ValueError(f"{ln}Line 매칭 유형을 목록에서 고르세요.")
            nm = _txt(f"{ln}Line 매칭명", r.get("sbe_nm"), 100)
            if not (nm or "").strip():
                raise ValueError(f"{ln}Line에 매칭명을 입력하세요.")
            mno = _no_or_none(f"{ln}Line", r.get("sbmr_no"))
            if mno is not None:
                cur.execute("SELECT COUNT(*) FROM shop_bankbook_minor WITH(NOLOCK) WHERE sbmr_no = ? AND h_id = ?", mno, h_id)
                c = cur.fetchone()
                if not c or not c[0]:
                    raise ValueError(f"{ln}Line 계정 분류를 목록에서 고르세요.")
            vals = [nm, st, mno, _yn(f"{ln}Line 사용", r.get("live_yn") or "Y"), _small(f"{ln}Line 순서", r.get("sort_no"))]
            if r.get("_new"):
                cur.execute("INSERT INTO shop_bankbook_entry (h_id, s_id, shop_id, sbe_nm, sbe_find_st, sbmr_no, live_yn, sort_no, "
                            "cret_usrid, cret_dt) VALUES (?, 'ALL', 'ALL', ?, ?, ?, ?, ?, ?, GETDATE())", h_id, *vals, user_id)
                ins += 1
                continue
            try:
                no = int(r.get("sbe_no"))
            except (TypeError, ValueError):
                raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.") from None
            cur.execute("UPDATE shop_bankbook_entry SET sbe_nm = ?, sbe_find_st = ?, sbmr_no = ?, live_yn = ?, sort_no = ?, "
                        "mod_usrid = ?, mod_dt = GETDATE() WHERE sbe_no = ? AND h_id = ?", *vals, user_id, no, h_id)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd, "inserted": ins}


def save_minor(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list) -> dict:
    upd = ins = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            st = str(r.get("sbmr_st") or "").strip()
            if not st:
                raise ValueError(f"{ln}Line에 계정유형을 선택하세요.")
            if st not in MINOR_ST:
                raise ValueError(f"{ln}Line 계정유형을 목록에서 고르세요.")
            nm = _txt(f"{ln}Line 분류명", r.get("sbmr_nm"), 100)
            if not (nm or "").strip():
                raise ValueError(f"{ln}Line에 분류명을 입력하세요.")
            vals = [nm, st, _small(f"{ln}Line 순서", r.get("sort_no")), _yn(f"{ln}Line 사용", r.get("live_yn") or "Y")]
            if r.get("_new"):
                cur.execute("INSERT INTO shop_bankbook_minor (h_id, s_id, shop_id, sbmr_nm, sbmr_st, sort_no, live_yn, cret_usrid, cret_dt) "
                            "VALUES (?, 'ALL', 'ALL', ?, ?, ?, ?, ?, GETDATE())", h_id, *vals, user_id)
                ins += 1
                continue
            try:
                no = int(r.get("sbmr_no"))
            except (TypeError, ValueError):
                raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.") from None
            cur.execute("UPDATE shop_bankbook_minor SET sbmr_nm = ?, sbmr_st = ?, sort_no = ?, live_yn = ?, "
                        "mod_usrid = ?, mod_dt = GETDATE() WHERE sbmr_no = ? AND h_id = ?", *vals, user_id, no, h_id)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd, "inserted": ins}
