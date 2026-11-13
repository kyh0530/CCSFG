"""
카카오페이 현황 - DB 함수  (영업분석 > 카카오페이 현황)
화면: frontend/src/KakaoBsnCrgRtv.jsx · 라우터: KakaoBsnCrgRtv_router.py
PB 원본: w_kakao_pay_bsn_crg_rtv (ccBussiness_Etc.pbl)
  탭1 '매장별 합계' d_kakao_pay_bsn_crg_shop_sum (h, s, shop, fm, to)
  탭2 '세부내역'    d_kakao_pay_bsn_crg          (h, s, shop, fm, to) — 화면에서 전체·승인(L)·취소(C) 거르기(PB ue_filter)
  PB 의 '주문취소'(d_bsn_ccl_term_analysis_bsn_mst)·'봉사료 양식'(d_bsn_svc_crg_term_prt_rtv) 탭은 visible=false·enabled=false 이고
  ue_retrieve 도 조회하지 않음 → 옮기지 않는다 (PB 에서도 보이지 않는 탭).
[CCSFG 2026-11-12] PB 양식 SQL 그대로(pbdw) + PbGrid 로 전환 (예전: 손으로 옮긴 SQL + DataGrid, 칸 이름·순서·합계 줄이 PB 와 달랐음)

DB 부하 (CLAUDE.md §22):
  PB SQL 은 SHOP 에만 본사·브랜드·매장 조건이 있고 결제 원장 BSN_CRG 는 일자 조건뿐 → BSN_CRG 에 본사·브랜드·매장 조건을 덧붙인다
  (OVERRIDE_SQL, 결과 같음: BSN_CRG 는 SHOP 과 (h, s, shop) 으로만 이어 붙는다). 매장 'ALL' 은 브랜드 매장 목록 IN(seek_shops),
  브랜드가 비면 브랜드별로 나눠 조회(brand_ids_for_seek) → BSN_CRG 기본 키 (H, S, SHOP, BSN_DT) 로 찾음.
"""
import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = {"shopSum": "d_kakao_pay_bsn_crg_shop_sum", "detail": "d_kakao_pay_bsn_crg"}

_AT = "AND bsn_crg.bsn_dt Between :fm_dt and :to_dt"
_ADD = ("AND BSN_CRG.H_ID = :h_id AND BSN_CRG.S_ID = :s_id "
        "AND BSN_CRG.SHOP_ID = CASE ISNULL(:shop_id, 'ALL') WHEN 'ALL' THEN BSN_CRG.SHOP_ID ELSE :shop_id END\n\t")
for _dw in DW.values():
    _sql = load_spec(_dw)["retrieve"]
    assert _sql.count(_AT) == 1, f"{_dw}: 결제 일자 조건을 찾지 못함 — PB 원본이 바뀌었는지 확인"
    pbdw_db.OVERRIDE_SQL[_dw] = _sql.replace(_AT, _ADD + _AT)


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """kind: shopSum | detail → {dw, args, rows} (PbGrid 가 PB sort·합계 그대로 그림)"""
    dw = DW[kind]
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
        if not ids:
            continue
        args = {"h_id": h_id, "s_id": sid, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        rows += pbdw_db.retrieve(conn, dw, args, seek_shops=ids)
    return {"dw": dw, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt},
            "rows": rows, "nested": {}}
