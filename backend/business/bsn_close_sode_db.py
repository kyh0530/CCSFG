"""
bsn_close_sode_db.py  –  등록 마감 관리 > 발주 미수 마감관리 탭 DB 모듈  [CCSFG 2026-11-05]

PB 원본: w_bsn_close (ccshop.pbl) tabpage_3 — d_sorder_deposit_settle_cret(h, trd_id, sode_id) · 표 SORDER_DEPOSIT_SETTLE (PK h·s·shop·sode_id·trd_id, 10만여 행)
  본사 정산 줄(s·shop 'ALL') — 집계년월(sode_id YYYYMM)·업체(고르지 않으면 전체)·결제일(trd_crg_dt) 거르기('!' 로 시작하면 아닌 것)
  입력: 삭제(live_yn 체크 on 'N')·형태(sode_st 해제 O / 마감 C)·Memo, 더블클릭 '선택 라인 부터 체크를 바꾸시겠습니까?'(삭제 칸)
  [마감](PB ue_sode_close): 그 달 업체별 발주 금액 + 매장 정산 금액을 계산해 화면 줄에 채움 → 확인 후 [저장]
    발주 금액 = SO_GOODS 실금액 합 — 정산 업체(TRADER 본사 공통·trd_deposit_yn 'Y'·사용 중)의 정산 기간
                (시작: trd_deposit_fm_dt 가 비거나 '01' 이면 그달 1일, 아니면 전달 그 일 / 끝: trd_deposit_to_dt 가 비거나 '32' 면 말일, 아니면 그달 그 일)
    정산 금액 = SORDER_DEPOSIT_SETTLE 그 달·사용 중·형태가 마감(C) 아닌 줄의 합
    업체 줄이 있으면 금액·형태 C·mod, 없으면 새 줄(h·ALL·ALL·업체·년월·형태 C·공급/세액/면세 0·사용 Y·cret)
  [저장]: 삭제 체크된 줄이 있으면 'NLine에 삭제 요청 자료가 있습니다. 삭제 기능 선행 후 저장 하시기 바랍니다.'(PB)
  [삭제]: 삭제 체크한 줄을 확인 후 바로 지움(체크가 없으면 '자료를 지우시려면 삭제 항목을 체크 하시기 바랍니다.')
웹에서 바꾼 것:
  - 발주 금액 SQL: PB 는 SO_GOODS 를 본사 조건만으로 읽어(790만 행 표) 정산 기간 식으로 거름 → 브랜드별로 나누고 발주일 바깥 범위(전달 1일 ~ 그달 말일)를 더해
    (본사, 브랜드, 발주일) 인덱스로 찾게 함 — 정산 기간이 그 범위 안이라 결과 같음, 값은 문자열로 붙이지 않고 바인딩
  - PB 문구 오타 '삭제 황목' → '삭제 항목'
"""

import calendar
from datetime import datetime, timedelta

import pyodbc

from common_db import brand_ids_for_seek, check_varchar_bytes
from pbdw import pbdw_db

DW = "d_sorder_deposit_settle_cret"
_KEY = "h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND sode_id = ? AND trd_id = ?"


def _ym(sode_id: str):
    y, m = int(sode_id[:4]), int(sode_id[4:6])
    return y, m, calendar.monthrange(y, m)[1]


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, trd_id: str, sode_id: str) -> dict:
    args = {"h_id": h_id, "trd_id": trd_id or "", "sode_id": sode_id}
    rows = []
    for r in pbdw_db.retrieve(conn, DW, args):
        r = dict(r)
        for k, v in r.items():
            if hasattr(v, "isoformat"):
                r[k] = v.isoformat()
        rows.append(r)
    cur = conn.cursor()   # PB idwc_trd_id3.retrieve(h, s, 'ALL') — 업체 고르기
    if s_id:
        cur.execute("SELECT trd_id, trd_nm FROM trader WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND live_yn = 'Y' "
                    "ORDER BY trd_nm", h_id, s_id)
    else:
        cur.execute("SELECT trd_id, MAX(trd_nm) FROM trader WITH(NOLOCK) WHERE h_id = ? AND shop_id = 'ALL' AND live_yn = 'Y' "
                    "GROUP BY trd_id ORDER BY MAX(trd_nm)", h_id)
    traders = [{"trd_id": str(a).strip(), "trd_nm": str(b or "").strip()} for a, b in cur.fetchall()]
    return {"dw": DW, "args": args, "rows": rows, "traders": traders, "nested": {}}


def compute(conn: pyodbc.Connection, h_id: str, trd_id: str, sode_id: str, trd_crg_dt: str = "") -> list:
    """PB ue_sode_close — 업체별 [{trd_id, sode_amt, so_amt}] (저장은 하지 않음)"""
    y, m, last = _ym(sode_id)
    ym_ = f"{y:04d}-{m:02d}-"
    first = datetime(y, m, 1)
    outer_fm = (first - timedelta(days=1)).replace(day=1)               # 전달 1일 (정산 시작일이 가장 이를 때)
    month_end = datetime(y, m, last, 23, 59, 59, 997000)              # PB DATEADD(MS, -3, 다음달 1일)
    cur = conn.cursor()
    so = {}
    for s in brand_ids_for_seek(conn, h_id, ""):
        sql = f"""SELECT t.trd_id, SUM(g.sog_real_amt)
                    FROM so_goods g WITH(NOLOCK)
                    JOIN trader t WITH(NOLOCK) ON g.h_id = t.h_id AND g.s_id = t.s_id AND g.trd_id = t.trd_id
                   WHERE g.h_id = ? AND g.s_id = ? AND g.so_dt BETWEEN ? AND ?
                     AND t.shop_id = 'ALL' AND ISNULL(t.trd_deposit_yn, 'N') = 'Y' AND t.live_yn = 'Y' AND g.live_yn = 'Y'
                     AND g.so_dt >= CASE WHEN ISNULL(t.trd_deposit_fm_dt, '01') = '01' THEN CONVERT(datetime, ? + ISNULL(t.trd_deposit_fm_dt, '01'))
                                         ELSE DATEADD(month, -1, CONVERT(datetime, ? + t.trd_deposit_fm_dt)) END
                     AND g.so_dt <= CASE WHEN ISNULL(t.trd_deposit_to_dt, '32') = '32' THEN ?
                                         ELSE CONVERT(datetime, ? + ISNULL(t.trd_deposit_to_dt, '01')) END"""
        p = [h_id, s, outer_fm, month_end, ym_, ym_, month_end, ym_]
        if trd_id:
            sql += " AND g.trd_id = ?"
            p.append(trd_id)
        if trd_crg_dt:
            sql += " AND t.trd_crg_dt = ?"
            p.append(trd_crg_dt)
        cur.execute(sql + " GROUP BY t.trd_id", *p)
        for t, a in cur.fetchall():
            so[str(t).strip()] = so.get(str(t).strip(), 0) + float(a or 0)
    sql = ("SELECT trd_id, SUM(sode_amt) FROM sorder_deposit_settle WITH(NOLOCK) WHERE h_id = ? AND sode_id = ? AND live_yn = 'Y' "
           "AND ISNULL(sode_st, '') <> 'C'")
    p = [h_id, sode_id]
    if trd_id:
        sql += " AND trd_id = ?"
        p.append(trd_id)
    cur.execute(sql + " GROUP BY trd_id", *p)
    de = {str(t).strip(): float(a or 0) for t, a in cur.fetchall()}
    out = []
    for t in sorted(set(so) | set(de)):
        n = (lambda v: int(v) if v == int(v) else v)
        out.append({"trd_id": t, "sode_amt": n(de.get(t, 0)), "so_amt": n(so.get(t, 0))})
    return out


def _num(label, v):
    try:
        x = float(str(v if v is not None else 0).replace(",", "") or 0)
    except ValueError:
        raise ValueError(f"{label}은(는) 숫자로 입력하세요.") from None
    return x


def save(conn: pyodbc.Connection, h_id: str, user_id: str, sode_id: str, rows: list, deletes: list) -> dict:
    """rows: [{_line, _new, trd_id, sode_amt, so_real_amt, sode_st, memo, live_yn}] · deletes: [trd_id]"""
    cur = conn.cursor()
    ins = upd = dele = 0
    try:
        for t in deletes or []:
            cur.execute(f"DELETE sorder_deposit_settle WHERE {_KEY}", h_id, sode_id, str(t))
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for i, r in enumerate(rows or [], 1):   # PB ue_save — 삭제 체크 줄이 있으면 저장 안 함
            if str(r.get("live_yn") or "Y").upper() == "N":
                raise ValueError(f"{r.get('_line') or i}Line에 삭제 요청 자료가 있습니다.\n삭제 기능 선행 후 저장 하시기 바랍니다.")
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            trd = str(r.get("trd_id") or "").strip()
            if not trd:
                raise ValueError(f"{ln}Line 업체를 알 수 없습니다. 다시 조회하세요.")
            st = str(r.get("sode_st") or "").upper() or None
            if st not in (None, "O", "C"):
                raise ValueError(f"{ln}Line 형태를 확인하세요.")
            memo = str(r.get("memo") or "").strip() or None
            if memo:
                check_varchar_bytes([(f"{ln}Line Memo", memo, 200)])
            amt, so_amt = _num(f"{ln}Line 정산금액", r.get("sode_amt")), _num(f"{ln}Line 발주금액", r.get("so_real_amt"))
            if r.get("_new"):
                cur.execute(f"SELECT COUNT(*) FROM sorder_deposit_settle WITH(NOLOCK) WHERE {_KEY}", h_id, sode_id, trd)
                if cur.fetchone()[0]:
                    raise ValueError(f"{ln}Line 업체 {trd} 는 이미 있습니다. 다시 조회하세요.")
                cur.execute("INSERT INTO sorder_deposit_settle (h_id, s_id, shop_id, trd_id, sode_id, sode_st, sode_amt, so_real_amt, so_vos_amt, "
                            "so_tax_amt, so_taxf_amt, memo, live_yn, cret_usrid, cret_dt) "
                            "VALUES (?, 'ALL', 'ALL', ?, ?, ?, ?, ?, 0, 0, 0, ?, 'Y', ?, GETDATE())",
                            h_id, trd, sode_id, st or "C", amt, so_amt, memo, user_id)
                ins += 1
            else:
                cur.execute(f"UPDATE sorder_deposit_settle SET sode_st = ?, sode_amt = ?, so_real_amt = ?, memo = ?, mod_usrid = ?, mod_dt = GETDATE() "
                            f"WHERE {_KEY}", st, amt, so_amt, memo, user_id, h_id, sode_id, trd)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}
