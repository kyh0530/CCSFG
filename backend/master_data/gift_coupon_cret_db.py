"""할인쿠폰(무기명 금액쿠폰) 등록 - DB 함수

권종 마스터 = DISCOUNT 행  (dstmr_id='_GIFT', shop_id='ALL', dst_st='C'(금액할인),
                            dst_otd_st='U'(무기명 쿠폰), dst_bs_st='Y'(주문 단위 적용),
                            dst_dp_yn='N'(POS 할인메뉴 미표시))
발행 내역   = DISCOUNT_COUPON 행 (cs_id='_GIFT' 고정 = 무기명, dstc_no = 인쇄된 쿠폰 번호)

고객쿠폰(crm/customer_coupon_db.py, dstmr_id='_DCPN')과 같은 두 테이블을 쓰되 마커가
달라 서로 섞이지 않는다. 새 테이블을 만들지 않는 이유는 POS 가 이미 이 스키마로 쿠폰을
상환하고 있어서다(향후 POS 연동 시 스키마 변경 불필요).

주의사항
 - DISCOUNT 의 DST_AMT / DST_TRD_AMT / DST_MIN_AMT / DST_MAX_AMT / DST_SYS_YN 은
   NOT NULL 이면서 DEFAULT 제약이 없다. 값을 빠뜨리면 저장 즉시 SQL Msg 515.
 - 쿠폰 번호 중복 검사는 dst_id 와 무관하게 (h_id, s_id) 전역으로 한다.
   PK 가 DST_ID 를 포함해서 같은 번호를 다른 권종에 두 번 넣는 것이 DB 레벨에서
   막히지 않는데, POS 는 번호만 스캔하므로 그러면 권종이 모호해진다.
 - executemany 는 쓰지 않는다(운영 레거시 'SQL Server' 드라이버 + pyodbc 5.x
   바인딩 버그). 행별 execute + 배치 커밋으로 같은 목적을 달성한다.
"""
from datetime import datetime
from decimal import Decimal
import re
import pyodbc

_DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
_NO_CLEAN_RE = re.compile(r'[\s\-]')


def clean_dstc_no(v) -> str:
    """쿠폰 번호 정리 — 앞뒤 공백 제거 + 중간 공백·하이픈 제거.

    엑셀에서 붙여넣거나 손으로 입력할 때 '5240 2610-0001' 처럼 들어오는 값이
    그대로 저장되면 POS 스캔 값과 안 맞는다. 화면에서도 같은 규칙으로 정리하지만,
    API 를 직접 호출하는 경우까지 막으려면 여기서도 해야 한다.
    중복 확인·무효화도 같은 규칙을 써야 키가 어긋나지 않는다.
    """
    return _NO_CLEAN_RE.sub('', str(v or '').strip())

# 할인쿠폰 마커 — 고객쿠폰('_DCPN')과 구분
GIFT_MARKER = '_GIFT'          # discount.dstmr_id / discount_minor.dstmr_id
GIFT_CS_ID = '_GIFT'           # discount_coupon.cs_id (무기명 고정값)
GIFT_MINOR_NM = '할인쿠폰'    # discount_minor 분류 명칭
IF_ID_PREFIX = 'GIFT_'         # discount.if_id 권종 라벨 (보조 식별자)

DEFAULT_FM_DT = '2000-01-01'
DEFAULT_TO_DT = '2099-12-31'

# 배치 커밋 단위. 이 건수마다 commit 하여 단일 거대 트랜잭션을 방지한다.
# (대량 등록 시 (1) 504 후에도 부분 저장 보존 (2) 막판 실패로 전체 롤백되는 사고 방지
#  (3) 트랜잭션 로그·락 점유 최소화). 프론트 청크 전송 단위와 맞춰 둔다.
SAVE_BATCH = 1000
# SQL Server 파라미터 상한(2100) 때문에 IN 절은 이 단위로 쪼갠다.
IN_BATCH = 1000
# 상세 목록 1회 반환 상한 (KPI·요약은 전체 기준으로 따로 집계한다)
LIST_CAP = 20000


def _cv(val):
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows(cur):
    cols = [d[0].lower() for d in cur.description]
    return [{c: _cv(v) for c, v in zip(cols, row)} for row in cur.fetchall()]


def _amt_int(val) -> int:
    """'10,000' / 10000.0 / Decimal('10000.00') -> 10000. 실패 시 ValueError."""
    if val is None or val == '':
        raise ValueError('금액 없음')
    return int(round(float(str(val).replace(',', '').strip())))


def if_id_of(amt: int) -> str:
    return f'{IF_ID_PREFIX}{amt}'


# ── 권종 마스터 조회 ─────────────────────────────────────────

def fetch_gift_masters(conn: pyodbc.Connection, h_id: str, s_id: str,
                       live_yn: str = 'A') -> list:
    """권종 목록(discount, _GIFT) + 발행/사용 건수.

    건수는 상관 서브쿼리 2개(고객쿠폰 방식) 대신 GROUP BY 1회로 집계한다.
    권종당 전체 쿠폰을 두 번씩 훑지 않기 위해서다.
    """
    where = ["d.h_id = ?", "d.s_id = ?", "d.shop_id = 'ALL'", "d.dstmr_id = ?"]
    params = [h_id, s_id, GIFT_MARKER]
    if live_yn in ('Y', 'N'):
        where.append("d.live_yn = ?")
        params.append(live_yn)

    sql = f"""
    SELECT d.dst_id, d.dst_nm,
        ISNULL(d.dst_amt, 0)          AS dst_amt,
        ISNULL(d.if_id, '')           AS if_id,
        CONVERT(VARCHAR(10), d.dst_fm_dt, 23) AS dst_fm_dt,
        CONVERT(VARCHAR(10), d.dst_to_dt, 23) AS dst_to_dt,
        d.live_yn,
        ISNULL(d.memo, '')            AS memo,
        ISNULL(d.sort_no, 0)          AS sort_no,
        d.cret_usrid, d.cret_dt, d.mod_usrid, d.mod_dt
    FROM discount d WITH(NOLOCK)
    WHERE {' AND '.join(where)}
    ORDER BY d.dst_amt, d.dst_id
    """
    cur = conn.cursor()
    cur.execute(sql, params)
    rows = _rows(cur)
    if not rows:
        return []

    counts = {}
    ids = [r['dst_id'] for r in rows]
    for i in range(0, len(ids), IN_BATCH):
        batch = ids[i:i + IN_BATCH]
        ph = ','.join(['?'] * len(batch))
        cur.execute(f"""
            SELECT dst_id,
                   COUNT(*) AS issued_cnt,
                   SUM(CASE WHEN bsn_use_yn = 'Y' THEN 1 ELSE 0 END) AS used_cnt
            FROM discount_coupon WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND cs_id = ?
              AND live_yn = 'Y'
              AND dst_id IN ({ph})
            GROUP BY dst_id
        """, [h_id, s_id, GIFT_CS_ID] + batch)
        for r in cur.fetchall():
            counts[r[0]] = (int(r[1] or 0), int(r[2] or 0))

    for r in rows:
        issued, used = counts.get(r['dst_id'], (0, 0))
        r['issued_cnt'] = issued
        r['used_cnt'] = used
        r['unused_cnt'] = issued - used
    return rows


# ── 권종 채번 · 분류 시드 ────────────────────────────────────

def _next_gift_dst_id(conn: pyodbc.Connection, h_id: str, s_id: str) -> str:
    """권종 채번 'G'+4자리. 고객쿠폰 'R'+4, 할인등록 'S'+5 와 충돌하지 않는다.

    'G' + 숫자 4자리 패턴만 센다. PB 레거시가 만든 다른 'G' 접두 ID(G001, GA001,
    GIFT1 …)는 패턴이 달라 새로 만드는 ID 와 절대 겹칠 수 없으므로 아예 제외한다.
    LEFT/LEN 으로만 거르면 'GA001' 같은 값이 문자열 MAX 로 잡혀 int() 파싱이 깨지고,
    엉뚱하게 G0001 부터 다시 채번해 충돌한다.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(MAX(dst_id), 'G0000')
        FROM discount WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL'
          AND dst_id LIKE 'G[0-9][0-9][0-9][0-9]'
    """, h_id, s_id)
    row = cur.fetchone()
    last = row[0] if row and row[0] else 'G0000'
    try:
        n = int(last[1:]) + 1
    except (ValueError, TypeError) as e:
        # LIKE 패턴상 도달할 수 없다. 만약 온다면 조용히 1번부터 다시 매기는 대신
        # 실패시켜야 기존 권종을 덮어쓰지 않는다.
        raise ValueError(f'권종 ID 채번 실패(예상치 못한 값: {last!r})') from e
    if n > 9999:
        raise ValueError('할인쿠폰 권종 ID가 G9999를 초과했습니다.')
    return f'G{n:04d}'


def _ensure_gift_minor(cur, h_id: str, s_id: str, username: str):
    """상위 분류(discount_minor, dstmr_id='_GIFT') 1건 멱등 시드.

    권종(discount)이 dstmr_id='_GIFT' 로 저장되는데 그 상위 분류가 없으면
    분류 조회/POS 매핑이 비게 된다. 없을 때만 1회 INSERT. shop_id='ALL' 스코프.

    live_yn='N' 으로 만든다. 이 분류는 할인쿠폰 전용 내부 마커라 할인 등록 화면의
    분류 드롭다운(discount_cret_db.fetch_minor_list 는 live_yn='Y' 만 조회)에
    노출될 이유가 없다. 존재 확인은 live_yn 과 무관하므로 멱등성은 그대로다.
    """
    cur.execute("""
        SELECT 1 FROM discount_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND dstmr_id = ?
    """, h_id, s_id, GIFT_MARKER)
    if cur.fetchone() is not None:
        return

    cur.execute("""
        SELECT ISNULL(MAX(sort_no), 0) + 1 FROM discount_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL'
    """, h_id, s_id)
    row = cur.fetchone()
    sort_no = int(row[0]) if row and row[0] is not None else 1
    try:
        cur.execute("""
            INSERT INTO discount_minor
                (h_id, s_id, shop_id, dstmr_id, dstmr_nm, live_yn, sort_no,
                 cret_usrid, cret_dt)
            VALUES (?, ?, 'ALL', ?, ?, 'N', ?, ?, ?)
        """, h_id, s_id, GIFT_MARKER, GIFT_MINOR_NM, sort_no, username, datetime.now())
    except Exception as e:
        raise Exception(f'[할인쿠폰 분류 시드] {e}') from e


# ── 권종 INSERT/UPDATE 공통 ─────────────────────────────────
# NOT NULL·DEFAULT 없음 컬럼(DST_AMT/DST_TRD_AMT/DST_MIN_AMT/DST_MAX_AMT/DST_SYS_YN)을
# 반드시 포함한다. 고정값은 PB 원본 w_discount_coupon_cret.srw 의 ue_new 를 따르되,
# DST_OTD_ST 만 다르다: PB/고객쿠폰은 'C'(고객쿠폰, 고객이 특정됨)인데 할인쿠폰은
# 무기명이라 'U' 를 쓴다. ('N'=사용안함, 'SUSER'=직원할인, 'Y'=연동할인, 'C'=고객쿠폰)
# → POS 는 'U' 를 무기명 쿠폰으로 인식해야 한다(POS 협의 안건).
# DST_BS_ST 는 'Y'(주문사용). 금액 쿠폰이라 단품이 아니라 주문 전체에 적용된다.
# ('N'=공용사용, 'M'=단품사용, 'Y'=주문사용 — PB d_discount_cret.srd 기준)

_MASTER_INSERT = """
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
    live_yn, dst_sys_yn, if_id, memo, sort_no,
    cret_usrid, cret_dt
) VALUES (?, ?, 'ALL', ?, ?, ?, ?,
          'Y', 'C', 0, ?,
          'N', 0, 'N',
          'R', 0, 0,
          'N', 'N', 'N',
          'N', 'U', 'Y', 'Y', 'Y',
          ?, ?, '0000', '2359',
          'Y', 'Y', 'Y', 'Y',
          'Y', 'Y', 'Y', 'Y', 'Y',
          ?, 'N', ?, ?, ?,
          ?, ?)
"""

_MASTER_UPDATE = """
UPDATE discount SET
    dst_nm = ?, dst_prt_nm = ?, dst_amt = ?,
    dst_fm_dt = ?, dst_to_dt = ?,
    live_yn = ?, if_id = ?, memo = ?, sort_no = ?,
    mod_usrid = ?, mod_dt = ?
WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND dst_id = ?
  AND dstmr_id = ?
"""


def _insert_master(cur, h_id, s_id, dst_id, dst_nm, amt, fm_dt, to_dt,
                   live_yn, memo, sort_no, username, now):
    cur.execute(_MASTER_INSERT,
                h_id, s_id, dst_id, dst_nm, dst_nm, GIFT_MARKER,
                amt, fm_dt, to_dt,
                live_yn, if_id_of(amt), memo, sort_no, username, now)


def _ensure_gift_master(conn: pyodbc.Connection, cur, h_id: str, s_id: str,
                        amt: int, username: str) -> tuple:
    """금액에 해당하는 권종을 찾고, 없으면 만든다. (master_dict, is_new) 반환.

    조회 키는 (dstmr_id='_GIFT', shop_id='ALL', dst_amt) 다. if_id 는 할인 등록
    화면에서 자유 편집되는 '연동ID' 필드라 단독 키로 삼지 않는다(보조 라벨).
    중복 권종이 생겼을 경우를 대비해 TOP 1 로 하나만 고른다.
    """
    cur.execute("""
        SELECT TOP 1 dst_id, dst_nm,
               CONVERT(VARCHAR(10), dst_fm_dt, 23) AS dst_fm_dt,
               CONVERT(VARCHAR(10), dst_to_dt, 23) AS dst_to_dt
        FROM discount WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL'
          AND dstmr_id = ? AND dst_amt = ?
        ORDER BY dst_id
    """, h_id, s_id, GIFT_MARKER, amt)
    columns = [d[0].lower() for d in cur.description]
    row = cur.fetchone()
    if row is not None:
        m = {c: _cv(v) for c, v in zip(columns, row)}
        m['dst_amt'] = amt
        return m, False

    _ensure_gift_minor(cur, h_id, s_id, username)
    now = datetime.now()
    dst_nm = f'할인쿠폰 {amt:,}원'
    # MAX+1 채번이라 동시 저장 시 충돌할 수 있다. PK 위반이면 1회 재채번한다.
    last_err = None
    for _ in range(2):
        dst_id = _next_gift_dst_id(conn, h_id, s_id)
        try:
            _insert_master(cur, h_id, s_id, dst_id, dst_nm, amt,
                           DEFAULT_FM_DT, DEFAULT_TO_DT, 'Y', '', 0,
                           username, now)
            return ({'dst_id': dst_id, 'dst_nm': dst_nm, 'dst_amt': amt,
                     'dst_fm_dt': DEFAULT_FM_DT, 'dst_to_dt': DEFAULT_TO_DT}, True)
        except Exception as e:
            last_err = e
    raise Exception(f'[권종 자동생성 {amt:,}원] {last_err}') from last_err


# ── 탭1: 권종 수동 저장 ──────────────────────────────────────

def save_gift_masters(conn: pyodbc.Connection, rows: list, username: str,
                      h_id: str, s_id: str) -> dict:
    """권종 등록/수정. _is_new 는 INSERT, 그 외 _dirty 는 UPDATE."""
    now = datetime.now()
    cur = conn.cursor()
    saved = 0
    new_ids = []

    if any(r.get('_is_new') for r in rows):
        _ensure_gift_minor(cur, h_id, s_id, username)

    for r in rows:
        dst_nm = (r.get('dst_nm') or '').strip()
        if not dst_nm:
            conn.rollback()
            raise ValueError('권종 이름을 입력하세요.')
        try:
            amt = _amt_int(r.get('dst_amt'))
        except ValueError:
            conn.rollback()
            raise ValueError(f'[{dst_nm}] 금액을 숫자로 입력하세요.')
        if amt <= 0:
            conn.rollback()
            raise ValueError(f'[{dst_nm}] 금액은 0보다 커야 합니다.')

        fm_dt = r.get('dst_fm_dt') or DEFAULT_FM_DT
        to_dt = r.get('dst_to_dt') or DEFAULT_TO_DT
        live = r.get('live_yn') or 'Y'
        memo = r.get('memo') or ''
        sort_no = r.get('sort_no') or 0

        if r.get('_is_new'):
            # 같은 금액 권종이 이미 있으면 막는다(중복 권종은 발행 매칭을 모호하게 만든다)
            cur.execute("""
                SELECT TOP 1 dst_id FROM discount WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL'
                  AND dstmr_id = ? AND dst_amt = ?
            """, h_id, s_id, GIFT_MARKER, amt)
            dup = cur.fetchone()
            if dup is not None:
                conn.rollback()
                raise ValueError(f'{amt:,}원 권종이 이미 있습니다({dup[0]}). 기존 권종을 수정하세요.')

            last_err = None
            done = False
            for _ in range(2):
                dst_id = _next_gift_dst_id(conn, h_id, s_id)
                try:
                    _insert_master(cur, h_id, s_id, dst_id, dst_nm, amt,
                                   fm_dt, to_dt, live, memo, sort_no, username, now)
                    new_ids.append(dst_id)
                    done = True
                    break
                except Exception as e:
                    last_err = e
            if not done:
                conn.rollback()
                raise Exception(f'[권종 저장 {dst_nm}] {last_err}') from last_err
        elif r.get('_dirty'):
            dst_id = (r.get('dst_id') or '').strip()
            if not dst_id:
                continue
            cur.execute(_MASTER_UPDATE,
                        dst_nm, dst_nm, amt, fm_dt, to_dt,
                        live, if_id_of(amt), memo, sort_no,
                        username, now,
                        h_id, s_id, dst_id, GIFT_MARKER)
        else:
            continue
        saved += 1

    conn.commit()
    return {'saved': saved, 'new_ids': new_ids}


# ── 쿠폰 번호 중복 확인 ───────────────────────────────────

def check_dup_dstc_no(conn: pyodbc.Connection, h_id: str, s_id: str,
                      nos: list) -> dict:
    """이미 등록된 쿠폰 번호 -> {dstc_no: dst_id}.

    번호는 IN 절 1000개씩 배치 조회한다(테이블 전량 로드 금지).
    dst_id 와 무관하게 (h_id, s_id) 전역으로 확인한다.
    """
    found = {}
    uniq = sorted({clean_dstc_no(n) for n in (nos or []) if clean_dstc_no(n)})
    if not uniq:
        return found
    cur = conn.cursor()
    for i in range(0, len(uniq), IN_BATCH):
        batch = uniq[i:i + IN_BATCH]
        ph = ','.join(['?'] * len(batch))
        cur.execute(f"""
            SELECT dstc_no, dst_id
            FROM discount_coupon WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND dstc_no IN ({ph})
        """, [h_id, s_id] + batch)
        for r in cur.fetchall():
            found[r[0]] = r[1]
    return found


# ── 탭2: 쿠폰 대량 저장 (엑셀 · 개별 공용) ────────────────

def bulk_save_gift_coupons(conn: pyodbc.Connection, h_id: str, s_id: str,
                           rows: list, username: str, batch_key: str = '',
                           avb_fm_dt: str = '', avb_to_dt: str = '',
                           row_offset: int = 0) -> dict:
    """쿠폰 번호를 discount_coupon 에 등록한다.

    금액에 해당하는 권종이 없으면 자동 생성한다(권종 확보는 저장 루프 밖에서
    금액 distinct 집합만큼만 수행). 행 오류는 예외로 올리지 않고 errors 에 모아
    나머지 행 저장을 계속한다. row_offset 으로 실제 엑셀 행번호를 표기한다.

    사용기간(dstc_avb_fm_dt/to_dt)은 선택 입력이며 우선순위는
    행 값 > 인자(화면 상단 기본값) > 권종에 등록된 기간 > DEFAULT 상수 순이다.
    """
    now = datetime.now()
    cur = conn.cursor()
    errors, new_masters = [], []
    inserted = skipped = 0

    # 1) 정규화 + 행 단위 검증
    norm = []
    for i, r in enumerate(rows or []):
        ln = int(row_offset or 0) + i + 1
        no = clean_dstc_no(r.get('dstc_no'))
        if not no:
            errors.append(f'{ln}행: 쿠폰 번호가 없습니다.')
            skipped += 1
            continue
        if len(no) > 20:
            errors.append(f'{ln}행 [{no}]: 쿠폰 번호는 20자를 넘을 수 없습니다.')
            skipped += 1
            continue
        try:
            amt = _amt_int(r.get('dst_amt'))
        except ValueError:
            errors.append(f'{ln}행 [{no}]: 금액을 숫자로 입력하세요.')
            skipped += 1
            continue
        if amt <= 0:
            errors.append(f'{ln}행 [{no}]: 금액을 입력하세요.')
            skipped += 1
            continue

        # 사용시작일·사용종료일은 선택 입력. 넣었을 때만 형식·순서를 본다.
        r_fm = str(r.get('dstc_avb_fm_dt') or '').strip()
        r_to = str(r.get('dstc_avb_to_dt') or '').strip()
        if (r_fm and not _DATE_RE.match(r_fm)) or (r_to and not _DATE_RE.match(r_to)):
            errors.append(f'{ln}행 [{no}]: 사용기간은 YYYY-MM-DD 형식으로 입력하세요.')
            skipped += 1
            continue
        if r_fm and r_to and r_fm > r_to:
            errors.append(f'{ln}행 [{no}]: 사용종료일이 사용시작일보다 빠릅니다.')
            skipped += 1
            continue
        norm.append((ln, no, amt, r_fm, r_to))

    if not norm:
        return {'inserted': 0, 'skipped': skipped, 'errors': errors,
                'new_masters': [], 'batch_key': batch_key, 'inserted_nos': []}

    # 2) 권종 확보 (금액 distinct 만큼만). 권종은 먼저 확정 커밋한다.
    master_map = {}
    for amt in sorted({a for _, _, a, _fm, _to in norm}):
        m, is_new = _ensure_gift_master(conn, cur, h_id, s_id, amt, username)
        master_map[amt] = m
        if is_new:
            new_masters.append({'dst_id': m['dst_id'], 'dst_nm': m['dst_nm'],
                                'dst_amt': amt})
    conn.commit()

    # 3) 기존 중복 재확인 (업로드 시점 미리보기와 별개 — 그 사이 등록됐을 수 있다)
    exists = check_dup_dstc_no(conn, h_id, s_id, [n for _, n, _a, _fm, _to in norm])
    seen = set()

    # 4) 행별 INSERT + 배치 커밋
    pending = 0
    inserted_nos = []
    for ln, no, amt, r_fm, r_to in norm:
        if no in exists:
            errors.append(f'{ln}행 [{no}]: 이미 등록된 번호입니다.')
            skipped += 1
            continue
        if no in seen:
            errors.append(f'{ln}행 [{no}]: 파일 안에 같은 번호가 중복됩니다.')
            skipped += 1
            continue

        m = master_map[amt]
        # 사용기간 우선순위: 행에 적은 값 > 화면 상단 기본값 > 권종에 등록된 기간 > 기본상수
        fm = r_fm or avb_fm_dt or m.get('dst_fm_dt') or DEFAULT_FM_DT
        to = r_to or avb_to_dt or m.get('dst_to_dt') or DEFAULT_TO_DT
        try:
            cur.execute("""
                INSERT INTO discount_coupon (
                    h_id, s_id, shop_id, dst_id, cs_id, dstc_no,
                    bsn_use_yn, dstc_avb_fm_dt, dstc_avb_to_dt, dstc_kakao_yn,
                    live_yn, if_id, info, sort_no, cret_usrid, cret_dt
                ) VALUES (?, ?, 'ALL', ?, ?, ?, 'N', ?, ?, 'N', 'Y', ?, ?, 0, ?, ?)
            """, h_id, s_id, m['dst_id'], GIFT_CS_ID, no, fm, to,
                 if_id_of(amt), batch_key or '', username, now)
        except Exception as e:
            errors.append(f'{ln}행 [{no}]: 저장 실패 - {e}')
            skipped += 1
            continue

        seen.add(no)
        inserted_nos.append(no)
        inserted += 1
        pending += 1
        if pending >= SAVE_BATCH:
            conn.commit()
            pending = 0

    conn.commit()  # 마지막 배치 잔여분
    return {'inserted': inserted, 'skipped': skipped, 'errors': errors,
            'new_masters': new_masters, 'batch_key': batch_key,
            'inserted_nos': inserted_nos}


# ── 탭3: 발행 · 사용 현황 ───────────────────────────────────

def _status_where(h_id, s_id, dst_id, use_filter, batch_key, fm_dt, to_dt):
    where = ["dc.h_id = ?", "dc.s_id = ?", "dc.shop_id = 'ALL'", "dc.cs_id = ?"]
    params = [h_id, s_id, GIFT_CS_ID]
    if dst_id:
        where.append("dc.dst_id = ?")
        params.append(dst_id)
    if use_filter == 'V':                 # 무효(등록취소)분만
        where.append("dc.live_yn = 'N'")
    else:
        where.append("dc.live_yn = 'Y'")
        if use_filter == 'Y':
            where.append("dc.bsn_use_yn = 'Y'")
        elif use_filter == 'N':
            where.append("(dc.bsn_use_yn IS NULL OR dc.bsn_use_yn <> 'Y')")
    if batch_key:
        where.append("dc.info = ?")
        params.append(batch_key)
    if fm_dt and to_dt:
        where.append("dc.cret_dt >= ? AND dc.cret_dt < DATEADD(DAY, 1, ?)")
        params += [fm_dt, to_dt]
    return where, params


def fetch_gift_coupons(conn: pyodbc.Connection, h_id: str, s_id: str,
                       dst_id: str = '', use_filter: str = 'ALL',
                       batch_key: str = '', fm_dt: str = '',
                       to_dt: str = '') -> dict:
    """발행·사용 현황. 요약/KPI 는 전체 기준 GROUP BY, 상세 목록은 LIST_CAP 까지."""
    where, params = _status_where(h_id, s_id, dst_id, use_filter,
                                  batch_key, fm_dt, to_dt)
    cond = ' AND '.join(where)
    cur = conn.cursor()

    # 권종별 수량 집계 (전체 기준)
    cur.execute(f"""
        SELECT dc.dst_id,
               COUNT(*) AS issued_cnt,
               SUM(CASE WHEN dc.bsn_use_yn = 'Y' THEN 1 ELSE 0 END) AS used_cnt
        FROM discount_coupon dc WITH(NOLOCK)
        WHERE {cond}
        GROUP BY dc.dst_id
    """, params)
    agg = {r[0]: (int(r[1] or 0), int(r[2] or 0)) for r in cur.fetchall()}

    summary, issued_all, used_all = [], 0, 0
    meta = {}
    if agg:
        ids = list(agg.keys())
        names = {}
        for i in range(0, len(ids), IN_BATCH):
            batch = ids[i:i + IN_BATCH]
            ph = ','.join(['?'] * len(batch))
            cur.execute(f"""
                SELECT dst_id, dst_nm, ISNULL(dst_amt, 0) AS dst_amt
                FROM discount WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL'
                  AND dst_id IN ({ph})
            """, [h_id, s_id] + batch)
            for r in cur.fetchall():
                names[r[0]] = (r[1], _cv(r[2]) or 0)
        for did, (issued, used) in agg.items():
            nm, amt = names.get(did, (did, 0))
            issued_all += issued
            used_all += used
            summary.append({
                'dst_id': did, 'dst_nm': nm, 'dst_amt': amt,
                'issued_cnt': issued, 'used_cnt': used,
                'unused_cnt': issued - used,
                'issued_amt': issued * amt, 'used_amt': used * amt,
                'unused_amt': (issued - used) * amt,
            })
        summary.sort(key=lambda x: (x['dst_amt'], x['dst_id']))
        meta = {s['dst_id']: s for s in summary}

    # 만료 건수 (미사용 + 사용종료일 경과) — 전체 기준
    cur.execute(f"""
        SELECT COUNT(*)
        FROM discount_coupon dc WITH(NOLOCK)
        WHERE {cond}
          AND (dc.bsn_use_yn IS NULL OR dc.bsn_use_yn <> 'Y')
          AND dc.dstc_avb_to_dt IS NOT NULL
          AND dc.dstc_avb_to_dt < CAST(GETDATE() AS DATE)
    """, params)
    row = cur.fetchone()
    expired = int(row[0] or 0) if row else 0

    # 상세 목록 — 클러스터드 순서(dst_id, dstc_no)로 정렬해 정렬 비용을 없앤다
    cur.execute(f"""
        SELECT TOP {LIST_CAP}
            dc.dst_id,
            dc.dstc_no,
            ISNULL(dc.bsn_use_yn, 'N') AS bsn_use_yn,
            dc.bsn_use_dt, dc.bsn_no,
            (SELECT shop_nm FROM shop WITH(NOLOCK)
              WHERE shop.h_id = dc.h_id AND shop.s_id = dc.s_id
                AND shop.shop_id = dc.bsn_shop_id) AS bsn_shop_nm,
            CONVERT(VARCHAR(10), dc.dstc_avb_fm_dt, 23) AS dstc_avb_fm_dt,
            CONVERT(VARCHAR(10), dc.dstc_avb_to_dt, 23) AS dstc_avb_to_dt,
            dc.live_yn,
            ISNULL(dc.info, '')  AS info,
            ISNULL(dc.memo, '')  AS memo,
            dc.cret_usrid, dc.cret_dt
        FROM discount_coupon dc WITH(NOLOCK)
        WHERE {cond}
        ORDER BY dc.dst_id, dc.dstc_no
    """, params)
    rows = _rows(cur)
    for r in rows:
        m = meta.get(r['dst_id'])
        r['dst_nm'] = m['dst_nm'] if m else ''
        r['dst_amt'] = m['dst_amt'] if m else 0

    kpi = {
        'issued': issued_all,
        'used': used_all,
        'unused': issued_all - used_all,
        'use_rate': round(used_all / issued_all * 100, 1) if issued_all else 0,
        'expired': expired,
        'issued_amt': sum(s['issued_amt'] for s in summary),
        'used_amt': sum(s['used_amt'] for s in summary),
        'unused_amt': sum(s['unused_amt'] for s in summary),
    }
    return {'kpi': kpi, 'summary': summary, 'rows': rows,
            'truncated': len(rows) >= LIST_CAP, 'list_cap': LIST_CAP}


def fetch_gift_batches(conn: pyodbc.Connection, h_id: str, s_id: str) -> list:
    """발행 배치 목록(info 에 저장된 배치키) — 탭3 필터 드롭다운용."""
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(dc.info, '') AS batch_key,
               COUNT(*)            AS cnt,
               MIN(dc.cret_dt)     AS fm_dt
        FROM discount_coupon dc WITH(NOLOCK)
        WHERE dc.h_id = ? AND dc.s_id = ? AND dc.shop_id = 'ALL' AND dc.cs_id = ?
        GROUP BY ISNULL(dc.info, '')
        ORDER BY MIN(dc.cret_dt) DESC
    """, h_id, s_id, GIFT_CS_ID)
    return _rows(cur)


# ── 무효화 (오등록 취소) ────────────────────────────────────

def void_gift_coupons(conn: pyodbc.Connection, h_id: str, s_id: str,
                      username: str, dstc_nos: list = None,
                      batch_key: str = '', reason: str = '') -> int:
    """오등록 쿠폰 무효화 (live_yn='N').

    사용된 건(bsn_use_yn='Y')은 정산·환수 이력이므로 절대 건드리지 않는다.
    번호 목록 또는 발행 배치키 단위로 처리한다.
    """
    memo = (reason or '등록취소').strip()[:200]
    now = datetime.now()
    cur = conn.cursor()
    changed = 0

    if batch_key:
        cur.execute("""
            UPDATE discount_coupon
               SET live_yn = 'N', memo = ?, mod_usrid = ?, mod_dt = ?
             WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND cs_id = ?
               AND info = ? AND live_yn = 'Y'
               AND (bsn_use_yn IS NULL OR bsn_use_yn <> 'Y')
        """, memo, username, now, h_id, s_id, GIFT_CS_ID, batch_key)
        changed = cur.rowcount or 0
    else:
        uniq = sorted({clean_dstc_no(n) for n in (dstc_nos or []) if clean_dstc_no(n)})
        for i in range(0, len(uniq), IN_BATCH):
            batch = uniq[i:i + IN_BATCH]
            ph = ','.join(['?'] * len(batch))
            cur.execute(f"""
                UPDATE discount_coupon
                   SET live_yn = 'N', memo = ?, mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND cs_id = ?
                   AND live_yn = 'Y'
                   AND (bsn_use_yn IS NULL OR bsn_use_yn <> 'Y')
                   AND dstc_no IN ({ph})
            """, [memo, username, now, h_id, s_id, GIFT_CS_ID] + batch)
            changed += cur.rowcount or 0

    conn.commit()
    return int(changed)
