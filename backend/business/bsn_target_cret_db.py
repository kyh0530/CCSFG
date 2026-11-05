"""
bsn_target_cret_db.py  –  영업 목표 분석 DB 모듈 (경영관리 > 영업 목표 분석)  [CCSFG 2026-10-22]

PB 원본: w_bsn_target_cret (ccBussiness_Etc.pbl) — 탭 4개 중 보이는 탭 3개
  탭1 '목표 조회'   라디오로 양식을 바꾼다 (ue_retrieve · rb_1~rb_4 clicked)
        매출   d_bsn_target_rtv  (h, s, shop, 연도)          — 그래프(3년) + 하위 d_bsn_target_bm_grid
        자재   d_bsn_target_rtv1 (h, s, shop, 연도, 'RES')   — 그래프(2년) + 하위 d_bsn_target_bm_grid1
        인건비 d_bsn_target_rtv1 (h, s, shop, 연도, 'EMP')   — 하위 양식을 d_bsn_target_bm_grid2 로 바꿈 (PB: ldw.Object.dw_1.DataObject)
        소모품 d_bsn_target_rtv2 (h, s, shop, 연도, 'EXP')   — 하위 d_bsn_target_bm_grid3 (그래프 없음)
        매장 필수(PB f_msg 401). 그래프 기호: 연도-2 ◆ · 연도-1 ● · 연도 □ (PB SetSeriesStyle)
  탭2 '목표 등록(매장용)' — PB 에서 visible=false (안 씀)
  탭3 '목표 등록'   d_bsn_target_excel_cret — 저장 화면이라 CLAUDE.md §25 S 결과 후 (epse_admin_yn='Y' 만)
  탭4 '소모품 분석' 누적금액 d_bsn_target_repair_rtv / 전월대비 d_bsn_target_repair_rtv1 (h, s, shop, 연도, 월) — 매장 'ALL' 허용

DB 부하 (CLAUDE.md §22):
  BSN_TARGET 기본 키 (H, S, SHOP, BT_ST, BT_NO) — 매장을 고르면 Seek. 브랜드가 비면 그 매장의 브랜드를 찾아 넣는다(결과 같음:
  BSN_TARGET·원장은 SHOP 과 (h, s, shop) 로 이어 붙는다). 브랜드 CASE·매장 CASE 는 pbdw_db.simplify_case 가 같음 조건으로.
  소모품(grid3·repair): 연도 조건이 CONVERT(CHAR(4), 일자, 121) = 연도 라 일자 인덱스를 못 쓴다 → 같은 뜻의 일자 범위를 앞에 더한다
  (OVERRIDE_SQL, 원래 조건은 그대로 둠 → 결과 같음). 발주 상품(SO_GOODS 790만 행)이 매장의 전 기간을 훑지 않게.
  탭4 매장 'ALL' 은 브랜드 매장 목록 IN (seek_shops), 브랜드도 비면 브랜드별로 나눠 조회.
"""

import re

import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

KIND_DW = {   # 라디오 → (양식, bt_st, 하위 양식 바꿈)
    "bsn": ("d_bsn_target_rtv", None, None),
    "res": ("d_bsn_target_rtv1", "RES", None),
    "emp": ("d_bsn_target_rtv1", "EMP", {"dw_1": "d_bsn_target_bm_grid2"}),
    "exp": ("d_bsn_target_rtv2", "EXP", None),
}
REPAIR_DW = {"sum": "d_bsn_target_repair_rtv", "prev": "d_bsn_target_repair_rtv1"}

# 연도 조건 앞에 같은 뜻의 일자 범위 (일자 인덱스 사용)
_YEAR_EQ = re.compile(r"CONVERT\(\s*CHAR\(4\)\s*,\s*([\w.]+)\s*,\s*121\s*\)\s*=\s*(:\s*bt_no)\b", re.I)


def _year_range(sql: str) -> str:
    return _YEAR_EQ.sub(lambda m: (f"{m.group(1)} >= CONVERT(datetime, {m.group(2)} + '0101', 112) "
                                   f"AND {m.group(1)} < DATEADD(year, 1, CONVERT(datetime, {m.group(2)} + '0101', 112)) "
                                   f"AND {m.group(0)}"), sql)


for _dw in ("d_bsn_target_bm_grid3", "d_bsn_target_repair_rtv", "d_bsn_target_repair_rtv1"):
    _sql = load_spec(_dw)["retrieve"]
    assert len(_YEAR_EQ.findall(_sql)) == 4, f"{_dw}: 연도 조건 4곳을 찾지 못함 — PB 원본이 바뀌었는지 확인"
    pbdw_db.OVERRIDE_SQL[_dw] = _year_range(_sql)


def _shop_brand(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> str:
    """브랜드가 비었으면 그 매장의 브랜드 (한 곳일 때만 — 여러 브랜드에 같은 매장 ID 가 있으면 PB 처럼 비운 채)"""
    if s_id or not shop_id or shop_id == "ALL":
        return s_id
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT s_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND shop_id = ?", h_id, shop_id)
    ids = [r[0] for r in cur.fetchall()]
    return ids[0] if len(ids) == 1 else s_id


def fetch_target(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, year: str, kind: str) -> dict:
    """탭1 '목표 조회' — PbReport 용 {dw, args, rows, nested, graphSymbols}"""
    dw, bt_st, swap = KIND_DW[kind]
    s_id = _shop_brand(conn, h_id, s_id, shop_id)
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "bt_no": year}
    if bt_st:
        args["bt_st"] = bt_st
    rep = pbdw_db.build_report(conn, dw, args, nested_dw=swap)
    y = int(year)
    rep["graphSymbols"] = {"gr_1": {str(y - 2): "diamond", str(y - 1): "circle", str(y): "box"}}
    return rep


def fetch_repair(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, year: str, mm: str, kind: str) -> dict:
    """탭4 '소모품 분석' — PbGrid 용 {dw, args, rows}"""
    dw = REPAIR_DW[kind]
    s_id = _shop_brand(conn, h_id, s_id, shop_id)
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
        if not ids:
            continue
        args = {"h_id": h_id, "s_id": sid, "shop_id": shop_id, "bt_no": year, "bt_mm": mm}
        rows += pbdw_db.retrieve(conn, dw, args, seek_shops=None if shop_id != "ALL" else ids)
    return {"dw": dw, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "bt_no": year, "bt_mm": mm}, "rows": rows}


# ───────── 탭 '목표 등록' (d_bsn_target_excel_cret) — [2026-10-23 사용자 지시: S 결과 없이 저장 화면 진행] ─────────
# PB: 입출금 관리자(sct.epse_admin_yn)만 탭을 연다. 조회 = (h, s, shop, 연도) 의 BSN_TARGET(bt_st 'M', live_yn 'Y') 01~12월.
#     [저장] = DataWindow Update (키 h_id·s_id·shop_id·bt_st·bt_no) — 고친 줄 UPDATE, 새 줄 INSERT(bt_st 'M', live_yn 'Y', cret_*), [삭제] = DELETE 바로 저장.
#     [엑셀 등록](wf_excel_insert_all) = 본사 전체(브랜드 '', 매장 ALL)를 불러와 같은 (매장, 년월) 줄에 값이 있는(0 아닌) 칸만 덮고, 없으면 새 줄.
#       새 줄의 브랜드는 매장 목록(dw_shop_chk)에서 매장 ID 로 찾는다 → 여기서는 서버가 SHOP 에서 찾는다.
#       PB 엑셀 등록은 정책금액·사전품의(bt_etc_amt1·2)를 옮기지 않는다 — PB 그대로(화면 표에서 직접 고칠 수는 있음).
DW_REG = "d_bsn_target_excel_cret"
REG_COLS = ["bt_bsn_amt", "bt_res_per", "bt_emp_per", "bt_repair_amt", "bt_bsn_real_amt", "bt_res_real_per",
            "bt_emp_real_per", "bt_arbeit_real_per", "bt_repair_real_amt", "bt_etc_amt1", "bt_etc_amt2",
            "bt_2nd_bsn_amt", "bt_2nd_res_per", "bt_2nd_emp_per", "bt_2nd_repair_amt", "memo"]
# sys.columns: 금액 decimal(12,2) · 비율 decimal(5,2) · memo varchar(200)
_LIMIT = {c: (999.99 if c.endswith("_per") else 9999999999.99) for c in REG_COLS if c != "memo"}
_LABEL = {"bt_bsn_amt": "목표매출", "bt_res_per": "목표 자재율", "bt_emp_per": "목표 인건비율", "bt_repair_amt": "목표 소모품비",
          "bt_bsn_real_amt": "실매출액", "bt_res_real_per": "실자재율", "bt_emp_real_per": "실인건비율",
          "bt_arbeit_real_per": "실일용비율", "bt_repair_real_amt": "실소모품비", "bt_etc_amt1": "정책금액",
          "bt_etc_amt2": "사전품의", "bt_2nd_bsn_amt": "2차목표 매출", "bt_2nd_res_per": "2차목표 자재",
          "bt_2nd_emp_per": "2차목표 인건비", "bt_2nd_repair_amt": "2차목표 소모품비", "memo": "Memo"}
_KEEP = {"h_id", "s_id", "shop_id", "bt_st", "bt_no", "cret_usrid", "cret_dt", "mod_usrid", "mod_dt"} | set(REG_COLS)


def fetch_reg(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, year: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_bt": year}
    rows = pbdw_db.retrieve(conn, DW_REG, args, seek_shops=pbdw_db.seek_shops_for(conn, DW_REG, h_id, s_id, shop_id))
    out = []
    for r in rows:
        d = {k: v for k, v in r.items() if k in _KEEP or k in ("bsn_target_bt_etc_amt1", "bsn_target_bt_etc_amt2")}
        d["bt_etc_amt1"] = d.pop("bsn_target_bt_etc_amt1", None)
        d["bt_etc_amt2"] = d.pop("bsn_target_bt_etc_amt2", None)
        out.append(d)
    out.sort(key=lambda x: (str(x.get("shop_id") or ""), str(x.get("bt_no") or "")))
    return {"rows": out}


def _num(label: str, v, limit: float):
    if v is None or v == "":
        return None
    try:
        f = round(float(str(v).replace(",", "")), 2)
    except (TypeError, ValueError):
        raise ValueError(f"{label}은(는) 숫자만 입력할 수 있습니다. ('{v}')") from None
    if abs(f) > limit:
        raise ValueError(f"{label}은(는) {limit:,.2f} 까지 입력할 수 있습니다. ('{v}')")
    return f


def _clean(row: dict, line: str) -> dict:
    from common_db import check_varchar_bytes
    vals = {}
    for c in REG_COLS:
        if c not in row:
            continue
        if c == "memo":
            m = row.get(c)
            check_varchar_bytes([(f"{line} Memo", m, 200)])
            vals[c] = m if m not in ("",) else None
        else:
            vals[c] = _num(f"{line} {_LABEL[c]}", row.get(c), _LIMIT[c])
    return vals


def shop_brand(conn: pyodbc.Connection, h_id: str, shop_id: str) -> str:
    """매장 ID → 브랜드 (PB dw_shop_chk.find) — 없거나 여러 브랜드면 오류"""
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT s_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND shop_id = ?", h_id, shop_id)
    ids = [r[0] for r in cur.fetchall()]
    if len(ids) != 1:
        raise ValueError(f"매장 ID가 잘못 되었습니다. 확인 하시기 바랍니다.({shop_id})")
    return ids[0]


def save_reg(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, deletes: list, scope_check=None) -> dict:
    """rows: [{s_id?, shop_id, bt_no, _new: bool, 칸들…}] / deletes: [{s_id, shop_id, bt_no}] — 한 트랜잭션"""
    import re as _re
    upd = ins = dele = 0
    cur = conn.cursor()
    try:
        for i, r in enumerate(rows or [], 1):
            shop = str(r.get("shop_id") or "").strip()
            bt_no = str(r.get("bt_no") or "").strip()
            line = f"{i}번째 줄({shop} {bt_no})"
            if not shop:
                raise ValueError(f"{i}번째 줄의 매장 ID를 입력하시기 바랍니다. 매장 ID는 필수값 입니다.")
            if not _re.fullmatch(r"\d{4}(0[1-9]|1[0-2])", bt_no):
                raise ValueError(f"{line} 년월은 YYYYMM(예: 202610) 으로 입력하세요.")
            s_id = str(r.get("s_id") or "").strip() or shop_brand(conn, h_id, shop)
            if scope_check:
                scope_check(h_id, s_id, shop)
            vals = _clean(r, line)
            if r.get("_new"):
                cur.execute("SELECT COUNT(*) FROM bsn_target WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bt_st = 'M' AND bt_no = ?",
                            h_id, s_id, shop, bt_no)
                if cur.fetchone()[0]:
                    raise ValueError(f"{line} 은(는) 이미 등록되어 있습니다. 다시 조회한 뒤 고쳐 주세요.")
                cols = list(vals.keys())
                cur.execute(
                    f"INSERT INTO bsn_target (h_id, s_id, shop_id, bt_st, bt_no, live_yn, cret_usrid, cret_dt{''.join(', ' + c for c in cols)}) "
                    f"VALUES (?, ?, ?, 'M', ?, 'Y', ?, GETDATE(){''.join(', ?' for _ in cols)})",
                    h_id, s_id, shop, bt_no, user_id, *[vals[c] for c in cols])
                ins += 1
            else:
                if not vals:
                    continue
                sets = ", ".join(f"{c} = ?" for c in vals)
                cur.execute(f"UPDATE bsn_target SET {sets}, mod_usrid = ?, mod_dt = GETDATE() "
                            "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bt_st = 'M' AND bt_no = ?",
                            *vals.values(), user_id, h_id, s_id, shop, bt_no)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for d in deletes or []:
            shop = str(d.get("shop_id") or "").strip()
            s_id = str(d.get("s_id") or "").strip()
            bt_no = str(d.get("bt_no") or "").strip()
            if not (shop and s_id and bt_no):
                raise ValueError("삭제할 줄의 키가 없습니다.")
            if scope_check:
                scope_check(h_id, s_id, shop)
            cur.execute("DELETE FROM bsn_target WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bt_st = 'M' AND bt_no = ?",
                        h_id, s_id, shop, bt_no)
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": upd, "inserted": ins, "deleted": dele}


def fetch_reg_shops(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """PB [매장ID 다운]: SELECT shop_id ID, shop_nm name FROM shop WHERE h_id = 본사 — 계정 범위(브랜드·매장)로 줄임. SHOP 기본 키 Seek"""
    sql = "SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ?"
    params = [h_id]
    if s_id:
        sql += " AND s_id = ?"
        params.append(s_id)
    if shop_id and shop_id != "ALL":
        sql += " AND shop_id = ?"
        params.append(shop_id)
    cur = conn.cursor()
    cur.execute(sql + " ORDER BY shop_id", params)
    return [{"ID": r[0], "name": r[1]} for r in cur.fetchall()]
