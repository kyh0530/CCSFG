"""
stock_book_day_vrf_cret_db.py - 일별 실사 등록
- stock_book의 stk_user_input1~5, stk_live_vrf_qty, stk_live_vrf_diff 관리
- 재고 즉시 반영: goods.stk_qty + 미래 stock_book shift
- STK_INPUT_USRID1~5: 슬롯별 username (stock_book 컬럼)
"""

from decimal import Decimal
from datetime import datetime


def _row_to_dict(cur, rows):
    columns = [desc[0] for desc in cur.description]
    result = []
    for row in rows:
        d = {}
        for i, val in enumerate(row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            d[columns[i]] = val
        result.append(d)
    return result


def _single_to_dict(cur, row):
    if not row:
        return None
    columns = [desc[0] for desc in cur.description]
    d = {}
    for i, val in enumerate(row):
        if isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        d[columns[i]] = val
    return d


def fetch_day_vrf_list(conn, h_id, s_id, shop_id, stk_dt):
    """일별 실사 조회 — 상품 + 전일수량 + 실사일 stock_book 입력값"""
    cur = conn.cursor()
    dt_str = stk_dt.isoformat() if hasattr(stk_dt, 'isoformat') else str(stk_dt)

    # shop.dn_goods 조회
    cur.execute("""
        SELECT ISNULL(dn_goods, 'S') FROM shop WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    dn_row = cur.fetchone()
    goods_shop_id = shop_id if (not dn_row or dn_row[0] == 'S') else 'ALL'

    cur.execute("""
        SELECT g.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') AS gd_barcode,
               g.unit_id, ISNULL(g.gd_unit_std_nm, g.unit_id) AS unit_nm,
               ISNULL(g.gd_uc, 0) AS gd_uc,

               -- 전일수량 (stk_dt < D 중 MAX)
               ISNULL(bf.stk_qty, 0) AS bf_qty,
               bf.stk_dt AS bf_dt,

               -- 실사일 D의 stock_book (있으면)
               ISNULL(cur.stk_user_input1, 0) AS stk_user_input1,
               ISNULL(cur.stk_user_input2, 0) AS stk_user_input2,
               ISNULL(cur.stk_user_input3, 0) AS stk_user_input3,
               ISNULL(cur.stk_user_input4, 0) AS stk_user_input4,
               ISNULL(cur.stk_user_input5, 0) AS stk_user_input5,
               cur.stk_live_vrf_qty,
               cur.stk_live_vrf_diff,
               cur.stk_live_vrf_dt,

               -- 충돌 체크용 (별도 쿼리 불필요)
               ISNULL(cur.stk_bsn_qty, 0) AS stk_bsn_qty,
               ISNULL(cur.stk_prs_qty, 0) AS stk_prs_qty,
               ISNULL(cur.stk_stkae_qty, 0) AS stk_stkae_qty,

               -- 슬롯 username
               ISNULL(cur.stk_input_usrid1, '') AS stk_input_usrid1,
               ISNULL(cur.stk_input_usrid2, '') AS stk_input_usrid2,
               ISNULL(cur.stk_input_usrid3, '') AS stk_input_usrid3,
               ISNULL(cur.stk_input_usrid4, '') AS stk_input_usrid4,
               ISNULL(cur.stk_input_usrid5, '') AS stk_input_usrid5

        FROM goods g WITH(NOLOCK)
        OUTER APPLY (
            SELECT TOP 1 stk_qty, stk_dt FROM stock_book WITH(NOLOCK)
            WHERE h_id = g.h_id AND s_id = g.s_id AND shop_id = ?
              AND gd_id = g.gd_id AND stk_dt < ?
            ORDER BY stk_dt DESC
        ) bf
        OUTER APPLY (
            SELECT stk_user_input1, stk_user_input2, stk_user_input3,
                   stk_user_input4, stk_user_input5,
                   stk_live_vrf_qty, stk_live_vrf_diff, stk_live_vrf_dt,
                   stk_bsn_qty, stk_prs_qty, stk_stkae_qty,
                   stk_input_usrid1, stk_input_usrid2, stk_input_usrid3,
                   stk_input_usrid4, stk_input_usrid5
            FROM stock_book WITH(NOLOCK)
            WHERE h_id = g.h_id AND s_id = g.s_id AND shop_id = ?
              AND gd_id = g.gd_id AND stk_dt = ?
        ) cur
        WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
          AND g.live_yn = 'Y' AND g.stk_st = 'Y'
        ORDER BY g.gd_id
    """, (shop_id, dt_str, shop_id, dt_str, h_id, s_id, goods_shop_id))
    return _row_to_dict(cur, cur.fetchall())


def resolve_day_slot(conn, h_id, s_id, shop_id, stk_dt, username):
    """일별 실사 슬롯 할당 (최대 5명)
    stock_book의 아무 행에서나 STK_INPUT_USRID1~5를 읽어서 판단.
    반환: (slot_no, is_new)  슬롯번호(1~5), 신규할당여부. 5명 초과→(None, False)
    """
    cur = conn.cursor()
    dt_str = stk_dt.isoformat() if hasattr(stk_dt, 'isoformat') else str(stk_dt)

    # 실사일 stock_book에서 usrid가 채워진 행 아무거나 1건
    cur.execute("""
        SELECT TOP 1
            ISNULL(stk_input_usrid1, ''), ISNULL(stk_input_usrid2, ''),
            ISNULL(stk_input_usrid3, ''), ISNULL(stk_input_usrid4, ''),
            ISNULL(stk_input_usrid5, '')
        FROM stock_book WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ?
          AND (stk_input_usrid1 IS NOT NULL AND stk_input_usrid1 <> '')
    """, (h_id, s_id, shop_id, dt_str))
    row = cur.fetchone()

    if not row:
        return (1, True)

    usrids = [row[i] for i in range(5)]

    for i, uid in enumerate(usrids):
        if uid == username:
            return (i + 1, False)

    for i, uid in enumerate(usrids):
        if not uid or uid.strip() == '':
            return (i + 1, True)

    return (None, False)


def save_day_vrf(conn, h_id, s_id, shop_id, stk_dt, slot_no, username, detail_list):
    """일별 실사 저장 + 재고 반영
    1. stock_book에 stk_user_input{N} 기록
    2. stk_live_vrf_qty = SUM(input1~5)
    3. stk_live_vrf_diff 계산 + stk_qty 재계산
    4. goods.stk_qty 갱신
    5. 미래 stock_book shift
    """
    cur = conn.cursor()
    now = datetime.now()
    dt_str = stk_dt.isoformat() if hasattr(stk_dt, 'isoformat') else str(stk_dt)
    input_col = f'stk_user_input{slot_no}'
    usrid_col = f'stk_input_usrid{slot_no}'

    for item in detail_list:
        gd_id = str(item.get('gd_id', '')).strip()
        if not gd_id:
            continue
        input_qty = float(item.get('input_qty', 0) or 0)
        bf_qty = float(item.get('bf_qty', 0) or 0)

        # stock_book D행 존재 확인
        cur.execute("""
            SELECT stk_live_vrf_diff, stk_bf_qty
            FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
        """, (h_id, s_id, shop_id, dt_str, gd_id))
        existing = cur.fetchone()

        if existing:
            # 기존 행 → UPDATE
            old_vrf_diff = float(existing[0] or 0)
            stk_bf_qty = float(existing[1] or 0)

            cur.execute(f"""
                UPDATE stock_book SET
                    {input_col} = ?,
                    {usrid_col} = ?,
                    stk_live_vrf_qty = ISNULL(stk_user_input1, 0) + ISNULL(stk_user_input2, 0)
                                     + ISNULL(stk_user_input3, 0) + ISNULL(stk_user_input4, 0)
                                     + ISNULL(stk_user_input5, 0)
                                     - ISNULL({input_col}, 0) + ?,
                    stk_live_vrf_dt = ?,
                    mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (input_qty, username, input_qty, now, username, now,
                  h_id, s_id, shop_id, dt_str, gd_id))

            # stk_live_vrf_diff 재계산
            cur.execute("""
                SELECT stk_live_vrf_qty, stk_bf_qty FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, dt_str, gd_id))
            updated = cur.fetchone()
            new_vrf_qty = float(updated[0] or 0) if updated else 0
            stk_bf_qty2 = float(updated[1] or 0) if updated else 0
            new_vrf_diff = new_vrf_qty - stk_bf_qty2

            cur.execute("""
                UPDATE stock_book SET
                    stk_live_vrf_diff = ?,
                    stk_qty = stk_qty - ISNULL(stk_live_vrf_diff, 0) + ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (new_vrf_diff, new_vrf_diff,
                  h_id, s_id, shop_id, dt_str, gd_id))

            # goods.stk_qty 갱신 (차이만큼)
            stk_diff = new_vrf_diff - old_vrf_diff
            if abs(stk_diff) > 0.001:
                cur.execute("""
                    UPDATE goods SET stk_qty = ISNULL(stk_qty, 0) + ?, stk_dt = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
                """, (stk_diff, now, h_id, s_id, shop_id, gd_id))

                # 미래 stock_book shift
                cur.execute("""
                    UPDATE stock_book SET
                        stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
                """, (stk_diff, stk_diff, h_id, s_id, shop_id, dt_str, gd_id))

        else:
            # stock_book D행 없음 → INSERT
            # 전일 stock_book 조회
            cur.execute("""
                SELECT TOP 1 stk_qty, stk_dt FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
                ORDER BY stk_dt DESC
            """, (h_id, s_id, shop_id, gd_id, dt_str))
            bf_row = cur.fetchone()
            stk_bf_qty = float(bf_row[0] or 0) if bf_row else 0
            bf_dt = bf_row[1] if bf_row else None
            bf_dt_str = bf_dt.isoformat() if hasattr(bf_dt, 'isoformat') else '2015-01-01' if not bf_dt else str(bf_dt)

            vrf_qty = input_qty
            vrf_diff = vrf_qty - stk_bf_qty
            new_stk_qty = stk_bf_qty + vrf_diff  # = vrf_qty

            # unit_id 조회
            cur.execute("""
                SELECT unit_id FROM goods WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, gd_id))
            unit_row = cur.fetchone()
            unit_id = unit_row[0] if unit_row else 'EA'

            cur.execute(f"""
                INSERT INTO stock_book (
                    h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                    stk_bsn_qty, stk_prs_qty, stk_pdt_qty, stk_move_out_qty,
                    stk_calc_qty, stk_bsn_bs_qty, stk_bsn_bs_sub_qty,
                    stk_etc_qty, stk_rst_qty, stk_mtr_qty,
                    stk_bf_qty, stk_bf_dt, stk_qty, stk_apl_dt,
                    stk_live_vrf_qty, stk_live_vrf_diff, stk_live_vrf_dt,
                    {input_col}, {usrid_col},
                    memo, cret_usrid, cret_dt,
                    stk_vrf_yn, stk_move_in_qty, stk_stkae_qty, live_yn
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    0, 0, 0, 0, 0, 0, 0,
                    0, 0, 0,
                    ?, ?, ?, ?,
                    ?, ?, ?,
                    ?, ?,
                    'stk_live_vrf', ?, GETDATE(),
                    'N', 0, 0, 'Y'
                )
            """, (h_id, s_id, shop_id, dt_str, gd_id, unit_id,
                  stk_bf_qty, bf_dt_str, new_stk_qty, now,
                  vrf_qty, vrf_diff, now,
                  input_qty, username,
                  username))

            # goods.stk_qty 갱신
            if abs(vrf_diff) > 0.001:
                cur.execute("""
                    UPDATE goods SET stk_qty = ISNULL(stk_qty, 0) + ?, stk_dt = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
                """, (vrf_diff, now, h_id, s_id, shop_id, gd_id))

                # 미래 stock_book shift
                cur.execute("""
                    UPDATE stock_book SET
                        stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
                """, (vrf_diff, vrf_diff, h_id, s_id, shop_id, dt_str, gd_id))

    conn.commit()
    return {"code": 0, "message": "실사 저장 + 재고 반영 완료"}


def cancel_day_vrf(conn, h_id, s_id, shop_id, stk_dt, slot_no, username, gd_ids=None):
    """일별 실사 취소(원복)
    - gd_ids가 지정되면 해당 상품만, None이면 슬롯 전체 원복
    - stk_user_input{N} → 0, stk_live_vrf_qty/diff 재계산, 재고 역반영
    """
    cur = conn.cursor()
    now = datetime.now()
    dt_str = stk_dt.isoformat() if hasattr(stk_dt, 'isoformat') else str(stk_dt)
    input_col = f'stk_user_input{slot_no}'

    # 대상 행 조회
    if gd_ids:
        placeholders = ','.join(['?' for _ in gd_ids])
        cur.execute(f"""
            SELECT gd_id, ISNULL(stk_live_vrf_diff, 0) AS old_diff,
                   ISNULL({input_col}, 0) AS old_input,
                   ISNULL(stk_bf_qty, 0) AS stk_bf_qty
            FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ?
              AND gd_id IN ({placeholders})
        """, (h_id, s_id, shop_id, dt_str, *gd_ids))
    else:
        cur.execute(f"""
            SELECT gd_id, ISNULL(stk_live_vrf_diff, 0) AS old_diff,
                   ISNULL({input_col}, 0) AS old_input,
                   ISNULL(stk_bf_qty, 0) AS stk_bf_qty
            FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ?
              AND ISNULL({input_col}, 0) <> 0
        """, (h_id, s_id, shop_id, dt_str))

    targets = []
    for row in cur.fetchall():
        targets.append({
            'gd_id': row[0],
            'old_diff': float(row[1] or 0),
            'old_input': float(row[2] or 0),
            'stk_bf_qty': float(row[3] or 0),
        })

    for t in targets:
        gd_id = t['gd_id']
        old_diff = t['old_diff']

        # input 0으로 + vrf_qty/diff 재계산
        cur.execute(f"""
            UPDATE stock_book SET
                {input_col} = 0,
                stk_live_vrf_qty = ISNULL(stk_user_input1, 0) + ISNULL(stk_user_input2, 0)
                                 + ISNULL(stk_user_input3, 0) + ISNULL(stk_user_input4, 0)
                                 + ISNULL(stk_user_input5, 0) - ISNULL({input_col}, 0),
                stk_live_vrf_dt = ?,
                mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
        """, (now, username, now, h_id, s_id, shop_id, dt_str, gd_id))

        # new_vrf_diff 재계산
        cur.execute("""
            SELECT stk_live_vrf_qty, stk_bf_qty FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
        """, (h_id, s_id, shop_id, dt_str, gd_id))
        updated = cur.fetchone()
        new_vrf_qty = float(updated[0] or 0) if updated else 0
        stk_bf_qty = float(updated[1] or 0) if updated else 0

        # 모든 슬롯이 0이면 vrf_diff도 NULL (실사 미실시 상태)
        if new_vrf_qty == 0:
            new_vrf_diff = 0
            cur.execute("""
                UPDATE stock_book SET
                    stk_live_vrf_diff = NULL, stk_live_vrf_qty = NULL,
                    stk_qty = stk_qty - ISNULL(stk_live_vrf_diff, 0)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, dt_str, gd_id))
        else:
            new_vrf_diff = new_vrf_qty - stk_bf_qty
            cur.execute("""
                UPDATE stock_book SET
                    stk_live_vrf_diff = ?,
                    stk_qty = stk_qty - ISNULL(stk_live_vrf_diff, 0) + ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (new_vrf_diff, new_vrf_diff,
                  h_id, s_id, shop_id, dt_str, gd_id))

        # goods.stk_qty 역반영
        stk_diff = (new_vrf_diff if new_vrf_qty != 0 else 0) - old_diff
        if abs(stk_diff) > 0.001:
            cur.execute("""
                UPDATE goods SET stk_qty = ISNULL(stk_qty, 0) + ?, stk_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """, (stk_diff, now, h_id, s_id, shop_id, gd_id))

            cur.execute("""
                UPDATE stock_book SET
                    stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
            """, (stk_diff, stk_diff, h_id, s_id, shop_id, dt_str, gd_id))

    # 전체 원복인 경우 슬롯 usrid도 제거
    if not gd_ids:
        usrid_col = f'stk_input_usrid{slot_no}'
        cur.execute(f"""
            UPDATE stock_book SET {usrid_col} = NULL
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ?
        """, (h_id, s_id, shop_id, dt_str))

    conn.commit()
    return {"code": 0, "message": f"실사 취소 완료 ({len(targets)}건 원복)"}
