"""
sv_visit_entry_rtv_db.py  –  슈퍼바이저 관리 DB 모듈 (영업분석 > 슈퍼바이저 관리)

PB 원본: w_sv_visit_entry_rtv (ccBussiness_Etc.pbl) — 보이는 탭 '매장 방문 분석' 1개 (탭2 '구매 상품 분석'은 PB 에서 숨김·조회 없음)
DataWindow: d_sv_visit_entry_rtv (h_id, s_id, shop_id, fm_dt, to_dt) — PB SQL 그대로 실행(pbdw), 화면은 PbGrid
  SUSER_SV_VISIT_ENTRY(슈퍼바이저 매장 방문 기록: 방문·퇴점 카드번호, 실 방문·퇴점 일시, 머문 시간) + 브랜드명·매장명·직원 이름
PB 창: 본사 필수(f_msg 403), 브랜드는 선택(PB 에서 402 검사 주석 처리) — 브랜드가 비면 본사 전 매장
DB 부하: PB 매장 CASE 조건을 매장 목록 IN 으로 바꿔 실행(pbdw seek_shops)
"""

import pyodbc

from common_db import shop_ids_for_seek
from pbdw import pbdw_db

DW = "d_sv_visit_entry_rtv"


def _shop_ids(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    if s_id or (shop_id and shop_id != "ALL"):
        return shop_ids_for_seek(conn, h_id, s_id, shop_id)
    # 브랜드 없음 + 매장 전체 = 본사 전 매장 (SHOP PK 앞자리 h_id Seek). 브랜드 조건은 PB SQL 이 그대로 처리
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT shop_id FROM shop WITH(NOLOCK) WHERE h_id = ?", h_id)
    return [r[0] for r in cur.fetchall()]


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    ids = _shop_ids(conn, h_id, s_id, shop_id)
    rows = pbdw_db.retrieve(conn, DW, args, seek_shops=ids) if ids else []
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}
