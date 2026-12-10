"""
카카오톡 상품권 현황 - DB 함수  (영업분석 > 카카오톡 상품권 현황)  [CCSFG 2026-12-10 PB 양식 SQL 그대로]
화면: frontend/src/KakaoGiftRtv.jsx · 라우터: KakaoGiftRtv_router.py
PB 원본: w_kakao_bsn_crg_rtv (ccBussiness_Etc.pbl) - 인자 (h, s, shop, 시작, 끝), 본사만 필수
  매장별 합계 d_kakao_bsn_crg_shop_sum · 세부내역 d_kakao_bsn_crg · 정산 자료 d_kakao_stt_bsn_crg · 정산 세부 자료 d_kakao_bsn_crg_dtl
  정산 두 탭은 본사 SHINHWA 만 (PB open 이벤트)
신화푸드 회신(2026-12-10): 세부내역 '정상'에 한 건 더 나옴 · 대행사 이름 · 정산 자료 항목 순서 · 정산 세부에 없는 칸 -> PB 양식 그대로.
DB 부하 (CLAUDE.md §22): 매장 'ALL' 은 브랜드 매장 IN, 브랜드가 비면 브랜드별로 나눠 조회 - BSN_CRG (H, S, SHOP, BSN_DT, BC_ST) 인덱스로 찾음(실행 계획 확인).
"""
import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db

DW = {"shopSum": "d_kakao_bsn_crg_shop_sum", "detail": "d_kakao_bsn_crg",
      "settlement": "d_kakao_stt_bsn_crg", "settlementDetail": "d_kakao_bsn_crg_dtl"}


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """kind: DW 의 키 -> {dw, args, rows} (PbGrid 가 PB sort·합계 그대로 그림)"""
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
