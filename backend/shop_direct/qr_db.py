"""
shop_direct/qr_db.py — cubeQR 전용 직접 호출 DB 함수

테이블 전광판(CC STABLE 점유 상태) 조회.
  CubeStation 이 테이블이 바뀔 때마다 STABLE 런타임 컬럼을 즉시 올린다
  (CubeStation realtime_trans.notify_table_changed / stable_status_trans, 5분 주기 안전망).
  cubeQR 은 이 값으로 테이블 턴오버·이전 손님 차단·테이블 주문내역 표시를 판단한다.
미결제 매출(BSN_MST/BSN_GD)은 CC 에 없으므로(결제완료만 실시간 전송) 전광판은 STABLE 만 본다.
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


def fetch_table_board(conn: pyodbc.Connection,
                      h_id: str, s_id: str, shop_id: str, stb_id: str = ''):
    """매장 테이블 전광판 — STABLE 점유 런타임 컬럼.

    stb_id 가 비면 매장 전체, 있으면 그 테이블 1건. PK(H_ID, S_ID, SHOP_ID, STB_ID) 범위 조회.
    bsn_dt 는 'YYYYMMDD' 문자열로 준다(cubeQR qr_order.pos_bsn_dt 와 같은 형식).
    """
    sql = """
    SELECT stb_id, stb_nm, stbmr_id, sort_no,
        ISNULL(live_yn, 'Y')        AS live_yn,
        ISNULL(stb_use_yn, 'N')     AS stb_use_yn,
        bsn_dt, bsn_no,
        ISNULL(stb_crg_yn, 'N')     AS stb_crg_yn,
        ISNULL(stb_bsn_amt, 0)      AS stb_bsn_amt,
        ISNULL(stb_vst_cnt, 0)      AS stb_vst_cnt,
        ISNULL(stb_use_pos_nm, '')  AS stb_use_pos_nm,
        stb_odr_fm_tm, stb_odr_to_tm,
        ISNULL(stb_odr_gd_nm, '')     AS stb_odr_gd_nm,
        ISNULL(stb_odr_add_gd_nm, '') AS stb_odr_add_gd_nm
    FROM stable WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND stb_id = CASE ISNULL(?, '') WHEN '' THEN stb_id ELSE ? END
    ORDER BY sort_no, stb_nm, stb_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, stb_id, stb_id))
    columns = [desc[0].lower() for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        d = dict(zip(columns, row))
        bsn_dt = d.get('bsn_dt')
        d['bsn_dt'] = bsn_dt.strftime('%Y%m%d') if hasattr(bsn_dt, 'strftime') else (bsn_dt or '')
        d = {k: _convert_value(v) for k, v in d.items()}
        # 점유 안 된 테이블의 BSN 은 의미 없음 — 비워서 준다(이전 전표 번호가 남아 있을 수 있음)
        if d.get('stb_use_yn') != 'Y':
            d['bsn_dt'] = ''
            d['bsn_no'] = None
        rows.append(d)
    return rows
