"""
저울 바코드 환경설정 – ID_ENV 테이블 (IDE_ST = 'G').

PB: w_id_env_cret / f_pos_env.srf:929-959 → CubeStation(POS)의 id_env 와 같은 행.
본사(CC)에서 세팅한 이 행을 CubeStation master_sync 가 매장 로컬 id_env 로 내려주고,
POS 는 저울이 출력한 바코드를 이 자릿수 정의대로 잘라 상품코드·금액·단가·수량을 얻는다.
(GD_UC_ST = 'W' 저울단가 / 'H' 중량금액단가)

PK: (H_ID, S_ID, SHOP_ID, IDE_NO)
    · IDE_NO = 1 은 barcode_rule_db(자동바코드 규칙)가 선점 — 절대 재사용 금지.
    · 저울 행은 IDE_ST='G' 로 찾고, 없으면 MAX(IDE_NO)+1 로 채번(최소 2).
    ⚠ 같은 컬럼을 두 행이 다른 의미로 쓴다.
       자동바코드 행: IDE_FM_AMT=시작값 / IDE_TO_AMT=순번자릿수 / IDE_CP=난수자릿수
       저울 행     : IDE_FM_AMT~IDE_TO_AMT=금액 자리 / IDE_CP=바코드 전체 자릿수

선행 조건 — 아래 4개 컬럼은 매장 로컬 id_env 에만 있던 것이라 CC 에 ALTER 로 추가함
    (2026-08-10, 타입은 로컬 id_env 와 동일):
        IDE_PRE_FIX    varchar(10)   저울회사 PRE-FIX
        IDE_FM_PRE_FIX smallint      저울회사 PRE-FIX 시작자리
        IDE_FM_EXPIRY  smallint      유통기한 시작자리
        IDE_TO_EXPIRY  smallint      유통기한 종료자리
    PRE-FIX 가 비면 POS 가 저울 해석을 하지 않으므로(parse_scale_barcode) 필수 컬럼이다.

저장 필드:
    IDE_ST         = 'G'  (용도 구분. CubeStation 수신이 이 값 기준으로 교체한다)
    IDE_NM         = '저울 바코드 설정'
    IDE_PRE_FIX    = 저울회사 PRE-FIX 문자열 (예 '20'). 비어 있으면 저울 해석 안 함
    IDE_FM_PRE_FIX = PRE-FIX 시작 자리 (1-based, 0 이면 POS 에서 1 로 보정)
    IDE_FM_ID     ~ IDE_TO_ID     = 상품코드 자리
    IDE_FM_AMT    ~ IDE_TO_AMT    = 금액 자리 (시작=종료 이면 '금액 미사용')
    IDE_FM_UC     ~ IDE_TO_UC     = 단가 자리 ('H' 에서만 사용)
    IDE_FM_QTY    ~ IDE_TO_QTY    = 수량(중량) 자리 ('H' 에서만 사용)
    IDE_FM_EXPIRY ~ IDE_TO_EXPIRY = 유효기한 자리
    IDE_CP         = 바코드 전체 자릿수 (길이 게이트. 0 이면 길이 검사 안 함)
    IDE_AVB_ID     = 관리 예외 바코드, ';' 구분 (예 '880;890')
    LIVE_YN        = 'Y' 여야 POS 가 이 설정을 읽는다
"""
import pyodbc
from decimal import Decimal

IDE_ST_SCALE = 'G'
IDE_NM_SCALE = '저울 바코드 설정'

# 자동바코드 규칙이 쓰는 IDE_NO — 저울 행은 이 번호를 절대 쓰지 않는다
IDE_NO_AUTO_BARCODE = 1

# 자릿수 상한 (smallint + 실무상 바코드 최대 길이)
MAX_POS = 99

_SELECT_COLS = """
    H_ID, S_ID, B_ID, SHOP_ID, IDE_NO, IDE_ST, IDE_NM,
    IDE_FM_ID, IDE_TO_ID,
    IDE_FM_AMT, IDE_TO_AMT,
    IDE_FM_UC, IDE_TO_UC,
    IDE_FM_QTY, IDE_TO_QTY,
    IDE_FM_EXPIRY, IDE_TO_EXPIRY,
    IDE_AVB_ST, IDE_AVB_ID, IDE_CP,
    IDE_PRE_FIX, IDE_FM_PRE_FIX,
    LIVE_YN, MEMO, SORT_NO,
    CRET_USRID, CRET_DT, MOD_USRID, MOD_DT
"""

# 화면에서 넘어오는 자릿수 필드
RANGE_COLS = (
    'IDE_FM_ID', 'IDE_TO_ID',
    'IDE_FM_AMT', 'IDE_TO_AMT',
    'IDE_FM_UC', 'IDE_TO_UC',
    'IDE_FM_QTY', 'IDE_TO_QTY',
    'IDE_FM_EXPIRY', 'IDE_TO_EXPIRY',
)

# 시작/종료 짝 (검증용)
RANGE_PAIRS = (
    ('IDE_FM_ID', 'IDE_TO_ID', '상품코드'),
    ('IDE_FM_AMT', 'IDE_TO_AMT', '금액'),
    ('IDE_FM_UC', 'IDE_TO_UC', '단가'),
    ('IDE_FM_QTY', 'IDE_TO_QTY', '수량'),
    ('IDE_FM_EXPIRY', 'IDE_TO_EXPIRY', '유효기한'),
)


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _row_to_dict(cur):
    """cur.description 은 fetchone() 전에 확보 (CLAUDE.md §3)"""
    cols = [d[0] for d in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return {c: _convert_value(v) for c, v in zip(cols, row)}


def _pos(val) -> int:
    """자릿수 값 정규화 — 0 ~ MAX_POS 정수"""
    try:
        n = int(val or 0)
    except (TypeError, ValueError):
        n = 0
    return max(0, min(MAX_POS, n))


def fetch_scale_env(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """(h_id, s_id, shop_id) 스코프의 저울 바코드 설정 1건. 없으면 None."""
    sql = f"""
    SELECT TOP 1 {_SELECT_COLS}
      FROM ID_ENV WITH(NOLOCK)
     WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND IDE_ST = ?
     ORDER BY IDE_NO
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, IDE_ST_SCALE))
    return _row_to_dict(cur)


def _normalize(data: dict) -> dict:
    """저장 값 정규화 + 검증. 잘못된 값은 ValueError(한국어)."""
    out = {c: _pos(data.get(c)) for c in RANGE_COLS}

    for fm_col, to_col, label in RANGE_PAIRS:
        fm, to = out[fm_col], out[to_col]
        if to < fm:
            raise ValueError(f"{label} 자리: 종료({to})가 시작({fm})보다 작습니다.")

    out['IDE_CP'] = _pos(data.get('IDE_CP'))            # 바코드 전체 자릿수 (0=검사 안 함)
    out['IDE_FM_PRE_FIX'] = _pos(data.get('IDE_FM_PRE_FIX'))

    pre_fix = (data.get('IDE_PRE_FIX') or '').strip()
    if len(pre_fix) > 10:                                # varchar(10)
        raise ValueError("저울 PRE-FIX 는 10자 이내여야 합니다.")
    out['IDE_PRE_FIX'] = pre_fix

    avb = (data.get('IDE_AVB_ID') or '').strip()
    if len(avb) > 100:                                   # varchar(100)
        raise ValueError("관리 예외 바코드는 100자 이내여야 합니다.")
    out['IDE_AVB_ID'] = avb

    live = (data.get('LIVE_YN') or 'Y').strip().upper()
    out['LIVE_YN'] = 'Y' if live != 'N' else 'N'

    memo = data.get('MEMO')
    out['MEMO'] = memo if memo is None else str(memo)[:200]   # varchar(200)

    return out


def save_scale_env(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, b_id: str, shop_id: str,
    data: dict, user: str,
):
    """저울 바코드 설정 UPSERT 후 저장된 최종 값 반환.

    · 기존 행은 IDE_ST='G' 로 찾아 그 IDE_NO 를 그대로 UPDATE
      (PB 가 만든 행의 IDE_NO 를 보존해야 CubeStation 수신 이력과 어긋나지 않는다)
    · 신규는 스코프 내 MAX(IDE_NO)+1 (최소 2 — 1 은 자동바코드 규칙)
    """
    v = _normalize(data)
    b_id_val = (b_id or '').strip()

    cur = conn.cursor()
    cur.execute(
        """
        SELECT TOP 1 IDE_NO
          FROM ID_ENV WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND IDE_ST = ?
         ORDER BY IDE_NO
        """,
        (h_id, s_id, shop_id, IDE_ST_SCALE),
    )
    row = cur.fetchone()
    ide_no = int(row[0]) if row else None

    if ide_no is not None:
        cur.execute(
            """
            UPDATE ID_ENV
               SET IDE_NM         = ?,
                   IDE_FM_ID      = ?, IDE_TO_ID      = ?,
                   IDE_FM_AMT     = ?, IDE_TO_AMT     = ?,
                   IDE_FM_UC      = ?, IDE_TO_UC      = ?,
                   IDE_FM_QTY     = ?, IDE_TO_QTY     = ?,
                   IDE_FM_EXPIRY  = ?, IDE_TO_EXPIRY  = ?,
                   IDE_CP         = ?,
                   IDE_AVB_ID     = ?,
                   IDE_PRE_FIX    = ?, IDE_FM_PRE_FIX = ?,
                   LIVE_YN        = ?,
                   MEMO           = ?,
                   MOD_USRID      = ?,
                   MOD_DT         = GETDATE()
             WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND IDE_NO = ?
            """,
            (
                IDE_NM_SCALE,
                v['IDE_FM_ID'], v['IDE_TO_ID'],
                v['IDE_FM_AMT'], v['IDE_TO_AMT'],
                v['IDE_FM_UC'], v['IDE_TO_UC'],
                v['IDE_FM_QTY'], v['IDE_TO_QTY'],
                v['IDE_FM_EXPIRY'], v['IDE_TO_EXPIRY'],
                v['IDE_CP'],
                v['IDE_AVB_ID'],
                v['IDE_PRE_FIX'], v['IDE_FM_PRE_FIX'],
                v['LIVE_YN'],
                v['MEMO'],
                user,
                h_id, s_id, shop_id, ide_no,
            ),
        )
    else:
        # 스코프 내 다음 IDE_NO (1 은 자동바코드 규칙 전용이라 최소 2)
        cur.execute(
            """
            SELECT ISNULL(MAX(IDE_NO), ?) + 1
              FROM ID_ENV WITH(NOLOCK)
             WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
            """,
            (IDE_NO_AUTO_BARCODE, h_id, s_id, shop_id),
        )
        r = cur.fetchone()
        next_no = int(r[0]) if r and r[0] is not None else IDE_NO_AUTO_BARCODE + 1
        if next_no <= IDE_NO_AUTO_BARCODE:
            next_no = IDE_NO_AUTO_BARCODE + 1

        cur.execute(
            """
            INSERT INTO ID_ENV
              (H_ID, S_ID, B_ID, SHOP_ID, IDE_NO, IDE_ST, IDE_NM,
               IDE_FM_ID, IDE_TO_ID, IDE_FM_AMT, IDE_TO_AMT,
               IDE_FM_UC, IDE_TO_UC, IDE_FM_QTY, IDE_TO_QTY,
               IDE_FM_EXPIRY, IDE_TO_EXPIRY,
               IDE_CP, IDE_AVB_ID, IDE_PRE_FIX, IDE_FM_PRE_FIX,
               LIVE_YN, MEMO, CRET_USRID, CRET_DT)
            VALUES (?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, GETDATE())
            """,
            (
                h_id, s_id, b_id_val, shop_id, next_no, IDE_ST_SCALE, IDE_NM_SCALE,
                v['IDE_FM_ID'], v['IDE_TO_ID'], v['IDE_FM_AMT'], v['IDE_TO_AMT'],
                v['IDE_FM_UC'], v['IDE_TO_UC'], v['IDE_FM_QTY'], v['IDE_TO_QTY'],
                v['IDE_FM_EXPIRY'], v['IDE_TO_EXPIRY'],
                v['IDE_CP'], v['IDE_AVB_ID'], v['IDE_PRE_FIX'], v['IDE_FM_PRE_FIX'],
                v['LIVE_YN'], v['MEMO'], user,
            ),
        )

    conn.commit()
    return fetch_scale_env(conn, h_id, s_id, shop_id)
