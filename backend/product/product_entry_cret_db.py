"""
생산내역 등록 - DB 함수
PRODUCT_ENTRY CRUD + 생산가능품목(PRODUCT ∪ goods.GD_PDT_YN='Y') 조회
전일(어제) 생산/판매/폐기 참고 데이터도 함께 제공.
"""
import pyodbc
from datetime import datetime, timedelta
from decimal import Decimal

from product.product_cret_db import (
    PRD_LINE_KD_SQL, PRD_SORT_SQL, GD_PDT_SORT_SQL, GD_PDT_WHERE_SQL,
)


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


def _to_date_str(d):
    if hasattr(d, 'isoformat'):
        return d.isoformat()
    return str(d)


def _prev_date_str(d):
    if isinstance(d, str):
        try:
            base = datetime.strptime(d[:10], '%Y-%m-%d').date()
        except ValueError:
            return None
    else:
        base = d
    return (base - timedelta(days=1)).isoformat() if base else None


# ────────────────── 생산가능 품목 ──────────────────

def fetch_producible_goods(conn: pyodbc.Connection,
                           h_id: str, s_id: str, shop_id: str,
                           prd_dt: str, include_lines: bool = False):
    """
    생산가능 품목(= PRODUCT 마스터 ∪ goods.GD_PDT_YN='Y')을 0수량으로 깔고
    당일 생산내역 + 전일 생산/판매/폐기 통계를 함께 반환한다.
    순서는 생산품등록에서 정한 생산표 순서 (product_cret_db 공용 정렬식).

    include_lines: 묶음 제목 줄·빈 줄(line_kd 'T'/'B')도 넣을지.
      webCC 화면만 True. 매장 직접 호출(CubeStation·CDPos)은 기본값 False —
      이미 배포된 POS 프로그램은 line_kd 를 몰라 제목 줄을 상품으로 보고 수량칸을 띄운다.

    반환 키:
      src('P'=product, 'G'=goods), prd_id, prd_nm, line_kd(''=품목), unit_id, prd_uc(단가),
      prd_qty(당일생산), prd_no(있으면), memo,
      prev_prd_qty, prev_bsn_qty, prev_stkae_qty
    """
    cur = conn.cursor()
    cur_dt = _to_date_str(prd_dt)
    prev_dt = _prev_date_str(prd_dt)
    line_where = "" if include_lines else f"AND {PRD_LINE_KD_SQL} = ''"

    sql = f"""
    ;WITH pdt_src AS (
        -- PRODUCT 마스터(반제품 + 제목 줄·빈 줄)
        SELECT 'P' AS src,
               p.prd_id, p.prd_nm,
               {PRD_LINE_KD_SQL} AS line_kd,
               'EA' AS unit_id,
               ISNULL(p.prd_add_crg, 0) AS prd_uc,
               {PRD_SORT_SQL} AS sort_no
          FROM product p WITH(NOLOCK)
         WHERE p.h_id = ? AND p.s_id = ? AND p.shop_id = ?
           AND ISNULL(p.live_yn, 'Y') = 'Y'
           {line_where}
        UNION ALL
        -- goods 중 GD_PDT_YN='Y'
        SELECT 'G' AS src,
               g.gd_id AS prd_id, g.gd_nm AS prd_nm,
               '' AS line_kd,
               ISNULL(g.unit_id, 'EA') AS unit_id,
               ISNULL(g.gd_uc, 0) AS prd_uc,
               {GD_PDT_SORT_SQL} AS sort_no
          FROM goods g WITH(NOLOCK)
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND {GD_PDT_WHERE_SQL}
    ),
    pe_today AS (
        SELECT pe.prd_id,
               SUM(CASE WHEN pe.live_yn = 'N' THEN 0 ELSE pe.prd_qty END) AS prd_qty,
               MIN(pe.prd_no) AS prd_no,
               MAX(pe.memo) AS memo
          FROM product_entry pe WITH(NOLOCK)
         WHERE pe.h_id = ? AND pe.s_id = ? AND pe.shop_id = ? AND pe.prd_dt = ?
         GROUP BY pe.prd_id
    ),
    pe_prev AS (
        SELECT pe.prd_id,
               SUM(CASE WHEN pe.live_yn = 'N' THEN 0 ELSE pe.prd_qty END) AS prev_prd_qty
          FROM product_entry pe WITH(NOLOCK)
         WHERE pe.h_id = ? AND pe.s_id = ? AND pe.shop_id = ? AND pe.prd_dt = ?
         GROUP BY pe.prd_id
    ),
    sb_prev AS (
        SELECT sb.gd_id,
               SUM(ISNULL(sb.stk_bsn_qty,   0)) AS prev_bsn_qty,
               SUM(ISNULL(sb.stk_stkae_qty, 0)) AS prev_stkae_qty
          FROM stock_book sb WITH(NOLOCK)
         WHERE sb.h_id = ? AND sb.s_id = ? AND sb.shop_id = ? AND sb.stk_dt = ?
         GROUP BY sb.gd_id
    )
    SELECT s.src, s.prd_id, s.prd_nm, s.line_kd, s.unit_id, s.prd_uc, s.sort_no,
           ISNULL(t.prd_qty, 0) AS prd_qty,
           t.prd_no, t.memo,
           ISNULL(p.prev_prd_qty,   0) AS prev_prd_qty,
           ISNULL(b.prev_bsn_qty,   0) AS prev_bsn_qty,
           ISNULL(b.prev_stkae_qty, 0) AS prev_stkae_qty
      FROM pdt_src s
 LEFT JOIN pe_today t ON s.prd_id = t.prd_id
 LEFT JOIN pe_prev   p ON s.prd_id = p.prd_id
 LEFT JOIN sb_prev   b ON s.prd_id = b.gd_id
     ORDER BY s.sort_no, s.prd_nm
    """
    cur.execute(sql, (
        h_id, s_id, shop_id,
        h_id, s_id, shop_id,
        h_id, s_id, shop_id, cur_dt,
        h_id, s_id, shop_id, prev_dt,
        h_id, s_id, shop_id, prev_dt,
    ))
    return _rows_to_dicts(cur)


# ────────────────── 매장 로컬 재고 반영용 집계 ──────────────────

def fetch_product_entry_day_goods_qty(conn: pyodbc.Connection,
                                      h_id: str, s_id: str, shop_id: str,
                                      prd_dt: str):
    """그 생산일 gd별 생산수량 절대합계 (live product_entry, goods.GD_PDT_YN='Y' 한정).

    매장 로컬 POS(cubestation cdpos MariaDB) 재고 일자원장 반영용.
    같은 날 여러 작성자(suser_id)가 입력한 동일 상품도 합산 → gd당 그날 생산 총량.
    반환: [{gd_id, pdt_qty}]

    ※ goods 와 조인하므로 PRODUCT 마스터의 반제품(src='P')은 제외된다
      (apply_stock_pdt_entry 와 동일 — 반제품은 STOCK_BOOK 미반영 통계용).
    ※ stk_st 조건은 넣지 않는다 — 로컬과 CC 의 STK_ST 가 다를 수 있어
      재고 반영 여부 판단은 매장 로컬(stock_db)이 담당한다.
      (fetch_sorder_day_goods_qty 와 동일 사상)
    """
    cur = conn.cursor()
    dt_str = _to_date_str(prd_dt)
    cur.execute("""
        SELECT g.gd_id AS gd_id,
               ISNULL(SUM(CASE WHEN pe.live_yn = 'N' THEN 0
                               ELSE ISNULL(pe.prd_qty, 0) END), 0) AS pdt_qty
          FROM product_entry pe WITH(NOLOCK)
          JOIN goods g WITH(NOLOCK)
            ON g.h_id = pe.h_id AND g.s_id = pe.s_id
           AND g.shop_id = pe.shop_id AND g.gd_id = pe.prd_id
         WHERE pe.h_id = ? AND pe.s_id = ? AND pe.shop_id = ? AND pe.prd_dt = ?
           AND ISNULL(g.gd_pdt_yn, 'N') = 'Y'
         GROUP BY g.gd_id
    """, (h_id, s_id, shop_id, dt_str))
    return _rows_to_dicts(cur)


# ────────────────── 저장 ──────────────────

def save_product_entries(conn: pyodbc.Connection,
                         h_id: str, s_id: str, shop_id: str,
                         suser_id: str, prd_dt: str,
                         rows: list, username: str):
    """
    생산내역 저장 (해당 매장·일자의 (suser_id) 단위 PRD_NO를 1부터 재채번하는 단순 패턴).
    같은 키의 기존 행은 모두 LIVE_YN='N'으로 마킹 후 새로 INSERT한다.

    rows: [{ prd_id, prd_qty, prd_uc(=단가), memo? }, ...]
    저장 후 apply_stock_pdt_entry() 호출은 라우터에서 수행한다.
    """
    cur = conn.cursor()
    now = datetime.now()
    dt_str = _to_date_str(prd_dt)

    # 기존 동일 (날짜, suser) 모든 행 soft delete
    cur.execute("""
        UPDATE product_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND suser_id = ? AND prd_dt = ?
    """, (username, now, h_id, s_id, shop_id, suser_id, dt_str))

    next_no = 1
    saved = 0
    for r in rows:
        prd_id = (r.get('prd_id') or '').strip()
        prd_qty = float(r.get('prd_qty') or 0)
        if not prd_id or prd_qty == 0:
            continue
        prd_uc = float(r.get('prd_uc') or 0)
        prd_amt = round(prd_qty * prd_uc, 2)
        memo = r.get('memo') or None

        # 동일 PK 있으면 (재활성) UPSERT
        cur.execute("""
            UPDATE product_entry
            SET prd_id = ?, prd_qty = ?, prd_amt = ?, memo = ?,
                live_yn = 'Y', mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
              AND suser_id = ? AND prd_dt = ? AND prd_no = ?
        """, (prd_id, prd_qty, prd_amt, memo, username, now,
              h_id, s_id, shop_id, suser_id, dt_str, next_no))
        if cur.rowcount == 0:
            cur.execute("""
                INSERT INTO product_entry (
                    h_id, s_id, shop_id, suser_id, prd_dt, prd_no,
                    prd_id, prd_qty, prd_amt, live_yn, memo,
                    cret_usrid, cret_dt
                ) VALUES (?, ?, ?, ?, ?, ?,
                          ?, ?, ?, 'Y', ?,
                          ?, ?)
            """, (h_id, s_id, shop_id, suser_id, dt_str, next_no,
                  prd_id, prd_qty, prd_amt, memo,
                  username, now))
        next_no += 1
        saved += 1

    conn.commit()
    return {"saved": saved}


def delete_day_entries(conn: pyodbc.Connection,
                       h_id: str, s_id: str, shop_id: str,
                       suser_id: str, prd_dt: str, username: str):
    """해당 (날짜, suser) 생산내역 전체 soft delete"""
    cur = conn.cursor()
    cur.execute("""
        UPDATE product_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = GETDATE()
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND suser_id = ? AND prd_dt = ?
    """, (username, h_id, s_id, shop_id, suser_id, _to_date_str(prd_dt)))
    conn.commit()
    return {"deleted": cur.rowcount}
