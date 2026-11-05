"""
print_form_amt_db.py  –  영수증 금액 이벤트(매장) DB 모듈 (환경관리 > 영수증 금액 이벤트(매장))  [CCSFG 2026-11-05]

PB 원본: w_print_form_amt_cret (ccprintform.pbl) / 메뉴 m_print_event_amt — 표 PRINT_FORM
  위쪽 d_print_form_event_amt — '영수증 금액 이벤트 사용'·기간·'결제 금액'(info): (prtf_id 'B2', prtf_no -435) 한 줄
  아래 d_print_form_mng(prtf_id 'BF') — 영수증에 찍는 금액 이벤트 문구 (입력은 영수증 이벤트 관리와 같음)
  왼쪽 d_shop_pf_rtv — 본사 사용 중 매장(지사 고르면 그 지사, 매장 고르면 그 매장) + '등록' 체크
  두 방식 (PB 위쪽 매장 dw_shop.shop_id):
    · 매장 '전체'(본사 등록): 문구 = (h, 'ALL', 'ALL', 'BF'), 위쪽 줄 = (h, 브랜드 또는 'ALL', 'ALL', B2/-435)
        저장하면 왼쪽 매장에 나눠 넣음(PB ue_share_shop):
          이벤트 사용 → 매장마다 B2/-435(사용 = 그 매장 '등록' 체크, 기간 끝 23:59:59, 결제 금액, 순서 9999) 고치거나(없고 체크면) 넣고,
                        체크한 매장의 'BF' 문구를 본사 문구와 똑같이 맞춤(같은 번호 고치기·넣기, 본사에 없는 번호 지우기)
          이벤트 안 함 → 왼쪽 매장들의 B2/-435·'BF' 줄을 모두 지움
    · 특정 매장: 그 매장 줄만 (분배 없음, 왼쪽은 그 매장 하나 · 체크)
  공통 함수: print_form_event_db (fetch · save_rows · header_vals · upsert_header)
웹에서 바로잡은 것:
  - 분배 조건: PB 는 '바뀐 줄 수 > 1' 이라 하나만 바꾸면 매장에 안 나눠짐 → 저장할 때마다 맞춤
  - 매장을 고르고 [신규] 하면 PB 는 새 줄을 본사('ALL'/'ALL')에 넣음 → 그 매장에
  - '등록' 체크 표시: PB 는 위쪽 브랜드로 매장 줄을 찾아 브랜드를 안 고르면 체크가 안 보임 → 매장 자기 브랜드로 찾음
  - 분배 범위: PB 는 왼쪽 목록에 없는 매장(다른 지사 등)의 'BF' 줄도 지움 → 왼쪽 목록 매장만
  - 결제 금액: 숫자만, 이벤트 사용인데 문구가 하나도 없으면 PB 처럼 '이벤트 내역을 입력하세요'
"""


import pyodbc

from common_db import build_bid_filter
from master_data.print_form_event_db import fetch as _fetch, header_vals, save_rows, upsert_header

HDR_NO = -435
_KEY = "h_id = ? AND s_id = ? AND shop_id = ? AND prtf_id = ? AND prtf_no = ?"


def _scope(s_id: str, shop_id: str):
    """(문구 s, 문구 shop, 위쪽 s, 위쪽 shop) — PB: 매장 'ALL' 이면 문구는 ALL/ALL, 위쪽은 브랜드(없으면 ALL)/ALL"""
    if not shop_id or shop_id == "ALL":
        return "ALL", "ALL", (s_id or "ALL"), "ALL"
    return s_id, shop_id, s_id, shop_id


def fetch_shops(conn: pyodbc.Connection, h_id: str, b_id: str, shop_id: str) -> list:
    """PB dw_shop_sel.ue_retrieve — 본사 사용 중 매장 (+ 각 매장 B2/-435 사용 줄이 있으면 '등록' 체크)"""
    cur = conn.cursor()
    sql = ("SELECT shop.s_id, shop.shop_id, shop.shop_nm, ISNULL(shop.sort_no, 888), sub.s_nm FROM shop WITH(NOLOCK) "
           "JOIN subsidiary sub WITH(NOLOCK) ON sub.h_id = shop.h_id AND sub.s_id = shop.s_id WHERE shop.h_id = ? AND shop.live_yn = 'Y'")
    p = [h_id]
    if b_id and b_id != "ALL":
        f, fp = build_bid_filter(b_id, "shop.b_id")
        sql += f
        p += fp
    if shop_id and shop_id != "ALL":
        sql += " AND shop.shop_id = ?"
        p.append(shop_id)
    cur.execute(sql + " ORDER BY sub.sort_no, shop.s_id, ISNULL(shop.sort_no, 888), shop.shop_nm", *p)
    rows = [{"s_id": r[0], "shop_id": r[1], "shop_nm": r[2], "sort_no": int(r[3] or 0), "s_nm": r[4], "use_yn": "N"} for r in cur.fetchall()]
    cur.execute("SELECT s_id, shop_id FROM print_form WITH(NOLOCK) WHERE h_id = ? AND shop_id <> 'ALL' AND prtf_id = 'B2' AND prtf_no = ? "
                "AND live_yn = 'Y'", h_id, HDR_NO)
    used = {(str(a).strip(), str(b).strip()) for a, b in cur.fetchall()}
    for r in rows:
        if (str(r["s_id"]).strip(), str(r["shop_id"]).strip()) in used:
            r["use_yn"] = "Y"
    if len(rows) == 1:   # PB: 한 매장이면 체크
        rows[0]["use_yn"] = "Y"
    return rows


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str) -> dict:
    rs, rshop, hs, hshop = _scope(s_id, shop_id)
    d = _fetch(conn, h_id, rs, rshop, False, "BF", HDR_NO)   # PB: 전체조회 숨김(꺼짐) — 사용 중 문구만
    cur = conn.cursor()
    cur.execute(f"SELECT live_yn, prtf_fm_dt, prtf_to_dt, info, cret_dt, cret_usrid, mod_dt, mod_usrid FROM print_form WITH(NOLOCK) WHERE {_KEY}",
                h_id, hs, hshop, "B2", HDR_NO)
    r = cur.fetchone()
    iso = (lambda v: v.isoformat() if hasattr(v, "isoformat") else v)
    d["header"] = ({"live_yn": r[0], "prtf_fm_dt": iso(r[1]), "prtf_to_dt": iso(r[2]), "info": r[3], "cret_dt": iso(r[4]), "cret_id": r[5],
                    "mod_dt": iso(r[6]), "mod_id": r[7]} if r else None)
    d["shops"] = fetch_shops(conn, h_id, b_id, shop_id)
    d["mode"] = "hq" if rshop == "ALL" else "shop"
    return d


def _amount(v):
    s = str(v if v is not None else "").replace(",", "").strip()
    if not s:
        return None
    try:
        x = int(float(s))
    except ValueError:
        raise ValueError("결제 금액은 숫자로 입력하세요.") from None
    if x < 0 or x > 999999999:
        raise ValueError("결제 금액을 확인하세요.")
    return str(x)


def _share(cur, h_id: str, user_id: str, shops: list, live: str, fm, to_eod, info: str, master: list) -> int:
    """PB ue_share_shop — 왼쪽 매장에 위쪽 줄·문구를 나눠 넣음. master: 본사 'BF' 문구(저장 뒤 값). 반환: 바뀐 줄 수"""
    n = 0
    for sh in shops:
        s, shop, use = str(sh.get("s_id") or "").strip(), str(sh.get("shop_id") or "").strip(), "Y" if sh.get("use_yn") == "Y" else "N"
        if not s or not shop or shop == "ALL":
            continue
        if live != "Y":   # 이벤트 안 함 → 이 매장의 B2/-435 · BF 모두 지움
            cur.execute("DELETE print_form WHERE h_id = ? AND s_id = ? AND shop_id = ? AND (prtf_no = ? OR prtf_id = 'BF')", h_id, s, shop, HDR_NO)
            n += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
            continue
        cur.execute(f"SELECT COUNT(*) FROM print_form WITH(NOLOCK) WHERE {_KEY}", h_id, s, shop, "B2", HDR_NO)
        if cur.fetchone()[0]:
            cur.execute(f"UPDATE print_form SET live_yn = ?, prtf_fm_dt = ?, prtf_to_dt = ?, info = ?, sort_no = 9999, mod_dt = GETDATE(), "
                        f"mod_usrid = ? WHERE {_KEY}", use, fm, to_eod, info, user_id, h_id, s, shop, "B2", HDR_NO)
            n += 1
        elif use == "Y":
            cur.execute("INSERT INTO print_form (h_id, s_id, shop_id, prtf_id, prtf_no, prtf_nm, info, sort_no, prtf_shop_yn, prtf_pkg_yn, "
                        "prtf_dlr_yn, prtf_nl_cnt, prtf_aln_st, live_yn, prtf_fm_dt, prtf_to_dt, cret_dt, cret_usrid) "
                        "VALUES (?, ?, ?, 'B2', ?, '', ?, 9999, 'Y', 'Y', 'Y', 1, 'L', 'Y', ?, ?, GETDATE(), ?)",
                        h_id, s, shop, HDR_NO, info, fm, to_eod, user_id)
            n += 1
        keep = []
        if use == "Y":   # 체크한 매장: 본사 문구와 같게
            for m in master:
                no = int(m["prtf_no"])
                keep.append(no)
                cur.execute(f"SELECT COUNT(*) FROM print_form WITH(NOLOCK) WHERE {_KEY}", h_id, s, shop, "BF", no)
                if cur.fetchone()[0]:
                    cur.execute(f"UPDATE print_form SET prtf_nm = ?, live_yn = ?, prtf_hgt_yn = ?, prtf_wdt_yn = ?, prtf_dbl_yn = ?, prtf_nl_yn = ?, "
                                f"mod_dt = GETDATE(), mod_usrid = ? WHERE {_KEY}",
                                m["prtf_nm"], m["live_yn"], m["prtf_hgt_yn"], m["prtf_wdt_yn"], m["prtf_dbl_yn"], m["prtf_nl_yn"], user_id,
                                h_id, s, shop, "BF", no)
                else:
                    cur.execute("INSERT INTO print_form (h_id, s_id, shop_id, prtf_id, prtf_no, prtf_nm, prtf_hgt_yn, prtf_wdt_yn, prtf_dbl_yn, "
                                "prtf_nl_yn, live_yn, prtf_shop_yn, prtf_pkg_yn, prtf_dlr_yn, prtf_nl_cnt, prtf_aln_st, prtf_fm_dt, prtf_to_dt, "
                                "cret_dt, cret_usrid) VALUES (?, ?, ?, 'BF', ?, ?, ?, ?, ?, ?, ?, 'Y', 'Y', 'Y', 1, 'L', ?, ?, GETDATE(), ?)",
                                h_id, s, shop, no, m["prtf_nm"], m["prtf_hgt_yn"], m["prtf_wdt_yn"], m["prtf_dbl_yn"], m["prtf_nl_yn"],
                                m["live_yn"], fm, to_eod, user_id)
                n += 1
        # 이번 본사 문구에 없는 BF 줄은 지움 (체크 안 한 매장은 모두) — PB 'NODELETE' 아닌 BF 지우기
        if keep:
            cur.execute(f"DELETE print_form WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prtf_id = 'BF' "
                        f"AND prtf_no NOT IN ({', '.join('?' * len(keep))})", h_id, s, shop, *keep)
        else:
            cur.execute("DELETE print_form WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prtf_id = 'BF'", h_id, s, shop)
        n += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
    return n


def save(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, user_id: str, rows: list, deletes: list, header: dict,
         shops: list) -> dict:
    """rows/deletes: 이 범위의 'BF' 문구, header: {live_yn, prtf_fm_dt, prtf_to_dt, info}, shops: [{s_id, shop_id, use_yn}] (본사 등록일 때)"""
    rs, rshop, hs, hshop = _scope(s_id, shop_id)
    live, fm, to = header_vals(header)
    info = _amount((header or {}).get("info"))
    cur = conn.cursor()
    try:
        ins, upd, dele = save_rows(cur, h_id, rs, rshop, "BF", user_id, rows, deletes)
        cur.execute("SELECT COUNT(*) FROM print_form WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prtf_id = 'BF'", h_id, rs, rshop)
        if not cur.fetchone()[0]:
            raise ValueError("이벤트 내역을 입력하세요")   # PB 문구
        upsert_header(cur, h_id, hs, hshop, HDR_NO, user_id, live, fm, to, "영수증 금액 이벤트", info, set_info=True, sort_no=600)
        shared = 0
        if rshop == "ALL" and shops:   # PB: 매장 '전체'면 매장별로 분배
            cur.execute("SELECT prtf_no, prtf_nm, live_yn, prtf_hgt_yn, prtf_wdt_yn, prtf_dbl_yn, prtf_nl_yn FROM print_form WITH(NOLOCK) "
                        "WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND prtf_id = 'BF' AND live_yn = 'Y'", h_id)
            master = [{"prtf_no": r[0], "prtf_nm": r[1] or "", "live_yn": r[2], "prtf_hgt_yn": r[3], "prtf_wdt_yn": r[4], "prtf_dbl_yn": r[5],
                       "prtf_nl_yn": r[6]} for r in cur.fetchall()]
            shared = _share(cur, h_id, user_id, shops, live, fm, to.replace(hour=23, minute=59, second=59), info, master)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele, "shared": shared}
