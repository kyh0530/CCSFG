"""
suser_dtl_rtv_db.py  –  직원 현황 DB 모듈 (환경관리 > 직원 현황)  [CCSFG 2026-10-23]

PB 원본: w_suser_dtl_rtv (ccsuser.pbl) — 보이는 탭 2개 (탭3 '근태 부가정보 등록'·탭4 '인건비 부가정보 등록'은 PB 에서 숨김)
  탭1 '직원 내역 조회' d_suser_dtl_rtv (h, s, shop) + 화면 거르기(ue_filter_all: 사번·이름·ID·계정유형·고용형태·직종·직책·재직·
                       근무자/퇴사자·입사일·퇴사일 범위) — 거르기는 화면에서
  탭2 '직원 권한설정'  d_suser_open_emp_cret — [2026-11-13] fetch_open · save_open (아래)

개인정보:
  PB SQL 은 비밀번호(suser_sct_pw)·주민번호(suser_rgst_nb)·보안카드·주소·건강보험증까지 읽는다(화면에는 숨김).
  응답은 화면에 보이는 칸만(pbdw_db.visible_columns) 보내고, 전화번호는 가린다(mask_utils.mask_tel).
DB 부하 (CLAUDE.md §22):
  SUSER(6만 행) 기본 키 (H, S, SHOP, SUSER_ID). 브랜드·매장 조건은 같은 뜻의 같음 조건으로 SQL 을 만들어 Seek 하게 한다(아래 _sql).
"""

import pyodbc

from mask_utils import mask_tel
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = "d_suser_dtl_rtv"

# PB WHERE 의 브랜드·매장 조건 (CASE 식) — 값이 정해지면 같음 조건으로, 비면 조건을 뺀다(뜻 같음)
_S_CASE = "AND suser.s_id = case when isnull(:s_id, '') = '' then suser.s_id else :s_id end"
_SHOP_CASE = "AND suser.shop_id = case when isnull(:shop_id, '') = 'ALL' then suser.shop_id else :shop_id end"
_BASE = load_spec(DW)["retrieve"]
assert _S_CASE in _BASE and _SHOP_CASE in _BASE, f"{DW}: 브랜드·매장 조건을 찾지 못함 — PB 원본이 바뀌었는지 확인"
_VARIANTS = {}
for _s in (True, False):
    for _shop in (True, False):
        _q = _BASE.replace(_S_CASE, "AND suser.s_id = :s_id" if _s else "")
        _q = _q.replace(_SHOP_CASE, "AND suser.shop_id = :shop_id" if _shop else "")
        _VARIANTS[(_s, _shop)] = _q


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> dict:
    sql = _VARIANTS[(bool(s_id), bool(shop_id) and shop_id != "ALL")]
    rows = pbdw_db.retrieve(conn, DW, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id}, sql=sql)
    keep = pbdw_db.visible_columns(DW)
    out = []
    for r in rows:
        d = {k: v for k, v in r.items() if k in keep}
        if d.get("suser_tel_nb"):
            d["suser_tel_nb"] = mask_tel(d["suser_tel_nb"])
        out.append(d)
    return {"dw": DW, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id}, "rows": out}


# ── 탭2 '직원 권한설정' (d_suser_open_emp_cret) — [CCSFG 2026-11-13] ──
#   PB ue_retrieve tabpage_2: 본사·브랜드 필수, 직원 분류 목록 = d_suser_minor_dddw_list (h, s, 매장(SHOP.DN_SUSER='S' 면 그 매장, 아니면 'ALL'), 'B')
#   조회 (h, s, shop, 'Y') — live 'Y' 는 PB SQL 에서 '조건 없음'(근무중·퇴사 모두)
#   PB ue_save: 매장을 꼭 골라야 함('매장을 선택하세요.'), 고친 줄만 UPDATE (키 h·s·shop·suser_id) + mod_usrid·mod_dt
#   입력 칸(PB tabsequence): 사번 if_id · 직원 분류 susermr_bsn_id · POS관리자 suser_mst_yn · 비밀번호 suser_sct_pw · 근무중 live_yn
#   웹에서 바꾼 점: 비밀번호(PB 도 가려 보임)는 화면에 보내지 않고, 새로 넣은 줄만 바꾼다.
DW_OPEN = "d_suser_open_emp_cret"
DW_MINOR = "d_suser_minor_dddw_list"
OPEN_BYTES = {"if_id": (20, "사번"), "susermr_bsn_id": (10, "직원 분류"), "suser_sct_pw": (50, "비밀번호")}


def fetch_open(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> dict:
    cur = conn.cursor()
    minor_shop = "ALL"
    if shop_id and shop_id != "ALL":
        cur.execute("SELECT dn_suser FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop_id)
        r = cur.fetchone()
        if r and str(r[0] or "").strip() == "S":
            minor_shop = shop_id
    minors = [{"value": str(r.get("susermr_id") or "").strip(), "label": str(r.get("susermr_nm") or "").strip()}
              for r in pbdw_db.retrieve(conn, DW_MINOR, {"h_id": h_id, "s_id": s_id, "shop_id": minor_shop, "susermr_st": "B"})]
    rows = pbdw_db.retrieve(conn, DW_OPEN, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "live_yn": "Y"})
    keep = pbdw_db.visible_columns(DW_OPEN) | {"h_id", "s_id", "shop_id", "suser_id"}
    out = []
    for r in rows:
        d = {k: v for k, v in r.items() if k in keep}
        d["suser_sct_pw"] = ""   # 비밀번호는 보내지 않음
        out.append(d)
    return {"dw": DW_OPEN, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id}, "rows": out,
            "dddw": {"susermr_bsn_id": {m["value"]: m["label"] for m in minors if m["value"]}}, "minors": minors}


def save_open(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, rows: list, user: str) -> dict:
    from datetime import datetime
    from common_db import check_varchar_bytes
    if not shop_id or shop_id == "ALL":
        raise ValueError("매장을 선택하세요.")   # PB f_msg(401)
    if not rows:
        raise ValueError("변경된 자료가 없습니다.")
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    n = 0
    try:
        for r in rows:
            sid = str(r.get("suser_id") or "").strip()
            if not sid:
                raise ValueError("직원 ID 가 없습니다. 다시 조회하세요.")
            v = {"if_id": str(r.get("if_id") or "").strip() or None,
                 "susermr_bsn_id": str(r.get("susermr_bsn_id") or "").strip() or None,
                 "suser_mst_yn": "Y" if r.get("suser_mst_yn") == "Y" else "N",
                 "live_yn": "N" if r.get("live_yn") == "N" else "Y"}
            pw = str(r.get("suser_sct_pw") or "")
            check_varchar_bytes([(f"{r.get('suser_nm') or sid} {lb}", pw if k == "suser_sct_pw" else v.get(k), nb) for k, (nb, lb) in OPEN_BYTES.items()])
            sets = "if_id = ?, susermr_bsn_id = ?, suser_mst_yn = ?, live_yn = ?" + (", suser_sct_pw = ?" if pw else "")
            args = list(v.values()) + ([pw] if pw else [])
            cur.execute(f"UPDATE suser SET {sets}, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ?",
                        *args, user, now, h_id, s_id, shop_id, sid)
            if cur.rowcount != 1:
                raise ValueError(f"{r.get('suser_nm') or sid}: 이 매장의 직원이 아닙니다. 다시 조회하세요.")
            n += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": n}
