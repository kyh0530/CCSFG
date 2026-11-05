"""
bsn_close_db.py  –  마감 관리 공용 DB 모듈 (환경관리 > 등록 마감 관리 · 근태 마감 관리)  [CCSFG 2026-11-05]

표 BS_BSN_CLOSE (PK h, s, shop, bsn_dt · 10만여 행). 두 PB 창이 같은 틀(탭 '매장별 마감 관리' · '월별 마감 현황')이고 바꾸는 칸만 다르다.
  kind 'bsn' — PB w_bsn_close     (등록 마감 관리) : bbc_st      d_bsn_close_day_cret / d_bsn_close_month_cret
  kind 'suw' — PB w_bsn_close_suw (근태 마감 관리) : bbc_suw_st  d_bsn_close_day_cret_suw / d_bsn_close_month_cret_suw
사용: business/bsn_close_router.py (등록 마감 관리), business/bsn_close_suw_router.py (근태 마감 관리)

1 매장별 마감 관리 (그날 매장별 줄 — 브랜드별 · 매장 목록 IN 으로 PK 탐색)
   bsn: 입력 매장(새 줄)·상태(bbc_st 자동마감 Y / 수동마감 T / 마감해제 M), 매장 정보(shop.memo) 보기만, 새 줄 info '등록마감관리'
        저장 info 'CC_COP'(해제)/'CC_CCL'(그 밖) (PB ue_dw_validation)
   suw: 입력 매장(새 줄)·마감해제(bbc_suw_st 체크 on 'M' / off 'Y')·Memo, 새 줄 bbc_st 'M', info 'CC_EOP'/'CC_ECL'
   공통: 새 줄 bbc_ccu_id = 사용자, cret / 고친 줄 info 뒤에 '구분(사용자 시각)' 붙이기(200자 오른쪽)·mod
         저장 뒤 f_bsn_close(…, 'M') — 본사가 마감 관리를 쓰면 그날 본사 전체 줄 bbc_st = 'M' (bsn_freeform_db.close_reopen)
2 월별 마감 현황 (매장 × 1~31일 '마감'/'해제', 칸 클릭 해제 ↔ 마감, 날짜 머리 = 전 매장)
   bsn 칸(PB SQL): 그 달 본사 전체 줄이 있는 날만 — 매장 bbc_st Y → 마감 · M → 해제 · 없으면 본사 줄이 Y/M 이면 마감
        매장은 그 달 본사 전체 줄이 하나라도 있어야 보임(PB JOIN + 기간), 매장 정보(shop.memo) 칸
   suw 칸(PB SQL): 그날 매장 줄이 있고 본사 줄도 있을 때만 — 본사 Y → 마감, 아니면 매장 bbc_suw_st Y → 마감 · M → 해제
        매장은 본사 전체 줄이 (기간 상관없이) 하나라도 있으면 보임
   저장: 바뀐 칸만 — 줄 없으면 INSERT(그 칸, bbc_ccu_id, live Y, cret, info) / 있으면 UPDATE(그 칸, info 붙이기, mod)
         bsn info 'CC_MOP'/'CC_MCL', suw 'CC_EOP'/'CC_ECL', 해제한 날짜마다 f_bsn_close 'M'
권한(PB open): 관리자·대리점·본사 계정(A·P·H, CC 포함)
웹에서 바로잡은 것:
  - 새 줄 중복 확인: PB 는 줄이 없을 때 '기존에 저장한 데이터가 있습니다'를 내고 있을 때 넣으려다 키 오류(조건이 거꾸로) → 웹은 줄이 있으면 막음
  - 새 줄 확인을 위쪽 매장(PB dw_shop.shop_id, '전체'일 수 있음)이 아니라 그 줄의 매장으로
  - 월별 해제의 본사 줄 'M': PB 는 반복이 끝난 뒤의 날짜 하나(말일 다음 날짜는 잘못된 날짜)에만 → 웹은 해제한 날짜마다
  - 월별 [삭제](PB: 근무 스케줄 삭제 — 다른 화면에서 복사된 코드, 이 표에는 해당 칸이 없음)는 뺌
  - 월별 SQL: 근태용 PB SQL 은 본사 전체 줄을 기간 없이 모두 붙여 무거움 → 기간으로 줄여 읽고 Python 에서 같은 규칙으로
"""

import calendar
from datetime import date, datetime

import pyodbc

from business.bsn_freeform_db import close_reopen
from common_db import brand_ids_for_seek, check_varchar_bytes, shop_ids_for_seek

KINDS = {
    "bsn": {"col": "bbc_st", "dw_day": "d_bsn_close_day_cret", "dw_month": "d_bsn_close_month_cret",
            "day_chk": ("CC_COP", "CC_CCL"), "month_chk": ("CC_MOP", "CC_MCL"), "states": ("Y", "T", "M")},
    "suw": {"col": "bbc_suw_st", "dw_day": "d_bsn_close_day_cret_suw", "dw_month": "d_bsn_close_month_cret_suw",
            "day_chk": ("CC_EOP", "CC_ECL"), "month_chk": ("CC_EOP", "CC_ECL"), "states": ("M", "Y")},
}
_KEY = "h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?"
_COLS = ["h_id", "s_id", "b_id", "shop_id", "bsn_dt", "bbc_st", "bbc_ccu_id", "bbc_bsn_st", "bbc_suw_st", "bbc_so_st", "bbc_eps_st",
         "bbc_bsn_mod_dt", "bbc_suw_mod_dt", "bbc_so_mod_dt", "bbc_eps_mod_dt", "live_yn", "if_id", "memo", "info", "sort_no",
         "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"]


def _d(s) -> datetime:
    if isinstance(s, datetime):
        return s
    if isinstance(s, date):
        return datetime(s.year, s.month, s.day)
    return datetime.strptime(str(s)[:10], "%Y-%m-%d")


def _iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else v


def _shop_map(conn, h_id: str, s_id: str) -> dict:
    """매장 ID → 이름 (PB bs_bsn_close_shop_id 드롭다운 — 브랜드의 매장)"""
    cur = conn.cursor()
    if s_id:
        cur.execute("SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? ORDER BY sort_no, shop_nm", h_id, s_id)
    else:
        cur.execute("SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? ORDER BY sort_no, shop_nm", h_id)
    return {str(r[0]).strip(): str(r[1] or "").strip() for r in cur.fetchall()}


def fetch_day(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, day: str) -> dict:
    """PB d_bsn_close_day_cret(_suw) — 브랜드별 · 매장 목록 IN 으로 PK 탐색 (PB 는 매장·브랜드 CASE 식)"""
    k = KINDS[kind]
    d = _d(day)
    rows = []
    cur = conn.cursor()
    for s in brand_ids_for_seek(conn, h_id, s_id):
        shops = shop_ids_for_seek(conn, h_id, s, shop_id or "ALL")
        if not shops:
            continue
        cur.execute(f"""SELECT {', '.join('c.' + c for c in _COLS)}, shop.memo
                          FROM bs_bsn_close c WITH(NOLOCK)
                          JOIN shop WITH(NOLOCK) ON shop.h_id = c.h_id AND shop.s_id = c.s_id AND shop.shop_id = c.shop_id
                         WHERE c.h_id = ? AND c.s_id = ? AND c.shop_id IN ({', '.join('?' * len(shops))}) AND c.bsn_dt = ?""",
                    h_id, s, *shops, d)
        for r in cur.fetchall():
            row = {"bs_bsn_close_" + c: _iso(v) for c, v in zip(_COLS, r)}
            row["shop_memo"] = r[len(_COLS)]
            rows.append(row)
    return {"dw": k["dw_day"], "args": {"fm_dt": d.strftime("%Y-%m-%d")}, "rows": rows,
            "dddw": {"bs_bsn_close_shop_id": _shop_map(conn, h_id, s_id)}, "nested": {}}


def save_day(conn: pyodbc.Connection, kind: str, h_id: str, user_id: str, day: str, rows: list) -> dict:
    """rows: [{_line, _new, s_id, shop_id, st(바꾸는 칸 값), memo(근태만)}]"""
    k = KINDS[kind]
    col = k["col"]
    d = _d(day)
    cur = conn.cursor()
    ins = upd = 0
    try:
        seen = set()
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            s_id, shop = str(r.get("s_id") or "").strip(), str(r.get("shop_id") or "").strip()
            if not s_id:
                raise ValueError("브랜드를 선택하세요.")   # PB f_msg(402)
            if not shop or shop == "ALL":
                raise ValueError(f"{ln}Line 매장을 고르세요.")
            st = str(r.get("st") or "").upper()
            if kind == "suw":
                st = "M" if st == "M" else "Y"
            elif st not in k["states"]:
                raise ValueError(f"{ln}Line 상태를 고르세요.")
            memo = None
            if kind == "suw":
                memo = str(r.get("memo") or "").strip() or None
                if memo:
                    check_varchar_bytes([(f"{ln}Line Memo", memo, 200)])
            chk = k["day_chk"][0] if st == "M" else k["day_chk"][1]
            if r.get("_new"):
                kk = (s_id.upper(), shop.upper())
                if kk in seen:
                    raise ValueError(f"{ln}Line 같은 매장이 두 번 있습니다.")
                seen.add(kk)
                cur.execute(f"SELECT COUNT(*) FROM bs_bsn_close WITH(NOLOCK) WHERE {_KEY}", h_id, s_id, shop, d)
                if cur.fetchone()[0]:
                    raise ValueError("기존에 저장한 데이터가 있습니다.\n기존 데이터를 수정하시기 바랍니다.")   # PB 문구
                if kind == "suw":   # PB ue_new: bbc_st 'M', bbc_suw_st 'M'
                    cur.execute("""INSERT INTO bs_bsn_close (h_id, s_id, b_id, shop_id, bsn_dt, bbc_st, bbc_suw_st, bbc_ccu_id, live_yn, memo, info,
                                                             cret_usrid, cret_dt)
                                   VALUES (?, ?, NULL, ?, ?, 'M', ?, ?, 'Y', ?, ?, ?, GETDATE())""",
                                h_id, s_id, shop, d, st, user_id, memo, chk, user_id)
                else:
                    cur.execute("""INSERT INTO bs_bsn_close (h_id, s_id, b_id, shop_id, bsn_dt, bbc_st, bbc_ccu_id, live_yn, info, cret_usrid, cret_dt)
                                   VALUES (?, ?, NULL, ?, ?, ?, ?, 'Y', ?, ?, GETDATE())""",
                                h_id, s_id, shop, d, st, user_id, chk, user_id)
                ins += 1
            else:
                extra, p = (", memo = ?", [memo]) if kind == "suw" else ("", [])
                cur.execute(f"""UPDATE bs_bsn_close
                                   SET {col} = ?{extra},
                                       info = RIGHT(ISNULL(info, '') + ? + '(' + ? + ' ' + CONVERT(varchar(19), GETDATE(), 120) + ')', 200),
                                       mod_usrid = ?, mod_dt = GETDATE()
                                 WHERE {_KEY}""", st, *p, chk, user_id, user_id, h_id, s_id, shop, d)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        close_reopen(conn, h_id, d)   # PB f_bsn_close(…, fm_dt, 'M', …) — 수정했다는 기록
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


def fetch_month(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, ym: str) -> dict:
    k = KINDS[kind]
    y, m = int(ym[:4]), int(ym[5:7])
    last = calendar.monthrange(y, m)[1]
    fm, to = datetime(y, m, 1), datetime(y, m, last)
    cur = conn.cursor()
    out = {"dw": k["dw_month"], "args": {"fm_dt": fm.strftime("%Y-%m-%d"), "to_dt": to.strftime("%Y-%m-%d")}, "rows": [], "nested": {}}
    cur.execute("SELECT bsn_dt, ISNULL(bbc_st, '') FROM bs_bsn_close WITH(NOLOCK) "
                "WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND bsn_dt BETWEEN ? AND ?", h_id, fm, to)
    hq = {r[0].day: r[1] for r in cur.fetchall()}
    if kind == "bsn":
        if not hq:   # PB: 그 달 본사 전체 줄과 JOIN — 없으면 매장도 안 나옴
            return out
    else:
        cur.execute("SELECT TOP 1 1 FROM bs_bsn_close WITH(NOLOCK) WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL'", h_id)
        if not cur.fetchone():   # PB: 본사 전체 줄(기간 상관없이)과 JOIN
            return out
    for s in brand_ids_for_seek(conn, h_id, s_id):
        sql = ("SELECT shop_id, ISNULL(if_id, ''), shop_nm, ISNULL(sort_no, 0), ISNULL(memo, '') FROM shop WITH(NOLOCK) "
               "WHERE h_id = ? AND s_id = ? AND live_yn = 'Y'")
        p = [h_id, s]
        if shop_id and shop_id != "ALL":
            sql += " AND shop_id = ?"
            p.append(shop_id)
        cur.execute(sql, *p)
        shops = cur.fetchall()
        if not shops:
            continue
        ids = [r[0] for r in shops]
        cur.execute(f"""SELECT shop_id, bsn_dt, {k['col']} FROM bs_bsn_close WITH(NOLOCK)
                         WHERE h_id = ? AND s_id = ? AND shop_id IN ({', '.join('?' * len(ids))}) AND bsn_dt BETWEEN ? AND ?""",
                    h_id, s, *ids, fm, to)
        mine = {(sh, dt.day): (st or "") for sh, dt, st in cur.fetchall()}
        for sh, if_id, nm, srt, memo in shops:
            row = {"flag": "N", "h_id": h_id, "s_id": s, "shop_id": sh, "su_if_id": if_id, "shop_shop_nm": nm, "shop_memo": memo,
                   "sort_no": int(srt or 0), "max_day": last}
            for dd in range(1, 32):
                v = ""
                if dd in hq:
                    st = mine.get((sh, dd))
                    if kind == "bsn":   # PB d_bsn_close_month_cret
                        v = "마감" if st == "Y" else "해제" if st == "M" else ("마감" if hq[dd] in ("Y", "M") else "")
                    elif st is not None:   # PB d_bsn_close_month_cret_suw — 매장 줄이 있을 때만
                        v = "마감" if hq[dd] == "Y" else ("마감" if st == "Y" else "해제" if st == "M" else "")
                row[f"suws_dt_{dd:02d}"] = v
            out["rows"].append(row)
    return out


def save_month(conn: pyodbc.Connection, kind: str, h_id: str, user_id: str, ym: str, changes: list) -> dict:
    """changes: [{s_id, shop_id, day, value '마감'|'해제'}] — 화면이 바꾼 칸만"""
    k = KINDS[kind]
    col = k["col"]
    y, m = int(ym[:4]), int(ym[5:7])
    last = calendar.monthrange(y, m)[1]
    cur = conn.cursor()
    ins = upd = 0
    reopen = set()
    try:
        for c in changes or []:
            s_id, shop = str(c.get("s_id") or "").strip(), str(c.get("shop_id") or "").strip()
            day = int(c.get("day") or 0)
            if not s_id or not shop or not 1 <= day <= last:   # PB: max_day 넘는 날은 건너뜀
                continue
            val = str(c.get("value") or "")
            if val not in ("마감", "해제"):
                continue
            st, chk = ("M", k["month_chk"][0]) if val == "해제" else ("Y", k["month_chk"][1])
            d = datetime(y, m, day)
            if st == "M":
                reopen.add(d)
            cur.execute(f"SELECT COUNT(*) FROM bs_bsn_close WITH(NOLOCK) WHERE {_KEY}", h_id, s_id, shop, d)
            if not cur.fetchone()[0]:
                cur.execute(f"""INSERT INTO bs_bsn_close (h_id, s_id, b_id, shop_id, bsn_dt, {col}, bbc_ccu_id, live_yn, cret_usrid, cret_dt, info)
                                VALUES (?, ?, NULL, ?, ?, ?, ?, 'Y', ?, GETDATE(), ?)""", h_id, s_id, shop, d, st, user_id, user_id, chk)
                ins += 1
            else:
                cur.execute(f"""UPDATE bs_bsn_close
                                   SET {col} = ?, mod_dt = GETDATE(), mod_usrid = ?,
                                       info = RIGHT(ISNULL(info, '') + ? + '(' + ? + CONVERT(varchar(20), GETDATE(), 120) + ')', 200)
                                 WHERE {_KEY}""", st, user_id, chk, user_id, h_id, s_id, shop, d)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for d in sorted(reopen):   # PB: 해제가 하나라도 있으면 f_bsn_close(…, 'M', 'ALL') — 웹은 해제한 날짜마다
            close_reopen(conn, h_id, d)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}
