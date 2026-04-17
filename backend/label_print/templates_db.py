"""
라벨 인쇄 – 템플릿 조회 DB 함수

노출 규칙:
  - shared_yn='Y' → 전체 공용. 모든 브랜드·매장이 바로 노출
  - shared_yn='N' → 단독. LABEL_TEMPLATE_SHOP에 해당 매장이 등록된 경우만 노출
                         (shop_id='ALL'이면 (h_id,s_id) 전체 매장 공통으로 노출)
"""
import json
import pyodbc
from decimal import Decimal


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


def _parse_json_array(s):
    """JSON 배열 문자열 → list. 비거나 오류면 []."""
    if not s:
        return []
    try:
        v = json.loads(s)
        return v if isinstance(v, list) else []
    except (ValueError, TypeError):
        return []


def _parse_csv(s):
    """쉼표 구분 문자열 → list. 비면 []."""
    if not s:
        return []
    return [t.strip() for t in str(s).split(",") if t.strip()]


def _shape_template(row: dict) -> dict:
    """프런트 전달용 정형화: JSON/CSV 컬럼을 배열로 변환."""
    return {
        "template_id":    row.get("template_id"),
        "template_name":  row.get("template_name"),
        "category":       row.get("category"),
        "component_name": row.get("component_name"),
        "width_mm":       row.get("width_mm"),
        "height_mm":      row.get("height_mm"),
        "preview_image":  row.get("preview_image"),
        "required_fields": _parse_json_array(row.get("required_fields")),
        "optional_fields": _parse_json_array(row.get("optional_fields")),
        "tags":            _parse_csv(row.get("tags")),
        "shared_yn":      row.get("shared_yn"),
        "sort_no":        row.get("sort_no"),
    }


def fetch_templates_for_user(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    category: str = "",
):
    """매장 사용자용 템플릿 목록 조회.

    한 방 조회:
      - shared_yn='Y' (전체 공용) 전부
      - shared_yn='N' 이면서 LABEL_TEMPLATE_SHOP에 (h_id,s_id, shop_id 또는 'ALL')
        로 활성 분배된 템플릿

    shop_id='ALL'(본사 공통 상품 조회 컨텍스트)인 경우, 단독 템플릿은 shop_id='ALL'
    분배만 인정한다 (특정 매장 row는 의미가 없음).
    """
    if shop_id == "ALL":
        shop_clause = "S.shop_id = 'ALL'"
        params = [h_id, s_id]
    else:
        shop_clause = "S.shop_id IN ('ALL', ?)"
        params = [h_id, s_id, shop_id]

    sql = f"""
    SELECT
        T.template_id, T.template_name, T.category, T.component_name,
        T.width_mm, T.height_mm, T.preview_image,
        T.required_fields, T.optional_fields, T.tags,
        T.shared_yn, T.sort_no
      FROM LABEL_TEMPLATE T WITH(NOLOCK)
     WHERE ISNULL(T.live_yn, 'Y') = 'Y'
       AND (
             ISNULL(T.shared_yn, 'Y') = 'Y'
          OR EXISTS (
                SELECT 1
                  FROM LABEL_TEMPLATE_SHOP S WITH(NOLOCK)
                 WHERE S.template_id = T.template_id
                   AND S.h_id = ? AND S.s_id = ?
                   AND {shop_clause}
                   AND ISNULL(S.live_yn, 'Y') = 'Y'
             )
           )
    """

    if (category or "").strip():
        sql += " AND T.category = ? "
        params.append(category.strip())

    sql += " ORDER BY T.sort_no, T.template_id "

    cur = conn.cursor()
    cur.execute(sql, params)
    rows = _rows_to_dicts(cur)
    return [_shape_template(r) for r in rows]
