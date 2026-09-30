"""
프린터상품 등록 - DB 함수
pos_printer_gd 테이블 CRUD + 프린터 드롭다운 + 상품 마스터 조회
+ 매장 프린터 가져오기 (인증 DB 매장본 스냅샷 -> 본사 pos_printer)
"""
import pyodbc
from decimal import Decimal

from master_data.accdt_snapshot_db import load_checked_snapshot_rows, resolve_shop_snapshot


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


def fetch_printer_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """프린터 드롭다운 목록 (d_pos_printer_dddw_list 기반)

    매장의 프린터를 모두 돌려주고 사용 여부·주문서 출력 여부를 함께 준다.
    상품을 추가할 수 있는 건 사용 중인 주문서 프린터뿐이라 화면이 그것만 기본 목록에 올리고,
    나머지는 이미 상품이 걸려 있을 때만 드롭다운에 보여 준다.
    (예전처럼 주문서 프린터만 읽으면, 사용 안 함·주문서 출력 안 함으로 바뀐 프린터의 상품이
     화면에서 통째로 사라진다)
    """
    sql = """
    SELECT PPRT_ID AS pprt_id, PPRT_NM AS pprt_nm, sort_no,
           ISNULL(PPRT_ODR_YN, 'N') AS pprt_odr_yn,
           ISNULL(live_yn, 'Y') AS live_yn
    FROM pos_printer WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
    ORDER BY sort_no, pprt_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_printer_gd_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                          shop_id: str, live_yn: str):
    """프린터상품 목록 조회 (d_pos_printer_gd_cret 기반)"""
    sql = """
    SELECT
        ISNULL(goods.gd_nm, '') AS goods_gd_nm,
        ppg.h_id, ppg.s_id, ppg.shop_id,
        ppg.pprt_id, ppg.ppg_no, ppg.gd_id,
        ppg.stbmr_id, ppg.ppg_gd_nm,
        ppg.live_yn, ppg.if_id, ppg.memo, ppg.info,
        ppg.sort_no,
        ppg.cret_usrid, ppg.cret_dt,
        ppg.mod_usrid, ppg.mod_dt
    FROM pos_printer_gd ppg WITH(NOLOCK)
    LEFT OUTER JOIN goods WITH(NOLOCK)
        ON ppg.h_id = goods.h_id
       AND ppg.s_id = goods.s_id
       AND ppg.shop_id = goods.shop_id
       AND ppg.gd_id = goods.gd_id
    WHERE ppg.h_id = ?
      AND ppg.s_id = ?
      AND ppg.shop_id = ISNULL(?, 'ALL')
      AND ppg.live_yn = CASE ? WHEN 'Y' THEN ppg.live_yn ELSE 'Y' END
    ORDER BY ppg.pprt_id, ppg.ppg_no
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_goods_for_printer(conn: pyodbc.Connection, h_id: str, s_id: str,
                            shop_id: str):
    """상품 마스터 목록 (프린터상품 등록용 좌측 패널)"""
    sql = """
    SELECT
        goods.h_id, goods.s_id, goods.shop_id,
        goods.gd_id, goods.gd_nm, goods.gd_prt_nm,
        goods.gdmr_id,
        goods_minor.gdmj_id,
        goods_major.gdh_id
    FROM goods WITH(NOLOCK)
    LEFT OUTER JOIN goods_minor WITH(NOLOCK)
        ON goods.h_id = goods_minor.h_id
       AND goods.s_id = goods_minor.s_id
       AND goods.shop_id = goods_minor.shop_id
       AND goods.gdmr_id = goods_minor.gdmr_id
    LEFT OUTER JOIN goods_major WITH(NOLOCK)
        ON goods_minor.h_id = goods_major.h_id
       AND goods_minor.s_id = goods_major.s_id
       AND goods_minor.shop_id = goods_major.shop_id
       AND goods_minor.gdmj_id = goods_major.gdmj_id
    WHERE goods.h_id = ?
      AND goods.s_id = ?
      AND goods.shop_id = ISNULL(?, 'ALL')
      AND ISNULL(goods.gd_dp_spc_yn, 'N') = 'N'
      AND goods.live_yn = 'Y'
    ORDER BY goods.gd_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def get_next_ppg_no(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, pprt_id: str):
    """다음 ppg_no 채번"""
    sql = """
    SELECT ISNULL(MAX(ppg_no), 0) + 1 AS next_no
    FROM pos_printer_gd WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pprt_id = ?
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, pprt_id))
    row = cur.fetchone()
    return row[0] if row else 1


def save_printer_gd(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, pprt_id: str, rows: list, username: str):
    """프린터상품 저장 (신규: INSERT, 수정: UPDATE)

    프린터는 행마다 가진 값(pprt_id)을 쓴다. 화면에서 프린터를 '-- 선택 --' 으로 두면
    여러 프린터의 행이 한 번에 올라오고 요청의 pprt_id 는 비어 있다 — 요청 값으로 UPDATE 하면
    어느 행도 걸리지 않는데 저장 건수만 올라가던 결함이 있었다.
    한 건이라도 실패하면 전부 되돌린다.
    """
    cur = conn.cursor()
    saved = 0
    next_no = {}    # 프린터별 다음 ppg_no (신규 행 채번용)

    try:
        for r in rows:
            prt = str(r.get('pprt_id') or pprt_id or '').strip()
            if not prt:
                raise ValueError('프린터가 지정되지 않은 행이 있습니다. 프린터를 고른 뒤 다시 저장하세요.')
            ppg_no = r.get('ppg_no')
            gd_id = str(r.get('gd_id') or '').strip()
            ppg_gd_nm = r.get('ppg_gd_nm', '')
            live_yn = r.get('live_yn', 'Y')
            stbmr_id = r.get('stbmr_id', '')
            if_id = r.get('if_id', '')
            memo = r.get('memo', '')
            info = r.get('info', '')
            sort_no = r.get('sort_no', 0)
            is_new = r.get('_isNew', False)
            if not gd_id:
                raise ValueError('상품이 비어 있는 행이 있습니다. [+ 상품 추가]로 상품을 넣으세요.')

            if is_new or ppg_no is None or ppg_no == 0:
                # 같은 프린터에 같은 상품이 이미 있으면(사용 안 함 포함) 두 줄로 만들지 않는다.
                # 화면은 불러온 행만 보고 걸러서, 사용 중인 것만 조회했을 때 숨은 행을 놓친다.
                cur.execute("""
                    SELECT TOP 1 live_yn FROM pos_printer_gd WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ?
                      AND pprt_id = ? AND gd_id = ?
                """, (h_id, s_id, shop_id, prt, gd_id))
                dup = cur.fetchone()
                if dup:
                    hidden = ' (사용 안 함 상태)' if (dup[0] or 'Y') != 'Y' else ''
                    raise ValueError(
                        f'[{gd_id}] 상품은 프린터 {prt}에 이미 있습니다{hidden}. '
                        '[사용안함 포함]을 체크해 조회한 뒤 그 줄의 사용을 켜세요.')

                if prt not in next_no:
                    next_no[prt] = get_next_ppg_no(conn, h_id, s_id, shop_id, prt)
                cur.execute("""
                    INSERT INTO pos_printer_gd
                        (h_id, s_id, shop_id, pprt_id, ppg_no, gd_id,
                         stbmr_id, ppg_gd_nm, live_yn, if_id, memo, info,
                         sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt)
                    VALUES (?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, ?,
                            ?, ?, GETDATE(), ?, GETDATE())
                """, (h_id, s_id, shop_id, prt, next_no[prt], gd_id,
                      stbmr_id, ppg_gd_nm, live_yn, if_id, memo, info,
                      sort_no, username, username))
                next_no[prt] += 1
            else:
                cur.execute("""
                    UPDATE pos_printer_gd
                    SET gd_id = ?, stbmr_id = ?, ppg_gd_nm = ?,
                        live_yn = ?, if_id = ?, memo = ?, info = ?,
                        sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
                    WHERE h_id = ? AND s_id = ? AND shop_id = ?
                      AND pprt_id = ? AND ppg_no = ?
                """, (gd_id, stbmr_id, ppg_gd_nm,
                      live_yn, if_id, memo, info,
                      sort_no, username,
                      h_id, s_id, shop_id, prt, ppg_no))
                if cur.rowcount == 0:
                    raise ValueError(
                        f'[{gd_id}] 저장할 줄을 찾지 못했습니다. 다른 사람이 지웠을 수 있으니 다시 조회하세요.')
            saved += 1

        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"saved": saved}


def delete_printer_gd(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, rows: list):
    """프린터상품 삭제"""
    cur = conn.cursor()
    deleted = 0

    for r in rows:
        pprt_id = r.get('pprt_id', '')
        ppg_no = r.get('ppg_no', 0)
        if not pprt_id or not ppg_no:
            continue
        cur.execute("""
            DELETE FROM pos_printer_gd
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
              AND pprt_id = ? AND ppg_no = ?
        """, (h_id, s_id, shop_id, pprt_id, ppg_no))
        deleted += 1

    conn.commit()
    return {"deleted": deleted}


# ══════════════════════════════════════════════════════════════════════
# 매장 프린터 가져오기 (인증 DB 매장본 스냅샷 -> 본사 pos_printer)
#
#   프린터상품(pos_printer_gd)은 마스터 수신으로 매장에 내려가는데, 매장은 PPRT_ID 로
#   자기 프린터에 붙인다(CubeStation master_sync.py POS_PRINTER_GD, PK SHOP_ID+PPRT_ID+PPG_NO).
#   그래서 본사 프린터 코드가 매장 실제 프린터 코드와 같아야 매핑이 맞게 동작한다.
#   매장이 올린 프린터 목록을 본사 pos_printer 로 그대로 옮겨 적어 그 기준을 맞춘다.
#
#   본사 pos_printer 자체는 마스터 수신 대상이 아니다(master_sync TABLES 에 없음).
#   그래서 연결 포트·통신 속도까지 옮겨도 매장 설정을 덮지 않는다.
#   매장 찾기·매장코드 확인은 POS 등록 [매장 POS 가져오기] 와 공용 (accdt_snapshot_db).
# ══════════════════════════════════════════════════════════════════════

# 본사 pos_printer 에 옮겨 적을 컬럼 (외부적용/db스키마/POS_PRINTER.sql)
#   매장 로컬에만 있는 PPRT_CALL_NB / PPRT_CALL_COURT_ID / PPRT_SVR_YN / PPRT_REMAIN_QTY
#   는 본사 테이블에 없어 뺀다. 키·등록자 컬럼은 따로 채운다.
PRINTER_COLS = [
    'pprt_nm', 'pos_id', 'prt_id', 'pprt_st',
    'pprt_port_st', 'pprt_port', 'pprt_port_bdt',
    'pprt_csx_yn', 'pprt_driver_nm', 'pprt_driver_psr_nm',
    'pprt_odr_yn', 'pprt_odr_qty', 'pprt_odr_shop_yn', 'pprt_odr_pkg_yn', 'pprt_odr_dlr_yn',
    'pprt_bill_yn', 'pprt_bill_qty', 'pprt_rct_yn', 'pprt_rct_qty', 'pprt_bill_auto_st',
    'pprt_odr_spl_gds_yn', 'pprt_logo_yn',
    'pprt_odr_beep_yn', 'pprt_odr_beep_sec', 'pprt_bill_beep_yn', 'pprt_bill_beep_sec',
    'pprt_gd_cut_yn', 'pprt_gd_spl_cut_yn',
    'pprt_odbc_yn', 'pprt_odbc_nm', 'pprt_odbc_shop_id', 'pprt_odbc_pos_id', 'pprt_odbc_pprt_id',
    'prt_image_tp', 'prt_image',
    'live_yn', 'if_id', 'memo', 'info', 'sort_no',
]

# smallint 컬럼 - 빈 문자열이 들어가면 저장 실패
_PRINTER_INT_COLS = {
    'pprt_port', 'pprt_odr_qty', 'pprt_bill_qty', 'pprt_rct_qty',
    'pprt_odr_beep_sec', 'pprt_bill_beep_sec', 'sort_no',
}


def _printer_value(col: str, v):
    """매장 값 → 본사 저장값. 매장 값을 그대로 옮기되 타입만 맞춘다 (NULL 은 NULL 로)."""
    if col in _PRINTER_INT_COLS:
        return int(v) if v is not None and str(v).strip() != '' else None
    if col == 'live_yn':
        return str(v or 'Y').strip()[:1] or 'Y'       # NOT NULL
    if v is None:
        return None
    return str(v)


def _norm_pprt_id(v) -> str:
    """프린터 코드. 매장이 붙이는 키라 대소문자는 바꾸지 않고 앞뒤 공백만 걷는다."""
    return str(v or '').strip()


def fetch_shop_printer_preview(conn: pyodbc.Connection, h_id: str, s_id: str,
                               shop_id: str, accdt_id: str = ''):
    """매장이 올린 프린터 목록 + 본사 등록분과의 차이.

    accdt_id 를 주면 그 인증 매장으로 고정, 없으면 사업자번호로 찾는다.
    """
    result, shop_rows = resolve_shop_snapshot(conn, h_id, s_id, shop_id, accdt_id,
                                              kind='POS_PRINTER', table='pos_printer',
                                              noun='프린터')
    if shop_rows is None:
        return result

    # 이름만 비교하면 주문서 출력 여부가 바뀐 것을 "동일" 로 놓친다.
    # 프린터상품 등록의 프린터 목록이 사용 여부·주문서 출력으로 걸러지므로 함께 본다.
    cmp_cols = ('pprt_nm', 'pos_id', 'prt_id', 'pprt_odr_yn', 'live_yn')
    cur = conn.cursor()
    cur.execute("""
        SELECT pprt_id, pprt_nm, pos_id, prt_id, pprt_odr_yn, live_yn
          FROM pos_printer WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    hq = {str(r[0]).strip(): dict(zip(cmp_cols, r[1:])) for r in cur.fetchall()}

    def _same(a, b) -> bool:
        return str(a or '').strip() == str(b or '').strip()

    out = []
    for r in shop_rows:
        pid = _norm_pprt_id(r.get('pprt_id'))
        if not pid:
            continue
        cur_hq = hq.get(pid)
        if cur_hq is None:
            state = 'new'
        elif all(_same(cur_hq[c], r.get(c)) for c in cmp_cols):
            state = 'same'
        else:
            state = 'diff'
        out.append({
            'pprt_id': pid,
            'pprt_nm': r.get('pprt_nm') or '',
            'pos_id': r.get('pos_id') or '',
            'prt_id': r.get('prt_id') or '',
            'pprt_odr_yn': r.get('pprt_odr_yn') or 'N',
            'live_yn': r.get('live_yn') or 'Y',
            'state': state,
            'state_nm': {'new': '신규', 'diff': '변경', 'same': '동일'}[state],
            'hq_pprt_nm': (cur_hq or {}).get('pprt_nm') or '',
        })
    out.sort(key=lambda x: x['pprt_id'])
    result['rows'] = out
    if not out:
        result['message'] = "매장이 올린 프린터 목록이 비어 있습니다."
    return result


def import_shop_printer(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        accdt_id: str, pprt_ids: list, username: str,
                        force: bool = False):
    """선택한 프린터를 본사 pos_printer 에 등록/갱신. 값은 화면이 아니라 인증 DB 에서 다시 읽는다.

    본사에만 있는 프린터는 건드리지 않는다(지우지 않는다).
    force=False 이면 매장코드가 다른 매장을 가져오려 할 때 막는다.
    """
    want = {_norm_pprt_id(p) for p in (pprt_ids or []) if _norm_pprt_id(p)}
    if not want:
        raise ValueError("가져올 프린터를 고르세요.")

    # 소속(b_id)은 화면 드롭다운이 아니라 본사 매장에서 읽는다 (드롭다운은 'ALL' 일 수 있다)
    cur = conn.cursor()
    cur.execute("""
        SELECT b_id FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    if not row:
        raise ValueError("본사에 등록된 매장이 아닙니다.")
    b_id = (row[0] or '').strip() or None

    shop_rows = load_checked_snapshot_rows(accdt_id, shop_id, 'POS_PRINTER', 'pos_printer',
                                           '프린터', force)

    cur.execute("""
        SELECT pprt_id FROM pos_printer WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    exists = {str(r[0]).strip() for r in cur.fetchall()}

    ins_cols = ['h_id', 's_id', 'b_id', 'shop_id', 'pprt_id'] + PRINTER_COLS + ['cret_usrid']
    ins_sql = f"""
        INSERT INTO pos_printer ({', '.join(ins_cols)}, cret_dt)
        VALUES ({', '.join(['?'] * len(ins_cols))}, GETDATE())
    """
    upd_sql = f"""
        UPDATE pos_printer
           SET {', '.join(f'{c} = ?' for c in PRINTER_COLS)},
               mod_usrid = ?, mod_dt = GETDATE()
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pprt_id = ?
    """

    inserted = updated = 0
    for r in shop_rows:
        pid = _norm_pprt_id(r.get('pprt_id'))
        if pid not in want:
            continue
        vals = [_printer_value(c, r.get(c)) for c in PRINTER_COLS]
        if pid in exists:
            cur.execute(upd_sql, vals + [username, h_id, s_id, shop_id, pid])
            updated += 1
        else:
            cur.execute(ins_sql, [h_id, s_id, b_id, shop_id, pid] + vals + [username])
            inserted += 1

    conn.commit()
    return {'result': 'ok', 'inserted': inserted, 'updated': updated}
