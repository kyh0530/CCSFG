"""
shop_direct/qr_db.py — cubeQR 전용 직접 호출 DB 함수

테이블 전광판(CC STABLE 점유 상태) 조회.
  CubeStation 이 테이블이 바뀔 때마다 STABLE 런타임 컬럼을 즉시 올린다
  (CubeStation realtime_trans.notify_table_changed / stable_status_trans, 5분 주기 안전망).
  cubeQR 은 이 값으로 테이블 턴오버·이전 손님 차단·테이블 주문내역 표시를 판단한다.
미결제 매출(BSN_MST/BSN_GD)은 CC 에 없으므로(결제완료만 실시간 전송) 전광판은 STABLE 만 본다.

QR 메뉴 조회(fetch_qr_menu) · 상품 이미지 파일 찾기(fetch_qr_goods_image_file).
  cubeQR 이 매장별로 1분마다 캐시 갱신 — 사본 저장(어드민 새로고침) 대신 webCC 를 직접 읽는다 (2026-10-12).
"""
import pyodbc
from decimal import Decimal

from master_data.goods_add_fct_cret_db import fetch_spl_detail


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def fetch_table_board(conn: pyodbc.Connection,
                      h_id: str, s_id: str, shop_id: str, stb_id: str = ''):
    """매장 테이블 전광판 — STABLE 점유 런타임 컬럼.

    stb_id 가 비면 매장 전체, 있으면 그 테이블 1건. PK(H_ID, S_ID, SHOP_ID, STB_ID) 범위 조회.
    bsn_dt 는 'YYYYMMDD' 문자열로 준다(cubeQR qr_order.pos_bsn_dt 와 같은 형식).
    """
    sql = """
    SELECT stb_id, stb_nm, stbmr_id, sort_no,
        ISNULL(live_yn, 'Y')        AS live_yn,
        ISNULL(stb_use_yn, 'N')     AS stb_use_yn,
        bsn_dt, bsn_no,
        ISNULL(stb_crg_yn, 'N')     AS stb_crg_yn,
        ISNULL(stb_bsn_amt, 0)      AS stb_bsn_amt,
        ISNULL(stb_vst_cnt, 0)      AS stb_vst_cnt,
        ISNULL(stb_use_pos_nm, '')  AS stb_use_pos_nm,
        stb_odr_fm_tm, stb_odr_to_tm,
        ISNULL(stb_odr_gd_nm, '')     AS stb_odr_gd_nm,
        ISNULL(stb_odr_add_gd_nm, '') AS stb_odr_add_gd_nm
    FROM stable WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND stb_id = CASE ISNULL(?, '') WHEN '' THEN stb_id ELSE ? END
    ORDER BY sort_no, stb_nm, stb_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, stb_id, stb_id))
    columns = [desc[0].lower() for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        d = dict(zip(columns, row))
        bsn_dt = d.get('bsn_dt')
        d['bsn_dt'] = bsn_dt.strftime('%Y%m%d') if hasattr(bsn_dt, 'strftime') else (bsn_dt or '')
        d = {k: _convert_value(v) for k, v in d.items()}
        # 점유 안 된 테이블의 BSN 은 의미 없음 — 비워서 준다(이전 전표 번호가 남아 있을 수 있음)
        if d.get('stb_use_yn') != 'Y':
            d['bsn_dt'] = ''
            d['bsn_no'] = None
        rows.append(d)
    return rows


def _rows_to_dicts(cur):
    columns = [desc[0].lower() for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def fetch_qr_menu(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> dict:
    """cubeQR 고객 메뉴 — 분류·상품·세트 구성·번역·태블릿 설정 한 번에.

    노출 기준 = 상품 등록 "QR 연동"(goods.tablet_use_yn='Y') + 소분류 QR 연동(goods_minor.tablet_use_yn='Y').
    goods_tablet(태블릿 상품 관리)은 LEFT JOIN 덮어쓰기 — 보일 상품을 늘리지 않고 값을 바꾸거나 숨기기만 한다.
    품절(gd_status)·0원 상품은 거르지 않는다 (cubeQR 이 처리. S/P=주문 불가, B=QR 에서 숨김).
    분류는 사용중(live_yn='Y')·판매(gdmr_bsn_yn)인 것만 — CubeStation 태블릿 메뉴(tablet_order_db)와 같은 기준.
    모두 PK(H_ID, S_ID, SHOP_ID, …) 범위 조회.
    """
    cur = conn.cursor()

    # ── 분류: QR 연동 소분류 전부 (상품이 없어도 내려준다) ──
    cur.execute("""
    SELECT gdmr_id,
        ISNULL(gdmr_nm, '')     AS gdmr_nm,
        ISNULL(gdmr_eng_nm, '') AS gdmr_eng_nm,
        ISNULL(gdmr_chn_nm, '') AS gdmr_chn_nm,
        ISNULL(gdmr_jpn_nm, '') AS gdmr_jpn_nm,
        sort_no
    FROM goods_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND tablet_use_yn = 'Y'
      AND live_yn = 'Y'
      AND ISNULL(gdmr_bsn_yn, 'Y') = 'Y'
    ORDER BY ISNULL(sort_no, 9999), gdmr_nm, gdmr_id
    """, (h_id, s_id, shop_id))
    categories = _rows_to_dicts(cur)

    # ── 상품: t_* 는 goods_tablet 값 (행이 없으면 t_gd_id 가 NULL) ──
    cur.execute("""
    SELECT g.gd_id, g.gdmr_id, g.sort_no,
        g.gd_nm,
        ISNULL(g.gd_eng_nm, '')   AS gd_eng_nm,
        ISNULL(g.gd_chn_nm, '')   AS gd_chn_nm,
        ISNULL(g.gd_jpn_nm, '')   AS gd_jpn_nm,
        g.gd_uc,
        ISNULL(g.memo, '')        AS gd_desc,
        ISNULL(g.gd_desc_eng, '') AS gd_desc_eng,
        ISNULL(g.gd_desc_chn, '') AS gd_desc_chn,
        ISNULL(g.gd_desc_jpn, '') AS gd_desc_jpn,
        ISNULL(g.gd_img_path, '') AS gd_img_path,
        g.gd_img_file_no,
        -- 태블릿 상품 관리는 고친 칸만 저장하므로 행이 있어도 칸마다 NULL 일 수 있다 (NULL = goods 값)
        gt.gd_id                    AS t_gd_id,
        NULLIF(gt.gdt_nm, '')       AS t_gdt_nm,
        NULLIF(gt.badge, '')        AS t_badge,
        ISNULL(gt.gd_status, 'N')   AS t_gd_status,
        gt.sort_no                  AS t_sort_no,
        gt.live_yn                  AS t_live_yn
    FROM goods g WITH(NOLOCK)
    JOIN goods_minor gm WITH(NOLOCK)
        ON gm.h_id = g.h_id AND gm.s_id = g.s_id
       AND gm.shop_id = g.shop_id AND gm.gdmr_id = g.gdmr_id
    LEFT OUTER JOIN goods_tablet gt WITH(NOLOCK)
        ON gt.h_id = g.h_id AND gt.s_id = g.s_id
       AND gt.shop_id = g.shop_id AND gt.gd_id = g.gd_id
    WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
      AND g.tablet_use_yn = 'Y'
      AND g.live_yn = 'Y'
      AND ISNULL(g.gd_bsn_yn, 'Y') = 'Y'
      AND ISNULL(g.gd_dp_spc_yn, 'N') <> 'Y'
      AND gm.tablet_use_yn = 'Y'
      AND gm.live_yn = 'Y'
      AND ISNULL(gm.gdmr_bsn_yn, 'Y') = 'Y'
      AND ISNULL(gt.live_yn, 'Y') <> 'N'
    ORDER BY ISNULL(gm.sort_no, 9999), gm.gdmr_nm, g.gdmr_id,
             ISNULL(gt.sort_no, g.sort_no), g.gd_nm
    """, (h_id, s_id, shop_id))
    goods = []
    for r in _rows_to_dicts(cur):
        has_tablet = r.pop('t_gd_id') is not None
        tablet = {
            'gdt_nm':    r.pop('t_gdt_nm'),
            'badge':     r.pop('t_badge'),
            'gd_status': r.pop('t_gd_status'),
            'sort_no':   r.pop('t_sort_no'),
            'live_yn':   r.pop('t_live_yn'),
        }
        r['tablet'] = tablet if has_tablet else None
        goods.append(r)

    # ── 세트 구성: 세트상품 등록 화면과 같은 조회(사용 구성만·사용안함 구성품 제외·같은 정렬), 내려준 상품의 것만 ──
    gd_ids = {g['gd_id'] for g in goods}
    set_items = [r for r in fetch_spl_detail(conn, h_id, s_id, shop_id, 'Y')
                 if r.get('gd_id') in gd_ids]
    if set_items:
        _apply_set_soldout(cur, h_id, s_id, shop_id, set_items)

    return {"categories": categories, "goods": goods, "set_items": set_items}


def _apply_set_soldout(cur, h_id: str, s_id: str, shop_id: str, set_items: list) -> None:
    """세트 구성품 품절 — 구성품이 품절이면 세트 안에서도 고를 수 없다 (2026-10-12 사용자 결정).

    구성품마다 sold_out / prep (true·false) 를 붙인다 — CubeStation 태블릿 세트 구성(tablet_order_db.apply_set_soldout)과 같은 이름.
      sold_out = 태블릿 상품 관리 상태 S(품절)  또는 품절상품 관리 P(품절)
      prep     = 태블릿 상품 관리 상태 P(준비중) 또는 품절상품 관리 W(준비중)   (품절이면 false)
    품절상품 관리(goods.gd_dp_spc_yn)는 POS 버튼용이지만 CubeStation 태블릿도 구성품에는 이 값을 쓴다.
    본 상품(goods[])에는 섞지 않는다 — 본 상품은 tablet.gd_status 만 본다.
    goods_tablet 조인은 이 함수에만 둔다 (fetch_spl_detail 은 세트상품 등록 화면과 공용이라 테이블 미생성 센터에서 깨지지 않게).
    """
    cur.execute("""
    SELECT g.gd_id,
        ISNULL(g.gd_dp_spc_yn, 'N') AS dp_spc,
        ISNULL(gt.gd_status, 'N')   AS t_status
    FROM goods g WITH(NOLOCK)
    LEFT OUTER JOIN goods_tablet gt WITH(NOLOCK)
        ON gt.h_id = g.h_id AND gt.s_id = g.s_id
       AND gt.shop_id = g.shop_id AND gt.gd_id = g.gd_id
    WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
      AND (g.gd_dp_spc_yn IN ('P', 'W') OR gt.gd_status IN ('S', 'P'))
    """, (h_id, s_id, shop_id))
    blocked = {str(r[0]).strip(): (r[1], r[2]) for r in cur.fetchall()}
    for it in set_items:
        dp_spc, t_status = blocked.get(str(it.get('gds_id') or '').strip(), ('N', 'N'))
        sold = dp_spc == 'P' or t_status == 'S'
        it['sold_out'] = sold
        it['prep'] = (not sold) and (dp_spc == 'W' or t_status == 'P')


def fetch_qr_goods_image_file(conn: pyodbc.Connection,
                              h_id: str, s_id: str, shop_id: str, gd_id: str) -> str:
    """상품 이미지의 FTP 파일명 ({h_id}/{shop_id}/ 아래). 상품이 없거나 이미지 미등록이면 ''.

    goods.gd_img_path 가 있으면 그 파일, 비어 있고 gd_img_file_no 만 있으면 sys_file_dtl.server_file_nm
    (상품 이미지 등록 화면 업로드가 둘 다 같은 서버 파일명으로 채운다 — goods_image_cret_db).
    매장은 호출자가 토큰으로 정한 값이라 다른 매장 상품은 찾지 못한다.
    """
    cur = conn.cursor()
    cur.execute("""
    SELECT g.gd_img_path, f.server_file_nm
    FROM goods g WITH(NOLOCK)
    LEFT OUTER JOIN sys_file_dtl f WITH(NOLOCK)
        ON f.file_dtl_no = g.gd_img_file_no
    WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ? AND g.gd_id = ?
    """, (h_id, s_id, shop_id, gd_id))
    row = cur.fetchone()
    if not row:
        return ''
    return (row[0] or '').strip() or (row[1] or '').strip()
