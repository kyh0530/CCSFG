"""
고객 분류 등록 - DB 함수
PB d_customer_minor_cret 변환 / customer_minor 테이블 CRUD

특징:
  - PK = (h_id, s_id, csmr_id)  ※ shop_id 는 키가 아님 (신규행은 항상 'ALL')
  - 자동 채번: 'C' + 5자리, MAX 는 h_id 범위 (PB ue_dw_validation 과 동일)
  - 조회는 h_id, s_id, live_yn 으로만 (shop_id 필터 없음 = 브랜드 전체)
  - csmr_bs_id(기본회원분류) 드롭다운: customer_minor 자기참조 (shop_id='ALL', live_yn='Y')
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


# ────────────────── 숫자 변환 헬퍼 ──────────────────

def _dec(v, default=0.0):
    """적립율 등 소수 컬럼 → float (그리드에서 문자열로 올 수 있음)"""
    if v is None or v == '':
        return default
    try:
        return float(v)
    except (ValueError, TypeError):
        return default


def _int(v, default=0):
    """순번·포인트·금액 등 정수 컬럼 → int"""
    if v is None or v == '':
        return default
    try:
        return int(float(v))
    except (ValueError, TypeError):
        return default


# ────────────────── 조회 ──────────────────

def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, live_yn: str):
    """고객 분류 목록 조회 (PB d_customer_minor_cret retrieve)"""
    sql = """
    SELECT
        h_id, s_id, shop_id,
        csmr_id, csmr_nm,
        ISNULL(csmr_bs_yn, 'N')        AS csmr_bs_yn,
        ISNULL(csmr_bs_add_per, 0)     AS csmr_bs_add_per,
        ISNULL(csmr_cash_add_per, 0)   AS csmr_cash_add_per,
        ISNULL(csmr_crt_add_per, 0)    AS csmr_crt_add_per,
        ISNULL(csmr_etc_add_per, 0)    AS csmr_etc_add_per,
        ISNULL(csmr_join_bs_add_pnt, 0) AS csmr_join_bs_add_pnt,
        csmr_auto_dst_id,
        ISNULL(live_yn, 'Y')           AS live_yn,
        memo, sort_no,
        cret_usrid, cret_dt, mod_usrid, mod_dt,
        ISNULL(csmr_dp_yn, 'Y')        AS csmr_dp_yn,
        ISNULL(csmr_pay_yn, 'N')       AS csmr_pay_yn,
        ISNULL(csmr_pay_amt, 0)        AS csmr_pay_amt,
        ISNULL(csmr_bs_id, '')         AS csmr_bs_id,
        ISNULL(csmr_exp_yy, 1)         AS csmr_exp_yy
    FROM customer_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = CASE WHEN ISNULL(?, '') = '' THEN s_id ELSE ? END
        AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
    ORDER BY sort_no, shop_id, csmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, s_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_bs_options(conn: pyodbc.Connection, h_id: str, s_id: str):
    """기본회원분류(csmr_bs_id) 드롭다운 목록 — PB d_customer_minor_dddw_list"""
    sql = """
    SELECT csmr_id, csmr_nm, sort_no
    FROM customer_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = CASE WHEN ISNULL(?, '') = '' THEN s_id ELSE ? END
        AND shop_id = 'ALL'
        AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY sort_no, csmr_id, csmr_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, s_id))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 채번 ──────────────────

def _gen_next_id(conn: pyodbc.Connection, h_id: str):
    """
    'C' + 2자리 자동 채번 (예: C01). 분류는 100건 미만이라 2자리로 충분.
    레거시 5자리 ID(C00001 등)가 섞여 있어도 숫자값 기준 MAX 로 다음 번호를
    구하므로 충돌이 없다. (h_id 범위 — PB ue_dw_validation 과 동일)
    """
    sql = """
    SELECT csmr_id
    FROM customer_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND LEFT(csmr_id, 1) = 'C'
        AND LEN(csmr_id) > 1
        AND SUBSTRING(csmr_id, 2, 20) NOT LIKE '%[^0-9]%'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id,))
    max_num = 0
    for (cid,) in cur.fetchall():
        try:
            n = int(cid[1:])
        except (ValueError, TypeError):
            continue
        if n > max_num:
            max_num = n
    num = max_num + 1
    if num > 99:
        raise ValueError("고객 분류 ID 채번 한도(C99)를 초과했습니다.")
    return f'C{num:02d}'


# ────────────────── 고객 등록용 기본 분류 ──────────────────

# 브랜드에 분류가 하나도 없을 때 자동으로 만드는 분류 이름
AUTO_MINOR_NM = '기본'


def get_or_create_default_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                                username: str) -> str:
    """
    고객 등록에서 분류를 비워 둔 신규 고객에 넣을 csmr_id 를 돌려준다.
      ① 기본분류(csmr_bs_yn='Y') 중 사용 중인 것
      ② 없으면 사용 중인 분류 중 첫 번째 (순서 → ID 순)
      ③ 브랜드에 사용 중인 분류가 하나도 없으면 기본분류 1행을 만든다 (shop_id='ALL')
    분류 목록은 브랜드 단위(고객 분류 등록 화면과 동일)라 매장은 보지 않는다.
    커밋은 호출자(고객 저장) 트랜잭션에 맡긴다.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1 csmr_id
        FROM customer_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
            AND live_yn = 'Y'
        ORDER BY CASE WHEN csmr_bs_yn = 'Y' THEN 0 ELSE 1 END,
                 ISNULL(sort_no, 888), csmr_id
    """, (h_id, s_id))
    row = cur.fetchone()
    if row and row[0]:
        return str(row[0]).strip()

    new_id = _gen_next_id(conn, h_id)
    cur.execute("""
        INSERT INTO customer_minor
            (h_id, s_id, shop_id, csmr_id, csmr_nm,
             csmr_bs_yn, csmr_bs_add_per, csmr_cash_add_per,
             csmr_crt_add_per, csmr_etc_add_per, csmr_join_bs_add_pnt,
             csmr_auto_dst_id, live_yn, if_id, memo, info, sort_no,
             csmr_dp_yn, csmr_pay_yn, csmr_pay_amt, csmr_bs_id, csmr_exp_yy,
             cret_usrid, cret_dt, mod_usrid, mod_dt)
        VALUES (?, ?, 'ALL', ?, ?,
                'Y', 0, 0,
                0, 0, 0,
                '', 'Y', '', ?, '', 0,
                'Y', 'N', 0, '', 1,
                ?, GETDATE(), ?, GETDATE())
    """, (h_id, s_id, new_id, AUTO_MINOR_NM,
          '고객 등록 시 분류가 없어 자동 생성', username, username))
    return new_id


# ────────────────── 저장 (upsert) ──────────────────

def save_customer_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                        rows: list, username: str):
    """
    고객 분류 저장.
      - 신규(원본 ID 없음): 자동 채번 후 INSERT
      - 기존: UPDATE (PK = h_id, s_id, csmr_id)
    """
    cur = conn.cursor()
    saved = 0
    for r in rows:
        csmr_nm = (r.get('csmr_nm') or '').strip()
        if not csmr_nm:
            raise ValueError("고객 분류명이 입력되지 않은 항목이 있습니다.")

        orig_id = (r.get('_orig_csmr_id') or '').strip()
        csmr_id = (r.get('csmr_id') or '').strip()

        if not orig_id:
            # 신규 INSERT (csmr_id 직접 입력 없으면 자동 채번)
            new_id = csmr_id or _gen_next_id(conn, h_id)
            if csmr_id:
                # 직접 입력한 ID는 중복 검사 (PK 충돌 → 친절한 안내)
                cur.execute(
                    "SELECT 1 FROM customer_minor WITH(NOLOCK) "
                    "WHERE h_id = ? AND s_id = ? AND csmr_id = ?",
                    (h_id, s_id, new_id))
                if cur.fetchone():
                    raise ValueError(f"이미 존재하는 분류 ID 입니다: {new_id}")
            cur.execute("""
                INSERT INTO customer_minor
                    (h_id, s_id, shop_id, csmr_id, csmr_nm,
                     csmr_bs_yn, csmr_bs_add_per, csmr_cash_add_per,
                     csmr_crt_add_per, csmr_etc_add_per, csmr_join_bs_add_pnt,
                     csmr_auto_dst_id, live_yn, if_id, memo, info, sort_no,
                     csmr_dp_yn, csmr_pay_yn, csmr_pay_amt, csmr_bs_id, csmr_exp_yy,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, 'ALL', ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, '', ?, '', ?,
                        ?, ?, ?, ?, ?,
                        ?, GETDATE(), ?, GETDATE())
            """, (
                h_id, s_id, new_id, csmr_nm,
                r.get('csmr_bs_yn', 'N'), _dec(r.get('csmr_bs_add_per')),
                _dec(r.get('csmr_cash_add_per')),
                _dec(r.get('csmr_crt_add_per')), _dec(r.get('csmr_etc_add_per')),
                _int(r.get('csmr_join_bs_add_pnt')),
                (r.get('csmr_auto_dst_id') or ''), r.get('live_yn', 'Y'),
                (r.get('memo') or ''), _int(r.get('sort_no')),
                r.get('csmr_dp_yn', 'Y'), r.get('csmr_pay_yn', 'N'),
                _int(r.get('csmr_pay_amt')), (r.get('csmr_bs_id') or ''),
                _int(r.get('csmr_exp_yy'), 1),
                username, username,
            ))
        else:
            # 기존 UPDATE (PK = h_id, s_id, csmr_id) — if_id/info 는 화면 미편집이라 보존
            cur.execute("""
                UPDATE customer_minor
                SET csmr_nm = ?,
                    csmr_bs_yn = ?, csmr_bs_add_per = ?, csmr_cash_add_per = ?,
                    csmr_crt_add_per = ?, csmr_etc_add_per = ?, csmr_join_bs_add_pnt = ?,
                    csmr_auto_dst_id = ?, live_yn = ?, memo = ?, sort_no = ?,
                    csmr_dp_yn = ?, csmr_pay_yn = ?, csmr_pay_amt = ?,
                    csmr_bs_id = ?, csmr_exp_yy = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND csmr_id = ?
            """, (
                csmr_nm,
                r.get('csmr_bs_yn', 'N'), _dec(r.get('csmr_bs_add_per')),
                _dec(r.get('csmr_cash_add_per')),
                _dec(r.get('csmr_crt_add_per')), _dec(r.get('csmr_etc_add_per')),
                _int(r.get('csmr_join_bs_add_pnt')),
                (r.get('csmr_auto_dst_id') or ''), r.get('live_yn', 'Y'),
                (r.get('memo') or ''), _int(r.get('sort_no')),
                r.get('csmr_dp_yn', 'Y'), r.get('csmr_pay_yn', 'N'),
                _int(r.get('csmr_pay_amt')), (r.get('csmr_bs_id') or ''),
                _int(r.get('csmr_exp_yy'), 1),
                username,
                h_id, s_id, orig_id,
            ))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 삭제 ──────────────────

def delete_customer_minor(conn: pyodbc.Connection, h_id: str, s_id: str, csmr_id: str):
    """고객 분류 삭제 (PK = h_id, s_id, csmr_id)"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM customer_minor
        WHERE h_id = ? AND s_id = ? AND csmr_id = ?
    """, (h_id, s_id, csmr_id))
    conn.commit()
    return {"deleted": cur.rowcount}
