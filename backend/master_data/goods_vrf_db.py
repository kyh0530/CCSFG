"""
매장별 등록상품 조회 - DB 함수
PB w_goods_vrf 변환 (3탭: 상품현황, 소분류현황, 변경이력)
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def fetch_goods_vrf(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, live_yn: str, gd_nm: str):
    """탭1: 상품현황 조회
    본사(ALL) 기준상품과 선택 매장 상품을 비교 조회
    shop_id='ALL'이면 본사 기준만 반환 (전매장 풀스캔 방지)
    """
    params = []

    # 본사 기준 상품은 항상 조회
    sql = """
    SELECT '-본사' AS shop_nm,
           goods.gd_id,
           goods.gd_nm,
           goods.gd_uc,
           goods.live_yn
    FROM goods WITH(NOLOCK)
    WHERE goods.h_id = ?
        AND goods.s_id = ?
        AND goods.shop_id = 'ALL'
        AND ISNULL(goods.gd_bsn_yn, 'Y') = 'Y'
        AND goods.live_yn = CASE WHEN ? = 'A' THEN goods.live_yn ELSE ? END
        AND goods.gd_nm LIKE '%' + ? + '%'
    """
    params.extend([h_id, s_id, live_yn, live_yn, gd_nm])

    # 특정 매장 선택 시 해당 매장 상품만 추가
    if shop_id and shop_id != 'ALL':
        sql += """
    UNION ALL
    SELECT ISNULL(shop.shop_nm, '미지정') AS shop_nm,
           goods.gd_id,
           goods.gd_nm,
           goods.gd_uc,
           goods.live_yn
    FROM goods WITH(NOLOCK)
    JOIN shop WITH(NOLOCK)
        ON goods.h_id = shop.h_id
        AND goods.s_id = shop.s_id
        AND goods.shop_id = shop.shop_id
    WHERE goods.h_id = ?
        AND goods.s_id = ?
        AND goods.shop_id = ?
        AND ISNULL(goods.gd_bsn_yn, 'Y') = 'Y'
        AND goods.live_yn = CASE WHEN ? = 'A' THEN goods.live_yn ELSE ? END
        AND goods.gd_nm LIKE '%' + ? + '%'
        """
        params.extend([h_id, s_id, shop_id, live_yn, live_yn, gd_nm])

    sql += "\n    ORDER BY gd_id"
    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_dicts(cur)


def fetch_goods_minor_vrf(conn: pyodbc.Connection, h_id: str, s_id: str,
                          shop_id: str, live_yn: str):
    """탭2: 소분류현황 조회
    본사(ALL) 기준 소분류와 선택 매장 소분류를 비교 조회
    """
    params = []

    sql = """
    SELECT '-본사' AS shop_nm,
           goods_minor.gdmr_id,
           goods_minor.gdmr_nm,
           goods_minor.live_yn
    FROM goods_minor WITH(NOLOCK)
    WHERE goods_minor.h_id = ?
        AND goods_minor.s_id = ?
        AND goods_minor.shop_id = 'ALL'
        AND goods_minor.gdmr_bsn_yn = 'Y'
        AND goods_minor.live_yn = CASE WHEN ? = 'A' THEN goods_minor.live_yn ELSE ? END
    """
    params.extend([h_id, s_id, live_yn, live_yn])

    if shop_id and shop_id != 'ALL':
        sql += """
    UNION ALL
    SELECT ISNULL(shop.shop_nm, '미지정') AS shop_nm,
           goods_minor.gdmr_id,
           goods_minor.gdmr_nm,
           goods_minor.live_yn
    FROM goods_minor WITH(NOLOCK)
    JOIN shop WITH(NOLOCK)
        ON goods_minor.h_id = shop.h_id
        AND goods_minor.s_id = shop.s_id
        AND goods_minor.shop_id = shop.shop_id
    WHERE goods_minor.h_id = ?
        AND goods_minor.s_id = ?
        AND goods_minor.shop_id = ?
        AND goods_minor.gdmr_bsn_yn = 'Y'
        AND goods_minor.live_yn = CASE WHEN ? = 'A' THEN goods_minor.live_yn ELSE ? END
        """
        params.extend([h_id, s_id, shop_id, live_yn, live_yn])

    sql += "\n    ORDER BY gdmr_id"
    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_dicts(cur)


def fetch_goods_vrf_xtab(conn: pyodbc.Connection, h_id: str, s_id: str,
                         live_yn: str, gd_nm: str):
    """탭1 크로스탭: 상품별 매장 등록현황
    본사(ALL) + 전매장 상품을 flat으로 반환 → 프론트에서 피벗
    """
    sql = """
    SELECT CASE WHEN goods.shop_id = 'ALL' THEN '-본사'
                ELSE ISNULL(shop.shop_nm, goods.shop_id) END AS shop_nm,
           goods.gd_id,
           goods.gd_nm,
           goods.gd_uc,
           goods.live_yn
    FROM goods WITH(NOLOCK)
    LEFT JOIN shop WITH(NOLOCK)
        ON goods.h_id = shop.h_id
        AND goods.s_id = shop.s_id
        AND goods.shop_id = shop.shop_id
    WHERE goods.h_id = ?
        AND goods.s_id = ?
        AND ISNULL(goods.gd_bsn_yn, 'Y') = 'Y'
        AND goods.live_yn = CASE WHEN ? = 'A' THEN goods.live_yn ELSE ? END
        AND goods.gd_nm LIKE '%' + ? + '%'
    ORDER BY goods.gd_id, goods.shop_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, live_yn, live_yn, gd_nm))
    return _rows_to_dicts(cur)


def fetch_goods_minor_vrf_xtab(conn: pyodbc.Connection, h_id: str, s_id: str,
                               live_yn: str):
    """탭2 크로스탭: 소분류별 매장 등록현황
    본사(ALL) + 전매장 소분류를 flat으로 반환 → 프론트에서 피벗
    """
    sql = """
    SELECT CASE WHEN goods_minor.shop_id = 'ALL' THEN '-본사'
                ELSE ISNULL(shop.shop_nm, goods_minor.shop_id) END AS shop_nm,
           goods_minor.gdmr_id,
           goods_minor.gdmr_nm,
           goods_minor.live_yn
    FROM goods_minor WITH(NOLOCK)
    LEFT JOIN shop WITH(NOLOCK)
        ON goods_minor.h_id = shop.h_id
        AND goods_minor.s_id = shop.s_id
        AND goods_minor.shop_id = shop.shop_id
    WHERE goods_minor.h_id = ?
        AND goods_minor.s_id = ?
        AND goods_minor.gdmr_bsn_yn = 'Y'
        AND goods_minor.live_yn = CASE WHEN ? = 'A' THEN goods_minor.live_yn ELSE ? END
    ORDER BY goods_minor.gdmr_id, goods_minor.shop_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, live_yn, live_yn))
    return _rows_to_dicts(cur)


def fetch_goods_hist_vrf(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, live_yn: str,
                         fm_dt: str, to_dt: str, gd_nm: str):
    """탭3: 변경이력 조회 (d_vrf_goods_hist_rtv_1 기반)
    to_dt에 하루를 더해 < 비교로 인덱스 활용
    """
    # gh_dt < to_dt + 1일 로 변환하여 CONVERT 제거 → 인덱스 활용
    sql = """
    SELECT x.shop_nm, x.gh_dt, x.gd_id,
           x.gd_nm, x.gd_uc, x.gdmr_id, x.gdmr_nm,
           x.gh_bf_nm, x.gh_bf_uc, x.gh_nm, x.gh_uc,
           x.cret_usrid,
           (SELECT ccu_nm FROM cc_user WITH(NOLOCK) WHERE ccu_id = x.cret_usrid) AS ccu_nm,
           x.live_yn
    FROM (
        -- A: 본사(ALL) 변경이력
        SELECT '-본사' AS shop_nm,
               goods_hist.gh_dt,
               goods_hist.gd_id,
               goods.gd_nm,
               goods.gd_uc,
               goods.gdmr_id,
               goods_minor.gdmr_nm,
               goods_hist.gh_bf_nm,
               goods_hist.gh_bf_uc,
               goods_hist.gh_nm,
               goods_hist.gh_uc,
               goods_hist.cret_usrid,
               goods.live_yn
        FROM goods_hist WITH(NOLOCK)
        LEFT JOIN goods WITH(NOLOCK)
            ON goods_hist.h_id = goods.h_id
            AND goods_hist.s_id = goods.s_id
            AND goods_hist.shop_id = goods.shop_id
            AND goods_hist.gd_id = goods.gd_id
        LEFT JOIN goods_minor WITH(NOLOCK)
            ON goods.h_id = goods_minor.h_id
            AND goods.s_id = goods_minor.s_id
            AND goods.shop_id = goods_minor.shop_id
            AND goods.gdmr_id = goods_minor.gdmr_id
        WHERE goods_hist.h_id = ?
            AND goods_hist.s_id = ?
            AND goods_hist.shop_id = 'ALL'
            AND goods_hist.gh_dt >= ?
            AND goods_hist.gh_dt < DATEADD(day, 1, CAST(? AS date))
            AND (goods_hist.gh_bf_nm LIKE '%' + ? + '%'
                 OR goods_hist.gh_nm LIKE '%' + ? + '%')
            AND (? = 'A' OR goods.live_yn = ?)

        UNION ALL

        -- B: 매장 변경이력
        SELECT shop.shop_nm,
               goods_hist.gh_dt,
               goods_hist.gd_id,
               goods.gd_nm,
               goods.gd_uc,
               goods.gdmr_id,
               goods_minor.gdmr_nm,
               goods_hist.gh_bf_nm,
               goods_hist.gh_bf_uc,
               goods_hist.gh_nm,
               goods_hist.gh_uc,
               goods_hist.cret_usrid,
               goods.live_yn
        FROM goods_hist WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON goods_hist.h_id = shop.h_id
            AND goods_hist.s_id = shop.s_id
            AND goods_hist.shop_id = shop.shop_id
        LEFT JOIN goods WITH(NOLOCK)
            ON goods_hist.h_id = goods.h_id
            AND goods_hist.s_id = goods.s_id
            AND goods_hist.shop_id = goods.shop_id
            AND goods_hist.gd_id = goods.gd_id
        LEFT JOIN goods_minor WITH(NOLOCK)
            ON goods.h_id = goods_minor.h_id
            AND goods.s_id = goods_minor.s_id
            AND goods.shop_id = goods_minor.shop_id
            AND goods.gdmr_id = goods_minor.gdmr_id
        WHERE shop.h_id = ?
            AND shop.s_id = ?
            AND shop.shop_id = CASE WHEN ? = 'ALL' THEN shop.shop_id ELSE ? END
            AND goods_hist.gh_dt >= ?
            AND goods_hist.gh_dt < DATEADD(day, 1, CAST(? AS date))
            AND (goods_hist.gh_bf_nm LIKE '%' + ? + '%'
                 OR goods_hist.gh_nm LIKE '%' + ? + '%')
            AND (? = 'A' OR goods.live_yn = ?)

        UNION ALL

        -- C: 매장 신규등록
        SELECT ISNULL(shop.shop_nm, '-본사') AS shop_nm,
               goods.cret_dt AS gh_dt,
               goods.gd_id,
               goods.gd_nm,
               goods.gd_uc,
               goods.gdmr_id,
               '' AS gdmr_nm,
               '신규등록' AS gh_bf_nm,
               0 AS gh_bf_uc,
               '신규등록' AS gh_nm,
               0 AS gh_uc,
               goods.cret_usrid,
               goods.live_yn
        FROM goods WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON goods.h_id = shop.h_id
            AND goods.s_id = shop.s_id
            AND goods.shop_id = shop.shop_id
        WHERE shop.h_id = ?
            AND shop.s_id = ?
            AND shop.shop_id <> 'ALL'
            AND shop.shop_id = CASE WHEN ? = 'ALL' THEN shop.shop_id ELSE ? END
            AND goods.cret_dt >= ?
            AND goods.cret_dt < DATEADD(day, 1, CAST(? AS date))
            AND ISNULL(goods.gd_bsn_yn, 'Y') = 'Y'
            AND goods.gd_nm LIKE '%' + ? + '%'
            AND (? = 'A' OR goods.live_yn = ?)

        UNION ALL

        -- D: 본사 신규등록
        SELECT '-본사' AS shop_nm,
               goods.cret_dt AS gh_dt,
               goods.gd_id,
               goods.gd_nm,
               goods.gd_uc,
               goods.gdmr_id,
               '' AS gdmr_nm,
               '신규등록' AS gh_bf_nm,
               0 AS gh_bf_uc,
               '신규등록' AS gh_nm,
               0 AS gh_uc,
               goods.cret_usrid,
               goods.live_yn
        FROM goods WITH(NOLOCK)
        WHERE goods.h_id = ?
            AND goods.s_id = ?
            AND goods.shop_id = 'ALL'
            AND goods.cret_dt >= ?
            AND goods.cret_dt < DATEADD(day, 1, CAST(? AS date))
            AND ISNULL(goods.gd_bsn_yn, 'Y') = 'Y'
            AND goods.gd_nm LIKE '%' + ? + '%'
            AND (? = 'A' OR goods.live_yn = ?)
    ) x
    ORDER BY x.gd_id, x.gh_dt
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        # A: 본사 변경이력
        h_id, s_id, fm_dt, to_dt, gd_nm, gd_nm, live_yn, live_yn,
        # B: 매장 변경이력
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt, gd_nm, gd_nm, live_yn, live_yn,
        # C: 매장 신규등록
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt, gd_nm, live_yn, live_yn,
        # D: 본사 신규등록
        h_id, s_id, fm_dt, to_dt, gd_nm, live_yn, live_yn,
    )))
    return _rows_to_dicts(cur)


# ── [CCSFG 2026-11-13] 탭3 '전체 비교형' (PB 기본 보기) — d_vrf_goods_hist_rtv 교차표 ──
#   PB: crosstab columns = shop_nm, rows = gd_id·gh_dt, values = gh_nm(변경전)·gh_uc(변경후), sort gd_id A gh_dt A
#   SQL 은 SRD 원본 그대로(pbdw) — 본사(ALL)·매장 변경 이력 + 그 기간 신규상품(gd_bsn_yn='Y'). 교차표라 by_name 으로 받아 여기서 펼친다(§23).
#   같은 칸에 여러 건이면 ' / ' 로 잇는다 (PB 교차표는 글자 값 한 개만 보임).
DW_HIST_XTAB = "d_vrf_goods_hist_rtv"


def fetch_goods_hist_xtab(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_yn: str,
                          fm_dt: str, to_dt: str, gd_nm: str) -> dict:
    from pbdw import pbdw_db
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "live_yn": live_yn or "A",
            "fm_dt": fm_dt, "to_dt": to_dt, "gd_nm": gd_nm or ""}
    src = pbdw_db.retrieve(conn, DW_HIST_XTAB, args, by_name=True)
    shops = sorted({str(r.get("shop_nm") or "").strip() for r in src})
    idx = {s: i for i, s in enumerate(shops)}
    rows = {}
    for r in src:
        dt = r.get("gh_dt")
        dt = dt.isoformat()[:10] if hasattr(dt, "isoformat") else str(dt or "")[:10]
        gid = str(r.get("gd_id") or "").strip()
        row = rows.setdefault((gid, dt), {"gd_id": gid, "gh_dt": dt})
        i = idx[str(r.get("shop_nm") or "").strip()]
        for col, k in (("gh_nm", "bf"), ("gh_uc", "af")):
            v = str(r.get(col) or "").strip()
            if v:
                key = f"s{i}_{k}"
                row[key] = f"{row[key]} / {v}" if row.get(key) else v
    out = sorted(rows.values(), key=lambda x: (x["gd_id"], x["gh_dt"]))
    return {"shops": shops, "rows": out}
