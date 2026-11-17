"""
giftset_stock_cret_db.py  –  선물세트 재고관리 DB 모듈 (재고관리HQ > 선물세트 재고관리)  [CCSFG 2026-10-28]

PB 원본: w_hq_goods_bom_giftset_cret (cchqstock.pbl) / 메뉴 m_68 — 보이는 탭은 '물류상품등록' 하나
  (엑셀 등록·재료 기준 상품 내역·발주 중/대분류 등록 탭은 PB 에서 visible=false)
  위 표  dw_1   d_goods_bom_giftset_cret (h, 'ALL', 'ALL') — 선물세트(GOODS_BOM 본사 공통 줄, gdb_no 1)
  아래 표 dw_1_1 d_goods_cret_giftset (h) — 선물세트에 연결된 판매 상품(GOODS shop 'ALL', gd_stk_gd_id 있음, stk_st 'W'),
                 화면에서 고른 선물세트로 거름(PB ue_filter). SQL 은 보이는 칸만 다시 씀(PB 는 GOODS 칸 100여 개 SELECT)
  상품 찾기 팝업 w_new_goods_list_pop_giftset (d_goods_list_pop_giftset) — 브랜드 필수(PB f_msg 402), 본사 상품(shop 'ALL'),
                 사용·중지·전체(PB rb_2 '사용 상품' 기본). 보이는 칸만 다시 씀
저장 (PB ue_save case 1 · ue_dw_validation · wf_upd_stk_gd_id):
  - 선물세트 새 줄: 재고관리 시작·종료일 필수·시작 ≤ 종료, 물류상품명 필수, ID 를 넣었으면 DB·화면 중복 확인,
    비었으면 'GS' + 5자리 채번(본사 공통 줄의 GS+숫자 5자리 최대 + 1), gdb_no 1 · gdb_mst_yn 'Y' · s/shop 'ALL' · cret
  - 선물세트 고친 줄: 물류상품명·기초수량·재고관리 기간·사용·메모·순서 + mod (PB DW Update — 고친 줄은 검사 없음)
  - 선물세트 지운 줄: DELETE goods_bom (키) — PB ue_delete: 확인 후 바로 저장(그때 고친 것도 함께)
  - 대표 품목: UPDATE goods SET gd_stk_gd_id, stk_st('W' 연결 / 'N' 해제), mod WHERE h, s, gd_id — 매장 조건 없음
    (PB 주석 '본사상품만 작업해도 관련된 매장 상품을 다 바꿔 줘야 함'). 바뀐 줄이 0 이면 PB 문구로 중단
  - 웹 보강: 칸 한도(sys.columns GD_ID 10 · GDB_NM 200 · MEMO 200 바이트), 숫자 형식, 고친 줄도 기간 순서 검사,
    대표 품목을 아직 저장 안 한 선물세트(ID 없음)에 연결 못 하게(PB 'ID가 없습니다' 와 같은 뜻)
"""

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db

DW_LIST = "d_goods_bom_giftset_cret"
PRE = "GS"     # PB ls_bom_pre — 선물세트 ID 접두어
_KEY = "h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND gd_id = ? AND gdb_no = 1"


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def _rows(cur) -> list:
    cols = [d[0].lower() for d in cur.description]
    return [_iso(dict(zip(cols, r))) for r in cur.fetchall()]


def fetch(conn: pyodbc.Connection, h_id: str) -> dict:
    """위 표(선물세트) + 아래 표(연결된 대표 품목 전부 — 화면이 고른 선물세트로 거름)"""
    args = {"h_id": h_id, "s_id": "ALL", "shop_id": "ALL"}
    sets = [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW_LIST, args)]
    cur = conn.cursor()
    cur.execute("""
        SELECT s.s_nm AS subsidiary_s_nm, g.h_id, g.s_id, g.shop_id, g.gd_id, g.gd_nm, g.gd_uc, g.gd_stk_gd_id, g.stk_st,
               g.cret_usrid, g.cret_dt, g.mod_usrid, g.mod_dt
          FROM goods g WITH(NOLOCK)
          JOIN subsidiary s WITH(NOLOCK) ON s.h_id = g.h_id AND s.s_id = g.s_id
         WHERE g.h_id = ? AND g.shop_id = 'ALL'
           AND g.gd_stk_gd_id IS NOT NULL AND g.gd_stk_gd_id <> ''
           AND g.stk_st = 'W'""", h_id)
    goods = _rows(cur)
    return {"sets": {"dw": DW_LIST, "args": args, "rows": sets, "nested": {}}, "goods": goods}


def search_goods(conn: pyodbc.Connection, h_id: str, s_id: str, live: str) -> list:
    """상품 찾기 팝업 — 브랜드의 본사 상품(shop 'ALL'). live: Y 사용 / N 중지 / A 전체 (PB rb_2·rb_3·rb_1)"""
    sql = """
        SELECT s.s_nm AS subsidiary_s_nm, g.h_id, g.s_id, g.shop_id, g.gd_id AS goods_gd_id, g.gd_nm AS goods_gd_nm, g.live_yn,
               g.gd_uc AS goods_gd_uc, g.gd_barcode AS goods_gd_barcode, mr.gdmr_nm AS goods_minor_gdmr_nm, g.gdmr_id,
               g.gd_stk_gd_id, g.cret_usrid, g.cret_dt, g.mod_usrid, g.mod_dt
          FROM goods g WITH(NOLOCK)
          JOIN subsidiary s WITH(NOLOCK) ON s.h_id = g.h_id AND s.s_id = g.s_id
          JOIN goods_minor mr WITH(NOLOCK) ON mr.h_id = g.h_id AND mr.s_id = g.s_id AND mr.shop_id = g.shop_id AND mr.gdmr_id = g.gdmr_id
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = 'ALL'"""
    params = [h_id, s_id]
    if live in ("Y", "N"):
        sql += " AND g.live_yn = ?"
        params.append(live)
    cur = conn.cursor()
    cur.execute(sql, *params)
    return _rows(cur)


def _txt(label, v, n):
    s = None if v is None else str(v).strip()
    if s == "":
        s = None
    if s is not None:
        check_varchar_bytes([(label, s, n)])
    return s


def _num(label, v, mx, integer=False):
    if v is None or str(v).strip() == "":
        return None
    try:
        x = float(str(v).replace(",", "").strip())
    except ValueError:
        raise ValueError(f"{label}은(는) 숫자로 입력하세요.") from None
    if abs(x) > mx:
        raise ValueError(f"{label}이(가) 너무 큽니다.")
    return int(round(x)) if integer else round(x, 2)


def _dt(v):
    s = str(v or "").strip()[:10]
    return s or None


def save(conn: pyodbc.Connection, h_id: str, user_id: str, sets: list, deletes: list, links: list) -> dict:
    """sets: [{_line, _new, gd_id, gdb_nm, gdb_qty, fm_dt, to_dt, live_yn, memo, sort_no}], deletes: [gd_id…],
    links: [{_line, s_id, gd_id, stk_gd_id(빈 값 = 연결 해제)}]"""
    cur = conn.cursor()
    ins = upd = dele = lnk = 0
    try:
        for gid in deletes or []:
            cur.execute(f"DELETE goods_bom WHERE {_KEY}", h_id, str(gid))
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0

        news = [r for r in sets or [] if r.get("_new")]
        seq = None
        if any(not str(r.get("gd_id") or "").strip() for r in news):
            cur.execute("SELECT ISNULL(MAX(gd_id), '') FROM goods_bom WITH(NOLOCK) WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' "
                        "AND LEFT(gd_id, 2) = ? AND LEN(gd_id) = 7 AND ISNUMERIC(SUBSTRING(gd_id, 3, 5)) = 1", h_id, PRE)
            mx = (cur.fetchone()[0] or "").strip()
            seq = int(mx[2:]) if mx[2:].isdigit() else 0
        typed = {}
        for r in sets or []:
            ln = r.get("_line")
            nm = _txt(f"{ln}행 물류상품명", r.get("gdb_nm"), 200)
            memo = _txt(f"{ln}행 메모", r.get("memo"), 200)
            qty = _num(f"{ln}행 기초수량", r.get("gdb_qty"), 9999999999.99)
            sort_no = _num(f"{ln}행 순서", r.get("sort_no"), 32767, integer=True)
            fm, to = _dt(r.get("fm_dt")), _dt(r.get("to_dt"))
            live = "N" if str(r.get("live_yn") or "Y").upper() == "N" else "Y"
            if fm and to and fm > to:
                raise ValueError(f"{ln}행 : 재고관리 시작일이 종료일보다 큽니다.\n\n시작일 : {fm}\n종료일 : {to}")   # PB 문구
            if r.get("_new"):
                if not fm:
                    raise ValueError(f"{ln}행 : 재고관리 시작일을 입력하세요.")   # PB 문구
                if not to:
                    raise ValueError(f"{ln}행 : 재고관리 종료일을 입력하세요.")
                if not nm:
                    raise ValueError(f"{ln}행: 선물세트명을 입력하세요.")
                gid = _txt(f"{ln}행 ID", r.get("gd_id"), 10)
                if gid:
                    gid = gid.upper()
                    cur.execute(f"SELECT COUNT(*) FROM goods_bom WITH(NOLOCK) WHERE {_KEY.replace(' AND gdb_no = 1', '')}", h_id, gid)
                    if cur.fetchone()[0]:
                        raise ValueError(f"{ln}행: 이미 등록된 선물세트 ID 입니다. ({gid})")
                    if gid in typed:
                        raise ValueError(f"{ln}행: {typed[gid]}행과 선물세트 ID가 중복됩니다.")
                    typed[gid] = ln
                else:
                    seq += 1
                    if seq > 99999:
                        raise ValueError("선물세트 ID 채번 범위를 초과했습니다. 담당자에게 문의바랍니다.")
                    gid = f"{PRE}{seq:05d}"
                cur.execute("INSERT INTO goods_bom (h_id, s_id, shop_id, gd_id, gdb_no, gdb_mst_yn, gdb_nm, gdb_qty, gdb_stk_fm_dt, gdb_stk_to_dt, "
                            "live_yn, memo, sort_no, cret_usrid, cret_dt) VALUES (?, 'ALL', 'ALL', ?, 1, 'Y', ?, ?, ?, ?, ?, ?, ?, ?, GETDATE())",
                            h_id, gid, nm, qty, fm, to, live, memo, sort_no, user_id)
                ins += 1
            else:
                gid = str(r.get("gd_id") or "").strip()
                cur.execute("UPDATE goods_bom SET gdb_nm = ?, gdb_qty = ?, gdb_stk_fm_dt = ?, gdb_stk_to_dt = ?, live_yn = ?, memo = ?, sort_no = ?, "
                            f"mod_usrid = ?, mod_dt = GETDATE() WHERE {_KEY}", nm, qty, fm, to, live, memo, sort_no, user_id, h_id, gid)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0

        for r in links or []:   # PB wf_upd_stk_gd_id
            gid, sid = str(r.get("gd_id") or "").strip(), str(r.get("s_id") or "").strip()
            if not gid:
                continue
            stk = _txt("물류상품ID", r.get("stk_gd_id"), 10)
            # [2026-11-16 잠금 점검] PB 는 (본사, 브랜드, 상품) 으로 UPDATE → 기본 키(본사·브랜드·매장·상품) 의 매장이 빠져
            # 브랜드 상품 전체를 잠그며 훑음. 결과 같게: 그 상품이 있는 매장을 잠금 없이 먼저 찾고 기본 키로만 UPDATE
            cur.execute("SELECT shop_id FROM goods WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND gd_id = ?", h_id, sid, gid)
            shops = [x[0] for x in cur.fetchall()]
            n_upd = 0
            for i in range(0, len(shops), 500):
                part = shops[i:i + 500]
                cur.execute(f"UPDATE goods SET gd_stk_gd_id = ?, mod_usrid = ?, mod_dt = GETDATE(), stk_st = ? "
                            f"WHERE h_id = ? AND s_id = ? AND shop_id IN ({', '.join('?' * len(part))}) AND gd_id = ?",
                            stk, user_id, "W" if stk else "N", h_id, sid, *part, gid)
                n_upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
            if n_upd < 1:
                raise ValueError(f"상품 정보를 찾을 수 없어 갱신하지 못했습니다.\n\n상품 : {gid}\n매장 : ALL ({h_id}/{sid})")   # PB 문구
            lnk += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele, "linked": lnk}
