"""
선불카드 현황 - DB 함수
화면명: PrepaidCardRtv (기타관리 - 선불카드)
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal


def _row_to_dict(columns, row):
    """행을 딕셔너리로 변환 (datetime → isoformat, Decimal → int/float)"""
    d = {}
    for col, val in zip(columns, row):
        if val is None:
            d[col] = val
        elif hasattr(val, 'isoformat'):
            d[col] = val.isoformat()
        elif isinstance(val, Decimal):
            d[col] = int(val) if val == int(val) else float(val)
        elif isinstance(val, str):
            d[col] = val.strip()
        else:
            d[col] = val
        # live_yn 등 Y/N 문자열 trim
    return d


def _rows_to_list(cur):
    """커서 결과를 딕셔너리 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_row_to_dict(columns, row) for row in rows]


# ─────────────────────────────────────────────
# 탭1: 사용 세부 내역 (d_bsn_mst_etc_rtv)
# ─────────────────────────────────────────────
def fetch_prepaid_usage_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str,
                               inc_orphan: bool = False):
    """선불카드 사용 세부 내역 조회

    inc_orphan=True 면 주문에 연결되지 않은 사용(차감) 건(fetch_prepaid_usage_orphan)을
    같은 날짜·매장 묶음 끝에 끼워 넣는다 (orphan_st 로 구분).
    """
    cur = conn.cursor()
    sql = """
        SELECT bsn_crg.bc_amt       AS bsn_crg_bc_amt,
               bsn_crg.bc_no        AS bsn_crg_bc_no,
               bsn_crg.bc_card_nb   AS bsn_crg_bc_card_nb,
               bsn_crg.bc_apv_nb    AS ppce_no,
               bsn_mst.bsn_dt,
               bsn_mst.bsn_no,
               bsn_mst.stb_id,
               bsn_mst.b_crg_dt,
               bsn_mst.b_st,
               bsn_mst.b_amt,
               bsn_mst.b_ccl_amt,
               bsn_mst.b_gd_dst_amt,
               bsn_mst.b_dst_amt,
               bsn_mst.b_real_amt,
               bsn_mst.b_env_amt,
               bsn_mst.b_svc_crg_amt,
               bsn_mst.b_rcb_amt,
               bsn_mst.b_cash_amt,
               bsn_mst.b_crt_amt,
               bsn_mst.b_vcr_amt,
               bsn_mst.b_tick_amt,
               bsn_mst.b_pnt_amt,
               bsn_mst.b_pnt_bsn_amt,
               bsn_mst.b_oln_amt,
               bsn_mst.b_rcv_amt,
               bsn_mst.b_smh_amt,
               bsn_mst.b_cash_rct_yn,
               bsn_mst.b_cash_rct_amt,
               bsn_mst.b_vst_cnt,
               bsn_mst.b_etc_amt,
               bsn_mst.live_yn,
               ISNULL((SELECT pos_nm
                       FROM pos WITH(NOLOCK)
                       WHERE pos.h_id = shop.h_id
                         AND pos.s_id = shop.s_id
                         AND pos.shop_id = shop.shop_id
                         AND pos.pos_id = b_crg_pos_id), b_crg_pos_id) AS pos_nm,
               shop.shop_nm AS shop_shop_nm,
               shop.sort_no AS shop_sort_no,
               (SELECT memo FROM prepaid_card WITH(NOLOCK)
                WHERE h_id = shop.h_id AND s_id = 'ALL' AND ppc_no = bsn_crg.bc_card_nb) AS pc_nemo,
               (SELECT ppc_mst_tel FROM prepaid_card WITH(NOLOCK)
                WHERE h_id = shop.h_id AND s_id = 'ALL' AND ppc_no = bsn_crg.bc_card_nb) AS ppc_mst_tel
        FROM bsn_mst WITH(NOLOCK)
        JOIN bsn_crg WITH(NOLOCK)
            ON bsn_mst.h_id = bsn_crg.h_id
           AND bsn_mst.s_id = bsn_crg.s_id
           AND bsn_mst.shop_id = bsn_crg.shop_id
           AND bsn_mst.bsn_dt = bsn_crg.bsn_dt
           AND bsn_mst.bsn_no = bsn_crg.bsn_no
        JOIN shop WITH(NOLOCK)
            ON bsn_mst.h_id = shop.h_id
           AND bsn_mst.s_id = shop.s_id
           AND bsn_mst.shop_id = shop.shop_id
        WHERE shop.h_id = ?
          AND shop.s_id = CASE ISNULL(?, '') WHEN '' THEN shop.s_id ELSE ISNULL(?, '') END
          AND shop.shop_id = CASE ? WHEN 'ALL' THEN shop.shop_id ELSE ? END
          AND bsn_mst.bsn_dt BETWEEN ? AND ?
          AND bsn_mst.live_yn = 'Y'
          AND bsn_crg.live_yn = 'Y'
          AND bsn_crg.BC_ST = 'S'
          AND shop.live_yn = 'Y'
        ORDER BY bsn_mst.bsn_dt, shop.sort_no, shop.shop_nm, bsn_mst.bsn_no
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    rows = _rows_to_list(cur)
    if not inc_orphan:
        return rows

    rows += fetch_prepaid_usage_orphan(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    # 위 SQL 정렬(일자 → 매장 순서 → 매장명 → 판매번호)을 유지하고, 미연결 건은 같은 일자·매장 끝에 둔다
    rows.sort(key=lambda r: (
        r.get('bsn_dt') or '',
        r['shop_sort_no'] if r.get('shop_sort_no') is not None else -1,
        r.get('shop_shop_nm') or '',
        1 if r.get('orphan_st') else 0,
        r.get('bsn_no') or 0,
        r.get('b_crg_dt') or '',
    ))
    return rows


def _ppce_key(ppc_no, ppce_no) -> tuple:
    """(카드번호, 사용 순번) 연결 키. 순번은 bsn_crg.bc_apv_nb(문자)·bsn_dst.bd_ba_bsn_no(숫자) 모양이 달라 숫자로 맞춘다."""
    no = str(ppce_no if ppce_no is not None else '').strip()
    try:
        no = str(int(Decimal(no)))
    except Exception:
        pass
    return ((ppc_no or '').strip(), no)


def fetch_prepaid_usage_orphan(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """주문에 연결되지 않은 선불카드 사용(차감) 내역 — 탭1 '주문 미연결 사용 포함' 체크 시.

    POS 결제 창에서 카드를 차감(prepaid_card_entry 사용 행 INSERT)한 뒤 주문이 저장·전송되지 않으면
    차감만 남아 사용 세부 내역(bsn_mst + bsn_crg)에는 나오지 않는다.

    연결 규칙 (PB f_bsn_apv_set_join_prepaid_card_entry · CubeStation common_pay 와 동일):
      · 결제 방식: bsn_crg.BC_ST='S' AND BC_CARD_NB = 카드번호 AND BC_APV_NB = ppce_no
      · 할인 방식(매장 shop_ppc_crg_st='D'): bsn_dst.DST_ID='PPC001' AND MEMO = 카드번호 AND BD_BA_BSN_NO = ppce_no
      서버 사용 행의 bsn_no 는 갱신되지 않아(PB 2023-11 보류, CubeStation 0) 연결에 쓸 수 없다.
    미연결 판정: 사용 행(PPCE_ST<>'S', PB 미승인 d_pptc_entry_rtv_pptc_unreceived 기준) 중
      살아있는 주문(bsn_mst·결제/할인 행 모두 LIVE_YN='Y')이 가리키지 않는 것.
    제외: 취소된 사용(PPCE_CCL_ST C/D — 잔액 원복됨), webCC 잔액 조정 감액(BC_ST='J').
    orphan_st: NONE = 가리키는 주문 없음 / CCL = 가리키는 주문(결제·할인 행)이 취소됨 → bsn_no 에 그 주문번호.

    행마다 상관 서브쿼리를 돌리지 않도록 ① 사용 행 ② 같은 기간·매장의 연결 키를 각각 1회 조회해 Python 에서 대조한다.
    같은 판정의 로컬 DB 버전: CubeStation prepaid_db.find_ghost_uses — 규칙을 바꾸면 함께 확인.
    """
    cur = conn.cursor()
    # ① 사용 행 (탭1 컬럼 이름으로 맞춤)
    cur.execute("""
        SELECT shop.shop_nm   AS shop_shop_nm,
               shop.sort_no   AS shop_sort_no,
               pce.bsn_dt,
               pce.ppc_no     AS bsn_crg_bc_card_nb,
               pce.ppce_no,
               pce.ppce_amt   AS bsn_crg_bc_amt,
               pce.ppce_dt    AS b_crg_dt,
               pce.live_yn,
               ISNULL((SELECT pos_nm
                       FROM pos WITH(NOLOCK)
                       WHERE pos.h_id = shop.h_id
                         AND pos.s_id = shop.s_id
                         AND pos.shop_id = shop.shop_id
                         AND pos.pos_id = pce.cret_usrid), pce.cret_usrid) AS pos_nm,
               pc.memo        AS pc_nemo,
               pc.ppc_mst_tel
        FROM prepaid_card_entry AS pce WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON pce.h_id = shop.h_id
           AND pce.shop_id = shop.shop_id
        LEFT JOIN prepaid_card AS pc WITH(NOLOCK)
            ON pc.h_id = pce.h_id
           AND pc.s_id = 'ALL'
           AND pc.ppc_no = pce.ppc_no
        WHERE pce.h_id = ?
          AND pce.s_id = 'ALL'
          AND shop.s_id = CASE ISNULL(?, '') WHEN '' THEN shop.s_id ELSE ISNULL(?, '') END
          AND pce.shop_id = CASE ? WHEN 'ALL' THEN pce.shop_id ELSE ? END
          AND shop.live_yn = 'Y'
          AND pce.bsn_dt BETWEEN ? AND ?
          AND pce.ppce_st <> 'S'
          AND pce.live_yn = 'Y'
          AND (pce.ppce_ccl_st IS NULL OR pce.ppce_ccl_st NOT IN ('C', 'D'))
          AND (pce.bc_st IS NULL OR pce.bc_st <> 'J')
        ORDER BY pce.bsn_dt, shop.sort_no, shop.shop_nm, pce.ppce_dt
    """, (h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt))
    uses = _rows_to_list(cur)
    if not uses:
        return []

    # ② 같은 기간·매장에서 선불카드 사용을 가리키는 결제·할인 행 (취소 포함, ref_live 로 구분)
    scope = """
          shop.h_id = ?
          AND shop.s_id = CASE ISNULL(?, '') WHEN '' THEN shop.s_id ELSE ISNULL(?, '') END
          AND shop.shop_id = CASE ? WHEN 'ALL' THEN shop.shop_id ELSE ? END
          AND shop.live_yn = 'Y'
          AND bsn_mst.bsn_dt BETWEEN ? AND ?
    """
    cur.execute(f"""
        SELECT bsn_crg.bc_card_nb AS ppc_no,
               bsn_crg.bc_apv_nb  AS ppce_no,
               bsn_mst.bsn_no,
               CASE WHEN bsn_crg.live_yn = 'Y' AND bsn_mst.live_yn = 'Y' THEN 'Y' ELSE 'N' END AS ref_live
        FROM shop WITH(NOLOCK)
        JOIN bsn_mst WITH(NOLOCK)
            ON bsn_mst.h_id = shop.h_id
           AND bsn_mst.s_id = shop.s_id
           AND bsn_mst.shop_id = shop.shop_id
        JOIN bsn_crg WITH(NOLOCK)
            ON bsn_crg.h_id = bsn_mst.h_id
           AND bsn_crg.s_id = bsn_mst.s_id
           AND bsn_crg.shop_id = bsn_mst.shop_id
           AND bsn_crg.bsn_dt = bsn_mst.bsn_dt
           AND bsn_crg.bsn_no = bsn_mst.bsn_no
        WHERE {scope}
          AND bsn_crg.bc_st = 'S'
        UNION ALL
        SELECT bsn_dst.memo,
               CAST(bsn_dst.bd_ba_bsn_no AS VARCHAR(20)),
               bsn_mst.bsn_no,
               CASE WHEN (bsn_dst.live_yn IS NULL OR bsn_dst.live_yn = 'Y') AND bsn_mst.live_yn = 'Y'
                    THEN 'Y' ELSE 'N' END
        FROM shop WITH(NOLOCK)
        JOIN bsn_mst WITH(NOLOCK)
            ON bsn_mst.h_id = shop.h_id
           AND bsn_mst.s_id = shop.s_id
           AND bsn_mst.shop_id = shop.shop_id
        JOIN bsn_dst WITH(NOLOCK)
            ON bsn_dst.h_id = bsn_mst.h_id
           AND bsn_dst.s_id = bsn_mst.s_id
           AND bsn_dst.shop_id = bsn_mst.shop_id
           AND bsn_dst.bsn_dt = bsn_mst.bsn_dt
           AND bsn_dst.bsn_no = bsn_mst.bsn_no
        WHERE {scope}
          AND bsn_dst.dst_id = 'PPC001'
    """, (h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt) * 2)

    refs = {}   # 연결 키 → (살아있는 주문이 가리키는지, 주문번호)
    for ppc_no, ppce_no, bsn_no, ref_live in cur.fetchall():
        key = _ppce_key(ppc_no, ppce_no)
        if ref_live == 'Y' or key not in refs:
            refs[key] = (ref_live == 'Y', bsn_no)

    orphans = []
    for r in uses:
        ref = refs.get(_ppce_key(r['bsn_crg_bc_card_nb'], r['ppce_no']))
        if ref and ref[0]:
            continue   # 살아있는 주문에 연결됨 → 사용 세부 내역에 이미 나옴
        r['ppce_no'] = str(r['ppce_no'])
        r['bsn_no'] = ref[1] if ref else None
        r['orphan_st'] = 'CCL' if ref else 'NONE'
        orphans.append(r)
    return orphans


# ─────────────────────────────────────────────
# 탭2: 충전 세부 내역 (d_prepaid_card_entry_save_rtv)
# ─────────────────────────────────────────────
def fetch_prepaid_entry_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """선불카드 충전 세부 내역 조회"""
    cur = conn.cursor()
    sql = """
        SELECT shop.shop_nm AS shop_shop_nm,
               pce.bsn_dt AS pce_bsn_dt,
               pce.ppc_no AS pce_ppc_no,
               pce.ppce_dt AS pce_ppce_dt,
               pce.ppce_no AS pce_ppce_no,
               pce.ppce_amt AS pce_ppce_amt,
               pce.bc_st AS pce_bc_st,
               pce.ppce_crg_cash_amt AS pce_ppce_crg_cash_amt,
               pce.ppce_crg_card_amt AS pce_ppce_crg_card_amt,
               pce.ppce_crg_oln_amt AS pce_ppce_crg_oln_amt,
               pce.ppce_add_amt AS pce_ppce_add_amt,
               pce.ppce_use_amt AS pce_ppce_use_amt,
               pce.ppce_avb_amt AS pce_ppce_avb_amt,
               pce.live_yn,
               pce.ppce_apv_nb AS pce_ppce_apv_nb,
               pce.memo AS pce_memo,
               (SELECT TOP 1 card_nm FROM card_info WITH(NOLOCK)
                WHERE pce.van_id = card_info.van_id
                  AND pce.acq_id = card_info.isu_id) AS card_nm,
               CASE WHEN ISNULL(ba_no, 0) = 0 THEN 'N' ELSE 'Y' END AS apv,
               CONVERT(VARCHAR(2), pce.ppce_dt, 108) AS apv_tm,
               (SELECT memo FROM prepaid_card WITH(NOLOCK)
                WHERE h_id = shop.h_id AND s_id = 'ALL' AND ppc_no = pce.ppc_no) AS pc_nemo,
               (SELECT ppc_mst_tel FROM prepaid_card WITH(NOLOCK)
                WHERE h_id = shop.h_id AND s_id = 'ALL' AND ppc_no = pce.ppc_no) AS ppc_mst_tel
        FROM prepaid_card_entry AS pce WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON pce.h_id = shop.h_id
           AND pce.shop_id = shop.shop_id
        WHERE pce.h_id = ?
          AND pce.s_id = 'ALL'
          AND shop.s_id = CASE ISNULL(?, '') WHEN '' THEN shop.s_id ELSE ISNULL(?, '') END
          AND pce.shop_id = CASE ? WHEN 'ALL' THEN pce.shop_id ELSE ? END
          AND pce.ppce_st = 'S'
          AND pce.bsn_dt BETWEEN ? AND ?
        ORDER BY pce.live_yn DESC, pce.bsn_dt, pce.ppc_no, pce.ppce_no, shop.shop_nm
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭3: 매장별 합계 (d_prepaid_card_entry_save_sum_rtv)
# ─────────────────────────────────────────────
def fetch_prepaid_entry_sum(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """매장별 선불카드 충전 합계 조회"""
    cur = conn.cursor()
    sql = """
        SELECT PPC.shop_nm AS shop_shop_nm,
               PPC.bsn_dt AS pce_bsn_dt,
               COUNT(PPC.shop_nm) AS ppc_cnt,
               SUM(PPC.ppce_use_amt) AS ppce_use_amt,
               SUM(PPC.ppce_use_mile_amt) AS ppce_use_mile_amt,
               SUM(PPC.ppce_amt) AS pce_ppce_amt,
               SUM(PPC.ppce_crg_cash_amt) AS pce_ppce_crg_cash_amt,
               SUM(PPC.ppce_crg_card_amt) AS pce_ppce_crg_card_amt,
               SUM(PPC.ppce_crg_oln_amt) AS pce_ppce_crg_oln_amt
        FROM (
            SELECT shop.shop_nm,
                   pce.bsn_dt,
                   ISNULL(CASE WHEN pce.ppce_st = 'U' AND ISNULL(pce.if_id, 'P') = 'P'
                               THEN pce.ppce_amt END, 0) AS ppce_use_amt,
                   ISNULL(CASE WHEN pce.ppce_st = 'U' AND ISNULL(pce.if_id, 'P') = 'M'
                               THEN pce.ppce_m_amt END, 0) AS ppce_use_mile_amt,
                   CASE WHEN pce.ppce_st = 'S' THEN pce.ppce_amt END AS ppce_amt,
                   pce.ppce_crg_cash_amt,
                   pce.ppce_crg_card_amt,
                   pce.ppce_crg_oln_amt
            FROM prepaid_card_entry AS pce WITH(NOLOCK)
            JOIN shop WITH(NOLOCK)
                ON pce.h_id = shop.h_id
               AND pce.shop_id = shop.shop_id
            WHERE pce.h_id = ?
              AND pce.s_id = ?
              AND pce.shop_id = CASE ? WHEN 'ALL' THEN pce.shop_id ELSE ? END
              AND pce.bsn_dt BETWEEN ? AND ?
              AND ISNULL(pce.live_yn, 'Y') = 'Y'
              AND (pce.ppce_ccl_st IS NULL OR pce.ppce_ccl_st = '')
        ) AS PPC
        GROUP BY PPC.shop_nm, PPC.bsn_dt
        ORDER BY PPC.shop_nm, PPC.bsn_dt
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭4: 카드 발행 현황 (d_prepaid_card_rtv)
# ─────────────────────────────────────────────
def fetch_prepaid_card_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """선불카드 발행 현황 조회"""
    cur = conn.cursor()
    sql = """
        SELECT shop.shop_nm AS shop_shop_nm,
               PC.h_id,
               PC.s_id,
               PC.b_id,
               PC.shop_id,
               PC.ppc_no AS pc_ppc_no,
               PC.ppc_st AS pc_ppc_st,
               PC.ppc_cret_dt AS pc_ppc_cret_dt,
               PC.ppc_add_amt AS pc_ppc_add_amt,
               PC.ppc_use_amt AS pc_ppc_use_amt,
               PC.ppc_avb_amt AS pc_ppc_avb_amt,
               PC.ppc_avb_dt AS pc_ppc_avb_dt,
               PC.ppc_cret_suser AS pc_ppc_cret_suser,
               PC.ppc_bf_no AS pc_ppc_bf_no,
               PC.live_yn,
               PC.if_id,
               PC.memo AS pc_memo,
               PC.info AS pc_info,
               PC.sort_no,
               PC.cret_usrid,
               PC.cret_dt,
               PC.mod_usrid,
               PC.mod_dt,
               PC.ppc_mst_tel AS pc_ppc_mst_tel,
               PC.ppc_sct_pw AS pc_ppc_sct_pw,
               PC.ppc_m_add_pnt AS pc_ppc_m_add_pnt,
               PC.ppc_m_use_pnt AS pc_ppc_m_use_pnt,
               PC.ppc_m_avb_pnt AS pc_ppc_m_avb_pnt
        FROM prepaid_card AS PC WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON PC.h_id = shop.h_id
           AND PC.shop_id = shop.shop_id
        WHERE PC.h_id = ?
          AND PC.s_id = ?
          AND PC.shop_id = CASE ? WHEN 'ALL' THEN PC.shop_id ELSE ? END
          AND PC.ppc_cret_dt BETWEEN ? AND ?
        ORDER BY PC.ppc_no
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_list(cur)


def save_prepaid_card(conn: pyodbc.Connection, rows: list, username: str):
    """선불카드 live_yn, memo, info 등 저장 (카드 발행 현황 탭)"""
    cur = conn.cursor()
    updated = 0
    for row in rows:
        sql = """
            UPDATE prepaid_card
            SET live_yn = ?,
                memo = ?,
                info = ?,
                mod_usrid = ?,
                mod_dt = GETDATE()
            WHERE h_id = ?
              AND s_id = ?
              AND ppc_no = ?
        """
        cur.execute(sql, (
            row.get('live_yn', 'Y'),
            row.get('pc_memo', ''),
            row.get('pc_info', ''),
            username,
            row['h_id'],
            row['s_id'],
            row['pc_ppc_no'],
        ))
        updated += cur.rowcount
    conn.commit()
    return {"updated": updated}


# ─────────────────────────────────────────────
# 탭5: 매장별 환경 설정 (d_prepaid_shop_cret)
# ─────────────────────────────────────────────
def fetch_prepaid_shop_config(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str, live_yn: str):
    """매장별 선불카드 환경 설정 조회"""
    cur = conn.cursor()
    sql = """
        SELECT (SELECT s_nm FROM subsidiary WITH(NOLOCK)
                WHERE subsidiary.h_id = shop.h_id AND subsidiary.s_id = shop.s_id) AS s_nm,
               (SELECT sort_no FROM subsidiary WITH(NOLOCK)
                WHERE subsidiary.h_id = shop.h_id AND subsidiary.s_id = shop.s_id) AS s_sort_no,
               shop.h_id,
               shop.s_id,
               shop.b_id,
               shop.shop_id,
               shop.shop_nm,
               ISNULL(shop.ppce_oln_use_yn, 'Y') AS ppce_oln_use_yn,
               ISNULL(shop.tml_use_yn, 'Y') AS tml_use_yn,
               ISNULL(shop.ppce_cash_use_yn, 'Y') AS ppce_cash_use_yn,
               shop.mod_usrid,
               shop.mod_dt
        FROM shop WITH(NOLOCK)
        WHERE h_id = CASE ? WHEN 'CC' THEN h_id ELSE ? END
          AND s_id = CASE ISNULL(?, '') WHEN '' THEN s_id ELSE ISNULL(?, '') END
          AND ISNULL(b_id, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(b_id, '') ELSE ISNULL(?, '') END
          AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ISNULL(?, 'ALL') END
          AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
        ORDER BY s_nm, shop.sort_no, shop.shop_nm
    """
    cur.execute(sql, (h_id, h_id, s_id, s_id, b_id, b_id, shop_id, shop_id, live_yn))
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 팝업: 선불카드 세부내역 (d_prepaid_card_entry_rtv_pop)
# 탭4 더블클릭 → 해당 카드의 충전/사용 히스토리
# ─────────────────────────────────────────────
def fetch_prepaid_card_entry_pop(conn: pyodbc.Connection, h_id: str, ppc_no: str, fm_dt: str, to_dt: str):
    """선불카드 세부내역 팝업 조회 (충전/사용 히스토리)"""
    cur = conn.cursor()
    sql = """
        SELECT shop.shop_nm AS shop_shop_nm,
               pce.bsn_dt AS pce_bsn_dt,
               pce.ppc_no AS pce_ppc_no,
               pce.ppce_dt AS pce_ppce_dt,
               pce.ppce_no AS pce_ppce_no,
               CASE WHEN pce.ppce_st = 'S' THEN pce.ppce_amt ELSE 0 END AS ppc_save_amt,
               CASE WHEN pce.ppce_st = 'U' THEN pce.ppce_amt ELSE 0 END AS ppc_use_amt,
               ISNULL(pce.bc_st, '') AS pce_bc_st,
               ISNULL(pce.live_yn, 'Y') AS live_yn,
               ISNULL(pce.ppce_m_add_pnt, 0) AS ppce_m_add_pnt,
               ISNULL(pce.ppce_m_use_pnt, 0) AS ppce_m_use_pnt,
               ISNULL(pce.ppce_m_avb_pnt, 0) AS ppce_m_avb_pnt
        FROM prepaid_card_entry AS pce WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON pce.h_id = shop.h_id
           AND pce.shop_id = shop.shop_id
        WHERE pce.h_id = ?
          AND pce.s_id = 'ALL'
          AND pce.ppc_no = ?
          AND pce.bsn_dt BETWEEN ? AND ?
        ORDER BY pce.bsn_dt, pce.ppc_no, pce.ppce_no, pce.ppce_dt, shop.shop_nm
    """
    cur.execute(sql, (h_id, ppc_no, fm_dt, to_dt))
    return _rows_to_list(cur)


def _to_num(val):
    """문자열/콤마 포함 값을 int/float로 변환 (빈값·None → 0)"""
    if val is None or val == '':
        return 0
    if isinstance(val, (int, float)):
        return val
    try:
        s = str(val).replace(',', '').strip()
        if s == '':
            return 0
        f = float(s)
        return int(f) if f == int(f) else f
    except (ValueError, TypeError):
        return 0


# 저장 배치 커밋 단위. 이 건수마다 commit 하여 단일 거대 트랜잭션을 방지한다.
# (대량 등록 시 504 후에도 부분 저장 보존 · 막판 실패 전체 롤백 방지 · 락/로그 점유 최소화)
# 프론트 청크 전송 단위와 맞춰 둠.
SAVE_BATCH = 1000


def _existing_ppc_nos(cur, h_id: str, card_nos: list) -> set:
    """주어진 카드번호들 중 prepaid_card 에 이미 존재하는 것만 set 으로 반환.

    행별 중복체크 SELECT(요청당 수천 회 왕복 → 504 원인)를 대체.
    IN 절은 파라미터 한도/길이를 고려해 1000개씩 끊어 조회.
    """
    existing = set()
    nos = [n for n in {c for c in card_nos if c}]  # 중복 제거
    for i in range(0, len(nos), 1000):
        chunk = nos[i:i + 1000]
        ph = ','.join('?' * len(chunk))
        cur.execute(
            f"SELECT ppc_no FROM prepaid_card WITH(NOLOCK) "
            f"WHERE h_id = ? AND s_id = 'ALL' AND ppc_no IN ({ph})",
            (h_id, *chunk),
        )
        for r in cur.fetchall():
            existing.add(str(r[0]).strip())
    return existing


# ─────────────────────────────────────────────
# 탭6: 선불카드 신규 등록 (타 POS 일괄 이관 포함)
#   - prepaid_card 에 INSERT (s_id='ALL' 고정), 잔액(add/use/avb) 컬럼 직접 세팅
#   - prepaid_card_entry 에 충전(S) 1행도 함께 생성 (ppce_no=1, 이관 잔액 기록)
#   - ppc_st='' (정상), 마일리지 0
#   - 카드번호 중복 / 매장ID 미존재 행은 스킵하고 errors 로 반환
#   - SAVE_BATCH 마다 커밋 (단일 거대 트랜잭션·504 방지). 프론트는 1000건 청크 전송.
# ─────────────────────────────────────────────
def insert_prepaid_cards(conn: pyodbc.Connection, h_id: str, s_id: str, rows: list, username: str):
    """선불카드 신규 등록. 정상 INSERT 건수와 스킵된 오류 목록 반환."""
    cur = conn.cursor()

    # 1) 브랜드 매장 목록 1회 로드 (행별 SELECT 방지) → {shop_id: b_id}
    cur.execute(
        """
        SELECT shop_id, ISNULL(b_id, '') AS b_id
        FROM shop WITH(NOLOCK)
        WHERE h_id = ?
          AND s_id = CASE ISNULL(?, '') WHEN '' THEN s_id ELSE ISNULL(?, '') END
          AND live_yn = 'Y'
        """,
        (h_id, s_id, s_id),
    )
    shop_map = {str(r[0]).strip(): str(r[1]).strip() for r in cur.fetchall()}

    # 2) 카드번호 중복을 1회 일괄 조회 (행별 SELECT 방지 → 504 원인 제거)
    existing = _existing_ppc_nos(cur, h_id, [str(r.get('ppc_no') or '').strip() for r in rows])
    seen = set()  # 이번 호출(청크) 내부 중복 차단

    inserted = 0
    inserted_nos = []
    errors = []
    in_batch = 0  # 현재 미커밋 배치 행 수 (SAVE_BATCH 마다 commit)
    for i, row in enumerate(rows):
        ln = i + 1
        ppc_no = str(row.get('ppc_no') or '').strip()
        shop_id = str(row.get('shop_id') or '').strip()

        if not ppc_no:
            errors.append(f"{ln}행: 카드번호 누락"); continue
        if not shop_id:
            errors.append(f"{ln}행: 발급매장 누락"); continue
        if shop_id not in shop_map:
            errors.append(f"{ln}행: 매장ID 없음({shop_id})"); continue

        # 카드번호 중복 체크 (DB 기존분 + 이번 호출 내 중복) — 메모리 set 조회
        if ppc_no in existing or ppc_no in seen:
            errors.append(f"{ln}행: 카드번호 중복({ppc_no})"); continue
        seen.add(ppc_no)

        b_id = shop_map[shop_id]
        add_amt = _to_num(row.get('ppc_add_amt'))
        use_amt = _to_num(row.get('ppc_use_amt'))
        avb_raw = row.get('ppc_avb_amt')
        # 가용금액 미입력 시 (충전 - 사용)으로 보정
        avb_amt = _to_num(avb_raw) if avb_raw not in (None, '') else (add_amt - use_amt)
        cret_dt = str(row.get('ppc_cret_dt') or '').strip() or None  # 'YYYY-MM-DD' / None→GETDATE
        live_yn = (str(row.get('live_yn') or 'Y').strip() or 'Y')[:1]

        # ① 카드 마스터 INSERT
        cur.execute(
            """
            INSERT INTO prepaid_card
                (h_id, s_id, b_id, shop_id, ppc_no, ppc_st,
                 ppc_cret_dt, ppc_add_amt, ppc_use_amt, ppc_avb_amt,
                 ppc_cret_suser, live_yn,
                 ppc_m_add_pnt, ppc_m_use_pnt, ppc_m_avb_pnt,
                 sort_no, cret_usrid, cret_dt)
            VALUES
                (?, 'ALL', ?, ?, ?, '',
                 ISNULL(CONVERT(datetime, ?), GETDATE()), ?, ?, ?,
                 ?, ?,
                 0, 0, 0,
                 0, ?, GETDATE())
            """,
            (h_id, b_id, shop_id, ppc_no,
             cret_dt, add_amt, use_amt, avb_amt,
             username, live_yn,
             username),
        )

        # ② 충전이력(prepaid_card_entry) 1행 생성 — 이관 잔액을 '충전(S)' 1건으로 기록
        #    ppce_no=1(신규 카드라 항상 첫 순번), 결제구분 현금(C) 기본 처리,
        #    ppce_amt = 가용금액(avb_amt) — 이관 시점 실제 잔액을 기록,
        #    누적 적립/사용/가용은 마스터 총액과 동일하게 세팅 (마일리지 0)
        cur.execute(
            """
            INSERT INTO prepaid_card_entry
                (h_id, s_id, b_id, shop_id, ppc_no, ppce_no,
                 bsn_dt, ppce_dt, ppce_st, bc_st,
                 ppce_amt, ppce_crg_cash_amt, ppce_crg_card_amt, ppce_crg_oln_amt,
                 ppce_add_amt, ppce_use_amt, ppce_avb_amt,
                 live_yn, memo, ppce_ccl_st,
                 ppce_m_add_pnt, ppce_m_use_pnt, ppce_m_avb_pnt,
                 cret_usrid, cret_dt)
            VALUES
                (?, 'ALL', ?, ?, ?, 1,
                 ISNULL(CONVERT(datetime, ?), GETDATE()), ISNULL(CONVERT(datetime, ?), GETDATE()), 'S', 'C',
                 ?, ?, 0, 0,
                 ?, ?, ?,
                 ?, ?, '',
                 0, 0, 0,
                 ?, GETDATE())
            """,
            (h_id, b_id, shop_id, ppc_no,
             cret_dt, cret_dt,
             avb_amt, add_amt,
             add_amt, use_amt, avb_amt,
             live_yn, '일괄등록(이관)',
             username),
        )

        inserted += cur.rowcount
        inserted_nos.append(ppc_no)
        in_batch += 1
        if in_batch >= SAVE_BATCH:   # 배치 단위 커밋 → 단일 거대 트랜잭션 방지
            conn.commit()
            in_batch = 0

    conn.commit()  # 마지막 배치 잔여분
    return {"inserted": inserted, "inserted_nos": inserted_nos, "errors": errors}


# ─────────────────────────────────────────────
# 탭7: 잔액 조정 (기존 카드 금액 가감)
#   CubeStation backend/prepaid_db.py 의 charge_prepaid(충전) / use_prepaid(사용) 와 동일한 수불 처리:
#     ① 마스터 prepaid_card UPDLOCK 조회 (존재·사용중지·잔액 검증)
#     ② 다음 순번 MAX(ppce_no) + 1
#     ③ prepaid_card_entry INSERT — 증액 ppce_st='S' / 감액 ppce_st='U', 조정 후 누적(add/use/avb) 스냅샷 기록
#     ④ 마스터 누적액 UPDATE — 증액: add·avb 증가 + 유효일(ppc_avb_dt) 5년 연장 / 감액: use 증가·avb 감소
#   결제구분 bc_st='J'(조정) — 현금 C / 카드 D / 온라인 O / 간편 P / 선불결제 S 와 구분. 결제수단 금액 컬럼은 0.
#   (bsn_crg 쪽 'A'=간편결제 코드와 혼동되지 않도록 A 는 쓰지 않는다)
#   요청 행 전체를 단일 트랜잭션으로 처리 — 한 건이라도 실패하면 전부 롤백.
#   (카드 간 이관 = 감액 행 + 증액 행을 한 번에 저장하므로 부분 반영되면 안 됨)
# ─────────────────────────────────────────────
ADJ_BC_ST = 'J'   # prepaid_card_entry.bc_st 조정 코드

# 한 번에 조정 가능한 최대 행수. 전체를 단일 트랜잭션으로 처리하므로(이관 부분반영 방지)
# 행수가 곧 트랜잭션이 잡는 행 잠금 수가 된다. 잠금 승격(lock escalation) 을 피하려고 상한을 둔다.
ADJ_MAX_ROWS = 1000

_CARD_INFO_COLS = """
        SELECT PC.ppc_no,
               ISNULL(PC.shop_id, '')    AS shop_id,
               ISNULL((SELECT TOP 1 shop_nm FROM shop WITH(NOLOCK)
                       WHERE shop.h_id = PC.h_id AND shop.shop_id = PC.shop_id), '') AS shop_nm,
               ISNULL(PC.ppc_add_amt, 0) AS ppc_add_amt,
               ISNULL(PC.ppc_use_amt, 0) AS ppc_use_amt,
               ISNULL(PC.ppc_avb_amt, 0) AS ppc_avb_amt,
               ISNULL(PC.live_yn, 'Y')   AS live_yn,
               ISNULL(PC.ppc_st, '')     AS ppc_st,
               PC.ppc_avb_dt
        FROM prepaid_card AS PC WITH(NOLOCK)
        WHERE PC.h_id = ?
          AND PC.s_id = 'ALL'
"""


def fetch_prepaid_card_info(conn: pyodbc.Connection, h_id: str, ppc_no: str):
    """잔액 조정용 카드 단건 조회 — 마스터 누적액/가용잔액/상태. 없으면 None."""
    cur = conn.cursor()
    cur.execute(_CARD_INFO_COLS + "          AND PC.ppc_no = ?", (h_id, ppc_no))
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    return _row_to_dict(columns, row) if row else None


def fetch_prepaid_cards_info(conn: pyodbc.Connection, h_id: str, ppc_nos: list):
    """카드 여러 건 잔액 일괄 조회 — 엑셀 업로드/전체 재조회용.

    행별 단건 API 왕복(수백 회)을 대체. IN 절은 파라미터 한도를 고려해 500개씩 끊는다.
    존재하지 않는 카드번호는 결과에서 빠지므로 호출측이 '미등록'으로 판단한다.
    """
    nos = []
    seen = set()
    for n in (ppc_nos or []):
        s = str(n or '').strip()
        if s and s not in seen:
            seen.add(s); nos.append(s)
    if not nos:
        return []
    cur = conn.cursor()
    out = []
    for i in range(0, len(nos), 500):
        chunk = nos[i:i + 500]
        ph = ','.join('?' * len(chunk))
        cur.execute(_CARD_INFO_COLS + f"          AND PC.ppc_no IN ({ph})", (h_id, *chunk))
        columns = [desc[0] for desc in cur.description]
        out.extend(_row_to_dict(columns, r) for r in cur.fetchall())
    return out


def adjust_prepaid_cards(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str, rows: list, username: str):
    """선불카드 잔액 조정 (증액/감액). 전체 성공 시에만 커밋, 하나라도 실패하면 전부 롤백.

    rows: [{shop_id, ppc_no, adj_amt(+증액 / -감액), memo}]
    bsn_dt: 조정 영업일 'YYYY-MM-DD' (빈값이면 오늘)
    반환: {adjusted, results:[{ppc_no, ppce_no, adj_amt, avb_before, avb_after}], errors:[str]}
    """
    cur = conn.cursor()
    errors = []
    results = []
    bsn_dt = (str(bsn_dt or '').strip() or None)

    if len(rows) > ADJ_MAX_ROWS:
        return {"adjusted": 0, "results": [], "errors": [
            f"한 번에 조정할 수 있는 건수는 최대 {ADJ_MAX_ROWS:,}건입니다. "
            f"(요청 {len(rows):,}건) 파일을 나눠서 저장하세요."
        ]}

    # 0) 입력 검증 (DB 쓰기 전) — 브랜드 매장 목록 1회 로드 {shop_id: b_id}
    cur.execute(
        """
        SELECT shop_id, ISNULL(b_id, '') AS b_id
        FROM shop WITH(NOLOCK)
        WHERE h_id = ?
          AND s_id = CASE ISNULL(?, '') WHEN '' THEN s_id ELSE ISNULL(?, '') END
          AND live_yn = 'Y'
        """,
        (h_id, s_id, s_id),
    )
    shop_map = {str(r[0]).strip(): str(r[1]).strip() for r in cur.fetchall()}

    items = []
    for i, row in enumerate(rows):
        ln = i + 1
        ppc_no = str(row.get('ppc_no') or '').strip()
        shop_id = str(row.get('shop_id') or '').strip()
        memo = str(row.get('memo') or '').strip()
        adj = _to_num(row.get('adj_amt'))
        if not ppc_no:
            errors.append(f"{ln}행: 카드번호 누락"); continue
        if not shop_id:
            errors.append(f"{ln}행: 처리매장 누락({ppc_no})"); continue
        if shop_id not in shop_map:
            errors.append(f"{ln}행: 매장ID 없음({shop_id})"); continue
        if adj == 0:
            errors.append(f"{ln}행: 조정금액이 0 입니다({ppc_no})"); continue
        if not memo:
            errors.append(f"{ln}행: 조정사유 누락({ppc_no})"); continue
        items.append((ln, ppc_no, shop_id, shop_map[shop_id], adj, memo[:200]))
    if errors:
        return {"adjusted": 0, "results": [], "errors": errors}

    # 0-2) 사전 검증 (쓰기 전) — 카드 마스터를 일괄 조회(NOLOCK)해 카드별 잔액을 시뮬레이션한다.
    #      실제 검증은 아래 트랜잭션 안에서 UPDLOCK 으로 다시 하지만, 여기서 미리 걸러야
    #      수백 행을 쓰다가 마지막에 전부 롤백하는 긴 트랜잭션을 피할 수 있다.
    #      같은 카드가 여러 행에 나오면 입력 순서대로 잔액을 누적해 감액 가능 여부를 판정.
    info = {c['ppc_no']: c for c in fetch_prepaid_cards_info(conn, h_id, [it[1] for it in items])}
    sim = {}
    for ln, ppc_no, shop_id, b_id, adj, memo in items:
        card = info.get(ppc_no)
        if not card:
            errors.append(f"{ln}행: 등록되지 않은 카드({ppc_no})"); continue
        if str(card.get('live_yn') or 'Y').strip().upper() == 'N':
            errors.append(f"{ln}행: 사용중지된 카드({ppc_no})"); continue
        bal = sim.get(ppc_no, _to_num(card.get('ppc_avb_amt')))
        if bal + adj < 0:
            errors.append(f"{ln}행: 가용잔액 부족({ppc_no}) 잔액 {int(bal):,}원 < 감액 {int(-adj):,}원"); continue
        sim[ppc_no] = bal + adj
    if errors:
        return {"adjusted": 0, "results": [], "errors": errors}

    try:
        for ln, ppc_no, shop_id, b_id, adj, memo in items:
            # ① 마스터 잠금 조회 — UPDATE 대상 행의 정합 읽기이므로 NOLOCK 대신 UPDLOCK (CubeStation use/charge 동일)
            cur.execute(
                """
                SELECT ISNULL(ppc_add_amt, 0), ISNULL(ppc_use_amt, 0), ISNULL(ppc_avb_amt, 0), ISNULL(live_yn, 'Y')
                FROM prepaid_card WITH(UPDLOCK, ROWLOCK)
                WHERE h_id = ? AND s_id = 'ALL' AND ppc_no = ?
                """,
                (h_id, ppc_no),
            )
            m = cur.fetchone()
            if not m:
                errors.append(f"{ln}행: 등록되지 않은 카드({ppc_no})"); continue
            add_amt, use_amt, avb = _to_num(m[0]), _to_num(m[1]), _to_num(m[2])
            live = str(m[3] or 'Y').strip().upper()
            if live == 'N':
                errors.append(f"{ln}행: 사용중지된 카드({ppc_no})"); continue
            if adj < 0 and avb + adj < 0:
                errors.append(f"{ln}행: 가용잔액 부족({ppc_no}) 잔액 {int(avb):,}원 < 감액 {int(-adj):,}원"); continue

            # ② 다음 순번
            cur.execute(
                """
                SELECT ISNULL(MAX(ppce_no), 0) + 1
                FROM prepaid_card_entry WITH(UPDLOCK)
                WHERE h_id = ? AND s_id = 'ALL' AND ppc_no = ?
                """,
                (h_id, ppc_no),
            )
            next_no = int(cur.fetchone()[0])

            if adj > 0:   # 증액 = 충전(S) 패턴
                ppce_st, amt = 'S', adj
                new_add, new_use, new_avb = add_amt + amt, use_amt, avb + amt
            else:         # 감액 = 사용(U) 패턴
                ppce_st, amt = 'U', -adj
                new_add, new_use, new_avb = add_amt, use_amt + amt, avb - amt

            # ③ 수불 내역 INSERT — 누적(add/use/avb)은 조정 후 스냅샷. 결제 없음 → 결제수단 금액·결제금액(ppce_crg_amt) 0
            cur.execute(
                """
                INSERT INTO prepaid_card_entry
                    (h_id, s_id, b_id, shop_id, ppc_no, ppce_no,
                     ppce_st, ppce_amt, ppce_crg_amt,
                     ppce_dt, bsn_dt, bsn_no, bc_no, bc_st,
                     ppce_crg_cash_amt, ppce_crg_card_amt, ppce_crg_oln_amt, ppce_crg_paypro_amt,
                     ppce_cash_rct_yn, ppce_apv_nb, ba_no,
                     ppce_add_amt, ppce_use_amt, ppce_avb_amt,
                     ppce_m_add_pnt, ppce_m_use_pnt, ppce_m_avb_pnt,
                     live_yn, ppce_ccl_st, memo,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES
                    (?, 'ALL', ?, ?, ?, ?,
                     ?, ?, 0,
                     GETDATE(), ISNULL(CONVERT(datetime, ?), CONVERT(date, GETDATE())), 0, 0, ?,
                     0, 0, 0, 0,
                     'N', '', 0,
                     ?, ?, ?,
                     0, 0, 0,
                     'Y', '', ?,
                     ?, GETDATE(), ?, GETDATE())
                """,
                (h_id, b_id, shop_id, ppc_no, next_no,
                 ppce_st, amt,
                 bsn_dt, ADJ_BC_ST,
                 new_add, new_use, new_avb,
                 memo,
                 username, username),
            )

            # ④ 마스터 누적액 UPDATE
            if ppce_st == 'S':
                cur.execute(
                    """
                    UPDATE prepaid_card
                    SET ppc_add_amt = ?, ppc_avb_amt = ?,
                        ppc_avb_dt = DATEADD(year, 5, GETDATE()),
                        mod_usrid = ?, mod_dt = GETDATE()
                    WHERE h_id = ? AND s_id = 'ALL' AND ppc_no = ?
                    """,
                    (new_add, new_avb, username, h_id, ppc_no),
                )
            else:
                cur.execute(
                    """
                    UPDATE prepaid_card
                    SET ppc_use_amt = ?, ppc_avb_amt = ?,
                        mod_usrid = ?, mod_dt = GETDATE()
                    WHERE h_id = ? AND s_id = 'ALL' AND ppc_no = ?
                    """,
                    (new_use, new_avb, username, h_id, ppc_no),
                )

            results.append({
                "ppc_no": ppc_no, "ppce_no": next_no, "adj_amt": adj,
                "avb_before": avb, "avb_after": new_avb,
            })

        if errors:
            conn.rollback()
            return {"adjusted": 0, "results": [], "errors": errors}
        conn.commit()
        return {"adjusted": len(results), "results": results, "errors": []}
    except Exception:
        conn.rollback()
        raise


def save_prepaid_shop_config(conn: pyodbc.Connection, rows: list, username: str):
    """매장별 선불카드 환경 설정 저장"""
    cur = conn.cursor()
    updated = 0
    for row in rows:
        sql = """
            UPDATE shop
            SET ppce_oln_use_yn = ?,
                tml_use_yn = ?,
                ppce_cash_use_yn = ?,
                mod_usrid = ?,
                mod_dt = GETDATE()
            WHERE h_id = ?
              AND s_id = ?
              AND shop_id = ?
        """
        cur.execute(sql, (
            row.get('ppce_oln_use_yn', 'Y'),
            row.get('tml_use_yn', 'Y'),
            row.get('ppce_cash_use_yn', 'Y'),
            username,
            row['h_id'],
            row['s_id'],
            row['shop_id'],
        ))
        updated += cur.rowcount
    conn.commit()
    return {"updated": updated}
