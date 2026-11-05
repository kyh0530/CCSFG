"""
goods_rename_cret_db.py  –  상품명칭 등록 DB 모듈 (상품관리 > 상품명칭 등록)  [CCSFG 2026-10-28]

PB 원본: w_goods_rename_cret (ccgoods.pbl) / 메뉴 m_goods_rename_cret — 표 하나 d_goods_rename_cret
  인자 (h, s, shop, b, shop_live_yn, goods_live_yn) — 브랜드 필수(PB f_msg 402)
    '매장전체조회'(cbx_live) 체크 = 'Y' 면 사용 안 하는 매장도, 상품 사용·중지·전체(rb_2·rb_3·rb_1)
  판매 상품만(gd_bsn_yn <> 'N', gd_dp_spc_yn <> 'Y'), 본사 상품(shop 'ALL')과 매장 상품을 함께 보여 준다.
저장 (PB DW Update — update 칸만): 대표상품명(gd_kr_nm) · 그룹상품명(gd_unit_nm) · 분류1~4(gd_keep_desc · gd_origin_nm · gd_region_nm · gd_region_dtl_nm)
  키 h, s, shop, gd_id. ID·상품명은 PB 에서 입력 칸이지만 update=no 라 저장되지 않음 → 웹은 읽기 전용.
  웹 보강: 칸 한도(sys.columns GD_KR_NM 50 · GD_UNIT_NM 50 · GD_KEEP_DESC 100 · GD_ORIGIN_NM 100 · GD_REGION_NM 50 · GD_REGION_DTL_NM 50 바이트),
  mod_usrid·mod_dt 기록(PB 는 남기지 않음).
  PB 기본 [삭제]는 DataWindow 줄을 지우고 저장해 GOODS 상품 자체를 지울 수 있다 → 웹은 엑셀 확인 필요 줄을 화면에서만 뺀다(DB 삭제 없음).
엑셀 업로드(PB wf_insert_excel): 화면이 엑셀을 읽어 서버 목록(매장 'ALL'·브랜드 전체 매장 사용 중, 상품 전체)과 공백·대소문자 무시로 맞춘다.
"""

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db

DW = "d_goods_rename_cret"
COLS = [("gd_kr_nm", "대표상품명", 50), ("gd_unit_nm", "그룹상품명", 50), ("gd_keep_desc", "분류1", 100),
        ("gd_origin_nm", "분류2", 100), ("gd_region_nm", "분류3", 50), ("gd_region_dtl_nm", "분류4", 50)]


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, b_id: str, shop_all: bool, goods_live: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "b_id": "" if b_id in ("", "ALL", None) else b_id,
            "shop_live_yn": "Y" if shop_all else "N", "goods_live_yn": goods_live if goods_live in ("Y", "N") else "A"}
    rows = [dict(r) for r in pbdw_db.retrieve(conn, DW, args)]
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}


def fetch_shops(conn: pyodbc.Connection, h_id: str) -> list:
    """PB cb_4 '매장ID 다운' — 본사의 매장 ID·이름"""
    cur = conn.cursor()
    cur.execute("SELECT shop_id AS id, shop_nm AS name FROM shop WITH(NOLOCK) WHERE h_id = ? ORDER BY s_id, shop_id", h_id)
    return [{"id": r[0], "name": r[1]} for r in cur.fetchall()]


def save(conn: pyodbc.Connection, h_id: str, s_id: str, user_id: str, rows: list) -> dict:
    """rows: [{_line, shop_id, gd_id, gd_kr_nm, …}] — 고친 줄(엑셀로 채운 줄 포함)"""
    cur = conn.cursor()
    upd = 0
    sets = ", ".join(f"{c} = ?" for c, _, _ in COLS)
    try:
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            shop, gid = str(r.get("shop_id") or "").strip(), str(r.get("gd_id") or "").strip()
            if not shop or not gid:
                raise ValueError(f"{ln}라인에 에러 내역이 있어 저장할 수 없습니다. 데이터 확인 후 다시 시도하세요.")   # PB 문구
            vals = []
            for c, label, n in COLS:
                v = r.get(c)
                v = None if v is None or str(v).strip() == "" else str(v).strip()
                if v is not None:
                    check_varchar_bytes([(f"{ln}라인 {label}", v, n)])
                vals.append(v)
            cur.execute(f"UPDATE goods SET {sets}, mod_usrid = ?, mod_dt = GETDATE() WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?",
                        *vals, user_id, h_id, s_id, shop, gid)
            if not cur.rowcount or cur.rowcount < 1:
                raise ValueError(f"{ln}라인 상품을 찾을 수 없습니다. ({gid} / {shop})")
            upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd}
