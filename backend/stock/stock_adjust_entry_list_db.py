"""
stock_adjust_entry_list_db.py - 빵집 일괄 폐기 등록용 DB 함수

기존 stock_adjust_entry_cret_db.py는 바코드 스캔/검색 기반(상품 1건씩 추가).
이 화면은 stk_st IN ('M','Y') 인 재고관리 상품 전체를 일자 기준으로 펼쳐서
폐기수량만 일괄 입력하는 패턴.

남은수량 = (생산 - 판매 - 점간이동) 으로 시스템 자동계산.
로스수량 = 남은수량 - 폐기량 → STOCK_BOOK.stk_calc_qty 에 저장.
"""
from datetime import datetime
from decimal import Decimal


def _row_to_dict(cur, rows):
    columns = [desc[0] for desc in cur.description]
    out = []
    for row in rows:
        d = {}
        for i, val in enumerate(row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            d[columns[i]] = val
        out.append(d)
    return out


def _to_date_str(d):
    return d.isoformat() if hasattr(d, 'isoformat') else str(d)


def fetch_loss_list(conn, h_id, s_id, shop_id, stkae_dt):
    """
    재고관리 대상(stk_st IN ('M','Y')) 상품 전체 + 당일 통계 + 기존 폐기수량.

    반환 키:
      gd_id, gd_nm, gd_barcode, unit_id, gd_uc, stk_qty (현재GOODS),
      bsn_qty(당일 판매), pdt_qty(당일 생산), move_in/out(이동),
      remain_qty (= 생산 - 판매 - (이동출 - 이동입)),
      stkae_qty (기존 폐기, 0이면 미입력),
      loss_qty   (기존 stk_calc_qty 값),
      stka_id    (기존 폐기 원인 — 없으면 None)

    ※ 데이터 소스:
      - 판매(bsn_qty): BSN_GD 당일 실판매수량 직접 집계
        (취소 제외: bg_odr_st='D' / bsn_mst·bsn_gd live_yn='N').
        stock_book.stk_bsn_qty 는 별도 판매반영 프로세스가 없어 신뢰 불가 → 원장 직접.
      - 생산(pdt_qty)·이동(move)·로스(loss): stock_book 에서 참조.
        매장 재고관리방식(cc_stk_st='C' 등)에서 생산/폐기/이동 저장 시
        apply_stock_* 헬퍼가 stock_book 에 반영한다. (옵션 OFF면 0 → 배지 0)
    """
    cur = conn.cursor()
    dt = _to_date_str(stkae_dt)

    sql = """
    ;WITH gd_src AS (
        SELECT g.gd_id, g.gd_nm,
               ISNULL(g.gd_barcode, '') AS gd_barcode,
               g.unit_id,
               ISNULL(g.gd_uc, 0) AS gd_uc,
               ISNULL(g.gd_prs_uc, 0) AS gd_prs_uc,
               ISNULL(g.stk_qty, 0) AS cur_stk_qty,
               ISNULL(g.sort_no, 9999) AS sort_no
          FROM goods g WITH(NOLOCK)
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND ISNULL(g.live_yn, 'Y') = 'Y'
           AND ISNULL(g.stk_st, 'N') IN ('M', 'Y')
    ),
    bsn_day AS (
        -- 당일 실판매수량 (BSN_GD 직접 집계, 취소 제외)
        SELECT bg.gd_id,
               SUM(CASE WHEN ISNULL(bg.bg_odr_st, '') <> 'D'
                         AND ISNULL(bg.live_yn, 'Y') <> 'N'
                         AND ISNULL(bm.live_yn, 'Y') <> 'N'
                        THEN ISNULL(bg.bg_qty, 0) ELSE 0 END) AS bsn_qty
          FROM bsn_gd bg WITH(NOLOCK)
          JOIN bsn_mst bm WITH(NOLOCK)
            ON bm.h_id = bg.h_id AND bm.s_id = bg.s_id AND bm.shop_id = bg.shop_id
           AND bm.bsn_dt = bg.bsn_dt AND bm.bsn_no = bg.bsn_no
         WHERE bg.h_id = ? AND bg.s_id = ? AND bg.shop_id = ?
           AND bg.bsn_dt >= ? AND bg.bsn_dt < DATEADD(day, 1, ?)  -- 시간부 datetime 대비 범위(인덱스 활용)
         GROUP BY bg.gd_id
    ),
    sb_day AS (
        -- 생산·이동(점간)·기존 로스값은 stock_book 에서 참조
        SELECT sb.gd_id,
               ISNULL(sb.stk_pdt_qty,      0) AS pdt_qty,
               ISNULL(sb.stk_move_in_qty,  0) AS move_in_qty,
               ISNULL(sb.stk_move_out_qty, 0) AS move_out_qty,
               ISNULL(sb.stk_calc_qty,     0) AS loss_qty
          FROM stock_book sb WITH(NOLOCK)
         WHERE sb.h_id = ? AND sb.s_id = ? AND sb.shop_id = ? AND sb.stk_dt = ?
    ),
    sa_day AS (
        SELECT sae.gd_id,
               SUM(ISNULL(sae.stkae_qty, 0)) AS stkae_qty,
               MAX(sae.stka_id) AS stka_id,
               MAX(sae.memo) AS memo
          FROM stock_adjust_entry sae WITH(NOLOCK)
         WHERE sae.h_id = ? AND sae.s_id = ? AND sae.shop_id = ? AND sae.stkae_dt = ?
           AND ISNULL(sae.live_yn, 'Y') = 'Y'
         GROUP BY sae.gd_id
    )
    SELECT g.gd_id, g.gd_nm, g.gd_barcode, g.unit_id,
           g.gd_uc, g.gd_prs_uc, g.cur_stk_qty,
           ISNULL(bd.bsn_qty,     0) AS bsn_qty,
           ISNULL(d.pdt_qty,      0) AS pdt_qty,
           ISNULL(d.move_in_qty,  0) AS move_in_qty,
           ISNULL(d.move_out_qty, 0) AS move_out_qty,
           ISNULL(d.pdt_qty, 0)
             - ISNULL(bd.bsn_qty, 0)
             - (ISNULL(d.move_out_qty, 0) - ISNULL(d.move_in_qty, 0))
             AS remain_qty,
           -- 폐기량은 stock_adjust_entry 합계를 직접 사용 (stock_book 미반영 매장에서도 정확)
           ISNULL(a.stkae_qty, 0) AS stkae_qty,
           ISNULL(d.loss_qty,  0) AS loss_qty,
           a.stka_id, a.memo
      FROM gd_src g
 LEFT JOIN bsn_day bd ON g.gd_id = bd.gd_id
 LEFT JOIN sb_day  d  ON g.gd_id = d.gd_id
 LEFT JOIN sa_day  a  ON g.gd_id = a.gd_id
     ORDER BY g.sort_no, g.gd_nm
    """
    cur.execute(sql, (
        h_id, s_id, shop_id,          # gd_src
        h_id, s_id, shop_id, dt, dt,  # bsn_day (bsn_dt 범위: >= dt, < dt+1)
        h_id, s_id, shop_id, dt,      # sb_day
        h_id, s_id, shop_id, dt,      # sa_day
    ))
    return _row_to_dict(cur, cur.fetchall())


def save_loss_entries(conn, h_id, s_id, shop_id, stkae_dt,
                      rows, username):
    """
    빵집 일괄 폐기 저장:
      - stock_adjust_entry: 폐기량(stkae_qty) > 0 인 행만 (기존행 UPDATE, 신규 INSERT)
      - 폐기 0이지만 이전에 등록되어 있으면 soft delete
      - apply_stock_adjust_entry() 호출은 라우터에서 (STOCK_BOOK.stk_stkae_qty 반영)
      - 로스값(loss_qty) = remain_qty - stkae_qty 는 라우터에서 별도 헬퍼로 stk_calc_qty 갱신

    rows: [{ gd_id, stkae_qty, stkae_uc?, stka_id, unit_id, memo?, remain_qty }, ...]
    """
    cur = conn.cursor()
    now = datetime.now()
    dt = _to_date_str(stkae_dt)

    # 기존 행 맵
    cur.execute("""
        SELECT stkae_no, gd_id FROM stock_adjust_entry WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkae_dt = ?
          AND ISNULL(live_yn, 'Y') = 'Y'
    """, (h_id, s_id, shop_id, dt))
    existing_map = {row[1]: row[0] for row in cur.fetchall()}

    cur.execute("""
        SELECT ISNULL(MAX(stkae_no), 0) FROM stock_adjust_entry WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkae_dt = ?
    """, (h_id, s_id, shop_id, dt))
    next_no = (cur.fetchone()[0] or 0) + 1

    saved = 0
    loss_map = {}
    touched_gd_ids = set()

    for r in rows:
        gd_id = str(r.get('gd_id') or '').strip()
        if not gd_id:
            continue
        touched_gd_ids.add(gd_id)
        stkae_qty = float(r.get('stkae_qty') or 0)
        stkae_uc = float(r.get('stkae_uc') or 0)
        unit_id = r.get('unit_id') or 'EA'
        stka_id = (r.get('stka_id') or '').strip() or None
        memo = r.get('memo') or None
        remain_qty = float(r.get('remain_qty') or 0)

        # 로스 = 남은수량 - 폐기량
        loss_map[gd_id] = round(remain_qty - stkae_qty, 2)

        if stkae_qty <= 0:
            # 폐기수량 0 이면 기존행 soft delete
            if gd_id in existing_map:
                cur.execute("""
                    UPDATE stock_adjust_entry SET live_yn = 'N',
                        mod_usrid = ?, mod_dt = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ?
                      AND stkae_dt = ? AND stkae_no = ?
                """, (username, now, h_id, s_id, shop_id, dt, existing_map[gd_id]))
            continue

        stkae_amt = round(stkae_qty * stkae_uc, 2)

        if gd_id in existing_map:
            cur.execute("""
                UPDATE stock_adjust_entry SET
                    stkae_qty = ?, stkae_uc = ?, stkae_amt = ?,
                    stka_id = ?, memo = ?, live_yn = 'Y',
                    mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                  AND stkae_dt = ? AND stkae_no = ?
            """, (stkae_qty, stkae_uc, stkae_amt, stka_id, memo,
                  username, now,
                  h_id, s_id, shop_id, dt, existing_map[gd_id]))
        else:
            cur.execute("""
                INSERT INTO stock_adjust_entry (
                    h_id, s_id, shop_id, stkae_dt, stkae_mr_no, stkae_no,
                    gd_id, stka_id, stkae_qty, stkae_uc, unit_id, stkae_amt,
                    memo, live_yn, cret_usrid, cret_dt
                ) VALUES (?, ?, ?, ?, 1, ?,
                          ?, ?, ?, ?, ?, ?,
                          ?, 'Y', ?, ?)
            """, (h_id, s_id, shop_id, dt, next_no,
                  gd_id, stka_id, stkae_qty, stkae_uc, unit_id, stkae_amt,
                  memo, username, now))
            next_no += 1
        saved += 1

    conn.commit()
    return {"saved": saved, "loss_map": loss_map}
