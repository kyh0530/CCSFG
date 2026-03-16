"""POS 등록 - DB 함수"""
from decimal import Decimal
import pyodbc


def _convert_value(val):
    if val is None:
        return None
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


def fetch_pos_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                   shop_id: str, live_yn: str):
    """POS 목록 조회"""
    cur = conn.cursor()
    cur.execute("""
        SELECT
            h_id, s_id, b_id, shop_id, pos_id,
            pos_nm, pos_st, pos_open_yn, pos_run_st, pos_mst_yn,
            pos_kds_id, pos_kds_use_st,
            pos_bs_prt_id, pos_prt_svr_yn,
            pos_bs_gdmr_id, pos_bs_tbmr_id, pos_bs_tb_id, pos_prt_run_id,
            van_id, pos_crt_ver, pos_crt_msr_jc,
            pos_crt_rct_shop_prt_st, pos_crt_rct_van_prt_yn, pos_crt_rct_vst_prt_yn,
            pos_cash_rct_auto_st, pos_cash_rct_shop_prt_st,
            pos_gd_odr_dp_st, pos_cash_crg_st,
            pos_bill_prt_st, pos_bill_odr_qty_st, pos_bill_prt_add_odr_st, pos_bill_prt_add_yn,
            pos_csx_open_st, pos_auto_close_st, pos_auto_rct_st,
            pos_fgt_yn, pos_dsn_st,
            pos_cdd_yn, cdd_id, pos_cdd_port, pos_cdd_bdt, pos_cdd_close_st,
            pos_scn_yn, pos_scn_port, pos_scn_bdt, pos_scn_value,
            pos_lbt_st, pos_lbt_prt_st,
            pos_cid_yn, pos_cid_mkr, pos_cid_st, pos_cid_port, pos_cid_bdt,
            pos_pgr_yn, pos_pgr_mkr, pos_pgr_port, pos_pgr_bdt, pos_pgr_bs_id, pos_pgr_clt_yn,
            pos_dp_min_x, pos_dp_min_y,
            pos_bg_odr_st_yn, pos_scale_yn, pos_scale_port, pos_scale_baud,
            pos_gd_ea_yn, pos_bill_prt_zero_yn, pos_odr_qty_add_st,
            pos_stk_dp_yn, pos_sold_out_dp_yn, pos_odr_gd_yn,
            live_yn, if_id, memo, info, sort_no,
            ISNULL(pos_login_st, 'N') AS pos_login_st,
            cret_usrid, cret_dt, mod_usrid, mod_dt
        FROM pos WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
        ORDER BY sort_no, pos_id
    """, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


# UPDATE 대상 컬럼 목록
UPDATE_COLS = [
    'pos_nm', 'pos_st', 'pos_open_yn', 'pos_run_st', 'pos_mst_yn',
    'pos_kds_id', 'pos_kds_use_st',
    'pos_bs_prt_id', 'pos_prt_svr_yn', 'pos_bs_gdmr_id', 'pos_bs_tbmr_id', 'pos_bs_tb_id', 'pos_prt_run_id',
    'van_id', 'pos_crt_ver', 'pos_crt_msr_jc',
    'pos_crt_rct_shop_prt_st', 'pos_crt_rct_van_prt_yn', 'pos_crt_rct_vst_prt_yn',
    'pos_cash_rct_auto_st', 'pos_cash_rct_shop_prt_st',
    'pos_gd_odr_dp_st', 'pos_cash_crg_st',
    'pos_bill_prt_st', 'pos_bill_odr_qty_st', 'pos_bill_prt_add_odr_st', 'pos_bill_prt_add_yn',
    'pos_csx_open_st', 'pos_auto_close_st', 'pos_auto_rct_st',
    'pos_fgt_yn', 'pos_dsn_st',
    'pos_cdd_yn', 'cdd_id', 'pos_cdd_port', 'pos_cdd_bdt', 'pos_cdd_close_st',
    'pos_scn_yn', 'pos_scn_port', 'pos_scn_bdt', 'pos_scn_value',
    'pos_lbt_st', 'pos_lbt_prt_st',
    'pos_cid_yn', 'pos_cid_mkr', 'pos_cid_st', 'pos_cid_port', 'pos_cid_bdt',
    'pos_pgr_yn', 'pos_pgr_mkr', 'pos_pgr_port', 'pos_pgr_bdt', 'pos_pgr_bs_id', 'pos_pgr_clt_yn',
    'pos_dp_min_x', 'pos_dp_min_y',
    'pos_bg_odr_st_yn', 'pos_scale_yn', 'pos_scale_port', 'pos_scale_baud',
    'pos_gd_ea_yn', 'pos_bill_prt_zero_yn', 'pos_odr_qty_add_st',
    'pos_stk_dp_yn', 'pos_sold_out_dp_yn', 'pos_odr_gd_yn',
    'live_yn', 'if_id', 'memo', 'info', 'sort_no',
]


def _get_next_pos_ids(cur, h_id: str, s_id: str, shop_id: str, count: int):
    """신규 POS ID 채번 (POS01~POS98)"""
    cur.execute("""
        SELECT ISNULL(MAX(SUBSTRING(pos_id, 4, 2)), '00')
        FROM pos WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND LEFT(pos_id, 3) = 'POS'
          AND pos_id IS NOT NULL AND pos_id <> ''
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_num = int(row[0]) if row and row[0] and row[0].strip().isdigit() else 0

    ids = []
    for _ in range(count):
        max_num += 1
        if max_num >= 99:
            raise ValueError("POS ID 범위 초과 (최대 POS98)")
        ids.append(f'POS{max_num:02d}')
    return ids


def save_pos_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                  shop_id: str, b_id: str, rows: list, username: str):
    """POS 신규/수정 저장"""
    cur = conn.cursor()

    new_rows = [r for r in rows if r.get('_isNew')]
    dirty_rows = [r for r in rows if r.get('_dirty') and not r.get('_isNew')]

    # 신규 pos_id 채번
    if new_rows:
        pos_ids = _get_next_pos_ids(cur, h_id, s_id, shop_id, len(new_rows))
        for r, pid in zip(new_rows, pos_ids):
            r['pos_id'] = pid

    cnt = 0

    # INSERT
    ins_cols = ['h_id', 's_id', 'b_id', 'shop_id', 'pos_id'] + UPDATE_COLS + ['cret_usrid', 'cret_dt']
    ins_placeholders = ', '.join(['?'] * (len(ins_cols) - 1) + ['GETDATE()'])
    ins_sql = f"""
        INSERT INTO pos ({', '.join(ins_cols[:-1])}, cret_dt)
        VALUES ({ins_placeholders})
    """
    for r in new_rows:
        vals = [h_id, s_id, b_id or r.get('b_id', ''), shop_id, r.get('pos_id', '')]
        for col in UPDATE_COLS:
            v = r.get(col)
            # 정수형 컬럼 변환
            if col in ('pos_cdd_port', 'pos_cdd_bdt', 'pos_scn_port', 'pos_scn_bdt',
                       'pos_cid_port', 'pos_cid_bdt', 'pos_pgr_port', 'pos_pgr_bdt',
                       'pos_pgr_bs_id', 'pos_dp_min_x', 'pos_dp_min_y',
                       'pos_scale_port', 'sort_no'):
                vals.append(int(v) if v is not None and str(v).strip() != '' else None)
            else:
                vals.append(v if v is not None else '')
        vals.append(username)
        cur.execute(ins_sql, vals)
        cnt += cur.rowcount

    # UPDATE
    set_clause = ', '.join(f'{col} = ?' for col in UPDATE_COLS)
    upd_sql = f"""
        UPDATE pos
           SET {set_clause},
               mod_usrid = ?, mod_dt = GETDATE()
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ?
    """
    for r in dirty_rows:
        vals = []
        for col in UPDATE_COLS:
            v = r.get(col)
            if col in ('pos_cdd_port', 'pos_cdd_bdt', 'pos_scn_port', 'pos_scn_bdt',
                       'pos_cid_port', 'pos_cid_bdt', 'pos_pgr_port', 'pos_pgr_bdt',
                       'pos_pgr_bs_id', 'pos_dp_min_x', 'pos_dp_min_y',
                       'pos_scale_port', 'sort_no'):
                vals.append(int(v) if v is not None and str(v).strip() != '' else None)
            else:
                vals.append(v if v is not None else '')
        vals += [username, h_id, s_id, shop_id, r.get('pos_id', '')]
        cur.execute(upd_sql, vals)
        cnt += cur.rowcount

    conn.commit()
    assigned_ids = {r.get('_uid'): r.get('pos_id') for r in new_rows}
    return cnt, assigned_ids


def delete_pos(conn: pyodbc.Connection, h_id: str, s_id: str,
               shop_id: str, pos_id: str):
    """POS 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM pos
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ?
    """, (h_id, s_id, shop_id, pos_id))
    cnt = cur.rowcount
    conn.commit()
    return cnt
