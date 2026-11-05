"""
suser_dtl_rtv_db.py  –  직원 현황 DB 모듈 (환경관리 > 직원 현황)  [CCSFG 2026-10-23]

PB 원본: w_suser_dtl_rtv (ccsuser.pbl) — 보이는 탭 2개 (탭3 '근태 부가정보 등록'·탭4 '인건비 부가정보 등록'은 PB 에서 숨김)
  탭1 '직원 내역 조회' d_suser_dtl_rtv (h, s, shop) + 화면 거르기(ue_filter_all: 사번·이름·ID·계정유형·고용형태·직종·직책·재직·
                       근무자/퇴사자·입사일·퇴사일 범위) — 거르기는 화면에서
  탭2 '직원 권한설정'  d_suser_open_emp_cret — 저장 화면이라 CLAUDE.md §25 S 결과 후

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
