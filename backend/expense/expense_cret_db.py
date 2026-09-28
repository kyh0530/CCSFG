"""
경상비 계정 등록 - DB 함수
테이블: EXPENSE_MINOR (분류, PK h_id,s_id,shop_id,epsmr_id)
        EXPENSE       (계정, PK h_id,s_id,shop_id,eps_id)

범위 규칙 (매장근무 스케줄 SUSER_WORK_SKD 와 동일)
  - shop_id='ALL'  : 브랜드 공통 → 매장 전용이 없는 모든 매장이 사용
  - shop_id=매장   : 매장 전용 → 사용중(LIVE_YN='Y') 행이 1건이라도 있으면 그 매장은 자기 것만 사용
  - H_ID/S_ID/SHOP_ID 모두 'ALL' : 기본마스터 ([기본마스터 불러오기] 원본, db_scripts/expense_master_init.sql)
  분류·계정 모두 같은 규칙. PB POS 도 두 테이블을 같은 SHOP_ID 범위로 받아 간다.

ID 채번
  - 기본마스터: 분류 STD01~, 계정 STD001~ (불러오기 시 그대로 복사)
  - 신규: 분류 M0001~, 계정 E0001~ (브랜드 전체에서 MAX+1)
  자리수가 달라 기본마스터 ID 와 신규 ID 가 겹치지 않는다. 겹치면 매장이 브랜드 계정을 쓰다가
  자기 계정으로 바꿨을 때 옛 내역의 계정명이 다른 이름으로 보이게 된다.

삭제
  - 계정: 내역에서 쓴 적이 있으면 DELETE 대신 LIVE_YN='N' (PB POS 는 변경일 기준 증분으로 받아 가서
          물리 삭제가 매장에 전달되지 않는다)
  - 분류: 이 분류를 쓰는 계정이 있으면 삭제 거부

손익 구분 (손익계산서 연동)
  EXPENSE_MINOR.EPSMR_TTL_ST char(1) 을 사용 (PB 에 코드표만 있고 실제로 쓰는 곳 없음 — 사용자 확인).
  분류 단위로 지정하며 그 분류의 계정은 모두 같은 손익 구분으로 집계된다.
    C=매출원가  S=판매비와관리비  I=영업외수익  E=영업외비용  X=손익 제외(준비금·이체 등)
  비어 있으면 계정의 입출금으로 판단: 지출 → S(판관비), 입금 → X(손익 제외)
"""
from decimal import Decimal

import pyodbc

SCOPE_ALL = 'ALL'
DPS_OPTIONS = ('Y', 'N')   # Y=입금 / N=지출 (PB d_expense_list_4 코드표)
PNL_OPTIONS = ('C', 'S', 'I', 'E', 'X')


def resolve_pnl_st(ttl_st, dps_yn) -> str:
    """분류 손익 구분이 비어 있거나 모르는 값이면 입출금으로 기본값"""
    if ttl_st in PNL_OPTIONS:
        return ttl_st
    return 'X' if dps_yn == 'Y' else 'S'


def _convert_value(val):
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    if isinstance(val, str):
        return val.strip()
    return val


def _rows_to_dicts(cur):
    columns = [desc[0].lower() for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def byte_len(s: str) -> int:
    """varchar 저장 길이 (한글 2바이트). 초과 시 SQL 8152 잘림 오류가 나므로 사전 검증용."""
    return len((s or '').encode('cp949', errors='replace'))


def pick_scope(rows: list, shop_id: str) -> list:
    """사용중 행 중에서 매장 전용이 1건이라도 있으면 그것만, 없으면 브랜드 공통(ALL)."""
    live = [r for r in rows if r.get('live_yn') == 'Y']
    if shop_id and shop_id != SCOPE_ALL:
        own = [r for r in live if r.get('shop_id') == shop_id]
        if own:
            return own
    return [r for r in live if r.get('shop_id') == SCOPE_ALL]


# ────────────────── 조회 ──────────────────

_MINOR_SELECT = """
    SELECT shop_id, epsmr_id, epsmr_nm, epsmr_ttl_st, live_yn, sort_no, memo,
           cret_usrid, cret_dt, mod_usrid, mod_dt
      FROM expense_minor WITH(NOLOCK)
"""

_EPS_SELECT = """
    SELECT shop_id, eps_id, eps_nm, epsmr_id, eps_dps_yn,
           ISNULL(eps_sys_yn, 'N') AS eps_sys_yn,
           ISNULL(eps_cs_yn, 'N')  AS eps_cs_yn,
           live_yn, sort_no, memo,
           cret_usrid, cret_dt, mod_usrid, mod_dt
      FROM expense WITH(NOLOCK)
"""


def _fetch_minor_both(cur, h_id, s_id, shop_id):
    """해당 매장 + 브랜드 공통(ALL) 분류를 한 번에 조회 (#temp 금지 → Python 에서 분리)"""
    cur.execute(_MINOR_SELECT + """
     WHERE h_id = ? AND s_id = ? AND shop_id IN (?, 'ALL')
     ORDER BY sort_no, epsmr_id
    """, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def _fetch_eps_both(cur, h_id, s_id, shop_id):
    cur.execute(_EPS_SELECT + """
     WHERE h_id = ? AND s_id = ? AND shop_id IN (?, 'ALL')
     ORDER BY sort_no, eps_id
    """, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_scope_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """계정 등록 화면 조회.
    minor/eps          : 현재 범위(shop_id 그대로)의 행 — 편집 대상
    minor_options      : 계정의 분류 드롭다운 (매장 전용 분류가 있으면 그것, 없으면 브랜드 공통)
    using_brand        : 매장을 골랐는데 사용중 매장 전용 계정이 없어 브랜드 공통을 쓰는 상태
    brand_eps_cnt      : 브랜드 공통 사용중 계정 수 (안내 문구용)
    """
    shop_id = shop_id or SCOPE_ALL
    cur = conn.cursor()
    minors = _fetch_minor_both(cur, h_id, s_id, shop_id)
    eps = _fetch_eps_both(cur, h_id, s_id, shop_id)

    own_minor = [r for r in minors if r['shop_id'] == shop_id]
    own_eps = [r for r in eps if r['shop_id'] == shop_id]
    brand_live_eps = [r for r in eps if r['shop_id'] == SCOPE_ALL and r['live_yn'] == 'Y']
    using_brand = (shop_id != SCOPE_ALL
                   and not any(r['live_yn'] == 'Y' for r in own_eps))

    # 분류 드롭다운: 사용중 여부와 관계없이 현재 범위 분류 우선 (미사용 분류를 쓰는 계정도 이름이 보이도록)
    minor_options = own_minor if own_minor else [r for r in minors if r['shop_id'] == SCOPE_ALL]

    return {
        "minor": own_minor,
        "eps": own_eps,
        "minor_options": [
            {"value": r['epsmr_id'], "label": r['epsmr_nm'], "live_yn": r['live_yn'],
             "epsmr_ttl_st": r.get('epsmr_ttl_st') or ''}
            for r in minor_options
        ],
        "using_brand": using_brand,
        "brand_eps_cnt": len(brand_live_eps),
    }


def fetch_master(conn: pyodbc.Connection):
    """기본마스터 (H_ID/S_ID/SHOP_ID = 'ALL') 분류·계정"""
    cur = conn.cursor()
    cur.execute(_MINOR_SELECT + """
     WHERE h_id = 'ALL' AND s_id = 'ALL' AND shop_id = 'ALL' AND live_yn = 'Y'
     ORDER BY sort_no, epsmr_id
    """)
    minors = _rows_to_dicts(cur)
    cur.execute(_EPS_SELECT + """
     WHERE h_id = 'ALL' AND s_id = 'ALL' AND shop_id = 'ALL' AND live_yn = 'Y'
     ORDER BY sort_no, eps_id
    """)
    eps = _rows_to_dicts(cur)
    return {"minor": minors, "eps": eps}


def fetch_eps_options(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """경상비 내역 입력용 계정 목록 (PC·모바일 공용).
    범위 결정은 사용중 계정 전체 기준, 목록에서는 시스템 계정(자동 생성)과
    고객 확인 계정(외상 대납 등, 고객 선택이 필요)을 뺀다.
    """
    cur = conn.cursor()
    minors = _fetch_minor_both(cur, h_id, s_id, shop_id)
    eps = _fetch_eps_both(cur, h_id, s_id, shop_id)

    picked = pick_scope(eps, shop_id)
    scope = 'SHOP' if picked and picked[0]['shop_id'] != SCOPE_ALL else 'ALL'
    scope_shop = picked[0]['shop_id'] if picked else SCOPE_ALL

    # 분류명: 계정과 같은 범위 우선, 없으면 브랜드 공통
    minor_map = {r['epsmr_id']: r for r in minors if r['shop_id'] == SCOPE_ALL}
    minor_map.update({r['epsmr_id']: r for r in minors if r['shop_id'] == scope_shop})

    out = []
    for r in picked:
        if r['eps_sys_yn'] == 'Y' or r['eps_cs_yn'] == 'Y':
            continue
        mr = minor_map.get(r['epsmr_id']) or {}
        out.append({
            "eps_id": r['eps_id'],
            "eps_nm": r['eps_nm'],
            "epsmr_id": r['epsmr_id'],
            "epsmr_nm": mr.get('epsmr_nm') or '',
            "epsmr_sort_no": mr.get('sort_no') or 0,
            "pnl_st": resolve_pnl_st(mr.get('epsmr_ttl_st'), r['eps_dps_yn'] or 'N'),
            "eps_dps_yn": r['eps_dps_yn'] or 'N',
            "sort_no": r['sort_no'] or 0,
            "memo": r['memo'] or '',
        })
    out.sort(key=lambda x: (x['epsmr_sort_no'], x['epsmr_id'] or '', x['sort_no'], x['eps_id']))
    return {"scope": scope, "list": out}


# ────────────────── 채번 ──────────────────

def _next_seq(cur, table: str, id_col: str, prefix: str, h_id: str, s_id: str) -> int:
    """브랜드 전체(모든 매장)에서 prefix+4자리 형식의 MAX 번호 + 1"""
    cur.execute(f"""
        SELECT MAX({id_col})
          FROM {table} WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ?
           AND {id_col} LIKE '{prefix}[0-9][0-9][0-9][0-9]'
    """, (h_id, s_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else None
    return (int(max_id[1:]) if max_id else 0) + 1


class _IdGen:
    """한 번의 저장 안에서 여러 신규 행에 연속 번호를 준다."""

    def __init__(self, cur, table, id_col, prefix, h_id, s_id):
        self.cur, self.table, self.id_col, self.prefix = cur, table, id_col, prefix
        self.h_id, self.s_id = h_id, s_id
        self.next = None

    def take(self) -> str:
        if self.next is None:
            self.next = _next_seq(self.cur, self.table, self.id_col, self.prefix, self.h_id, self.s_id)
        if self.next > 9999:
            raise ValueError(f"코드 채번 한도({self.prefix}9999)를 초과했습니다.")
        val = f"{self.prefix}{self.next:04d}"
        self.next += 1
        return val


# ────────────────── 저장 ──────────────────

def _validate_text(label: str, val: str, max_bytes: int, required: bool = False):
    if required and not val:
        raise ValueError(f"{label}을(를) 입력하세요.")
    if byte_len(val) > max_bytes:
        raise ValueError(f"{label}이(가) 너무 깁니다. (한글 {max_bytes // 2}자 이내)")


def _exists(cur, table, id_col, h_id, s_id, shop_id, id_val) -> bool:
    cur.execute(f"""
        SELECT COUNT(*) FROM {table} WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {id_col} = ?
    """, (h_id, s_id, shop_id, id_val))
    return (cur.fetchone()[0] or 0) > 0


def save_master(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                minor_rows: list, eps_rows: list, username: str):
    """분류·계정 저장 (단일 트랜잭션).
    _isNew 행: ID 가 비어 있으면 자동 채번, 기본마스터에서 불러온 행은 그 ID 그대로 INSERT.
    신규 분류를 같은 저장에서 계정에 지정한 경우 계정의 epsmr_id 에 분류의 _tmp_id 가 들어온다
    → 채번된 실제 ID 로 바꿔 저장.
    """
    shop_id = shop_id or SCOPE_ALL
    cur = conn.cursor()
    try:
        minor_gen = _IdGen(cur, 'expense_minor', 'epsmr_id', 'M', h_id, s_id)
        eps_gen = _IdGen(cur, 'expense', 'eps_id', 'E', h_id, s_id)
        tmp_map = {}
        saved_minor = saved_eps = 0

        # ── 분류 ──
        for r in minor_rows or []:
            nm = (r.get('epsmr_nm') or '').strip()
            _validate_text('분류명', nm, 50, required=True)
            memo = (r.get('memo') or '').strip()
            _validate_text('분류 메모', memo, 200)
            live_yn = 'N' if r.get('live_yn') == 'N' else 'Y'
            sort_no = int(r.get('sort_no') or 0)
            ttl_st = r.get('epsmr_ttl_st') if r.get('epsmr_ttl_st') in PNL_OPTIONS else None
            rid = (r.get('epsmr_id') or '').strip()

            if r.get('_isNew'):
                if not rid:
                    rid = minor_gen.take()
                elif _exists(cur, 'expense_minor', 'epsmr_id', h_id, s_id, shop_id, rid):
                    raise ValueError(f"분류 코드 [{rid}]가 이미 등록되어 있습니다. 다시 조회하세요.")
                cur.execute("""
                    INSERT INTO expense_minor
                        (h_id, s_id, shop_id, epsmr_id, epsmr_nm, live_yn, sort_no, memo,
                         cret_usrid, cret_dt, mod_usrid, mod_dt, epsmr_ttl_st)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE(), ?)
                """, (h_id, s_id, shop_id, rid, nm, live_yn, sort_no, memo, username, username, ttl_st))
                if r.get('_tmp_id'):
                    tmp_map[r['_tmp_id']] = rid
            else:
                cur.execute("""
                    UPDATE expense_minor
                       SET epsmr_nm = ?, live_yn = ?, sort_no = ?, memo = ?, epsmr_ttl_st = ?,
                           mod_usrid = ?, mod_dt = GETDATE()
                     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND epsmr_id = ?
                """, (nm, live_yn, sort_no, memo, ttl_st, username, h_id, s_id, shop_id, rid))
            saved_minor += 1

        # 계정에 지정 가능한 분류 = 현재 범위 + 브랜드 공통 + 이번에 만든 분류
        cur.execute("""
            SELECT epsmr_id FROM expense_minor WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id IN (?, 'ALL')
        """, (h_id, s_id, shop_id))
        valid_minor = {row[0].strip() for row in cur.fetchall()} | set(tmp_map.values())

        # ── 계정 ──
        for r in eps_rows or []:
            nm = (r.get('eps_nm') or '').strip()
            _validate_text('계정명', nm, 50, required=True)
            memo = (r.get('memo') or '').strip()
            _validate_text('계정 메모', memo, 200)
            epsmr_id = (r.get('epsmr_id') or '').strip()
            epsmr_id = tmp_map.get(epsmr_id, epsmr_id)
            if not epsmr_id:
                raise ValueError(f"[{nm}] 계정의 분류를 선택하세요.")
            if epsmr_id not in valid_minor:
                raise ValueError(f"[{nm}] 계정의 분류가 올바르지 않습니다. 분류를 다시 선택하세요.")
            dps_yn = r.get('eps_dps_yn') if r.get('eps_dps_yn') in DPS_OPTIONS else 'N'
            live_yn = 'N' if r.get('live_yn') == 'N' else 'Y'
            sort_no = int(r.get('sort_no') or 0)
            rid = (r.get('eps_id') or '').strip()

            if r.get('_isNew'):
                if not rid:
                    rid = eps_gen.take()
                elif _exists(cur, 'expense', 'eps_id', h_id, s_id, shop_id, rid):
                    raise ValueError(f"계정 코드 [{rid}]가 이미 등록되어 있습니다. 다시 조회하세요.")
                cur.execute("""
                    INSERT INTO expense
                        (h_id, s_id, shop_id, eps_id, eps_nm, epsmr_id, eps_dps_yn,
                         eps_cs_yn, eps_sys_yn, live_yn, sort_no, memo,
                         cret_usrid, cret_dt, mod_usrid, mod_dt,
                         eps_suser_yn, eps_rpt_yn, eps_repair_if_yn)
                    VALUES (?, ?, ?, ?, ?, ?, ?,
                            'N', 'N', ?, ?, ?,
                            ?, GETDATE(), ?, GETDATE(),
                            'N', 'Y', 'N')
                """, (h_id, s_id, shop_id, rid, nm, epsmr_id, dps_yn,
                      live_yn, sort_no, memo, username, username))
            else:
                # 시스템 계정(자동 생성)은 수정하지 않는다
                cur.execute("""
                    UPDATE expense
                       SET eps_nm = ?, epsmr_id = ?, eps_dps_yn = ?, live_yn = ?,
                           sort_no = ?, memo = ?, mod_usrid = ?, mod_dt = GETDATE()
                     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND eps_id = ?
                       AND ISNULL(eps_sys_yn, 'N') <> 'Y'
                """, (nm, epsmr_id, dps_yn, live_yn, sort_no, memo, username,
                      h_id, s_id, shop_id, rid))
            saved_eps += 1

        conn.commit()
        return {"saved_minor": saved_minor, "saved_eps": saved_eps}
    except Exception:
        conn.rollback()
        raise


# ────────────────── 삭제 ──────────────────

def delete_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, epsmr_id: str):
    """분류 삭제. 같은 범위에 이 분류를 쓰는 계정이 있으면 거부."""
    shop_id = shop_id or SCOPE_ALL
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT COUNT(*) FROM expense WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND epsmr_id = ?
        """, (h_id, s_id, shop_id, epsmr_id))
        if (cur.fetchone()[0] or 0) > 0:
            raise ValueError("이 분류를 쓰는 계정이 있어 삭제할 수 없습니다.\n계정의 분류를 먼저 바꾸거나, 분류를 '사용' 해제하세요.")
        cur.execute("""
            DELETE FROM expense_minor
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND epsmr_id = ?
        """, (h_id, s_id, shop_id, epsmr_id))
        cnt = cur.rowcount
        conn.commit()
        return {"deleted": cnt, "disabled": 0}
    except Exception:
        conn.rollback()
        raise


def delete_eps(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, eps_id: str,
               username: str):
    """계정 삭제. 내역에서 쓴 적이 있으면 미사용(LIVE_YN='N') 처리."""
    shop_id = shop_id or SCOPE_ALL
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT ISNULL(eps_sys_yn, 'N') FROM expense WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND eps_id = ?
        """, (h_id, s_id, shop_id, eps_id))
        row = cur.fetchone()
        if not row:
            raise ValueError("삭제할 계정이 없습니다. 다시 조회하세요.")
        if row[0] == 'Y':
            raise ValueError("시스템 계정은 삭제할 수 없습니다.")

        # 브랜드 공통 계정은 매장 전용이 없는 모든 매장이 쓰므로 브랜드 전체 내역을 확인
        if shop_id == SCOPE_ALL:
            cur.execute("""
                SELECT TOP 1 1 FROM expense_entry WITH(NOLOCK)
                 WHERE h_id = ? AND s_id = ? AND eps_id = ?
            """, (h_id, s_id, eps_id))
        else:
            cur.execute("""
                SELECT TOP 1 1 FROM expense_entry WITH(NOLOCK)
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND eps_id = ?
            """, (h_id, s_id, shop_id, eps_id))
        used = cur.fetchone() is not None

        if used:
            cur.execute("""
                UPDATE expense
                   SET live_yn = 'N', mod_usrid = ?, mod_dt = GETDATE()
                 WHERE h_id = ? AND s_id = ? AND shop_id = ? AND eps_id = ?
            """, (username, h_id, s_id, shop_id, eps_id))
            conn.commit()
            return {"deleted": 0, "disabled": 1}

        cur.execute("""
            DELETE FROM expense
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND eps_id = ?
        """, (h_id, s_id, shop_id, eps_id))
        cnt = cur.rowcount
        conn.commit()
        return {"deleted": cnt, "disabled": 0}
    except Exception:
        conn.rollback()
        raise
