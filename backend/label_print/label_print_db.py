"""
라벨 인쇄 – 상품 조회 DB 함수

- goods 테이블에서 라벨 대상 상품 조회
- 카테고리(대/중/소) 중 하나 선택 필터
- 상품명/바코드 키워드 부분일치 검색
- 기준일(등록일/수정일) + 기간 필터
- 매장명은 shop 테이블 JOIN

주의:
    - goods는 (h_id, s_id, shop_id, gd_id) PK. shop_id='ALL'이면 해당 값이 'ALL'인 본사 공통 상품만 조회
    - 모든 SELECT는 WITH(NOLOCK)
    - 파라미터는 pyodbc placeholder로만 전달 (SQL Injection 방지)
"""
import pyodbc
from decimal import Decimal
from datetime import datetime, timedelta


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


def _parse_date(s: str):
    """yyyy-mm-dd 문자열 → datetime. 실패 시 None."""
    if not s:
        return None
    try:
        return datetime.strptime(s.strip(), "%Y-%m-%d")
    except ValueError:
        return None


def fetch_label_products(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    gdh_id: str = "",
    gdmj_id: str = "",
    gdmr_id: str = "",
    keyword: str = "",
    date_type: str = "",        # ''=미사용, 'reg'=등록일, 'upd'=수정일
    date_from: str = "",
    date_to: str = "",
):
    """라벨 인쇄 대상 상품 조회.

    반환 컬럼:
        gd_id, gd_nm, gd_barcode, gd_uc, gd_origin_nm,
        gd_prt_nm, gd_unit_std_nm,          -- 라벨 디자인에서 쓰는 출력용 이름·규격
        gdh_id, gdmj_id, gdmr_id, shop_id, shop_nm,
        cret_dt, mod_dt
    """
    sql_parts = ["""
    SELECT
        g.gd_id,
        g.gd_nm,
        ISNULL(g.gd_barcode, '')  AS gd_barcode,
        g.gd_uc,
        ISNULL(g.gd_origin_nm, '') AS gd_origin_nm,
        ISNULL(g.gd_prt_nm, '')      AS gd_prt_nm,
        ISNULL(g.gd_unit_std_nm, '') AS gd_unit_std_nm,
        ISNULL(gmnr.gdmj_id, '')  AS gdmj_id,
        ISNULL(gmj.gdh_id, '')    AS gdh_id,
        g.gdmr_id,
        g.shop_id,
        ISNULL(sh.shop_nm, '')    AS shop_nm,
        g.cret_dt,
        g.mod_dt
      FROM goods g WITH(NOLOCK)
      LEFT OUTER JOIN goods_minor gmnr WITH(NOLOCK)
        ON gmnr.h_id    = g.h_id
       AND gmnr.s_id    = g.s_id
       AND gmnr.shop_id = g.shop_id
       AND gmnr.gdmr_id = g.gdmr_id
      LEFT OUTER JOIN goods_major gmj WITH(NOLOCK)
        ON gmj.h_id    = gmnr.h_id
       AND gmj.s_id    = gmnr.s_id
       AND gmj.shop_id = gmnr.shop_id
       AND gmj.gdmj_id = gmnr.gdmj_id
      LEFT OUTER JOIN shop sh WITH(NOLOCK)
        ON sh.h_id   = g.h_id
       AND sh.s_id   = g.s_id
       AND sh.shop_id = g.shop_id
     WHERE g.h_id    = ?
       AND g.s_id    = ?
       AND g.shop_id = ?
       AND ISNULL(g.live_yn, 'Y') = 'Y'
    """]
    params = [h_id, s_id, shop_id]

    # 카테고리 필터 (대/중/소 중 하나만 와도 됨)
    if (gdh_id or "").strip():
        sql_parts.append(" AND gmj.gdh_id = ? ")
        params.append(gdh_id.strip())
    if (gdmj_id or "").strip():
        sql_parts.append(" AND gmnr.gdmj_id = ? ")
        params.append(gdmj_id.strip())
    if (gdmr_id or "").strip():
        sql_parts.append(" AND g.gdmr_id = ? ")
        params.append(gdmr_id.strip())

    # 키워드 (상품명 OR 바코드 부분일치)
    kw = (keyword or "").strip()
    if kw:
        sql_parts.append(" AND (g.gd_nm LIKE ? OR g.gd_barcode LIKE ?) ")
        like = f"%{kw}%"
        params.append(like)
        params.append(like)

    # 기준일 + 기간 (인덱스 활용을 위해 범위 조건)
    if date_type in ("reg", "upd"):
        col = "g.cret_dt" if date_type == "reg" else "g.mod_dt"
        dt_from = _parse_date(date_from)
        dt_to = _parse_date(date_to)
        if dt_from:
            sql_parts.append(f" AND {col} >= ? ")
            params.append(dt_from)
        if dt_to:
            # to 일자 23:59:59까지 포함 → (to + 1일) 미만
            sql_parts.append(f" AND {col} < ? ")
            params.append(dt_to + timedelta(days=1))

    sql_parts.append(" ORDER BY g.gd_id ")

    cur = conn.cursor()
    cur.execute("".join(sql_parts), params)
    return _rows_to_dicts(cur)
