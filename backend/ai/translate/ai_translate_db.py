"""상품 다국어 번역 - 센터 DB 함수 (goods / goods_minor)

· 조회: WITH(NOLOCK) + PK IN (요청당 batch 이하) · NVARCHAR(중·일) 디코딩은 utf-16-le 로 잠시 바꿈
· 저장: 번역 컬럼만 PK 로 UPDATE, 요청당 1회 commit (MERGE/HOLDLOCK 없음 — project_goods_bulk_save_lock)
        중·일 저장을 위해 setencoding(utf-16-le) + _exec_nvarchar_safe (goods_cret_db.py:11,14-27 재사용)
        빈 칸만 모드: WHERE 에 "빈 컬럼이 있을 때" 조건 → 실제로 바뀐 행만 mod_dt 갱신 (POS 는 mod_dt 로 증분 수신)
        덮어쓰기 모드: WHERE 에 원문 일치 조건 → 번역 도중 원문이 바뀐 행은 건너뜀
· 컬럼 타입·길이: sys.columns 를 센터(cc_id)별로 1시간 캐시 (센터마다 GD_DESC_* 유무·길이가 다를 수 있다)
"""
import threading
import time

import pyodbc

from master_data.goods_cret_db import _PREV_ENC, _exec_nvarchar_safe

_SPEC_TTL = 3600
_spec_lock = threading.Lock()
_spec_cache: dict = {}    # (cc_id, table) → (expire_ts, {col: spec})


def column_specs(conn: pyodbc.Connection, cc_id: str, table: str) -> dict:
    """{소문자 컬럼명: {'type': 'varchar'|'nvarchar'|..., 'max': 글자수(nvarchar) 또는 바이트(varchar)}}

    max_length=-1(max) 은 4000 으로 본다. sys 카탈로그라 NOLOCK 을 붙이지 않는다.
    """
    key = (cc_id or "", table.upper())
    now = time.time()
    with _spec_lock:
        hit = _spec_cache.get(key)
        if hit and hit[0] > now:
            return hit[1]
    cur = conn.cursor()
    cur.execute(
        "SELECT c.name, t.name, c.max_length "
        "  FROM sys.columns c JOIN sys.types t ON c.user_type_id = t.user_type_id "
        " WHERE c.object_id = OBJECT_ID(?)",
        (table,),
    )
    specs = {}
    for name, type_nm, max_len in cur.fetchall():
        tn = (type_nm or "").lower()
        ml = int(max_len or 0)
        if ml == -1:
            chars = 4000
        elif tn in ("nvarchar", "nchar"):
            chars = ml // 2
        else:
            chars = ml
        specs[(name or "").lower()] = {"type": tn, "max": chars}
    with _spec_lock:
        _spec_cache[key] = (now + _SPEC_TTL, specs)
    return specs


def fetch_dn_scope(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> dict:
    """매장이 POS 로 상품·분류를 어느 범위에서 받는지.
    ISNULL(dn_goods,'S')='S' 면 매장 행, 그 외엔 'ALL' 행 (business/bsn_dst_term_db.py:387 등과 같은 규칙).
    """
    if shop_id == "ALL":
        return {"dn_goods": "", "dn_goods_minor": ""}
    cur = conn.cursor()
    cur.execute(
        "SELECT TOP 1 ISNULL(dn_goods, 'S'), ISNULL(dn_goods_minor, 'S') FROM shop WITH(NOLOCK) "
        " WHERE h_id = ? AND s_id = ? AND shop_id = ?",
        (h_id, s_id, shop_id),
    )
    row = cur.fetchone()
    return {"dn_goods": row[0] if row else "S", "dn_goods_minor": row[1] if row else "S"}


def _fetch_rows(conn, sql: str, params: list) -> list:
    conn.setdecoding(pyodbc.SQL_WCHAR, encoding="utf-16-le")
    try:
        cur = conn.cursor()
        cur.execute(sql, params)
        cols = [d[0].lower() for d in cur.description]
        return [dict(zip(cols, r)) for r in cur.fetchall()]
    finally:
        conn.setdecoding(pyodbc.SQL_WCHAR, encoding=_PREV_ENC)


def fetch_goods_sources(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        gd_ids: list, extra_cols: list) -> list:
    """원문·현재 번역값. extra_cols 는 column_specs 로 존재가 확인된 컬럼만 넘긴다."""
    if not gd_ids:
        return []
    cols = ["gd_id", "gd_nm", "memo", "gd_st", "gd_dp_spc_yn", "live_yn"] + [c for c in extra_cols]
    sql = (f"SELECT {', '.join(dict.fromkeys(cols))} FROM goods WITH(NOLOCK) "
           f" WHERE h_id = ? AND s_id = ? AND shop_id = ? "
           f"   AND gd_id IN ({', '.join(['?'] * len(gd_ids))})")
    return _fetch_rows(conn, sql, [h_id, s_id, shop_id, *gd_ids])


def fetch_minor_sources(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        gdmr_ids: list, extra_cols: list) -> list:
    if not gdmr_ids:
        return []
    cols = ["gdmr_id", "gdmr_nm", "live_yn"] + [c for c in extra_cols]
    sql = (f"SELECT {', '.join(dict.fromkeys(cols))} FROM goods_minor WITH(NOLOCK) "
           f" WHERE h_id = ? AND s_id = ? AND shop_id = ? "
           f"   AND gdmr_id IN ({', '.join(['?'] * len(gdmr_ids))})")
    return _fetch_rows(conn, sql, [h_id, s_id, shop_id, *gdmr_ids])


def fetch_trans_list(conn: pyodbc.Connection, table: str, h_id: str, s_id: str, shop_id: str,
                     extra_cols: list) -> list:
    """상품 다국어 자동전환 화면 목록 — 매장 전체 상품(또는 소분류)과 현재 번역값.

    PK 선두(h_id, s_id, shop_id) 범위 조회 + NOLOCK. 조회 전용이라 원문·번역 컬럼만 읽는다.
    extra_cols 는 column_specs 로 존재가 확인된 번역 컬럼만 넘긴다.
    """
    if table == "GOODS_MINOR":
        cols = ["gdmr_id", "gdmr_nm", "live_yn"] + list(extra_cols)
        sql = (f"SELECT {', '.join(dict.fromkeys(cols))} FROM goods_minor WITH(NOLOCK) "
               " WHERE h_id = ? AND s_id = ? AND shop_id = ? ORDER BY sort_no, gdmr_nm")
    else:
        cols = ["gd_id", "gd_nm", "gdmr_id", "gd_st", "gd_dp_spc_yn", "live_yn", "memo"] + list(extra_cols)
        sql = (f"SELECT {', '.join(dict.fromkeys(cols))} FROM goods WITH(NOLOCK) "
               " WHERE h_id = ? AND s_id = ? AND shop_id = ? ORDER BY gdmr_id, sort_no, gd_nm")
    return _fetch_rows(conn, sql, [h_id, s_id, shop_id])


def _empty(col: str) -> str:
    return f"({col} IS NULL OR {col} = '')"


def update_translations(conn: pyodbc.Connection, table: str, pk_col: str, h_id: str, s_id: str,
                        shop_id: str, updates: list, mode: str, username: str) -> list:
    """updates: [{'id': PK 값, 'cols': {컬럼: 값}, 'src': {원문컬럼: 번역에 쓴 원문}}]
    → 실제로 바뀐 PK 목록

    table/pk_col/컬럼명은 호출부의 고정 목록(TARGET_COLS 등)에서만 온다 (사용자 입력 아님).
    """
    if not updates:
        return []
    prev_ac = conn.autocommit
    try:
        conn.autocommit = False
    except Exception:
        pass
    conn.setencoding(encoding="utf-16-le")      # 중·일 → NVARCHAR
    changed = []
    try:
        cur = conn.cursor()
        for u in updates:
            cols = list(u["cols"].items())
            if not cols:
                continue
            if mode == "overwrite":
                sets = ", ".join(f"{c} = ?" for c, _ in cols)
                where_extra = " AND ".join(f"ISNULL({c}, '') = ?" for c in u.get("src", {}))
                params = [v for _, v in cols]
            else:
                sets = ", ".join(f"{c} = CASE WHEN {_empty(c)} THEN ? ELSE {c} END" for c, _ in cols)
                where_extra = "(" + " OR ".join(_empty(c) for c, _ in cols) + ")"
                params = [v for _, v in cols]
            sql = (f"UPDATE {table} SET {sets}, mod_dt = GETDATE(), mod_usrid = ? "
                   f" WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {pk_col} = ?"
                   + (f" AND {where_extra}" if where_extra else ""))
            params += [username, h_id, s_id, shop_id, u["id"]]
            if mode == "overwrite":
                params += [v or "" for v in u.get("src", {}).values()]
            _exec_nvarchar_safe(cur, sql, params)
            if cur.rowcount and cur.rowcount > 0:
                changed.append(u["id"])
        conn.commit()
        return changed
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.setencoding(encoding=_PREV_ENC)
        try:
            conn.autocommit = prev_ac
        except Exception:
            pass
