"""
shop_asset_cret_db.py  –  매장 자산 등록 DB 모듈 (환경관리 > 매장 자산 등록)  [CCSFG 2026-10-29]

PB 원본: w_shop_asset_cret (ccshop.pbl) / 메뉴 m_shop_asset_cret — 보이는 탭 2개 (지사 등록 탭은 PB 숨김)
  1 매장 자산 등록  왼쪽 매장 고르기 d_shop_select_rtv(본사·브랜드·지사, 사용 중 매장 + 매장이 'ALL' 이면 '전체 조회' 줄 — PB 동적 SQL)
                    오른쪽 d_shop_asset_cret (h) — 본사 자산 전체를 고른 매장으로 거름(PB dw_shop_sel.ue_filter),
                    '전체조회'(cbx_live, 처음 켜짐) 끄면 사용 중만, ID·자산명·별칭 검색(같은 값만 — PB ue_filter)
  2 기본자산 등록  d_common_cret_asset (h) — COMMON cmnm_id 'ASSET' (모든 매장에 넣을 기본 자산 목록)
저장 (PB ue_save · ue_dw_validation · ue_new · ue_base_cret · ue_delete):
  - 자산: ID(sat_id)·자산명 필수, 새 줄 cret / 고친 줄 mod, 키 (h, s, shop, sat_id)
    [신규]는 매장을 골라야 함 — 먼저 기본자산 중 그 매장에 없는 것을 수량 0·금액 0·사용 Y·Info '기본자산'으로 채우고, 채운 게 있으면 빈 줄은 더하지 않음(화면)
    삭제: 관리자·대리점·본사 계정 또는 매장관리자(shop_admin_yn)만 — PB '권한이 없습니다.'
  - 기본자산: ID(cmn_id)·명칭 필수, 새 줄 s/shop 'ALL'·cmnm 'ASSET'·cmnp ''·sys Y, 저장·신규·삭제 모두 위 권한만
  - 웹 보강: 칸 한도(sys.columns SAT_ID 10 · SAT_NM·SAT_AB_NM 100 · MEMO·INFO 200 · IF_ID 20 / CMN_ID 20 · CMN_NM 50 바이트),
    숫자 형식(SAT_QTY decimal(10,2) · SAT_AMT decimal(12,2) · SORT_NO smallint), 새 줄 키 중복 확인(PB 는 저장 오류),
    기본자산 명칭이 비었을 때 'ID를' 대신 '명칭을' (PB 문구 오타)
"""

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db

DW_ASSET, DW_BASE = "d_shop_asset_cret", "d_common_cret_asset"
_AKEY = "h_id = ? AND s_id = ? AND shop_id = ? AND sat_id = ?"
_BKEY = "h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND cmnm_id = 'ASSET' AND cmn_id = ? AND cmnp_id = ''"


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def fetch_shops(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str, all_row: bool = True) -> list:
    """PB dw_shop_sel.ue_retrieve — 사용 중 매장 (+ 매장 'ALL' 이면 맨 앞 '전체 조회')
    같이 쓰는 화면: 슈퍼바이저 관리(shop_sv_cret_db — 본사 전체 매장, all_row=False)"""
    sql = ("SELECT h_id, s_id, b_id, shop_id, shop_nm, ISNULL(sort_no, 888) AS sort_no FROM shop WITH(NOLOCK) "
           "WHERE h_id = ? AND live_yn = 'Y'")
    params = [h_id]
    if s_id:
        sql += " AND s_id = ?"
        params.append(s_id)
    if b_id and b_id != "ALL":
        sql += " AND b_id = ?"
        params.append(b_id)
    if shop_id and shop_id != "ALL":
        sql += " AND shop_id = ?"
        params.append(shop_id)
    cur = conn.cursor()
    cur.execute(sql + " ORDER BY s_id, sort_no, shop_nm", *params)
    rows = [dict(zip([d[0] for d in cur.description], r)) for r in cur.fetchall()]
    if all_row and (not shop_id or shop_id == "ALL"):
        rows.insert(0, {"h_id": "", "s_id": "", "b_id": "", "shop_id": "ALL", "shop_nm": "전체 조회", "sort_no": 0})
    return rows


def fetch_assets(conn: pyodbc.Connection, h_id: str) -> dict:
    args = {"h_id": h_id}
    return {"dw": DW_ASSET, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW_ASSET, args)], "nested": {}}


def fetch_base(conn: pyodbc.Connection, h_id: str) -> dict:
    args = {"h_id": h_id}
    return {"dw": DW_BASE, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW_BASE, args)], "nested": {}}


def _txt(label, v, n):
    s = None if v is None else str(v).strip()
    if s == "":
        s = None
    if s is not None:
        check_varchar_bytes([(label, s, n)])
    return s


def _num(label, v, mx, integer=False, default=None):
    if v is None or str(v).strip() == "":
        return default
    try:
        x = float(str(v).replace(",", "").strip())
    except ValueError:
        raise ValueError(f"{label}은(는) 숫자로 입력하세요.") from None
    if abs(x) > mx:
        raise ValueError(f"{label}이(가) 너무 큽니다.")
    return int(round(x)) if integer else round(x, 2)


def _yn(v):
    return "N" if str(v or "Y").upper() == "N" else "Y"


def save_assets(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, deletes: list) -> dict:
    """rows: [{_line, _new, s_id, shop_id, sat_id, sat_nm, sat_qty, sat_amt, sat_ab_nm, live_yn, if_id, sort_no, memo, info}]
    deletes: [{s_id, shop_id, sat_id}]"""
    cur = conn.cursor()
    ins = upd = dele = 0
    try:
        for d in deletes or []:
            cur.execute(f"DELETE shop_asset WHERE {_AKEY}", h_id, str(d.get("s_id") or ""), str(d.get("shop_id") or ""), str(d.get("sat_id") or ""))
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for i, r in enumerate(rows or [], 1):   # PB ue_dw_validation — ID 먼저, 그다음 이름
            if not str(r.get("sat_id") or "").strip():
                raise ValueError(f"{r.get('_line') or i}Line에 ID를 입력하세요!")
        for i, r in enumerate(rows or [], 1):
            if not str(r.get("sat_nm") or "").strip():
                raise ValueError(f"{r.get('_line') or i}Line에 이름을 입력하세요!")
        seen = set()
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            s_id, shop = str(r.get("s_id") or "").strip(), str(r.get("shop_id") or "").strip()
            if not s_id or not shop or shop == "ALL":
                raise ValueError(f"{ln}Line 매장을 알 수 없습니다. 왼쪽에서 매장을 고르고 다시 넣으세요.")
            sat_id = _txt(f"{ln}Line ID", r.get("sat_id"), 10)
            v = [_txt(f"{ln}Line 자산명", r.get("sat_nm"), 100), _num(f"{ln}Line 수량", r.get("sat_qty"), 99999999.99, default=0),
                 _num(f"{ln}Line 금액", r.get("sat_amt"), 9999999999.99, default=0), _txt(f"{ln}Line 별칭", r.get("sat_ab_nm"), 100),
                 _yn(r.get("live_yn")), _txt(f"{ln}Line 연동ID", r.get("if_id"), 20), _num(f"{ln}Line 순서", r.get("sort_no"), 32767, integer=True),
                 _txt(f"{ln}Line Memo", r.get("memo"), 200), _txt(f"{ln}Line Info", r.get("info"), 200)]
            cols = "sat_nm, sat_qty, sat_amt, sat_ab_nm, live_yn, if_id, sort_no, memo, info"
            if r.get("_new"):
                k = (s_id, shop, sat_id.upper())
                if k in seen:
                    raise ValueError(f"{ln}Line ID {sat_id} 가 같은 매장에 두 번 있습니다.")
                seen.add(k)
                cur.execute(f"SELECT COUNT(*) FROM shop_asset WITH(NOLOCK) WHERE {_AKEY}", h_id, s_id, shop, sat_id)
                if cur.fetchone()[0]:
                    raise ValueError(f"{ln}Line ID {sat_id} 는 그 매장에 이미 있습니다.")
                cur.execute(f"INSERT INTO shop_asset (h_id, s_id, shop_id, sat_id, {cols}, cret_usrid, cret_dt) "
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE())", h_id, s_id, shop, sat_id, *v, user_id)
                ins += 1
            else:
                sets = ", ".join(f"{c.strip()} = ?" for c in cols.split(","))
                cur.execute(f"UPDATE shop_asset SET {sets}, mod_usrid = ?, mod_dt = GETDATE() WHERE {_AKEY}", *v, user_id, h_id, s_id, shop, sat_id)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}


def save_base(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, deletes: list) -> dict:
    """기본자산 (COMMON 'ASSET') — rows: [{_line, _new, cmn_id, cmn_nm, memo, sort_no, live_yn, info}], deletes: [cmn_id…]"""
    cur = conn.cursor()
    ins = upd = dele = 0
    try:
        for cid in deletes or []:
            cur.execute(f"DELETE common WHERE {_BKEY}", h_id, str(cid))
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for i, r in enumerate(rows or [], 1):
            if not str(r.get("cmn_id") or "").strip():
                raise ValueError(f"{r.get('_line') or i}Line에 ID를 입력하세요!")   # PB 문구
        for i, r in enumerate(rows or [], 1):
            if not str(r.get("cmn_nm") or "").strip():
                raise ValueError(f"{r.get('_line') or i}Line에 명칭을 입력하세요!")   # PB 는 'ID를' (오타)
        seen = set()
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            cid = _txt(f"{ln}Line 기본ID", r.get("cmn_id"), 20)
            v = [_txt(f"{ln}Line 명칭", r.get("cmn_nm"), 50), _txt(f"{ln}Line Memo", r.get("memo"), 200),
                 _num(f"{ln}Line 순서", r.get("sort_no"), 32767, integer=True), _yn(r.get("live_yn")), _txt(f"{ln}Line Info", r.get("info"), 200)]
            if r.get("_new"):
                if cid.upper() in seen:
                    raise ValueError(f"{ln}Line 기본ID {cid} 가 두 번 있습니다.")
                seen.add(cid.upper())
                cur.execute(f"SELECT COUNT(*) FROM common WITH(NOLOCK) WHERE {_BKEY}", h_id, cid)
                if cur.fetchone()[0]:
                    raise ValueError(f"{ln}Line 기본ID {cid} 는 이미 있습니다.")
                cur.execute("INSERT INTO common (h_id, s_id, shop_id, cmnm_id, cmn_id, cmnp_id, cmn_nm, memo, sort_no, live_yn, info, sys_yn, "
                            "cret_usrid, cret_dt) VALUES (?, 'ALL', 'ALL', 'ASSET', ?, '', ?, ?, ?, ?, ?, 'Y', ?, GETDATE())",
                            h_id, cid, *v, user_id)
                ins += 1
            else:
                cur.execute(f"UPDATE common SET cmn_nm = ?, memo = ?, sort_no = ?, live_yn = ?, info = ?, mod_usrid = ?, mod_dt = GETDATE() WHERE {_BKEY}",
                            *v, user_id, h_id, cid)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}
