"""
태블릿 상품 관리 - DB 함수 (PC GoodsTabletCret.jsx · 모바일 GoodsTabletCretMobile.jsx 공용)
goods 테이블의 tablet_use_yn='Y'인 상품을 대상으로,
goods_tablet 테이블에 태블릿 전용 표시 옵션(상태/배지/태블릿명/순서/노출)을 관리.

저장 정책 (2026-10-12 사용자 결정):
  - 화면이 고친 칸만 저장한다 — 행마다 `_chg`(바뀐 컬럼 키 목록)에 든 컬럼만 INSERT/UPDATE.
    목록에 보이는 상품명·순서·단가·사용 같은 goods 값을 goods_tablet 에 복사하지 않는다
    (복사하면 나중에 상품 등록에서 바꿔도 태블릿·QR 에 옛 값이 남는다).
  - goods_tablet에 row가 있으면 UPDATE, 없으면 INSERT (MERGE). 안 고친 컬럼은 NULL → goods 값 사용 (override 모델)
  - 칸을 비우면 NULL 로 저장 → 다시 goods 값을 따른다 (태블릿명·배지·순서)
  cubeQR 메뉴 조회(shop_direct/qr_db)도 같은 테이블을 읽는다.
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


def fetch_goods_tablet_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                            shop_id: str, live_yn: str = ''):
    """태블릿 상품 목록 조회.
    goods.tablet_use_yn='Y'인 상품만 대상. goods_tablet override가 있으면 적용.
    live_yn: 'Y'=태블릿 노출만, 'N'=비노출만, ''=전체
    """
    sql = """
    SELECT
        g.h_id, g.s_id, g.shop_id, g.gd_id,
        g.gd_nm AS goods_nm,
        g.gdmr_id, gm.gdmr_nm,
        -- 분류 QR·태블릿 연동: 'N' 이면 cubeQR 메뉴에 안 나온다 (shop_direct/qr_db.fetch_qr_menu). 화면 안내용
        ISNULL(gm.tablet_use_yn, 'N') AS gdmr_tablet_use_yn,
        ISNULL(g.gd_uc, 0) AS gd_uc,
        ISNULL(gt.gdt_nm, '')                      AS gdt_nm,
        ISNULL(gt.badge, '')                       AS badge,
        ISNULL(gt.gd_status, 'N')                  AS gd_status,
        ISNULL(gt.sort_no, ISNULL(g.sort_no, 0))   AS sort_no,
        ISNULL(gt.live_yn, ISNULL(g.live_yn, 'Y')) AS live_yn,
        gt.mod_usrid, gt.mod_dt
    FROM goods g WITH(NOLOCK)
    LEFT OUTER JOIN goods_minor gm WITH(NOLOCK)
        ON g.h_id = gm.h_id AND g.s_id = gm.s_id
       AND g.shop_id = gm.shop_id AND g.gdmr_id = gm.gdmr_id
    LEFT OUTER JOIN goods_tablet gt WITH(NOLOCK)
        ON g.h_id = gt.h_id AND g.s_id = gt.s_id
       AND g.shop_id = gt.shop_id AND g.gd_id = gt.gd_id
    WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
      AND ISNULL(g.tablet_use_yn, 'N') = 'Y'
      AND ISNULL(g.live_yn, 'Y') = 'Y'
      AND CASE ?
            WHEN '' THEN 1
            WHEN ISNULL(gt.live_yn, ISNULL(g.live_yn, 'Y')) THEN 1
            ELSE 0
          END = 1
    ORDER BY ISNULL(gm.sort_no, 9999), gm.gdmr_nm,
             ISNULL(gt.sort_no, ISNULL(g.sort_no, 0)),
             ISNULL(NULLIF(gt.gdt_nm, ''), g.gd_nm)
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn or ''))
    return _rows_to_dicts(cur)


def _norm_text(v):
    return (str(v).strip() if v is not None else '') or None


def _norm_sort(v):
    if v is None or str(v).strip() == '':
        return None                      # 비우면 goods.sort_no 를 따른다
    try:
        return int(float(v))
    except (ValueError, TypeError):
        raise ValueError(f"순서는 숫자로 입력하세요: {v}")


# 화면이 저장할 수 있는 컬럼과 값 정리 — 컬럼명은 이 화이트리스트로만 SQL 에 들어간다
_SAVE_COLS = {
    'gdt_nm':    _norm_text,
    'badge':     _norm_text,
    'gd_status': lambda v: v if v in ('N', 'S', 'P', 'B') else 'N',
    'sort_no':   _norm_sort,
    'live_yn':   lambda v: 'N' if v == 'N' else 'Y',
}


def save_goods_tablet(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                      rows: list, username: str) -> dict:
    """태블릿 상품 옵션 저장 (MERGE upsert) — 행마다 `_chg` 에 든 컬럼만.
    rows: [{ gd_id, _chg: ['badge', ...], badge: ..., ... }]
    `_chg` 가 없는 행은 옛 화면(전체 컬럼을 보내던 버전)이라 저장하지 않고 오류로 돌려보낸다.
    """
    cur = conn.cursor()
    saved = 0

    for r in rows or []:
        gd_id = (str(r.get('gd_id') or '')).strip()
        if not gd_id:
            continue
        chg = r.get('_chg')
        if not isinstance(chg, list):
            raise ValueError("화면이 이전 버전입니다. 새로 고침한 뒤 다시 저장하세요.")
        cols = sorted({c for c in chg if c in _SAVE_COLS})
        if not cols:
            continue
        vals = [_SAVE_COLS[c](r.get(c)) for c in cols]

        set_sql = ", ".join(f"{c} = ?" for c in cols)
        merge_sql = f"""
        MERGE INTO goods_tablet WITH(HOLDLOCK) AS T
        USING (SELECT ? AS h_id, ? AS s_id, ? AS shop_id, ? AS gd_id) AS S
            ON T.h_id = S.h_id AND T.s_id = S.s_id
           AND T.shop_id = S.shop_id AND T.gd_id = S.gd_id
        WHEN MATCHED THEN
            UPDATE SET {set_sql}, mod_usrid = ?, mod_dt = GETDATE()
        WHEN NOT MATCHED THEN
            INSERT (h_id, s_id, shop_id, gd_id, {", ".join(cols)},
                    cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, {", ".join("?" for _ in cols)},
                    ?, GETDATE(), ?, GETDATE());
        """
        cur.execute(merge_sql,
            # USING 절
            h_id, s_id, shop_id, gd_id,
            # UPDATE 바인드
            *vals, username,
            # INSERT 바인드
            h_id, s_id, shop_id, gd_id,
            *vals, username, username,
        )
        saved += 1

    conn.commit()
    return {"saved": saved}
