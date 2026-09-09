"""
customer_coupon_db.py  –  고객 쿠폰 DB 함수 (PB w_discount_coupon_cret 포팅)

쿠폰 마스터 = discount 테이블 행(마커 dstmr_id='_DCPN', dst_otd_st='C', dst_dp_yn='N', shop_id='ALL').
고객 발행   = discount_coupon 테이블(PK: h_id,s_id,shop_id,dst_id,cs_id,dstc_no).
            cs_nm/cs_mst_tel 은 저장하지 않고 customer 조인으로 표시(원본 SRD와 동일).
사용추적    = bsn_use_yn/bsn_use_dt/bsn_shop_id/bsn_no (POS가 갱신, webcc는 조회만).

기존 POS 상환 호환을 위해 PB와 동일 스키마 사용(새 테이블 금지).
INSERT/UPDATE 는 백엔드 API 정상 경로(=애플리케이션 정상 데이터 경로).
"""

import pyodbc
import random
from datetime import datetime, date
from crm._crm_common import conv, rows_to_dicts

# 쿠폰 마스터 식별 마커 (PB 하드코딩)
DCPN_MARKER = '_DCPN'
# _DCPN 상위 분류(discount_minor) 명칭 — 최초 쿠폰 등록 시 자동 시드
DCPN_MINOR_NM = '자동생성쿠폰'


# ────────────────── 쿠폰 마스터 ──────────────────

def fetch_coupon_masters(conn: pyodbc.Connection, h_id: str, s_id: str,
                         use_yn: str = 'ALL', fm_dt: str = '', to_dt: str = '') -> list:
    """
    쿠폰 마스터 목록(discount, _DCPN) + 발급/사용 건수.
    use_yn: 'ALL'=전체 / 'Y'=사용 / 'N'=미사용 (PB rb_1/2/3)
    fm_dt~to_dt: 지정 시 쿠폰 유효기간이 해당 구간과 겹치는 것만 (PB uo_date + cbx_1)
    """
    where = ["d.h_id = ?", "d.s_id = ?", "d.shop_id = 'ALL'", "ISNULL(d.dstmr_id,'') = ?"]
    params = [h_id, s_id, DCPN_MARKER]
    if use_yn == 'Y':
        where.append("ISNULL(d.live_yn,'Y') = 'Y'")
    elif use_yn == 'N':
        where.append("ISNULL(d.live_yn,'Y') = 'N'")
    if fm_dt and to_dt:
        where.append("d.dst_fm_dt <= ? AND d.dst_to_dt >= ?")
        params += [to_dt, fm_dt]

    sql = f"""
    SELECT
        d.dst_id, d.dst_nm,
        ISNULL(d.dst_st, 'C')        AS dst_st,
        ISNULL(d.dst_amt, 0)         AS dst_amt,
        ISNULL(d.dst_per, 0)         AS dst_per,
        ISNULL(d.dst_min_amt, 0)     AS dst_min_amt,
        ISNULL(d.dst_max_amt, 0)     AS dst_max_amt,
        CONVERT(VARCHAR(10), d.dst_fm_dt, 23) AS dst_fm_dt,
        CONVERT(VARCHAR(10), d.dst_to_dt, 23) AS dst_to_dt,
        ISNULL(d.dst_fm_tm, '0000')  AS dst_fm_tm,
        ISNULL(d.dst_to_tm, '2359')  AS dst_to_tm,
        ISNULL(d.dst_mon_yn,'Y') AS dst_mon_yn, ISNULL(d.dst_tue_yn,'Y') AS dst_tue_yn,
        ISNULL(d.dst_wed_yn,'Y') AS dst_wed_yn, ISNULL(d.dst_thu_yn,'Y') AS dst_thu_yn,
        ISNULL(d.dst_fri_yn,'Y') AS dst_fri_yn, ISNULL(d.dst_sat_yn,'Y') AS dst_sat_yn,
        ISNULL(d.dst_sun_yn,'Y') AS dst_sun_yn, ISNULL(d.dst_hday_yn,'Y') AS dst_hday_yn,
        ISNULL(d.live_yn, 'Y')       AS live_yn,
        ISNULL(d.memo, '')           AS memo,
        (SELECT COUNT(*) FROM discount_coupon dc WITH(NOLOCK)
          WHERE dc.h_id=d.h_id AND dc.s_id=d.s_id AND dc.shop_id=d.shop_id
            AND dc.dst_id=d.dst_id AND ISNULL(dc.live_yn,'Y')='Y') AS issued_cnt,
        (SELECT COUNT(*) FROM discount_coupon dc WITH(NOLOCK)
          WHERE dc.h_id=d.h_id AND dc.s_id=d.s_id AND dc.shop_id=d.shop_id
            AND dc.dst_id=d.dst_id AND ISNULL(dc.live_yn,'Y')='Y'
            AND dc.bsn_use_yn='Y') AS used_cnt
    FROM discount d WITH(NOLOCK)
    WHERE {' AND '.join(where)}
    ORDER BY d.dst_to_dt DESC, d.dst_id DESC
    """
    cur = conn.cursor()
    cur.execute(sql, params)
    return rows_to_dicts(cur)


# ────────────────── 적용 매장 (discount_shop) ──────────────────
# PB tabpage_1 의 dw_1_shop(매장 목록) + dw_dst_shop(discount_shop) 를 대체.
# 쿠폰(shop_id='ALL')이 어느 매장에서 사용 가능한지 매핑. POS 가 이 테이블을 참조.
# 프로모션(promotion_shop)과 동일한 방식으로 처리한다.

def fetch_coupon_shop_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                           b_id: str = '') -> list:
    """적용 매장 선택 패널용 매장 목록(shop, live_yn='Y'). PB dw_1_shop.ue_retrieve."""
    sql = """
        SELECT shop.shop_id, shop.shop_nm,
               ISNULL(shop.sort_no, 888) AS sort_no
        FROM shop WITH(NOLOCK)
        WHERE shop.h_id = ? AND shop.s_id = ? AND shop.live_yn = 'Y'
    """
    params = [h_id, s_id]
    if b_id:
        sql += " AND shop.b_id = ?"
        params.append(b_id)
    sql += " ORDER BY ISNULL(shop.sort_no, 888), shop.shop_nm"
    cur = conn.cursor()
    cur.execute(sql, params)
    return rows_to_dicts(cur)


def fetch_coupon_shop_map(conn: pyodbc.Connection, h_id: str, s_id: str) -> list:
    """쿠폰-매장 매핑(discount_shop, live_yn='Y') 전체. 프론트에서 dst_id별로 그룹핑."""
    cur = conn.cursor()
    cur.execute("""
        SELECT dst_id, shop_id
        FROM discount_shop WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND ISNULL(live_yn, 'N') = 'Y'
    """, h_id, s_id)
    return rows_to_dicts(cur)


def _sync_coupon_shops(cur, h_id: str, s_id: str, dst_id: str,
                       shop_ids: list, username: str):
    """discount_shop 동기화: 기존 삭제 후 체크된 매장만 재삽입(live_yn='Y').

    PB ue_check / ue_shop_check + dw_dst_shop.Update() 를 대체.
    프로모션 포팅(promotion_shop)과 동일한 DELETE→INSERT 방식.
    dsts_nm/sort_no/memo 는 PB ue_check 와 동일하게 비워 둔다(표시용).
    """
    cur.execute(
        "DELETE FROM discount_shop WHERE h_id=? AND s_id=? AND dst_id=?",
        h_id, s_id, dst_id)
    # PB ue_check/ue_dw_validation 이 실제로 채우는 컬럼만 INSERT (운영 검증된 컬럼).
    # dsts_nm/sort_no/memo/mod_usrid/mod_dt 는 PB 도 신규행에 넣지 않음 → NULL 유지.
    for shop_id in (shop_ids or []):
        shop_id = (str(shop_id) or '').strip()
        if not shop_id or shop_id == 'ALL':
            continue
        try:
            cur.execute("""
                INSERT INTO discount_shop
                    (h_id, s_id, shop_id, dst_id, live_yn, cret_usrid, cret_dt)
                VALUES (?, ?, ?, ?, 'Y', ?, GETDATE())
            """, h_id, s_id, shop_id, dst_id, username)
        except Exception as e:
            raise Exception(f'[discount_shop 적용매장 저장 shop_id={shop_id}] {e}') from e


def _next_coupon_id(conn: pyodbc.Connection, h_id: str, s_id: str) -> str:
    """쿠폰 마스터 채번: 'R'+4자리 (shop_id='ALL' 범위 MAX+1)."""
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(dst_id), 'R0000')
        FROM discount WITH(NOLOCK)
        WHERE h_id=? AND s_id=? AND shop_id='ALL'
          AND LEFT(dst_id,1)='R' AND LEN(dst_id)=5
    """, h_id, s_id)
    row = cur.fetchone()
    last = row[0] if row and row[0] else 'R0000'
    try:
        n = int(last[1:]) + 1
    except (ValueError, TypeError):
        n = 1
    if n > 9999:
        raise ValueError('쿠폰 ID가 R9999를 초과했습니다.')
    return f'R{n:04d}'


def _ensure_dcpn_minor(cur, h_id: str, s_id: str, username: str):
    """최초 고객 쿠폰 등록 시 상위 분류(discount_minor, dstmr_id='_DCPN') 1건 시드.

    쿠폰 마스터(discount)는 dstmr_id='_DCPN' 로 저장되는데 그 상위 분류가 없으면
    분류 조회/POS 매핑이 비게 된다. 없을 때만 1회 INSERT(멱등). shop_id='ALL' 스코프.
    memo/mod_usrid/mod_dt/b_id/if_id/info 는 미지정(NULL) — 운영 표준 행과 동일.
    sort_no 는 기존 분류 뒤에 배치(MAX+1).
    """
    cur.execute("""
        SELECT 1 FROM discount_minor WITH(NOLOCK)
        WHERE h_id=? AND s_id=? AND shop_id='ALL' AND dstmr_id=?
    """, h_id, s_id, DCPN_MARKER)
    if cur.fetchone() is not None:
        return  # 이미 존재 → 시드 생략

    cur.execute("""
        SELECT ISNULL(MAX(sort_no), 0) + 1 FROM discount_minor WITH(NOLOCK)
        WHERE h_id=? AND s_id=? AND shop_id='ALL'
    """, h_id, s_id)
    row = cur.fetchone()
    sort_no = int(row[0]) if row and row[0] is not None else 1

    try:
        cur.execute("""
            INSERT INTO discount_minor
                (h_id, s_id, shop_id, dstmr_id, dstmr_nm, live_yn, sort_no,
                 cret_usrid, cret_dt)
            VALUES (?, ?, 'ALL', ?, ?, 'Y', ?, ?, ?)
        """, h_id, s_id, DCPN_MARKER, DCPN_MINOR_NM, sort_no, username, datetime.now())
    except Exception as e:
        raise Exception(f'[discount_minor 분류 시드] {e}') from e


def save_coupon_master(conn: pyodbc.Connection, rows: list, username: str,
                       h_id: str, s_id: str) -> dict:
    """쿠폰 마스터 저장(discount). 마커/기본값 고정. _is_new INSERT, 그 외 UPDATE."""
    now = datetime.now()
    cur = conn.cursor()
    saved = 0
    new_ids = []

    # 최초 쿠폰 등록 시 상위 분류(_DCPN) 시드 — 신규 INSERT 전에 보장(멱등)
    if any(bool(r.get('_is_new')) and not r.get('_shop_only') for r in rows):
        _ensure_dcpn_minor(cur, h_id, s_id, username)

    for r in rows:
        # 매장 매핑만 변경된 행: 마스터는 건드리지 않고 discount_shop 만 동기화
        if r.get('_shop_only'):
            dst_id = (r.get('dst_id') or '').strip()
            if dst_id and dst_id != '(신규)' and isinstance(r.get('_shops'), list):
                _sync_coupon_shops(cur, h_id, s_id, dst_id, r['_shops'], username)
            continue

        is_new = bool(r.get('_is_new'))
        dst_nm = (r.get('dst_nm') or '').strip()
        if not dst_nm:
            conn.rollback()
            raise ValueError('쿠폰명을 입력하세요.')
        dst_st = r.get('dst_st', 'C')   # C=금액, R=율
        common = (
            dst_nm, dst_nm,                       # dst_nm, dst_prt_nm
            DCPN_MARKER,                          # dstmr_id
            'Y',                                  # dst_ext_yn (할인)
            dst_st,
            r.get('dst_per') or 0,
            r.get('dst_amt') or 0,
            'N', 0, 'N',                          # dst_trd_st, dst_trd_amt, dst_qty_yn
            r.get('dst_apl_amt_st', 'R'),
            r.get('dst_min_amt') or 0,
            r.get('dst_max_amt') or 0,
            'N', 'N', 'N',                        # dst_pps_yn, dst_dp_yn(N=POS메뉴 미표시), dst_auto_yn
            'N',                                  # dst_gd_st (전체상품)
            'C',                                  # dst_otd_st (고객쿠폰)
            'Y', 'Y', 'N',                        # dst_ovp_yn, dst_mt_yn, dst_bs_st
            r.get('dst_fm_dt') or '2000-01-01',
            r.get('dst_to_dt') or '2099-01-01',
            r.get('dst_fm_tm') or '0000',
            r.get('dst_to_tm') or '2359',
            'Y',                                  # dst_wkd_yn
            r.get('dst_mon_yn', 'Y'), r.get('dst_tue_yn', 'Y'),
            r.get('dst_wed_yn', 'Y'), r.get('dst_thu_yn', 'Y'),
            r.get('dst_fri_yn', 'Y'), r.get('dst_sat_yn', 'Y'),
            r.get('dst_sun_yn', 'Y'), r.get('dst_hday_yn', 'Y'),
            r.get('live_yn', 'Y'),
            '', r.get('memo', ''), '',            # if_id, memo, info
            r.get('sort_no') or 0,
        )
        if is_new:
            # 사용자가 ID를 입력했으면 사용, 비었거나 '(신규)'면 자동 채번
            dst_id = (r.get('dst_id') or '').strip()
            if not dst_id or dst_id == '(신규)':
                dst_id = _next_coupon_id(conn, h_id, s_id)
            else:
                if len(dst_id) > 10:
                    conn.rollback()
                    raise ValueError(f'쿠폰 ID는 10자 이하여야 합니다: {dst_id}')
                cur.execute("""
                    SELECT 1 FROM discount WITH(NOLOCK)
                    WHERE h_id=? AND s_id=? AND shop_id='ALL' AND dst_id=?
                """, h_id, s_id, dst_id)
                if cur.fetchone() is not None:
                    conn.rollback()
                    raise ValueError(f'이미 존재하는 쿠폰 ID입니다: {dst_id}')
            try:
                cur.execute("""
                INSERT INTO discount (
                    h_id, s_id, shop_id, dst_id, dst_nm, dst_prt_nm, dstmr_id,
                    dst_ext_yn, dst_st, dst_per, dst_amt,
                    dst_trd_st, dst_trd_amt, dst_qty_yn,
                    dst_apl_amt_st, dst_min_amt, dst_max_amt,
                    dst_pps_yn, dst_dp_yn, dst_auto_yn,
                    dst_gd_st, dst_otd_st, dst_ovp_yn, dst_mt_yn, dst_bs_st,
                    dst_fm_dt, dst_to_dt, dst_fm_tm, dst_to_tm,
                    dst_wkd_yn, dst_mon_yn, dst_tue_yn, dst_wed_yn,
                    dst_thu_yn, dst_fri_yn, dst_sat_yn, dst_sun_yn, dst_hday_yn,
                    live_yn, dst_sys_yn, if_id, memo, info, sort_no,
                    cret_usrid, cret_dt
                ) VALUES (?,?,'ALL',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'N',?,?,?,?,?,?)
                """, (h_id, s_id, dst_id) + common + (username, now))
            except Exception as e:
                raise Exception(f'[discount 마스터 INSERT dst_id={dst_id}] {e}') from e
            new_ids.append(dst_id)
        else:
            dst_id = (r.get('dst_id') or '').strip()
            if not dst_id:
                continue
            cur.execute("""
            UPDATE discount SET
                dst_nm=?, dst_prt_nm=?, dstmr_id=?,
                dst_ext_yn=?, dst_st=?, dst_per=?, dst_amt=?,
                dst_trd_st=?, dst_trd_amt=?, dst_qty_yn=?,
                dst_apl_amt_st=?, dst_min_amt=?, dst_max_amt=?,
                dst_pps_yn=?, dst_dp_yn=?, dst_auto_yn=?,
                dst_gd_st=?, dst_otd_st=?, dst_ovp_yn=?, dst_mt_yn=?, dst_bs_st=?,
                dst_fm_dt=?, dst_to_dt=?, dst_fm_tm=?, dst_to_tm=?,
                dst_wkd_yn=?, dst_mon_yn=?, dst_tue_yn=?, dst_wed_yn=?,
                dst_thu_yn=?, dst_fri_yn=?, dst_sat_yn=?, dst_sun_yn=?, dst_hday_yn=?,
                live_yn=?, if_id=?, memo=?, info=?, sort_no=?,
                mod_usrid=?, mod_dt=?
            WHERE h_id=? AND s_id=? AND shop_id='ALL' AND dst_id=?
            """, common + (username, now, h_id, s_id, dst_id))

        # 적용 매장(discount_shop) 동기화 — 프론트가 _shops(체크된 매장ID 목록)를 보낸 경우
        if isinstance(r.get('_shops'), list):
            _sync_coupon_shops(cur, h_id, s_id, dst_id, r['_shops'], username)
        saved += 1

    conn.commit()
    return {'saved': saved, 'new_ids': new_ids}


# ────────────────── 발행 (discount_coupon) ──────────────────

def _get_master(conn: pyodbc.Connection, h_id: str, s_id: str, dst_id: str):
    cur = conn.cursor()
    cur.execute("""
        SELECT dst_nm, ISNULL(dst_st,'C') AS dst_st, ISNULL(dst_amt,0) AS dst_amt,
               ISNULL(dst_per,0) AS dst_per, ISNULL(dst_min_amt,0) AS dst_min_amt,
               CONVERT(VARCHAR(10), dst_to_dt, 23) AS dst_to_dt
        FROM discount WITH(NOLOCK)
        WHERE h_id=? AND s_id=? AND shop_id='ALL' AND dst_id=?
    """, h_id, s_id, dst_id)
    columns = [d[0] for d in cur.description]
    row = cur.fetchone()
    return {c: conv(v) for c, v in zip(columns, row)} if row else None


def _gen_dstc_no(cur, h_id: str, s_id: str, dst_id: str, used: set) -> str:
    """전역 유일 쿠폰코드(12자리 숫자). discount_coupon 중복확인 + 세션 중복방지."""
    for _ in range(30):
        code = ''.join(str(random.randint(0, 9)) for _ in range(12))
        if code in used:
            continue
        cur.execute("""
            SELECT 1 FROM discount_coupon WITH(NOLOCK)
            WHERE h_id=? AND s_id=? AND dst_id=? AND dstc_no=?
        """, h_id, s_id, dst_id, code)
        if cur.fetchone() is None:
            used.add(code)
            return code
    raise ValueError('쿠폰코드 생성 실패(중복). 다시 시도하세요.')


def issue_coupons(conn: pyodbc.Connection, h_id: str, s_id: str, dst_id: str,
                  cs_ids: list, username: str, info: str = 'manual') -> dict:
    """선택 고객에게 쿠폰 발행(discount_coupon INSERT). 발행 결과 반환."""
    master = _get_master(conn, h_id, s_id, dst_id)
    if not master:
        raise ValueError('쿠폰 마스터를 찾을 수 없습니다.')

    today = date.today().isoformat()
    to_dt = master['dst_to_dt'] or '2099-01-01'
    cur = conn.cursor()
    used_codes = set()
    issued = []

    # 이미 발행된 고객 스킵(중복발행 방지) — 같은 쿠폰 미사용 보유 시 제외
    cur.execute("""
        SELECT cs_id FROM discount_coupon WITH(NOLOCK)
        WHERE h_id=? AND s_id=? AND dst_id=? AND ISNULL(live_yn,'Y')='Y'
          AND ISNULL(bsn_use_yn,'N')='N'
    """, h_id, s_id, dst_id)
    already = {r[0] for r in cur.fetchall()}

    seen = set()
    for cs_id in cs_ids:
        cs_id = (cs_id or '').strip()
        if not cs_id or cs_id in seen or cs_id in already:
            continue
        seen.add(cs_id)
        dstc_no = _gen_dstc_no(cur, h_id, s_id, dst_id, used_codes)
        cur.execute("""
            INSERT INTO discount_coupon (
                h_id, s_id, shop_id, dst_id, cs_id, dstc_no,
                bsn_use_yn, dstc_avb_fm_dt, dstc_avb_to_dt, dstc_kakao_yn,
                live_yn, info, sort_no, cret_usrid, cret_dt
            ) VALUES (?, ?, 'ALL', ?, ?, ?, 'N', ?, ?, 'N', 'Y', ?, 0, ?, GETDATE())
        """, h_id, s_id, dst_id, cs_id, dstc_no, today, to_dt, info, username)
        issued.append({'cs_id': cs_id, 'dstc_no': dstc_no})

    conn.commit()
    return {
        'issued': len(issued),
        'skipped': len(cs_ids) - len(issued),
        'rows': issued,
        'master': master,
        'avb_to_dt': to_dt,
    }


def fetch_unsent(conn: pyodbc.Connection, h_id: str, s_id: str, dst_id: str) -> list:
    """알림톡 미발송(dstc_kakao_yn='N') 발행분 + 고객 연락처/동의 (발송용)."""
    sql = """
    SELECT dc.cs_id, dc.dstc_no,
           ISNULL(c.cs_nm,'')        AS cs_nm,
           ISNULL(c.cs_mst_tel,'')   AS cs_mst_tel,
           ISNULL(c.cs_sms_rcv_yn,'N') AS cs_sms_rcv_yn
    FROM discount_coupon dc WITH(NOLOCK)
    LEFT JOIN customer c WITH(NOLOCK) ON c.h_id=dc.h_id AND c.cs_id=dc.cs_id
    WHERE dc.h_id=? AND dc.s_id=? AND dc.dst_id=?
      AND ISNULL(dc.live_yn,'Y')='Y'
      AND ISNULL(dc.dstc_kakao_yn,'N')='N'
      AND ISNULL(dc.bsn_use_yn,'N')='N'
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, dst_id)
    return rows_to_dicts(cur)


def fetch_unsent_list(conn: pyodbc.Connection, h_id: str, s_id: str, dst_id: str) -> list:
    """재발송 대상 미리보기 목록: 미발송(dstc_kakao_yn='N')·미사용 발행분 + 연락처/동의/발행일.

    sendable='Y' = 수신동의(cs_sms_rcv_yn='Y') + 전화번호 존재 (=_do_send 실제 발송조건).
    'N' 행은 목록엔 보이되 실제 발송에서는 제외됨(사용자가 사유 확인용).
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT dc.cs_id, dc.dstc_no,
               ISNULL(c.cs_nm,'')          AS cs_nm,
               ISNULL(c.cs_mst_tel,'')     AS cs_mst_tel,
               ISNULL(c.cs_sms_rcv_yn,'N') AS cs_sms_rcv_yn,
               CONVERT(VARCHAR(16), dc.cret_dt, 120) AS cret_dt,
               CONVERT(VARCHAR(10), dc.dstc_avb_to_dt, 23) AS dstc_avb_to_dt,
               CASE WHEN ISNULL(c.cs_sms_rcv_yn,'N')='Y'
                     AND c.cs_mst_tel IS NOT NULL AND LTRIM(RTRIM(c.cs_mst_tel)) <> ''
                    THEN 'Y' ELSE 'N' END AS sendable
        FROM discount_coupon dc WITH(NOLOCK)
        LEFT JOIN customer c WITH(NOLOCK) ON c.h_id=dc.h_id AND c.cs_id=dc.cs_id
        WHERE dc.h_id=? AND dc.s_id=? AND dc.dst_id=?
          AND ISNULL(dc.live_yn,'Y')='Y'
          AND ISNULL(dc.dstc_kakao_yn,'N')='N'
          AND ISNULL(dc.bsn_use_yn,'N')='N'
        ORDER BY dc.cret_dt DESC, dc.cs_id
    """, h_id, s_id, dst_id)
    return rows_to_dicts(cur)


def mark_kakao_sent(conn: pyodbc.Connection, h_id: str, s_id: str, dst_id: str,
                    dstc_nos: list):
    """발송 성공분 dstc_kakao_yn='Y'."""
    if not dstc_nos:
        return
    cur = conn.cursor()
    for i in range(0, len(dstc_nos), 1000):
        batch = dstc_nos[i:i + 1000]
        ph = ','.join(['?'] * len(batch))
        cur.execute(f"""
            UPDATE discount_coupon SET dstc_kakao_yn='Y', mod_dt=GETDATE()
            WHERE h_id=? AND s_id=? AND dst_id=? AND dstc_no IN ({ph})
        """, [h_id, s_id, dst_id] + batch)
    conn.commit()


# ────────────────── 사용마킹 (POS 상환) ──────────────────
#   POS(cdpos/cubestation)가 결제완료/반품 시 호출하는 재사용-방지 마킹.
#   §7 "사용추적은 POS가 갱신" — 갱신 주체는 POS 이나, DBtoDB 대신 webCC HTTP(shop_direct)
#   정상 애플리케이션 경로로 처리한다. 키: h_id/s_id/dst_id/dstc_no (mark_kakao_sent 동일 패턴).
def mark_coupon_used(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                     dst_id: str, dstc_no: str, bsn_no: str) -> int:
    """쿠폰 사용마킹(bsn_use_yn='Y' + bsn_use_dt/bsn_shop_id/bsn_no). 이미 사용분은 건너뜀(멱등).
    갱신 행수 반환(0=대상없음 또는 이미 사용)."""
    cur = conn.cursor()
    cur.execute("""
        UPDATE discount_coupon
           SET bsn_use_yn='Y', bsn_use_dt=GETDATE(),
               bsn_shop_id=?, bsn_no=?, mod_dt=GETDATE()
         WHERE h_id=? AND s_id=? AND dst_id=? AND dstc_no=?
           AND ISNULL(bsn_use_yn,'N') <> 'Y'
    """, shop_id, bsn_no, h_id, s_id, dst_id, dstc_no)
    n = cur.rowcount
    conn.commit()
    return int(n) if n and n > 0 else 0


def cancel_coupon_used(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                       dst_id: str, dstc_no: str, bsn_no: str) -> int:
    """쿠폰 사용 역마킹(bsn_use_yn='N'). 이 매장(bsn_shop_id)·이 주문(bsn_no)이 쓴 건만 되돌림 →
    재사용 가능. 다른 주문/매장이 쓴 사용분은 건드리지 않음. 갱신 행수 반환."""
    cur = conn.cursor()
    cur.execute("""
        UPDATE discount_coupon
           SET bsn_use_yn='N', bsn_use_dt=NULL, bsn_shop_id=NULL, bsn_no=NULL, mod_dt=GETDATE()
         WHERE h_id=? AND s_id=? AND dst_id=? AND dstc_no=?
           AND ISNULL(bsn_use_yn,'N') = 'Y'
           AND bsn_shop_id=? AND bsn_no=?
    """, h_id, s_id, dst_id, dstc_no, shop_id, bsn_no)
    n = cur.rowcount
    conn.commit()
    return int(n) if n and n > 0 else 0


# ────────────────── 사용현황 ──────────────────

def fetch_issued(conn: pyodbc.Connection, h_id: str, s_id: str, dst_id: str,
                 use_filter: str = 'ALL', fm_dt: str = '', to_dt: str = '') -> dict:
    """발행/사용 현황 + KPI. use_filter: ALL/Y(사용)/N(미사용). fm_dt~to_dt: 발행일(cret_dt) 구간."""
    # cs_id='_GIFT' 는 무기명 상품교환권(master_data/gift_coupon_cret_db.py).
    # dst_id 가 비면 아래에서 쿠폰 조건이 통째로 빠지므로, 제외하지 않으면
    # 고객쿠폰 사용현황에 교환권 전량이 섞여 KPI 가 오염된다.
    where = ["dc.h_id=?", "dc.s_id=?", "ISNULL(dc.live_yn,'Y')='Y'",
             "dc.cs_id <> '_GIFT'"]
    params = [h_id, s_id]
    if dst_id:
        where.append("dc.dst_id=?"); params.append(dst_id)
    if use_filter in ('Y', 'N'):
        where.append("ISNULL(dc.bsn_use_yn,'N')=?"); params.append(use_filter)
    if fm_dt and to_dt:
        where.append("dc.cret_dt >= ? AND dc.cret_dt < DATEADD(DAY, 1, ?)")
        params += [fm_dt, to_dt]

    sql = f"""
    SELECT dc.dst_id,
           (SELECT dst_nm FROM discount WITH(NOLOCK)
             WHERE discount.h_id=dc.h_id AND discount.s_id=dc.s_id
               AND discount.shop_id='ALL' AND discount.dst_id=dc.dst_id) AS dst_nm,
           dc.cs_id,
           ISNULL(c.cs_nm,'')      AS cs_nm,
           ISNULL(c.cs_mst_tel,'') AS cs_mst_tel,
           dc.dstc_no,
           ISNULL(dc.bsn_use_yn,'N') AS bsn_use_yn,
           ISNULL(dc.dstc_kakao_yn,'N') AS dstc_kakao_yn,
           CONVERT(VARCHAR(10), dc.dstc_avb_fm_dt, 23) AS dstc_avb_fm_dt,
           CONVERT(VARCHAR(10), dc.dstc_avb_to_dt, 23) AS dstc_avb_to_dt,
           dc.bsn_use_dt, dc.bsn_no,
           (SELECT shop_nm FROM shop WITH(NOLOCK)
             WHERE shop.h_id=dc.h_id AND shop.s_id=dc.s_id
               AND shop.shop_id=dc.bsn_shop_id) AS bsn_shop_nm
    FROM discount_coupon dc WITH(NOLOCK)
    LEFT JOIN customer c WITH(NOLOCK) ON c.h_id=dc.h_id AND c.cs_id=dc.cs_id
    WHERE {' AND '.join(where)}
    ORDER BY dc.cret_dt DESC, dc.cs_id
    """
    cur = conn.cursor()
    cur.execute(sql, params)
    rows = rows_to_dicts(cur)

    issued = len(rows)
    used = sum(1 for r in rows if r['bsn_use_yn'] == 'Y')
    today = date.today().isoformat()
    expired = sum(1 for r in rows if r['bsn_use_yn'] != 'Y'
                  and (r.get('dstc_avb_to_dt') or '9999') < today)
    kpi = {
        'issued': issued,
        'used': used,
        'unused': issued - used,
        'use_rate': round(used / issued * 100, 1) if issued else 0,
        'expired': expired,
        'kakao_sent': sum(1 for r in rows if r['dstc_kakao_yn'] == 'Y'),
    }
    return {'kpi': kpi, 'rows': rows}


# ────────────────── 알림톡 메시지 본문 ──────────────────

def build_coupon_msg(master: dict, cs_nm: str, dstc_no: str, avb_to_dt: str) -> str:
    """CS_BASE_COUPON 템플릿 본문 구성(플레이스홀더 치환)."""
    if master.get('dst_st') == 'R':
        content = f"{int(master.get('dst_per') or 0)}% 할인"
    else:
        content = f"{int(master.get('dst_amt') or 0):,}원 할인"
    min_amt = int(master.get('dst_min_amt') or 0)
    cond = f"최소 {min_amt:,}원 이상 구매 시" if min_amt > 0 else "구매 시 사용 가능"
    return (
        f"[{master.get('dst_nm','')}]\n"
        f"{cs_nm}님께 쿠폰이 발급되었습니다.\n"
        f"· 혜택: {content}\n"
        f"· 쿠폰번호: {dstc_no}\n"
        f"· 유효기간: ~{avb_to_dt}\n"
        f"· 사용조건: {cond}"
    )
