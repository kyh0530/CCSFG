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
        "memo":           row.get("memo"),
        # 아래 3개는 디자인 탭에서만 채워진다. 인쇄 탭 조회에는 없으므로 False/None
        "editable":       bool(row.get("editable")),
        "shop_cnt":       row.get("shop_cnt"),
        "owner_shop_id":  row.get("owner_shop_id"),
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


# ══════════════════════════════════════════════════════════════════
#  라벨 디자인 만들기 (LabelDesigner) – 목록 / 저장 / 삭제
# ══════════════════════════════════════════════════════════════════
#
#  소유 규칙 (LABEL_TEMPLATE 에 소유자 컬럼이 없어 아래 조합으로 판단):
#
#    고칠 수 있는 내 디자인
#      = shared_yn='N'
#        AND LABEL_TEMPLATE_SHOP 의 살아있는 row 가 정확히 1건
#        AND 그 1건이 지금 보고 있는 (h_id, s_id, shop_id)
#
#    · 상단 매장이 특정 매장이면 → 그 매장만 보고, 그 매장만 고친다
#    · 상단 매장이 'ALL' 이면     → 브랜드 전체 매장이 보고, 본사만 고친다
#    · shared_yn='Y' 기본 제공 디자인, 여러 매장에 배포된 디자인 → 읽기 전용(복제만)
#
#  LABEL_TEMPLATE.required_fields / optional_fields 는 각 NVARCHAR(2000).
#  배치 정보를 이 두 칸에 나눠 담으므로 저장 전에 길이를 반드시 검사한다.

MAX_FIELDS_LEN = 2000            # 컬럼 한 칸이 담을 수 있는 글자 수
DESIGNER_COMPONENT = "DynamicLayout"


def _dump_fields(arr) -> str:
    """배치 배열 → 저장용 JSON 문자열. 공백 없이 최대한 짧게."""
    if not arr:
        return "[]"
    return json.dumps(arr, ensure_ascii=False, separators=(",", ":"))


def _owner_flags(conn: pyodbc.Connection, template_id: int,
                 h_id: str, s_id: str, shop_id: str):
    """(shared_yn, 배포된 매장 수, 내 매장 등록 수) 반환. 없는 디자인이면 None."""
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(T.shared_yn, 'Y'),
               (SELECT COUNT(*) FROM LABEL_TEMPLATE_SHOP S WITH(NOLOCK)
                 WHERE S.template_id = T.template_id
                   AND ISNULL(S.live_yn, 'Y') = 'Y'),
               (SELECT COUNT(*) FROM LABEL_TEMPLATE_SHOP S2 WITH(NOLOCK)
                 WHERE S2.template_id = T.template_id
                   AND S2.h_id = ? AND S2.s_id = ? AND S2.shop_id = ?
                   AND ISNULL(S2.live_yn, 'Y') = 'Y')
          FROM LABEL_TEMPLATE T WITH(NOLOCK)
         WHERE T.template_id = ?
           AND ISNULL(T.live_yn, 'Y') = 'Y'
    """, h_id, s_id, shop_id, template_id)
    row = cur.fetchone()
    if not row:
        return None
    return row[0], int(row[1] or 0), int(row[2] or 0)


def _assert_owner(conn: pyodbc.Connection, template_id: int,
                  h_id: str, s_id: str, shop_id: str):
    """내 디자인이 아니면 PermissionError."""
    flags = _owner_flags(conn, template_id, h_id, s_id, shop_id)
    if flags is None:
        raise PermissionError("이미 삭제되었거나 없는 디자인입니다.")
    shared_yn, shop_cnt, mine_cnt = flags
    if not (shared_yn == 'N' and shop_cnt == 1 and mine_cnt == 1):
        raise PermissionError(
            "여기서 만든 디자인이 아니라 고치거나 지울 수 없습니다. "
            "[복제]로 내 디자인을 새로 만들어 사용하세요."
        )


def fetch_designer_templates(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
):
    """디자인 탭 좌측 목록.

    인쇄 탭에서 보이는 디자인을 전부 내려주고, 고칠 수 있는 것만
    editable=True 로 표시한다 (읽기 전용은 복제해서 쓰라는 안내용).
    """
    if shop_id == "ALL":
        shop_clause = "S3.shop_id = 'ALL'"
        vis_params = [h_id, s_id]
    else:
        shop_clause = "S3.shop_id IN ('ALL', ?)"
        vis_params = [h_id, s_id, shop_id]

    sql = f"""
    SELECT
        T.template_id, T.template_name, T.category, T.component_name,
        T.width_mm, T.height_mm, T.preview_image,
        T.required_fields, T.optional_fields, T.tags,
        T.shared_yn, T.sort_no, T.memo,
        CASE WHEN ISNULL(T.shared_yn, 'Y') = 'N'
              AND (SELECT COUNT(*) FROM LABEL_TEMPLATE_SHOP S WITH(NOLOCK)
                    WHERE S.template_id = T.template_id
                      AND ISNULL(S.live_yn, 'Y') = 'Y') = 1
              AND (SELECT COUNT(*) FROM LABEL_TEMPLATE_SHOP S2 WITH(NOLOCK)
                    WHERE S2.template_id = T.template_id
                      AND S2.h_id = ? AND S2.s_id = ? AND S2.shop_id = ?
                      AND ISNULL(S2.live_yn, 'Y') = 'Y') = 1
             THEN 1 ELSE 0 END AS editable,
        -- 잠긴 이유를 화면에서 설명하기 위한 정보 (플레이스홀더 없음)
        (SELECT COUNT(*) FROM LABEL_TEMPLATE_SHOP S4 WITH(NOLOCK)
          WHERE S4.template_id = T.template_id
            AND ISNULL(S4.live_yn, 'Y') = 'Y') AS shop_cnt,
        (SELECT MIN(S5.shop_id) FROM LABEL_TEMPLATE_SHOP S5 WITH(NOLOCK)
          WHERE S5.template_id = T.template_id
            AND ISNULL(S5.live_yn, 'Y') = 'Y') AS owner_shop_id
      FROM LABEL_TEMPLATE T WITH(NOLOCK)
     WHERE ISNULL(T.live_yn, 'Y') = 'Y'
       AND (
             ISNULL(T.shared_yn, 'Y') = 'Y'
          OR EXISTS (
                SELECT 1
                  FROM LABEL_TEMPLATE_SHOP S3 WITH(NOLOCK)
                 WHERE S3.template_id = T.template_id
                   AND S3.h_id = ? AND S3.s_id = ?
                   AND {shop_clause}
                   AND ISNULL(S3.live_yn, 'Y') = 'Y'
             )
           )
     ORDER BY editable DESC, T.sort_no, T.template_id
    """
    params = [h_id, s_id, shop_id] + vis_params

    cur = conn.cursor()
    cur.execute(sql, params)
    rows = _rows_to_dicts(cur)
    return [_shape_template(r) for r in rows]


def save_template(
    conn: pyodbc.Connection,
    username: str,
    h_id: str,
    s_id: str,
    shop_id: str,
    payload: dict,
):
    """디자인 저장. template_id 가 없으면 새로 만들고, 있으면 고친다.

    새로 만들 때는 LABEL_TEMPLATE(shared_yn='N') 과 LABEL_TEMPLATE_SHOP 한 건을
    같은 트랜잭션으로 넣어 '이 매장 소유' 상태를 만든다.
    """
    name = (payload.get("template_name") or "").strip()
    if not name:
        raise ValueError("디자인 이름을 입력하세요.")
    name = name[:100]

    try:
        w = float(payload.get("width_mm") or 0)
        h = float(payload.get("height_mm") or 0)
    except (TypeError, ValueError):
        raise ValueError("라벨 크기가 올바르지 않습니다.")
    if not (1 <= w <= 300) or not (1 <= h <= 300):
        raise ValueError("라벨 가로·세로는 1~300mm 사이로 입력하세요.")

    required = payload.get("required_fields") or []
    optional = payload.get("optional_fields") or []
    if not isinstance(required, list) or not isinstance(optional, list):
        raise ValueError("배치 정보 형식이 올바르지 않습니다.")
    if not required and not optional:
        raise ValueError("라벨에 올릴 항목을 하나 이상 배치하세요.")

    req_s = _dump_fields(required)
    opt_s = _dump_fields(optional)
    if len(req_s) > MAX_FIELDS_LEN or len(opt_s) > MAX_FIELDS_LEN:
        raise ValueError(
            "배치한 항목이 너무 많습니다. "
            f"(항상 출력 {len(req_s)}자, 선택 출력 {len(opt_s)}자 — "
            f"각 {MAX_FIELDS_LEN}자 이내로 줄여주세요)"
        )

    category = (payload.get("category") or "가격표").strip()[:30]
    memo = ((payload.get("memo") or "").strip()[:500]) or None
    tags = ((payload.get("tags") or "").strip()[:200]) or None
    try:
        sort_no = int(payload.get("sort_no") or 100)
    except (TypeError, ValueError):
        sort_no = 100

    tid = payload.get("template_id")
    cur = conn.cursor()
    try:
        if tid:
            tid = int(tid)
            _assert_owner(conn, tid, h_id, s_id, shop_id)
            cur.execute("""
                UPDATE LABEL_TEMPLATE
                   SET template_name   = ?,
                       category        = ?,
                       component_name  = ?,
                       width_mm        = ?,
                       height_mm       = ?,
                       required_fields = ?,
                       optional_fields = ?,
                       tags            = ?,
                       memo            = ?,
                       sort_no         = ?,
                       mod_usrid       = ?,
                       mod_dt          = GETDATE()
                 WHERE template_id = ?
            """, name, category, DESIGNER_COMPONENT, w, h,
                 req_s, opt_s, tags, memo, sort_no, username, tid)
        else:
            # 레거시 'SQL Server' ODBC 드라이버에서는 INSERT 다음 execute 의
            # SCOPE_IDENTITY() 가 NULL 로 나온다 (배치가 달라 스코프가 끊긴다).
            # goods_image_cret_db.insert_file_dtl 과 같이 OUTPUT 절로 채번한다.
            cur.execute("""
                INSERT INTO LABEL_TEMPLATE
                  (template_name, category, component_name, width_mm, height_mm,
                   required_fields, optional_fields, tags, memo,
                   shared_yn, live_yn, sort_no, cret_usrid, cret_dt)
                OUTPUT INSERTED.template_id
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'N', 'Y', ?, ?, GETDATE())
            """, name, category, DESIGNER_COMPONENT, w, h,
                 req_s, opt_s, tags, memo, sort_no, username)

            row = cur.fetchone()
            tid = int(row[0]) if row and row[0] is not None else None
            if not tid:
                raise ValueError("디자인 번호를 만들지 못했습니다. 다시 시도하세요.")

            cur.execute("""
                INSERT INTO LABEL_TEMPLATE_SHOP
                  (template_id, h_id, s_id, shop_id, live_yn, sort_no, memo, cret_usrid, cret_dt)
                VALUES (?, ?, ?, ?, 'Y', 0, ?, ?, GETDATE())
            """, tid, h_id, s_id, shop_id, "라벨 디자인 만들기에서 생성", username)

        conn.commit()
    except Exception:
        conn.rollback()
        raise

    return {"result": "ok", "template_id": int(tid)}


def delete_template(
    conn: pyodbc.Connection,
    username: str,
    h_id: str,
    s_id: str,
    shop_id: str,
    template_id: int,
):
    """디자인 삭제. 실제로 지우지 않고 live_yn='N' 으로 감춘다.

    LABEL_TEMPLATE_SHOP row 는 남겨둔다 — 되살릴 때 소유 관계가 그대로 필요하다.
    """
    tid = int(template_id)
    _assert_owner(conn, tid, h_id, s_id, shop_id)

    cur = conn.cursor()
    try:
        cur.execute("""
            UPDATE LABEL_TEMPLATE
               SET live_yn   = 'N',
                   mod_usrid = ?,
                   mod_dt    = GETDATE()
             WHERE template_id = ?
        """, username, tid)
        conn.commit()
    except Exception:
        conn.rollback()
        raise

    return {"result": "ok", "template_id": tid}
