"""
bsn_mst_day_db.py  -  일 매출 현황 DB 모듈 (매출분석 > 일 매출 현황, 메뉴 m_54)  [CCSFG 2026-11-26]

PB 원본: w_bsn_mst_day (ccBussiness.pbl) - PB DataWindow SQL 을 그대로 실행한다(pbdw 엔진). 화면은 PbGrid 로 PB 칸 이름·순서·정렬·합계 그대로.
  본 표   : d_bm_day (h_id, s_id, shop_id, bsn_dt) - 매장 1곳 필수(PB f_msg 403·402, shop_id = :shop_id)
  더블클릭: w_bsn_dtl_bsn_mst '주문 상세 정보' 탭 3개 (h_id, s_id, shop_id, bsn_dt, bsn_no)
            상품 d_bg_day_bsn_no / 결제 d_bc_day_bsn_no / 할인 d_bd_day_bsn_no
신화푸드 회신(2026-11-24, 서현궁 기준): 항목명·순서·정렬 CC 기준, 팝업이 너무 단순(상품·결제·할인), 리포트 저장 안 됨 → PB 양식 그대로 + 표마다 오른쪽 버튼 엑셀 전환

DB 부하: 모든 SQL 이 기본 키(H_ID, S_ID, SHOP_ID, BSN_DT[, BSN_NO]) 로 바로 찾는다 (매장 1곳·하루).
"""

import pyodbc

from pbdw import pbdw_db

DW_MAIN = "d_bm_day"
DW_DETAIL = {"goods": "d_bg_day_bsn_no", "charge": "d_bc_day_bsn_no", "dst": "d_bd_day_bsn_no"}


def _report(dw: str, args: dict, rows: list) -> dict:
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "bsn_dt": bsn_dt}
    return _report(DW_MAIN, args, pbdw_db.retrieve(conn, DW_MAIN, args))


def fetch_detail(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, bsn_dt: str, bsn_no: int) -> dict:
    dw = DW_DETAIL[kind]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "bsn_dt": bsn_dt, "bsn_no": bsn_no}
    return _report(dw, args, pbdw_db.retrieve(conn, dw, args))
