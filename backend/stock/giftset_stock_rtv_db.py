"""
giftset_stock_rtv_db.py  –  선물세트 재고분석 DB 모듈 (재고관리HQ > 선물세트 재고분석)  [CCSFG 2026-10-28]

PB 원본: w_hq_goods_bom_giftset_rtv (cchqstock.pbl) / 메뉴 m_hq_goods_bom_giftset_cret (PB 메뉴 이름은 cret 이지만 이 조회 창을 연다)
보이는 탭 3개 (발주 중분류·대분류 등록, '66판매수량 조회' 탭은 PB 에서 visible=false):
  1 실시간 재고조회  d_goods_bom_giftset_rtv (h, 'ALL', 'ALL', live_yn) — 선물세트(GOODS_BOM 본사 공통 줄)별 기초·판매·남은 수량
  2 판매수량 조회    위 목록 + 고른 줄의 매장·상품별 판매(d_goods_bom_giftset_bsn_gd_rtv: h, 'ALL', 선물세트 ID, 오늘)
                     — 재고관리 시작일~어제는 STT_BSN_GD, 오늘은 BSN_GD(결제 완료 영수증)
  3 기간별 판매조회  위 목록 + 고른 줄의 일자·매장·상품별 판매(d_goods_bom_giftset_bsn_gd_term_rtv: h, 'ALL', 선물세트 ID, 시작, 끝)
live_yn: 창의 '전체 조회' 체크(cbx_1) — 체크면 'Y'(사용 안 함 포함 전부), 아니면 'N'(사용 중만) — PB SQL 의 CASE 그대로.
PB 탭 1 저장(ue_save case 1)은 등록 화면에서 옮겨 온 흔적 — 없는 하위 표(dw_1_1)를 써서 PB 에서도 동작하지 않으므로 조회 전용.
부하 (CLAUDE.md §22): 하위 SQL 은 STT_BSN_GD (H, S, GD_ID, BSN_DT) 인덱스 · BSN_GD/BSN_MST 오늘 하루(키 앞 4칸).
  판매수량 조회(d_goods_bom_giftset_bsn_gd_rtv)는 값을 바인딩하면 SQL Server 가 상품(GOODS)부터 조인해 BSN_GD(약 1.9억 행)를
  본사·브랜드까지만 찾고 날짜·매장은 걸러 읽는다(perfaudit HALF-SEEK) → OVERRIDE_SQL 로 OPTION 에 FORCE ORDER 만 더한다.
  SQL 이 적힌 순서(매장 → BSN_GD 키 4칸 → 상품 → BSN_MST)대로 조인하게 해 결과는 같고 오늘 하루만 찾는다.
"""

import pyodbc

from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = {"list": "d_goods_bom_giftset_rtv", "day": "d_goods_bom_giftset_bsn_gd_rtv", "term": "d_goods_bom_giftset_bsn_gd_term_rtv"}

_sql = load_spec(DW["day"])["retrieve"]
assert _sql.count("OPTION(RECOMPILE)") == 1, f"{DW['day']}: OPTION(RECOMPILE) 을 찾지 못함 — PB 원본이 바뀌었는지 확인"
pbdw_db.OVERRIDE_SQL[DW["day"]] = _sql.replace("OPTION(RECOMPILE)", "OPTION(RECOMPILE, FORCE ORDER)")


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def fetch_list(conn: pyodbc.Connection, h_id: str, live_all: bool) -> dict:
    args = {"h_id": h_id, "s_id": "ALL", "shop_id": "ALL", "live_yn": "Y" if live_all else "N"}
    return {"dw": DW["list"], "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW["list"], args)], "nested": {}}


def fetch_sales(conn: pyodbc.Connection, h_id: str, gd_id: str, bsn_dt: str = "", fm_dt: str = "", to_dt: str = "") -> dict:
    """bsn_dt 가 있으면 판매수량(오늘까지), 없으면 기간별 판매"""
    if bsn_dt:
        dw, args = DW["day"], {"h_id": h_id, "shop_id": "ALL", "bom_gd_id": gd_id, "bsn_dt": bsn_dt}
    else:
        dw, args = DW["term"], {"h_id": h_id, "shop_id": "ALL", "bom_gd_id": gd_id, "fm_dt": fm_dt, "to_dt": to_dt}
    return {"dw": dw, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, dw, args)], "nested": {}}
