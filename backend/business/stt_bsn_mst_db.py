"""
stt_bsn_mst_db.py  –  마감 매출 분석 DB 함수

PB 원본: d_stt_bsn_mst
- stt_bsn_mst ⟕ shop ⟕ subsidiary 조인
- conn 객체를 직접 받아 common_db.get_db() Depends 패턴과 연동

조회 외에 엑셀 일괄 등록(INSERT) / 선택 행 삭제(DELETE) 함수를 함께 제공한다.
- 등록: STT_BSN_MST 한 테이블만 INSERT
- 삭제: 선택한 매장·일자의 매출 원장(BSN_*)과 마감 집계(STT_BSN_*) 전체 (→ _SALES_DEL_TABLES)
"""

import logging
import pyodbc
from datetime import datetime, date, timedelta
from typing import List, Dict, Any, Iterable, Optional

log = logging.getLogger(__name__)

# 마감 매출 삭제 때 함께 지우는 본사 서버 매출 테이블 (자식 → 부모 순, STT_BSN_MST 는 맨 마지막)
#   POS 가 본사로 올리는 매출 테이블 전체 — CubeStation 기준
#     실시간 전송(realtime_trans.py)  : BSN_MST · BSN_GD · BSN_CRG · BSN_DST
#     마감 전송(kiosk_settle_trans.py): STT_BSN_MST · GD · CRG · DST · TM · STBMR, BSN_GD_GDS
#   STT_BSN_MST 를 마지막에 지워, 중간에 실패해도 조회 화면에 행이 남아 다시 삭제할 수 있다.
#   외상(BSN_CS_TICK)·기타 결제(BSN_ETC_CRG)·고객 포인트·선불카드·재고(STOCK_BOOK)는 대상 아님
#   (CubeStation 매출삭제 bsn_delete_db.py 와 같은 범위).
_SALES_DEL_TABLES = (
    "BSN_GD_GDS", "BSN_DST", "BSN_CRG", "BSN_GD", "BSN_MST",
    "STT_BSN_GD", "STT_BSN_CRG", "STT_BSN_DST", "STT_BSN_TM", "STT_BSN_STBMR",
    "STT_BSN_MST",
)
# 한 문장에서 지우는 최대 행수 — 행 잠금이 5,000개를 넘어 테이블 잠금으로 번지지 않게 나눠 지운다
_DEL_CHUNK = 1000
# 한 번에 삭제할 수 있는 기간 (선택한 행의 가장 이른 일자 ~ 가장 늦은 일자) — 프론트 SttBsnMst.jsx DEL_MAX_DAYS 와 같게
_DEL_MAX_DAYS = 31


def fetch_stt_bsn_mst(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    b_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> List[Dict[str, Any]]:
    """
    마감 매출 분석 조회

    PB의 d_stt_bsn_mst DataWindow SQL 변환:
    - 정렬: subsidiary.sort_no → shop.s_id → shop.sort_no → shop_id → bsn_dt
    """
    cur = conn.cursor()
    cur.execute(
        """
        SELECT
            m.SHOP_ID,
            m.BSN_DT,
            m.SB_STT_YN,
            m.SB_FM_CASH_AMT,
            m.SB_TO_CASH_AMT,
            m.SB_MOD_YN,
            m.SB_FM_DT,
            m.SB_TO_DT,
            m.SB_RTN_AMT,
            m.SB_AMT,
            m.SB_CCL_AMT,
            m.SB_GD_DST_AMT,
            m.SB_DST_AMT,
            m.SB_REAL_AMT,
            m.SB_VOS_AMT,
            m.SB_TAX_AMT,
            m.SB_TAXF_AMT,
            m.SB_TRD_AMT,
            m.SB_ENV_AMT,
            m.SB_SVC_CRG_AMT,
            m.SB_RCB_AMT,
            m.SB_CASH_AMT,
            m.SB_CRT_AMT,
            m.SB_VCR_AMT,
            m.SB_TICK_AMT,
            m.SB_PNT_AMT,
            m.SB_CS_PNT_AMT,
            m.SB_OLN_AMT,
            m.SB_CCL_CNT,
            m.SB_RTN_CNT,
            m.SB_ORD_CNT,
            m.SB_SHOP_CNT,
            m.SB_PKG_CNT,
            m.SB_DLR_CNT,
            m.SB_CASH_RCT_CNT,
            m.SB_EPSE_AMT,
            m.SB_TICK_IN_AMT,
            m.SB_CASH_RCT_AMT,
            m.SB_ETC_AMT,
            m.SB_IVT_AMT,
            m.SB_VST_CNT,
            m.SB_VST_1ST_CNT,
            m.SB_VST_2ND_CNT,
            m.SB_TB_TRV_PER,
            m.SB_DT,
            m.LIVE_YN,
            m.SB_VCR_IN_AMT,
            m.SB_MLT_AMT,
            ISNULL(m.SB_ETC_IN_AMT, 0) AS SB_ETC_IN_AMT,
            m.SB_TRN_DT,          -- [CCSFG] PB d_stt_bsn_mst '전송 일시'
            m.CRET_DT,
            sh.SHOP_NM,
            sh.S_ID
        FROM STT_BSN_MST m WITH(NOLOCK)
        INNER JOIN SHOP sh WITH(NOLOCK)
            ON m.H_ID = sh.H_ID
           AND m.S_ID = sh.S_ID
           AND m.SHOP_ID = sh.SHOP_ID
        INNER JOIN SUBSIDIARY sub WITH(NOLOCK)
            ON sub.H_ID = sh.H_ID
           AND sub.S_ID = sh.S_ID
        WHERE sh.H_ID = ?
          AND sh.S_ID    = CASE ISNULL(?, '') WHEN '' THEN sh.S_ID ELSE ? END
          AND ISNULL(sh.B_ID, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(sh.B_ID, '') ELSE ISNULL(?, '') END
          AND sh.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN sh.SHOP_ID ELSE ? END
          AND m.BSN_DT BETWEEN ? AND ?
        ORDER BY
            ISNULL(sub.SORT_NO, 0),
            sh.S_ID,
            ISNULL(sh.SORT_NO, 0),
            m.SHOP_ID,
            m.BSN_DT
        """,
        h_id,
        s_id, s_id,
        b_id, b_id,
        shop_id, shop_id,
        fm_dt, to_dt,
    )

    columns = [desc[0].lower() for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        item = {}
        for i, col_name in enumerate(columns):
            val = row[i]
            # datetime → ISO 문자열 변환
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            item[col_name] = val
        rows.append(item)

    return rows


# ══════════════════════════════════════════════════════════════════
#  엑셀 일괄 등록 / 삭제  (대리점 이상 권한 전용 – 라우터에서 검사)
# ══════════════════════════════════════════════════════════════════

# ── STT_BSN_MST 컬럼 분류 (PB 원본 d_stt_bsn_mst.srd 의 컬럼 정의 기준) ──

# 금액(decimal) – 값이 없으면 0
_AMT_COLS = (
    'SB_AMT', 'SB_RTN_AMT', 'SB_CCL_AMT', 'SB_GD_DST_AMT', 'SB_DST_AMT', 'SB_REAL_AMT',
    'SB_VOS_AMT', 'SB_TAX_AMT', 'SB_TAXF_AMT', 'SB_TRD_AMT', 'SB_ENV_AMT', 'SB_SVC_CRG_AMT',
    'SB_RCB_AMT', 'SB_CASH_AMT', 'SB_CRT_AMT', 'SB_VCR_AMT', 'SB_TICK_AMT', 'SB_PNT_AMT',
    'SB_CS_PNT_AMT', 'SB_OLN_AMT', 'SB_ETC_AMT', 'SB_MLT_AMT', 'SB_MLT_CNT', 'SB_IVT_AMT',
    'SB_EPSE_AMT', 'SB_REAPL_AMT', 'SB_TICK_IN_AMT', 'SB_VCR_IN_AMT', 'SB_ETC_IN_AMT',
    'SB_CASH_RCT_AMT', 'SB_CASH_BLC_AMT', 'SB_FM_CASH_AMT', 'SB_TO_CASH_AMT', 'SB_TB_TRV_PER',
)

# 건수(long) – 값이 없으면 0
_CNT_COLS = (
    'SB_CCL_CNT', 'SB_RTN_CNT', 'SB_ORD_CNT', 'SB_SHOP_CNT', 'SB_PKG_CNT', 'SB_DLR_CNT',
    'SB_CASH_RCT_CNT', 'SB_VST_CNT', 'SB_VST_1ST_CNT', 'SB_VST_2ND_CNT', 'SORT_NO',
)

# Y/N 플래그(char(1)) – 값이 없으면 기본값
_YN_COLS = {
    'SB_STT_YN': 'Y',   # 마감 여부
    'SB_MOD_YN': 'N',   # 마감 후 수정
    'SB_TRN_YN': 'N',   # 전송 여부
    'LIVE_YN':   'Y',   # 사용 여부
}

# 일시(datetime) – 값이 없으면 NULL
_DTM_COLS = ('SB_FM_DT', 'SB_TO_DT', 'SB_DT', 'CRET_DT')

# 문자열 – 값이 없으면 NULL, 지정 길이로 자름
_STR_COLS = {
    'SB_FM_SUSER_ID': 10, 'SB_TO_SUSER_ID': 10, 'SB_USRID': 10,
    'WT_ID': 10, 'MEMO': 2000, 'INFO': 200,
}


def _parse_date(val) -> Optional[date]:
    """엑셀·프론트에서 넘어온 일자 값을 date로 변환. 실패 시 None."""
    if val is None or val == '':
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    s = str(val).strip().replace('/', '-').replace('.', '-')
    s = s.replace('T', ' ').split(' ')[0]
    digits = s.replace('-', '')
    try:
        if len(digits) == 8 and digits.isdigit():
            return date(int(digits[:4]), int(digits[4:6]), int(digits[6:8]))
        return datetime.strptime(s, '%Y-%m-%d').date()
    except (ValueError, TypeError):
        return None


def _parse_datetime(val) -> Optional[datetime]:
    """일시 컬럼용 변환. 시간이 없으면 00:00:00. 실패 시 None."""
    if val is None or val == '':
        return None
    if isinstance(val, datetime):
        return val
    if isinstance(val, date):
        return datetime(val.year, val.month, val.day)
    s = str(val).strip().replace('T', ' ')
    for fmt, ln in (('%Y-%m-%d %H:%M:%S', 19), ('%Y-%m-%d %H:%M', 16), ('%Y-%m-%d', 10)):
        try:
            return datetime.strptime(s[:ln], fmt)
        except (ValueError, TypeError):
            continue
    d = _parse_date(val)
    return datetime(d.year, d.month, d.day) if d else None


def _bind_dt(d: date) -> datetime:
    """date → datetime 변환 (자정).

    운영 서버의 레거시 'SQL Server' ODBC 드라이버는 ODBC 3.0 의 SQL_TYPE_DATE 를
    구현하지 않아 datetime.date 를 그대로 바인딩하면
    HYC00 '선택 기능을 구현하지 않았습니다 (SQLBindParameter)' 오류가 난다.
    SQL_TIMESTAMP(datetime)로 넘겨야 한다.
    """
    return datetime(d.year, d.month, d.day)


def _to_num(val, as_int: bool = False):
    """숫자 변환. 콤마·공백 제거. 실패 시 0."""
    if val is None or val == '':
        return 0
    if isinstance(val, (int, float)):
        return int(val) if as_int else val
    s = str(val).strip().replace(',', '').replace(' ', '')
    if s == '':
        return 0
    try:
        num = float(s)
    except (ValueError, TypeError):
        return 0
    return int(round(num)) if as_int else num


def _cap_errors(errors: List[str], limit: int = 200) -> List[str]:
    """오류가 수천 건이면 응답이 과도하게 커지므로 앞부분만 남기고 요약한다."""
    if len(errors) <= limit:
        return errors
    return errors[:limit] + [f"… 외 {len(errors) - limit}건"]


def fetch_shop_map(conn: pyodbc.Connection, h_id: str, s_id: str) -> Dict[str, str]:
    """브랜드에 속한 매장 목록 {shop_id: shop_nm} – 엑셀 매장코드 검증·표시용"""
    cur = conn.cursor()
    cur.execute(
        "SELECT SHOP_ID, ISNULL(SHOP_NM, SHOP_ID) "
        "  FROM SHOP WITH(NOLOCK) "
        " WHERE H_ID = ? AND S_ID = ?",
        h_id, s_id,
    )
    return {
        (r[0] or '').strip(): (r[1] or '').strip()
        for r in cur.fetchall()
    }


def fetch_existing_keys(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_ids: Iterable[str],
    fm_dt: date,
    to_dt: date,
) -> set:
    """이미 등록된 (매장, 일자) 키 집합 – 'shop_id|YYYY-MM-DD' 형태로 반환.

    엑셀에 들어있는 매장·기간 범위로만 조회하여 풀스캔을 피한다.
    (H_ID, S_ID, SHOP_ID, BSN_DT) 인덱스를 타도록 WHERE 순서를 맞췄다.
    """
    ids = sorted({(s or '').strip() for s in shop_ids if (s or '').strip()})
    if not ids or not fm_dt or not to_dt:
        return set()

    cur = conn.cursor()
    found = set()
    CHUNK = 200   # IN 절 파라미터 상한 방지
    for i in range(0, len(ids), CHUNK):
        part = ids[i:i + CHUNK]
        marks = ', '.join(['?'] * len(part))
        cur.execute(
            f"""
            SELECT SHOP_ID, CONVERT(char(10), BSN_DT, 23)
              FROM STT_BSN_MST WITH(NOLOCK)
             WHERE H_ID = ? AND S_ID = ?
               AND SHOP_ID IN ({marks})
               AND BSN_DT >= ? AND BSN_DT < ?
            """,
            h_id, s_id, *part,
            _bind_dt(fm_dt), _bind_dt(to_dt + timedelta(days=1)),
        )
        for r in cur.fetchall():
            found.add(f"{(r[0] or '').strip()}|{r[1]}")
    return found


def validate_excel_rows(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    keys: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """엑셀 미리보기 검증용 – 매장 목록과 이미 등록된 키를 한 번에 돌려준다.

    keys: [{shop_id, bsn_dt}, ...]
    반환: {"shops": {shop_id: shop_nm}, "existing": ["shop_id|YYYY-MM-DD", ...]}
    """
    shops = fetch_shop_map(conn, h_id, s_id)

    shop_ids, dates = set(), []
    for k in keys or []:
        sid = str(k.get('shop_id') or '').strip()
        d = _parse_date(k.get('bsn_dt'))
        if sid:
            shop_ids.add(sid)
        if d:
            dates.append(d)

    existing = set()
    if shop_ids and dates:
        existing = fetch_existing_keys(conn, h_id, s_id, shop_ids, min(dates), max(dates))

    return {"shops": shops, "existing": sorted(existing)}


def bulk_insert_stt_bsn_mst(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    rows: List[Dict[str, Any]],
    username: str,
    chunk: int = 500,
) -> Dict[str, Any]:
    """마감 매출 엑셀 일괄 등록 (INSERT 전용).

    - (매장, 일자)가 이미 있으면 건너뛰고 오류 목록에 담는다 (덮어쓰기 금지).
    - 엑셀 안에서 중복된 (매장, 일자)도 첫 행만 등록하고 나머지는 건너뛴다.
    - 1,000건 넘는 대량 등록을 고려해 chunk 단위로 커밋한다.
    """
    cur = conn.cursor()

    shops = fetch_shop_map(conn, h_id, s_id)

    # 엑셀 전체 범위의 기존 키를 미리 한 번에 조회 (행마다 SELECT 금지)
    shop_ids, dates = set(), []
    for r in rows:
        sid = str(r.get('SHOP_ID') or r.get('shop_id') or '').strip()
        d = _parse_date(r.get('BSN_DT') or r.get('bsn_dt'))
        if sid:
            shop_ids.add(sid)
        if d:
            dates.append(d)
    existing = (fetch_existing_keys(conn, h_id, s_id, shop_ids, min(dates), max(dates))
                if shop_ids and dates else set())

    inserted = 0
    skipped = 0
    errors: List[str] = []
    seen = set()          # 엑셀 내 중복 방지
    pending = 0

    for idx, row in enumerate(rows, 1):
        # 키 대소문자 무관하게 접근
        src = {str(k).upper(): v for k, v in row.items() if not str(k).startswith('_')}

        shop_id = str(src.get('SHOP_ID') or '').strip()
        bsn_dt = _parse_date(src.get('BSN_DT'))

        if not shop_id:
            errors.append(f"{idx}행: 매장코드가 비어 있습니다.")
            skipped += 1
            continue
        if shop_id not in shops:
            errors.append(f"{idx}행: 매장코드 '{shop_id}' 는 이 브랜드에 없습니다.")
            skipped += 1
            continue
        if not bsn_dt:
            errors.append(f"{idx}행 [{shop_id}]: 일자 형식이 올바르지 않습니다.")
            skipped += 1
            continue

        key = f"{shop_id}|{bsn_dt.isoformat()}"
        if key in seen:
            errors.append(f"{idx}행 [{shop_id} {bsn_dt}]: 엑셀 안에 같은 매장·일자가 중복되어 건너뜁니다.")
            skipped += 1
            continue
        if key in existing:
            errors.append(f"{idx}행 [{shop_id} {bsn_dt}]: 이미 등록된 마감 자료입니다. 먼저 삭제 후 등록하세요.")
            skipped += 1
            continue

        # ── 컬럼 값 구성 ──
        vals: Dict[str, Any] = {
            'H_ID': h_id, 'S_ID': s_id, 'SHOP_ID': shop_id, 'BSN_DT': _bind_dt(bsn_dt),
        }
        for col in _AMT_COLS:
            vals[col] = _to_num(src.get(col))
        for col in _CNT_COLS:
            vals[col] = _to_num(src.get(col), as_int=True)
        for col, default in _YN_COLS.items():
            v = str(src.get(col) or '').strip().upper()
            vals[col] = v if v in ('Y', 'N') else default
        for col in _DTM_COLS:
            vals[col] = _parse_datetime(src.get(col))
        for col, maxlen in _STR_COLS.items():
            v = src.get(col)
            v = str(v).strip() if v not in (None, '') else None
            vals[col] = v[:maxlen] if v else None

        # 개점 시간(CRET_DT)이 비어 있으면 해당 영업일 00시로 채운다
        if vals.get('CRET_DT') is None:
            vals['CRET_DT'] = datetime(bsn_dt.year, bsn_dt.month, bsn_dt.day)

        user_id = str(username or '')[:20]
        vals['CRET_USRID'] = user_id
        vals['MOD_USRID'] = user_id

        cols = list(vals.keys())
        marks = ', '.join(['?'] * len(cols))
        try:
            cur.execute(
                f"INSERT INTO STT_BSN_MST ({', '.join(cols)}, MOD_DT) "
                f"VALUES ({marks}, GETDATE())",
                *[vals[c] for c in cols],
            )
        except pyodbc.Error as e:
            errors.append(f"{idx}행 [{shop_id} {bsn_dt}]: 등록 실패 - {str(e)[:200]}")
            skipped += 1
            continue

        seen.add(key)
        inserted += 1
        pending += 1
        if pending >= chunk:
            conn.commit()
            pending = 0

    conn.commit()
    return {"inserted": inserted, "skipped": skipped, "errors": _cap_errors(errors)}


def _date_runs(dates: Iterable[date]) -> List[List[date]]:
    """일자 목록을 연속 구간 [[시작일, 끝일], ...] 으로 묶는다."""
    runs: List[List[date]] = []
    for d in sorted(set(dates)):
        if runs and d == runs[-1][1] + timedelta(days=1):
            runs[-1][1] = d
        else:
            runs.append([d, d])
    return runs


def _delete_sales_range(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: date, to_dt: date,
    detail: Dict[str, int],
) -> int:
    """한 매장의 [fm_dt, to_dt] 매출 테이블 전체 삭제. 지운 행수는 detail 에 누적, STT_BSN_MST 행수 반환.

    테이블마다 _DEL_CHUNK 행씩 지우고 바로 커밋한다. 다시 실행하면 남은 행만 지우므로
    중간에 실패해도 재시도하면 끝까지 지워진다.
    """
    cur = conn.cursor()
    params = (h_id, s_id, shop_id, _bind_dt(fm_dt), _bind_dt(to_dt + timedelta(days=1)))
    before = detail["STT_BSN_MST"]
    for tbl in _SALES_DEL_TABLES:
        while True:
            cur.execute(
                f"DELETE TOP ({_DEL_CHUNK}) FROM {tbl} "
                " WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? "
                "   AND BSN_DT >= ? AND BSN_DT < ?",
                *params,
            )
            n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
            conn.commit()
            detail[tbl] += n
            if n < _DEL_CHUNK:
                break
    return detail["STT_BSN_MST"] - before


def bulk_delete_stt_bsn_mst(
    conn: pyodbc.Connection,
    h_id: str,
    keys: List[Dict[str, Any]],
    default_s_id: str = "",
    username: str = "",
) -> Dict[str, Any]:
    """선택한 (브랜드, 매장, 일자)의 마감 매출과 그날의 매출 원장·마감 집계 전체 삭제.

    - 대상 테이블: _SALES_DEL_TABLES
    - 같은 매장의 연속된 일자는 한 구간으로 묶어 지운다 (매장 여러 곳 × 한 달 선택 시 문장 수 절감).
    - BSN_DT가 datetime이라 시:분이 섞여 있어도 지워지도록 [시작일, 끝일+1) 범위로 비교한다.
    - 선택 기간이 _DEL_MAX_DAYS 를 넘으면 아무것도 지우지 않고 ValueError.
    """
    errors: List[str] = []
    detail: Dict[str, int] = {t: 0 for t in _SALES_DEL_TABLES}

    groups: Dict[tuple, List[date]] = {}
    for idx, k in enumerate(keys or [], 1):
        s_id = str(k.get('s_id') or default_s_id or '').strip()
        shop_id = str(k.get('shop_id') or '').strip()
        bsn_dt = _parse_date(k.get('bsn_dt'))

        if not s_id or not shop_id or not bsn_dt:
            errors.append(f"{idx}번째: 브랜드·매장·일자 값이 올바르지 않아 건너뜁니다.")
            continue
        groups.setdefault((s_id, shop_id), []).append(bsn_dt)

    all_dates = [d for dates in groups.values() for d in dates]
    if all_dates and (max(all_dates) - min(all_dates)).days + 1 > _DEL_MAX_DAYS:
        raise ValueError(
            f"삭제 기간은 최대 {_DEL_MAX_DAYS}일(1개월)입니다. "
            f"선택한 기간: {min(all_dates)} ~ {max(all_dates)}"
        )

    for (s_id, shop_id), dates in groups.items():
        for fm_dt, to_dt in _date_runs(dates):
            label = f"[{shop_id} {fm_dt}]" if fm_dt == to_dt else f"[{shop_id} {fm_dt}~{to_dt}]"
            try:
                cnt = _delete_sales_range(conn, h_id, s_id, shop_id, fm_dt, to_dt, detail)
            except pyodbc.Error as e:
                conn.rollback()
                errors.append(f"{label}: 삭제 실패 - {str(e)[:200]}")
                continue

            days = (to_dt - fm_dt).days + 1
            if cnt == 0:
                errors.append(f"{label}: 마감 자료가 이미 없습니다.")
            elif cnt < days:
                errors.append(f"{label}: {days}일 중 {days - cnt}일은 마감 자료가 이미 없었습니다.")

    log.warning("[마감 매출 삭제] %s: h_id=%s 매장 %d곳 · 삭제 %s",
                username, h_id, len(groups), {t: n for t, n in detail.items() if n})
    return {
        "deleted": detail["STT_BSN_MST"],
        "detail": detail,
        "errors": _cap_errors(errors),
    }
