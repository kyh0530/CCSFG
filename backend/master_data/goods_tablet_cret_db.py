"""
태블릿 상품 관리 - DB 함수
goods 테이블의 tablet_use_yn='Y'인 상품을 대상으로,
goods_tablet 테이블에 태블릿 전용 표시 옵션(상태/배지/태블릿명/순서/노출)을 관리.

저장 정책:
  - goods_tablet에 row가 있으면 UPDATE, 없으면 INSERT (MERGE)
  - LIVE_YN/SORT_NO가 NULL이면 goods 테이블 값을 사용 (override 모델)
"""
import pyodbc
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


def fetch_goods_tablet_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                            shop_id: str, live_yn: str = ''):
    """태블릿 상품 목록 조회.
    goods.tablet_use_yn='Y'인 상품만 대상. goods_tablet override가 있으면 적용.
    live_yn: 'Y'=태블릿 노출만, 'N'=비노출만, ''=전체
    """
    sql = """
    SELECT
        g.h_id, g.s_id, g.shop_id, g.gd_id,
        g.gd_nm AS goods_nm,
        g.gdmr_id, gm.gdmr_nm,
        ISNULL(g.gd_uc, 0) AS gd_uc,
        ISNULL(gt.gd_nm, '')                       AS gd_nm,
        ISNULL(gt.badge, '')                       AS badge,
        ISNULL(gt.gd_status, 'N')                  AS gd_status,
        ISNULL(gt.sort_no, ISNULL(g.sort_no, 0))   AS sort_no,
        ISNULL(gt.live_yn, ISNULL(g.live_yn, 'Y')) AS live_yn,
        gt.mod_usrid, gt.mod_dt
    FROM goods g WITH(NOLOCK)
    LEFT OUTER JOIN goods_minor gm WITH(NOLOCK)
        ON g.h_id = gm.h_id AND g.s_id = gm.s_id
       AND g.shop_id = gm.shop_id AND g.gdmr_id = gm.gdmr_id
    LEFT OUTER JOIN goods_tablet gt WITH(NOLOCK)
        ON g.h_id = gt.h_id AND g.s_id = gt.s_id
       AND g.shop_id = gt.shop_id AND g.gd_id = gt.gd_id
    WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
      AND ISNULL(g.tablet_use_yn, 'N') = 'Y'
      AND ISNULL(g.live_yn, 'Y') = 'Y'
      AND CASE ?
            WHEN '' THEN 1
            WHEN ISNULL(gt.live_yn, ISNULL(g.live_yn, 'Y')) THEN 1
            ELSE 0
          END = 1
    ORDER BY ISNULL(gm.sort_no, 9999), gm.gdmr_nm,
             ISNULL(gt.sort_no, ISNULL(g.sort_no, 0)),
             ISNULL(NULLIF(gt.gd_nm, ''), g.gd_nm)
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn or ''))
    return _rows_to_dicts(cur)


def save_goods_tablet(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                      rows: list, username: str) -> dict:
    """태블릿 상품 옵션 저장 (MERGE upsert).
    rows: [{ gd_id, gd_nm, badge, gd_status, sort_no, live_yn, ... }]
    """
    cur = conn.cursor()
    saved = 0

    merge_sql = """
    MERGE INTO goods_tablet WITH(HOLDLOCK) AS T
    USING (SELECT ? AS h_id, ? AS s_id, ? AS shop_id, ? AS gd_id) AS S
        ON T.h_id = S.h_id AND T.s_id = S.s_id
       AND T.shop_id = S.shop_id AND T.gd_id = S.gd_id
    WHEN MATCHED THEN
        UPDATE SET
            gd_nm = ?, badge = ?, gd_status = ?,
            sort_no = ?, live_yn = ?,
            mod_usrid = ?, mod_dt = GETDATE()
    WHEN NOT MATCHED THEN
        INSERT (h_id, s_id, shop_id, gd_id,
                gd_nm, badge, gd_status, sort_no, live_yn,
                cret_usrid, cret_dt, mod_usrid, mod_dt)
        VALUES (?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, GETDATE(), ?, GETDATE());
    """

    for r in rows or []:
        gd_id = (str(r.get('gd_id') or '')).strip()
        if not gd_id:
            continue
        gd_nm     = (r.get('gd_nm') or '')
        badge     = (r.get('badge') or '')
        gd_status = (r.get('gd_status') or 'N')
        try:
            sort_no = int(r.get('sort_no') or 0)
        except (ValueError, TypeError):
            sort_no = 0
        live_yn   = (r.get('live_yn') or 'Y')

        cur.execute(merge_sql,
            # USING 절
            h_id, s_id, shop_id, gd_id,
            # UPDATE 바인드
            gd_nm, badge, gd_status, sort_no, live_yn,
            username,
            # INSERT 바인드
            h_id, s_id, shop_id, gd_id,
            gd_nm, badge, gd_status, sort_no, live_yn,
            username, username,
        )
        saved += 1

    conn.commit()
    return {"saved": saved}
