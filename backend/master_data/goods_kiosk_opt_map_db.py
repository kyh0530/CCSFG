"""
키오스크 옵션조합 매핑관리 - DB 함수
GOODS_KIOSK_OPT_MAP(마스터) + GOODS_KIOSK_OPT_MAP_DTL(상세, 옵션조합 구성) 관리.

키오스크는 "기본품목 + 옵션 여러 개"로 판매를 기록하고(BSN_GD + BSN_GD_GDS),
POS는 옵션 조합까지 포함한 완결형 단품코드 1개로 판매를 기록한다.
이 두 테이블은 "기본품목 + 옵션조합" -> "목표 완결형 단품코드"를 매핑해
본사 상품 합산 리포트에서 재집계할 수 있게 하는 관리용 마스터/상세다.
"""
import pyodbc
from decimal import Decimal
from datetime import datetime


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


# ──────────────────────────────────────────────
# 매핑 목록 조회 (마스터 + 상세를 옵션조합 콤마 문자열로 합쳐서 반환)
# ──────────────────────────────────────────────

def fetch_map_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """shop_id는 항상 리터럴 그대로 매칭한다 - 'ALL'로 조회하면 실제로 shop_id='ALL'(본사 공통)로
    저장된 매핑만 나오고, 특정 매장(예: INC07)에 저장된 매핑은 섞이지 않는다."""
    cur = conn.cursor()
    sql = """
    SELECT m.h_id, m.s_id, m.shop_id,
           ISNULL(shop.shop_nm, m.shop_id) AS shop_nm,
           m.base_gd_id,
           ISNULL(bg.gd_nm, '') AS base_gd_nm,
           m.map_no, m.target_gd_id,
           ISNULL(tg.gd_nm, '') AS target_gd_nm,
           m.opt_cnt, m.live_yn, ISNULL(m.memo, '') AS memo, ISNULL(m.sort_no, 0) AS sort_no,
           m.cret_usrid, m.cret_dt, m.mod_usrid, m.mod_dt
    FROM goods_kiosk_opt_map m WITH(NOLOCK)
    LEFT JOIN shop WITH(NOLOCK)
           ON shop.h_id = m.h_id AND shop.s_id = m.s_id AND shop.shop_id = m.shop_id
    LEFT JOIN goods bg WITH(NOLOCK)
           ON bg.h_id = m.h_id AND bg.s_id = m.s_id AND bg.shop_id = m.shop_id AND bg.gd_id = m.base_gd_id
    LEFT JOIN goods tg WITH(NOLOCK)
           ON tg.h_id = m.h_id AND tg.s_id = m.s_id AND tg.shop_id = m.shop_id AND tg.gd_id = m.target_gd_id
    WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ?
    ORDER BY m.shop_id, m.base_gd_id, m.map_no
    """
    cur.execute(sql, h_id, s_id, shop_id)
    rows = _rows_to_dicts(cur)

    sql_dtl = """
    SELECT d.shop_id, d.base_gd_id, d.map_no, d.opt_gds_id,
           ISNULL(g.gd_nm, d.opt_gds_id) AS opt_gds_nm
    FROM goods_kiosk_opt_map_dtl d WITH(NOLOCK)
    LEFT JOIN goods g WITH(NOLOCK)
           ON g.h_id = d.h_id AND g.s_id = d.s_id AND g.shop_id = d.shop_id AND g.gd_id = d.opt_gds_id
    WHERE d.h_id = ? AND d.s_id = ? AND d.shop_id = ?
    ORDER BY d.shop_id, d.base_gd_id, d.map_no, ISNULL(d.sort_no, 0), d.opt_gds_id
    """
    cur.execute(sql_dtl, h_id, s_id, shop_id)
    dtl_rows = _rows_to_dicts(cur)

    combo_ids = {}
    combo_nms = {}
    for d in dtl_rows:
        key = (d['shop_id'], d['base_gd_id'], d['map_no'])
        combo_ids.setdefault(key, []).append(d['opt_gds_id'])
        combo_nms.setdefault(key, []).append(d['opt_gds_nm'])

    for r in rows:
        key = (r['shop_id'], r['base_gd_id'], r['map_no'])
        r['opt_combo'] = ','.join(combo_ids.get(key, []))
        r['opt_combo_nm'] = ','.join(combo_nms.get(key, []))

    return rows


# ──────────────────────────────────────────────
# 매핑 저장 (마스터 MERGE + 상세는 삭제 후 재입력)
# rows: [{base_gd_id, map_no(신규면 빈값), target_gd_id, opt_combo(콤마구분),
#         live_yn, memo, sort_no}, ...]
# ──────────────────────────────────────────────

def save_map(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
             rows: list, username: str):
    """rows 각 행의 shop_id가 있으면 그 값을 우선 사용(엑셀 일괄업로드 - 매장별로 다름),
    없으면 인자로 받은 shop_id를 사용(그리드 직접입력 - 화면에서 선택한 매장).
    둘 다 없으면 'ALL'(브랜드 전체 매장 공통 매핑)로 저장 - 매장 선택은 필수가 아니다."""
    cur = conn.cursor()
    now = datetime.now()
    saved = 0

    for r in rows:
        row_shop_id = (r.get('shop_id') or shop_id or 'ALL').strip() or 'ALL'
        base_gd_id = (r.get('base_gd_id') or '').strip()
        target_gd_id = (r.get('target_gd_id') or '').strip()
        opt_combo = (r.get('opt_combo') or '').strip()
        if not base_gd_id or not target_gd_id or not opt_combo:
            continue

        opt_ids = [o.strip() for o in opt_combo.split(',') if o.strip()]
        if not opt_ids:
            continue

        map_no = r.get('map_no')
        if not map_no:
            cur.execute("""
                SELECT ISNULL(MAX(map_no), 0) + 1
                FROM goods_kiosk_opt_map WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND base_gd_id = ?
            """, h_id, s_id, row_shop_id, base_gd_id)
            map_no = cur.fetchone()[0]

        cur.execute("""
            MERGE goods_kiosk_opt_map AS t
            USING (SELECT ? AS h_id, ? AS s_id, ? AS shop_id,
                          ? AS base_gd_id, ? AS map_no) AS s
            ON t.h_id = s.h_id AND t.s_id = s.s_id AND t.shop_id = s.shop_id
               AND t.base_gd_id = s.base_gd_id AND t.map_no = s.map_no
            WHEN MATCHED THEN UPDATE SET
                target_gd_id = ?, opt_cnt = ?, live_yn = ?, memo = ?, sort_no = ?,
                mod_usrid = ?, mod_dt = ?
            WHEN NOT MATCHED THEN INSERT
                (h_id, s_id, shop_id, base_gd_id, map_no, target_gd_id, opt_cnt,
                 live_yn, memo, sort_no, cret_usrid, cret_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """, (
            h_id, s_id, row_shop_id, base_gd_id, map_no,
            target_gd_id, len(opt_ids), r.get('live_yn') or 'Y', r.get('memo'), r.get('sort_no', 0),
            username, now,
            h_id, s_id, row_shop_id, base_gd_id, map_no, target_gd_id, len(opt_ids),
            r.get('live_yn') or 'Y', r.get('memo'), r.get('sort_no', 0), username, now,
        ))

        # 조합은 순서 무관 집합이므로 삭제 후 재입력이 가장 단순하고 확실하다.
        cur.execute("""
            DELETE FROM goods_kiosk_opt_map_dtl
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND base_gd_id = ? AND map_no = ?
        """, h_id, s_id, row_shop_id, base_gd_id, map_no)
        for idx, opt_id in enumerate(opt_ids):
            cur.execute("""
                INSERT INTO goods_kiosk_opt_map_dtl
                    (h_id, s_id, shop_id, base_gd_id, map_no, opt_gds_id, sort_no,
                     cret_usrid, cret_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, h_id, s_id, row_shop_id, base_gd_id, map_no, opt_id, (idx + 1) * 10,
                username, now)

        saved += 1

    conn.commit()
    return {"result": "ok", "saved": saved}


# ──────────────────────────────────────────────
# 매핑 삭제
# ──────────────────────────────────────────────

def delete_map(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
               base_gd_id: str, map_no: int):
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM goods_kiosk_opt_map_dtl
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND base_gd_id = ? AND map_no = ?
    """, h_id, s_id, shop_id, base_gd_id, map_no)
    cur.execute("""
        DELETE FROM goods_kiosk_opt_map
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND base_gd_id = ? AND map_no = ?
    """, h_id, s_id, shop_id, base_gd_id, map_no)
    conn.commit()
    return {"result": "ok"}


# ──────────────────────────────────────────────
# 리포트용: 브랜드 전체 매장 매핑을 한 번에 로드
# {(shop_id, base_gd_id, frozenset(옵션코드들)): target_gd_id}
# ──────────────────────────────────────────────

def fetch_map_dict_for_report(conn: pyodbc.Connection, h_id: str, s_id: str):
    """리포트 재집계용 매핑 조회 (포함매칭 방식).
    반환: {(shop_id, base_gd_id): [(등록옵션조합 frozenset, target_gd_id), ...]}
    리스트는 조합 원소 수가 많은(구체적인) 순으로 정렬 — 실제 판매 옵션조합이 이 등록조합을
    부분집합으로 포함하면(등록 안 한 다른 옵션이 더 붙어 있어도 무시) 매칭, 가장 구체적인 것 우선."""
    cur = conn.cursor()
    cur.execute("""
        SELECT m.shop_id, m.base_gd_id, m.map_no, m.target_gd_id
        FROM goods_kiosk_opt_map m WITH(NOLOCK)
        WHERE m.h_id = ? AND m.s_id = ? AND m.live_yn = 'Y'
    """, h_id, s_id)
    mst_rows = cur.fetchall()

    cur.execute("""
        SELECT d.shop_id, d.base_gd_id, d.map_no, d.opt_gds_id
        FROM goods_kiosk_opt_map_dtl d WITH(NOLOCK)
        WHERE d.h_id = ? AND d.s_id = ?
    """, h_id, s_id)
    dtl_rows = cur.fetchall()

    combo = {}
    for shop_id, base_gd_id, map_no, opt_gds_id in dtl_rows:
        combo.setdefault((shop_id, base_gd_id, map_no), set()).add(opt_gds_id)

    grouped = {}
    for shop_id, base_gd_id, map_no, target_gd_id in mst_rows:
        opt_set = frozenset(combo.get((shop_id, base_gd_id, map_no), set()))
        if opt_set:
            grouped.setdefault((shop_id, base_gd_id), []).append((opt_set, target_gd_id))

    for key, candidates in grouped.items():
        candidates.sort(key=lambda c: -len(c[0]))
    return grouped


# ──────────────────────────────────────────────
# 상품 마스터 목록 (기본품목/옵션/목표단품 선택용 - 화면에서 직접 코드 타이핑 대신 goods에서 선택)
# ──────────────────────────────────────────────

def fetch_goods_master_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """좌측 상품 목록 (대/중/소분류 캐스케이딩 필터용 gdmj_id/gdh_id 포함 - goods_add_fct_cret_db.py::fetch_goods_all 패턴).
    shop_id는 항상 리터럴 그대로 사용한다 - 'ALL'이면 매장별 상품은 보이지 않고 본사 공통(shop_id='ALL')
    상품만 보인다. ALL 매핑은 실제로 모든 매장에 존재하는 공통 상품만 참조해야 하므로, 특정 매장에만
    있는 상품을 섞어서 보여주지 않는다."""
    cur = conn.cursor()
    cur.execute("""
        SELECT g.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') AS gd_barcode,
               ISNULL(g.gd_uc, 0) AS gd_uc, ISNULL(g.gd_spl_st, 'N') AS gd_spl_st,
               g.gdmr_id, gm.gdmj_id, gj.gdh_id
        FROM goods g WITH(NOLOCK)
        LEFT JOIN goods_minor gm WITH(NOLOCK)
               ON gm.h_id = g.h_id AND gm.s_id = g.s_id
              AND gm.shop_id = g.shop_id AND gm.gdmr_id = g.gdmr_id
        LEFT JOIN goods_major gj WITH(NOLOCK)
               ON gj.h_id = g.h_id AND gj.s_id = g.s_id
              AND gj.shop_id = g.shop_id AND gj.gdmj_id = gm.gdmj_id
        WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ? AND g.live_yn = 'Y'
        ORDER BY g.gd_nm
    """, h_id, s_id, shop_id)
    return _rows_to_dicts(cur)


# ──────────────────────────────────────────────
# 세부옵션 후보 (기본품목=세트상품의 goods_special 구성상품만)
# 키오스크는 실제로 이 구성(goods_special) 안에서만 옵션을 고를 수 있으므로,
# "세부옵션 선택" 리스트는 전체 상품이 아니라 이 구성상품으로 한정한다.
# (goods_add_fct_cret_db.py::fetch_spl_detail과 동일 조인 패턴, 필요한 컬럼만 축소)
# ──────────────────────────────────────────────

def fetch_goods_special_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, base_gd_id: str):
    cur = conn.cursor()
    cur.execute("""
        SELECT gs.gds_id, gs.gds_nm, gs.gdsmr_id,
               ISNULL(gsm.gdsmr_nm, gs.gdsmr_id) AS gdsmr_nm,
               ISNULL(gs.sort_no, 0) AS sort_no
        FROM goods_special gs WITH(NOLOCK)
        LEFT OUTER JOIN goods_special_minor gsm WITH(NOLOCK)
               ON gsm.h_id = gs.h_id AND gsm.s_id = gs.s_id
              AND gsm.shop_id = gs.shop_id AND gsm.gdsmr_id = gs.gdsmr_id
        WHERE gs.h_id = ? AND gs.s_id = ? AND gs.shop_id = ? AND gs.gd_id = ?
          AND gs.live_yn = 'Y'
        ORDER BY ISNULL(gsm.sort_no, 0), gs.sort_no, gs.gds_nm
    """, h_id, s_id, shop_id, base_gd_id)
    return _rows_to_dicts(cur)
