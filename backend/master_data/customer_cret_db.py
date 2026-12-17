"""
고객 관리 등록 - DB 함수 (PB w_customer_cret / d_customer_cret 변환)

개인정보 보호 설계 적용 (docs/고객관리_개인정보보호_설계.md):
  - 이식 제외: cs_rgst_nb(주민/사업자번호), cs_bank_nb(계좌) → SELECT·INSERT·UPDATE 어디서도 다루지 않음
  - 마스킹: 라우터에서 mask_customer() 로 처리 (여기서는 원본 SELECT)
  - 서버 검색 + 건수 상한(TOP) — PB의 전체 retrieve 후 클라이언트 Filter() 방식 금지(대량 노출 방지)
"""
import pyodbc
from decimal import Decimal

from master_data.customer_minor_cret_db import get_or_create_default_minor

# 목록 최대 반환 건수 (초과 시 truncated=True → 검색 조건 좁히도록 유도)
# [2026-12-17 신화푸드 회신] '최대 조회치로' — 1만 건에서 올림. 한 매장 고객은 모두 들어가고(서현궁 1만 7천 명), 브랜드 전체(한식사업부 30만 명 넘음)는
#   한 줄이 약 0.9KB 라 다 보내면 응답이 수백 MB → 서버(DB 와 같은 기계) 메모리를 지키려고 상한을 둔다. 고객 찾기는 칸이 적어 더 크게.
MAX_LIST_ROWS = 50000
MAX_PICK_ROWS = 100000

# 저장 배치 커밋 단위. 이 건수마다 commit 하여 단일 거대 트랜잭션을 방지한다.
# (대량 등록 시 ① 504 후에도 부분 저장 보존 ② 막판 실패로 전체 롤백되는 사고 방지
#  ③ 트랜잭션 로그·락 점유 최소화). 프론트 청크 전송 단위와 맞춰 둠.
# ※ executemany/fast_executemany 는 운영서버 레거시 'SQL Server' 드라이버 + pyodbc 5.x
#   바인딩 버그(→ goods_cret_db._exec_nvarchar_safe 주석 참고) 때문에 사용하지 않고,
#   행별 execute + 배치 commit 로 동일 목적(안전한 대량 저장)을 달성한다.
SAVE_BATCH = 1000


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _to_num(v):
    """문자/콤마/빈값 → 숫자(없으면 0). 포인트 잔액 이관용."""
    s = str(v if v is not None else '').replace(',', '').strip()
    if s == '':
        return 0
    try:
        f = float(s)
        return int(f) if f == int(f) else f
    except (ValueError, TypeError):
        return 0


def _rows_to_dicts(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


# ────────────────── 분류(csmr_id) 드롭다운 ──────────────────

def fetch_minor_options(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """고객 분류(customer_minor) 드롭다운. shop_id 'ALL'이면 브랜드 전체에서 중복 제거."""
    sql = """
    SELECT csmr_id, csmr_nm, ISNULL(sort_no, 888) AS sort_no
    FROM customer_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND (? = 'ALL' OR shop_id IN ('ALL', ?))
        AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY ISNULL(sort_no, 888), csmr_id
    """
    cur = conn.cursor()
    # [2026-12-17] 분류는 브랜드 공통(shop_id='ALL')으로 저장된다 — 매장을 고르면 그 매장 줄만 찾아 분류명이 비던 것
    cur.execute(sql, (h_id, s_id, shop_id or 'ALL', shop_id or 'ALL'))
    rows = _rows_to_dicts(cur)
    # ALL 조회 시 매장별 동일 csmr_id 중복 제거
    seen = {}
    for r in rows:
        seen.setdefault(r['csmr_id'], {'csmr_id': r['csmr_id'], 'csmr_nm': r['csmr_nm']})
    return list(seen.values())


# ────────────────── 목록 조회 ──────────────────

def fetch_customer_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        csmr_id: str = '', status: str = 'A',
                        kw_nm: str = '', kw_tel: str = '', kw_id: str = '',
                        fm_dt: str = '', to_dt: str = '', pick: bool = False):
    """
    고객 목록 조회. (cs_rgst_nb·cs_bank_nb 제외)
    pick=True: 고객 찾기용 — 목록에 쓰는 칸만 읽는다 (business/customer_rtv_common.search_customers)
    status: 'A'=전체 / 'Y'=가입 / 'N'=탈퇴
    반환: (rows, truncated)
    """
    limit = MAX_PICK_ROWS if pick else MAX_LIST_ROWS
    kw_tel_digits = ''.join(c for c in (kw_tel or '') if c.isdigit())

    # TOP 건수는 서버 상수(사용자 입력 아님) → 인라인 (레거시 드라이버 TOP 파라미터 회피)
    # 매장명은 줄마다 찾지 않고 브랜드 매장 목록을 한 번 읽어 붙인다
    all_shops = shop_id == 'ALL'     # 빈 값은 전체가 아님(결과 없음) — 매장이 빠진 요청이 브랜드 전체를 받지 않게
    shop_cond = '' if all_shops else 'AND c.shop_id = ?'     # (H_ID, S_ID, SHOP_ID) 인덱스를 매장까지 쓰게 — CASE 식이면 브랜드까지만 찾음
    detail_cols = '' if pick else """,
        c.cs_card_nb,
        c.cs_1st_tel, c.cs_2nd_tel,
        ISNULL(c.cs_mail_id, '')
            + CASE WHEN ISNULL(c.cs_mail_com, '') <> '' THEN '@' + c.cs_mail_com ELSE '' END AS cs_mail_id,
        c.cs_mail_rcv_yn, c.cs_sms_rcv_yn, c.cs_info_rcv_yn,
        c.cs_sex, c.cs_bir_yr, c.cs_bir_md, c.cs_bir_sl, c.cs_mry_yn,
        c.cs_1st_anr_yr, c.cs_1st_anr_md,
        c.cs_postcode, c.cs_1st_ads_info, c.cs_2nd_ads_info, c.cs_3rd_ads_info, c.cs_4th_ads_info, c.cs_etc_ads_info,
        CASE WHEN LTRIM(RTRIM(ISNULL(c.cs_join_st, 'P'))) = '' THEN 'C' ELSE ISNULL(c.cs_join_st, 'C') END AS cs_join_st,
        c.cs_note, c.memo,
        c.cs_noadd_pnt_yn,
        ISNULL(c.cs_bsn_amt, 0)        AS cs_bsn_amt,
        ISNULL(c.cs_vst_cnt, 0)        AS cs_vst_cnt,
        c.cs_vst_dt,
        ISNULL(c.cs_add_pnt, 0)        AS cs_add_pnt,
        ISNULL(c.cs_use_pnt, 0)        AS cs_use_pnt,
        ISNULL(c.cs_shop_tick_amt, 0)  AS cs_shop_tick_amt,
        c.cs_bsn_fm_dt,
        c.cret_usrid, c.cret_dt, c.mod_usrid, c.mod_dt"""
    sql = f"""
    SELECT TOP ({limit + 1})
        c.h_id, c.s_id, c.cs_id, c.shop_id,
        c.cs_nm, c.csmr_id, c.cs_mst_tel, c.live_yn,
        ISNULL(c.cs_avb_pnt, 0)        AS cs_avb_pnt{detail_cols}
    FROM customer c WITH(NOLOCK)
    WHERE c.h_id = ?
        AND c.s_id = ?
        {shop_cond}
        AND ISNULL(c.csmr_id, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(c.csmr_id, '') ELSE ? END
        AND (? = 'A' OR ISNULL(c.live_yn, 'Y') = ?)
        AND (? = '' OR c.cs_nm LIKE '%' + ? + '%')
        AND (? = '' OR REPLACE(ISNULL(c.cs_mst_tel, ''), '-', '') LIKE '%' + ? + '%')
        AND (? = '' OR c.cs_id LIKE '%' + ? + '%')
        AND (? = '' OR c.cs_bsn_fm_dt >= ?)
        AND (? = '' OR c.cs_bsn_fm_dt < DATEADD(DAY, 1, ?))
    ORDER BY c.cs_nm, c.shop_id, c.cs_id
    """
    params = (
        h_id,
        s_id,
        *(() if all_shops else (shop_id,)),
        csmr_id, csmr_id,
        status, status,
        kw_nm, kw_nm,
        kw_tel_digits, kw_tel_digits,
        kw_id, kw_id,
        fm_dt, fm_dt,
        to_dt, to_dt,
    )
    cur = conn.cursor()
    cur.execute(sql, params)
    rows = _rows_to_dicts(cur)
    cur.execute("SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", (h_id, s_id))
    shop_nms = {(r[0] or '').strip(): r[1] for r in cur.fetchall()}
    for r in rows:
        r['shop_nm'] = shop_nms.get((r['shop_id'] or '').strip())

    truncated = len(rows) > limit
    if truncated:
        rows = rows[:limit]
    return rows, truncated


# ────────────────── cs_id 채번 ('C' + 5자리, h_id 단위) ──────────────────

def _fetch_max_cs_num(conn: pyodbc.Connection, h_id: str) -> int:
    """
    PB ue_dw_validation 채번 규칙: 'C' + 5자리. h_id 범위에서 현재 MAX 순번(int) 반환(없으면 0).

    ⚠ 반드시 저장 루프 시작 전 **1회만** 호출하고, 이후 신규 행마다 Python 에서 +1 증가시킬 것.
    행마다 호출하면 h_id 단위 풀스캔을 반복해 대량 등록 시 504(타임아웃)를 유발한다.
    `LEFT/SUBSTRING` 대신 `cs_id LIKE 'C[0-9]...'` 로 'C' prefix seek 가능하게 작성(SARGable).
    cs_id 가 6자리 고정폭 zero-pad 이므로 문자열 MAX == 숫자 MAX.
    """
    sql = """
    SELECT ISNULL(MAX(cs_id), 'C00000')
    FROM customer WITH(NOLOCK)
    WHERE h_id = ?
        AND cs_id LIKE 'C[0-9][0-9][0-9][0-9][0-9]'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id,))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'C00000'
    try:
        return int(max_id[1:6])
    except (ValueError, IndexError):
        return 0


def _split_email(combined: str):
    """SELECT에서 합쳐진 'id@domain' → (cs_mail_id, cs_mail_com)"""
    s = (combined or '').strip()
    if '@' in s:
        local, domain = s.split('@', 1)
        return local.strip(), domain.strip()
    return s, ''


# ────────────────── 일괄등록 중복 검사 (저장 전 1회) ──────────────────

# IN 목록 1회당 개수 (SQL Server 파라미터 한도 2,100 이내)
_IN_CHUNK = 1000


def _tel_key(v) -> str:
    """전화번호 비교용 — 숫자만 남긴다 (010-1234-5678 == 01012345678)."""
    return ''.join(ch for ch in str(v or '') if ch.isdigit())


def find_bulk_duplicates(conn: pyodbc.Connection, h_id: str, s_id: str,
                         rows: list, limit: int = 30) -> dict:
    """
    고객 일괄등록 저장 전 고객ID·전화번호 중복 검사. 한 건이라도 있으면 프론트가 전체 저장을 막는다.
    (저장은 1,000건 청크로 나눠 커밋하므로, 전체를 막으려면 저장 시작 전에 한꺼번에 확인해야 한다)

      ① 목록 안 중복: 같은 고객ID / 같은 전화번호가 2행 이상
      ② 기존 고객과 중복
         - 고객ID: 본사 전체 (customer PK = h_id + cs_id)
         - 전화번호: 같은 브랜드의 사용 중 고객 (탈퇴 고객 번호는 재가입 허용)
    전화번호는 숫자만 비교. customer.cs_mst_tel 에 인덱스가 없어 브랜드 고객 번호를 1회 읽어
    Python 에서 대조한다 (행마다 조회 금지 — 대량 등록 시 반복 스캔).

    rows: [{'row': 목록 행번호, 'cs_id': ..., 'cs_mst_tel': ...}]
    반환: {'count': 전체 건수, 'items': [{'row', 'field', 'value', 'reason'}] (행번호 순, 최대 limit건)}
    """
    items = []

    def add(row_no, field, value, reason):
        items.append({'row': row_no, 'field': field, 'value': value, 'reason': reason})

    # ① 목록 안 — 값별 첫 행번호. 고객ID 는 대소문자 구분 없이 (DB 정렬 규칙과 동일)
    first_id, first_tel = {}, {}
    for r in rows:
        no = r.get('row')
        cid = str(r.get('cs_id') or '').strip()
        tel_raw = str(r.get('cs_mst_tel') or '').strip()
        tel = _tel_key(tel_raw)
        if cid:
            k = cid.upper()
            if k in first_id:
                add(no, '고객ID', cid, f"목록 {first_id[k]}행과 같음")
            else:
                first_id[k] = no
        if tel:
            if tel in first_tel:
                add(no, '전화번호', tel_raw, f"목록 {first_tel[tel]}행과 같음")
            else:
                first_tel[tel] = no

    cur = conn.cursor()

    # ② 기존 고객 — 고객ID (PK seek)
    id_keys = list(first_id)
    for i in range(0, len(id_keys), _IN_CHUNK):
        chunk = id_keys[i:i + _IN_CHUNK]
        marks = ','.join('?' * len(chunk))
        cur.execute(f"""
            SELECT cs_id, cs_nm
            FROM customer WITH(NOLOCK)
            WHERE h_id = ?
                AND cs_id IN ({marks})
        """, (h_id, *chunk))
        for cid, nm in cur.fetchall():
            cid = str(cid or '').strip()
            add(first_id.get(cid.upper()), '고객ID', cid, f"이미 등록된 고객 ({(nm or '').strip()})")

    # ② 기존 고객 — 전화번호 (브랜드 사용 중 고객 1회 조회)
    if first_tel:
        cur.execute("""
            SELECT cs_id, cs_nm, cs_mst_tel
            FROM customer WITH(NOLOCK)
            WHERE h_id = ?
                AND s_id = ?
                AND live_yn = 'Y'
                AND cs_mst_tel IS NOT NULL AND cs_mst_tel <> ''
        """, (h_id, s_id))
        for cid, nm, tel_db in cur:
            no = first_tel.get(_tel_key(tel_db))
            if no is not None:
                add(no, '전화번호', str(tel_db).strip(),
                    f"이미 등록된 고객 {str(cid).strip()} ({(nm or '').strip()})")

    items.sort(key=lambda x: (x['row'] or 0))
    return {'count': len(items), 'items': items[:limit]}


# ────────────────── 저장 (신규 INSERT / 수정 UPDATE) ──────────────────

def save_customers(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                   rows: list, username: str, lock_shop: bool = False):
    """
    _isNew 행 → INSERT(현재 매장), 그 외 _dirty 행 → UPDATE(h_id+cs_id 기준).
    cs_rgst_nb·cs_bank_nb 는 절대 SET/INSERT 하지 않음(이식 제외 → 기존 값 보존).
    lock_shop=True(매장 고정 계정)면 신규 행의 가입매장을 행 값 대신 shop_id 로 고정한다.
    """
    cur = conn.cursor()
    saved = 0
    new_ids = []
    next_num = None  # 채번 베이스: 최초 신규 행에서 1회 산출 후 Python 에서 증가(반복 풀스캔 방지)
    in_batch = 0     # 현재 미커밋 배치 행 수 (SAVE_BATCH 마다 commit)
    default_minor = None  # 분류 빈 신규 고객에 넣을 분류 — 필요할 때 1회만 조회/생성

    for r in rows:
        is_new = bool(r.get('_isNew'))
        cs_nm = (r.get('cs_nm') or '').strip()
        if not cs_nm:
            conn.rollback()
            raise ValueError("고객명이 입력되지 않은 항목이 있습니다.")

        csmr_id = (r.get('csmr_id') or '').strip()
        eff_shop = ''
        if is_new:
            # 행별 가입매장(일괄등록) 우선, 없으면 파라미터 매장(단건등록).
            # 매장 고정 계정은 행 값을 무시하고 자기 매장으로 등록한다.
            eff_shop = shop_id if lock_shop else ((r.get('shop_id') or '').strip() or shop_id)
            if not eff_shop or eff_shop == 'ALL':
                conn.rollback()
                raise ValueError("신규 등록은 특정 가입매장을 선택해야 합니다.")
            if not csmr_id:
                # 분류를 비우면 기본분류 → 없으면 첫 분류 → 분류가 아예 없으면 customer_minor 에 1행 생성
                if default_minor is None:
                    default_minor = get_or_create_default_minor(conn, h_id, s_id, username)
                csmr_id = default_minor

        mail_id, mail_com = _split_email(r.get('cs_mail_id'))

        # 편집 가능 컬럼 공통 바인딩 (cret/mod·키 제외)
        common = (
            cs_nm,
            csmr_id,
            r.get('cs_card_nb', ''),
            r.get('cs_mst_tel', ''),
            r.get('cs_1st_tel', ''),
            r.get('cs_2nd_tel', ''),
            mail_id, mail_com,
            r.get('cs_mail_rcv_yn', 'N'),
            r.get('cs_sms_rcv_yn', 'N'),
            r.get('cs_info_rcv_yn', 'N'),
            r.get('cs_sex', ''),
            r.get('cs_bir_yr', ''),
            r.get('cs_bir_md', ''),
            r.get('cs_bir_sl', 'S'),
            r.get('cs_mry_yn', 'N'),
            r.get('cs_1st_anr_yr', ''),
            r.get('cs_1st_anr_md', ''),
            r.get('cs_postcode', ''),
            r.get('cs_1st_ads_info', ''),
            r.get('cs_etc_ads_info', ''),
            r.get('cs_note', ''),
            r.get('memo', ''),
            r.get('live_yn', 'Y'),
            r.get('cs_noadd_pnt_yn', 'N'),
        )

        if is_new:
            cs_id = (r.get('cs_id') or '').strip()
            if not cs_id:
                if next_num is None:                       # 루프 전체에서 1회만 DB 조회
                    next_num = _fetch_max_cs_num(conn, h_id)
                next_num += 1
                if next_num >= 99999:
                    conn.rollback()
                    raise ValueError("고객 ID 채번 한도 초과입니다. 관리자에게 문의하세요.")
                cs_id = f'C{next_num:05d}'
            # 잔액·실적(타 POS 이관용) — INSERT 에만 포함. UPDATE 는 미변경(누적 보존).
            add_pnt = _to_num(r.get('cs_add_pnt'))
            use_pnt = _to_num(r.get('cs_use_pnt'))
            avb_pnt = _to_num(r.get('cs_avb_pnt'))
            bsn_amt = _to_num(r.get('cs_bsn_amt'))
            vst_cnt = _to_num(r.get('cs_vst_cnt'))
            # 가입일자: 엑셀값 있으면 사용, 없으면 GETDATE()
            bsn_fm_dt = (r.get('cs_bsn_fm_dt') or '').strip() or None
            # 최종방문일: 엑셀값 있으면 사용, 없으면 NULL(방문 이력 없음 — 등록일로 채우지 않음)
            vst_dt = (r.get('cs_vst_dt') or '').strip()
            cur.execute("""
                INSERT INTO customer (
                    h_id, s_id, shop_id, cs_id,
                    cs_nm, csmr_id, cs_card_nb,
                    cs_mst_tel, cs_1st_tel, cs_2nd_tel,
                    cs_mail_id, cs_mail_com,
                    cs_mail_rcv_yn, cs_sms_rcv_yn, cs_info_rcv_yn,
                    cs_sex, cs_bir_yr, cs_bir_md, cs_bir_sl, cs_mry_yn,
                    cs_1st_anr_yr, cs_1st_anr_md,
                    cs_postcode, cs_1st_ads_info, cs_etc_ads_info,
                    cs_note, memo, live_yn, cs_noadd_pnt_yn,
                    cs_add_pnt, cs_use_pnt, cs_avb_pnt, cs_bsn_amt, cs_vst_cnt, cs_vst_dt,
                    cs_fm_dt, cs_bsn_fm_dt,
                    cret_usrid, cret_dt, mod_usrid, mod_dt
                ) VALUES (
                    ?, ?, ?, ?,
                    ?, ?, ?,
                    ?, ?, ?,
                    ?, ?,
                    ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?,
                    ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, NULLIF(?, ''),
                    GETDATE(), ISNULL(?, GETDATE()),
                    ?, GETDATE(), ?, GETDATE()
                )
            """, (h_id, s_id, eff_shop, cs_id) + common
                 + (add_pnt, use_pnt, avb_pnt, bsn_amt, vst_cnt, vst_dt, bsn_fm_dt, username, username))
            new_ids.append(cs_id)
        else:
            cs_id = (r.get('cs_id') or '').strip()
            if not cs_id:
                continue
            cur.execute("""
                UPDATE customer SET
                    cs_nm = ?, csmr_id = ?, cs_card_nb = ?,
                    cs_mst_tel = ?, cs_1st_tel = ?, cs_2nd_tel = ?,
                    cs_mail_id = ?, cs_mail_com = ?,
                    cs_mail_rcv_yn = ?, cs_sms_rcv_yn = ?, cs_info_rcv_yn = ?,
                    cs_sex = ?, cs_bir_yr = ?, cs_bir_md = ?, cs_bir_sl = ?, cs_mry_yn = ?,
                    cs_1st_anr_yr = ?, cs_1st_anr_md = ?,
                    cs_postcode = ?, cs_1st_ads_info = ?, cs_etc_ads_info = ?,
                    cs_note = ?, memo = ?, live_yn = ?, cs_noadd_pnt_yn = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND cs_id = ?
                  AND (? = 'ALL' OR ISNULL(shop_id, '') = ?)
            """, common + (username, h_id, cs_id, shop_id, shop_id))
        # 주소2~4 (PB d_customer_cret 편집 칸) — 화면이 이 칸을 보냈을 때만 (안 보내는 화면이 값을 지우지 않게)
        if all(k in r for k in ('cs_2nd_ads_info', 'cs_3rd_ads_info', 'cs_4th_ads_info')):
            cur.execute("""
                UPDATE customer SET cs_2nd_ads_info = ?, cs_3rd_ads_info = ?, cs_4th_ads_info = ?
                WHERE h_id = ? AND cs_id = ?
                  AND (? = 'ALL' OR ISNULL(shop_id, '') = ?)
            """, (r.get('cs_2nd_ads_info') or '', r.get('cs_3rd_ads_info') or '', r.get('cs_4th_ads_info') or '',
                  h_id, cs_id, shop_id, shop_id))
        saved += 1
        in_batch += 1
        if in_batch >= SAVE_BATCH:   # 배치 단위 커밋 → 단일 거대 트랜잭션 방지
            conn.commit()
            in_batch = 0

    conn.commit()  # 마지막 배치 잔여분
    return {"saved": saved, "new_ids": new_ids}
