"""
expense_entry_pb_db.py  –  입출금 내역 등록 (PB 그대로)  [CCSFG 2026-11-09]

PB 원본: w_expense_entry_cret (ccexpense.pbl) — 사용자 지시(2026-11-09): webCC 화면 대신 PB 그대로, 공급가·부가세 자동 계산만 webCC 것 남김
  - 하루 단위: d_expense_entry_cret (h_id, s_id, shop_id, fm_dt, epse_dps_yn, live_yn 'Y') — 날짜를 바꾸면 다시 조회
  - 왼쪽 계정 목록: d_expense_rtv (본사·브랜드, 매장 IN ('ALL', 매장), 사용 계정) — 분류(d_expense_minor_dddw_list)로 거름, 더블클릭 → 새 줄
  - 저장(ue_save·ue_dw_validation): 마감된 날은 막음(f_bsn_close 'C','ALL'), 금액 0 안 됨, 내역 필수
      새 줄 번호 — 화면에서 넣은 줄(C): 그날 가장 작은 번호 - 1 (음수로 내려감) / 엑셀 줄(E): 그날 브랜드 100번대 가장 큰 번호 + 1 (101부터)
  - 삭제(ue_delete): 저장된 줄은 '취소'(live_yn 'N') 체크 후 저장 — 화면이 처리
  - 엑셀 등록(wf_tg_insert_excel): A 계정명 · B 사업자번호 · C 거래처명 · D 메모(내역) · E 증빙유형 · F 결제유형 · G 금액 — 화면이 줄을 만들고 저장은 같은 경로
기존 webCC 방식 API(expense_entry_cret_*)는 모바일이 쓰므로 그대로 둔다.

웹에서 바꾼 점 (개발 이력)
- 화면 줄 번호: PB 는 '불러온 줄 중 가장 작은 번호 - 1' 이라 POS 줄(1, 2 …)만 있는 날 여러 줄을 넣으면 0, 1 … 로 올라가 기존 번호와 겹쳤다
  → DB 의 그날 그 매장 가장 작은 번호와 0 중 작은 것 - 1 (항상 음수)
- 저장 검사(금액·내역)는 저장하는 줄(새 줄·고친 줄)만 — PB 는 불러온 모든 줄을 봐서 손대지 않은 옛 줄 때문에 저장이 막힐 수 있었다
"""

from datetime import datetime
from decimal import Decimal, InvalidOperation

import pyodbc

from business.bsn_freeform_db import close_check
from common_db import check_varchar_bytes
from pbdw import pbdw_db

DW = "d_expense_entry_cret"
# EXPENSE_ENTRY varchar 바이트 (sys.columns 2026-11-09) — 화면 maxBytes 와 같게
BYTES = {"memo": (200, "내역"), "epse_trd_nm": (50, "업체명"), "epse_trd_biz_no": (15, "사업자번호"), "suser_nm": (50, "직원명"),
         "suser_tel_nb": (20, "직원 전화번호"), "suser_rgst_nb": (20, "전자문서번호"), "epse_bank_nm": (50, "은행명"),
         "epse_anum": (50, "계좌번호"), "epse_bank_onr_nm": (50, "예금주")}
CODES = {"epse_st": ("G", "P", "T", "R", "S", "X"), "epse_biz_st": ("B", "T", "F", "A"),
         "epse_crg_st": ("C", "D", "O", "P", "R", "M", "H", "X")}
# 화면 칸 이름 = PB 칸 이름에서 'expense_entry_' 를 뗀 것
TEXT_COLS = tuple(BYTES)
AMT_COLS = ("epse_real_amt", "epse_amt", "epse_tax_amt", "epse_draft_amt")


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _strip(r: dict) -> dict:
    out = {}
    for k, v in r.items():
        k2 = k[len("expense_entry_"):] if k.startswith("expense_entry_") else k
        out[k2] = v
    return out


def fetch_day(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str, dps_yn: str) -> dict:
    """그날 내역 (취소 줄 포함 — 화면이 '전체조회' 로 거름) + 계정·분류 목록"""
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "fm_dt": bsn_dt, "epse_dps_yn": dps_yn or "", "live_yn": "Y"}
    rows = [_strip(r) for r in pbdw_db.retrieve(conn, DW, args, seek_shops=pbdw_db.seek_shops_for(conn, DW, h_id, s_id, shop_id or "ALL"))]
    for r in rows:
        for k, v in list(r.items()):
            if hasattr(v, "isoformat"):
                r[k] = v.isoformat()
    shop = shop_id if shop_id and shop_id != "ALL" else "ALL"
    cur = conn.cursor()
    # d_expense_rtv — 사용 계정, 순서·분류 순 (PB sort: sort_no, epsmr_id)
    cur.execute("""SELECT eps_id, eps_nm, ISNULL(epsmr_id, ''), ISNULL(eps_dps_yn, 'N'), ISNULL(sort_no, 0)
                     FROM expense WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id IN ('ALL', ?) AND live_yn = 'Y'
                    ORDER BY ISNULL(sort_no, 0), epsmr_id, eps_id""", h_id, s_id, shop)
    accounts = [{"eps_id": _s(a[0]), "eps_nm": _s(a[1]), "epsmr_id": _s(a[2]), "eps_dps_yn": _s(a[3]) or "N"} for a in cur.fetchall()]
    # 표의 계정 목록 (d_expense_dddw_list — 사용 안 하는 계정의 옛 줄도 이름이 보이게 사용 여부 무관)
    cur.execute("SELECT eps_id, eps_nm FROM expense WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id IN ('ALL', ?) ORDER BY ISNULL(sort_no, 0), eps_id",
                h_id, s_id, shop)
    names = {}
    for a in cur.fetchall():
        names.setdefault(_s(a[0]), _s(a[1]))
    cur.execute("""SELECT epsmr_id, epsmr_nm FROM expense_minor WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id IN ('ALL', ?) AND ISNULL(live_yn, 'Y') = 'Y' ORDER BY epsmr_id""", h_id, s_id, shop)
    minors = [{"epsmr_id": _s(m[0]), "epsmr_nm": _s(m[1])} for m in cur.fetchall()]
    shop_nm = ""
    if shop != "ALL":   # 새 줄의 매장명 (PB 엑셀 등록은 고른 매장 이름을 바로 채움 — 계정 더블클릭 줄도 같게)
        cur.execute("SELECT shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop)
        r = cur.fetchone()
        shop_nm = _s(r[0]) if r else ""
    return {"rows": rows, "accounts": accounts, "eps_names": names, "minors": minors, "shop_nm": shop_nm}


def _amt(ln, label, v):
    if v is None or _s(v) == "":
        return Decimal(0)
    try:
        d = Decimal(_s(v).replace(",", ""))
    except InvalidOperation:
        raise ValueError(f"{ln}Line {label}은(는) 숫자로 입력하세요.") from None
    if abs(d) >= Decimal("1e13"):
        raise ValueError(f"{ln}Line {label}이(가) 너무 큽니다.")
    return d


def _vals(r: dict) -> dict:
    ln = r.get("_line") or ""
    v = {c: (_s(r.get(c)) or None) for c in TEXT_COLS}
    check_varchar_bytes([(f"{ln}Line {BYTES[c][1]}", v[c], BYTES[c][0]) for c in TEXT_COLS])
    for c in AMT_COLS:
        v[c] = _amt(ln, {"epse_real_amt": "금액", "epse_amt": "공급가", "epse_tax_amt": "부가세", "epse_draft_amt": "일급여"}[c], r.get(c))
    for c, ok in CODES.items():
        x = _s(r.get(c))
        if x and x not in ok:
            raise ValueError(f"{ln}Line 코드 값 오류 ({c})")
        v[c] = x or None
    v["eps_id"] = _s(r.get("eps_id"))
    v["live_yn"] = "N" if _s(r.get("live_yn")) == "N" else "Y"
    return v


def save(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str, rows: list, username: str) -> dict:
    """rows: 새 줄(_new, _src 'C'·'E')·고친 줄(eps_no, shop_id). PB ue_save 순서: 마감 확인 → 검사 → 번호 → 저장
    고친 줄의 매장은 라우터가 계정 범위로 확인한다"""
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")
    has_new = any(r.get("_new") for r in rows)
    if has_new and (not shop_id or shop_id == "ALL"):
        raise ValueError("매장을 선택하세요.")   # 새 줄은 매장을 골라야 (PB ue_add_epse f_msg 401)
    for r in rows:   # 고친 줄은 자기 매장으로 저장 (매장 '전체'로 불러와 고친 경우 — PB DataWindow Update 와 같음)
        if not r.get("_new"):
            r["shop_id"] = _s(r.get("shop_id"))
            if not r["shop_id"] or (shop_id and shop_id != "ALL" and r["shop_id"] != shop_id):
                raise ValueError(f"{r.get('_line') or ''}Line 매장 값 오류 — 다시 조회하세요.")
    dt = pbdw_db._conv_arg(bsn_dt[:10], "datetime")
    shops = ({shop_id} if has_new else set()) | {r["shop_id"] for r in rows if not r.get("_new")}
    for sh in sorted(shops):
        if close_check(conn, h_id, s_id, sh, bsn_dt[:10], "ALL") != 0:
            raise ValueError("마감이 완료되었습니다. 저장을 할수 없습니다.\n데이터를 저장 하려면 본사담당자에게 문의 하시기 바랍니다.")   # PB 문구
    checked = []
    for r in rows:
        ln = r.get("_line") or ""
        v = _vals(r)
        if v["epse_real_amt"] == 0:
            raise ValueError(f"{ln}Line에 금액을 입력하세요!")   # PB 문구
        if not v["memo"]:
            raise ValueError(f"{ln}Line에 내역을 입력하세요!")   # PB 문구
        if not v["eps_id"]:
            raise ValueError(f"{ln}Line에 계정을 고르세요.")
        checked.append((r, v))
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    ins = upd = 0
    try:
        new_c = [(r, v) for r, v in checked if r.get("_new") and r.get("_src") != "E"]
        new_e = [(r, v) for r, v in checked if r.get("_new") and r.get("_src") == "E"]
        if new_c:
            cur.execute("SELECT MIN(eps_no) FROM expense_entry WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?",
                        h_id, s_id, shop_id, dt)
            m = cur.fetchone()[0]
            no_c = min(int(m), 0) - 1 if m is not None else -1
        if new_e:
            cur.execute("SELECT ISNULL(MAX(eps_no), 100) + 1 FROM expense_entry WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND bsn_dt = ? AND eps_no >= 100",
                        h_id, s_id, dt)
            no_e = max(int(cur.fetchone()[0] or 101), 101)
        cols = ("eps_id", "epse_st", "memo", "epse_dps_yn", "epse_biz_st", "epse_crg_st", "epse_real_amt", "epse_amt", "epse_tax_amt",
                "epse_trd_nm", "epse_trd_biz_no", "epse_draft_amt", "suser_nm", "suser_tel_nb", "suser_rgst_nb", "epse_bank_nm", "epse_anum",
                "epse_bank_onr_nm", "live_yn")
        for group in (new_c, new_e):
            for r, v in group:
                if r.get("_src") == "E":
                    no, no_e = no_e, no_e + 1
                else:
                    no, no_c = no_c, no_c - 1
                v["epse_dps_yn"] = "Y" if _s(r.get("epse_dps_yn")) == "Y" else "N"
                v["epse_st"] = v["epse_st"] or "G"
                vals = [v[c] for c in cols]
                cur.execute(f"""INSERT INTO expense_entry (h_id, s_id, shop_id, bsn_dt, eps_no, epse_tm, pos_id, epse_dst_amt,
                                    {', '.join(cols)}, cret_usrid, cret_dt)
                                VALUES (?, ?, ?, ?, ?, ?, ?, 0, {', '.join('?' * len(cols))}, ?, ?)""",
                            h_id, s_id, shop_id, dt, no, now, username, *vals, username, now)
                ins += 1
        upd_cols = [c for c in cols if c != "epse_dps_yn"]   # 입금 칸은 화면에서 못 고침 (PB 탭 순서 없음)
        for r, v in checked:
            if r.get("_new"):
                continue
            try:
                no = int(r.get("eps_no"))
            except (TypeError, ValueError):
                raise ValueError(f"{r.get('_line') or ''}Line 번호 값 오류 — 다시 조회하세요.") from None
            sets = ", ".join(f"{c} = ?" for c in upd_cols)
            cur.execute(f"""UPDATE expense_entry SET {sets}, mod_usrid = ?, mod_dt = ?
                             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND eps_no = ?""",
                        *[v[c] for c in upd_cols], username, now, h_id, s_id, r["shop_id"], dt, no)
            if cur.rowcount != 1:
                raise ValueError(f"{r.get('_line') or ''}Line 이미 바뀌었거나 없는 내역입니다. 다시 조회하세요.")
            upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}
