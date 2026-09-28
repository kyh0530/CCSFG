"""POS 등록 - DB 함수"""
from decimal import Decimal
import re
import pyodbc

from master_data.accdt_snapshot_db import (
    load_checked_snapshot_rows, resolve_shop_snapshot,
)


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


# 숫자로 넣어야 하는 컬럼 (빈 문자열이 들어가면 저장 실패)
_INT_COLS = (
    'pos_cdd_port', 'pos_cdd_bdt', 'pos_scn_port', 'pos_scn_bdt',
    'pos_cid_port', 'pos_cid_bdt', 'pos_pgr_port', 'pos_pgr_bdt',
    'pos_pgr_bs_id', 'pos_dp_min_x', 'pos_dp_min_y',
    'pos_scale_port', 'sort_no',
)


def _col_value(col: str, v):
    """컬럼 1개의 저장값 변환 (숫자 컬럼은 int 또는 None)"""
    if col in _INT_COLS:
        return int(v) if v is not None and str(v).strip() != '' else None
    return v if v is not None else ''


def _cmp_value(col: str, v):
    """미리보기 비교용 값 — 가져오기 저장 변환(_col_value)과 같게 맞추고 앞뒤 공백을 무시한다.

    DB 의 char 컬럼 공백 채움·Decimal·None 차이로 같은 값을 '변경' 으로 보지 않게 한다.
    """
    if col in _INT_COLS:
        try:
            return int(v) if v is not None and str(v).strip() != '' else None
        except (TypeError, ValueError):
            return str(v).strip()
    if isinstance(v, Decimal):
        v = int(v) if v == int(v) else float(v)
    return '' if v is None else str(v).strip()


def _norm_pos_id(v) -> str:
    """POS ID 정규화 (공백 제거 + 대문자). 화면에서 직접 입력받으므로 서버에서 다시 다듬는다."""
    return re.sub(r'\s+', '', str(v or '')).upper()


def _get_next_pos_ids(cur, h_id: str, s_id: str, shop_id: str, count: int,
                      exclude=None):
    """신규 POS ID 채번 (POS01~POS98). exclude = 이번에 직접 입력받은 ID (중복 회피)"""
    cur.execute("""
        SELECT ISNULL(MAX(SUBSTRING(pos_id, 4, 2)), '00')
        FROM pos WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND LEFT(pos_id, 3) = 'POS'
          AND pos_id IS NOT NULL AND pos_id <> ''
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_num = int(row[0]) if row and row[0] and row[0].strip().isdigit() else 0

    taken = set(exclude or ())
    ids = []
    for _ in range(count):
        while True:
            max_num += 1
            if max_num >= 99:
                raise ValueError("POS ID 범위 초과 (최대 POS98)")
            cand = f'POS{max_num:02d}'
            if cand not in taken:
                break
        taken.add(cand)
        ids.append(cand)
    return ids


def _assert_pos_ids_free(cur, h_id: str, s_id: str, shop_id: str, pos_ids: list):
    """이미 등록된 POS ID 인지 확인 (직접 입력/변경분 검증)"""
    ids = [p for p in pos_ids if p]
    if not ids:
        return
    ph = ', '.join(['?'] * len(ids))
    cur.execute(f"""
        SELECT pos_id FROM pos WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND pos_id IN ({ph})
    """, (h_id, s_id, shop_id, *ids))
    dup = [str(r[0]).strip() for r in cur.fetchall()]
    if dup:
        raise ValueError(f"이미 있는 POS ID 입니다: {', '.join(dup)}")


def save_pos_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                  shop_id: str, b_id: str, rows: list, username: str):
    """POS 신규/수정 저장"""
    cur = conn.cursor()

    new_rows = [r for r in rows if r.get('_isNew')]
    dirty_rows = [r for r in rows if r.get('_dirty') and not r.get('_isNew')]

    # ── 신규 pos_id: 직접 입력분은 그대로, 빈 값만 자동 채번 ──
    #    매장 POS 와 ID 를 맞춰야 포스별 분류 설정이 매장에서 먹으므로 직접 입력을 허용한다.
    if new_rows:
        manual, auto_rows = [], []
        for r in new_rows:
            pid = _norm_pos_id(r.get('pos_id'))
            if pid:
                if len(pid) > 10:
                    raise ValueError(f"POS ID 는 10자 이내여야 합니다: {pid}")
                r['pos_id'] = pid
                manual.append(pid)
            else:
                auto_rows.append(r)
        if len(set(manual)) != len(manual):
            raise ValueError("입력한 POS ID 가 서로 중복됩니다.")
        _assert_pos_ids_free(cur, h_id, s_id, shop_id, manual)
        if auto_rows:
            auto_ids = _get_next_pos_ids(cur, h_id, s_id, shop_id, len(auto_rows),
                                        exclude=set(manual))
            for r, pid in zip(auto_rows, auto_ids):
                r['pos_id'] = pid

    # ── 기존 행의 POS ID 변경 (rename) ──
    #    본사 pos 는 매장으로 내려가지 않지만, 포스별 분류(POS_GOODS_MINOR)가 pos_id 를
    #    참조하므로 함께 옮겨 고아 행이 생기지 않게 한다.
    renames = []
    for r in dirty_rows:
        orig = _norm_pos_id(r.get('_orig_pos_id'))
        now_id = _norm_pos_id(r.get('pos_id'))
        if orig and now_id and orig != now_id:
            if len(now_id) > 10:
                raise ValueError(f"POS ID 는 10자 이내여야 합니다: {now_id}")
            r['pos_id'] = now_id
            renames.append((orig, now_id))
    if renames:
        new_ids = [n for _, n in renames]
        if len(set(new_ids)) != len(new_ids):
            raise ValueError("바꾸려는 POS ID 가 서로 중복됩니다.")
        _assert_pos_ids_free(cur, h_id, s_id, shop_id, new_ids)
        for orig, now_id in renames:
            cur.execute("""
                UPDATE pos SET pos_id = ?, mod_usrid = ?, mod_dt = GETDATE()
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ?
            """, (now_id, username, h_id, s_id, shop_id, orig))
            # 포스별 분류도 새 ID 로 이동 (테이블이 아직 없는 센터 DB 도 있어 존재 확인 후 실행)
            cur.execute("""
                IF OBJECT_ID('POS_GOODS_MINOR', 'U') IS NOT NULL
                UPDATE POS_GOODS_MINOR SET pos_id = ?, mod_usrid = ?, mod_dt = GETDATE()
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ?
            """, (now_id, username, h_id, s_id, shop_id, orig))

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
        vals += [_col_value(col, r.get(col)) for col in UPDATE_COLS]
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
        vals = [_col_value(col, r.get(col)) for col in UPDATE_COLS]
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


# ══════════════════════════════════════════════════════════════════════
# 매장 POS 설정 가져오기 (인증 DB 매장본 스냅샷 -> 본사 pos 등록)
#
#   POS 는 매장에서 만드는 데이터라 본사로 자동 등록되지 않는다. 다만 CubeStation 이
#   개점/마감에 자기 POS 목록을 인증 DB(SHOP_CFG_SNAPSHOT, BACKUP_KIND='POS',
#   SRC_ST='SHOP') 로 올리고 있어, 그 값을 본사 pos 로 옮겨 적는다.
#   본사 pos 는 매장으로 내려가지 않으므로(master_sync 수신 대상 아님) 이 작업이
#   매장 POS 설정을 건드리지는 않는다. 포스별 분류 설정의 POS 목록으로 쓰인다.
#
#   매장 찾기·매장코드 확인은 프린터상품 등록 [매장 프린터 가져오기] 와 공용이다
#   (master_data/accdt_snapshot_db.py).
# ══════════════════════════════════════════════════════════════════════

def fetch_shop_pos_preview(conn: pyodbc.Connection, h_id: str, s_id: str,
                           shop_id: str, accdt_id: str = ''):
    """매장이 올린 POS 목록 + 본사 등록분과의 차이.

    accdt_id 를 주면 그 인증 매장으로 고정, 없으면 사업자번호로 찾는다.
    """
    result, shop_rows = resolve_shop_snapshot(conn, h_id, s_id, shop_id, accdt_id,
                                              kind='POS', table='pos', noun='POS')
    if shop_rows is None:
        return result

    cur = conn.cursor()

    # 본사 등록분과 비교 — 가져오기가 덮어쓰는 칸(UPDATE_COLS) 전부를 같은 변환으로 비교한다.
    # 이름만 보면 기기 설정이 달라도 '동일' 로 기본 제외돼 본사 설정이 매장과 어긋난 채 남는다.
    cur.execute(f"""
        SELECT pos_id, {', '.join(UPDATE_COLS)}
          FROM pos WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    columns = [desc[0].lower() for desc in cur.description]
    hq = {}
    for row in cur.fetchall():
        d = dict(zip(columns, row))
        hq[str(d['pos_id']).strip()] = d

    out = []
    for r in shop_rows:
        pid = _norm_pos_id(r.get('pos_id'))
        if not pid:
            continue
        cur_hq = hq.get(pid)
        diff_cols = []
        if cur_hq is None:
            state = 'new'
        else:
            diff_cols = [c for c in UPDATE_COLS
                         if _cmp_value(c, cur_hq.get(c)) != _cmp_value(c, r.get(c))]
            state = 'diff' if diff_cols else 'same'
        out.append({
            'pos_id': pid,
            'pos_nm': r.get('pos_nm') or '',
            'pos_st': r.get('pos_st') or '',
            'pos_run_st': r.get('pos_run_st') or '',
            'pos_mst_yn': r.get('pos_mst_yn') or '',
            'live_yn': r.get('live_yn') or 'Y',
            'state': state,
            'state_nm': {'new': '신규', 'diff': '변경', 'same': '동일'}[state],
            'hq_pos_nm': (cur_hq.get('pos_nm') or '') if cur_hq else '',
            'diff_cnt': len(diff_cols),     # 본사 값과 다른 칸 수 (변경일 때)
        })
    out.sort(key=lambda x: x['pos_id'])
    result['rows'] = out
    if not out:
        result['message'] = "매장이 올린 POS 목록이 비어 있습니다."
    return result


def import_shop_pos(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    b_id: str, accdt_id: str, pos_ids: list, username: str,
                    force: bool = False):
    """선택한 POS 를 본사 pos 에 등록/갱신. 값은 화면이 아니라 인증 DB 에서 다시 읽는다.

    force=False 이면 매장코드가 다른 매장을 가져오려 할 때 막는다.
    """
    want = {_norm_pos_id(p) for p in (pos_ids or []) if _norm_pos_id(p)}
    if not want:
        raise ValueError("가져올 POS 를 고르세요.")
    shop_rows = load_checked_snapshot_rows(accdt_id, shop_id, 'POS', 'pos', 'POS', force)

    cur = conn.cursor()
    cur.execute("""
        SELECT pos_id FROM pos WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    exists = {str(r[0]).strip() for r in cur.fetchall()}

    ins_cols = ['h_id', 's_id', 'b_id', 'shop_id', 'pos_id'] + UPDATE_COLS + ['cret_usrid']
    ins_sql = f"""
        INSERT INTO pos ({', '.join(ins_cols)}, cret_dt)
        VALUES ({', '.join(['?'] * len(ins_cols))}, GETDATE())
    """
    upd_sql = f"""
        UPDATE pos
           SET {', '.join(f'{c} = ?' for c in UPDATE_COLS)},
               mod_usrid = ?, mod_dt = GETDATE()
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ?
    """

    inserted = updated = 0
    for r in shop_rows:
        pid = _norm_pos_id(r.get('pos_id'))
        if pid not in want:
            continue
        # 매장 행에 없는 컬럼은 기본값으로 둔다 (본사 pos 에만 있는 컬럼 대비)
        vals = [_col_value(c, r.get(c)) for c in UPDATE_COLS]
        if not str(r.get('pos_nm') or '').strip():
            raise ValueError(f"[{pid}] 의 POS 명이 비어 있어 등록할 수 없습니다.")
        if pid in exists:
            cur.execute(upd_sql, vals + [username, h_id, s_id, shop_id, pid])
            updated += 1
        else:
            cur.execute(ins_sql, [h_id, s_id, b_id or '', shop_id, pid] + vals + [username])
            inserted += 1

    conn.commit()
    return {'result': 'ok', 'inserted': inserted, 'updated': updated}
