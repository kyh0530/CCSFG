"""
상품 PLU 관리 - DB 함수
소분류(goods_minor + goods_transform_minor) 조회/저장
상품 PLU(goods) 조회/저장/순서변경
변환상품 PLU(goods_transform) 조회/저장/삭제
상품 마스터(goods) 목록 조회
타매장 PLU 복사 (원본매장 → 받을매장) 미리보기/실행
"""
import re
import pyodbc
from decimal import Decimal
from datetime import datetime

# 타매장 PLU 복사에서 재사용 (순환 참조 없음 → 파일 상단 import)
from master_data.goods_cret_db import _check_barcode_conflicts
from master_data.goods_kind_cret_db import (
    _upsert_higher, _upsert_major, _upsert_minor,
)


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
           -- 상위 분류(대/중). 화면 상단 대/중/소 검색조건용
           ISNULL(gm.gdmj_id, '') AS gdmj_id,
           ISNULL(gj.gdmj_nm, '') AS gdmj_nm,
           ISNULL(gj.gdh_id,  '') AS gdh_id,
           ISNULL(gh.gdh_nm,  '') AS gdh_nm,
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
    LEFT JOIN goods_major gj WITH(NOLOCK)
           ON gj.h_id = gm.h_id AND gj.s_id = gm.s_id
          AND gj.shop_id = gm.shop_id AND gj.gdmj_id = gm.gdmj_id
    LEFT JOIN goods_higher gh WITH(NOLOCK)
           ON gh.h_id = gj.h_id AND gh.s_id = gj.s_id
          AND gh.shop_id = gj.shop_id AND gh.gdh_id = gj.gdh_id
    WHERE gm.h_id = ? AND gm.s_id = ? AND gm.shop_id = ?
      AND gm.live_yn = 'Y'
      AND ISNULL(gm.gdmr_bsn_yn, 'Y') = 'Y'
      AND ISNULL(gm.gdmr_dp_yn, 'Y') IN ('N','Y','I','','C')

    UNION ALL

    SELECT 'gdtmr' AS flag,
           gtm.h_id, gtm.s_id, gtm.shop_id,
           gtm.gdtmr_id AS gdmr_id, gtm.gdtmr_nm AS gdmr_nm,
           ISNULL(gtm.sort_no, 9999) AS sort_no,
           -- 가상분류는 대/중분류에 속하지 않는다 (빈 값 → 상단 분류검색에서 제외됨)
           '' AS gdmj_id, '' AS gdmj_nm, '' AS gdh_id, '' AS gdh_nm,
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
           ISNULL(gd_bsn_h_yn, 'Y') AS gd_bsn_h_yn,   -- 매장 판매 (화면 매장/포장 조회조건, POS 와 같이 NULL=판매)
           ISNULL(gd_bsn_p_yn, 'Y') AS gd_bsn_p_yn,   -- 포장 판매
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


def ensure_spacer_goods(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, username: str):
    """[CCSFG 2026-10-29] 공백상품이 없으면 만든다 — PB w_goods_easy_cret_plu.wf_spc_gd_cret (POS PLU 구성, 메뉴 m_posplu구성).
    PB 규칙: gd_id 'SPC' + 3자리, gdmr_id = 그 매장의 가장 작은 소분류, gd_nm '공백', 단가 0, unit 'EA', 사용 Y, sort_no 990,
             gd_dp_yn 'Y', gd_dp_spc_yn 'Y', 봉사료·환경 부담금 0.
    PB 는 SPC001(3자리)을 만들고 변환 줄에는 'SPC' + 4자리를 넣는 어긋남이 있어, 웹은 만든 ID 그대로 돌려준다.
    사용: goods_easy_cret_router.py POST /spacer-goods/ensure (상품 PLU 관리 — 가상분류 공백 추가)"""
    found = fetch_spacer_goods(conn, h_id, s_id, shop_id)
    if found:
        return found
    cur = conn.cursor()
    try:
        cur.execute("SELECT MIN(gdmr_id) FROM goods_minor WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop_id)
        gdmr = (cur.fetchone() or [None])[0]
        if not gdmr:
            raise ValueError("분류가 없습니다. 상품 분류 등록을 먼저 하세요.")   # PB 문구
        cur.execute("SELECT MAX(gd_id) FROM goods WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? "
                    "AND gd_id LIKE 'SPC[0-9][0-9][0-9]' AND LEN(gd_id) = 6", h_id, s_id, shop_id)
        mx = (cur.fetchone() or [None])[0]
        nxt = int(str(mx)[3:]) + 1 if mx else 1
        if nxt > 999:
            raise ValueError("공백상품 번호를 더 만들 수 없습니다. 담당자에게 문의바랍니다.")
        gd_id = f"SPC{nxt:03d}"
        cur.execute("INSERT INTO goods (h_id, s_id, shop_id, gd_id, if_id, gdmr_id, gd_nm, gd_uc, gd_pkg_uc, gd_dlr_uc, gd_cs_uc, unit_id, live_yn, "
                    "sort_no, cret_usrid, cret_dt, stk_qty, gd_dp_yn, gd_dp_spc_yn, gd_svc_crg_dval, gd_env_crg_dval) "
                    "VALUES (?, ?, ?, ?, ?, ?, '공백', 0, 0, 0, 0, 'EA', 'Y', 990, ?, GETDATE(), 0, 'Y', 'Y', 0, 0)",
                    h_id, s_id, shop_id, gd_id, gd_id, gdmr, username)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"gd_id": gd_id, "gd_nm": "공백"}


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
           ISNULL(g.gd_bsn_h_yn, 'Y') AS gd_bsn_h_yn,   -- 매장 판매 (화면 매장/포장 조회조건)
           ISNULL(g.gd_bsn_p_yn, 'Y') AS gd_bsn_p_yn,   -- 포장 판매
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
           ISNULL(g.gd_bsn_h_yn, 'Y') AS gd_bsn_h_yn,   -- PLU 에 끌어다 놓은 새 행도 매장/포장 조건에 맞게 보이도록
           ISNULL(g.gd_bsn_p_yn, 'Y') AS gd_bsn_p_yn,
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


# ══════════════════════════════════════════════════════════════════════
# 타매장 PLU 복사 (원본매장 → 받을매장)
#
# 신규 오픈 매장이 기존 매장(또는 본사 기준 shop_id='ALL')의 PLU 구성을
# 그대로 받아오기 위한 기능. 두 단계로 나눠 동작한다.
#   ① preview_plu_copy : 쓰기 없이 차이만 계산해서 화면에 보여준다
#   ② execute_plu_copy : 사용자가 확인·선택한 항목만 실제로 반영
#
# 복사 범위는 "가상분류(PLU분류) 버튼에 올라간 상품"으로 한정한다
# (= 원본 매장 goods_transform.gd_id 집합). 매장 상품 전체 복사는
# 상품등록 화면의 분배 기능이 담당하므로 여기서 중복 제공하지 않는다.
#
# 모든 단계는 멱등(idempotent)이다. 중간에 실패해도 같은 요청을 다시 보내면
# 정확히 같은 결과가 되고 중복 등록이 생기지 않는다.
#   · 분류/상품 : 존재 여부를 먼저 조회해 '없으면 INSERT · 다르면 UPDATE'
#   · 가상PLU   : 받을매장 것을 전부 지우고 원본을 그대로 다시 넣는 전체 교체
# ══════════════════════════════════════════════════════════════════════

_BATCH_IN     = 1000   # IN 절 파라미터 청크 (SQL Server 한 문장 바인딩 2100개 한도)
_UPDATE_CHUNK = 500    # goods UPDATE 커밋 단위 (행 락이 테이블 락으로 승격되는 것 방지)
_DELETE_TOP   = 500    # goods_transform DELETE 루프 단위 (같은 이유)
_ROW_LIMIT    = 2000   # 미리보기 목록 1개당 최대 반환 행수 (건수는 전체를 따로 집계)

# 원본과 맞출 상품 컬럼. 이 목록 밖(재고·부가옵션·프린터·세금·바코드·영업요일 등
# 매장이 따로 관리하는 값)은 절대 건드리지 않는다.
_CMP_TEXT_COLS = ('gd_nm', 'gdmr_id', 'gd_text_bold_yn', 'gd_dp_spc_yn', 'gd_dp_yn')
_CMP_NUM_COLS  = ('gd_uc', 'sort_no', 'gd_dp_color', 'gd_dp_color_text', 'gd_text_size')
_CMP_COLS      = _CMP_TEXT_COLS + _CMP_NUM_COLS
# 상품명·단가를 뺀 나머지 = '화면표시 속성'
_DISP_COLS     = ('gdmr_id', 'sort_no', 'gd_dp_color', 'gd_dp_color_text',
                  'gd_text_size', 'gd_text_bold_yn', 'gd_dp_spc_yn', 'gd_dp_yn')

# 화면에 보여줄 한글 이름 (DB 컬럼명을 사용자에게 그대로 노출하지 않는다)
_COL_LABEL = {
    'gd_nm': '상품명', 'gd_uc': '단가', 'gdmr_id': '소분류', 'sort_no': '표시순서',
    'gd_dp_color': '바탕색', 'gd_dp_color_text': '글자색', 'gd_text_size': '글자크기',
    'gd_text_bold_yn': '글자굵기', 'gd_dp_spc_yn': '공백버튼', 'gd_dp_yn': '화면표시',
}

# 소분류에서 원본과 맞출 화면설정. 상위분류(gdmj_id)·사용여부·메모 등
# 구조/매장 고유값은 제외한다.
_MINOR_DISP_COLS = ('gdmr_nm', 'gdmr_dp_yn', 'gdmr_dp_color', 'gdmr_dp_color_fcs',
                    'gdmr_dp_color_text', 'gdmr_text_size', 'gdmr_hgt_row',
                    'gdmr_wdt_row', 'gdmr_footer_yn', 'gdmr_dp_st', 'sort_no')
_MINOR_NUM_COLS  = ('gdmr_dp_color', 'gdmr_dp_color_fcs', 'gdmr_dp_color_text',
                    'gdmr_text_size', 'gdmr_hgt_row', 'gdmr_wdt_row', 'sort_no')
_MINOR_LABEL = {
    'gdmr_nm': '분류명', 'gdmr_dp_yn': '화면보임', 'gdmr_dp_color': '바탕색',
    'gdmr_dp_color_fcs': '선택색', 'gdmr_dp_color_text': '글자색',
    'gdmr_text_size': '글자크기', 'gdmr_hgt_row': '세로줄수', 'gdmr_wdt_row': '가로칸수',
    'gdmr_footer_yn': '페이지이동', 'gdmr_dp_st': '색상효과', 'sort_no': '표시순서',
}

# _upsert_minor / _upsert_major / _upsert_higher 가 요구하는 컬럼 목록.
# (SELECT * 금지 규약 때문에 명시한다)
_MINOR_SEL_COLS = ('gdmr_id', 'gdmr_nm', 'gdmj_id', 'gdmr_dp_yn', 'gdmr_dp_color',
                   'gdmr_dp_color_fcs', 'gdmr_dp_color_text', 'gdmr_text_size',
                   'gdmr_dp_aln', 'gdmr_bsn_yn', 'gdmr_prs_yn', 'gdmr_hgt_row',
                   'gdmr_wdt_row', 'gdmr_psr', 'gdmr_footer_yn', 'gdmr_dp_st',
                   'tablet_use_yn', 'gdt_dn_yn', 'gdmr_eng_nm',
                   'live_yn', 'if_id', 'memo', 'info', 'sort_no')
_MAJOR_SEL_COLS = ('gdmj_id', 'gdmj_nm', 'gdh_id', 'gdmj_dp_yn', 'gdmj_prs_yn',
                   'live_yn', 'if_id', 'memo', 'info', 'sort_no')
_HIGHER_SEL_COLS = ('gdh_id', 'gdh_nm', 'live_yn', 'if_id', 'memo', 'info', 'sort_no')

_TABLE_COLS_CACHE = {}


def _table_columns(cur, table: str) -> list:
    """테이블의 실제 컬럼 목록(정의 순서)을 돌려준다. 프로세스 단위 캐시.

    상품·가상PLU를 매장 간에 '그대로' 복제할 때 컬럼을 코드에 하드코딩하면
    나중에 컬럼이 추가됐을 때 조용히 누락된다(NOT NULL 컬럼이면 저장 자체가 실패).
    카탈로그에서 읽어 만들면 그런 누락이 원천적으로 생기지 않는다.
      · is_computed = 1      → 계산 컬럼은 INSERT 대상이 아니므로 제외
      · system_type_id = 189 → timestamp(rowversion)도 직접 넣을 수 없어 제외
    sys.columns 는 카탈로그 뷰라 WITH(NOLOCK) 힌트를 붙이지 않는다.
    """
    key = table.lower()
    cols = _TABLE_COLS_CACHE.get(key)
    if cols:
        return cols
    if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', table):
        raise ValueError(f"허용되지 않는 테이블명입니다: {table}")
    # 테이블명은 코드 상수라 바인딩 없이 넣는다.
    # (문자 파라미터를 쓰면 드라이버·인코딩 설정에 따라 sysname 비교가 깨질 수 있다)
    cur.execute(f"""
        SELECT c.name
          FROM sys.columns c
         WHERE c.object_id = OBJECT_ID('dbo.{table}')
           AND c.is_computed = 0 AND c.system_type_id <> 189
         ORDER BY c.column_id
    """)
    cols = [r[0] for r in cur.fetchall()]
    if not cols:
        raise ValueError(f"테이블 컬럼 정보를 읽지 못했습니다: {table}")
    _TABLE_COLS_CACHE[key] = cols
    return cols


def _copy_select_parts(cur, table: str, overrides: dict):
    """table 의 전체 컬럼을 다른 매장으로 복제하는 INSERT..SELECT 조각을 만든다.

    overrides: { 소문자컬럼명: (SQL조각, [바인딩값...]) }
               지정하지 않은 컬럼은 원본 행의 값(s.[컬럼])을 그대로 쓴다.
    반환: (컬럼목록SQL, SELECT식SQL, 바인딩값리스트)
    """
    cols = _table_columns(cur, table)
    sel, vals = [], []
    for c in cols:
        ov = overrides.get(c.lower())
        if ov is None:
            sel.append(f's.[{c}]')
        else:
            frag, binds = ov
            sel.append(frag)
            vals.extend(binds)
    return ', '.join(f'[{c}]' for c in cols), ', '.join(sel), vals


def _chunks(seq, size=_BATCH_IN):
    seq = list(seq)
    for i in range(0, len(seq), size):
        yield seq[i:i + size]


def _nid(v) -> str:
    """gd_id 정규화: 후행 공백 제거 + 대문자.
    SQL Server 의 '=' 비교는 후행 공백·대소문자를 무시하지만 파이썬 dict 비교는
    엄격하다. 레거시(PB) 데이터에 공백이 섞여 있어도 같은 상품으로 맞물리게 한다."""
    return str(v or '').strip().upper()


def _same_val(col: str, a, b, num_cols=_CMP_NUM_COLS) -> bool:
    """비교 컬럼 1개의 값이 같은지 판단 (숫자/문자 구분)."""
    if col in num_cols:
        try:
            return float(a or 0) == float(b or 0)
        except (TypeError, ValueError):
            return str(a or '') == str(b or '')
    return str(a or '').strip() == str(b or '').strip()


# 원본·받을매장 상품을 같은 규칙으로 정규화해서 읽는다.
# ISNULL 기본값을 양쪽에 똑같이 적용하고 저장할 때도 이 정규화된 값을 쓰기 때문에,
# 한 번 맞추고 나면 다시 비교해도 '변화 없음' 이 되어 멱등성이 유지된다.
_GOODS_CMP_SELECT = """
    SELECT gd_id,
           ISNULL(gd_nm, '')            AS gd_nm,
           ISNULL(gd_uc, 0)             AS gd_uc,
           ISNULL(gdmr_id, '')          AS gdmr_id,
           ISNULL(sort_no, 0)           AS sort_no,
           ISNULL(gd_dp_color, 0)       AS gd_dp_color,
           ISNULL(gd_dp_color_text, 0)  AS gd_dp_color_text,
           ISNULL(gd_text_size, 0)      AS gd_text_size,
           ISNULL(gd_text_bold_yn, 'Y') AS gd_text_bold_yn,
           ISNULL(gd_dp_spc_yn, 'N')    AS gd_dp_spc_yn,
           ISNULL(gd_dp_yn, 'Y')        AS gd_dp_yn,
           live_yn
      FROM goods WITH(NOLOCK)
     WHERE h_id = ? AND s_id = ? AND shop_id = ?
"""


def _fetch_goods_cmp(cur, h_id, s_id, shop_id, gd_ids, live_only):
    """비교용 상품 정보를 gd_id 청크 단위로 읽어 { 정규화gd_id: row } 로 돌려준다.

    ★ 원본은 live_yn='Y' 만, 받을매장은 live_yn 무관 전체를 읽는다.
      받을매장에 live_yn='N' 으로 죽어 있는 같은 gd_id 를 '없는 상품'으로 판정하면
      INSERT 에서 PK 위반이 난다. 판정 기준은 오직 gd_id 존재 여부다.
    """
    out = {}
    for chunk in _chunks(gd_ids):
        ph = ','.join(['?'] * len(chunk))
        sql = _GOODS_CMP_SELECT
        if live_only:
            sql += " AND live_yn = 'Y'"
        sql += f" AND gd_id IN ({ph})"
        cur.execute(sql, h_id, s_id, shop_id, *chunk)
        for r in _rows_to_dicts(cur):
            out[_nid(r['gd_id'])] = r
    return out


def _fetch_plu_gd_ids(cur, h_id, s_id, shop_id) -> list:
    """원본 매장의 가상분류(PLU분류) 버튼에 올라간 상품 ID 목록 = 복사 범위.
    공백 버튼 행은 gd_id 가 비어 있어 자연히 제외된다."""
    cur.execute("""
        SELECT DISTINCT gt.gd_id
          FROM goods_transform gt WITH(NOLOCK)
         WHERE gt.h_id = ? AND gt.s_id = ? AND gt.shop_id = ?
           AND gt.gd_id IS NOT NULL AND gt.gd_id <> ''
    """, h_id, s_id, shop_id)
    return [r[0] for r in cur.fetchall() if (r[0] or '').strip()]


def _fetch_shop_info(cur, h_id, s_id, shop_id):
    """매장 1건 정보. 없으면 None.
    shop_id='ALL' 은 실제 매장 행이 아니라 본사 기준 데이터의 스코프 값이므로
    조회하지 않고 가상 정보를 돌려준다."""
    if (shop_id or '').strip().upper() == 'ALL':
        return {'shop_id': 'ALL', 'shop_nm': '전체(ALL) — 본사 기준', 'b_id': None,
                'dn_goods': '', 'dn_goods_transform': ''}
    cur.execute("""
        SELECT shop_id, shop_nm, b_id,
               ISNULL(dn_goods, '')           AS dn_goods,
               ISNULL(dn_goods_transform, '') AS dn_goods_transform
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND live_yn = 'Y'
    """, h_id, s_id, shop_id)
    columns = [d[0] for d in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return dict(zip(columns, [_convert_value(v) for v in row]))


def _validate_copy_args(cur, h_id, s_id, src_shop_id, dst_shop_id):
    """복사 인자 검증. 통과하면 (원본매장정보, 받을매장정보) 반환."""
    src = (src_shop_id or '').strip()
    dst = (dst_shop_id or '').strip()
    if not src:
        raise ValueError("원본 매장을 선택하세요.")
    if not dst:
        raise ValueError("받을 매장을 선택하세요.")
    if dst.upper() == 'ALL':
        raise ValueError("받을 매장으로 '전체(ALL)'는 고를 수 없습니다. 실제 매장을 선택하세요.")
    if src.upper() == dst.upper():
        raise ValueError("원본 매장과 받을 매장이 같습니다. 서로 다른 매장을 고르세요.")

    src_info = _fetch_shop_info(cur, h_id, s_id, src)
    if not src_info:
        raise ValueError(f"원본 매장을 찾을 수 없습니다: {src}")
    dst_info = _fetch_shop_info(cur, h_id, s_id, dst)
    if not dst_info:
        raise ValueError(f"받을 매장을 찾을 수 없습니다: {dst}")
    return src_info, dst_info


def _build_diff(src_rows: dict, dst_rows: dict, gd_ids: list) -> dict:
    """원본/받을매장 상품을 대조한다. (임시테이블 없이 파이썬에서 비교)

    반환:
      insert     : 받을매장에 없는 상품 (원본 행)
      change     : 값이 다르거나 받을매장에서 중지(live_yn='N')된 상품
      same_cnt   : 완전히 같아서 손댈 필요 없는 건수
      missing_src: 가상PLU 가 참조하는데 원본 상품이 없거나 중지된 gd_id
    """
    insert, change, missing_src = [], [], []
    same_cnt = 0
    for gid in gd_ids:
        key = _nid(gid)
        s = src_rows.get(key)
        if not s:
            missing_src.append(str(gid or '').strip())
            continue
        d = dst_rows.get(key)
        if not d:
            insert.append(s)
            continue
        cols = [c for c in _CMP_COLS if not _same_val(c, s.get(c), d.get(c))]
        dst_live = str(d.get('live_yn') or '').strip().upper()
        if not cols and dst_live != 'N':
            same_cnt += 1
            continue
        change.append({
            'gd_id': str(s.get('gd_id') or '').strip(),
            'cols': cols,
            'src': s,
            'dst': d,
            'dst_live_yn': dst_live,
        })
    return {'insert': insert, 'change': change,
            'same_cnt': same_cnt, 'missing_src': missing_src}


# ── 상품분류(대/중/소) 동기화 계획 ────────────────────────────────────

def _fetch_kind_rows(cur, table, id_col, sel_cols, h_id, s_id, shop_id, ids):
    """분류 테이블에서 필요한 ID 만 골라 읽어 { 대문자ID: row } 로 돌려준다."""
    out = {}
    if not ids:
        return out
    col_sql = ', '.join(sel_cols)
    for chunk in _chunks(ids):
        ph = ','.join(['?'] * len(chunk))
        cur.execute(
            f"SELECT {col_sql} FROM {table} WITH(NOLOCK) "
            f"WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {id_col} IN ({ph})",
            h_id, s_id, shop_id, *chunk)
        for r in _rows_to_dicts(cur):
            out[_nid(r.get(id_col))] = r
    return out


def _collect_kind_plan(cur, h_id, s_id, src_shop, dst_shop, gdmr_ids):
    """복사 대상 상품이 쓰는 분류만 역추적해 '만들 것 / 설정 맞출 것' 을 정리한다.

    받을매장에 분류가 없으면 POS 화면에 분류 버튼 자체가 안 생겨 상품이 보이지 않으므로
    없는 분류는 만들어 준다. 이미 있는 소분류는 화면설정(색·칸수·줄수·글자크기·순서)만
    원본에 맞추고, 상위분류·사용여부 같은 구조/매장 고유값은 건드리지 않는다.
    """
    src_minors = _fetch_kind_rows(cur, 'goods_minor', 'gdmr_id', _MINOR_SEL_COLS,
                                  h_id, s_id, src_shop, gdmr_ids)
    dst_minors = _fetch_kind_rows(cur, 'goods_minor', 'gdmr_id', _MINOR_SEL_COLS,
                                  h_id, s_id, dst_shop, gdmr_ids)

    gdmj_ids = sorted({(m.get('gdmj_id') or '').strip()
                       for m in src_minors.values() if (m.get('gdmj_id') or '').strip()})
    src_majors = _fetch_kind_rows(cur, 'goods_major', 'gdmj_id', _MAJOR_SEL_COLS,
                                  h_id, s_id, src_shop, gdmj_ids)
    dst_majors = _fetch_kind_rows(cur, 'goods_major', 'gdmj_id', _MAJOR_SEL_COLS,
                                  h_id, s_id, dst_shop, gdmj_ids)

    gdh_ids = sorted({(j.get('gdh_id') or '').strip()
                      for j in src_majors.values() if (j.get('gdh_id') or '').strip()})
    src_highers = _fetch_kind_rows(cur, 'goods_higher', 'gdh_id', _HIGHER_SEL_COLS,
                                   h_id, s_id, src_shop, gdh_ids)
    dst_highers = _fetch_kind_rows(cur, 'goods_higher', 'gdh_id', _HIGHER_SEL_COLS,
                                   h_id, s_id, dst_shop, gdh_ids)

    new_minors = [m for k, m in src_minors.items() if k not in dst_minors]

    # 새로 만들 소분류의 부모(중분류) → 그 부모(대분류) 순으로 필요한 것만 추린다
    need_major = {(m.get('gdmj_id') or '').strip() for m in new_minors}
    need_major.discard('')
    new_majors = [j for k, j in src_majors.items()
                  if k not in dst_majors and _nid(j.get('gdmj_id')) in
                  {_nid(x) for x in need_major}]
    need_higher = {(j.get('gdh_id') or '').strip() for j in new_majors}
    need_higher.discard('')
    new_highers = [h for k, h in src_highers.items()
                   if k not in dst_highers and _nid(h.get('gdh_id')) in
                   {_nid(x) for x in need_higher}]

    # 이미 있는 소분류 → 화면설정만 비교
    upd_minors = []
    for k, s in src_minors.items():
        d = dst_minors.get(k)
        if not d:
            continue
        cols = [c for c in _MINOR_DISP_COLS
                if not _same_val(c, s.get(c), d.get(c), _MINOR_NUM_COLS)]
        if cols:
            upd_minors.append({'src': s, 'dst': d, 'cols': cols})

    return {
        'new_highers': new_highers, 'new_majors': new_majors,
        'new_minors': new_minors, 'upd_minors': upd_minors,
        'src_minors': src_minors, 'src_majors': src_majors, 'src_highers': src_highers,
        'missing_minor': [g for g in gdmr_ids if _nid(g) not in src_minors],
    }


def _kind_preview_rows(plan) -> list:
    """분류 탭에 뿌릴 목록 (대분류 → 중분류 → 소분류 순)."""
    src_majors, src_highers = plan['src_majors'], plan['src_highers']
    rows = []
    for h in plan['new_highers']:
        rows.append({'level_nm': '대분류', 'kind_id': h.get('gdh_id'),
                     'kind_nm': h.get('gdh_nm'), 'parent_nm': '', 'action': '새로 만들기'})
    for j in plan['new_majors']:
        parent = src_highers.get(_nid(j.get('gdh_id'))) or {}
        rows.append({'level_nm': '중분류', 'kind_id': j.get('gdmj_id'),
                     'kind_nm': j.get('gdmj_nm'), 'parent_nm': parent.get('gdh_nm') or '',
                     'action': '새로 만들기'})
    for m in plan['new_minors']:
        parent = src_majors.get(_nid(m.get('gdmj_id'))) or {}
        rows.append({'level_nm': '소분류', 'kind_id': m.get('gdmr_id'),
                     'kind_nm': m.get('gdmr_nm'), 'parent_nm': parent.get('gdmj_nm') or '',
                     'action': '새로 만들기'})
    for u in plan['upd_minors']:
        m = u['src']
        parent = src_majors.get(_nid(m.get('gdmj_id'))) or {}
        rows.append({'level_nm': '소분류', 'kind_id': m.get('gdmr_id'),
                     'kind_nm': m.get('gdmr_nm'), 'parent_nm': parent.get('gdmj_nm') or '',
                     'action': '설정 맞추기 (' +
                               ', '.join(_MINOR_LABEL.get(c, c) for c in u['cols']) + ')'})
    return rows


def _apply_kind_plan(cur, h_id, s_id, dst_shop, plan, username):
    """분류 생성/설정 동기화 실행. 부모(대 → 중 → 소) 순서를 지킨다."""
    for h in plan['new_highers']:
        _upsert_higher(cur, h_id, s_id, dst_shop, h, username)
    for j in plan['new_majors']:
        _upsert_major(cur, h_id, s_id, dst_shop, j, username)
    for m in plan['new_minors']:
        _upsert_minor(cur, h_id, s_id, dst_shop, m, username)

    set_sql = ', '.join(f'{c} = ?' for c in _MINOR_DISP_COLS)
    for u in plan['upd_minors']:
        s = u['src']
        vals = [s.get(c) for c in _MINOR_DISP_COLS]
        cur.execute(f"""
            UPDATE goods_minor
               SET {set_sql}, mod_usrid = ?, mod_dt = GETDATE()
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id = ?
        """, [*vals, username, h_id, s_id, dst_shop, s.get('gdmr_id')])

    return {'higher': len(plan['new_highers']), 'major': len(plan['new_majors']),
            'minor': len(plan['new_minors']), 'minor_upd': len(plan['upd_minors'])}


# ── 가상분류(PLU분류) 조회 ────────────────────────────────────────────

def _fetch_tf_minor_rows(cur, h_id, s_id, shop_id) -> list:
    """가상분류 목록 + 각 분류에 걸린 PLU 건수."""
    cur.execute("""
        SELECT gtm.gdtmr_id, gtm.gdtmr_nm,
               ISNULL(gtm.sort_no, 9999) AS sort_no,
               (SELECT COUNT(*) FROM goods_transform gt WITH(NOLOCK)
                 WHERE gt.h_id = gtm.h_id AND gt.s_id = gtm.s_id
                   AND gt.shop_id = gtm.shop_id AND gt.gdmr_id = gtm.gdtmr_id) AS plu_cnt
          FROM goods_transform_minor gtm WITH(NOLOCK)
         WHERE gtm.h_id = ? AND gtm.s_id = ? AND gtm.shop_id = ?
         ORDER BY sort_no, gtm.gdtmr_id
    """, h_id, s_id, shop_id)
    return _rows_to_dicts(cur)


def _count_tf(cur, h_id, s_id, shop_id):
    """(가상분류 수, 가상PLU 수)."""
    cur.execute("""
        SELECT (SELECT COUNT(*) FROM goods_transform_minor WITH(NOLOCK)
                 WHERE h_id = ? AND s_id = ? AND shop_id = ?),
               (SELECT COUNT(*) FROM goods_transform WITH(NOLOCK)
                 WHERE h_id = ? AND s_id = ? AND shop_id = ?)
    """, h_id, s_id, shop_id, h_id, s_id, shop_id)
    row = cur.fetchone()
    return (int(row[0] or 0), int(row[1] or 0)) if row else (0, 0)


# ── 매장 목록 (복사 대화상자용) ───────────────────────────────────────

def fetch_copy_shop_sel(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str = ''):
    """타매장 PLU 복사 대화상자의 매장 드롭다운 목록.

    dn_goods / dn_goods_transform 을 함께 내려주는 이유:
    POS 가 매장 데이터를 어느 스코프로 받아가는지 설정값이라, 'B'(본사 것을 받음)로
    설정된 매장은 매장 행에 복사해도 POS 에 반영되지 않을 수 있다.
    화면에서 미리 안내하기 위해 함께 조회한다(매장 1회 조회라 비용 없음).
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT shop.shop_id, shop.shop_nm, shop.b_id,
               ISNULL(shop.sort_no, 888)           AS sort_no,
               ISNULL(shop.dn_goods, '')           AS dn_goods,
               ISNULL(shop.dn_goods_transform, '') AS dn_goods_transform
          FROM shop WITH(NOLOCK)
         WHERE shop.h_id = ? AND shop.s_id = ? AND shop.live_yn = 'Y'
           AND (ISNULL(?, '') = '' OR shop.b_id = ?)
         ORDER BY ISNULL(shop.sort_no, 888), shop.shop_nm, shop.shop_id
    """, h_id, s_id, b_id or '', b_id or '')
    return _rows_to_dicts(cur)


# ── ① 미리보기 (쓰기 없음) ────────────────────────────────────────────

def preview_plu_copy(conn: pyodbc.Connection, h_id: str, s_id: str,
                     src_shop_id: str, dst_shop_id: str, row_limit: int = _ROW_LIMIT):
    """원본매장과 받을매장의 차이를 계산해서 돌려준다. DB 를 변경하지 않는다."""
    cur = conn.cursor()
    src_info, dst_info = _validate_copy_args(cur, h_id, s_id, src_shop_id, dst_shop_id)
    src_shop, dst_shop = src_info['shop_id'], dst_info['shop_id']
    limit = max(1, min(int(row_limit or _ROW_LIMIT), 5000))

    gd_ids = _fetch_plu_gd_ids(cur, h_id, s_id, src_shop)
    src_rows = _fetch_goods_cmp(cur, h_id, s_id, src_shop, gd_ids, True) if gd_ids else {}
    dst_rows = _fetch_goods_cmp(cur, h_id, s_id, dst_shop, gd_ids, False) if gd_ids else {}
    diff = _build_diff(src_rows, dst_rows, gd_ids)

    gdmr_ids = sorted({(r.get('gdmr_id') or '').strip()
                       for r in src_rows.values() if (r.get('gdmr_id') or '').strip()})
    plan = _collect_kind_plan(cur, h_id, s_id, src_shop, dst_shop, gdmr_ids)

    src_tf_rows = _fetch_tf_minor_rows(cur, h_id, s_id, src_shop)
    dst_tf_ids = {_nid(r['gdtmr_id']) for r in _fetch_tf_minor_rows(cur, h_id, s_id, dst_shop)}
    src_tf_minor, src_tf = _count_tf(cur, h_id, s_id, src_shop)
    dst_tf_minor, dst_tf = _count_tf(cur, h_id, s_id, dst_shop)

    # 복사 후에도 받을매장에 상품이 없어 화면에 못 뜨는 PLU 버튼 수
    tf_skip_cnt = len([g for g in gd_ids
                       if _nid(g) not in src_rows and _nid(g) not in dst_rows])

    # ── 변경 목록 (상품명 / 단가 / 화면표시 속성 / 중지 해제) ──
    nm_cnt = uc_cnt = disp_cnt = revive_cnt = 0
    change_rows = []
    for c in diff['change']:
        s, d, cols = c['src'], c['dst'], c['cols']
        kinds = []
        if 'gd_nm' in cols:
            nm_cnt += 1
            kinds.append('상품명')
        if 'gd_uc' in cols:
            uc_cnt += 1
            kinds.append('단가')
        if any(x in _DISP_COLS for x in cols):
            disp_cnt += 1
            kinds.append('화면표시')
        revive = (c['dst_live_yn'] == 'N')
        if revive:
            revive_cnt += 1
            kinds.append('다시 사용')
        if len(change_rows) < limit:
            change_rows.append({
                'gd_id': c['gd_id'],
                'chg_kind': ' · '.join(kinds),
                'dst_gd_nm': d.get('gd_nm'), 'src_gd_nm': s.get('gd_nm'),
                'dst_gd_uc': d.get('gd_uc'), 'src_gd_uc': s.get('gd_uc'),
                'chg_cols': ', '.join(_COL_LABEL.get(x, x) for x in cols),
                'revive_yn': 'Y' if revive else 'N',
            })

    minor_nm = {k: (m.get('gdmr_nm') or '') for k, m in plan['src_minors'].items()}
    new_minor_ids = {_nid(m.get('gdmr_id')) for m in plan['new_minors']}
    insert_rows = [{
        'gd_id': r.get('gd_id'), 'gd_nm': r.get('gd_nm'), 'gd_uc': r.get('gd_uc'),
        'gdmr_id': r.get('gdmr_id'),
        'gdmr_nm': minor_nm.get(_nid(r.get('gdmr_id')), ''),
        'kind_new_yn': 'Y' if _nid(r.get('gdmr_id')) in new_minor_ids else 'N',
    } for r in diff['insert'][:limit]]

    kind_rows = _kind_preview_rows(plan)
    tf_rows = [{
        'gdtmr_id': r.get('gdtmr_id'), 'gdtmr_nm': r.get('gdtmr_nm'),
        'plu_cnt': r.get('plu_cnt'),
        'dst_exists_yn': 'Y' if _nid(r.get('gdtmr_id')) in dst_tf_ids else 'N',
    } for r in src_tf_rows]

    # ── 안내·경고 ──
    warnings = []
    skip_transform = (src_tf_minor == 0)
    if skip_transform:
        warnings.append(
            "원본 매장에 PLU(가상)분류가 하나도 없습니다. "
            "받을 매장의 PLU(가상)분류는 지우지 않고 그대로 둡니다.")
    if plan['missing_minor']:
        warnings.append(
            f"원본 매장에 소분류가 등록되지 않은 상품이 {len(plan['missing_minor'])}건 있습니다. "
            "받을 매장에서도 분류 없이 등록됩니다.")
    # POS 수신 설정(매장등록 화면의 다운로드 유형): 'S'=매장 / 'B'=본사 / 'N'=수신안함.
    # 매장 기준이 아니면 매장 데이터를 바꿔도 POS 화면은 그대로일 수 있다.
    _DN_NM = {'B': '본사 것을 받음', 'N': '받지 않음'}
    dn_goods = (dst_info.get('dn_goods') or '').strip().upper()
    if dn_goods in _DN_NM:
        warnings.append(
            f"받을 매장 [{dst_info.get('shop_nm')}]의 상품 수신이 '{_DN_NM[dn_goods]}'으로 "
            "되어 있습니다. 매장에 복사해도 POS 화면에는 반영되지 않을 수 있습니다.")
    dn_tf = (dst_info.get('dn_goods_transform') or '').strip().upper()
    if dn_tf in _DN_NM:
        warnings.append(
            f"받을 매장 [{dst_info.get('shop_nm')}]의 [PLU상품, POS별분류] 수신이 "
            f"'{_DN_NM[dn_tf]}'으로 되어 있습니다. POS 반영 여부를 확인하세요.")

    return {
        'src_shop_id': src_shop, 'src_shop_nm': src_info.get('shop_nm'),
        'dst_shop_id': dst_shop, 'dst_shop_nm': dst_info.get('shop_nm'),
        'summary': {
            'plu_gd_cnt': len(gd_ids),
            'insert_cnt': len(diff['insert']),
            'change_cnt': len(diff['change']),
            'nm_cnt': nm_cnt, 'uc_cnt': uc_cnt, 'disp_cnt': disp_cnt,
            'revive_cnt': revive_cnt, 'same_cnt': diff['same_cnt'],
            'missing_src_cnt': len(diff['missing_src']),
            'kind_new_higher': len(plan['new_highers']),
            'kind_new_major': len(plan['new_majors']),
            'kind_new_minor': len(plan['new_minors']),
            'kind_upd_minor': len(plan['upd_minors']),
            'src_tf_minor': src_tf_minor, 'src_tf': src_tf,
            'dst_tf_minor': dst_tf_minor, 'dst_tf': dst_tf,
            'tf_skip_cnt': tf_skip_cnt,
        },
        'insert_rows': insert_rows,
        'change_rows': change_rows,
        'kind_rows': kind_rows,
        'tf_rows': tf_rows,
        'truncated': {
            'insert_rows': len(diff['insert']) > len(insert_rows),
            'change_rows': len(diff['change']) > len(change_rows),
        },
        'warnings': warnings,
        'skip_transform': skip_transform,
        'can_execute': bool(gd_ids) or src_tf_minor > 0,
    }


# ── ② 실행 ────────────────────────────────────────────────────────────

def _fetch_barcode_rows(cur, h_id, s_id, shop_id, gd_ids) -> list:
    """바코드 중복 검증용 최소 정보.
    호출 측이 전용 커서를 넘긴다 — _check_barcode_conflicts 가 내부에서
    setinputsizes 를 건드리기 때문에 본 작업 커서와 섞이면 안 된다."""
    rows = []
    for chunk in _chunks(gd_ids):
        ph = ','.join(['?'] * len(chunk))
        cur.execute(f"""
            SELECT gd_id, gd_nm, ISNULL(gd_barcode, '') AS gd_barcode
              FROM goods WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id IN ({ph})
        """, [h_id, s_id, shop_id, *chunk])
        rows.extend(_rows_to_dicts(cur))
    return rows


def _copy_goods_insert(cur, conn, h_id, s_id, src_shop, dst_shop, dst_b_id,
                       gd_ids, username) -> int:
    """받을매장에 없는 상품을 원본에서 그대로 복제한다 (INSERT..SELECT).

    · 컬럼은 카탈로그에서 읽어 전부 옮긴다 → NOT NULL 누락이 생길 수 없다
    · 매장이 따로 갖는 값만 바꿔 넣는다: 매장ID·지사ID·등록자/일시·재고(0)
    · NOT EXISTS 로 이미 있는 상품은 건너뛰므로 다시 실행해도 중복이 안 생긴다
    """
    if not gd_ids:
        return 0
    cols_sql, sel_sql, base_vals = _copy_select_parts(cur, 'GOODS', {
        'h_id':       ('?', [h_id]),
        's_id':       ('?', [s_id]),
        'shop_id':    ('?', [dst_shop]),
        'b_id':       ('?', [dst_b_id]),
        'cret_usrid': ('?', [username]),
        'cret_dt':    ('GETDATE()', []),
        'mod_usrid':  ('?', [username]),
        'mod_dt':     ('GETDATE()', []),
        'stk_qty':    ('0', []),      # 재고는 매장 고유 → 0에서 시작
        'stk_dt':     ('NULL', []),
    })
    inserted = 0
    for chunk in _chunks(gd_ids):
        ph = ','.join(['?'] * len(chunk))
        cur.execute(f"""
            INSERT INTO goods ({cols_sql})
            SELECT {sel_sql}
              FROM goods s WITH(NOLOCK)
             WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ? AND s.live_yn = 'Y'
               AND s.gd_id IN ({ph})
               AND NOT EXISTS (SELECT 1 FROM goods t WITH(NOLOCK)
                                WHERE t.h_id = s.h_id AND t.s_id = s.s_id
                                  AND t.shop_id = ? AND t.gd_id = s.gd_id)
        """, [*base_vals, h_id, s_id, src_shop, *chunk, dst_shop])
        rc = cur.rowcount
        if rc and rc > 0:
            inserted += rc
        conn.commit()   # 청크마다 커밋 → 락 보유 시간을 초 단위로 유지
    return inserted


def _copy_goods_update(cur, conn, h_id, s_id, dst_shop, targets, username) -> int:
    """값이 실제로 달라진 상품만 골라 UPDATE.

    SET 절에 재고·부가옵션·프린터·세금·바코드·영업요일이 없다 → 매장 고유 설정은 보존.
    한 번 맞추고 나면 다음 실행에서는 대상이 0건이 되어 완전히 멱등하다.
    """
    done = 0
    pending = 0
    for gd_id, setmap, revive in targets:
        parts, vals = [], []
        for c, v in setmap.items():
            parts.append(f'{c} = ?')
            vals.append(v)
        if revive:
            parts.append("live_yn = 'Y'")
        parts.append('mod_usrid = ?')
        vals.append(username)
        parts.append('mod_dt = GETDATE()')
        cur.execute(f"""
            UPDATE goods SET {', '.join(parts)}
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
        """, [*vals, h_id, s_id, dst_shop, gd_id])
        done += 1
        pending += 1
        if pending >= _UPDATE_CHUNK:
            conn.commit()
            pending = 0
    if pending:
        conn.commit()
    return done


def _delete_all_rows(cur, table, h_id, s_id, shop_id) -> int:
    """매장 범위의 행을 TOP 단위로 잘라 지운다.

    한 번에 수천 행을 지우면 행 락이 쌓여 테이블 락으로 승격되고 POS/다른 세션이
    통째로 대기한다. 잘라 지우면 락 보유가 짧게 끊긴다.
    (일부 드라이버가 rowcount 를 -1 로 주기도 해서 남은 건수를 직접 확인해 종료한다)
    """
    deleted = 0
    for _ in range(500):     # 안전장치: 최대 25만 행
        cur.execute(f"""
            DELETE TOP ({_DELETE_TOP}) FROM {table}
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
        """, h_id, s_id, shop_id)
        rc = cur.rowcount
        if rc and rc > 0:
            deleted += rc
        cur.execute(f"""
            SELECT COUNT(*) FROM {table} WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
        """, h_id, s_id, shop_id)
        row = cur.fetchone()
        if int((row[0] if row else 0) or 0) == 0:
            return deleted
    raise ValueError(f"받을 매장의 기존 PLU 삭제가 끝나지 않았습니다: {table}")


def _replace_transform(cur, conn, h_id, s_id, src_shop, dst_shop, dst_b_id,
                       avail_gd_ids, username) -> dict:
    """가상분류·가상PLU 전체 교체 (받을매장 것을 지우고 원본을 그대로 넣는다).

    gdtmr_id / gdmr_id / gdt_no 는 원본 값을 그대로 쓴다(재채번하지 않는다).
      · 받을매장 것을 전부 지운 뒤 넣으므로 PK 충돌이 생길 수 없고
      · goods_transform 의 분류 참조가 재매핑 없이 그대로 유지되어 원본과 완전히 같아지며
      · 재채번하면 실행할 때마다 번호가 달라져 멱등성이 깨진다.
    글자크기(gdtmr_text_size)는 POS 규약상 음수로 저장된다. 매장 간 원본 복사이므로
    ABS 를 취하지 않고 그대로 옮긴다(ABS 는 화면에 보여줄 때만 쓰는 변환이다).

    삭제와 등록은 하나의 트랜잭션으로 묶는다. 건수가 작아 락 부담이 없는 반면,
    지우고 나서 넣다가 실패하면 PLU 가 통째로 빈 상태가 되기 때문이다.
    """
    tf_del = _delete_all_rows(cur, 'goods_transform', h_id, s_id, dst_shop)
    tfm_del = _delete_all_rows(cur, 'goods_transform_minor', h_id, s_id, dst_shop)

    ov = {
        'h_id':       ('?', [h_id]),
        's_id':       ('?', [s_id]),
        'shop_id':    ('?', [dst_shop]),
        'b_id':       ('?', [dst_b_id]),
        'cret_usrid': ('?', [username]),
        'cret_dt':    ('GETDATE()', []),
        'mod_usrid':  ('?', [username]),
        'mod_dt':     ('GETDATE()', []),
    }

    cols_sql, sel_sql, base_vals = _copy_select_parts(cur, 'GOODS_TRANSFORM_MINOR', ov)
    cur.execute(f"""
        INSERT INTO goods_transform_minor ({cols_sql})
        SELECT {sel_sql}
          FROM goods_transform_minor s WITH(NOLOCK)
         WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ?
    """, [*base_vals, h_id, s_id, src_shop])
    tfm_ins = max(0, cur.rowcount or 0)

    cols_sql, sel_sql, base_vals = _copy_select_parts(cur, 'GOODS_TRANSFORM', ov)
    head = (f"INSERT INTO goods_transform ({cols_sql}) SELECT {sel_sql} "
            f"FROM goods_transform s WITH(NOLOCK) "
            f"WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ? ")

    # 공백 버튼(상품을 가리키지 않는 행)은 그대로 옮긴다
    cur.execute(head + "AND (s.gd_id IS NULL OR s.gd_id = '')",
                        [*base_vals, h_id, s_id, src_shop])
    tf_ins = max(0, cur.rowcount or 0)

    # 상품을 가리키는 행은 받을매장에 그 상품이 실제로 있는 것만 옮긴다
    # (없는 상품을 가리키면 POS·관리화면 어디에도 안 보이는 빈 버튼이 된다)
    for chunk in _chunks(avail_gd_ids):
        ph = ','.join(['?'] * len(chunk))
        cur.execute(head + f"AND s.gd_id IN ({ph})",
                            [*base_vals, h_id, s_id, src_shop, *chunk])
        rc = cur.rowcount
        if rc and rc > 0:
            tf_ins += rc

    conn.commit()
    return {'tf_minor_deleted': tfm_del, 'tf_deleted': tf_del,
            'tf_minor_inserted': tfm_ins, 'tf_inserted': tf_ins}


def execute_plu_copy(conn: pyodbc.Connection, h_id: str, s_id: str,
                     src_shop_id: str, dst_shop_id: str, username: str,
                     insert_goods: bool = True, update_nm: bool = True,
                     update_uc: bool = True, update_disp: bool = True,
                     revive_live: bool = True, sync_kind: bool = True):
    """타매장 PLU 복사 실행.

    상품명·분류명 같은 긴 문자열은 DB 안에서 INSERT..SELECT 로 그대로 옮기므로
    파이썬을 거치지 않는다. 그래서 상품 대량저장처럼 커넥션 인코딩을
    utf-16-le 로 바꾸지 않는다. 바꾸면 문자 파라미터가 ntext 로 바인딩돼
    varchar 컬럼과의 '=' 비교가 깨지고(8180), 분류 등록 로직(_upsert_*)까지
    영향을 받는다. 파라미터는 전부 ID·사용자명이라 기본 인코딩으로 충분하다.

    커밋은 단계·청크 단위로 나눈다. 전체를 한 트랜잭션으로 묶으면 goods 에 행 락이
    쌓여 테이블 락으로 승격되고 다른 세션이 길게 대기한다(상품 대량저장에서 실측된 문제).
    대신 모든 단계를 멱등하게 만들어, 중간에 실패해도 같은 요청을 다시 보내면 된다.
    """
    prev_autocommit = conn.autocommit
    try:
        conn.autocommit = False
    except Exception:
        pass
    try:
        return _execute_plu_copy_impl(
            conn, h_id, s_id, src_shop_id, dst_shop_id, username,
            insert_goods, update_nm, update_uc, update_disp, revive_live, sync_kind)
    except Exception:
        try:
            conn.rollback()   # 아직 커밋되지 않은 마지막 단계만 롤백
        except Exception:
            pass
        raise
    finally:
        try:
            conn.autocommit = prev_autocommit
        except Exception:
            pass


def _execute_plu_copy_impl(conn, h_id, s_id, src_shop_id, dst_shop_id, username,
                           insert_goods, update_nm, update_uc, update_disp,
                           revive_live, sync_kind):
    cur = conn.cursor()
    src_info, dst_info = _validate_copy_args(cur, h_id, s_id, src_shop_id, dst_shop_id)
    src_shop, dst_shop = src_info['shop_id'], dst_info['shop_id']
    dst_b_id = dst_info.get('b_id')

    # 화면이 보낸 목록을 믿지 않고 서버에서 차이를 다시 계산한다.
    # 미리보기 이후에 데이터가 바뀌었어도 항상 최신 기준으로 반영되고,
    # 같은 요청을 재전송해도 결과가 같다.
    gd_ids = _fetch_plu_gd_ids(cur, h_id, s_id, src_shop)
    src_rows = _fetch_goods_cmp(cur, h_id, s_id, src_shop, gd_ids, True) if gd_ids else {}
    dst_rows = _fetch_goods_cmp(cur, h_id, s_id, dst_shop, gd_ids, False) if gd_ids else {}
    diff = _build_diff(src_rows, dst_rows, gd_ids)

    # 바코드가 받을매장의 다른 상품과 겹치면 DB 를 하나도 바꾸기 전에 멈춘다
    ins_ids = [str(r.get('gd_id') or '').strip() for r in diff['insert']]
    if insert_goods and ins_ids:
        bc_cur = conn.cursor()   # setinputsizes 오염 방지용 전용 커서
        _check_barcode_conflicts(bc_cur, h_id, s_id, [dst_shop],
                                 _fetch_barcode_rows(bc_cur, h_id, s_id, src_shop, ins_ids))

    result = {'result': 'ok', 'shops': 1, 'rows': len(gd_ids),
              'inserted': 0, 'updated': 0, 'skipped_same': diff['same_cnt'],
              'kind_created': {'higher': 0, 'major': 0, 'minor': 0, 'minor_upd': 0},
              'tf_minor_deleted': 0, 'tf_deleted': 0,
              'tf_minor_inserted': 0, 'tf_inserted': 0, 'tf_skipped': 0,
              'transform_skipped_yn': 'N'}

    # ── ① 분류 동기화 (대 → 중 → 소) ──
    if sync_kind:
        gdmr_ids = sorted({(r.get('gdmr_id') or '').strip()
                           for r in src_rows.values() if (r.get('gdmr_id') or '').strip()})
        plan = _collect_kind_plan(cur, h_id, s_id, src_shop, dst_shop, gdmr_ids)
        result['kind_created'] = _apply_kind_plan(cur, h_id, s_id, dst_shop, plan, username)
        conn.commit()

    # ── ② 받을매장에 없는 상품 등록 ──
    if insert_goods and ins_ids:
        result['inserted'] = _copy_goods_insert(
            cur, conn, h_id, s_id, src_shop, dst_shop, dst_b_id, ins_ids, username)

    # ── ③ 이미 있는 상품 맞추기 (변경분만) ──
    targets = []
    for c in diff['change']:
        cols = []
        if update_nm and 'gd_nm' in c['cols']:
            cols.append('gd_nm')
        if update_uc and 'gd_uc' in c['cols']:
            cols.append('gd_uc')
        if update_disp:
            cols += [x for x in c['cols'] if x in _DISP_COLS]
        revive = bool(revive_live and c['dst_live_yn'] == 'N')
        if not cols and not revive:
            continue
        targets.append((c['gd_id'], {x: c['src'].get(x) for x in cols}, revive))
    if targets:
        result['updated'] = _copy_goods_update(
            cur, conn, h_id, s_id, dst_shop, targets, username)

    # ── ④ 가상분류·가상PLU 전체 교체 ──
    src_tf_minor, _src_tf = _count_tf(cur, h_id, s_id, src_shop)
    if src_tf_minor == 0:
        # 원본에 가상분류가 하나도 없는데 받을매장 것을 지우면 PLU 가 통째로 사라진다.
        # 화면 옵션과 무관하게 서버에서 다시 확인해 건너뛴다.
        result['transform_skipped_yn'] = 'Y'
    else:
        # 교체 직전 시점의 '받을매장에 실제로 있는 상품' 을 다시 확인한다
        after = _fetch_goods_cmp(cur, h_id, s_id, dst_shop, gd_ids, False) if gd_ids else {}
        avail = [str(r.get('gd_id') or '').strip() for r in after.values()]
        result['tf_skipped'] = len([g for g in gd_ids if _nid(g) not in after])
        result.update(_replace_transform(
            cur, conn, h_id, s_id, src_shop, dst_shop, dst_b_id, avail, username))

    result['saved'] = result['inserted'] + result['updated']
    return result


# ══════════════════════════════════════════════════════════════════════
# POS별 상품분류 노출 (POS_GOODS_MINOR)
#   매장 기기(키오스크·직원태블릿)는 매장 DB pos_goods_minor 를 화이트리스트로 써서
#   POS 마다 화면에 보일 분류를 제한한다. 행이 없거나 전부 미사용이면 전체 노출(기기 기본동작).
#   GDMR_ID 에는 일반 소분류(goods_minor.gdmr_id)와 가상분류(goods_transform_minor.gdtmr_id)가
#   섞여 들어간다(매장 테이블과 동일, FK 없음).
#   ⚠ 매장 수신(CubeStation master_sync)은 CRET_DT/MOD_DT 증분 upsert 만 하므로
#     행을 DELETE 하지 않고 LIVE_YN='N' 으로 내리며, 바뀐 행은 반드시 MOD_DT 를 갱신한다.
#     변화 없는 행은 건드리지 않는다(불필요한 재수신 방지).
# ══════════════════════════════════════════════════════════════════════

def fetch_pos_goods_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                          pos_id: str = ''):
    """POS별 노출 분류 조회 (live_yn='Y' 만). pos_id 빈값이면 매장 전체 POS."""
    cur = conn.cursor()
    cur.execute("""
        SELECT pos_id, gdmr_id, live_yn, sort_no
          FROM POS_GOODS_MINOR WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND pos_id = CASE ISNULL(?, '') WHEN '' THEN pos_id ELSE ? END
           AND live_yn = 'Y'
         ORDER BY pos_id, sort_no, gdmr_id
    """, h_id, s_id, shop_id, pos_id or '', pos_id or '')
    return _rows_to_dicts(cur)


def _ph(n: int) -> str:
    """IN 절 placeholder n 개"""
    return ", ".join(["?"] * n)


def save_pos_goods_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                         b_id: str, pos_ids: list, items: list, username: str):
    """POS별 노출 분류 저장.

    pos_ids : 이번 저장 범위 POS 전체 (체크가 하나도 없는 POS 도 포함 — 그 POS 의 기존 행은 미사용 처리)
    items   : 체크된 셀만 [{pos_id, gdmr_id, sort_no}]
    처리    : 없음→INSERT / 미사용→사용 UPDATE / sort_no 변경 UPDATE /
              범위 POS 의 기존 사용행 중 체크 해제된 것→LIVE_YN='N'. 변화 없는 행은 건드리지 않는다.
    """
    cur = conn.cursor()
    now = datetime.now()
    b_id = b_id if b_id and b_id != 'ALL' else None

    # ── 입력 정리 ──
    scope = []
    for p in pos_ids or []:
        p = str(p or '').strip()
        if p and p not in scope:
            scope.append(p)
    if not scope:
        raise ValueError("저장할 POS 가 없습니다.")

    checked = {}   # (pos_id, gdmr_id) → sort_no
    for it in items or []:
        p = str(it.get('pos_id') or '').strip()
        g = str(it.get('gdmr_id') or '').strip()
        if not p or not g or p not in scope:
            continue
        try:
            sort_no = int(it.get('sort_no') or 0)
        except (TypeError, ValueError):
            sort_no = 0
        checked[(p, g)] = sort_no

    # ── 검증: 사용중 POS / 실제 있는 분류만 ──
    cur.execute(f"""
        SELECT pos_id FROM pos WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND live_yn = 'Y'
           AND pos_id IN ({_ph(len(scope))})
    """, h_id, s_id, shop_id, *scope)
    valid_pos = {str(r[0]).strip() for r in cur.fetchall()}
    bad = [p for p in scope if p not in valid_pos]
    if bad:
        raise ValueError(f"사용중이 아닌 POS 가 있습니다: {', '.join(bad)}")

    gd_ids = sorted({g for _, g in checked})
    valid_gd = set()
    for i in range(0, len(gd_ids), 500):
        chunk = gd_ids[i:i + 500]
        ph = _ph(len(chunk))
        cur.execute(f"""
            SELECT gdmr_id FROM goods_minor WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND live_yn = 'Y'
               AND gdmr_id IN ({ph})
            UNION ALL
            SELECT gdtmr_id FROM goods_transform_minor WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND live_yn = 'Y'
               AND gdtmr_id IN ({ph})
        """, h_id, s_id, shop_id, *chunk, h_id, s_id, shop_id, *chunk)
        valid_gd.update(str(r[0]).strip() for r in cur.fetchall())
    bad = [g for g in gd_ids if g not in valid_gd]
    if bad:
        raise ValueError(f"없는 분류가 있습니다: {', '.join(bad[:10])}")

    # ── 기존 행 (범위 POS 전체, live_yn 무관) ──
    cur.execute(f"""
        SELECT pos_id, gdmr_id, live_yn, sort_no
          FROM POS_GOODS_MINOR WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND pos_id IN ({_ph(len(scope))})
    """, h_id, s_id, shop_id, *scope)
    existing = {(str(r[0]).strip(), str(r[1]).strip()): (r[2], int(r[3] or 0))
                for r in cur.fetchall()}

    result = {"inserted": 0, "revived": 0, "sort_updated": 0, "deactivated": 0, "unchanged": 0}

    for (p, g), sort_no in checked.items():
        ex = existing.get((p, g))
        if ex is None:
            cur.execute("""
                INSERT INTO POS_GOODS_MINOR
                    (h_id, s_id, b_id, shop_id, pos_id, gdmr_id, live_yn, sort_no,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, 'Y', ?, ?, ?, ?, ?)
            """, h_id, s_id, b_id, shop_id, p, g, sort_no, username, now, username, now)
            result["inserted"] += 1
        elif ex[0] != 'Y':
            cur.execute("""
                UPDATE POS_GOODS_MINOR
                   SET live_yn = 'Y', sort_no = ?, mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ? AND gdmr_id = ?
            """, sort_no, username, now, h_id, s_id, shop_id, p, g)
            result["revived"] += 1
        elif ex[1] != sort_no:
            cur.execute("""
                UPDATE POS_GOODS_MINOR
                   SET sort_no = ?, mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ? AND gdmr_id = ?
            """, sort_no, username, now, h_id, s_id, shop_id, p, g)
            result["sort_updated"] += 1
        else:
            result["unchanged"] += 1

    # ── 체크 해제 → 미사용 (DELETE 금지 — 매장 수신에 전파되지 않음) ──
    for (p, g), (live, _) in existing.items():
        if live == 'Y' and (p, g) not in checked:
            cur.execute("""
                UPDATE POS_GOODS_MINOR
                   SET live_yn = 'N', mod_usrid = ?, mod_dt = ?
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pos_id = ? AND gdmr_id = ?
            """, username, now, h_id, s_id, shop_id, p, g)
            result["deactivated"] += 1

    conn.commit()
    result["result"] = "ok"
    return result
