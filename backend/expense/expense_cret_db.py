"""
입출금 계정 등록 · 입출금 분류 등록 - DB 함수   [2026-12-17 신화푸드 회신: PB 화면 그대로 다시 만듦]
PB 원본: w_expense_cret (d_expense_cret) · w_expense_minor_cret (d_expense_minor_cret) (ccexpense.pbl)
테이블: EXPENSE (계정, PK h_id,s_id,shop_id,eps_id) / EXPENSE_MINOR (분류, PK h_id,s_id,shop_id,epsmr_id)

PB 규칙
  - 조회: 고른 매장(shop_id) 그대로 — 매장 '전체' = SHOP_ID 'ALL'(브랜드 공통). 전체조회를 끄면 사용(LIVE_YN='Y')만
  - 채번: 비우면 'A' + 5자리, 같은 본사·브랜드·매장 안에서 가장 큰 번호 + 1 (ue_dw_validation)
  - 계정 삭제: 입출금 내역(EXPENSE_ENTRY)에서 쓴 계정은 삭제할 수 없음
  - 새 분류의 EPSMR_TTL_ST = '1' (PB ue_new). 기존 분류의 EPSMR_TTL_ST 는 화면에 없으므로 건드리지 않음
PB 와 다른 점
  - 분류 삭제: 그 분류를 쓰는 계정이 있으면 막음 (PB 는 확인 없이 지움)
  - 시스템 계정(EPS_SYS_YN='Y' — POS 자동 생성)은 수정·삭제하지 않음
  - 새 줄에도 MOD_USRID·MOD_DT 를 넣음 (PB POS 가 수정일 기준으로 바뀐 것만 받아 감)

입출금 내역 입력용 계정 목록(fetch_eps_options)의 범위 규칙
  - 매장 전용 계정이 사용중 1건이라도 있으면 그 매장은 자기 것만, 없으면 브랜드 공통('ALL')
손익 구분 (손익계산서 연동) EXPENSE_MINOR.EPSMR_TTL_ST: C 매출원가 · S 판관비 · I 영업외수익 · E 영업외비용 · X 손익 제외,
  그 밖의 값이면 계정의 입출금으로 판단: 지출 → S, 입금 → X
"""
from decimal import Decimal

import pyodbc

from common_db import check_varchar_bytes

SCOPE_ALL = 'ALL'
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


# ────────────────── 입출금 계정 등록 · 분류 등록 (PB d_expense_cret · d_expense_minor_cret) ──────────────────

# 화면 편집 칸 → (칸, 화면 이름, varchar 길이) — 길이는 PB 양식 칸 정의와 같음
_KINDS = {
    "eps": {
        "table": "expense", "id": "eps_id", "nm": "eps_nm",
        "text": (("eps_id", "ID", 10), ("eps_nm", "지출/수입 명칭", 50), ("epsmr_id", "입출금분류", 10),
                 ("if_id", "연동 ID", 20), ("eps_main_st", "수도광열비", 1), ("memo", "Memo", 200), ("info", "Info", 200)),
        "yn": (("eps_dps_yn", "N"), ("eps_cs_yn", "N"), ("eps_suser_yn", "N"), ("eps_repair_if_yn", "N"),
               ("eps_rpt_yn", "N"), ("live_yn", "Y")),
    },
    "minor": {
        "table": "expense_minor", "id": "epsmr_id", "nm": "epsmr_nm",
        "text": (("epsmr_id", "ID", 10), ("epsmr_nm", "지출/수입 명칭", 50), ("if_id", "연동 ID", 20),
                 ("memo", "Memo", 200), ("info", "Info", 200)),
        "yn": (("live_yn", "Y"),),
    },
}


def fetch_accounts(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_yn: str, epsmr_id: str) -> list:
    """입출금 계정 목록 (PB d_expense_cret). live_yn 'Y' = 전체, 'N' = 사용중만 (PB 인자 그대로)"""
    where, params = "", [h_id, s_id, shop_id]
    if epsmr_id:
        where += " AND epsmr_id = ?"
        params.append(epsmr_id)
    if live_yn != "Y":
        where += " AND live_yn = 'Y'"
    cur = conn.cursor()
    cur.execute(f"""
        SELECT h_id, s_id, shop_id, eps_id, eps_nm, epsmr_id, eps_dps_yn, eps_cs_yn, live_yn, if_id, memo, info, sort_no,
               cret_usrid, cret_dt, mod_usrid, mod_dt, eps_suser_yn, eps_main_st,
               ISNULL(eps_rpt_yn, 'N') AS eps_rpt_yn, ISNULL(eps_repair_if_yn, 'N') AS eps_repair_if_yn,
               ISNULL(eps_sys_yn, 'N') AS eps_sys_yn
          FROM expense WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?{where}
         ORDER BY sort_no, epsmr_id, eps_id
    """, params)
    return _rows_to_dicts(cur)


def fetch_minors(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_yn: str) -> list:
    """입출금 분류 목록 (PB d_expense_minor_cret)"""
    live = "" if live_yn == "Y" else " AND live_yn = 'Y'"
    cur = conn.cursor()
    cur.execute(f"""
        SELECT h_id, s_id, shop_id, epsmr_id, epsmr_nm, live_yn, if_id, memo, info, sort_no,
               cret_usrid, cret_dt, mod_usrid, mod_dt
          FROM expense_minor WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?{live}
         ORDER BY sort_no, epsmr_id
    """, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_minor_options(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """계정의 분류 목록 (PB d_expense_minor_dddw_list — 브랜드 공통 + 그 매장). 사용 안 하는 분류도 이름이 보이게 같이 보내고 live_yn 으로 구분"""
    cur = conn.cursor()
    cur.execute("""
        SELECT epsmr_id, epsmr_nm, ISNULL(live_yn, 'Y') AS live_yn
          FROM expense_minor WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id IN ('ALL', ?)
         ORDER BY epsmr_id
    """, (h_id, s_id, shop_id))
    seen = {}
    for r in _rows_to_dicts(cur):
        if r["epsmr_id"] not in seen or r["live_yn"] == "Y":
            seen[r["epsmr_id"]] = r
    return list(seen.values())


def _next_num(cur, k: dict, h_id: str, s_id: str, shop_id: str) -> int:
    """PB 채번: 같은 본사·브랜드·매장의 'A' + 5자리 중 가장 큰 번호 + 1"""
    cur.execute(f"""
        SELECT MAX({k['id']}) FROM {k['table']} WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {k['id']} LIKE 'A[0-9][0-9][0-9][0-9][0-9]'
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    return int(str(row[0]).strip()[1:]) + 1 if row and row[0] else 1


def save_rows(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, rows: list, username: str) -> dict:
    """고친 줄만 저장 (PB ue_dw_validation + ue_save). kind: eps 계정 / minor 분류. 하나라도 틀리면 전부 저장하지 않음"""
    k = _KINDS[kind]
    table, idc = k["table"], k["id"]
    cur = conn.cursor()
    try:
        next_num = None
        for r in rows:
            txt = {c: str(r.get(c) if r.get(c) is not None else "").strip() for c, _l, _n in k["text"]}
            nm = txt[k["nm"]]
            if not nm:
                raise ValueError("지출/수입 명칭을 입력하세요.")
            if kind == "eps" and not txt["epsmr_id"]:
                raise ValueError(f"[{nm}] 입출금분류를 고르세요.")
            check_varchar_bytes([(label, txt[c], n) for c, label, n in k["text"]])
            try:
                sort_no = int(float(r["sort_no"])) if r.get("sort_no") not in (None, "") else None
            except (TypeError, ValueError):
                raise ValueError(f"[{nm}] 순서는 숫자로 입력하세요.") from None
            if sort_no is not None and not -32768 <= sort_no <= 32767:      # SORT_NO smallint
                raise ValueError(f"[{nm}] 순서는 32,767 까지 입력할 수 있습니다.")
            vals = {c: txt[c] for c, _l, _n in k["text"] if c != idc}
            vals.update({c: (r.get(c) if r.get(c) in ("Y", "N") else d) for c, d in k["yn"]})
            vals["sort_no"] = sort_no
            if r.get("_isNew"):
                rid = txt[idc]
                if rid:
                    cur.execute(f"SELECT 1 FROM {table} WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {idc} = ?",
                                (h_id, s_id, shop_id, rid))
                    if cur.fetchone():
                        raise ValueError(f"ID [{rid}]는 이미 등록되어 있습니다. 다른 ID 를 넣거나 비워 두세요(자동 번호).")
                else:
                    if next_num is None:
                        next_num = _next_num(cur, k, h_id, s_id, shop_id)
                    if next_num > 99999:
                        raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")   # PB 문구
                    rid = f"A{next_num:05d}"
                    next_num += 1
                if kind == "minor":
                    vals["epsmr_ttl_st"] = "1"      # PB ue_new
                cols = ["h_id", "s_id", "shop_id", idc, *vals, "cret_usrid", "mod_usrid"]
                cur.execute(f"INSERT INTO {table} ({', '.join(cols)}, cret_dt, mod_dt) "
                            f"VALUES ({', '.join('?' * len(cols))}, GETDATE(), GETDATE())",
                            (h_id, s_id, shop_id, rid, *vals.values(), username, username))
            else:
                sets = ", ".join(f"{c} = ?" for c in vals)
                sys_cond = " AND ISNULL(eps_sys_yn, 'N') <> 'Y'" if kind == "eps" else ""
                cur.execute(f"UPDATE {table} SET {sets}, mod_usrid = ?, mod_dt = GETDATE() "
                            f"WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {idc} = ?{sys_cond}",
                            (*vals.values(), username, h_id, s_id, shop_id, txt[idc]))
        conn.commit()
        return {"saved": len(rows)}
    except Exception:
        conn.rollback()
        raise


def delete_row(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, rid: str) -> dict:
    """한 줄 삭제. 계정은 입출금 내역에서 쓴 적이 있으면, 분류는 쓰는 계정이 있으면 막음"""
    k = _KINDS[kind]
    cur = conn.cursor()
    try:
        if kind == "eps":
            cur.execute("SELECT TOP 1 1 FROM expense_entry WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND eps_id = ?", (h_id, s_id, rid))
            if cur.fetchone():
                raise ValueError("입출금 사용내역이 있어 삭제할 수 없습니다.\n더 쓰지 않으려면 '사용' 체크를 끄고 저장하세요.")
            extra = " AND ISNULL(eps_sys_yn, 'N') <> 'Y'"
        else:
            # 브랜드 공통 분류는 매장 계정도 쓸 수 있으므로 브랜드 전체에서 확인
            shop_cond, sp = ("", []) if shop_id == SCOPE_ALL else (" AND shop_id = ?", [shop_id])
            cur.execute(f"SELECT TOP 1 1 FROM expense WITH(NOLOCK) WHERE h_id = ? AND s_id = ?{shop_cond} AND epsmr_id = ?", (h_id, s_id, *sp, rid))
            if cur.fetchone():
                raise ValueError("이 분류를 쓰는 계정이 있어 삭제할 수 없습니다.\n계정의 분류를 먼저 바꾸거나 '사용' 체크를 끄세요.")
            extra = ""
        cur.execute(f"DELETE FROM {k['table']} WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {k['id']} = ?{extra}", (h_id, s_id, shop_id, rid))
        n = cur.rowcount
        conn.commit()
        if not n:
            raise ValueError("삭제할 줄이 없습니다. 다시 조회하세요.")
        return {"deleted": n}
    except Exception:
        conn.rollback()
        raise
