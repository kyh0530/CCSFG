"""
stock_book_user_cret_db.py - 월별 실사 등록
- STOCK_BOOK_USER CRUD (sbu_no=0: 헤더/마감, sbu_no=1: 상세/상품별)
- 재고 반영 없음 (CC 마감 시 별도 프로세스)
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


def fetch_sbu_header(conn, h_id, s_id, shop_id, sbu_yyyymm):
    """월별 실사 헤더(sbu_no=0) 조회 — 마감여부, 실사자 목록, 기준일"""
    cur = conn.cursor()
    cur.execute("""
        SELECT sbu.sbu_yyyymm, sbu.sbu_dt, ISNULL(sbu.sbu_stt_yn, 'N') AS sbu_stt_yn,
               sbu.sbu_bf_dt,
               ISNULL(sbu.sbu_input_usrid1, '') AS sbu_input_usrid1,
               ISNULL(sbu.sbu_input_usrid2, '') AS sbu_input_usrid2,
               ISNULL(sbu.sbu_input_usrid3, '') AS sbu_input_usrid3,
               ISNULL(sbu.sbu_input_usrid4, '') AS sbu_input_usrid4,
               ISNULL(sbu.sbu_input_usrid5, '') AS sbu_input_usrid5,
               ISNULL(sbu.sbu_input_usrid6, '') AS sbu_input_usrid6,
               ISNULL((SELECT TOP 1 ccu_nm FROM cc_user WITH(NOLOCK)
                       WHERE h_id = sbu.h_id AND ccu_id = sbu.sbu_input_usrid1), '') AS sbu_input_nm1,
               ISNULL((SELECT TOP 1 ccu_nm FROM cc_user WITH(NOLOCK)
                       WHERE h_id = sbu.h_id AND ccu_id = sbu.sbu_input_usrid2), '') AS sbu_input_nm2,
               ISNULL((SELECT TOP 1 ccu_nm FROM cc_user WITH(NOLOCK)
                       WHERE h_id = sbu.h_id AND ccu_id = sbu.sbu_input_usrid3), '') AS sbu_input_nm3,
               ISNULL((SELECT TOP 1 ccu_nm FROM cc_user WITH(NOLOCK)
                       WHERE h_id = sbu.h_id AND ccu_id = sbu.sbu_input_usrid4), '') AS sbu_input_nm4,
               ISNULL((SELECT TOP 1 ccu_nm FROM cc_user WITH(NOLOCK)
                       WHERE h_id = sbu.h_id AND ccu_id = sbu.sbu_input_usrid5), '') AS sbu_input_nm5,
               ISNULL((SELECT TOP 1 ccu_nm FROM cc_user WITH(NOLOCK)
                       WHERE h_id = sbu.h_id AND ccu_id = sbu.sbu_input_usrid6), '') AS sbu_input_nm6
        FROM stock_book_user sbu WITH(NOLOCK)
        WHERE sbu.h_id = ? AND sbu.s_id = ? AND sbu.shop_id = ?
          AND sbu.sbu_yyyymm = ? AND sbu.sbu_no = 0
    """, (h_id, s_id, shop_id, sbu_yyyymm))
    return _single_to_dict(cur, cur.fetchone())


def fetch_sbu_detail(conn, h_id, s_id, shop_id, sbu_yyyymm):
    """월별 실사 상세(sbu_no>0) 조회 — 상품별 실사 수량"""
    cur = conn.cursor()
    cur.execute("""
        SELECT sbu.sbu_no, sbu.gd_id, g.gd_nm,
               ISNULL(g.gd_barcode, '') AS gd_barcode,
               ISNULL(g.gd_unit_std_nm, g.unit_id) AS unit_nm,
               ISNULL(g.gd_prs_uc, 0) AS gd_prs_uc,
               ISNULL(sbu.sbu_bf_qty, 0) AS sbu_bf_qty,
               sbu.sbu_bf_dt,
               ISNULL(sbu.sbu_qty, 0) AS sbu_qty,
               ISNULL(sbu.sbu_bsn_qty, 0) AS sbu_bsn_qty,
               ISNULL(sbu.sbu_prs_qty, 0) AS sbu_prs_qty,
               ISNULL(sbu.sbu_stkae_qty, 0) AS sbu_stkae_qty,
               ISNULL(sbu.sbu_calc_qty, 0) AS sbu_calc_qty,
               ISNULL(sbu.sbu_gap_yn, '') AS sbu_gap_yn,
               ISNULL(sbu.sbu_input_qty1, 0) AS sbu_input_qty1,
               ISNULL(sbu.sbu_input_qty2, 0) AS sbu_input_qty2,
               ISNULL(sbu.sbu_input_qty3, 0) AS sbu_input_qty3,
               ISNULL(sbu.sbu_input_qty4, 0) AS sbu_input_qty4,
               ISNULL(sbu.sbu_input_qty5, 0) AS sbu_input_qty5,
               ISNULL(sbu.sbu_input_qty6, 0) AS sbu_input_qty6,
               ISNULL(sbu.memo, '') AS memo,
               ISNULL(sbu.info, '') AS info,
               gm.gdmr_id, gm.gdmj_id, g.trd_id
        FROM stock_book_user sbu WITH(NOLOCK)
        JOIN goods g WITH(NOLOCK) ON sbu.h_id = g.h_id AND sbu.s_id = g.s_id
            AND g.shop_id = sbu.shop_id AND sbu.gd_id = g.gd_id
        LEFT JOIN goods_minor gm WITH(NOLOCK) ON g.h_id = gm.h_id AND g.s_id = gm.s_id
            AND g.shop_id = gm.shop_id AND g.gdmr_id = gm.gdmr_id
        WHERE sbu.h_id = ? AND sbu.s_id = ? AND sbu.shop_id = ?
          AND sbu.sbu_yyyymm = ? AND sbu.sbu_no > 0
        ORDER BY sbu.gd_id
    """, (h_id, s_id, shop_id, sbu_yyyymm))
    return _row_to_dict(cur, cur.fetchall())


def create_sbu_new(conn, h_id, s_id, shop_id, sbu_yyyymm, bf_dt, username):
    """월별 실사 신규 생성
    - goods(stk_st='Y')에서 stock_book 기준일 재고를 조회
    - stock_book_user sbu_no=1 행으로 INSERT
    - sbu_no=0 헤더 INSERT (없으면)
    반환: 생성 건수
    """
    cur = conn.cursor()
    now = datetime.now()
    bf_dt_str = bf_dt.isoformat() if hasattr(bf_dt, 'isoformat') else str(bf_dt)

    # shop.dn_goods 조회 (상품 기준 매장 or ALL)
    cur.execute("""
        SELECT ISNULL(dn_goods, 'S') FROM shop WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    dn_row = cur.fetchone()
    dn_goods = dn_row[0] if dn_row else 'S'
    goods_shop_id = shop_id if dn_goods == 'S' else 'ALL'

    # 상품 + 기준일까지의 stock_book 최근 재고 조회
    cur.execute("""
        SELECT g.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') AS gd_barcode,
               g.unit_id, ISNULL(g.gd_unit_std_nm, g.unit_id) AS unit_nm,
               ISNULL(sb.stk_dt, '2020-01-01') AS stk_dt,
               ISNULL(sb.stk_qty, 0) AS stk_qty
        FROM goods g WITH(NOLOCK)
        LEFT JOIN stock_book sb WITH(NOLOCK)
            ON g.h_id = sb.h_id AND g.s_id = sb.s_id
            AND sb.shop_id = ? AND g.gd_id = sb.gd_id
            AND sb.stk_dt = (
                SELECT MAX(sb2.stk_dt) FROM stock_book sb2 WITH(NOLOCK)
                WHERE sb2.h_id = sb.h_id AND sb2.s_id = sb.s_id
                  AND sb2.shop_id = sb.shop_id AND sb2.gd_id = sb.gd_id
                  AND sb2.stk_dt <= ?
            )
        WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
          AND g.stk_st = 'Y' AND g.live_yn = 'Y'
        ORDER BY g.gd_id
    """, (shop_id, bf_dt_str, h_id, s_id, goods_shop_id))

    goods_list = []
    cols = [desc[0] for desc in cur.description]
    for row in cur.fetchall():
        goods_list.append({cols[i]: row[i] for i in range(len(cols))})

    if not goods_list:
        return {"code": 1, "message": "재고관리 대상 상품이 없습니다.", "count": 0}

    # 기존 상세 조회 (이미 등록된 gd_id → sbu_no 맵)
    cur.execute("""
        SELECT gd_id, sbu_no FROM stock_book_user WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sbu_yyyymm = ? AND sbu_no > 0
    """, (h_id, s_id, shop_id, sbu_yyyymm))
    existing_map = {r[0]: r[1] for r in cur.fetchall()}

    insert_cnt = 0
    update_cnt = 0
    for gd in goods_list:
        gd_id = gd['gd_id']
        stk_qty = float(gd['stk_qty'] or 0)
        stk_dt = gd['stk_dt']

        if gd_id in existing_map:
            # 기존 행이 있으면 기준일 수량만 갱신 (PB wf_new 라인 272-273)
            stk_dt_val = stk_dt.isoformat() if hasattr(stk_dt, 'isoformat') else str(stk_dt)
            cur.execute("""
                UPDATE stock_book_user SET sbu_bf_dt = ?, sbu_bf_qty = ?,
                    mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                  AND sbu_yyyymm = ? AND sbu_no = ? AND gd_id = ?
            """, (stk_dt_val, stk_qty, username, now,
                  h_id, s_id, shop_id, sbu_yyyymm, existing_map[gd_id], gd_id))
            update_cnt += 1
        else:
            # 신규 INSERT (sbu_no=1 고정 — PB 라인 951)
            stk_dt_val = stk_dt.isoformat() if hasattr(stk_dt, 'isoformat') else str(stk_dt)
            cur.execute("""
                INSERT INTO stock_book_user (
                    h_id, s_id, shop_id, sbu_yyyymm, sbu_no, gd_id,
                    sbu_dt, sbu_qty, sbu_bf_qty, sbu_bf_dt,
                    sbu_bsn_qty, sbu_prs_qty, sbu_stkae_qty, sbu_calc_qty,
                    unit_id, live_yn, cret_usrid, cret_dt,
                    sbu_input_qty1, sbu_input_qty2, sbu_input_qty3,
                    sbu_input_qty4, sbu_input_qty5, sbu_input_qty6
                ) VALUES (
                    ?, ?, ?, ?, 1, ?,
                    ?, 0, ?, ?,
                    0, 0, 0, 0,
                    ?, 'Y', ?, ?,
                    0, 0, 0, 0, 0, 0
                )
            """, (h_id, s_id, shop_id, sbu_yyyymm, gd_id,
                  now, stk_qty, stk_dt_val,
                  gd.get('unit_id', 'EA'), username, now))
            insert_cnt += 1

    # sbu_no=0 헤더 확인/생성
    cur.execute("""
        SELECT COUNT(*) FROM stock_book_user WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sbu_yyyymm = ? AND sbu_no = 0
    """, (h_id, s_id, shop_id, sbu_yyyymm))
    header_exists = cur.fetchone()[0] > 0

    if not header_exists:
        cur.execute("""
            INSERT INTO stock_book_user (
                h_id, s_id, shop_id, sbu_yyyymm, sbu_no, gd_id,
                sbu_bf_dt, sbu_qty, live_yn, cret_usrid, cret_dt
            ) VALUES (?, ?, ?, ?, 0, '', ?, 0, 'Y', ?, ?)
        """, (h_id, s_id, shop_id, sbu_yyyymm, bf_dt_str, username, now))
    else:
        cur.execute("""
            UPDATE stock_book_user SET sbu_bf_dt = ?, mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sbu_yyyymm = ? AND sbu_no = 0
        """, (bf_dt_str, username, now, h_id, s_id, shop_id, sbu_yyyymm))

    conn.commit()
    return {"code": 0, "message": f"생성 완료: 신규 {insert_cnt}건, 갱신 {update_cnt}건",
            "count": insert_cnt + update_cnt}


def resolve_sbu_slot(conn, h_id, s_id, shop_id, sbu_yyyymm, username):
    """월별 실사 슬롯 할당 (최대 6명)
    - 본인이 이미 할당된 슬롯이 있으면 재사용
    - 없으면 빈 슬롯 할당
    - 6명 초과 시 None 반환
    반환: (slot_no, is_new)  슬롯번호(1~6), 신규할당여부
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(sbu_input_usrid1, ''), ISNULL(sbu_input_usrid2, ''),
               ISNULL(sbu_input_usrid3, ''), ISNULL(sbu_input_usrid4, ''),
               ISNULL(sbu_input_usrid5, ''), ISNULL(sbu_input_usrid6, '')
        FROM stock_book_user WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sbu_yyyymm = ? AND sbu_no = 0
    """, (h_id, s_id, shop_id, sbu_yyyymm))
    row = cur.fetchone()
    if not row:
        return (1, True)

    usrids = [row[i] for i in range(6)]

    # 본인 슬롯 확인
    for i, uid in enumerate(usrids):
        if uid == username:
            return (i + 1, False)

    # 빈 슬롯 할당
    for i, uid in enumerate(usrids):
        if not uid or uid.strip() == '':
            return (i + 1, True)

    # 6명 초과
    return (None, False)


def save_sbu_detail(conn, h_id, s_id, shop_id, sbu_yyyymm, slot_no, username, detail_list):
    """월별 실사 상세 저장
    - dirty 행만 해당 슬롯의 sbu_input_qty{N} 갱신
    - sbu_qty = SUM(sbu_input_qty1~6)
    - 헤더(sbu_no=0)의 SBU_INPUT_USRID{N} 갱신
    """
    cur = conn.cursor()
    now = datetime.now()
    col_name = f'sbu_input_qty{slot_no}'

    for item in detail_list:
        gd_id = str(item.get('gd_id', '')).strip()
        if not gd_id:
            continue
        input_qty = float(item.get('input_qty', 0) or 0)

        # sbu_input_qty{N} 갱신 + sbu_qty 재계산
        cur.execute(f"""
            UPDATE stock_book_user SET
                {col_name} = ?,
                sbu_qty = ISNULL(sbu_input_qty1, 0) + ISNULL(sbu_input_qty2, 0)
                         + ISNULL(sbu_input_qty3, 0) + ISNULL(sbu_input_qty4, 0)
                         + ISNULL(sbu_input_qty5, 0) + ISNULL(sbu_input_qty6, 0)
                         - ISNULL({col_name}, 0) + ?,
                sbu_dt = ?,
                mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
              AND sbu_yyyymm = ? AND sbu_no = 1 AND gd_id = ?
        """, (input_qty, input_qty, now, username, now,
              h_id, s_id, shop_id, sbu_yyyymm, gd_id))

    # 헤더(sbu_no=0)에 슬롯 username 기록
    usrid_col = f'sbu_input_usrid{slot_no}'
    cur.execute(f"""
        UPDATE stock_book_user SET {usrid_col} = ?, mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sbu_yyyymm = ? AND sbu_no = 0
    """, (username, username, now, h_id, s_id, shop_id, sbu_yyyymm))

    conn.commit()
    return {"code": 0, "message": "저장 완료"}


def close_sbu(conn, h_id, s_id, shop_id, sbu_yyyymm, username):
    """월별 실사 마감 (sbu_stt_yn='Y')"""
    cur = conn.cursor()
    now = datetime.now()
    cur.execute("""
        UPDATE stock_book_user SET sbu_dt = ?, sbu_stt_yn = 'Y',
            mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND sbu_yyyymm = ? AND sbu_no = 0
    """, (now, username, now, h_id, s_id, shop_id, sbu_yyyymm))
    conn.commit()
    return {"code": 0, "message": "마감 완료"}


def cancel_sbu_slot(conn, h_id, s_id, shop_id, sbu_yyyymm, slot_no, username):
    """월별 실사 슬롯 취소(원복) — 해당 슬롯의 입력값을 모두 0으로 초기화"""
    cur = conn.cursor()
    now = datetime.now()
    col_name = f'sbu_input_qty{slot_no}'

    # 상세 행 전체: 해당 슬롯 0으로 + sbu_qty 재계산
    cur.execute(f"""
        UPDATE stock_book_user SET
            {col_name} = 0,
            sbu_qty = ISNULL(sbu_input_qty1, 0) + ISNULL(sbu_input_qty2, 0)
                     + ISNULL(sbu_input_qty3, 0) + ISNULL(sbu_input_qty4, 0)
                     + ISNULL(sbu_input_qty5, 0) + ISNULL(sbu_input_qty6, 0)
                     - ISNULL({col_name}, 0),
            mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND sbu_yyyymm = ? AND sbu_no > 0
    """, (username, now, h_id, s_id, shop_id, sbu_yyyymm))

    # 헤더에서 슬롯 username 제거
    usrid_col = f'sbu_input_usrid{slot_no}'
    cur.execute(f"""
        UPDATE stock_book_user SET {usrid_col} = '', mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sbu_yyyymm = ? AND sbu_no = 0
    """, (username, now, h_id, s_id, shop_id, sbu_yyyymm))

    conn.commit()
    return {"code": 0, "message": f"슬롯 {slot_no} 원복 완료"}
