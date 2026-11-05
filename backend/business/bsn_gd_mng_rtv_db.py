"""
bsn_gd_mng_rtv_db.py  –  상품 영업 분석 DB 모듈 (영업분석 > 상품 영업 분석)

PB 원본: w_bsn_gd_mng_rtv (ccBussiness_Etc.pbl) — 보이는 탭 '상품 영업 분석' 1개 (월별·요일별 이익률·매장별 발행 탭 PB 숨김)
DataWindow: d_bsn_gd_mng_gdmr_rtv (h_id, s_id, shop_id, fm_dt, to_dt) — 화면 배치는 이 SRD 그대로(PbGrid)
  분류별: 매출 금액·수량 합계, 분류 안 최고 매출 금액·최고 수량, 그 금액/수량과 같은 상품의 품명
  - 상품 집계(SBG): goods.shop_id = :shop_id (매장 전체면 'ALL' 본사 상품), gd_id > '', sbg_real_amt <> 0, gd_dp_spc_yn <> 'Y'
  - 품명: 기간 전체 상품별 합계(STT_BSN_GD, 위 조건 없이)가 분류 최대값과 같은 상품 — PB 하위 쿼리와 같은 기준

DB 부하 — PB SQL 을 결과가 같게 나눠 실행 (CLAUDE.md §22)
- PB 는 분류 한 줄마다 품명 하위 쿼리 2개가 기간 전체 STT_BSN_GD 를 다시 집계(분류 수 × 2회).
  → ① 분류 집계 1회 ② 상품별 기간 합계 1회 ③ 상품명 1회 로 나누고 품명 매칭은 여기서 한다.
- 매장 조건: PB 'CASE :shop_id WHEN 'ALL' …' 대신 매장 목록 IN (shop_ids_for_seek) → (SHOP_ID, BSN_DT) Seek.
- 같은 금액(수량)의 상품이 여럿이면 PB 는 TOP 1(정렬 없음)이라 어느 것인지 정해져 있지 않다 → 상품 ID 가 가장 작은 것.
"""

import pyodbc

from common_db import rows_to_dicts, shop_ids_for_seek
from pbdw.pbdw_db import _conv_arg

DW = "d_bsn_gd_mng_gdmr_rtv"


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    ids = shop_ids_for_seek(conn, h_id, s_id, shop_id)
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    if not ids:
        return {"dw": DW, "args": args, "rows": [], "nested": {}}
    marks = ",".join("?" * len(ids))
    fm, to = _conv_arg(fm_dt, "datetime"), _conv_arg(to_dt, "datetime")
    cur = conn.cursor()

    # ① 분류 집계 (PB 바깥 쿼리 그대로, 품명 하위 쿼리만 뺌)
    cur.execute(f"""
        SELECT SBG.GDMR AS gdmr_id, ISNULL(goods_minor.sort_no, 0) AS sort_no, ISNULL(goods_minor.gdmr_nm, '') AS gdmr_name,
               SUM(SBG.AMT) AS gdmr_amt, MAX(SBG.AMT) AS gd_amt, SUM(SBG.QTY) AS gdmr_qty, MAX(SBG.QTY) AS gd_qty,
               SBG.SHOP AS goods_shop
          FROM (SELECT goods.h_id AS HQ, goods.s_id AS SS, goods.shop_id AS SHOP, goods.gdmr_id AS GDMR, stt_bsn_gd.gd_id AS GDID,
                       SUM(stt_bsn_gd.sbg_real_amt) AS AMT, SUM(stt_bsn_gd.sbg_real_qty) AS QTY
                  FROM goods WITH(NOLOCK), stt_bsn_gd WITH(NOLOCK)
                  JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id = shop.h_id AND stt_bsn_gd.s_id = shop.s_id AND stt_bsn_gd.shop_id = shop.shop_id
                 WHERE goods.h_id = stt_bsn_gd.h_id AND goods.s_id = stt_bsn_gd.s_id AND goods.shop_id = ?
                   AND goods.gd_id = stt_bsn_gd.gd_id
                   AND stt_bsn_gd.h_id = ? AND stt_bsn_gd.s_id = ? AND stt_bsn_gd.shop_id IN ({marks})
                   AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
                   AND stt_bsn_gd.gd_id > '' AND stt_bsn_gd.sbg_real_amt <> 0
                   AND ISNULL(goods.gd_dp_spc_yn, 'N') = 'N'
                 GROUP BY goods.h_id, goods.s_id, goods.shop_id, goods.gdmr_id, stt_bsn_gd.gd_id) AS SBG,
               goods_minor WITH(NOLOCK)
         WHERE goods_minor.h_id = SBG.HQ AND goods_minor.s_id = SBG.SS AND goods_minor.shop_id = SBG.SHOP AND goods_minor.gdmr_id = SBG.GDMR
         GROUP BY SBG.HQ, SBG.SS, SBG.SHOP, SBG.GDMR, goods_minor.sort_no, goods_minor.gdmr_nm""",
                [shop_id, h_id, s_id] + ids + [fm, to])
    groups = rows_to_dicts(cur)
    if not groups:
        return {"dw": DW, "args": args, "rows": [], "nested": {}}

    # ② 상품별 기간 합계 (PB 품명 하위 쿼리의 GROUP BY gd_id 와 같은 조건)
    cur.execute(f"""
        SELECT stt_bsn_gd.gd_id, SUM(stt_bsn_gd.sbg_real_amt) AS amt, SUM(stt_bsn_gd.sbg_real_qty) AS qty
          FROM stt_bsn_gd WITH(NOLOCK)
          JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id = shop.h_id AND stt_bsn_gd.s_id = shop.s_id AND stt_bsn_gd.shop_id = shop.shop_id
         WHERE stt_bsn_gd.h_id = ? AND stt_bsn_gd.s_id = ? AND stt_bsn_gd.shop_id IN ({marks})
           AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
         GROUP BY stt_bsn_gd.gd_id""", [h_id, s_id] + ids + [fm, to])
    per_gd = sorted(rows_to_dicts(cur), key=lambda r: str(r["gd_id"]))

    # ③ 상품명 (PB: goods.shop_id = SBG.SHOP = :shop_id)
    cur.execute("SELECT gd_id, gd_nm FROM goods WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop_id)
    names = {str(r[0]): r[1] for r in cur.fetchall()}

    def first_name(key, target):
        for g in per_gd:
            if g[key] is not None and target is not None and float(g[key]) == float(target):
                return names.get(str(g["gd_id"]))
        return None

    rows = []
    for g in groups:
        rows.append({"gdmr_id": g["gdmr_id"], "sort_no": g["sort_no"], "gdmr_name": g["gdmr_name"],
                     "gdnm": first_name("amt", g["gd_amt"]), "gdmr_amt": g["gdmr_amt"], "gd_amt": g["gd_amt"],
                     "gd_qty_name": first_name("qty", g["gd_qty"]), "gdmr_qty": g["gdmr_qty"], "gd_qty": g["gd_qty"]})
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}
