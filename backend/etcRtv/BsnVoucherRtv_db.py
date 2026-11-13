"""
상품권 사용 현황 - DB 함수  (영업분석 > 상품권 사용 현황)
화면: frontend/src/BsnVoucherRtv.jsx · 라우터: BsnVoucherRtv_router.py
PB 원본: w_bsn_voucher_rtv (ccBussiness_Etc.pbl) — 인자 (h, s, shop, fm_dt, to_dt) 모두 같음
  탭1 '매장별 회수 내역'      d_bsn_mst_vcr_rtv      (BSN_MST + BSN_CRG 상품권 결제)
  탭2 '매장별 회수 합계'      d_bsn_mst_vcr_sum_rtv  — PB 에서 visible=false → 옮기지 않음
  탭3 '매장별 발행 합계'      d_bsn_voucher_sum_rtv  (BSN_VOUCHER)
  탭4 '매장별 세부 발행 내역' d_bsn_voucher_rtv      (BSN_VOUCHER_VCR)
  PB: 브랜드 검사 없음(비우면 본사 전 브랜드), 0건이면 f_msg(204)
[CCSFG 2026-11-13] PB 양식 SQL 그대로(pbdw) + PbGrid 로 전환 (예전: 손으로 옮긴 SQL + DataGrid, 칸 구성이 PB 와 달랐음 —
  회수 내역에 후불·현/영·봉사료·포인트 없음, 발행 합계·세부 발행 내역 칸 다름). 예전 파일: 이 저장소 git 이력.

DB 부하 (CLAUDE.md §22): PB 의 매장 CASE 를 브랜드 매장 목록 IN 으로(seek_shops), 브랜드가 비면 브랜드별로 나눠 조회
  (brand_ids_for_seek) → 원장 (H, S, SHOP, BSN_DT) 키로 찾음. 결과는 PB 와 같음.
"""
import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db

DW = {"collect": "d_bsn_mst_vcr_rtv", "issueSum": "d_bsn_voucher_sum_rtv", "issueDtl": "d_bsn_voucher_rtv"}


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """kind: collect | issueSum | issueDtl → {dw, args, rows} (PbGrid 가 PB sort·합계 그대로 그림)"""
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
