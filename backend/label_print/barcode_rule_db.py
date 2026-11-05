"""
상품 바코드 자동생성 규칙 – ID_ENV 테이블 기반.
+ 상품 등록 화면에서 호출하는 "다음 바코드 1건 생성" 유틸 포함.

PK: (H_ID, S_ID, SHOP_ID, IDE_NO)
IDE_NO = 1  (자동바코드)

저장 필드:
    IDE_NM      = '바코드 자동 생성'
    IDE_FM_AMT  = 자동생성 시작값 (예: 38)
    IDE_TO_AMT  = 바코드 자릿수   (예: 6)
    IDE_CP      = 난수 자릿수     (예: 3)
    IDE_AVB_ID  = 생산연도 포맷 문자열
                  '' | 'YY' | 'YYMM' | 'YYMMDD' | 'YYYY' | 'YYYYMM' | 'YYYYMMDD'
                  빈값이면 미사용

규칙은 본사/브랜드/매장 단위로 0~1건. 없으면 WebCC 기본값(38 / 6 / 3 / 생산연도 미사용) 사용.
"""
import pyodbc
import random
from decimal import Decimal
from datetime import datetime

IDE_NO_AUTO_BARCODE = 1
IDE_NM_AUTO_BARCODE = '바코드 자동 생성'

# 기본값 (row 없을 때 UI 초기값으로도 사용)
DEFAULT_START_VALUE    = 38
DEFAULT_BARCODE_LENGTH = 6
DEFAULT_RANDOM_LENGTH  = 3


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _row_to_dict(cur):
    row = cur.fetchone()
    if not row:
        return None
    cols = [d[0] for d in cur.description]
    return {c: _convert_value(v) for c, v in zip(cols, row)}


def fetch_rule(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """(h_id, s_id, shop_id, IDE_NO=1) row 조회. 없으면 None."""
    sql = """
    SELECT
        H_ID, S_ID, B_ID, SHOP_ID, IDE_NO,
        IDE_NM, IDE_FM_AMT, IDE_TO_AMT, IDE_CP, IDE_AVB_ID,
        LIVE_YN, MEMO, SORT_NO,
        CRET_USRID, CRET_DT, MOD_USRID, MOD_DT
      FROM ID_ENV WITH(NOLOCK)
     WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND IDE_NO = ?
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, IDE_NO_AUTO_BARCODE))
    return _row_to_dict(cur)


def save_rule(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, b_id: str, shop_id: str,
    start_value: int, barcode_length: int, random_length: int,
    year_format: str,
    memo: str,
    user: str,
):
    """(h_id, s_id, shop_id, IDE_NO=1) UPSERT. B_ID는 NOT NULL이라 빈 문자열 기본.
    year_format: '' | 'YYYYMMDD' | 'YYMMDD' | 'YMMDD' | 'YDDMM' | ... (IDE_AVB_ID에 저장)
    """
    # 범위 검증 (smallint 범위 + UI 허용)
    sv = int(start_value)
    bl = int(barcode_length)
    rl = int(random_length)
    if sv < 0 or sv > 32767: sv = DEFAULT_START_VALUE
    if bl < 5 or bl > 10:    bl = DEFAULT_BARCODE_LENGTH
    if rl < 0 or rl > 6:     rl = DEFAULT_RANDOM_LENGTH

    yf = (year_format or '').strip().upper()
    if len(yf) > 20:  # IDE_AVB_ID varchar(100)이지만 포맷은 짧게
        yf = yf[:20]

    b_id_val = (b_id or '').strip()

    cur = conn.cursor()
    cur.execute(
        "SELECT 1 FROM ID_ENV WITH(NOLOCK) WHERE H_ID=? AND S_ID=? AND SHOP_ID=? AND IDE_NO=?",
        (h_id, s_id, shop_id, IDE_NO_AUTO_BARCODE),
    )
    exists = cur.fetchone() is not None

    if exists:
        cur.execute(
            """
            UPDATE ID_ENV
               SET IDE_NM     = ?,
                   IDE_FM_AMT = ?,
                   IDE_TO_AMT = ?,
                   IDE_CP     = ?,
                   IDE_AVB_ID = ?,
                   MEMO       = ?,
                   LIVE_YN    = 'Y',
                   MOD_USRID  = ?,
                   MOD_DT     = GETDATE()
             WHERE H_ID=? AND S_ID=? AND SHOP_ID=? AND IDE_NO=?
            """,
            (IDE_NM_AUTO_BARCODE, sv, bl, rl, yf, memo, user,
             h_id, s_id, shop_id, IDE_NO_AUTO_BARCODE),
        )
    else:
        cur.execute(
            """
            INSERT INTO ID_ENV
              (H_ID, S_ID, B_ID, SHOP_ID, IDE_NO,
               IDE_NM, IDE_FM_AMT, IDE_TO_AMT, IDE_CP, IDE_AVB_ID,
               MEMO, LIVE_YN, CRET_USRID, CRET_DT)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Y', ?, GETDATE())
            """,
            (h_id, s_id, b_id_val, shop_id, IDE_NO_AUTO_BARCODE,
             IDE_NM_AUTO_BARCODE, sv, bl, rl, yf, memo, user),
        )

    conn.commit()
    return fetch_rule(conn, h_id, s_id, shop_id)


# ──────────────────────────────────────────────────────────────────────
# 자동 바코드 생성 (상품 등록 화면에서 호출)
# ──────────────────────────────────────────────────────────────────────

def _render_year_format(fmt: str, d: datetime) -> str:
    """YYYY/YY/Y/MM/DD 토큰을 실제 날짜 값으로 치환 (긴 토큰 우선)."""
    if not fmt:
        return ''
    yyyy = str(d.year)
    yy = yyyy[-2:]
    y = yyyy[-1]
    mm = f"{d.month:02d}"
    dd = f"{d.day:02d}"
    return (fmt.replace('YYYY', yyyy)
               .replace('YY', yy)
               .replace('Y', y)
               .replace('MM', mm)
               .replace('DD', dd))


def generate_barcode(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> dict:
    """규칙에 따라 다음 바코드 1건 생성.

    · 규칙 없으면 WebCC 기본값(38/6/3/생산연도 미사용)
    · 순번 = goods.gd_barcode에서 같은 prefix 조건 MAX + 1
    · 난수는 매 호출마다 새로 생성 (중복 충돌은 상품 저장 시 검증됨)
    """
    rule = fetch_rule(conn, h_id, s_id, shop_id)

    if rule:
        start_value    = int(rule.get('IDE_FM_AMT') or DEFAULT_START_VALUE)
        serial_length  = int(rule.get('IDE_TO_AMT') or DEFAULT_BARCODE_LENGTH)
        random_length  = int(rule.get('IDE_CP')     or DEFAULT_RANDOM_LENGTH)
        year_format    = (rule.get('IDE_AVB_ID') or '').strip().upper()
    else:
        start_value    = DEFAULT_START_VALUE
        serial_length  = DEFAULT_BARCODE_LENGTH
        random_length  = DEFAULT_RANDOM_LENGTH
        year_format    = ''

    # prefix = 시작값 + 년도(선택)
    now = datetime.now()
    year_str = _render_year_format(year_format, now)
    prefix   = f"{start_value}{year_str}"
    total_len = len(prefix) + serial_length + random_length

    # 다음 순번 = MAX(순번자리) + 1
    # SUBSTRING(gd_barcode, start, length) : SQL SUBSTRING은 1-based
    substring_start = len(prefix) + 1
    cur = conn.cursor()
    sql = """
    SELECT ISNULL(MAX(CAST(SUBSTRING(gd_barcode, ?, ?) AS INT)), 0) + 1
      FROM goods WITH(NOLOCK)
     WHERE h_id = ? AND s_id = ? AND shop_id = ?
       AND gd_barcode LIKE ? + '%'
       AND LEN(gd_barcode) = ?
    """
    try:
        cur.execute(
            sql,
            (substring_start, serial_length, h_id, s_id, shop_id, prefix, total_len),
        )
        row = cur.fetchone()
        next_serial = int(row[0]) if row and row[0] is not None else 1
    except Exception:
        # SUBSTRING CAST 실패(숫자 아닌 값) 시 1부터 시작
        next_serial = 1
    if next_serial < 1:
        next_serial = 1

    serial_str = str(next_serial).zfill(serial_length)
    rand_str = ''.join(str(random.randint(0, 9)) for _ in range(random_length))
    barcode = f"{prefix}{serial_str}{rand_str}"

    return {
        'gd_barcode':    barcode,
        'start_value':   start_value,
        'serial_length': serial_length,
        'random_length': random_length,
        'year_format':   year_format,
        'year_str':      year_str,
        'next_serial':   next_serial,
        'total_length':  total_len,
        'from_rule':     rule is not None,
    }
