"""
세트상품 등록 - DB 함수
Tab1(세트/코스) 구성 + 즐겨찾기 + 특상 소분류 관리
"""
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


def _uc_reapl_yn(gds_uc) -> str:
    """추가금액 적용 여부(gds_uc_reapl_yn) — 추가금액이 0 이 아니면 'Y'.

    PB w_goods_add_fct_cret 의 dw_1_1·dw_1_bookmark ue_autodata 와 같은 규칙(gds_uc <> 0).
    두 DataWindow 모두 이 컬럼이 visible=0 이라 사용자가 직접 정하는 값이 아니다.
    CubeStation 포스는 이 값이 'Y' 일 때만 구성품 추가금을 받으므로(cd_pos_order_router),
    클라이언트가 보낸 값을 믿지 않고 저장할 때마다 금액으로 다시 정한다.
    """
    try:
        return 'Y' if float(gds_uc or 0) != 0 else 'N'
    except (TypeError, ValueError):
        return 'N'


# ═══════════════════════════════════════════
# 좌측 상품 목록 (d_goods_rtv 기반)
# ═══════════════════════════════════════════
def fetch_goods_all(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """좌측 상품 전체 목록 조회 (분류 필터용 gdmj_id, gdh_id JOIN 포함)"""
    sql = """
    SELECT
        goods.gd_id, goods.gd_nm, goods.gd_barcode,
        goods.gdmr_id,
        gm.gdmj_id, gj.gdh_id,
        goods.gd_uc, goods.gd_prt_nm,
        goods.gd_spl_st,
        goods.live_yn, goods.sort_no,
        goods.h_id, goods.s_id, goods.shop_id
    FROM goods WITH(NOLOCK)
    LEFT JOIN goods_minor gm WITH(NOLOCK)
           ON gm.h_id = goods.h_id AND gm.s_id = goods.s_id
          AND gm.shop_id = goods.shop_id AND gm.gdmr_id = goods.gdmr_id
    LEFT JOIN goods_major gj WITH(NOLOCK)
           ON gj.h_id = goods.h_id AND gj.s_id = goods.s_id
          AND gj.shop_id = goods.shop_id AND gj.gdmj_id = gm.gdmj_id
    WHERE goods.h_id = ?
        AND goods.s_id = ?
        AND goods.shop_id = ?
        AND goods.live_yn = 'Y'
    ORDER BY goods.gdmr_id, goods.sort_no, goods.gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


# ═══════════════════════════════════════════
# 세트상품 마스터 (gd_spl_st IN ('S','C'))
# ═══════════════════════════════════════════
def fetch_spl_master(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """세트/코스 상품 마스터 목록 (d_goods_spl_mst_rtv).
    분류(gdmr_id)는 실제 소분류(goods_minor)를 표시.
    가상분류는 goods.gdmr_id가 아니라 별도 테이블 goods_transform(GD_ID로 실제상품 참조) →
    goods_transform_minor(GDMR_ID=GDTMR_ID) 경로로 연결됨. 한 상품이 여러 가상PLU에 중복 매핑될 수
    있어 OUTER APPLY TOP 1로 제한."""
    sql = """
    SELECT
        goods.gd_id, goods.gd_nm, goods.gd_spl_st,
        goods.gd_prt_nm, goods.gdmr_id,
        gm.gdmr_nm,
        gtm.gdtmr_nm,
        goods.gd_uc, goods.live_yn,
        goods.h_id, goods.s_id, goods.shop_id
    FROM goods WITH(NOLOCK)
    LEFT OUTER JOIN goods_minor gm WITH(NOLOCK)
        ON goods.h_id = gm.h_id AND goods.s_id = gm.s_id
        AND goods.shop_id = gm.shop_id AND goods.gdmr_id = gm.gdmr_id
    OUTER APPLY (
        SELECT TOP 1 gtm2.gdtmr_nm
        FROM goods_transform gt WITH(NOLOCK)
        JOIN goods_transform_minor gtm2 WITH(NOLOCK)
            ON gtm2.h_id = gt.h_id AND gtm2.s_id = gt.s_id
            AND gtm2.shop_id = gt.shop_id AND gtm2.gdtmr_id = gt.gdmr_id
        WHERE gt.h_id = goods.h_id AND gt.s_id = goods.s_id
            AND gt.shop_id = goods.shop_id AND gt.gd_id = goods.gd_id
            AND gt.live_yn = 'Y'
        ORDER BY gt.gdmr_id, gt.gdt_no
    ) gtm
    WHERE goods.h_id = ?
        AND goods.s_id = ?
        AND goods.shop_id = ?
        AND goods.gd_spl_st IN ('S', 'C')
        AND goods.live_yn = 'Y'
    ORDER BY goods.gdmr_id, goods.sort_no, goods.gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


# ═══════════════════════════════════════════
# 세트 구성 상세 (goods_special)
# ═══════════════════════════════════════════
def fetch_spl_detail(conn: pyodbc.Connection, h_id: str, s_id: str,
                     shop_id: str, live_yn: str = 'Y'):
    """세트 구성 상세 조회 (d_goods_special_cret)

    구성품은 상품(goods)을 끌어다 등록한 것이라, 상품등록에서 사용안함으로 내린 상품은
    좌측 상품 목록에도 안 나오고 매장에서도 안 팔린다. 세트 구성에만 남아 있으면 혼란스러워
    조회 단계에서 제외한다.

    사용처: 세트상품 등록 화면(/api/goods-add-fct/spl/detail), cubeQR 메뉴 조회(shop_direct/qr_db.fetch_qr_menu).
    구성품 번역명(gds_eng_nm 등)은 구성품 원본 상품(goods)의 다국어 상품명 — cubeQR 외국어 화면용.
    """
    sql = """
    SELECT
        gs.h_id, gs.s_id, gs.shop_id, gs.gd_id,
        gs.gds_id, gs.gds_nm, gs.gdsmr_id,
        gs.gds_st, gs.gds_prt_nm,
        ISNULL(gs.gds_bs_yn, 'N') AS gds_bs_yn,
        gs.gds_uc_reapl_yn, gs.gds_kd_qty, gs.gds_uc,
        gs.gds_ovp_yn, gs.gds_bs_sub_yn, gs.gds_bs_sub_qty,
        gs.live_yn, gs.if_id, gs.memo, gs.info, gs.sort_no,
        gs.cret_usrid, gs.cret_dt, gs.mod_usrid, gs.mod_dt,
        gsm.sort_no AS gsm_sort_no, gsm.gdsmr_nm,
        -- 그룹 단위 필수 여부: 'M'(Mandatory) = 필수 선택 그룹, 그 외 = 선택사항
        ISNULL(gsm.if_id, '') AS gsm_if_id,
        -- 분류 내 선택 개수 제어 (태블릿·QR 연동): 제한수량 검증/제한수량/상품별1개만
        ISNULL(gsm.gdsmr_odr_chk_yn, 'N')     AS gsm_odr_chk_yn,
        ISNULL(gsm.gdsmr_odr_cnt, 0)          AS gsm_odr_cnt,
        ISNULL(gsm.gdsmr_one_odr_chk_yn, 'N') AS gsm_one_odr_chk_yn,
        ISNULL(g.gd_eng_nm, '') AS gds_eng_nm,
        ISNULL(g.gd_chn_nm, '') AS gds_chn_nm,
        ISNULL(g.gd_jpn_nm, '') AS gds_jpn_nm
    FROM goods_special gs WITH(NOLOCK)
    LEFT OUTER JOIN goods_special_minor gsm WITH(NOLOCK)
        ON gs.h_id = gsm.h_id AND gs.s_id = gsm.s_id
        AND gs.shop_id = gsm.shop_id AND gs.gdsmr_id = gsm.gdsmr_id
    -- 구성품의 원본 상품(goods). 상품이 사용안함이면 구성에서도 빼야 한다 (PK 시크라 부하 없음)
    LEFT OUTER JOIN goods g WITH(NOLOCK)
        ON g.h_id = gs.h_id AND g.s_id = gs.s_id
        AND g.shop_id = gs.shop_id AND g.gd_id = gs.gds_id
    WHERE gs.h_id = ? AND gs.s_id = ? AND gs.shop_id = ?
        AND gs.live_yn = CASE ? WHEN 'Y' THEN 'Y' ELSE gs.live_yn END
        -- 상품등록에서 사용안함(live_yn='N')으로 내린 상품은 세트 구성에 표시하지 않는다.
        -- 상품 자체가 삭제돼 짝이 없는 행은 정리할 수 있도록 남겨 둔다.
        AND (g.gd_id IS NULL OR g.live_yn = 'Y')
    ORDER BY gsm.sort_no, gsm.gdsmr_nm, gs.sort_no, gs.gds_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_spl_minor_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """세트 분류(goods_special_minor) 드롭다운용 목록 - 사용중인 것만"""
    sql = """
    SELECT gdsmr_id, gdsmr_nm, sort_no, live_yn
    FROM goods_special_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdsmr_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def save_spl_detail(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, gd_id: str, rows: list, username: str):
    """세트 구성 저장 (goods_special MERGE)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        gds_id = r.get('gds_id', '')
        if not gds_id:
            continue
        cur.execute("""
            MERGE goods_special AS t
            USING (SELECT ? AS h_id, ? AS s_id, ? AS shop_id,
                          ? AS gd_id, ? AS gds_id) AS s
            ON t.h_id = s.h_id AND t.s_id = s.s_id AND t.shop_id = s.shop_id
               AND t.gd_id = s.gd_id AND t.gds_id = s.gds_id
            WHEN MATCHED THEN UPDATE SET
                gds_nm = ?, gdsmr_id = ?, gds_st = ?,
                gds_prt_nm = ?, gds_bs_yn = ?,
                gds_uc_reapl_yn = ?, gds_kd_qty = ?, gds_uc = ?,
                gds_ovp_yn = ?, gds_bs_sub_yn = ?, gds_bs_sub_qty = ?,
                live_yn = ?, sort_no = ?,
                mod_usrid = ?, mod_dt = GETDATE()
            WHEN NOT MATCHED THEN INSERT
                (h_id, s_id, shop_id, gd_id, gds_id,
                 gds_nm, gdsmr_id, gds_st, gds_prt_nm, gds_bs_yn,
                 gds_uc_reapl_yn, gds_kd_qty, gds_uc, gds_ovp_yn,
                 gds_bs_sub_yn, gds_bs_sub_qty, live_yn, sort_no,
                 cret_usrid, cret_dt)
            VALUES (?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, GETDATE());
        """, (
            # MERGE keys
            h_id, s_id, shop_id, gd_id, gds_id,
            # UPDATE values
            r.get('gds_nm', ''), r.get('gdsmr_id', ''), r.get('gds_st', 'S'),
            r.get('gds_prt_nm', ''), r.get('gds_bs_yn', 'N'),
            _uc_reapl_yn(r.get('gds_uc')), r.get('gds_kd_qty', 1), r.get('gds_uc', 0),
            r.get('gds_ovp_yn', 'Y'), r.get('gds_bs_sub_yn', 'N'), r.get('gds_bs_sub_qty', 0),
            r.get('live_yn', 'Y'), r.get('sort_no', 0),
            username,
            # INSERT values
            h_id, s_id, shop_id, gd_id, gds_id,
            r.get('gds_nm', ''), r.get('gdsmr_id', ''), r.get('gds_st', 'S'),
            r.get('gds_prt_nm', ''), r.get('gds_bs_yn', 'N'),
            _uc_reapl_yn(r.get('gds_uc')), r.get('gds_kd_qty', 1), r.get('gds_uc', 0),
            r.get('gds_ovp_yn', 'Y'),
            r.get('gds_bs_sub_yn', 'N'), r.get('gds_bs_sub_qty', 0),
            r.get('live_yn', 'Y'), r.get('sort_no', 0),
            username,
        ))
        saved += 1

    # 세트 구성 존재 여부에 따라 goods.gd_spl_st 업데이트
    cur.execute("""
        UPDATE goods SET gd_spl_st =
            CASE WHEN EXISTS(
                SELECT 1 FROM goods_special WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                    AND gd_id = ? AND live_yn = 'Y'
            ) THEN (
                SELECT TOP 1 gds_st FROM goods_special WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                    AND gd_id = ? AND live_yn = 'Y'
            ) ELSE 'N' END,
            mod_usrid = ?, mod_dt = GETDATE()
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
    """, (h_id, s_id, shop_id, gd_id,
          h_id, s_id, shop_id, gd_id,
          username,
          h_id, s_id, shop_id, gd_id))
    conn.commit()
    return {"saved": saved}


def sync_spl_gds_nm(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, username: str):
    """세트 구성 상품명(goods_special.gds_nm) 일괄 갱신 — 상품 마스터(goods.gd_nm)로 맞춘다.

    배경: 구성품 표시명(gds_nm)은 등록 시점 상품명이 그대로 박히는 값이라, 나중에 상품등록에서
      상품명을 바꿔도 따라오지 않는다. 태블릿·CDPos 세트 선택 화면이 이 값을 그대로 표시하고,
      PB 주문서도 세트는 gds_nm 을 gd_prt_nm 보다 우선 쓴다(f_pos_prt_get_bsn_gd cur_bsn_gd_set)
      — 어긋나면 화면·주문서에 옛 이름이 계속 나온다.

    · 대상: 해당 매장의 사용중(live_yn='Y') 구성품 중 gds_nm 이 goods.gd_nm 과 다른 행.
    · 영수증 출력명(gds_prt_nm)은 건드리지 않는다 — 매장이 따로 지정한 값이라 보존.
    · mod_dt/mod_usrid 를 함께 갱신한다(매장 다운로드 대상 판정 기준).
    """
    cur = conn.cursor()
    cur.execute("""
        UPDATE gs
           SET gs.gds_nm    = g.gd_nm,
               gs.mod_usrid = ?,
               gs.mod_dt    = GETDATE()
          FROM goods_special gs
          JOIN goods g WITH(NOLOCK)
            ON gs.h_id = g.h_id AND gs.s_id = g.s_id AND gs.shop_id = g.shop_id
           AND gs.gds_id = g.gd_id
         WHERE gs.h_id = ? AND gs.s_id = ? AND gs.shop_id = ?
           AND ISNULL(gs.live_yn, 'Y') = 'Y'
           AND g.gd_nm IS NOT NULL AND g.gd_nm <> ''
           AND ISNULL(gs.gds_nm, '') <> ISNULL(g.gd_nm, '')
    """, (username, h_id, s_id, shop_id))
    updated = cur.rowcount
    conn.commit()
    return {"updated": int(updated or 0)}


def delete_spl_detail(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, gd_id: str, gds_ids: list, username: str):
    """세트 구성 삭제"""
    cur = conn.cursor()
    for gds_id in gds_ids:
        cur.execute("""
            DELETE FROM goods_special
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
                AND gd_id = ? AND gds_id = ?
        """, (h_id, s_id, shop_id, gd_id, gds_id))

    # goods.gd_spl_st 업데이트 (매장이 mod_dt 기준으로 변경분을 수신하므로 갱신 필수)
    cur.execute("""
        UPDATE goods SET gd_spl_st =
            CASE WHEN EXISTS(
                SELECT 1 FROM goods_special WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                    AND gd_id = ? AND live_yn = 'Y'
            ) THEN (
                SELECT TOP 1 gds_st FROM goods_special WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                    AND gd_id = ? AND live_yn = 'Y'
            ) ELSE 'N' END,
            mod_usrid = ?, mod_dt = GETDATE()
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
    """, (h_id, s_id, shop_id, gd_id,
          h_id, s_id, shop_id, gd_id,
          username,
          h_id, s_id, shop_id, gd_id))
    conn.commit()
    return {"deleted": len(gds_ids)}


# ═══════════════════════════════════════════
# 특상 소분류 (goods_special_minor) - rb_2 모드
# ═══════════════════════════════════════════
def fetch_spl_minor_cret(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, live_yn: str = 'Y'):
    """특상 소분류 목록 조회 (d_goods_special_minor_cret)"""
    sql = """
    SELECT h_id, s_id, shop_id, gdsmr_id, gdsmr_nm,
           gdsmr_prt_cp, sort_no, live_yn, if_id, memo, info,
           gdsmr_odr_chk_yn, gdsmr_odr_cnt, gdsmr_one_odr_chk_yn,
           cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM goods_special_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND live_yn = CASE ? WHEN 'Y' THEN 'Y' ELSE live_yn END
    ORDER BY sort_no, gdsmr_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


def save_spl_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                   shop_id: str, rows: list, username: str):
    """특상 소분류 저장 (goods_special_minor) - PK 자동채번 C00001~"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        gdsmr_id = r.get('gdsmr_id', '')
        if not gdsmr_id:
            # 신규 PK 채번 (C00001~)
            cur.execute("""
                SELECT TOP 1 gdsmr_id FROM goods_special_minor WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                ORDER BY gdsmr_id DESC
            """, (h_id, s_id, shop_id))
            row = cur.fetchone()
            if row and row[0]:
                num = int(row[0][1:]) + 1 if row[0][1:].isdigit() else 1
            else:
                num = 1
            gdsmr_id = f"C{num:05d}"
            r['gdsmr_id'] = gdsmr_id

        prt_cp = int(r.get('gdsmr_prt_cp') or 0)
        odr_chk = r.get('gdsmr_odr_chk_yn') or 'N'
        odr_cnt = int(r.get('gdsmr_odr_cnt') or 0)
        one_odr_chk = r.get('gdsmr_one_odr_chk_yn') or 'N'
        if_id_val = r.get('if_id') or 'S'

        cur.execute("""
            MERGE goods_special_minor AS t
            USING (SELECT ? AS h_id, ? AS s_id, ? AS shop_id, ? AS gdsmr_id) AS s
            ON t.h_id = s.h_id AND t.s_id = s.s_id AND t.shop_id = s.shop_id
               AND t.gdsmr_id = s.gdsmr_id
            WHEN MATCHED THEN UPDATE SET
                gdsmr_nm = ?, gdsmr_prt_cp = ?, sort_no = ?, live_yn = ?,
                if_id = ?,
                gdsmr_odr_chk_yn = ?, gdsmr_odr_cnt = ?, gdsmr_one_odr_chk_yn = ?,
                mod_usrid = ?, mod_dt = GETDATE()
            WHEN NOT MATCHED THEN INSERT
                (h_id, s_id, shop_id, gdsmr_id, gdsmr_nm, gdsmr_prt_cp,
                 sort_no, live_yn, if_id,
                 gdsmr_odr_chk_yn, gdsmr_odr_cnt, gdsmr_one_odr_chk_yn,
                 cret_usrid, cret_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE());
        """, (
            h_id, s_id, shop_id, gdsmr_id,
            r.get('gdsmr_nm', ''), prt_cp, r.get('sort_no', 0), r.get('live_yn', 'Y'),
            if_id_val,
            odr_chk, odr_cnt, one_odr_chk,
            username,
            h_id, s_id, shop_id, gdsmr_id,
            r.get('gdsmr_nm', ''), prt_cp,
            r.get('sort_no', 0), r.get('live_yn', 'Y'), if_id_val,
            odr_chk, odr_cnt, one_odr_chk,
            username,
        ))
        saved += 1
    conn.commit()
    return {"saved": saved}


def delete_spl_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                     shop_id: str, gdsmr_ids: list):
    """특상 소분류 삭제"""
    cur = conn.cursor()
    for gdsmr_id in gdsmr_ids:
        cur.execute("""
            DELETE FROM goods_special_minor
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdsmr_id = ?
        """, (h_id, s_id, shop_id, gdsmr_id))
    conn.commit()
    return {"deleted": len(gdsmr_ids)}


# ═══════════════════════════════════════════
# 즐겨찾기 (goods_special_bookmark)
# ═══════════════════════════════════════════
def fetch_spl_bookmark_titles(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """즐겨찾기 1~10번 제목 목록 (각 번호의 TOP 1 memo를 제목으로 사용)"""
    sql = """
    SELECT gdsb_no,
           (SELECT TOP 1 ISNULL(memo, '')
            FROM goods_special_bookmark WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
                AND gdsb_no = n.gdsb_no
            ORDER BY sort_no) AS title,
           (SELECT COUNT(*)
            FROM goods_special_bookmark WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
                AND gdsb_no = n.gdsb_no) AS cnt
    FROM (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10)) AS n(gdsb_no)
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_spl_bookmark(conn: pyodbc.Connection, h_id: str, s_id: str,
                       shop_id: str, gdsb_no: int = 1):
    """즐겨찾기 조회 (d_goods_special_bookmark_cret)"""
    sql = """
    SELECT gsb.h_id, gsb.s_id, gsb.shop_id, gsb.gdsb_no,
           gsb.gds_id, gsb.gds_nm, gsb.gdsmr_id, gsb.gds_st,
           gsb.gds_prt_nm,
           ISNULL(gsb.gds_bs_yn, 'N') AS gds_bs_yn,
           gsb.gds_uc_reapl_yn, gsb.gds_kd_qty, gsb.gds_uc,
           gsb.gds_ovp_yn, gsb.gds_bs_sub_yn, gsb.gds_bs_sub_qty,
           gsb.live_yn, ISNULL(gsb.memo, '') AS memo, gsb.sort_no,
           gsb.cret_usrid, gsb.cret_dt, gsb.mod_usrid, gsb.mod_dt,
           gsm.sort_no AS gsm_sort_no
    FROM goods_special_bookmark gsb WITH(NOLOCK)
    LEFT OUTER JOIN goods_special_minor gsm WITH(NOLOCK)
        ON gsb.h_id = gsm.h_id AND gsb.s_id = gsm.s_id
        AND gsb.shop_id = gsm.shop_id AND gsb.gdsmr_id = gsm.gdsmr_id
    WHERE gsb.h_id = ? AND gsb.s_id = ? AND gsb.shop_id = ?
        AND gsb.gdsb_no = ?
    ORDER BY gsm.sort_no, gsb.sort_no, gsb.gds_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gdsb_no))
    return _rows_to_dicts(cur)


def save_spl_bookmark(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, gdsb_no: int, rows: list, username: str):
    """즐겨찾기 저장 (전체 삭제 후 재입력)"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM goods_special_bookmark
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdsb_no = ?
    """, (h_id, s_id, shop_id, gdsb_no))
    saved = 0
    for r in rows:
        gds_id = r.get('gds_id', '')
        if not gds_id:
            continue
        cur.execute("""
            INSERT INTO goods_special_bookmark
                (h_id, s_id, shop_id, gdsb_no, gds_id, gds_nm, gdsmr_id,
                 gds_st, gds_prt_nm, gds_bs_yn, gds_uc_reapl_yn,
                 gds_kd_qty, gds_uc, gds_ovp_yn, gds_bs_sub_yn,
                 gds_bs_sub_qty, live_yn, memo, sort_no,
                 cret_usrid, cret_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, GETDATE())
        """, (
            h_id, s_id, shop_id, gdsb_no,
            gds_id, r.get('gds_nm', ''), r.get('gdsmr_id', ''),
            r.get('gds_st', 'S'), r.get('gds_prt_nm', ''),
            r.get('gds_bs_yn', 'N'), _uc_reapl_yn(r.get('gds_uc')),
            r.get('gds_kd_qty', 1), r.get('gds_uc', 0),
            r.get('gds_ovp_yn', 'Y'), r.get('gds_bs_sub_yn', 'N'),
            r.get('gds_bs_sub_qty', 0), r.get('live_yn', 'Y'),
            r.get('memo', ''), r.get('sort_no', 0), username,
        ))
        saved += 1
    conn.commit()
    return {"saved": saved}


def apply_bookmark_to_detail(conn: pyodbc.Connection, h_id: str, s_id: str,
                             shop_id: str, gd_id: str, gdsb_no: int,
                             username: str):
    """즐겨찾기 → 세트 구성에 적용 (PB cb_1 버튼)"""
    cur = conn.cursor()
    # 즐겨찾기 데이터 조회
    cur.execute("""
        SELECT gds_id, gds_nm, gdsmr_id, gds_st, gds_prt_nm,
               gds_bs_yn, gds_uc_reapl_yn, gds_kd_qty, gds_uc,
               gds_ovp_yn, gds_bs_sub_yn, gds_bs_sub_qty, sort_no
        FROM goods_special_bookmark WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdsb_no = ?
        ORDER BY sort_no
    """, (h_id, s_id, shop_id, gdsb_no))
    columns = [desc[0] for desc in cur.description]
    bm_rows = [dict(zip(columns, row)) for row in cur.fetchall()]

    applied = 0
    for r in bm_rows:
        gds_id = r['gds_id']
        if not gds_id:
            continue
        cur.execute("""
            MERGE goods_special AS t
            USING (SELECT ? AS h_id, ? AS s_id, ? AS shop_id,
                          ? AS gd_id, ? AS gds_id) AS s
            ON t.h_id = s.h_id AND t.s_id = s.s_id AND t.shop_id = s.shop_id
               AND t.gd_id = s.gd_id AND t.gds_id = s.gds_id
            WHEN MATCHED THEN UPDATE SET
                gds_nm = ?, gdsmr_id = ?, gds_st = ?,
                gds_prt_nm = ?, gds_bs_yn = ?,
                gds_uc_reapl_yn = ?, gds_kd_qty = ?, gds_uc = ?,
                gds_ovp_yn = ?, gds_bs_sub_yn = ?, gds_bs_sub_qty = ?,
                live_yn = 'Y', sort_no = ?,
                mod_usrid = ?, mod_dt = GETDATE()
            WHEN NOT MATCHED THEN INSERT
                (h_id, s_id, shop_id, gd_id, gds_id,
                 gds_nm, gdsmr_id, gds_st, gds_prt_nm, gds_bs_yn,
                 gds_uc_reapl_yn, gds_kd_qty, gds_uc, gds_ovp_yn,
                 gds_bs_sub_yn, gds_bs_sub_qty, live_yn, sort_no,
                 cret_usrid, cret_dt)
            VALUES (?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, 'Y', ?,
                    ?, GETDATE());
        """, (
            h_id, s_id, shop_id, gd_id, gds_id,
            r['gds_nm'], r['gdsmr_id'], r['gds_st'],
            r['gds_prt_nm'], r['gds_bs_yn'],
            _uc_reapl_yn(r['gds_uc']), r['gds_kd_qty'], r['gds_uc'],
            r['gds_ovp_yn'], r['gds_bs_sub_yn'], r['gds_bs_sub_qty'],
            r['sort_no'], username,
            h_id, s_id, shop_id, gd_id, gds_id,
            r['gds_nm'], r['gdsmr_id'], r['gds_st'],
            r['gds_prt_nm'], r['gds_bs_yn'],
            _uc_reapl_yn(r['gds_uc']), r['gds_kd_qty'], r['gds_uc'],
            r['gds_ovp_yn'],
            r['gds_bs_sub_yn'], r['gds_bs_sub_qty'],
            r['sort_no'], username,
        ))
        applied += 1

    # goods.gd_spl_st 업데이트
    cur.execute("""
        UPDATE goods SET gd_spl_st =
            CASE WHEN EXISTS(
                SELECT 1 FROM goods_special WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                    AND gd_id = ? AND live_yn = 'Y'
            ) THEN (
                SELECT TOP 1 gds_st FROM goods_special WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                    AND gd_id = ? AND live_yn = 'Y'
            ) ELSE 'N' END,
            mod_usrid = ?, mod_dt = GETDATE()
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
    """, (h_id, s_id, shop_id, gd_id,
          h_id, s_id, shop_id, gd_id,
          username,
          h_id, s_id, shop_id, gd_id))
    conn.commit()
    return {"applied": applied}
