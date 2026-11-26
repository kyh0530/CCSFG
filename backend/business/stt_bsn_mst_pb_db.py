"""
stt_bsn_mst_pb_db.py  -  마감 매출 분석 조회 DB 모듈 (PB 양식)  [CCSFG 2026-11-26]

PB 원본: w_stt_bsn_mst (ccBsn_stt.pbl) - d_stt_bsn_mst (h_id, s_id, b_id, shop_id, fm_dt, to_dt) 를 그대로 실행(pbdw), 화면 PbGrid.
  본사만 꼭(PB f_msg 403 — 브랜드·매장 검사는 PB 에서 주석 처리), 브랜드·지사·매장 비우면 전체.
신화푸드 회신(2026-11-24): 봉사료 없음, 항목 순번·명칭 CC 기준(기타페이·미/선수금·PP카드 등) → PB 양식 그대로.
대리점 이상 전용 마감 삭제·엑셀 등록(webCC 추가 기능)은 stt_bsn_mst_db.py(/api/stt-bsn-mst) 그대로.

DB 부하: 'shop.shop_id = CASE ISNULL(:shop_id,'ALL') …' 는 seek_shops 로 매장 IN → STT_BSN_MST (H,S,SHOP,BSN_DT) 탐색(§22).
  브랜드가 비면 브랜드별로 나눠 조회(common_db.brand_ids_for_seek) — 행은 화면에서 PB 정렬(브랜드 순번·매장 순번·일자)로 다시 섞인다.
"""

import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db

DW = "d_stt_bsn_mst"


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        a = {"h_id": h_id, "s_id": sid, "b_id": b_id or "", "shop_id": shop_id or "ALL", "fm_dt": fm_dt, "to_dt": to_dt}
        shops = shop_ids_for_seek(conn, h_id, sid, shop_id or "ALL")
        if shops:
            rows += pbdw_db.retrieve(conn, DW, a, seek_shops=shops)
    args = {"h_id": h_id, "s_id": s_id or "", "b_id": b_id or "", "shop_id": shop_id or "ALL", "fm_dt": fm_dt, "to_dt": to_dt}
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}
