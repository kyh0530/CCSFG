"""
shop_tm_minor_cret_db.py  –  기본환경관리 > 시간대 등록 (PB 그대로)  [CCSFG 2026-11-12 다시 만듦]
화면: frontend/src/ShopTmMinorCret.jsx · 라우터: shop_tm_minor_cret_router.py

PB 원본: w_shop_tm_minor_cret (ccenvmng.pbl) — 탭 2개, 관리자 A·본사 H 계정만 (PB open: 아니면 '사용 권한이 없습니다.' 후 닫음)
  1 시간 관리       d_shop_tm_cret (h, s, 'ALL', live) → SHOP_TM (키 h·s·shop·tm_id)
                    분류(tmmr_id) 목록 = d_shop_tm_minor_dddw_list (h, s, 'ALL')
                    저장: 이름(tm_nm)·분류 필수 (PB 문구). ID 는 사람이 넣음 (PB 자동 번호는 주석 처리됨)
  2 시간 분류 관리  d_shop_tm_minor_cret (h, s, 'ALL', live) → SHOP_TM_MINOR (키 h·s·shop·tmmr_id)
                    저장: 이름(tmmr_nm) 필수, 새 줄 ID 는 자동 번호(입력값 무시 — PB 와 같음)
  두 탭 모두 매장은 'ALL' 고정(브랜드 공통) — PB ue_new·ue_retrieve. 전체조회(기본 체크) = 사용 안 하는 줄도.
  삭제: 두 탭 모두 저장된 줄 삭제 가능 (PB ue_delete 의 시간 관리 603 은 주석 처리됨)
  PB DataWindow 는 updatekeyinplace=yes — ID 를 고치면 원래 ID 로 찾아 그 자리에서 UPDATE (_o_ 값)

웹에서 바꾼 점(개발 이력에 기록):
  - 시간 관리 ID 빈칸·중복을 저장 전에 안내 (PB 는 DB 키 오류로 저장 실패)
  - 시간 분류 자동 번호: PB 는 MAX(ID) 의 2번째 글자부터를 숫자로 읽어 +1 → '10' 다음이 '01' 로 겹침. 여기서는 숫자 ID 최대값 + 1 (2자리, 01~09 는 PB 와 같음)
  - 시작·종료 시간(char(6) HHMMSS): '09:00'·'0900'·'09:00:00' 모두 받아 'HHMMSS' 로 저장, 시각 범위 확인
"""

import re
from datetime import datetime
from decimal import Decimal, InvalidOperation

import pyodbc

from common_db import check_varchar_bytes
from pbdw.pbdw_db import retrieve

DW = {"tm": "d_shop_tm_cret", "mr": "d_shop_tm_minor_cret"}
DW_MINOR_LIST = "d_shop_tm_minor_dddw_list"

# 글자 한도(바이트) = SRD 칸 길이 · writecheck sys.columns 로 확인 — 화면 maxBytes 와 같게
TM_BYTES = {"tm_id": (10, "ID"), "tm_nm": (50, "시간 명칭"), "if_id": (20, "IF ID"), "memo": (200, "Memo"), "info": (200, "Info")}
MR_BYTES = {"tmmr_id": (10, "ID"), "tmmr_nm": (50, "시간 분류 명칭"), "if_id": (20, "IF ID"), "memo": (200, "Memo"), "info": (200, "Info")}


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _err(line, msg):
    raise ValueError(f"{line}Line에 {msg}" if line else msg)


def _int(ln, label, v, maxv=2147483647):
    s = _s(v).replace(",", "")
    if not s:
        return None
    try:
        n = int(Decimal(s))
    except InvalidOperation:
        _err(ln, f"{label}은(는) 숫자로 입력하세요.")
    if abs(n) > maxv:
        _err(ln, f"{label} 값이 너무 큽니다.")
    return n


def _yn(v, default="Y"):
    s = _s(v)
    return s if s in ("Y", "N") else default


def _hms(ln, label, v):
    """시각 칸 char(6) 'HHMMSS' (PB editmask '##:##:##')"""
    d = re.sub(r"[\s:]", "", _s(v))
    if not d:
        return None
    if not d.isdigit() or len(d) not in (4, 6):
        _err(ln, f"{label}은(는) '09:00' 이나 '09:00:00' 처럼 입력하세요.")
    d = d.ljust(6, "0")
    if int(d[:2]) > 23 or int(d[2:4]) > 59 or int(d[4:]) > 59:
        _err(ln, f"{label} 시각이 올바르지 않습니다.")
    return d


def fetch_tab(conn: pyodbc.Connection, tab: str, h_id: str, s_id: str, live: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": "ALL", "live_yn": live}
    out = {"dw": DW[tab], "args": args, "rows": retrieve(conn, DW[tab], args), "nested": {}, "dddw": {}}
    if tab == "tm":
        mr = [r for r in retrieve(conn, DW_MINOR_LIST, {"h_id": h_id, "s_id": s_id, "shop_id": "ALL"}) if _s(r.get("tmmr_id"))]
        out["minors"] = [{"tmmr_id": _s(r["tmmr_id"]), "tmmr_nm": _s(r.get("tmmr_nm"))} for r in mr]
        out["dddw"] = {"tmmr_id": {m["tmmr_id"]: m["tmmr_nm"] for m in out["minors"]}}
    return out


def _ids(cur, table, col, h_id, s_id) -> set:
    cur.execute(f"SELECT {col} FROM {table} WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL'", h_id, s_id)
    return {_s(r[0]) for r in cur.fetchall()}


def _save_tm(cur, h_id, s_id, rows, user, now):
    have = _ids(cur, "shop_tm", "tm_id", h_id, s_id)
    seen = set()
    ins = upd = 0
    for r in rows:
        ln = r.get("_line")
        if not _s(r.get("tm_nm")):
            _err(ln, "이름을 입력하세요!")   # PB 문구
        if not _s(r.get("tmmr_id")):
            _err(ln, "분류 입력하세요!")   # PB 문구
        tid, oid = _s(r.get("tm_id")), _s(r.get("_o_tm_id"))
        if not tid:
            _err(ln, "ID를 입력하세요!")
        if tid in seen or (tid in have and (r.get("_new") or tid != oid)):
            _err(ln, f"ID '{tid}' 는 이미 있습니다. 다른 ID 를 넣으세요.")
        seen.add(tid)
        v = {"tm_id": tid, "tm_nm": _s(r.get("tm_nm")), "tmmr_id": _s(r.get("tmmr_id")),
             "tm_fm_tm": _hms(ln, "시작 시간", r.get("tm_fm_tm")), "tm_to_tm": _hms(ln, "종료 시간", r.get("tm_to_tm")),
             "live_yn": _yn(r.get("live_yn")), "if_id": _s(r.get("if_id")) or None, "memo": _s(r.get("memo")) or None,
             "info": _s(r.get("info")) or None, "sort_no": _int(ln, "순서", r.get("sort_no"), 32767)}
        check_varchar_bytes([(f"{ln}Line {lb}", v.get(c), n) for c, (n, lb) in TM_BYTES.items()])
        if r.get("_new"):
            cols = ["h_id", "s_id", "shop_id"] + list(v) + ["cret_usrid", "cret_dt"]
            cur.execute(f"INSERT INTO shop_tm ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                        h_id, s_id, "ALL", *v.values(), user, now)
            ins += 1
        else:
            sets = ", ".join(f"{c} = ?" for c in v)
            cur.execute(f"UPDATE shop_tm SET {sets}, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND tm_id = ?",
                        *v.values(), user, now, h_id, s_id, oid or tid)
            if cur.rowcount != 1:
                _err(ln, "없는 자료입니다. 다시 조회하세요.")
            upd += 1
    return ins, upd


def _save_mr(cur, h_id, s_id, rows, user, now):
    have = _ids(cur, "shop_tm_minor", "tmmr_id", h_id, s_id)
    nxt = max([int(x) for x in have if x.isdigit() and 0 < int(x) < 999] or [0]) + 1
    seen = set()
    ins = upd = 0
    for r in rows:
        ln = r.get("_line")
        if not _s(r.get("tmmr_nm")):
            _err(ln, "이름을 입력하세요!")   # PB 문구
        oid = _s(r.get("_o_tmmr_id"))
        if r.get("_new"):   # PB: 새 줄 ID 는 항상 자동 번호
            if nxt >= 999:
                raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")
            mid = f"{nxt:02d}"
            nxt += 1
        else:
            mid = _s(r.get("tmmr_id"))
            if not mid:
                _err(ln, "ID를 입력하세요!")
            if mid != oid and mid in have:
                _err(ln, f"ID '{mid}' 는 이미 있습니다. 다른 ID 를 넣으세요.")
        if mid in seen:
            _err(ln, f"ID '{mid}' 는 이미 있습니다. 다른 ID 를 넣으세요.")
        seen.add(mid)
        v = {"tmmr_id": mid, "tmmr_nm": _s(r.get("tmmr_nm")), "live_yn": _yn(r.get("live_yn")), "if_id": _s(r.get("if_id")) or None,
             "memo": _s(r.get("memo")) or None, "info": _s(r.get("info")) or None, "sort_no": _int(ln, "순서", r.get("sort_no"), 32767)}
        check_varchar_bytes([(f"{ln}Line {lb}", v.get(c), n) for c, (n, lb) in MR_BYTES.items()])
        if r.get("_new"):
            cols = ["h_id", "s_id", "shop_id"] + list(v) + ["cret_usrid", "cret_dt"]
            cur.execute(f"INSERT INTO shop_tm_minor ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                        h_id, s_id, "ALL", *v.values(), user, now)
            ins += 1
        else:
            sets = ", ".join(f"{c} = ?" for c in v)
            cur.execute(f"UPDATE shop_tm_minor SET {sets}, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND tmmr_id = ?",
                        *v.values(), user, now, h_id, s_id, oid or mid)
            if cur.rowcount != 1:
                _err(ln, "없는 자료입니다. 다시 조회하세요.")
            upd += 1
    return ins, upd


def save(conn: pyodbc.Connection, tab: str, h_id: str, s_id: str, rows: list, user: str) -> dict:
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    try:
        ins, upd = (_save_tm if tab == "tm" else _save_mr)(cur, h_id, s_id, rows, user, now)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


def delete(conn: pyodbc.Connection, tab: str, h_id: str, s_id: str, row: dict) -> dict:
    table, col = ("shop_tm", "tm_id") if tab == "tm" else ("shop_tm_minor", "tmmr_id")
    key = _s(row.get(f"_o_{col}")) or _s(row.get(col))
    if not key:
        raise ValueError("선택된 항목이 없습니다.")
    cur = conn.cursor()
    try:
        cur.execute(f"DELETE FROM {table} WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND {col} = ?", h_id, s_id, key)
        n = cur.rowcount
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    if n != 1:
        raise ValueError("없는 자료입니다. 다시 조회하세요.")
    return {"deleted": n}
