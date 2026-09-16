"""POS 등록 - DB 함수"""
from decimal import Decimal
import re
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
#   매장 키가 서로 다르다: 본사는 (h_id, s_id, shop_id), 인증 DB 는 인증 아이디다.
#   사업자번호로 후보를 찾되, 같은 사업자번호에 분할번호로 여러 매장이 있을 수 있어
#   그것만으로는 매장이 갈리지 않는다. 본사 매장 테이블에는 분할번호가 없으므로
#   매장이 올린 SHOP 스냅샷 안의 로컬 shop.shop_cc_id(= 본사 매장코드) 로 정확히 맞춘다.
#   (CubeStation master_sync 가 본사 조회 때 SHOP_ID 로 쓰는 값이 이것이다)
# ══════════════════════════════════════════════════════════════════════

def _digits(v) -> str:
    return re.sub(r'\D', '', str(v or ''))


def _snapshot_shop_key(acc, accdt_id: str) -> dict:
    """매장본 SHOP 스냅샷에서 매장 식별값을 꺼낸다.

    shop_cc_id 가 본사 매장코드다. 매장이 아직 설정을 올리지 않았으면 빈 값이 나온다.
    """
    from shop_cfg import cfg_store
    try:
        snap = cfg_store.load_kind(acc, accdt_id, 'SHOP', 'SHOP')
    except Exception:
        return {}
    if not snap:
        return {}
    rows = (snap.get('payload') or {}).get('shop') or []
    if not rows:
        return {}
    r = rows[0]
    return {
        'shop_cc_id': str(r.get('shop_cc_id') or '').strip(),
        'shop_biz_no': str(r.get('shop_biz_no') or '').strip(),
        'local_shop_id': str(r.get('shop_id') or '').strip(),
    }


def _find_accdt_candidates(acc_cur, h_id: str, s_id: str, biz_digits: str) -> list:
    """인증 DB 에서 사업자번호가 같은 매장 후보 (분할번호 순). 같은 본사/브랜드를 위로 올린다."""
    acc_cur.execute("""
        SELECT SHOP_ACCDT_ID, SHOP_NM, SHOP_ID, ISNULL(SHOP_ID_SPLIT_NO, 0),
               ISNULL(H_ID, ''), ISNULL(S_ID, ''), ISNULL(LIVE_YN, 'N')
          FROM SHOP WITH(NOLOCK)
         WHERE ISNULL(SHOP_ACCDT_ID, '') <> ''
           AND REPLACE(REPLACE(REPLACE(ISNULL(SHOP_ID, ''), '-', ''), ' ', ''), '.', '') = ?
         ORDER BY SHOP_ID_SPLIT_NO
    """, (biz_digits,))
    out = []
    for r in acc_cur.fetchall():
        same = (str(r[4]).strip() == h_id and str(r[5]).strip() == s_id)
        out.append({
            'accdt_id': str(r[0]).strip(),
            'shop_nm': r[1],
            'biz_no': r[2],
            'split_no': int(r[3] or 0),
            'same_brand': 'Y' if same else 'N',
            'live_yn': r[6],
        })
    out.sort(key=lambda x: (x['same_brand'] != 'Y', x['split_no']))
    return out


def _find_accdt_one(acc_cur, accdt_id: str) -> list:
    """인증 아이디로 매장 1건 (화면에서 직접 고른 경우)"""
    acc_cur.execute("""
        SELECT SHOP_ACCDT_ID, SHOP_NM, SHOP_ID, ISNULL(SHOP_ID_SPLIT_NO, 0),
               ISNULL(H_ID, ''), ISNULL(S_ID, ''), ISNULL(LIVE_YN, 'N')
          FROM SHOP WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID = ?
    """, (accdt_id,))
    r = acc_cur.fetchone()
    if not r:
        return []
    return [{
        'accdt_id': str(r[0]).strip(), 'shop_nm': r[1], 'biz_no': r[2],
        'split_no': int(r[3] or 0), 'same_brand': 'Y', 'live_yn': r[6],
    }]


def fetch_shop_pos_preview(conn: pyodbc.Connection, h_id: str, s_id: str,
                           shop_id: str, accdt_id: str = ''):
    """매장이 올린 POS 목록 + 본사 등록분과의 차이.

    accdt_id 를 주면 그 인증 매장으로 고정, 없으면 사업자번호로 찾는다.
    """
    from shop_cfg.cfg_accdt_db import accdt_conn   # 순환 참조 없음. 무거워서 함수 안에서
    from shop_cfg import cfg_store

    cur = conn.cursor()
    cur.execute("""
        SELECT shop_nm, ISNULL(shop_biz_no, '')
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    if not row:
        raise ValueError("본사에 등록된 매장이 아닙니다.")
    shop_nm = row[0]
    biz_digits = _digits(row[1])

    result = {
        'shop_nm': shop_nm, 'biz_no': row[1],
        'candidates': [], 'accdt_id': '', 'rows': [], 'message': '',
    }
    if not accdt_id and not biz_digits:
        result['message'] = (f"[{shop_nm}] 에 사업자번호가 없어 매장을 찾을 수 없습니다. "
                             "매장 등록에서 사업자번호를 먼저 입력하세요.")
        return result

    acc = accdt_conn()
    try:
        acc_cur = acc.cursor()
        # 후보 목록은 항상 사업자번호로 만든다. 화면에서 하나를 고른 뒤에도 목록이 남아야
        # 다른 매장으로 다시 바꿀 수 있다.
        cands = _find_accdt_candidates(acc_cur, h_id, s_id, biz_digits) if biz_digits else []
        if accdt_id and not any(c['accdt_id'] == accdt_id for c in cands):
            cands = _find_accdt_one(acc_cur, accdt_id) + cands
        if accdt_id and not cands:
            result['message'] = f"인증 아이디 {accdt_id} 를 찾지 못했습니다."
            return result
        if not cands:
            result['message'] = (f"사업자번호 {row[1]} 로 등록된 매장을 찾지 못했습니다. "
                                 "매장이 아직 설정을 올리지 않았거나 사업자번호가 다릅니다.")
            return result

        # 후보마다 매장이 올린 매장코드를 확인한다. 사업자번호가 겹쳐도 이걸로 갈린다.
        for c in cands:
            key = _snapshot_shop_key(acc, c['accdt_id'])
            c['shop_cc_id'] = key.get('shop_cc_id', '')
            if not c['shop_cc_id']:
                c['match_st'] = 'unknown'      # 매장이 아직 설정을 안 올림
            elif c['shop_cc_id'] == shop_id:
                c['match_st'] = 'match'        # 매장코드까지 일치
            else:
                c['match_st'] = 'other'        # 같은 사업자번호의 다른 매장
        cands.sort(key=lambda x: ({'match': 0, 'unknown': 1, 'other': 2}[x['match_st']],
                                  x['same_brand'] != 'Y', x['split_no']))
        result['candidates'] = cands

        exact = [c for c in cands if c['match_st'] == 'match']
        if accdt_id:
            picked = accdt_id
        elif len(exact) == 1:
            picked = exact[0]['accdt_id']       # 매장코드까지 맞는 곳이 하나면 자동 선택
        elif len(cands) == 1 and cands[0]['match_st'] == 'unknown':
            picked = cands[0]['accdt_id']       # 후보가 하나뿐이고 확인할 근거가 없을 때
        else:
            picked = ''
        if not picked:
            result['message'] = ("사업자번호가 같은 매장이 여러 곳입니다. "
                                 "분할번호와 매장코드를 보고 가져올 매장을 고르세요.")
            return result
        result['accdt_id'] = picked
        cur_cand = next((c for c in cands if c['accdt_id'] == picked), {})
        result['match_st'] = cur_cand.get('match_st', 'unknown')
        result['pick_shop_cc_id'] = cur_cand.get('shop_cc_id', '')
        if result['match_st'] == 'other':
            result['message'] = (f"고른 매장의 매장코드가 [{result['pick_shop_cc_id']}] 라 "
                                 f"지금 보고 있는 매장 [{shop_id}] 과 다릅니다. "
                                 "그래도 가져오려면 한 번 더 확인합니다.")
        elif result['match_st'] == 'unknown':
            result['message'] = ("이 매장이 아직 매장 정보를 올리지 않아 매장코드를 확인할 수 없습니다. "
                                 "POS 목록이 맞는지 직접 확인하고 가져오세요.")

        snap = cfg_store.load_kind(acc, picked, 'POS', 'SHOP')
        if not snap:
            result['message'] = ("매장이 올린 POS 정보가 아직 없습니다. "
                                 "매장에서 개점 또는 마감을 한 번 거치면 올라옵니다.")
            return result
        shop_rows = (snap.get('payload') or {}).get('pos') or []
        result['cfg_ver'] = snap.get('CFG_VER')
        result['mod_dt'] = _convert_value(snap.get('MOD_DT') or snap.get('CRET_DT'))
    finally:
        try:
            acc.close()
        except Exception:
            pass

    # 본사 등록분과 비교
    cur.execute("""
        SELECT pos_id, pos_nm, live_yn
          FROM pos WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    hq = {str(r[0]).strip(): (r[1], r[2]) for r in cur.fetchall()}

    out = []
    for r in shop_rows:
        pid = _norm_pos_id(r.get('pos_id'))
        if not pid:
            continue
        cur_hq = hq.get(pid)
        if cur_hq is None:
            state = 'new'
        elif (cur_hq[0] or '') != (r.get('pos_nm') or ''):
            state = 'diff'
        else:
            state = 'same'
        out.append({
            'pos_id': pid,
            'pos_nm': r.get('pos_nm') or '',
            'pos_st': r.get('pos_st') or '',
            'pos_run_st': r.get('pos_run_st') or '',
            'pos_mst_yn': r.get('pos_mst_yn') or '',
            'live_yn': r.get('live_yn') or 'Y',
            'state': state,
            'state_nm': {'new': '신규', 'diff': '변경', 'same': '동일'}[state],
            'hq_pos_nm': cur_hq[0] if cur_hq else '',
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
    from shop_cfg.cfg_accdt_db import accdt_conn
    from shop_cfg import cfg_store

    want = {_norm_pos_id(p) for p in (pos_ids or []) if _norm_pos_id(p)}
    if not want:
        raise ValueError("가져올 POS 를 고르세요.")
    if not accdt_id:
        raise ValueError("가져올 매장을 고르세요.")

    acc = accdt_conn()
    try:
        # 사업자번호가 겹칠 수 있어 매장코드를 다시 확인한다 (화면 값 신뢰 안 함)
        key = _snapshot_shop_key(acc, accdt_id)
        cc = key.get('shop_cc_id', '')
        if cc and cc != shop_id and not force:
            raise ValueError(
                f"고른 매장의 매장코드가 [{cc}] 로 지금 매장 [{shop_id}] 과 다릅니다. "
                "같은 사업자번호의 다른 매장일 수 있습니다.")
        snap = cfg_store.load_kind(acc, accdt_id, 'POS', 'SHOP')
    finally:
        try:
            acc.close()
        except Exception:
            pass
    if not snap:
        raise ValueError("매장이 올린 POS 정보가 없습니다.")
    shop_rows = (snap.get('payload') or {}).get('pos') or []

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
