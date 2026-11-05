"""
bsn_mst_term_avg_rpt_db.py  –  매장별 실적분석 DB 모듈 (경영관리 > 매장별 실적분석)  [CCSFG 2026-10-21]

PB 원본: w_bsn_mst_term_avg_rpt (ccBussiness_Etc.pbl) — 보이는 탭 2개
  탭1 '매장별 실적보고'        d_bsn_mst_term_avg_rpt_prt_shinhwa (h, s, b, shop, fm, to) — 인쇄형 보고서(PbReport)
  탭2 '인건비, 구매비 등록'    d_bs_bsn_info_cret — 저장 화면이라 CLAUDE.md §25 S 결과 후 (이번엔 없음)
  PB 기간: 시작일(em_fm)만 보이고 끝(em_to)은 숨김 → 창을 연 날(오늘). 브랜드 검사는 PB 에서 주석 처리(빈값 허용)

DB 부하 (CLAUDE.md §22):
  하위 쿼리 대부분(일평균 매출·시식·적립·미수/선수·봉사료·근태)은 SQL Server 가 바깥 SHOP 의 본사·브랜드·매장 조건을 안으로 밀어 넣어 Seek.
  [2026-10-22 정정] 2026-10-21 비교는 값을 SQL 에 직접 넣은 계획이라 같아 보였다. 값 바인딩과 같은 계획(docs/tools/perfaudit.py)으로 보면
  구매비의 입출금 부분(EXPENSE_ENTRY, UNION 아래쪽)은 본사·브랜드까지만 찾음 → OVERRIDE_SQL 로 그 부분에만 본사·브랜드·매장 조건 추가
  (결과 같음: BBI 는 바깥 SHOP 과 (h, s, shop) 으로만 이어 붙는다). 바깥 매장 CASE 는 매장 목록 IN.
  브랜드가 비면 브랜드별로 나눠 조회(common_db.brand_ids_for_seek) — 화면(PbReport)이 PB sort·group 으로 다시 정렬.
"""

import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = "d_bsn_mst_term_avg_rpt_prt_shinhwa"

_EPSE_AT = "AND EPSE.BSN_DT BETWEEN :fm_dt AND :to_dt"
_EPSE_ADD = ("AND EPSE.H_ID = :H_ID AND EPSE.S_ID = :S_ID "
             "AND EPSE.SHOP_ID = CASE :SHOP_ID WHEN 'ALL' THEN EPSE.SHOP_ID ELSE :SHOP_ID END ")
_sql = load_spec(DW)["retrieve"]
assert _sql.count(_EPSE_AT) == 1, f"{DW}: 입출금 기간 조건을 찾지 못함 — PB 원본이 바뀌었는지 확인"
pbdw_db.OVERRIDE_SQL[DW] = _sql.replace(_EPSE_AT, _EPSE_ADD + _EPSE_AT)


def fetch_report(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
        if not ids:
            continue
        args = {"h_id": h_id, "s_id": sid, "b_id": b_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        rows += pbdw_db.retrieve(conn, DW, args, seek_shops=ids)
    args = {"h_id": h_id, "s_id": s_id, "b_id": b_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}


# ───────── 탭 '인건비, 구매비 등록' (d_bs_bsn_info_cret) — [2026-10-23 사용자 지시: S 결과 없이 저장 화면 진행] ─────────
# PB: 조회 (h, s, shop, 기간) BS_BSN_INFO + 매장명. 표에서 고칠 수 있는 칸 = 구매비·인건비·근무인원(나머지 tabsequence 32766).
#     새 줄은 엑셀로만(화면 안내 'A:브랜드ID B:매장ID C:일자 D:구매비 E:인건비 F:근무인원', '2라인부터') — 새 줄 h_id·cret_*·live_yn 'Y',
#     브랜드 ID 가 없으면 'N Line에 브랜드 ID를 입력하세요.', 고친 줄 mod_*, [삭제] = 바로 저장. 키 (h, s, shop, bsn_dt).
#     PB 는 같은 키 새 줄이면 DB 키 중복 오류로 저장 실패 → 여기서는 저장 전에 알기 쉬운 안내로 막는다.
DW_INFO = "d_bs_bsn_info_cret"
_INFO_NUM = {"bbi_so_amt": ("구매비", 9999999999.99), "bbi_suw_amt": ("인건비", 9999999999.99), "bbi_suw_cnt": ("근무인원", 2147483647)}


def fetch_info(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW_INFO, args, seek_shops=pbdw_db.seek_shops_for(conn, DW_INFO, h_id, s_id, shop_id))
    keep = {"s_id", "shop_id", "shop_shop_nm", "bsn_dt", "cret_dt", "cret_usrid", "mod_dt", "mod_usrid", *_INFO_NUM}
    return {"rows": [{k: v for k, v in r.items() if k in keep} for r in rows]}


def _info_num(label: str, v, limit, is_int: bool):
    if v is None or str(v).strip() == "":
        return None
    try:
        f = float(str(v).replace(",", ""))
    except (TypeError, ValueError):
        raise ValueError(f"{label}은(는) 숫자만 입력할 수 있습니다. ('{v}')") from None
    if is_int and f != int(f):
        raise ValueError(f"{label}은(는) 정수만 입력할 수 있습니다. ('{v}')")
    if abs(f) > limit:
        raise ValueError(f"{label} 값이 너무 큽니다. ('{v}')")
    return int(f) if is_int else round(f, 2)


def save_info(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, deletes: list, scope_check=None) -> dict:
    """rows: [{s_id, shop_id, bsn_dt(YYYY-MM-DD), _new, bbi_so_amt, bbi_suw_amt, bbi_suw_cnt}] / deletes: [{s_id, shop_id, bsn_dt}]"""
    import re as _re
    upd = ins = dele = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            s_id = str(r.get("s_id") or "").strip()
            shop = str(r.get("shop_id") or "").strip()
            dt = str(r.get("bsn_dt") or "").strip()[:10]
            if not s_id:
                raise ValueError(f"{i}Line에 브랜드 ID를 입력하세요.")      # PB 문구
            if not shop:
                raise ValueError(f"{i}Line에 매장 ID를 입력하세요.")
            if not _re.fullmatch(r"\d{4}-\d{2}-\d{2}", dt):
                raise ValueError(f"{i}Line 일자는 YYYY-MM-DD(예: 2026-10-01) 로 입력하세요. ({r.get('bsn_dt')})")
            if scope_check:
                scope_check(h_id, s_id, shop)
            line = f"{i}Line({shop} {dt})"
            vals = {k: _info_num(f"{line} {lb}", r.get(k), lim, k == "bbi_suw_cnt") for k, (lb, lim) in _INFO_NUM.items() if k in r}
            if r.get("_new"):
                cur.execute("SELECT COUNT(*) FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop)
                if not cur.fetchone()[0]:
                    raise ValueError(f"{line} 브랜드 ID·매장 ID 가 등록된 매장이 아닙니다. ({s_id} / {shop})")
                cur.execute("SELECT COUNT(*) FROM bs_bsn_info WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?",
                            h_id, s_id, shop, dt)
                if cur.fetchone()[0]:
                    raise ValueError(f"{line} 은(는) 이미 등록되어 있습니다. 조회한 뒤 표에서 고쳐 주세요.")
                cols = list(vals.keys())
                cur.execute(
                    f"INSERT INTO bs_bsn_info (h_id, s_id, shop_id, bsn_dt, live_yn, cret_usrid, cret_dt{''.join(', ' + c for c in cols)}) "
                    f"VALUES (?, ?, ?, ?, 'Y', ?, GETDATE(){''.join(', ?' for _ in cols)})",
                    h_id, s_id, shop, dt, user_id, *[vals[c] for c in cols])
                ins += 1
            elif vals:
                sets = ", ".join(f"{c} = ?" for c in vals)
                cur.execute(f"UPDATE bs_bsn_info SET {sets}, mod_usrid = ?, mod_dt = GETDATE() "
                            "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?",
                            *vals.values(), user_id, h_id, s_id, shop, dt)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for d in deletes or []:
            s_id, shop = str(d.get("s_id") or "").strip(), str(d.get("shop_id") or "").strip()
            dt = str(d.get("bsn_dt") or "").strip()[:10]
            if not (s_id and shop and _re.fullmatch(r"\d{4}-\d{2}-\d{2}", dt)):
                raise ValueError("삭제할 줄의 키가 없습니다.")
            if scope_check:
                scope_check(h_id, s_id, shop)
            cur.execute("DELETE FROM bs_bsn_info WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?", h_id, s_id, shop, dt)
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd, "inserted": ins, "deleted": dele}
