"""
sorder_bsn_mst_mix_db.py  –  매장별 매입비율 DB 모듈 (경영관리 > 매장별 매입비율)

PB 원본: w_sorder_bsn_mst_mix_rpt (ccBussiness_Etc.pbl) — 보이는 탭 '매출 매입 비율' 1개 (탭 2~4 PB 에서 숨김, ue_save 는 숨긴 탭2 용)
DataWindow: d_sorder_bsn_mst_mix_cross_mj (중분류, 기본) / d_sorder_bsn_mst_mix_cross (소분류) — 둘 다 교차표(processing=4, crosstab.dynamic)
  rows    = 매장(shop_nm …) : 매출액·일평균액·매입액·매입비율 (만원 단위)
  columns = (gdmr_sort_no, gdmr_nm) : 매입 분류(중분류=goods_major / 소분류=goods_minor, 발주 분류 gdt_dn_yn='Y') + 보고용 비용 항목(EXPENSE.EPS_RPT_YN='Y')
  values  = so_goods_amt(금액), so_rate(매출 대비 비율 %)
  교차표는 pbdw(PbGrid)가 그리지 못해 여기서 펼쳐 DataGrid 로 보낸다 (칸 = 분류마다 금액·비율).

PB SQL 을 고친 점 (결과 동일)
  - 하위 조회 4곳(stt_bsn_mst · so_goods · expense_entry ×2)에 본사·브랜드·매장 조건이 없어 전 본사 자료를 기간만으로 훑음
    → 같은 매장 목록 IN 조건을 안쪽에도 넣음(바깥 SHOP 조인이 어차피 그 매장만 남기므로 결과 같음). 원장 PK (H_ID, S_ID, SHOP_ID, 일자) Seek.
  - 매장 조건 PB: b_id·shop_id CASE → 매장 목록(브랜드 매장 중 지사·매장 조건)으로.
  - 비율 분모가 0(매출·매입 모두 0)이면 PB 는 0 나누기 오류 → NULLIF 로 빈 값 (개발 이력 기재)
"""

from decimal import Decimal

import pyodbc

KIND_SQL = {
    # 중분류(대분류 goods_major 기준 — PB 열 이름은 gdmr_* 그대로)
    "mj": """select so_goods.h_id, so_goods.s_id, so_goods.shop_id, sum(sog_real_amt) as sog_real_amt,
                    isnull(goods_major.sort_no, 0) as gdmr_sort_no, isnull(goods_major.gdmj_id, '') as gdmr_id, isnull(goods_major.gdmj_nm, '') as gdmr_nm
               from goods_major with(nolock), goods_minor with(nolock), goods with(nolock), so_goods with(nolock)
              where goods_major.h_id = goods_minor.h_id
                and goods_major.s_id = goods_minor.s_id
                and goods_major.shop_id = goods_minor.shop_id
                and goods_major.gdmj_id = goods_minor.gdmj_id
                and goods_minor.h_id = goods.h_id
                and goods_minor.s_id = goods.s_id
                and goods_minor.shop_id = goods.shop_id
                and goods_minor.gdmr_id = goods.gdmr_id
                and goods_minor.gdt_dn_yn = 'Y'
                and goods.h_id = so_goods.h_id
                and goods.s_id = 'ALL'
                and goods.shop_id = 'ALL'
                and so_goods.h_id = ? and so_goods.s_id = ? and so_goods.shop_id IN ({shops})
                and so_goods.so_dt between ? and ?
                and so_goods.live_yn = 'Y'
                and so_goods.gd_id = goods.gd_id
              group by so_goods.h_id, so_goods.s_id, so_goods.shop_id, isnull(goods_major.sort_no, 0),
                       isnull(goods_major.gdmj_id, ''), isnull(goods_major.gdmj_nm, '')""",
    # 소분류(goods_minor)
    "mr": """select so_goods.h_id, so_goods.s_id, so_goods.shop_id, sum(sog_real_amt) as sog_real_amt,
                    isnull(goods_minor.sort_no, 0) as gdmr_sort_no, isnull(goods_minor.gdmr_id, '') as gdmr_id, isnull(goods_minor.gdmr_nm, '') as gdmr_nm
               from goods_minor with(nolock), goods with(nolock), so_goods with(nolock)
              where goods_minor.h_id = goods.h_id
                and goods_minor.s_id = goods.s_id
                and goods_minor.shop_id = goods.shop_id
                and goods_minor.gdmr_id = goods.gdmr_id
                and goods_minor.gdt_dn_yn = 'Y'
                and so_goods.h_id = goods.h_id
                and so_goods.gd_id = goods.gd_id
                and goods.s_id = 'ALL'
                and goods.shop_id = 'ALL'
                and so_goods.h_id = ? and so_goods.s_id = ? and so_goods.shop_id IN ({shops})
                and so_goods.so_dt between ? and ?
                and so_goods.live_yn = 'Y'
              group by so_goods.h_id, so_goods.s_id, so_goods.shop_id, isnull(goods_minor.sort_no, 0),
                       isnull(goods_minor.gdmr_id, ''), isnull(goods_minor.gdmr_nm, '')""",
}

_SQL = """
SELECT shop.sort_no AS shop_sort_no, shop.shop_nm, sogood.gdmr_id, sogood.gdmr_nm, sogood.gdmr_sort_no,
       sbm.real_amt / 10000 AS sbg_real_amt,
       sbm.avg_amt / 10000 AS sb_avg_amt,
       SOG.real_amt / 10000 AS sog_real_amt,
       SOG.real_amt / NULLIF(CASE WHEN sbm.real_amt <> 0 THEN sbm.real_amt ELSE SOG.real_amt END, 0) * 100 AS sog_rate,
       SUM(ISNULL(sogood.sog_real_amt, 0)) / 10000 AS so_goods_amt,
       SUM(ISNULL(sogood.sog_real_amt, 0))
         / NULLIF(CASE WHEN sbm.real_amt <> 0 THEN sbm.real_amt ELSE SUM(ISNULL(sogood.sog_real_amt, 0)) END, 0) * 100 AS so_rate
  FROM SHOP WITH(NOLOCK)
  JOIN (SELECT h_id, s_id, shop_id, SUM(sb_real_amt - sb_dst_amt) AS real_amt,
               CASE WHEN SUM(CASE WHEN sb_real_amt > 0 THEN 1 ELSE 0 END) = 0 THEN 100
                    ELSE SUM(sb_real_amt - sb_dst_amt) / SUM(CASE WHEN sb_real_amt > 0 THEN 1 ELSE 0 END) END AS avg_amt
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id IN ({shops}) AND bsn_dt BETWEEN ? AND ?
         GROUP BY h_id, s_id, shop_id) AS sbm
    ON sbm.h_id = shop.h_id AND sbm.s_id = shop.s_id AND sbm.shop_id = shop.shop_id
  JOIN ({kind_sql}
        UNION ALL
        SELECT EPSE.H_ID, EPSE.S_ID, EPSE.SHOP_ID, ISNULL(EPSE_REAL_AMT, 0) AS EPSE_REAL_AMT,
               ISNULL(EPS.SORT_NO, 0) * 1000, EPS.EPS_ID, EPS_NM
          FROM EXPENSE EPS WITH(NOLOCK), EXPENSE_ENTRY EPSE WITH(NOLOCK)
         WHERE EPS.H_ID = EPSE.H_ID
           AND EPS.S_ID = EPSE.S_ID
           AND EPS.SHOP_ID = 'ALL'
           AND EPS.EPS_ID = EPSE.EPS_ID
           AND EPSE.H_ID = ? AND EPSE.S_ID = ? AND EPSE.SHOP_ID IN ({shops})
           AND EPSE.BSN_DT BETWEEN ? AND ?
           AND ISNULL(EPSE_REAL_AMT, 0) <> 0
           AND ISNULL(EPS.EPS_RPT_YN, '') = 'Y') AS sogood
    ON sogood.h_id = SHOP.h_id AND sogood.s_id = SHOP.s_id AND sogood.shop_id = SHOP.shop_id
  JOIN (SELECT H_ID, S_ID, SHOP_ID, SUM(REAL_AMT) REAL_AMT
          FROM (SELECT so_goods.h_id, so_goods.s_id, so_goods.shop_id, SOG_REAL_AMT AS real_amt
                  FROM so_goods WITH(NOLOCK), goods_minor WITH(NOLOCK), goods WITH(NOLOCK)
                 WHERE so_goods.h_id = goods.h_id
                   AND so_goods.gd_id = goods.gd_id
                   AND goods.s_id = 'ALL'
                   AND goods.shop_id = 'ALL'
                   AND goods_minor.h_id = goods.h_id
                   AND goods_minor.s_id = goods.s_id
                   AND goods_minor.shop_id = goods.shop_id
                   AND goods_minor.gdmr_id = goods.gdmr_id
                   AND so_goods.h_id = ? AND so_goods.s_id = ? AND so_goods.shop_id IN ({shops})
                   AND so_goods.so_dt BETWEEN ? AND ?
                   AND so_goods.live_yn = 'Y'
                   AND goods_minor.gdt_dn_yn = 'Y'
                UNION ALL
                SELECT EPSE.H_ID, EPSE.S_ID, EPSE.SHOP_ID, ISNULL(EPSE_REAL_AMT, 0) EPSE_REAL_AMT
                  FROM EXPENSE EPS WITH(NOLOCK), EXPENSE_ENTRY EPSE WITH(NOLOCK), SHOP WITH(NOLOCK)
                 WHERE SHOP.H_ID = EPSE.H_ID
                   AND SHOP.S_ID = EPSE.S_ID
                   AND SHOP.SHOP_ID = EPSE.SHOP_ID
                   AND EPS.H_ID = EPSE.H_ID
                   AND EPS.S_ID = EPSE.S_ID
                   AND EPS.SHOP_ID = 'ALL'
                   AND EPS.EPS_ID = EPSE.EPS_ID
                   AND EPSE.H_ID = ? AND EPSE.S_ID = ? AND EPSE.SHOP_ID IN ({shops})
                   AND EPSE.BSN_DT BETWEEN ? AND ?
                   AND ISNULL(EPS.EPS_RPT_YN, '') = 'Y') AS A
         GROUP BY H_ID, S_ID, SHOP_ID) AS SOG
    ON SOG.h_id = shop.h_id AND SOG.s_id = shop.s_id AND SOG.shop_id = shop.shop_id
 WHERE shop.h_id = ? AND shop.s_id = ? AND shop.shop_id IN ({shops})
 GROUP BY shop.sort_no, shop.shop_nm, sbm.real_amt, sbm.avg_amt, SOG.real_amt, gdmr_id, gdmr_nm, gdmr_sort_no
"""


def _shop_ids(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str) -> list:
    """PB: isnull(shop.b_id,'') = CASE ISNULL(:b_id,'') WHEN '' THEN … END / shop_id CASE 'ALL' — 같은 조건으로 매장 목록 (SHOP PK Seek)"""
    sql = "SELECT shop_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?"
    params = [h_id, s_id]
    if b_id:
        sql += " AND b_id = ?"
        params.append(b_id)
    if shop_id and shop_id != "ALL":
        sql += " AND shop_id = ?"
        params.append(shop_id)
    cur = conn.cursor()
    cur.execute(sql, *params)
    return [r[0] for r in cur.fetchall()]


def _num(v):
    if isinstance(v, Decimal):
        return float(v)
    return v


def fetch_mix(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    ids = _shop_ids(conn, h_id, s_id, b_id, shop_id)
    if not ids:
        return {"cats": [], "rows": []}
    ph = ",".join("?" * len(ids))
    sql = _SQL.format(kind_sql=KIND_SQL[kind].format(shops=ph), shops=ph)
    block = [h_id, s_id, *ids, fm_dt, to_dt]
    # 순서: sbm, sogood(분류), sogood(비용), SOG(매입), SOG(비용), 바깥 WHERE
    params = block * 5 + [h_id, s_id, *ids]
    cur = conn.cursor()
    cur.execute(sql, *params)
    if cur.description is None:      # 결과 집합 없음 (실행 계획 점검 등)
        return {"cats": [], "rows": []}
    cols = [d[0].lower() for d in cur.description]
    src = [dict(zip(cols, r)) for r in cur.fetchall()]

    # ── 교차표 펼치기 (PB crosstab: columns = gdmr_sort_no, gdmr_nm / rows = 매장) ──
    cat_keys = sorted({(_num(r["gdmr_sort_no"]) or 0, r["gdmr_nm"] or "") for r in src})
    cat_idx = {k: i for i, k in enumerate(cat_keys)}
    rows = {}
    for r in src:
        key = (r["shop_sort_no"], r["shop_nm"])
        row = rows.setdefault(key, {
            "shop_sort_no": r["shop_sort_no"], "shop_nm": r["shop_nm"],
            "sbg_real_amt": _num(r["sbg_real_amt"]), "sb_avg_amt": _num(r["sb_avg_amt"]),
            "sog_real_amt": _num(r["sog_real_amt"]), "sog_rate": _num(r["sog_rate"]),
        })
        i = cat_idx[(_num(r["gdmr_sort_no"]) or 0, r["gdmr_nm"] or "")]
        for k, col in (("amt", "so_goods_amt"), ("rate", "so_rate")):
            v = _num(r[col])
            if v is not None:   # 같은 칸에 두 줄(정렬번호·이름이 같은 분류)이면 더함
                row[f"c{i}_{k}"] = (row.get(f"c{i}_{k}") or 0) + v
    out = sorted(rows.values(), key=lambda x: ((x["shop_sort_no"] is None, x["shop_sort_no"] or 0), x["shop_nm"] or ""))
    return {"cats": [{"key": f"c{i}", "nm": nm} for i, (_, nm) in enumerate(cat_keys)], "rows": out}
