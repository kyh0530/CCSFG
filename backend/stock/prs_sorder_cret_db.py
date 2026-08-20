"""
prs_sorder_cret_db.py - 매장 입고 등록
- SORDER (Header) + SO_GOODS (Detail) CRUD
- 재고 반영: stock_book + goods.stk_qty (f_stock_sorder 로직)
"""

from decimal import Decimal
from datetime import datetime


def _row_to_dict(cur, rows_or_one, single=False):
    """커서 결과 → dict 변환"""
    columns = [desc[0] for desc in cur.description]
    def convert(row):
        d = {}
        for i, val in enumerate(row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            d[columns[i]] = val
        return d
    if single:
        return convert(rows_or_one) if rows_or_one else None
    return [convert(r) for r in rows_or_one]


def fetch_sorder_header_list(conn, h_id, s_id, shop_id, so_dt):
    """입고 헤더 목록 (날짜별) + so_goods 기준 품목수/수량 집계 (live_yn='Y'만)"""
    cur = conn.cursor()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)
    cur.execute("""
        SELECT s.so_no, s.so_dt, s.so_st,
               ISNULL(s.so_amt, 0) as so_amt,
               ISNULL(s.so_vos_amt, 0) as so_vos_amt,
               ISNULL(s.so_tax_amt, 0) as so_tax_amt,
               ISNULL(s.so_taxf_amt, 0) as so_taxf_amt,
               ISNULL(s.so_real_amt, 0) as so_real_amt,
               ISNULL(s.memo, '') as memo,
               s.cret_dt,
               ISNULL(g.gd_cnt, 0) as gd_cnt,
               ISNULL(g.total_qty, 0) as total_qty
        FROM sorder s WITH(NOLOCK)
        OUTER APPLY (
            SELECT COUNT(*) as gd_cnt,
                   SUM(ISNULL(sog_si_qty, 0)) as total_qty
            FROM so_goods WITH(NOLOCK)
            WHERE h_id = s.h_id AND s_id = s.s_id AND shop_id = s.shop_id
              AND so_dt = s.so_dt AND so_no = s.so_no AND live_yn = 'Y'
        ) g
        WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ? AND s.so_dt = ?
          AND ISNULL(s.live_yn, 'Y') = 'Y'
        ORDER BY s.so_no
    """, (h_id, s_id, shop_id, so_dt_str))
    return _row_to_dict(cur, cur.fetchall())


def fetch_sorder_month_summary(conn, h_id, s_id, shop_id, first_day, next_first):
    """월별 입고 요약 — 입고일별 **입고장 수만** (live_yn='Y').

    CDPos 매입등록(PRS_CRET) 입고일 달력의 날짜 배지용 — 그날 입고장이 몇 건인지 표시한다.
    [first_day, next_first) 반개구간(월 시작 ~ 다음 달 1일)이라 월말 경계가 안전하다.

    성능 메모: 예전엔 품목수·수량까지 `OUTER APPLY` 로 뽑았는데, 배지가 쓰는 값은 `so_cnt`
    하나뿐이라 입고장 건수만큼 `so_goods` 를 반복 조회하는 순수 낭비였다(달력 표시 지연 원인).
    `sorder` 단일 테이블 GROUP BY 로 축소. 품목수·수량이 다시 필요해지면 그때
    `so_goods` 를 **한 번에** 조인해 집계할 것(APPLY 반복 금지).
    `live_yn` 조건도 `ISNULL(...)='Y'` → SARGable 형태로 바꿔 인덱스를 탈 수 있게 했다.
    """
    cur = conn.cursor()
    fd = first_day.isoformat() if hasattr(first_day, 'isoformat') else str(first_day)
    nd = next_first.isoformat() if hasattr(next_first, 'isoformat') else str(next_first)
    cur.execute("""
        SELECT CONVERT(varchar(10), s.so_dt, 120) as so_dt,
               COUNT(*) as so_cnt
        FROM sorder s WITH(NOLOCK)
        WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ?
          AND s.so_dt >= ? AND s.so_dt < ?
          AND (s.live_yn = 'Y' OR s.live_yn IS NULL)
        GROUP BY s.so_dt
        ORDER BY s.so_dt
    """, (h_id, s_id, shop_id, fd, nd))
    return _row_to_dict(cur, cur.fetchall())


def fetch_sorder_detail_list(conn, h_id, s_id, shop_id, so_dt, so_no):
    """입고 상세 목록"""
    cur = conn.cursor()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)
    cur.execute("""
        SELECT sg.sog_no, sg.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') as gd_barcode,
               g.unit_id, ISNULL(sg.sog_tax_st, g.gd_tax_st) as gd_tax_st,
               ISNULL(g.gd_uc, 0) as gd_uc,
               ISNULL(g.stk_qty, 0) as stk_qty,
               sg.sog_qty, sg.sog_uc, sg.sog_amt,
               ISNULL(sg.sog_si_qty, 0) as sog_si_qty,
               ISNULL(sg.sog_vos_amt, 0) as sog_vos_amt,
               ISNULL(sg.sog_tax_amt, 0) as sog_tax_amt,
               ISNULL(sg.sog_taxf_amt, 0) as sog_taxf_amt,
               ISNULL(sg.memo, '') as memo,
               sg.cret_dt
        FROM so_goods sg WITH(NOLOCK)
        JOIN goods g WITH(NOLOCK) ON sg.h_id = g.h_id AND sg.s_id = g.s_id
            AND sg.shop_id = g.shop_id AND sg.gd_id = g.gd_id
        WHERE sg.h_id = ? AND sg.s_id = ? AND sg.shop_id = ?
            AND sg.so_dt = ? AND sg.so_no = ? AND sg.live_yn = 'Y'
        ORDER BY sg.sog_no DESC
    """, (h_id, s_id, shop_id, so_dt_str, so_no))
    return _row_to_dict(cur, cur.fetchall())


def fetch_goods_for_sorder_by_barcode(conn, h_id, s_id, shop_id, gd_barcode):
    """바코드로 입고용 상품 1건 조회 (없으면 None).

    추가 컬럼 (입고 의사결정에 필요한 정보):
      gd_safety_stk_qty — 안전재고 수량 (goods 컬럼)
      last_sorder_dt    — 최종 입고일 (so_goods MAX, live_yn='Y')
      last_sorder_qty   — 최종 입고수량 (해당 일자/번호 sog_qty)
      last_sale_dt      — 마지막 판매일자 (bsn_gd MAX, 정상 거래만)
      week_sale_qty     — 최근 7일 판매수량 합계

    인덱스 가정:
      goods PK(h_id,s_id,shop_id,gd_id)
      so_goods 인덱스(h_id,s_id,shop_id,gd_id,so_dt)
      bsn_gd  인덱스(h_id,s_id,shop_id,gd_id,bsn_dt)
    인덱스 미존재 시 단일 상품 조회라 영향 미미. 단 bsn_gd 가 거대 테이블이면
    인덱스 점검 권장.
    """
    if not (gd_barcode or '').strip():
        return None
    cur = conn.cursor()
    cur.execute("""
        /* 비교 강건성:
           bsn_dt 가 CHAR(8) 'YYYYMMDD' 또는 DATETIME 둘 다 들어올 수 있어
           CONVERT(CHAR(8), bsn_dt, 112) 로 정규화 후 비교한다.
           매장 1개·상품 1개 단위 시킹이라 인덱스 시크 후 소량 행만 평가됨. */
        SELECT TOP 1
               g.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') as gd_barcode,
               g.unit_id, ISNULL(g.gd_unit_std_nm, g.unit_id) as unit_nm,
               ISNULL(g.stk_qty, 0) as stk_qty,
               ISNULL(g.gd_safety_stk_qty, 0) as gd_safety_stk_qty,
               /* 입고단가 — gd_sorder_uc 가 0/NULL 이면 매입가(gd_prs_uc) 로 fallback.
                  무인매장은 매입가=입고가가 같은 것이 일반적이라
                  과거에 gd_sorder_uc 미설정으로 등록된 상품도 정상 입고금액 표시. */
               ISNULL(NULLIF(ISNULL(g.gd_sorder_uc, 0), 0), ISNULL(g.gd_prs_uc, 0)) as gd_sorder_uc,
               ISNULL(g.gd_uc, 0) as gd_uc,
               ISNULL(g.gd_tax_st, 'V') as gd_tax_st,
               ISNULL(g.stk_st, 'N') as stk_st,
               last_so.so_dt              AS last_sorder_dt,
               ISNULL(last_so.sog_qty, 0) AS last_sorder_qty,
               (SELECT MAX(CONVERT(CHAR(8), bg.bsn_dt, 112))
                  FROM bsn_gd bg WITH(NOLOCK)
                 WHERE bg.h_id    = g.h_id
                   AND bg.s_id    = g.s_id
                   AND bg.shop_id = g.shop_id
                   AND bg.gd_id   = g.gd_id
                   AND ISNULL(bg.live_yn, 'Y') = 'Y') AS last_sale_dt,
               (SELECT ISNULL(SUM(bg.bg_qty), 0)
                  FROM bsn_gd bg WITH(NOLOCK)
                 WHERE bg.h_id    = g.h_id
                   AND bg.s_id    = g.s_id
                   AND bg.shop_id = g.shop_id
                   AND bg.gd_id   = g.gd_id
                   AND ISNULL(bg.live_yn, 'Y') = 'Y'
                   AND CONVERT(CHAR(8), bg.bsn_dt, 112) >=
                       CONVERT(CHAR(8), DATEADD(DAY, -6, GETDATE()), 112)
               ) AS week_sale_qty,
               (SELECT ISNULL(SUM(bg.bg_qty), 0)
                  FROM bsn_gd bg WITH(NOLOCK)
                 WHERE bg.h_id    = g.h_id
                   AND bg.s_id    = g.s_id
                   AND bg.shop_id = g.shop_id
                   AND bg.gd_id   = g.gd_id
                   AND ISNULL(bg.live_yn, 'Y') = 'Y'
                   AND CONVERT(CHAR(8), bg.bsn_dt, 112) >=
                       CONVERT(CHAR(8), DATEADD(DAY, -29, GETDATE()), 112)
               ) AS month_sale_qty
          FROM goods g WITH(NOLOCK)
          OUTER APPLY (
                SELECT TOP 1 so.so_dt, so.sog_qty
                  FROM so_goods so WITH(NOLOCK)
                 WHERE so.h_id    = g.h_id
                   AND so.s_id    = g.s_id
                   AND so.shop_id = g.shop_id
                   AND so.gd_id   = g.gd_id
                   AND ISNULL(so.live_yn, 'Y') = 'Y'
                 ORDER BY so.so_dt DESC, so.sog_no DESC
          ) last_so
         WHERE g.h_id    = ?
           AND g.s_id    = ?
           AND g.shop_id = ?
           AND g.gd_barcode IS NOT NULL
           AND g.gd_barcode <> ''
           AND g.gd_barcode = ?
           AND g.live_yn = 'Y'
    """, (h_id, s_id, shop_id, gd_barcode.strip()))
    return _row_to_dict(cur, cur.fetchone(), single=True)


def fetch_goods_for_sorder(conn, h_id, s_id, shop_id):
    """입고용 상품 목록 (재고관리 대상 포함 전체)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT gd_id, gd_nm, ISNULL(gd_barcode, '') as gd_barcode,
               unit_id, ISNULL(gd_unit_std_nm, unit_id) as unit_nm,
               ISNULL(stk_qty, 0) as stk_qty,
               ISNULL(gd_sorder_uc, 0) as gd_sorder_uc,
               ISNULL(gd_uc, 0) as gd_uc,
               ISNULL(gd_tax_st, 'V') as gd_tax_st,
               ISNULL(stk_st, 'N') as stk_st
        FROM goods WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND live_yn = 'Y'
          AND isnull(gd_sorder_yn , '') = 'Y'
        ORDER BY gd_id
    """, (h_id, s_id, shop_id))
    return _row_to_dict(cur, cur.fetchall())


def fetch_sorder_day_goods_qty(conn, h_id, s_id, shop_id, so_dt):
    """그 영업일 gd별 입고수량 절대합계 (live sorder + live so_goods).

    매장 로컬 POS(cubestation cdpos MariaDB) 재고 일자원장 반영용.
    같은 날 여러 입고장(so_no)에 걸친 동일 상품도 합산 → gd당 그날 입고 총량.
    반환: [{gd_id, prs_qty}]  (SUM(sog_si_qty)).
    """
    cur = conn.cursor()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)
    cur.execute("""
        SELECT sg.gd_id AS gd_id,
               ISNULL(SUM(ISNULL(sg.sog_si_qty, 0)), 0) AS prs_qty
        FROM so_goods sg WITH(NOLOCK)
        JOIN sorder s WITH(NOLOCK)
          ON s.h_id = sg.h_id AND s.s_id = sg.s_id AND s.shop_id = sg.shop_id
             AND s.so_dt = sg.so_dt AND s.so_no = sg.so_no
        WHERE sg.h_id = ? AND sg.s_id = ? AND sg.shop_id = ? AND sg.so_dt = ?
          AND sg.live_yn = 'Y' AND ISNULL(s.live_yn, 'Y') = 'Y'
        GROUP BY sg.gd_id
    """, (h_id, s_id, shop_id, so_dt_str))
    return _row_to_dict(cur, cur.fetchall())


def create_sorder_header(conn, h_id, s_id, shop_id, so_dt, username):
    """입고 헤더 신규 생성"""
    cur = conn.cursor()
    now = datetime.now()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)

    # SO_NO 채번
    cur.execute("""
        SELECT ISNULL(MAX(so_no), 0) + 1
        FROM sorder WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND so_dt = ?
    """, (h_id, s_id, shop_id, so_dt_str))
    so_no = cur.fetchone()[0]

    cur.execute("""
        INSERT INTO sorder (h_id, s_id, shop_id, so_dt, so_no, so_st, so_amt,
            cret_usrid, cret_dt, live_yn)
        VALUES (?, ?, ?, ?, ?, 'I', 0, ?, ?, 'Y')
    """, (h_id, s_id, shop_id, so_dt_str, so_no, username, now))
    conn.commit()

    return {"code": 0, "so_no": so_no, "so_dt": so_dt_str}


def check_existing_sorder(conn, h_id, s_id, shop_id, so_dt):
    """동일 날짜 기존 입고 존재 확인"""
    cur = conn.cursor()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)
    cur.execute("""
        SELECT so_no FROM sorder WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND so_dt = ?
          AND ISNULL(live_yn, 'Y') = 'Y'
    """, (h_id, s_id, shop_id, so_dt_str))
    rows = cur.fetchall()
    return [r[0] for r in rows]


def save_sorder_detail(conn, h_id, s_id, shop_id, so_dt, so_no, detail_list, username, memo=''):
    """입고 상세 저장 (DELETE + INSERT)"""
    cur = conn.cursor()
    now = datetime.now()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)

    # 기존 sog_no 목록 조회
    cur.execute("""
        SELECT sog_no, gd_id FROM so_goods WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND so_dt = ? AND so_no = ?
    """, (h_id, s_id, shop_id, so_dt_str, so_no))
    existing_map = {row[1]: row[0] for row in cur.fetchall()}  # gd_id → sog_no



    # UPDATE 또는 INSERT
    next_sog_no = max(existing_map.values()) + 1 if existing_map else 1
    for item in detail_list:
        gd_id = str(item.get('gd_id', '')).strip()
        sog_qty = float(item.get('sog_qty', 0) or 0)
        sog_uc = float(item.get('sog_uc', 0) or 0)
        sog_si_qty = float(item.get('sog_si_qty', 0) or sog_qty)
        sog_amt = sog_qty * sog_uc
        gd_tax_st = str(item.get('gd_tax_st', 'V')).strip() or 'V'
        # 상품(라인)별 메모 — 헤더 메모(파라미터 memo)와 별개 변수로 유지.
        # (과거 동일 변수명 사용 시 헤더 sorder.memo 가 마지막 라인 메모로 덮이던 버그)
        line_memo = str(item.get('memo', '') or '')
        live_yn = str(item.get('live_yn', 'Y') or 'Y').strip().upper()
        if live_yn not in ('Y', 'N'):
            live_yn = 'Y'

        if not gd_id:
            continue

        # 신규(DB에 없음) + live_yn='N' → 저장 스킵 (추가 후 바로 삭제한 경우)
        if live_yn == 'N' and gd_id not in existing_map:
            continue

        # VAT 계산
        sog_vos_amt = 0
        sog_tax_amt = 0
        sog_taxf_amt = 0
        if gd_tax_st == 'V':
            sog_vos_amt = round(sog_amt / 1.1)
            sog_tax_amt = round(sog_amt - sog_amt / 1.1)
        elif gd_tax_st == 'N':
            sog_vos_amt = sog_amt
        elif gd_tax_st == 'F':
            sog_taxf_amt = sog_amt
        elif gd_tax_st == 'Y':
            sog_vos_amt = sog_amt
            sog_tax_amt = round(sog_amt * 0.1)
        else:
            sog_vos_amt = sog_amt
        sog_real_amt = sog_vos_amt + sog_tax_amt + sog_taxf_amt

        if gd_id in existing_map:
            # UPDATE 기존 행 (live_yn='N'이면 soft delete)
            cur.execute("""
                UPDATE so_goods SET
                    sog_qty = ?, sog_si_qty = ?, sog_uc = ?, sog_amt = ?,
                    sog_vos_amt = ?, sog_tax_amt = ?, sog_taxf_amt = ?, sog_real_amt = ?,
                    sog_tax_st = ?, memo = ?, live_yn = ?, mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND so_dt = ? AND so_no = ? AND sog_no = ?
            """, (sog_qty, sog_si_qty, sog_uc, sog_amt,
                  sog_vos_amt, sog_tax_amt, sog_taxf_amt, sog_real_amt,
                  gd_tax_st, line_memo, live_yn, username, now,
                  h_id, s_id, shop_id, so_dt_str, so_no, existing_map[gd_id]))
            continue

        # INSERT 신규 행 (live_yn='N'은 위에서 이미 스킵됨)
        sog_no = next_sog_no
        next_sog_no += 1
        cur.execute("""
            INSERT INTO so_goods (
                h_id, s_id, shop_id, so_dt, so_no, sog_no,
                gd_id, sog_qty, sog_si_qty, sog_uc, sog_amt,
                sog_vos_amt, sog_tax_amt, sog_taxf_amt, sog_real_amt,
                sog_ccl_amt, sog_pcost,
                sog_tax_st, sog_jc_st, trd_id, memo,
                cret_usrid, cret_dt, live_yn
            )
            VALUES (?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    0, 0,
                    ?, '9', '', ?,
                    ?, ?, 'Y')
        """, (h_id, s_id, shop_id, so_dt_str, so_no, sog_no,
              gd_id, sog_qty, sog_si_qty, sog_uc, sog_amt,
              sog_vos_amt, sog_tax_amt, sog_taxf_amt, sog_real_amt,
              gd_tax_st, line_memo,
              username, now))

    # sorder 합계 갱신
    pk = (h_id, s_id, shop_id, so_dt_str, so_no)
    cur.execute("""
        UPDATE sorder SET
            so_amt = (SELECT ISNULL(SUM(sog_amt), 0) FROM so_goods WITH(NOLOCK)
                      WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_vos_amt = (SELECT ISNULL(SUM(sog_vos_amt), 0) FROM so_goods WITH(NOLOCK)
                         WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_tax_amt = (SELECT ISNULL(SUM(sog_tax_amt), 0) FROM so_goods WITH(NOLOCK)
                         WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_taxf_amt = (SELECT ISNULL(SUM(sog_taxf_amt), 0) FROM so_goods WITH(NOLOCK)
                          WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_real_amt = (SELECT ISNULL(SUM(sog_real_amt), 0) FROM so_goods WITH(NOLOCK)
                          WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            memo = ?, mod_usrid = ?, mod_dt = ?
        WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=?
    """, (*pk, *pk, *pk, *pk, *pk, memo, username, now, *pk))

    conn.commit()
    return {"code": 0, "message": "저장 완료"}


def apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt, username):
    """
    재고 반영 (f_stock_sorder 로직)
    so_goods 기준으로 stock_book + goods.stk_qty 갱신
    """
    cur = conn.cursor()
    now = datetime.now()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)

    # 1단계: 기존 stock_book의 stk_prs_qty를 검증 대상으로 마킹
    cur.execute("""
        UPDATE stock_book SET stk_vrf_yn = 'Y'
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND stk_prs_qty <> 0
    """, (h_id, s_id, shop_id, so_dt_str))

    # 2단계: 당일 입고 상품별 합산 (재고관리 대상만)
    cur.execute("""
        SELECT sg.gd_id, g.unit_id,
               ISNULL(SUM(CASE WHEN sg.live_yn = 'N' THEN 0 ELSE sg.sog_qty END), 0) as qty
        FROM so_goods sg WITH(NOLOCK)
        JOIN goods g WITH(NOLOCK) ON sg.h_id = g.h_id AND sg.s_id = g.s_id
            AND sg.shop_id = g.shop_id AND sg.gd_id = g.gd_id
        WHERE sg.h_id = ? AND sg.s_id = ? AND sg.shop_id = ? AND sg.so_dt = ?
          AND g.stk_st IN ('Y', 'P')
        GROUP BY sg.gd_id, g.unit_id
    """, (h_id, s_id, shop_id, so_dt_str))

    stock_items = []
    cols = [desc[0] for desc in cur.description]
    for row in cur.fetchall():
        stock_items.append({cols[i]: row[i] for i in range(len(cols))})

    for item in stock_items:
        gd_id = item['gd_id']
        unit_id = item['unit_id']
        stk_so_qty = round(float(item['qty'] or 0), 2)

        # 전일 stock_book 날짜
        cur.execute("""
            SELECT MAX(stk_dt) FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
        """, (h_id, s_id, shop_id, gd_id, so_dt_str))
        bf_row = cur.fetchone()
        gd_bf_stk_dt = bf_row[0] if bf_row and bf_row[0] else None

        # 당일 stock_book 존재 확인 + 기존 stk_prs_qty
        cur.execute("""
            SELECT ISNULL(stk_prs_qty, 0) FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
        """, (h_id, s_id, shop_id, so_dt_str, gd_id))
        existing = cur.fetchone()

        if existing:
            # 당일 행 존재 → UPDATE
            pre_stk_so_qty = round(float(existing[0] or 0), 2)
            stk_diff = stk_so_qty - pre_stk_so_qty

            cur.execute("""
                UPDATE stock_book SET
                    stk_prs_qty = ?, stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_apl_dt = ?, stk_vrf_yn = 'N', stk_bf_dt = ?,
                    mod_dt = GETDATE(), mod_usrid = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (stk_so_qty, stk_diff, now, gd_bf_stk_dt,
                  username, h_id, s_id, shop_id, so_dt_str, gd_id))
        else:
            # 당일 행 없음 → INSERT
            stk_diff = stk_so_qty

            # 전일 재고
            stk_bf_qty = 0
            if gd_bf_stk_dt:
                cur.execute("""
                    SELECT ISNULL(stk_qty, 0) FROM stock_book WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (h_id, s_id, shop_id, gd_bf_stk_dt, gd_id))
                bf_qty_row = cur.fetchone()
                stk_bf_qty = round(float(bf_qty_row[0] or 0), 2) if bf_qty_row else 0

            bf_dt_str = gd_bf_stk_dt.isoformat() if hasattr(gd_bf_stk_dt, 'isoformat') else '2015-01-01' if not gd_bf_stk_dt else str(gd_bf_stk_dt)

            cur.execute("""
                INSERT INTO stock_book (
                    h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                    stk_bsn_qty, stk_stkae_qty, stk_pdt_qty, stk_move_out_qty,
                    stk_calc_qty, stk_bsn_bs_qty, stk_bsn_bs_sub_qty,
                    stk_etc_qty, stk_rst_qty, stk_mtr_qty,
                    stk_bf_qty, stk_bf_dt, stk_qty, stk_apl_dt,
                    stk_live_vrf_qty, memo, cret_usrid, cret_dt,
                    stk_vrf_yn, stk_move_in_qty, stk_prs_qty, live_yn
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    0, 0, 0, 0, 0, 0, 0,
                    0, 0, 0,
                    ?, ?, ?, ?,
                    0, 'stk_so_cret', ?, GETDATE(),
                    'N', 0, ?, 'Y'
                )
            """, (h_id, s_id, shop_id, so_dt_str, gd_id, unit_id,
                  stk_bf_qty, bf_dt_str,
                  round(stk_bf_qty + stk_diff, 2), now,
                  username, stk_so_qty))

        # goods.stk_qty 갱신
        cur.execute("""
            UPDATE goods SET stk_qty = ISNULL(stk_qty, 0) + ?, stk_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
        """, (stk_diff, now, h_id, s_id, shop_id, gd_id))

        # 미래 stock_book 보정
        cur.execute("""
            UPDATE stock_book SET
                stk_qty = ISNULL(stk_qty, 0) + ?,
                stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
        """, (stk_diff, stk_diff, h_id, s_id, shop_id, so_dt_str, gd_id))

    # 3단계: 삭제된 항목 처리 (stk_vrf_yn='Y'인데 위에서 처리 안 된 것)
    cur.execute("""
        SELECT gd_id, unit_id, stk_prs_qty FROM stock_book WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ?
          AND stk_prs_qty <> 0 AND stk_vrf_yn = 'Y'
    """, (h_id, s_id, shop_id, so_dt_str))

    del_items = []
    for row in cur.fetchall():
        del_items.append({'gd_id': row[0], 'unit_id': row[1], 'stk_prs_qty': round(float(row[2] or 0), 2)})

    for item in del_items:
        gd_id = item['gd_id']
        old_qty = item['stk_prs_qty']

        # stock_book에서 기존 수량 제거
        cur.execute("""
            UPDATE stock_book SET
                stk_prs_qty = 0, stk_qty = ISNULL(stk_qty, 0) - ?,
                stk_apl_dt = ?, stk_vrf_yn = 'N',
                mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
        """, (old_qty, now, username, h_id, s_id, shop_id, so_dt_str, gd_id))

        # goods.stk_qty 차감
        cur.execute("""
            UPDATE goods SET stk_qty = ISNULL(stk_qty, 0) - ?, stk_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
        """, (old_qty, now, h_id, s_id, shop_id, gd_id))

        # 미래 stock_book 보정
        cur.execute("""
            UPDATE stock_book SET
                stk_qty = ISNULL(stk_qty, 0) - ?,
                stk_bf_qty = ISNULL(stk_bf_qty, 0) - ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
        """, (old_qty, old_qty, h_id, s_id, shop_id, so_dt_str, gd_id))

    conn.commit()
    return 0


def cancel_sorder_detail(conn, h_id, s_id, shop_id, so_dt, so_no, sog_no, username):
    """입고 상세 1건 취소 (soft delete) + 헤더 합계 재계산

    - 해당 sog_no의 live_yn을 'N'으로 변경
    - so_goods 기준으로 sorder 합계 재계산 (live_yn='Y'만)
    - 재고 반영은 호출자가 apply_stock_sorder로 이어서 수행
      (apply_stock_sorder는 CASE WHEN sg.live_yn='N' THEN 0 로 집계하여
       취소된 수량을 재고에서 역반영함)
    """
    cur = conn.cursor()
    now = datetime.now()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)

    cur.execute("""
        UPDATE so_goods SET live_yn = 'N', mod_dt = ?, mod_usrid = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND so_dt = ? AND so_no = ? AND sog_no = ?
    """, (now, username, h_id, s_id, shop_id, so_dt_str, so_no, sog_no))

    # sorder 합계 갱신 (live_yn='Y' 행만)
    pk = (h_id, s_id, shop_id, so_dt_str, so_no)
    cur.execute("""
        UPDATE sorder SET
            so_amt = (SELECT ISNULL(SUM(sog_amt), 0) FROM so_goods WITH(NOLOCK)
                      WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_vos_amt = (SELECT ISNULL(SUM(sog_vos_amt), 0) FROM so_goods WITH(NOLOCK)
                         WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_tax_amt = (SELECT ISNULL(SUM(sog_tax_amt), 0) FROM so_goods WITH(NOLOCK)
                         WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_taxf_amt = (SELECT ISNULL(SUM(sog_taxf_amt), 0) FROM so_goods WITH(NOLOCK)
                          WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            so_real_amt = (SELECT ISNULL(SUM(sog_real_amt), 0) FROM so_goods WITH(NOLOCK)
                          WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=? AND live_yn='Y'),
            mod_usrid = ?, mod_dt = ?
        WHERE h_id=? AND s_id=? AND shop_id=? AND so_dt=? AND so_no=?
    """, (*pk, *pk, *pk, *pk, *pk, username, now, *pk))

    conn.commit()
    return {"code": 0, "message": "취소 완료"}


def delete_sorder(conn, h_id, s_id, shop_id, so_dt, so_no, username):
    """입고 삭제 (soft delete)"""
    cur = conn.cursor()
    now = datetime.now()
    so_dt_str = so_dt.isoformat() if hasattr(so_dt, 'isoformat') else str(so_dt)

    cur.execute("""
        UPDATE sorder SET live_yn = 'N', mod_dt = ?, mod_usrid = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND so_dt = ? AND so_no = ?
    """, (now, username, h_id, s_id, shop_id, so_dt_str, so_no))

    cur.execute("""
        UPDATE so_goods SET live_yn = 'N', mod_dt = ?, mod_usrid = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND so_dt = ? AND so_no = ?
    """, (now, username, h_id, s_id, shop_id, so_dt_str, so_no))

    conn.commit()
    return {"code": 0, "message": "삭제 완료"}


# ─── 입고 즐겨찾기 (so_goods_bookmark) ──────────────────────────
# PB w_new_sorder_odr_cret / w_new_so_goods_bookmark2 이식.
#   sogb_st='O' 즐겨찾기 구분자, 그룹=sogb_main_no, 순번=sogb_no(매장별),
#   정렬=sort_no. cdpos 는 무인/카운터라 거래처(trd_id) 없이 gd_id 만으로 관리(trd_id='').

def fetch_sorder_bookmark_list(conn, h_id, s_id, shop_id):
    """입고 즐겨찾기 목록 (goods 조인, sogb_st='O').

    정렬: sogb_main_no, sort_no, gd_nm (PB dataobject sort 동일).
    입고단가(sog_uc)는 gd_sorder_uc→gd_prs_uc fallback (goods-by-barcode 와 동일 규칙).
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT sb.sogb_main_no, sb.sogb_no,
               ISNULL(sb.sort_no, 0) as sort_no,
               sb.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') as gd_barcode,
               ISNULL(g.gd_unit_std_nm, g.unit_id) as unit_nm,
               ISNULL(NULLIF(ISNULL(g.gd_sorder_uc, 0), 0), ISNULL(g.gd_prs_uc, 0)) as gd_sorder_uc,
               ISNULL(g.gd_uc, 0) as gd_uc,
               ISNULL(g.gd_tax_st, 'V') as gd_tax_st,
               ISNULL(g.stk_qty, 0) as stk_qty,
               ISNULL(g.gd_safety_stk_qty, 0) as gd_safety_stk_qty,
               ISNULL(sb.memo, '') as memo
        FROM so_goods_bookmark sb WITH(NOLOCK)
        JOIN goods g WITH(NOLOCK) ON sb.h_id = g.h_id AND sb.s_id = g.s_id
            AND sb.shop_id = g.shop_id AND sb.gd_id = g.gd_id
        WHERE sb.h_id = ? AND sb.s_id = ? AND sb.shop_id = ?
          AND ISNULL(sb.sogb_st, 'O') = 'O'
          AND g.live_yn = 'Y'
        ORDER BY sb.sogb_main_no, ISNULL(sb.sort_no, 0), g.gd_nm
    """, (h_id, s_id, shop_id))
    return _row_to_dict(cur, cur.fetchall())


def add_sorder_bookmark(conn, h_id, s_id, shop_id, gd_id, sogb_main_no, username, trd_id=''):
    """즐겨찾기 1건 등록. 이미 있으면 code=1(중복) 반환.

    PB: 중복확인(trd_id+gd_id) → sogb_no=max+1(매장별) → INSERT sogb_st='O'.
    cdpos 확장: sort_no=max+10(그룹 내 append) 지정.
    """
    cur = conn.cursor()
    now = datetime.now()
    gd_id = str(gd_id or '').strip()
    trd_id = str(trd_id or '')
    main_no = int(sogb_main_no or 1)
    if not gd_id:
        return {"code": 2, "message": "gd_id 없음"}

    # 중복 확인 (trd_id + gd_id)
    cur.execute("""
        SELECT sogb_no FROM so_goods_bookmark WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND trd_id = ? AND gd_id = ?
    """, (h_id, s_id, shop_id, trd_id, gd_id))
    if cur.fetchone():
        return {"code": 1, "message": "이미 즐겨찾기에 등록된 상품입니다."}

    # sogb_no 채번 (매장별 max+1)
    cur.execute("""
        SELECT ISNULL(MAX(sogb_no), 0) + 1 FROM so_goods_bookmark WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, (h_id, s_id, shop_id))
    sogb_no = cur.fetchone()[0]

    # sort_no (그룹 내 append)
    cur.execute("""
        SELECT ISNULL(MAX(sort_no), 0) + 10 FROM so_goods_bookmark WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND sogb_main_no = ?
    """, (h_id, s_id, shop_id, main_no))
    sort_no = cur.fetchone()[0]

    cur.execute("""
        INSERT INTO so_goods_bookmark(
            h_id, s_id, shop_id, sogb_main_no, trd_id, gd_id, tg_no,
            sogb_no, sort_no, live_yn, cret_usrid, cret_dt, sogb_st)
        VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, 'Y', ?, ?, 'O')
    """, (h_id, s_id, shop_id, main_no, trd_id, gd_id,
          sogb_no, sort_no, username, now))
    conn.commit()
    return {"code": 0, "sogb_no": sogb_no, "sogb_main_no": main_no, "message": "등록 완료"}


def remove_sorder_bookmark(conn, h_id, s_id, shop_id, sogb_main_no, sogb_no):
    """즐겨찾기 1건 삭제 (PB 와 동일 하드 DELETE)."""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM so_goods_bookmark
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND sogb_main_no = ? AND sogb_no = ?
    """, (h_id, s_id, shop_id, int(sogb_main_no), int(sogb_no)))
    conn.commit()
    return {"code": 0, "message": "삭제 완료"}


def remove_sorder_bookmark_by_gd(conn, h_id, s_id, shop_id, gd_id, trd_id=''):
    """상품(gd_id) 기준 즐겨찾기 해제 — ★토글 OFF 용."""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM so_goods_bookmark
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND trd_id = ? AND gd_id = ?
    """, (h_id, s_id, shop_id, str(trd_id or ''), str(gd_id or '').strip()))
    conn.commit()
    return {"code": 0, "message": "해제 완료"}


def reorder_sorder_bookmark(conn, h_id, s_id, shop_id, items, username):
    """즐겨찾기 정렬 일괄 저장. items=[{sogb_main_no, sogb_no, sort_no}].

    PB dragdrop: sort_no = 행*10 재부여 → dw_1.Update(). cdpos 는 위/아래 버튼으로
    재정렬한 그룹 전체를 sort_no 10,20,30… 으로 보내 UPDATE.
    """
    cur = conn.cursor()
    now = datetime.now()
    for it in (items or []):
        try:
            main_no = int(it.get('sogb_main_no'))
            sogb_no = int(it.get('sogb_no'))
            sort_no = int(it.get('sort_no'))
        except (TypeError, ValueError):
            continue
        cur.execute("""
            UPDATE so_goods_bookmark SET sort_no = ?, mod_usrid = ?, mod_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
              AND sogb_main_no = ? AND sogb_no = ?
        """, (sort_no, username, now, h_id, s_id, shop_id, main_no, sogb_no))
    conn.commit()
    return {"code": 0, "message": "정렬 저장 완료"}
