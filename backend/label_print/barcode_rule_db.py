"""
상품 바코드 자동생성 규칙 – ID_ENV 테이블 기반.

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
from decimal import Decimal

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
        "SELECT 1 FROM ID_ENV WHERE H_ID=? AND S_ID=? AND SHOP_ID=? AND IDE_NO=?",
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
