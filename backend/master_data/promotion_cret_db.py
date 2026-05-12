"""
프로모션 등록 - DB 함수
promotion / promotion_shop 테이블 CRUD
PB w_promotion_cret (d_promotion_cret, d_promotion_shop_cret) 변환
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


def _to_num(v, default=0):
    """숫자 변환 (빈 문자열/None → default)"""
    if v is None or str(v).strip() == '':
        return default
    try:
        return float(v)
    except (ValueError, TypeError):
        return default


def _to_date(v):
    """날짜 문자열 정리 → YYYY-MM-DD 또는 None"""
    if not v:
        return None
    s = str(v).strip()[:10]
    return s if s else None


# ────────────────── 조회 ──────────────────

def fetch_promotions(conn: pyodbc.Connection, h_id: str, s_id: str,
                     shop_id: str = 'ALL'):
    """프로모션 목록 조회

    shop_id 가 특정 매장이면 promotion_shop INNER JOIN 으로 해당 매장에
    배정된 프로모션만 반환 (매장 사용자 진입 시).
    """
    cur = conn.cursor()
    cols = """
        p.h_id, p.s_id, p.shop_id, p.pmt_id, p.pmt_nm,
        p.pmt_fm_dt, p.pmt_to_dt,
        p.pmt_mon_yn, p.pmt_tue_yn, p.pmt_wed_yn, p.pmt_thu_yn,
        p.pmt_fri_yn, p.pmt_sat_yn, p.pmt_sun_yn,
        p.pmt_fm_tm, p.pmt_to_tm,
        p.pmt_st, p.pmt_andor_st, p.pmt_min_amt,
        p.pmt_bundle_qty, p.pmt_bundle_dst_amt, p.pmt_bundle_dc_amt,
        p.pmt_cs_yn, p.live_yn,
        p.if_id, p.memo, p.info, p.sort_no,
        p.cret_usrid, p.cret_dt, p.mod_usrid, p.mod_dt
    """
    if shop_id and shop_id != 'ALL':
        sql = f"""
            SELECT {cols}
            FROM promotion p WITH(NOLOCK)
            INNER JOIN promotion_shop ps WITH(NOLOCK)
                ON ps.h_id = p.h_id AND ps.s_id = p.s_id AND ps.pmt_id = p.pmt_id
            WHERE p.h_id = ? AND p.s_id = ?
                AND ps.shop_id = ?
                AND ps.live_yn = 'Y'
            ORDER BY p.sort_no ASC, p.pmt_fm_dt ASC, p.pmt_to_dt ASC, p.pmt_nm ASC
        """
        cur.execute(sql, (h_id, s_id, shop_id))
    else:
        sql = f"""
            SELECT {cols}
            FROM promotion p WITH(NOLOCK)
            WHERE p.h_id = ? AND p.s_id = ?
            ORDER BY p.sort_no ASC, p.pmt_fm_dt ASC, p.pmt_to_dt ASC, p.pmt_nm ASC
        """
        cur.execute(sql, (h_id, s_id))
    return _rows_to_dicts(cur)


def fetch_shop_sel_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                        b_id: str, shop_id: str = "ALL"):
    """매장 선택 패널용 매장 목록"""
    cur = conn.cursor()
    sql = """
        SELECT shop.h_id, shop.s_id, shop.b_id,
            shop.shop_id, shop.shop_nm,
            ISNULL(shop.sort_no, 888) AS sort_no,
            'N' AS use_yn
        FROM shop WITH(NOLOCK)
        WHERE shop.h_id = ? AND shop.s_id = ?
            AND shop.live_yn = 'Y'
    """
    params = [h_id, s_id]
    if b_id:
        sql += " AND shop.b_id = ? "
        params.append(b_id)
    if shop_id and shop_id != 'ALL':
        sql += " AND shop.shop_id = ? "
        params.append(shop_id)
    sql += " ORDER BY shop.s_id, ISNULL(shop.sort_no, 888), shop.shop_nm"
    cur.execute(sql, params)
    return _rows_to_dicts(cur)


def fetch_pmt_shops(conn: pyodbc.Connection, h_id: str, s_id: str):
    """프로모션-매장 매핑 조회 (live_yn='Y' 만)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT pmt_id, shop_id, live_yn
        FROM promotion_shop WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
            AND live_yn = 'Y'
    """, (h_id, s_id))
    return _rows_to_dicts(cur)


# ────────────────── ID 채번 ──────────────────

def _gen_next_pmt_id(cur, h_id: str, s_id: str):
    """프로모션 ID 자동채번 (P001~P999)"""
    cur.execute("""
        SELECT ISNULL(MAX(CAST(SUBSTRING(pmt_id, 2, 3) AS INT)), 0)
        FROM promotion WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
            AND LEFT(pmt_id, 1) = 'P'
            AND LEN(pmt_id) >= 4
            AND ISNUMERIC(SUBSTRING(pmt_id, 2, 3)) = 1
    """, (h_id, s_id))
    row = cur.fetchone()
    max_num = int(row[0]) if row and row[0] else 0
    max_num += 1
    if max_num > 999:
        raise ValueError("프로모션 ID 채번 한도(P999)를 초과했습니다.")
    return f'P{max_num:03d}'


# ────────────────── 저장 ──────────────────

UPDATE_COLS = [
    'pmt_nm', 'pmt_fm_dt', 'pmt_to_dt',
    'pmt_mon_yn', 'pmt_tue_yn', 'pmt_wed_yn', 'pmt_thu_yn',
    'pmt_fri_yn', 'pmt_sat_yn', 'pmt_sun_yn',
    'pmt_fm_tm', 'pmt_to_tm',
    'pmt_st', 'pmt_andor_st', 'pmt_min_amt',
    'pmt_bundle_qty', 'pmt_bundle_dst_amt', 'pmt_bundle_dc_amt',
    'pmt_cs_yn', 'live_yn',
    'if_id', 'memo', 'info', 'sort_no',
]

DATE_COLS = {'pmt_fm_dt', 'pmt_to_dt'}
NUM_COLS = {'pmt_min_amt', 'pmt_bundle_qty', 'pmt_bundle_dst_amt', 'pmt_bundle_dc_amt', 'sort_no'}


def _col_value(r, col):
    """컬럼 값 추출 (타입별 변환)"""
    v = r.get(col)
    if col in DATE_COLS:
        return _to_date(v)
    if col in NUM_COLS:
        return _to_num(v)
    return v if v is not None else ''


def save_promotions(conn: pyodbc.Connection, h_id: str, s_id: str,
                    rows: list, pmt_shops: dict, username: str):
    """프로모션 저장 (INSERT/UPDATE) + 매장 매핑 동기화"""
    cur = conn.cursor()
    saved = 0
    assigned_ids = {}

    new_rows = [r for r in rows if r.get('_isNew')]
    dirty_rows = [r for r in rows if r.get('_dirty') and not r.get('_isNew')]

    # ── INSERT ──
    cols_str = ', '.join(UPDATE_COLS)
    placeholders = ', '.join(['?'] * len(UPDATE_COLS))
    ins_sql = f"""
        INSERT INTO promotion
            (h_id, s_id, shop_id, pmt_id, {cols_str},
             cret_usrid, cret_dt, mod_usrid, mod_dt)
        VALUES (?, ?, 'ALL', ?, {placeholders},
                ?, GETDATE(), ?, GETDATE())
    """
    # 클라이언트 pmt_id → 서버 pmt_id 매핑 (pmt_shops 처리용)
    id_remap = {}

    for r in new_rows:
        client_pmt_id = (r.get('pmt_id') or '').strip()
        pmt_id = _gen_next_pmt_id(cur, h_id, s_id)
        if client_pmt_id and client_pmt_id != pmt_id:
            id_remap[client_pmt_id] = pmt_id

        vals = [h_id, s_id, pmt_id]
        for col in UPDATE_COLS:
            vals.append(_col_value(r, col))
        vals += [username, username]
        cur.execute(ins_sql, vals)
        saved += cur.rowcount
        if r.get('_uid'):
            assigned_ids[str(r['_uid'])] = pmt_id

    # ── UPDATE ──
    set_clause = ', '.join(f'{col} = ?' for col in UPDATE_COLS)
    upd_sql = f"""
        UPDATE promotion
        SET {set_clause}, mod_usrid = ?, mod_dt = GETDATE()
        WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND pmt_id = ?
    """
    for r in dirty_rows:
        vals = [_col_value(r, col) for col in UPDATE_COLS]
        vals += [username, h_id, s_id, r.get('pmt_id', '')]
        cur.execute(upd_sql, vals)
        saved += cur.rowcount

    # ── promotion_shop 매핑 동기화 ──
    for raw_pmt_id, shop_ids in (pmt_shops or {}).items():
        pmt_id = id_remap.get(raw_pmt_id, raw_pmt_id)
        if not pmt_id:
            continue
        # 기존 매핑 삭제
        cur.execute("""
            DELETE FROM promotion_shop
            WHERE h_id = ? AND s_id = ? AND pmt_id = ?
        """, (h_id, s_id, pmt_id))
        # 새 매핑 INSERT
        for shop_id in shop_ids:
            if shop_id == 'ALL':
                continue
            cur.execute("""
                INSERT INTO promotion_shop
                    (h_id, s_id, shop_id, pmt_id, live_yn,
                     if_id, memo, info, sort_no,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, 'Y', '', '', '', 0,
                        ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, pmt_id, username, username))

    conn.commit()
    return {"saved": saved, "assigned_ids": assigned_ids}


# ────────────────── 삭제 ──────────────────

def delete_promotion(conn: pyodbc.Connection, h_id: str, s_id: str, pmt_id: str):
    """프로모션 삭제 (promotion + promotion_shop + promotion_goods)"""
    cur = conn.cursor()
    cur.execute(
        "DELETE FROM promotion_goods WHERE h_id = ? AND s_id = ? AND pmt_id = ?",
        (h_id, s_id, pmt_id))
    cur.execute(
        "DELETE FROM promotion_shop WHERE h_id = ? AND s_id = ? AND pmt_id = ?",
        (h_id, s_id, pmt_id))
    cur.execute("""
        DELETE FROM promotion
        WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND pmt_id = ?
    """, (h_id, s_id, pmt_id))
    deleted = cur.rowcount
    conn.commit()
    return {"deleted": deleted}


# ────────────────── 프로모션 상품 (promotion_goods) ──────────────────

def fetch_promotion_goods(conn: pyodbc.Connection, h_id: str, s_id: str,
                          pmt_id: str, direction: str):
    """프로모션 상품 조회 (goods 테이블 OUTER APPLY)
    NOTE: promotion_goods는 shop_id='ALL'로 저장되지만 goods는 매장별 row가
    존재하므로 일반 JOIN을 쓰면 매장 수만큼 행이 중복된다.
    OUTER APPLY TOP 1로 매장 무관하게 대표 1건만 가져온다.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT
            pg.h_id, pg.s_id, pg.shop_id, pg.pmt_id, pg.pmtg_direction,
            pg.pmtg_gd_id, pg.pmtg_item_st,
            pg.pmtg_gd_nm, pg.pmtg_gd_uc,
            pg.pmtg_gd_st, pg.pmtg_gd_st_val_st, pg.pmtg_gd_st_val,
            pg.pmtg_cse_add_yn, pg.live_yn,
            pg.if_id, pg.memo, pg.info, pg.sort_no,
            pg.cret_usrid, pg.cret_dt, pg.mod_usrid, pg.mod_dt,
            ISNULL(g.gd_nm, '')      AS goods_gd_nm,
            ISNULL(g.gd_uc, 0)       AS goods_gd_uc,
            ISNULL(g.gd_barcode, '') AS goods_gd_barcode,
            'R' AS flag
        FROM promotion_goods pg WITH(NOLOCK)
        OUTER APPLY (
            SELECT TOP 1 gd_nm, gd_uc, gd_barcode
            FROM goods WITH(NOLOCK)
            WHERE h_id = pg.h_id AND s_id = pg.s_id AND gd_id = pg.pmtg_gd_id
        ) g
        WHERE pg.h_id = ? AND pg.s_id = ?
            AND pg.shop_id = 'ALL'
            AND pg.pmt_id = ?
            AND pg.pmtg_direction = ?
        ORDER BY ISNULL(g.gd_nm, ''), pg.pmtg_gd_id
    """, (h_id, s_id, pmt_id, direction))
    return _rows_to_dicts(cur)


def fetch_goods_for_popup(conn: pyodbc.Connection, h_id: str, s_id: str,
                          shop_id: str):
    """상품 목록 조회 (팝업용) - 전체 상품
    NOTE: 현재 프론트엔드는 ProductSelectDialog(/api/label-print/products/list)를
    사용하므로 이 엔드포인트는 호출되지 않음. 호환성을 위해 유지.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT
            g.gd_id, g.gd_nm, g.gd_uc, g.gd_barcode,
            g.gdmr_id,
            ISNULL(gm.gdmr_nm, '') AS gdmr_nm
        FROM goods g WITH(NOLOCK)
        LEFT JOIN goods_minor gm WITH(NOLOCK)
            ON g.h_id = gm.h_id AND g.s_id = gm.s_id
            AND g.shop_id = gm.shop_id AND g.gdmr_id = gm.gdmr_id
        WHERE g.h_id = ? AND g.s_id = ?
            AND g.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN g.shop_id ELSE ? END
            AND g.live_yn = 'Y'
        ORDER BY g.gd_nm, g.gd_id
    """, (h_id, s_id, shop_id, shop_id))
    return _rows_to_dicts(cur)


GOODS_UPDATE_COLS = [
    'pmtg_gd_nm', 'pmtg_gd_uc', 'pmtg_gd_st', 'pmtg_gd_st_val_st',
    'pmtg_gd_st_val', 'pmtg_cse_add_yn', 'live_yn',
    'if_id', 'memo', 'info', 'sort_no',
]
GOODS_NUM_COLS = {'pmtg_gd_uc', 'pmtg_gd_st_val', 'sort_no'}


def _goods_col_value(r, col):
    v = r.get(col)
    if col in GOODS_NUM_COLS:
        return _to_num(v)
    return v if v is not None else ''


def save_promotion_goods(conn: pyodbc.Connection, h_id: str, s_id: str,
                         pmt_id: str, direction: str, rows: list, username: str):
    """프로모션 상품 저장 (INSERT/UPDATE)"""
    cur = conn.cursor()
    saved = 0

    new_rows = [r for r in rows if r.get('_isNew')]
    dirty_rows = [r for r in rows if r.get('_dirty') and not r.get('_isNew')]

    # INSERT
    cols_str = ', '.join(GOODS_UPDATE_COLS)
    placeholders = ', '.join(['?'] * len(GOODS_UPDATE_COLS))
    ins_sql = f"""
        INSERT INTO promotion_goods
            (h_id, s_id, shop_id, pmt_id, pmtg_direction, pmtg_gd_id,
             pmtg_item_st, {cols_str},
             cret_usrid, cret_dt, mod_usrid, mod_dt)
        VALUES (?, ?, 'ALL', ?, ?, ?,
                '', {placeholders},
                ?, GETDATE(), ?, GETDATE())
    """
    for r in new_rows:
        gd_id = (r.get('pmtg_gd_id') or '').strip()
        if not gd_id:
            continue
        vals = [h_id, s_id, pmt_id, direction, gd_id]
        for col in GOODS_UPDATE_COLS:
            vals.append(_goods_col_value(r, col))
        vals += [username, username]
        cur.execute(ins_sql, vals)
        saved += cur.rowcount

    # UPDATE
    set_clause = ', '.join(f'{col} = ?' for col in GOODS_UPDATE_COLS)
    upd_sql = f"""
        UPDATE promotion_goods
        SET {set_clause}, mod_usrid = ?, mod_dt = GETDATE()
        WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL'
            AND pmt_id = ? AND pmtg_direction = ? AND pmtg_gd_id = ?
    """
    for r in dirty_rows:
        gd_id = (r.get('pmtg_gd_id') or '').strip()
        if not gd_id:
            continue
        vals = [_goods_col_value(r, col) for col in GOODS_UPDATE_COLS]
        vals += [username, h_id, s_id, pmt_id, direction, gd_id]
        cur.execute(upd_sql, vals)
        saved += cur.rowcount

    conn.commit()
    return {"saved": saved}
