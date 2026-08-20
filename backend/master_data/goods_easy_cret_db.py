"""
상품 PLU 관리 - DB 함수
소분류(goods_minor + goods_transform_minor) 조회/저장
상품 PLU(goods) 조회/저장/순서변경
변환상품 PLU(goods_transform) 조회/저장/삭제
상품 마스터(goods) 목록 조회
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
# 소분류 목록 (goods_minor UNION goods_transform_minor)
# ──────────────────────────────────────────────

def fetch_minor_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """소분류 목록 조회 (d_goods_minor_mst 기반)"""
    cur = conn.cursor()
    sql = """
    SELECT 'gdmr' AS flag,
           gm.h_id, gm.s_id, gm.shop_id,
           gm.gdmr_id, gm.gdmr_nm, gm.sort_no,
           ISNULL(gm.gdmr_dp_color, -1) AS gdmr_dp_color,
           ISNULL(gm.gdmr_dp_color_text, 0) AS gdmr_dp_color_text,
           ISNULL(gm.gdmr_dp_color_fcs, -1) AS gdmr_dp_color_fcs,
           ABS(ISNULL(gm.gdmr_text_size, 10)) AS gdmr_text_size,
           ISNULL(gm.gdmr_hgt_row, 0) AS gdmr_hgt_row,
           ISNULL(gm.gdmr_wdt_row, 5) AS gdmr_wdt_row,
           gm.live_yn,
           ISNULL(gm.gdmr_dp_yn, 'Y') AS gdmr_dp_yn,
           ISNULL(gm.GDMR_FOOTER_YN, 'N') AS gdmr_footer_yn,
           ISNULL(gm.GDMR_DP_ST, '') AS gdmr_dp_st,
           (SELECT COUNT(*) FROM goods g WITH(NOLOCK)
             WHERE g.h_id = gm.h_id AND g.s_id = gm.s_id AND g.shop_id = gm.shop_id
               AND g.gdmr_id = gm.gdmr_id AND g.live_yn = 'Y') AS plu_cnt
    FROM goods_minor gm WITH(NOLOCK)
    WHERE gm.h_id = ? AND gm.s_id = ? AND gm.shop_id = ?
      AND gm.live_yn = 'Y'
      AND ISNULL(gm.gdmr_bsn_yn, 'Y') = 'Y'
      AND ISNULL(gm.gdmr_dp_yn, 'Y') IN ('N','Y','I','','C')

    UNION ALL

    SELECT 'gdtmr' AS flag,
           gtm.h_id, gtm.s_id, gtm.shop_id,
           gtm.gdtmr_id AS gdmr_id, gtm.gdtmr_nm AS gdmr_nm,
           ISNULL(gtm.sort_no, 9999) AS sort_no,
           gtm.gdtmr_dp_color AS gdmr_dp_color,
           gtm.gdtmr_dp_color_text AS gdmr_dp_color_text,
           gtm.gdtmr_dp_color_fcs AS gdmr_dp_color_fcs,
           ABS(ISNULL(gtm.gdtmr_text_size, 10)) AS gdmr_text_size,
           ISNULL(gtm.gdtmr_hgt_row, 0) AS gdmr_hgt_row,
           ISNULL(gtm.gdtmr_wdt_row, 5) AS gdmr_wdt_row,
           gtm.live_yn,
           'Y' AS gdmr_dp_yn,
           ISNULL(gtm.gdtmr_footer_yn, 'N') AS gdmr_footer_yn,
           ISNULL(gtm.gdtmr_dp_st, '0') AS gdmr_dp_st,
           (SELECT COUNT(*) FROM goods_transform gt WITH(NOLOCK)
             WHERE gt.h_id = gtm.h_id AND gt.s_id = gtm.s_id AND gt.shop_id = gtm.shop_id
               AND gt.gdmr_id = gtm.gdtmr_id) AS plu_cnt
    FROM goods_transform_minor gtm WITH(NOLOCK)
    WHERE gtm.h_id = ? AND gtm.s_id = ? AND gtm.shop_id = ?
      AND gtm.live_yn = 'Y'
      AND ISNULL(gtm.gdtmr_bsn_yn, 'Y') = 'Y'

    ORDER BY sort_no, flag, gdmr_id
    """
    cur.execute(sql, h_id, s_id, shop_id, h_id, s_id, shop_id)
    return _rows_to_dicts(cur)


# ──────────────────────────────────────────────
# 소분류 설정 저장 (가로/세로/색상 등)
# ──────────────────────────────────────────────

def save_minor_settings(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        flag: str, gdmr_id: str, settings: dict, username: str):
    """소분류 설정 저장 (wdt_row, hgt_row, 색상 등)"""
    cur = conn.cursor()
    now = datetime.now()
    # 글자크기는 DB에 음수로 저장(POS 규약). 화면 표시는 ABS로 양수 변환. (예: 9 → -9)
    text_size = -abs(int(settings.get('gdmr_text_size', 10) or 10))

    if flag == 'gdmr':
        sql = """
        UPDATE goods_minor
        SET gdmr_nm = ?,
            gdmr_wdt_row = ?, gdmr_hgt_row = ?,
            gdmr_dp_color = ?, gdmr_dp_color_text = ?, gdmr_dp_color_fcs = ?,
            gdmr_text_size = ?, gdmr_footer_yn = ?, gdmr_dp_st = ?,
            mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
        """
        cur.execute(sql,
            settings.get('gdmr_nm', ''),
            settings.get('gdmr_wdt_row', 5),
            settings.get('gdmr_hgt_row', 0),
            settings.get('gdmr_dp_color', -1),
            settings.get('gdmr_dp_color_text', 0),
            settings.get('gdmr_dp_color_fcs', -1),
            text_size,
            settings.get('gdmr_footer_yn', 'N'),
            settings.get('gdmr_dp_st', ''),
            username, now,
            h_id, s_id, shop_id, gdmr_id,
        )
    else:
        sql = """
        UPDATE goods_transform_minor
        SET gdtmr_nm = ?,
            gdtmr_wdt_row = ?, gdtmr_hgt_row = ?,
            gdtmr_dp_color = ?, gdtmr_dp_color_text = ?, gdtmr_dp_color_fcs = ?,
            gdtmr_text_size = ?, gdtmr_footer_yn = ?, gdtmr_dp_st = ?,
            mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdtmr_id = ?
        """
        cur.execute(sql,
            settings.get('gdmr_nm', ''),
            settings.get('gdmr_wdt_row', 5),
            settings.get('gdmr_hgt_row', 0),
            settings.get('gdmr_dp_color', -1),
            settings.get('gdmr_dp_color_text', 0),
            settings.get('gdmr_dp_color_fcs', -1),
            text_size,
            settings.get('gdmr_footer_yn', 'N'),
            settings.get('gdmr_dp_st', '0'),
            username, now,
            h_id, s_id, shop_id, gdmr_id,
        )

    # WHERE가 한 행도 못 맞추면(키/shop_id 불일치) 조용히 성공처럼 보이는 것 방지.
    # rowcount가 -1(드라이버가 미보고)인 경우는 통과시킨다.
    if cur.rowcount == 0:
        raise ValueError(
            f"저장 대상 분류를 찾지 못했습니다 (flag={flag}, gdmr_id={gdmr_id}, shop_id={shop_id})"
        )

    conn.commit()
    return {"result": "ok", "rowcount": cur.rowcount}


# ──────────────────────────────────────────────
# 소분류 순서(sort_no) 일괄 저장
# ──────────────────────────────────────────────

def save_minor_sort(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    items: list, username: str):
    """소분류 sort_no 일괄 업데이트. items: [{flag, gdmr_id, sort_no}, ...]"""
    cur = conn.cursor()
    now = datetime.now()
    for item in items:
        flag    = item.get('flag')
        gdmr_id = item.get('gdmr_id')
        sort_no = item.get('sort_no', 9999)
        if flag == 'gdmr':
            cur.execute("""
                UPDATE goods_minor
                SET sort_no = ?, mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
            """, sort_no, username, now, h_id, s_id, shop_id, gdmr_id)
        elif flag == 'gdtmr':
            cur.execute("""
                UPDATE goods_transform_minor
                SET sort_no = ?, mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdtmr_id = ?
            """, sort_no, username, now, h_id, s_id, shop_id, gdmr_id)
    conn.commit()
    return {"result": "ok"}


# ──────────────────────────────────────────────
# 상품 PLU 목록 (일반 소분류용 - dw_1)
# ──────────────────────────────────────────────

def fetch_goods_plu_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, gdmr_id: str):
    """소분류(gdmr)에 속한 상품 PLU 목록"""
    cur = conn.cursor()
    sql = """
    SELECT gd_id, gd_nm, gdmr_id, gd_uc, sort_no,
           gd_dp_color,
           gd_dp_color_text,
           ISNULL(gd_dp_spc_yn, 'N') AS gd_dp_spc_yn,
           ISNULL(gd_dp_yn, 'Y') AS gd_dp_yn,
           ISNULL(gd_text_bold_yn, 'Y') AS gd_text_bold_yn,
           ISNULL(gd_text_size, 0) AS gd_text_size,
           live_yn AS goods_live_yn
    FROM goods WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND gdmr_id = ?
      AND live_yn = 'Y'
    ORDER BY sort_no, gd_id
    """
    cur.execute(sql, h_id, s_id, shop_id, gdmr_id)
    return _rows_to_dicts(cur)


# ──────────────────────────────────────────────
# 상품 PLU 순서/속성 저장 (일반 소분류용)
# ──────────────────────────────────────────────

def save_goods_plu(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                   items: list, username: str):
    """상품 PLU 순서 및 속성 일괄 저장"""
    cur = conn.cursor()
    now = datetime.now()   

    for item in items:
        gd_id = item.get('gd_id', '')

        # 신규 상품 (공백 등) - gd_id 없으면 자동 채번
        if item.get('_isNew'):
            # 자동 PK 채번
            cur.execute("""
                SELECT ISNULL(MAX(gd_id), 'SCC000')
                FROM goods WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                  AND LEFT(gd_id, 3) = 'SCC'
                  AND SUBSTRING(gd_id, 4, 3) > '0'
                  AND SUBSTRING(gd_id, 4, 3) < '999'
            """, h_id, s_id, shop_id)
            row = cur.fetchone()
            max_id = row[0] if row else 'SCC000'
            next_num = int(max_id[3:]) + 1
            gd_id = f'SCC{next_num:03d}'

            cur.execute("""
                INSERT INTO goods (h_id, s_id, shop_id, gd_id, gd_nm, gdmr_id,
                    gd_uc, gd_pkg_uc, gd_dlr_uc, gd_cs_uc,
                    unit_id, gd_dp_spc_yn, gd_dp_yn, gd_dp_color, gd_text_bold_yn,
                    gd_svc_crg_dval, gd_env_crg_dval, stk_qty, gd_tax_st,
                    sort_no, live_yn, cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?,
                        ?, 0, 0, 0,
                        'EA', ?, ?, ?, ?,
                        0, 0, 0, 'V',
                        ?, 'Y', ?, ?, ?, ?)
            """,
                h_id, s_id, shop_id, gd_id,
                item.get('gd_nm', '[공백]'),
                item.get('gdmr_id', ''),
                item.get('gd_uc', 0),
                item.get('gd_dp_spc_yn', 'Y'),
                item.get('gd_dp_yn', 'Y'),
                item.get('gd_dp_color'),
                item.get('gd_text_bold_yn', 'Y'),
                item.get('sort_no', 0),
                username, now, username, now,
            )
        else:
            # 기존 상품 업데이트 (순서, 색상, 볼드, 폰트 등)
            cur.execute("""
                UPDATE goods
                SET sort_no = ?, gd_dp_color = ?, gd_dp_spc_yn = ?,
                    gd_text_bold_yn = ?, gd_text_size = ?,
                    mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """,
                item.get('sort_no', 0),
                item.get('gd_dp_color', 0),
                item.get('gd_dp_spc_yn', 'N'),
                item.get('gd_text_bold_yn', 'Y'),
                item.get('gd_text_size', 0),
                username, now,
                h_id, s_id, shop_id, item['gd_id'],
            )

    conn.commit()
    return {"result": "ok", "count": len(items)}


# ──────────────────────────────────────────────
# 상품 PLU 비활성 (삭제 대신 live_yn='N')
# ──────────────────────────────────────────────

def deactivate_goods_plu(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                         gd_id: str, username: str):
    """상품 PLU 비활성화 (live_yn='N')"""
    cur = conn.cursor()
    now = datetime.now()
    cur.execute("""
        UPDATE goods
        SET live_yn = 'N', mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
    """, username, now, h_id, s_id, shop_id, gd_id)
    conn.commit()
    return {"result": "ok"}


# ──────────────────────────────────────────────
# 공백상품 조회 (goods에서 gd_dp_spc_yn='Y' 1건)
# ──────────────────────────────────────────────

def fetch_spacer_goods(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """goods 테이블에서 공백상품(gd_dp_spc_yn='Y') 1건 조회.
    - LEFT(gd_id,1)='S': 시스템 자동생성 공백(SCCxxx)만 대상. 실제 상품 gd_id(예: 'G'로 시작하는 블랙슈가라떼) 제외.
    - ORDER BY ISNULL(mod_dt, cret_dt) DESC: 공백상품이 여러 건(수백 건)일 때 임의 선택되지 않도록,
      가장 최근에 생성/수정된 공백 1건을 결정적으로 선택.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1 gd_id, gd_nm
        FROM goods WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND gd_dp_spc_yn = 'Y' AND live_yn = 'Y'
          AND LEFT(gd_id, 1) = 'S'
        ORDER BY ISNULL(mod_dt, cret_dt) DESC
    """, h_id, s_id, shop_id)
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return dict(zip(columns, [_convert_value(v) for v in row]))


# ──────────────────────────────────────────────
# 변환상품 PLU (가상소분류용 - dw_transform)
# ──────────────────────────────────────────────

def fetch_transform_plu_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                              gdmr_id: str):
    """PLU(가상)분류(gdtmr)에 속한 PLU 목록"""
    cur = conn.cursor()
    sql = """
    SELECT gt.gdt_no, gt.gd_id,
           CASE WHEN ISNULL(gt.gdt_nm, '') = '' THEN ISNULL(g.gd_nm, '') ELSE gt.gdt_nm END AS gd_nm,
           gt.gdmr_id,
           CASE WHEN ISNULL(gt.gdt_trs_yn, 'N') = 'Y' THEN ISNULL(gt.gdt_uc, 0) ELSE ISNULL(g.gd_uc, 0) END AS gd_dp_uc,
           CASE WHEN ISNULL(gt.gdt_trs_yn, 'N') = 'Y' THEN ISNULL(gt.gdt_uc, 0) ELSE ISNULL(g.gd_uc, 0) END AS gd_uc,
           gt.sort_no,
           gt.gd_dp_color,
           ISNULL(g.gd_dp_spc_yn, 'N') AS gd_dp_spc_yn,
           ISNULL(g.gd_dp_yn, 'Y') AS gd_dp_yn,
           ISNULL(gt.gd_text_bold_yn, 'Y') AS gd_text_bold_yn,
           ISNULL(gt.gd_text_size, 0) AS gd_text_size,
           gt.live_yn AS goods_transform_live_yn
    FROM goods_transform gt WITH(NOLOCK)
    LEFT JOIN goods g WITH(NOLOCK)
           ON g.h_id = gt.h_id AND g.s_id = gt.s_id AND g.shop_id = gt.shop_id AND g.gd_id = gt.gd_id
    WHERE gt.h_id = ? AND gt.s_id = ? AND gt.shop_id = ?
      AND gt.gdmr_id = ?
      AND (gt.gd_id = '' OR gt.gd_id IS NULL OR (g.gd_id IS NOT NULL AND ISNULL(g.live_yn, 'Y') = 'Y'))
    ORDER BY gt.sort_no, gt.gdt_no
    """
    cur.execute(sql, h_id, s_id, shop_id, gdmr_id)
    return _rows_to_dicts(cur)


def save_transform_plu(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                       gdmr_id: str, items: list, username: str):
    """변환상품 PLU 저장 (신규 추가 + 순서/속성 업데이트)"""
    cur = conn.cursor()
    now = datetime.now()

    # gdt_no 최대값 조회
    cur.execute("""
        SELECT ISNULL(MAX(gdt_no), 0)
        FROM goods_transform WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
    """, h_id, s_id, shop_id, gdmr_id)
    max_gdt_no = cur.fetchone()[0]
    next_no = max_gdt_no + 1

    for idx, item in enumerate(items):
        sort_no = (idx + 1) * 10  # 순서는 배열 인덱스 기준으로 강제 할당
        if item.get('_isNew'):
            # 신규 변환상품 추가
            cur.execute("""
                INSERT INTO goods_transform
                    (h_id, s_id, shop_id, gdmr_id, gdt_no,
                     gd_id, gdt_nm, gdt_uc,
                     gd_dp_color, gd_text_bold_yn, sort_no,
                     live_yn,
                     cret_usrid, cret_dt,
                     mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        'Y',
                        ?, ?,
                        ?, ?)
            """,
                h_id, s_id, shop_id, gdmr_id, next_no,
                item.get('gd_id', ''), None,  # gdt_nm: 표시명 override 편집 UI가 없으므로 항상 NULL (조회 시 goods.gd_nm로 자동 대체)
                item.get('gd_uc', 0) or None,
                item.get('gd_dp_color', 0), item.get('gd_text_bold_yn', 'Y'),
                sort_no,
                username, now, username, now,
            )
            next_no += 1
        else:
            # 기존 업데이트
            cur.execute("""
                UPDATE goods_transform
                SET sort_no = ?, gd_dp_color = ?,
                    gd_text_bold_yn = ?, gd_text_size = ?,
                    mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                  AND gdmr_id = ? AND gdt_no = ?
            """,
                sort_no,
                item.get('gd_dp_color', 0),
                item.get('gd_text_bold_yn', 'Y'),
                item.get('gd_text_size', 0),
                username, now,
                h_id, s_id, shop_id, gdmr_id, item['gdt_no'],
            )

    conn.commit()
    return {"result": "ok", "count": len(items)}


def delete_transform_plu(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                         gdmr_id: str, gdt_no: int):
    """변환상품 PLU 삭제 (실제 DELETE)"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM goods_transform
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND gdmr_id = ? AND gdt_no = ?
    """, h_id, s_id, shop_id, gdmr_id, gdt_no)
    conn.commit()
    return {"result": "ok"}


# ──────────────────────────────────────────────
# 상품 마스터 목록 (dw_gd - PLU(가상)분류에서 드래그 소스)
# ──────────────────────────────────────────────

def fetch_goods_master_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """상품 마스터 목록 (d_goods_rtv 기반 - 변환PLU 드래그용)
    분류 캐스케이딩 필터(대/중/소)·바코드 검색에 사용하므로 gdh_id/gdmj_id/gd_barcode JOIN 포함."""
    cur = conn.cursor()
    sql = """
    SELECT g.gd_id, g.gd_nm, g.gd_barcode,
           g.gdmr_id, gm.gdmj_id, gj.gdh_id,
           g.gd_uc,
           ISNULL(g.gd_dp_color, 0) AS goods_gd_dp_color,
           g.live_yn
    FROM goods g WITH(NOLOCK)
    LEFT JOIN goods_minor gm WITH(NOLOCK)
           ON gm.h_id = g.h_id AND gm.s_id = g.s_id
          AND gm.shop_id = g.shop_id AND gm.gdmr_id = g.gdmr_id
    LEFT JOIN goods_major gj WITH(NOLOCK)
           ON gj.h_id = g.h_id AND gj.s_id = g.s_id
          AND gj.shop_id = g.shop_id AND gj.gdmj_id = gm.gdmj_id
    WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
      AND g.live_yn = 'Y'
    ORDER BY g.gdmr_id, g.sort_no, g.gd_id
    """
    cur.execute(sql, h_id, s_id, shop_id)
    return _rows_to_dicts(cur)


# ──────────────────────────────────────────────
# PLU(가상)분류 신규 추가 (ue_new)
# ──────────────────────────────────────────────

def add_transform_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        gdtmr_nm: str, username: str):
    """PLU(가상)분류 신규 추가"""
    cur = conn.cursor()
    now = datetime.now()

    # PK 자동 채번 (CF + 4자리)
    cur.execute("""
        SELECT ISNULL(MAX(gdtmr_id), 'CF0000')
        FROM goods_transform_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND LEFT(gdtmr_id, 2) = 'CF'
          AND SUBSTRING(gdtmr_id, 3, 4) > '0'
          AND SUBSTRING(gdtmr_id, 3, 4) < '9999'
    """, h_id, s_id, shop_id)
    row = cur.fetchone()
    max_id = row[0] if row else 'CF0000'
    next_num = int(max_id[2:]) + 1
    gdtmr_id = f'CF{next_num:04d}'

    cur.execute("""
        INSERT INTO goods_transform_minor
            (h_id, s_id, shop_id, gdtmr_id, if_id, gdtmr_nm,
             gdtmr_dp_color, gdtmr_dp_color_text, gdtmr_dp_color_fcs,
             gdtmr_wdt_row, gdtmr_hgt_row, gdtmr_text_size,
             live_yn, sort_no,
             cret_usrid, cret_dt, mod_usrid, mod_dt)
        VALUES (?, ?, ?, ?, ?, ?,
                0, 0, 0,
                5, 0, -10,
                'Y', 9999,
                ?, ?, ?, ?)
    """,
        h_id, s_id, shop_id, gdtmr_id, gdtmr_id, gdtmr_nm,
        username, now, username, now,
    )
    conn.commit()
    return {"result": "ok", "gdtmr_id": gdtmr_id}


# ──────────────────────────────────────────────
# PLU(가상)분류 삭제 (분류 + 하위 변환PLU 함께 삭제)
# ──────────────────────────────────────────────

def delete_transform_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                           gdtmr_id: str, username: str):
    """PLU(가상)분류 삭제.
    goods_transform_minor(분류)와 goods_transform(하위 PLU)를 함께 실제 삭제한다.
    가상분류는 표시용 매핑이므로 실제 상품(goods)·매출에는 영향 없음."""
    cur = conn.cursor()
    deleted = 0

    # ① 하위 변환PLU 먼저 삭제 (FK 무결성 유지)
    cur.execute("""
        DELETE FROM goods_transform
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
    """, h_id, s_id, shop_id, gdtmr_id)
    deleted = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0

    # ② 가상분류 삭제
    cur.execute("""
        DELETE FROM goods_transform_minor
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdtmr_id = ?
    """, h_id, s_id, shop_id, gdtmr_id)

    conn.commit()
    return {"result": "ok", "plu_deleted": deleted}
