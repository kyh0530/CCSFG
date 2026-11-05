"""
생산품 마스터 등록 - DB 함수
PRODUCT 테이블 CRUD (반제품 생산 마스터 - goods와 별개)

생산표 줄 = PRODUCT(생산품·묶음 제목 줄·빈 줄) + 생산 체크한 판매상품(goods.GD_PDT_YN='Y').
두 테이블의 순서 번호를 한 번호 체계로 섞어 정렬해 매장 화이트보드 생산표 모양을 그대로 옮긴다.
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal


# ────────────────── 생산표 줄 순서 (공용) ──────────────────
# 생산품등록(fetch_product_list)·생산수량 등록(product_entry_cret_db.fetch_producible_goods,
# 매장 직접 호출 포함)이 같은 순서로 보이도록 줄 종류·정렬식·조건을 여기 한 곳에 둔다.
#   - PRODUCT.PRD_LINE_KD : NULL=생산품, 'T'=묶음 제목 줄, 'B'=빈 줄
#   - 판매상품 순서는 goods.GD_PDT_SORT_NO. goods.SORT_NO 는 POS 상품 버튼 순서라 쓰지 않는다.
#   - 순서 미지정: 생산품 0(위), 판매상품 9999(아래). 순서를 바꿔 저장하면 1..N 으로 정리된다.
LINE_TITLE = 'T'
LINE_BLANK = 'B'
PRD_LINE_KD_SQL = "ISNULL(p.prd_line_kd, '')"
PRD_SORT_SQL = "ISNULL(p.sort_no, 0)"
GD_PDT_SORT_SQL = "ISNULL(g.gd_pdt_sort_no, 9999)"
GD_PDT_WHERE_SQL = "ISNULL(g.live_yn, 'Y') = 'Y' AND ISNULL(g.gd_pdt_yn, 'N') = 'Y'"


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


# ────────────────── 조회 ──────────────────

def fetch_product_list(conn: pyodbc.Connection,
                       h_id: str, s_id: str, shop_id: str):
    """생산표 줄 목록.

    src='P' : PRODUCT (생산품·제목 줄·빈 줄, 미사용 포함) — line_kd ''/'T'/'B'
    src='G' : 생산 체크한 판매상품 — 이 화면에서는 순서만 바꾼다 (이름·단가는 상품등록 관리)
    """
    sql = f"""
    ;WITH src AS (
        SELECT 'P' AS src, p.shop_id,
               p.prd_id, p.prd_nm, {PRD_LINE_KD_SQL} AS line_kd,
               ISNULL(p.prd_basic_qty, 0) AS prd_basic_qty,
               ISNULL(p.prd_day_qty,   0) AS prd_day_qty,
               ISNULL(p.prd_add_crg,   0) AS prd_add_crg,
               ISNULL(p.live_yn, 'Y') AS live_yn,
               {PRD_SORT_SQL} AS sort_no,
               p.memo, p.info,
               p.cret_usrid, p.cret_dt, p.mod_usrid, p.mod_dt
          FROM product p WITH(NOLOCK)
         WHERE p.h_id = ? AND p.s_id = ?
           AND p.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN p.shop_id ELSE ? END
        UNION ALL
        SELECT 'G' AS src, g.shop_id,
               g.gd_id, g.gd_nm, '' AS line_kd,
               NULL, NULL, NULL,
               'Y',
               {GD_PDT_SORT_SQL},
               NULL, NULL,
               NULL, NULL, NULL, NULL
          FROM goods g WITH(NOLOCK)
         WHERE g.h_id = ? AND g.s_id = ?
           AND g.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN g.shop_id ELSE ? END
           AND {GD_PDT_WHERE_SQL}
    )
    SELECT src, shop_id, prd_id, prd_nm, line_kd,
           prd_basic_qty, prd_day_qty, prd_add_crg,
           live_yn, sort_no, memo, info,
           cret_usrid, cret_dt, mod_usrid, mod_dt
      FROM src
     ORDER BY shop_id, sort_no, prd_nm
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id,
                      h_id, s_id, shop_id, shop_id)))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_prd_id(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str):
    """생산품 ID 자동 채번: PD + 6자리 (PD000001 ~ PD999998)"""
    sql = """
    SELECT ISNULL(MAX(prd_id), 'PD000000')
    FROM product WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(prd_id, 2) = 'PD'
        AND LEN(prd_id) = 8
        AND ISNUMERIC(SUBSTRING(prd_id, 3, 6)) = 1
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'PD000000'
    try:
        num = int(max_id[2:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 999999:
        raise ValueError("생산품 ID 등록 한도 초과입니다. 업체에 문의바랍니다.")
    return f'PD{num:06d}'


# ────────────────── 저장 ──────────────────

def save_products(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                  rows: list, username: str):
    """생산표 줄 배치 저장.

    src='G'(생산 체크 판매상품) : 생산 순서(goods.gd_pdt_sort_no)만 저장한다.
      goods.MOD_DT/MOD_USRID 는 바꾸지 않는다 — POS 마스터 수신·태블릿 메뉴 새로고침이
      MOD_DT 로 변경을 감지하는데, 생산 순서는 POS 로 내려가지 않는 값이다.
    그 외(생산품·제목 줄·빈 줄) : PRODUCT INSERT/UPDATE.
    """
    cur = conn.cursor()
    saved = 0
    for r in rows:
        prd_id = (r.get('prd_id') or '').strip()
        sort_no = int(r.get('sort_no') or 0)

        if r.get('src') == 'G':
            if not prd_id:
                continue
            cur.execute("""
                UPDATE goods SET gd_pdt_sort_no = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """, (sort_no, h_id, s_id, shop_id, prd_id))
            saved += 1
            continue

        line_kd = r.get('line_kd') if r.get('line_kd') in (LINE_TITLE, LINE_BLANK) else None
        prd_nm = (r.get('prd_nm') or '').strip()
        if line_kd != LINE_BLANK and not prd_nm:
            raise ValueError("제목 줄은 제목을, 생산품은 생산품명을 입력하세요.")
        is_new = r.get('_isNew', False)

        if is_new:
            if not prd_id:
                prd_id = _gen_next_prd_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO product
                    (h_id, s_id, shop_id, prd_id, prd_nm, prd_line_kd,
                     prd_basic_qty, prd_day_qty, prd_add_crg,
                     live_yn, sort_no, memo, info,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, prd_id,
                  prd_nm, line_kd,
                  r.get('prd_basic_qty') or 0,
                  r.get('prd_day_qty') or 0,
                  r.get('prd_add_crg') or 0,
                  r.get('live_yn', 'Y'),
                  sort_no,
                  r.get('memo'), r.get('info'),
                  username, username))
        else:
            cur.execute("""
                UPDATE product
                SET prd_nm = ?,
                    prd_line_kd = ?,
                    prd_basic_qty = ?,
                    prd_day_qty = ?,
                    prd_add_crg = ?,
                    live_yn = ?,
                    sort_no = ?,
                    memo = ?,
                    info = ?,
                    mod_usrid = ?,
                    mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prd_id = ?
            """, (prd_nm, line_kd,
                  r.get('prd_basic_qty') or 0,
                  r.get('prd_day_qty') or 0,
                  r.get('prd_add_crg') or 0,
                  r.get('live_yn', 'Y'),
                  sort_no,
                  r.get('memo'), r.get('info'),
                  username,
                  h_id, s_id, shop_id, prd_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 매장상품 생산 체크 ──────────────────

def set_goods_pdt_yn(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                     gd_ids: list, pdt_yn: str):
    """생산품등록 [매장상품 가져오기] 팝업의 체크 켜기/끄기 → goods.GD_PDT_YN 즉시 저장.

    - 상태가 실제로 바뀌는 상품만 UPDATE (이미 켜진 상품의 생산 순서는 그대로 둔다).
    - 켜기·끄기 모두 GD_PDT_SORT_NO 를 비운다 → 새로 켠 상품은 생산표 맨 아래(순서 미지정).
    - goods.MOD_DT/MOD_USRID 는 바꾸지 않는다 (save_products 와 같은 이유 — POS 재수신·태블릿 새로고침 방지).
    """
    ids = [g.strip() for g in (gd_ids or []) if g and g.strip()]
    if not ids:
        return {"updated": 0}
    cur = conn.cursor()
    updated = 0
    for i in range(0, len(ids), 200):
        chunk = ids[i:i + 200]
        marks = ",".join("?" * len(chunk))
        cur.execute(f"""
            UPDATE goods
               SET gd_pdt_yn = ?, gd_pdt_sort_no = NULL
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
               AND gd_id IN ({marks})
               AND ISNULL(gd_pdt_yn, 'N') <> ?
        """, (pdt_yn, h_id, s_id, shop_id, *chunk, pdt_yn))
        updated += max(cur.rowcount, 0)
    conn.commit()
    return {"updated": updated}


# ────────────────── 삭제 ──────────────────

def delete_product(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                   prd_id: str):
    """생산품 마스터 삭제 (생산내역 있으면 차단)"""
    cur = conn.cursor()

    cur.execute("""
        SELECT COUNT(*) FROM product_entry WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prd_id = ?
    """, (h_id, s_id, shop_id, prd_id))
    cnt = cur.fetchone()[0]
    if cnt and cnt > 0:
        raise ValueError(f"이미 생산내역이 등록된 생산품은 삭제할 수 없습니다 ({cnt}건).")

    cur.execute("""
        DELETE FROM product
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prd_id = ?
    """, (h_id, s_id, shop_id, prd_id))
    conn.commit()
    return {"deleted": cur.rowcount}
