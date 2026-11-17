"""
상품 등록 - DB 함수
goods 테이블 CRUD + 매장 선택 + 분류(대/중/소) 캐스케이딩 드롭다운
"""
import os
import pyodbc
from decimal import Decimal

from common_db import _db_encoding


# common_db.py 의 연결 기본 인코딩 (일시 변경 뒤 복원용)
# [CCSFG 2026-11-16 통합 점검] webCC 의 '실행 드라이브 H: 면 cp949, 아니면 utf-8' 규칙이 남아 E:·D: 에서는 utf-8 로 '복원'했다
#   → 상품 등록·상품 분류·AI 번역을 쓴 풀 연결이 utf-8 로 바뀌어 그 뒤 다른 화면의 한글이 깨지거나 조회가 실패. 연결과 같은 규칙으로
_PREV_ENC = _db_encoding()


def _exec_nvarchar_safe(cur, sql, params):
    """str 파라미터를 SQL_WVARCHAR로 강제 바인딩하여 실행.

    배경: pyodbc 5.x + 레거시 'SQL Server' 드라이버 + setencoding(utf-16-le)
    조합에서 str 파라미터가 SQL_WLONGVARCHAR(ntext) 형식으로 바인딩됨.
    이 경우 varchar 컬럼과 '=' 비교 시 SQL Server가 "varchar 및 ntext가
    equal to 연산자에서 호환되지 않습니다" (8180) 에러로 prepare 실패.
    setinputsizes로 각 str 파라미터를 SQL_WVARCHAR(4000)로 명시하여 회피.
    숫자/None 파라미터는 None으로 두어 pyodbc 기본 동작 유지.
    """
    sizes = [(pyodbc.SQL_WVARCHAR, 4000, 0) if isinstance(p, str) else None
             for p in params]
    cur.setinputsizes(sizes)
    cur.execute(sql, params)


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


def fetch_goods_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                     bsn_yn: str = 'Y'):
    """상품 목록 조회 (d_goods_cret.srd 기반, bsn_yn: 'Y'=판매만, 'N'=전체).

    NVARCHAR 컬럼(gd_chn_nm, gd_jpn_nm)을 정상 디코딩하려면 SQL_WCHAR
    decoding을 utf-16-le로 일시 변경. common_db.py의 cp949 디코딩은
    한국어 VARCHAR용이며 NVARCHAR(내부 UTF-16-LE)에는 부적합.
    """
    conn.setdecoding(pyodbc.SQL_WCHAR, encoding='utf-16-le')
    try:
        return _fetch_goods_list_impl(conn, h_id, s_id, shop_id, bsn_yn)
    finally:
        conn.setdecoding(pyodbc.SQL_WCHAR, encoding=_PREV_ENC)


def _fetch_goods_list_impl(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                           bsn_yn: str = 'Y'):
    sql = """
    SELECT
        'N' AS flag,
        goods.h_id, goods.s_id, goods.shop_id, goods.gd_id, goods.gd_nm,
        goods.gdmr_id, goods.gd_uc, goods.gd_barcode, goods.gd_prt_nm,
        goods.gd_uc_st, goods.gd_unit_wgt, goods.gd_pkg_uc, goods.gd_dlr_uc,
        goods.gd_cs_uc, goods.gd_tax_st, goods.gd_tax_per, goods.gdspt_id,
        goods.unit_id, goods.stk_st,
        goods.gd_dp_yn, goods.gd_dp_spc_yn, goods.gd_cut_yn, goods.gd_ea_cut_yn,
        goods.gd_nm_mod_yn, goods.gd_qty_mod_yn, goods.gd_uc_mod_yn,
        goods.gd_uc_input_yn, goods.gd_dst_yn, goods.gd_dst_chk_yn,
        goods.gd_st, goods.gd_spl_st, goods.gd_spl_prt_yn,
        goods.gd_cook_yn, goods.gd_cook_pop_yn,
        goods.gd_upp_st, goods.gd_upp_gd_id,
        goods.gd_opt_st, goods.gd_opt_yn, goods.gd_pgr_yn,
        goods.gd_vst_1st_cnt, goods.gd_vst_2nd_cnt,
        goods.gd_mon_yn, goods.gd_tue_yn, goods.gd_wed_yn,
        goods.gd_thu_yn, goods.gd_fri_yn, goods.gd_sat_yn,
        goods.gd_sun_yn, goods.gd_hday_yn,
        goods.gd_bsn_fm_tm, goods.gd_bsn_to_tm,
        goods.gd_bsn_fm_dt, goods.gd_bsn_to_dt,
        goods.gd_pnt_yn, goods.gd_pnt, goods.gd_cms_yn, goods.gdc_id,
        goods.gd_dp_color, goods.gd_dp_color_text,
        goods.gd_text_size,
        ISNULL(goods.gd_text_bold_yn, 'Y') AS gd_text_bold_yn,
        goods.gd_kr_nm, goods.gd_barcode2, goods.gd_ref_id,
        goods.gd_eng_nm, goods.gd_dn_yn, goods.gd_dn_tm,
        goods.gd_sorder_yn, goods.gd_sorder_uc, goods.live_yn, goods.if_id,
        goods.memo, goods.info, goods.sort_no,
        goods.cret_usrid, goods.cret_dt, goods.mod_usrid, goods.mod_dt,
        goods.gd_bill_sort_no, goods.gd_kds_yn,
        goods.gd_svc_crg_st, goods.gd_svc_crg_dval,
        goods.gd_env_crg_st, goods.gd_env_crg_dval,
        goods.gd_stk_gd_id, goods.gd_stk_gd_per,
        goods.gd_pcost, goods.gd_bsn_yn,
        goods.stk_qty, ISNULL(goods.gd_safety_stk_qty, 0) AS gd_safety_stk_qty, goods.stk_dt,
        goods.gd_scale_yn, goods.gd_uc_add,
        goods.trd_id,
        ISNULL(goods.gd_evt_prt_yn, 'N') AS gd_evt_prt_yn,
        ISNULL(goods.gd_pdt_yn, 'N') AS gd_pdt_yn,
        goods_minor.gdmj_id,
        goods_major.gdh_id,
        goods.gd_prs_yn, goods.gd_prs_uc,
        ISNULL(goods.gd_pnt_crg_yn, 'Y') AS gd_pnt_crg_yn,
        ISNULL(goods.gd_origin_nm, '') AS gd_origin_nm,
        ISNULL(goods.tablet_use_yn, 'N') AS tablet_use_yn,
        ISNULL(goods.gd_bsn_min_qty, 0) AS gd_bsn_min_qty,
        ISNULL(goods.gd_bsn_first_qty, 0) AS gd_bsn_first_qty,
        goods.gd_img_path, goods.gd_img_file_no,
        goods.gd_chn_nm, goods.gd_jpn_nm, goods.gd_if_nm,
        goods.gd_desc_eng, goods.gd_desc_chn, goods.gd_desc_jpn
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
        AND goods.shop_id = ?
        AND ISNULL(goods.gd_bsn_yn, 'Y') = CASE ? WHEN 'Y' THEN 'Y' ELSE ISNULL(goods.gd_bsn_yn, 'Y') END
    ORDER BY goods.live_yn DESC, goods.gdmr_id, goods.sort_no, goods.gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, bsn_yn))
    return _rows_to_dicts(cur)


def fetch_goods_by_barcode(conn: pyodbc.Connection, h_id: str, s_id: str,
                           shop_id: str, gd_barcode: str):
    """바코드로 기존 상품 1건 조회 (없으면 None).
    유통형 모바일 상품 등록 화면에서 스캔 시 중복 확인용."""
    if not (gd_barcode or '').strip():
        return None
    sql = """
    SELECT TOP 1
        goods.h_id, goods.s_id, goods.shop_id, goods.gd_id, goods.gd_nm,
        goods.gdmr_id, goods.gd_uc, goods.gd_barcode, goods.gd_barcode2,
        goods.gd_prs_yn, goods.gd_prs_uc,
        goods.gd_sorder_yn, goods.gd_sorder_uc,
        ISNULL(goods.unit_id, 'EA') as unit_id,
        ISNULL(goods.stk_st, 'N') as stk_st,
        ISNULL(goods.gd_tax_st, 'V') as gd_tax_st,
        ISNULL(goods.gd_tax_per, 10) as gd_tax_per,
        goods.live_yn, goods.sort_no, goods.gd_dp_yn,
        ISNULL(goods.gd_safety_stk_qty, 0) AS gd_safety_stk_qty
    FROM goods WITH(NOLOCK)
    WHERE goods.h_id = ?
      AND goods.s_id = ?
      AND goods.shop_id = ?
      AND goods.gd_barcode IS NOT NULL
      AND goods.gd_barcode <> ''
      AND goods.gd_barcode = ?
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gd_barcode.strip()))
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return {col: _convert_value(val) for col, val in zip(columns, row)}


def fetch_shop_sel_list(conn: pyodbc.Connection, h_id: str, s_id: str):
    """매장 선택 패널용 매장 목록"""
    sql = """
    SELECT shop.h_id, shop.s_id, shop.b_id, shop.shop_id, shop.shop_nm,
        ISNULL(shop.sort_no, 888) AS sort_no, 'N' AS use_yn
    FROM shop WITH(NOLOCK)
    WHERE shop.h_id = ? AND shop.s_id = ?
    ORDER BY shop.s_id, ISNULL(shop.sort_no, 888), shop.shop_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id))
    return _rows_to_dicts(cur)


# ── 분류 드롭다운 3종 (대/중/소 캐스케이딩) ──

def fetch_gdh_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """대분류 (goods_higher)"""
    sql = """
    SELECT gdh_id, gdh_nm, sort_no
    FROM goods_higher WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
        AND shop_id = ISNULL(?, 'ALL')
        AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdh_nm, gdh_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_gdmj_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, gdh_id: str):
    """중분류 (goods_major) — gdh_id 선택시 필터. 상위 gdh_id 동반 반환.
    빈값(전체)일 때는 gdh_id가 NULL인 row도 포함 — CASE ... = gdh_id 패턴은 NULL=NULL이 UNKNOWN이라 누락됨."""
    sql = """
    SELECT gdh_id, gdmj_id, gdmj_nm, sort_no
    FROM goods_major WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
        AND shop_id = ISNULL(?, 'ALL')
        AND (? = '' OR gdh_id = ?)
        AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdmj_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gdh_id or '', gdh_id or ''))
    return _rows_to_dicts(cur)


def fetch_gdmr_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, gdmj_id: str):
    """소분류 (goods_minor) — gdmj_id 선택시 필터. 상위 gdmj_id 동반 반환.
    빈값(전체)일 때는 gdmj_id가 NULL인 row도 포함."""
    sql = """
    SELECT gdmj_id, gdmr_id, gdmr_nm, sort_no
    FROM goods_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND (? = '' OR gdmj_id = ?)
        AND ISNULL(live_yn, 'Y') = 'Y'
        AND ISNULL(gdmr_bsn_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gdmj_id or '', gdmj_id or ''))
    return _rows_to_dicts(cur)


def fetch_gdspt_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """상품 유형 (goods_pattern)"""
    sql = """
    SELECT gdspt_id, gdspt_nm
    FROM goods_pattern WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
    ORDER BY gdspt_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


# ── 대량 저장 락 제어 ──
# 한 트랜잭션이 goods에 수만 개의 행 락을 쌓으면 SQL Server가 테이블 전체 락으로
# 승격(lock escalation)시켜 다른 세션(POS 마스터 전송·PB 클라이언트)이 수 분간 대기한다.
# 실측: sys.dm_db_index_operational_stats 기준 goods 승격 13,229회,
#       LCK_M_IX 최대 대기 168초. → 청크 단위로 커밋해 락 보유 시간을 초 단위로 줄인다.
SAVE_CHUNK = 1000


def _nid(v) -> str:
    """gd_id 정규화 (후행 공백 제거 + 대문자 = SQL Server 기본 CI 대조와 동일 기준)"""
    return str(v or '').strip().upper()


def _fetch_max_gd_seq(cur, h_id: str, s_id: str) -> int:
    """현재 사용 중인 최대 gd_id 순번 (C00000 → 0). 본사+브랜드 단위."""
    _exec_nvarchar_safe(cur, """
        SELECT ISNULL(MAX(gd_id), 'C00000')
        FROM goods WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND LEFT(gd_id, 1) = 'C'
          AND LEN(gd_id) = 6
          AND SUBSTRING(gd_id, 2, 5) > '0'
          AND SUBSTRING(gd_id, 2, 5) <= '99999'
    """, (h_id, s_id))
    row = cur.fetchone()
    return int((row[0] if row and row[0] else 'C00000')[1:])


def reserve_gd_ids(conn: pyodbc.Connection, h_id: str, s_id: str, count: int) -> dict:
    """신규 상품 ID를 저장 전에 미리 채번해서 반환한다.

    ── 왜 필요한가 (저장 재시도 멱등성) ──
    신규 행의 gd_id를 '저장 중'에 채번하면, 저장은 성공했는데 응답만 못 받은 경우
    (게이트웨이 타임아웃·네트워크 끊김) 화면은 gd_id를 모른다. 사용자가 다시 저장하면
    또 새 번호로 채번되어 **같은 상품이 두 번 등록**된다.
    저장 전에 번호를 확정해 두면 재시도해도 같은 gd_id로 들어가고, 저장 로직이
    '있으면 UPDATE·없으면 INSERT'이므로 몇 번을 다시 눌러도 결과가 같다(멱등).

    사용하지 않은 번호는 그냥 비게 될 뿐(MAX+1 방식이라 재사용되지 않음) 문제 없다.
    """
    if count <= 0:
        return {"gd_ids": []}
    cur = conn.cursor()
    start = _fetch_max_gd_seq(cur, h_id, s_id)
    if start + count > 99999:
        raise ValueError(f"신규 상품 ID가 상한(C99999)을 초과합니다. (요청 {count}건)")
    return {"gd_ids": [f'C{n:05d}' for n in range(start + 1, start + count + 1)]}


def _fetch_existing_gd_ids(cur, h_id: str, s_id: str, shop_ids: list) -> dict:
    """대상 매장들에 이미 등록된 gd_id 집합을 1회 조회.

    분배 시 쓰던 `MERGE ... WITH(HOLDLOCK)`를 대체한다. HOLDLOCK은 매칭 여부를 확인하려고
    키 범위 락(range lock)을 잡는데, goods의 클러스터형 PK가 (h_id,s_id,shop_id,gd_id)라
    **그 매장 상품 구간 전체가 트랜잭션 내내 잠기는** 효과가 있었다.
    존재 여부를 NOLOCK 조회 1회로 미리 알아두면 락 없이 INSERT/UPDATE를 갈라 실행할 수 있다.

    반환: { shop_id: set(정규화된 gd_id) }
    """
    result = {}
    ids = [str(s or '').strip() for s in (shop_ids or []) if str(s or '').strip()]
    if not ids:
        return result
    BATCH = 1000   # 파라미터 2100 한도
    for i in range(0, len(ids), BATCH):
        chunk = ids[i:i + BATCH]
        ph = ','.join(['?'] * len(chunk))
        _exec_nvarchar_safe(cur, f"""
            SELECT shop_id, gd_id
              FROM goods WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id IN ({ph})
        """, (h_id, s_id, *chunk))
        for sid, gid in cur.fetchall():
            result.setdefault(str(sid or '').strip(), set()).add(_nid(gid))
    return result


def _check_barcode_conflicts(cur, h_id: str, s_id: str,
                             target_shop_ids: list, goods_rows: list):
    """저장 대상 rows의 gd_barcode가 매장 내 다른 상품과 겹치는지 확인.
    충돌 발견 시 ValueError(한국어 메시지) 발생."""
    # 1) 저장 대상 내부 중복 먼저 체크 (빈값 제외)
    seen = {}   # barcode → (gd_id or '(신규)', gd_nm)
    normalized = []  # [(gd_id, gd_barcode, gd_nm)]
    for r in goods_rows or []:
        bc = (str(r.get('gd_barcode') or '')).strip()
        if not bc:
            continue
        gd_id = (str(r.get('gd_id') or '')).strip()
        gd_nm = str(r.get('gd_nm') or '')
        if bc in seen:
            prev_id, prev_nm = seen[bc]
            raise ValueError(
                f"바코드 [{bc}]가 저장 대상 내에서 중복됩니다. "
                f"({prev_id or '(신규)'}·{prev_nm} / {gd_id or '(신규)'}·{gd_nm})"
            )
        seen[bc] = (gd_id, gd_nm)
        normalized.append((gd_id, bc, gd_nm))

    if not normalized:
        return  # 검사 대상 없음

    barcodes = [bc for _, bc, _ in normalized]
    # 자기 자신(gd_id)은 충돌로 보지 않기 위해 매핑.
    # ⚠ SQL Server '=' / IN 비교는 후행 공백·대소문자를 무시하지만 파이썬 dict/set 비교는
    #    엄격하다. 레거시(PB) 데이터의 gd_barcode·gd_id 에 후행 공백이 섞여 있으면
    #    (예: '8809044422104 '), IN 절은 후행공백 무시로 자기 행을 찾아오지만
    #    DB 원본값(공백 포함)으로 stripped 키를 조회하면 miss → 자기 자신을 '중복'으로
    #    오판해 그 상품 1건만 수정해도 저장이 막힌다.
    #    → 양쪽을 동일 규칙으로 정규화(barcode=strip, gd_id=strip+upper)해 SQL 비교와 맞춘다.
    def _nbc(v):  # 바코드 정규화 (후행 공백 제거)
        return str(v or '').strip()
    def _nid(v):  # gd_id 정규화 (후행 공백 제거 + 대문자 = SQL 기본 CI 대조 반영)
        return str(v or '').strip().upper()
    self_ids_by_bc = {}  # 정규화 barcode → set(정규화 gd_id)
    for gd_id, bc, _ in normalized:
        if gd_id:
            self_ids_by_bc.setdefault(_nbc(bc), set()).add(_nid(gd_id))

    # 2) 각 대상 매장에 대해 기존 goods 테이블과 충돌 체크
    #    SQL Server는 한 EXECUTE 문에 매개변수 최대 2100개. 바코드가 많으면(대량 저장·전체
    #    매장 분배) IN 절 파라미터가 한도를 넘으므로 1000개씩 끊어서 실행한다.
    BATCH = 1000
    for shop_id in (target_shop_ids or []):
        for i in range(0, len(barcodes), BATCH):
            chunk = barcodes[i:i + BATCH]
            placeholders = ','.join(['?'] * len(chunk))
            sql = f"""
            SELECT gd_barcode, gd_id, gd_nm
              FROM goods WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
               AND gd_barcode IN ({placeholders})
            """
            _exec_nvarchar_safe(cur, sql, (h_id, s_id, shop_id, *chunk))
            for existing_bc, existing_gd_id, existing_gd_nm in cur.fetchall():
                self_ids = self_ids_by_bc.get(_nbc(existing_bc), set())
                if _nid(existing_gd_id) in self_ids:
                    continue  # 자기 자신 (update 상황) → 정규화 후 비교
                # 어떤 입력 행이 걸렸는지도 함께 노출(디버깅 편의)
                inc_id, inc_nm = seen.get(_nbc(existing_bc), ('', ''))
                raise ValueError(
                    f"바코드 [{_nbc(existing_bc)}]가 이미 사용 중입니다. "
                    f"기존 상품: {_nbc(existing_gd_id)}·{existing_gd_nm or ''} (매장 {shop_id})"
                    + (f" / 입력 상품: {inc_id or '(신규)'}·{inc_nm}" if (inc_id or inc_nm) else "")
                )


def save_goods_to_shops(conn: pyodbc.Connection, h_id: str, s_id: str,
                        target_shop_ids: list, goods_rows: list, username: str):
    """선택한 매장들에 상품 일괄 등록/수정 (PB wf_goods_insert).

    사전 검증:
      - gd_barcode 중복 체크 (빈값 제외). 같은 (h_id, s_id, shop_id) 내에서
        이미 다른 gd_id가 같은 바코드를 쓰고 있으면 ValueError.
        · 저장 대상(goods_rows) 내부 중복도 포함.
        · 대상 매장이 여러 곳이면 매장별로 각각 체크.

    문자열 파라미터는 NVARCHAR(utf-16-le)로 바인딩한다:
      - 중국어/일본어 등 cp949로 인코딩 불가한 문자 저장 가능
      - ntext 컬럼과 '=' 비교 시 발생하는 'varchar 및 ntext 호환 불가' 에러 회피
      - 함수 종료 시 원래 인코딩(cp949/utf-8 SQL_CHAR)으로 복원하여
        connection pool로 반환된 연결의 다른 쿼리에 영향 없게 함
    """
    # ── 트랜잭션 정책: 청크(SAVE_CHUNK) 단위 커밋 ──
    # [2026-08-11 변경] 이전에는 전체를 한 트랜잭션으로 묶어 '전부 아니면 전무'를 보장했으나,
    # 수천 건 저장 시 goods에 행 락이 수만 개 쌓여 **테이블 전체 락으로 승격**되고
    # (실측 승격 13,229회) 다른 세션이 최대 2분 49초 대기하는 문제가 확인됐다.
    # → SAVE_CHUNK 건마다 커밋해 락 보유 시간을 초 단위로 줄인다.
    #
    # 원자성은 청크 단위로 낮아지지만, 대신 **저장이 멱등(idempotent)** 하도록 만들어
    # 중간 실패 후 같은 요청을 다시 보내면 정확히 같은 결과가 되게 했다:
    #   · 신규 행의 gd_id는 저장 전에 reserve_gd_ids()로 확정 (재시도해도 같은 번호)
    #   · 저장 로직은 존재 여부를 먼저 조회해 '있으면 UPDATE·없으면 INSERT'
    # 따라서 중복 등록 없이 그대로 재시도하면 된다.
    #
    # autocommit 은 계속 강제로 끈다(드라이버/DSN이 켜져 있어도 행 단위 자동커밋 방지).
    # 예외 발생 시 아직 커밋되지 않은 마지막 청크만 rollback 된다.
    prev_autocommit = conn.autocommit
    try:
        conn.autocommit = False
    except Exception:
        pass
    conn.setencoding(encoding='utf-16-le')  # str → NVARCHAR (SQL_WCHAR + utf-16-le)
    try:
        return _save_goods_to_shops_impl(conn, h_id, s_id, target_shop_ids, goods_rows, username)
    except Exception:
        # 커밋되지 않은 마지막 청크만 롤백 (이전 청크는 이미 확정)
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.setencoding(encoding=_PREV_ENC)  # 원래 인코딩 복원 (pool 영향 차단)
        try:
            conn.autocommit = prev_autocommit  # autocommit 상태 복원 (pool 영향 차단)
        except Exception:
            pass


def _save_goods_to_shops_impl(conn: pyodbc.Connection, h_id: str, s_id: str,
                              target_shop_ids: list, goods_rows: list, username: str):
    cur = conn.cursor()

    # ── 0. 바코드 중복 검증 ──
    _check_barcode_conflicts(cur, h_id, s_id, target_shop_ids, goods_rows)

    insert_cols = [
        'h_id', 's_id', 'shop_id', 'gd_id', 'gd_nm', 'gd_prt_nm', 'gdmr_id',
        'gd_uc_st', 'gd_unit_wgt', 'gd_uc', 'gd_pkg_uc', 'gd_dlr_uc', 'gd_cs_uc',
        'gd_tax_st', 'gd_tax_per', 'gdspt_id', 'unit_id', 'stk_st',
        'gd_dp_yn', 'gd_dp_spc_yn', 'gd_cut_yn', 'gd_ea_cut_yn',
        'gd_nm_mod_yn', 'gd_qty_mod_yn', 'gd_uc_mod_yn', 'gd_uc_input_yn',
        'gd_dst_yn', 'gd_dst_chk_yn', 'gd_st', 'gd_spl_st', 'gd_spl_prt_yn',
        'gd_cook_yn', 'gd_cook_pop_yn', 'gd_upp_st', 'gd_upp_gd_id',
        'gd_opt_st', 'gd_opt_yn', 'gd_pgr_yn',
        'gd_vst_1st_cnt', 'gd_vst_2nd_cnt',
        'gd_mon_yn', 'gd_tue_yn', 'gd_wed_yn', 'gd_thu_yn', 'gd_fri_yn',
        'gd_sat_yn', 'gd_sun_yn', 'gd_hday_yn',
        'gd_bsn_fm_tm', 'gd_bsn_to_tm',
        'gd_bsn_fm_dt', 'gd_bsn_to_dt',
        'gd_pnt_yn', 'gd_pnt', 'gd_cms_yn', 'gdc_id',
        'gd_dp_color', 'gd_dp_color_text', 'gd_text_size',
        'gd_text_bold_yn', 'gd_kr_nm', 'gd_barcode', 'gd_barcode2',
        'gd_ref_id', 'gd_eng_nm', 'gd_dn_yn',
        'gd_sorder_yn', 'gd_sorder_uc', 'live_yn', 'if_id', 'memo', 'info', 'sort_no',
        'cret_usrid', 'cret_dt', 'mod_usrid', 'mod_dt',
        'gd_bill_sort_no', 'gd_kds_yn',
        'gd_svc_crg_st', 'gd_svc_crg_dval',
        'gd_env_crg_st', 'gd_env_crg_dval',
        'gd_stk_gd_id', 'gd_pcost', 'stk_qty', 'gd_safety_stk_qty',
        'gd_prs_yn', 'gd_prs_uc',
        'gd_bsn_yn', 'gd_pdt_yn', 'gd_evt_prt_yn', 'gd_pnt_crg_yn',
        'gd_origin_nm', 'trd_id', 'gd_img_path', 'gd_img_file_no',
        'tablet_use_yn',
        'gd_scale_yn', 'gd_bsn_min_qty', 'gd_bsn_first_qty',
        'gd_chn_nm', 'gd_jpn_nm', 'gd_if_nm',
        'gd_desc_eng', 'gd_desc_chn', 'gd_desc_jpn',
    ]

    # 숫자형 컬럼 (DB: numeric/int/decimal) → 문자열로 넘어오면 변환 필요
    _num_cols = {
        'gd_unit_wgt', 'gd_uc', 'gd_pkg_uc', 'gd_dlr_uc', 'gd_cs_uc',
        'gd_tax_per', 'gd_dp_color', 'gd_dp_color_text', 'gd_text_size',
        'gd_vst_1st_cnt', 'gd_vst_2nd_cnt', 'gd_pnt',
        'sort_no', 'gd_bill_sort_no',
        'gd_svc_crg_dval', 'gd_env_crg_dval',
        'gd_stk_gd_per', 'gd_pcost', 'stk_qty', 'gd_safety_stk_qty',
        'gd_prs_uc', 'gd_sorder_uc', 'gd_uc_add',
        'gd_bsn_min_qty', 'gd_bsn_first_qty', 'gd_img_file_no',
    }

    # 후행/선행 공백을 제거하고 저장할 컬럼 (바코드).
    # 공백이 섞이면 조회·스캔 오작동 및 저장 시 '자기 자신 중복' 오판을 유발하므로
    # 애초에 trim된 값으로 INSERT/UPDATE 한다. (_check_barcode_conflicts 정규화와 짝)
    _trim_cols = {'gd_barcode', 'gd_barcode2'}

    def _val(col, raw):
        """컬럼 타입에 맞게 값 변환"""
        if col in _num_cols:
            if raw is None or raw == '':
                return 0
            try:
                return float(raw) if '.' in str(raw) else int(raw)
            except (ValueError, TypeError):
                return 0
        if col in _trim_cols and isinstance(raw, str):
            return raw.strip()
        return raw

    saved_count = 0
    new_ids = []  # 신규 채번된 gd_id 매핑 (프론트가 _uid로 행 매칭)

    # 신규 상품 gd_id 자동 채번 (PB: C00001~C99999, 본사+브랜드 단위)
    # ⚠ 여기서 채번된 번호는 응답으로만 화면에 전달되므로, 응답을 못 받으면(타임아웃 등)
    #    재시도 시 다른 번호가 부여돼 중복 등록이 될 수 있다.
    #    → 화면은 저장 전에 reserve_gd_ids()로 번호를 확정해서 보내는 것을 권장한다.
    #    이 경로는 gd_id를 안 보내는 호출(모바일·구버전 화면) 호환용 폴백이다.
    # 대량 저장 시 행마다 MAX(gd_id) 스캔을 돌면 round-trip이 누적돼 게이트웨이 타임아웃
    # (504)을 유발하므로 시작 번호는 1회만 조회하고 Python에서 증가시킨다.
    _gd_seq = [_fetch_max_gd_seq(cur, h_id, s_id)]

    def _next_gd_id():
        _gd_seq[0] += 1
        if _gd_seq[0] > 99999:
            raise ValueError("신규 상품 ID가 상한(C99999)을 초과합니다.")
        return f'C{_gd_seq[0]:05d}'

    # ── 공통 헬퍼: validation + gd_id 보정 ──
    def _prepare(gd):
        gd_id = gd.get('gd_id', '').strip() if gd.get('gd_id') else ''
        if not gd_id:
            gd_id = _next_gd_id()
            gd['gd_id'] = gd_id  # 후속 매장 분배에서 동일 ID 재사용
        gd_st = (gd.get('gd_st') or '').strip()
        if gd_st != 'M' and not (gd.get('gd_prt_nm') or '').strip():
            gd['gd_prt_nm'] = gd.get('gd_nm', '')
        if not (gd.get('if_id') or '').strip():
            gd['if_id'] = gd_id
        return gd_id

    # ── INSERT 바인드 값 생성 ──
    def _insert_bind(gd, gd_id, shop_id):
        bind_vals = []
        parts = []
        for c in insert_cols:
            if c in ('cret_dt', 'mod_dt'):
                parts.append('GETDATE()')
            else:
                parts.append('?')
                if c == 'shop_id':      bind_vals.append(shop_id)
                elif c == 'h_id':       bind_vals.append(h_id)
                elif c == 's_id':       bind_vals.append(s_id)
                elif c == 'gd_id':      bind_vals.append(gd_id)
                elif c in ('cret_usrid', 'mod_usrid'): bind_vals.append(username)
                elif c == 'stk_qty':    bind_vals.append(0)
                else:                   bind_vals.append(_val(c, gd.get(c)))
        return parts, bind_vals

    # ── UPDATE 바인드 값 생성 ──
    update_cols = [c for c in insert_cols
                   if c not in ('h_id', 's_id', 'shop_id', 'gd_id',
                                'cret_usrid', 'cret_dt', 'stk_qty',
                                'gd_spl_st')]

    def _update_bind(gd, gd_id, shop_id):
        set_parts = []
        bind_vals = []
        for c in update_cols:
            if c == 'mod_dt':
                set_parts.append('mod_dt = GETDATE()')
            elif c == 'mod_usrid':
                set_parts.append('mod_usrid = ?')
                bind_vals.append(username)
            elif c == 'sort_no':
                set_parts.append('sort_no = CASE ISNULL(?, 0) WHEN 0 THEN sort_no ELSE ? END')
                v = _val(c, gd.get('sort_no'))
                bind_vals.extend([v, v])
            else:
                set_parts.append(f'{c} = ?')
                bind_vals.append(_val(c, gd.get(c)))
        bind_vals.extend([h_id, s_id, shop_id, gd_id])
        return set_parts, bind_vals

    # ── 변경 컬럼 추적: 프론트가 보낸 _chg(바뀐 컬럼 키 목록) 중 실제 UPDATE 가능한
    #    컬럼만 사용. 컬럼명은 화이트리스트(update_cols)로 제한 → SQL 인젝션 방지.
    update_cols_set = set(update_cols)

    def _changed_cols(gd):
        chg = gd.get('_chg')
        if not chg:
            return None
        cols = sorted({c for c in chg if c in update_cols_set})
        return cols or None

    # ── 청크 커밋 ──
    # 처리 건수가 SAVE_CHUNK에 도달할 때마다 커밋해서 goods에 쌓인 행 락을 즉시 해제한다.
    # (한 트랜잭션에 수만 락이 쌓이면 테이블 전체 락으로 승격돼 다른 세션이 멈춘다)
    _pending = [0]

    def _tick(n=1):
        _pending[0] += n
        if _pending[0] >= SAVE_CHUNK:
            conn.commit()
            _pending[0] = 0

    # 부분 UPDATE: 동일 (컬럼, 값) 그룹의 gd_id 들을 IN 절(1000개씩)로 묶어 한 번에 처리.
    # 9천 행을 동일 값으로 바꾸는 경우 행별 9천 UPDATE → ~9개 문장으로 축소.
    def _exec_partial_update(cols, vals, gd_ids, shop_id):
        set_parts, base_vals = [], []
        for c, v in zip(cols, vals):
            if c == 'sort_no':
                set_parts.append('sort_no = CASE ISNULL(?, 0) WHEN 0 THEN sort_no ELSE ? END')
                base_vals.extend([v, v])
            else:
                set_parts.append(f'{c} = ?')
                base_vals.append(v)
        set_parts.append('mod_dt = GETDATE()')
        set_parts.append('mod_usrid = ?')
        base_vals.append(username)
        # 파라미터 2100 한도: base_vals + WHERE 고정 3개 + IN 개수 < 2100 → IN은 1000개씩
        for i in range(0, len(gd_ids), 1000):
            chunk = gd_ids[i:i + 1000]
            ph = ','.join(['?'] * len(chunk))
            _exec_nvarchar_safe(
                cur,
                f"UPDATE goods SET {', '.join(set_parts)} "
                f"WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id IN ({ph})",
                [*base_vals, h_id, s_id, shop_id, *chunk])
            _tick(len(chunk))

    # ── 대상 매장에 이미 있는 gd_id 사전 조회 (MERGE + HOLDLOCK 대체) ──
    # 존재 여부를 미리 알면 락 없이 INSERT/UPDATE를 갈라 실행할 수 있고,
    # '있으면 UPDATE·없으면 INSERT' 이므로 같은 요청을 다시 보내도 결과가 같다(멱등).
    existing = _fetch_existing_gd_ids(cur, h_id, s_id, target_shop_ids)

    own_shop_id = str(goods_rows[0].get('shop_id') or '').strip()

    for shop_id in target_shop_ids:
        shop_key = str(shop_id or '').strip()
        exist_set = existing.setdefault(shop_key, set())
        is_own_shop = (shop_key == own_shop_id)

        partial_groups = {}   # (cols_tuple, vals_tuple) -> [gd_id]  (현재 매장 전용)

        for gd in goods_rows:
            was_empty = not (gd.get('gd_id') or '').strip()
            gd_id = _prepare(gd)
            if was_empty:
                # 이 요청에서 새로 채번된 행 → 화면이 _uid로 매칭해 반영
                # (_prepare가 gd에 기록하므로 매장을 여러 곳 돌아도 첫 회 1번만 잡힌다)
                new_ids.append({'_uid': gd.get('_uid'), 'gd_id': gd_id})

            if _nid(gd_id) not in exist_set:
                # 이 매장에 없음 → INSERT (신규 등록 / 분배 대상 매장에 아직 없는 상품)
                parts, bind_vals = _insert_bind(gd, gd_id, shop_id)
                _exec_nvarchar_safe(
                    cur,
                    f"INSERT INTO goods ({', '.join(insert_cols)}) VALUES ({', '.join(parts)})",
                    bind_vals)
                exist_set.add(_nid(gd_id))
                saved_count += 1
                _tick()
                continue

            # 이미 있음 → UPDATE
            # 현재 매장 저장일 때만 변경컬럼(_chg) 묶음 처리 사용.
            # 분배는 '다른 매장으로 복사'라 전체 컬럼을 덮어써야 한다.
            cols = _changed_cols(gd) if is_own_shop else None
            if cols:
                # 변경된 컬럼만 → 같은 (컬럼, 값) 그룹으로 묶어 뒤에서 일괄 UPDATE
                vals = tuple(_val(c, gd.get(c)) for c in cols)
                partial_groups.setdefault((tuple(cols), vals), []).append(gd_id)
            else:
                set_parts, bind_vals = _update_bind(gd, gd_id, shop_id)
                _exec_nvarchar_safe(
                    cur,
                    f"UPDATE goods SET {', '.join(set_parts)} WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?",
                    bind_vals)
                saved_count += 1
                _tick()

        # 변경컬럼 그룹별 묶음 UPDATE (내부에서 IN 1000개씩 + 청크 커밋)
        for (cols, vals), gd_ids in partial_groups.items():
            _exec_partial_update(list(cols), list(vals), gd_ids, shop_id)
            saved_count += len(gd_ids)

    conn.commit()
    return {"saved": saved_count, "shops": len(target_shop_ids), "goods": len(goods_rows), "new_ids": new_ids}


def delete_goods_with_bsn_check(conn: pyodbc.Connection, h_id: str, s_id: str,
                                shop_id: str, gd_ids: list, username: str):
    """유통형 상품 삭제.
    bsn_gd(최근 1년)에 판매 이력이 있으면 live_yn='N'로 비활성, 없으면 실제 DELETE.
    """
    cur = conn.cursor()
    deleted = []
    disabled = []

    check_sql = """
    SELECT TOP 1 1
      FROM bsn_gd WITH(NOLOCK)
     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
       AND bsn_dt >= CONVERT(CHAR(8), DATEADD(YEAR, -1, GETDATE()), 112)
    """

    for gd_id in gd_ids or []:
        gid = (gd_id or '').strip()
        if not gid:
            continue
        cur.execute(check_sql, (h_id, s_id, shop_id, gid))
        if cur.fetchone():
            cur.execute(
                "UPDATE goods SET live_yn = 'N', mod_dt = GETDATE(), mod_usrid = ? "
                "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?",
                (username, h_id, s_id, shop_id, gid))
            disabled.append(gid)
        else:
            cur.execute(
                "DELETE FROM goods WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?",
                (h_id, s_id, shop_id, gid))
            deleted.append(gid)

    conn.commit()
    return {"deleted": deleted, "disabled": disabled}
