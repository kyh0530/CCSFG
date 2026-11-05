"""
customer_cret_rtv_db.py  –  가입 고객 분석 DB 모듈 (고객관리 > 가입 고객 분석)

PB 원본: w_customer_cret_rtv (ccCustomer.pbl) — 조회 전용 2탭
  탭1 '가입 고객 조회'   d_customer_cret_rtv      (h_id, s_id, shop_id, csmr_id, live_yn, fm_dt, to_dt) — 가입일(cs_bsn_fm_dt) 기간의 고객 목록
  탭2 '매장별 가입 현황' d_customer_cret_shop_rtv (h_id, s_id, fm_dt, to_dt) — 매장별 가입 수·매출·미수·방문 횟수와 비율
  고객 분류 목록 d_customer_minor_dddw_list (h_id, s_id, shop_id) — 브랜드 공통(shop 'ALL') 분류 + '!고객분류 선택!'
PB SQL 그대로 실행(pbdw). 화면은 PbGrid.

개인정보 (webCC 고객관리와 같은 규칙 — mask_utils.py, master_data/customer_cret_router.py)
  - 브라우저로는 화면에 보이는 칸만 보낸다: PB SQL 이 읽는 주민/사업자등록번호(cs_rgst_nb)·계좌번호(cs_bank_nb)·주소·현금영수증번호 등
    보이지 않는 칸은 응답에서 뺀다(mask_utils: 주민·계좌는 이식 제외 대상).
  - 이름·전화·이메일·메모는 기본으로 가리고(mask_utils.mask_customer_cols), 원본은 권한자가 요청할 때만 (라우터에서 판단).
DB 부하: CUSTOMER 인덱스가 PK (H_ID, CS_ID) 뿐 → 본사 고객 범위 Seek 후 가입일로 거름(PB 와 같음). (H_ID, CS_BSN_FM_DT) 인덱스 추가 권장(백로그).
"""

import pyodbc

from mask_utils import mask_customer_cols
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW_LIST = "d_customer_cret_rtv"
DW_SHOP = "d_customer_cret_shop_rtv"
DW_MINOR = "d_customer_minor_dddw_list"

# [CCSFG 2026-10-26 성능·바로잡음] 매장별 가입 현황 — PB SQL 은 고객·매장을 본사·매장 ID 로만 이어(같은 매장 ID 를 쓰는 다른 브랜드가 있으면
#   고객이 두 번 세어짐) 고객 표를 본사 전체로 읽고, 가입일에 isnull() 을 씌워 가입일 인덱스를 못 썼다.
#   → 브랜드까지 잇고(IX_CUSTOMER_SHOP), 가입일 조건은 같은 뜻의 함수 없는 식으로 (빈 가입일 = 2000-01-01 로 보는 PB 규칙 유지)
_SHOP_SQL = load_spec(DW_SHOP)["retrieve"]
_SHOP_OLD = ("WHERE customer.h_id = shop.h_id\n    AND customer.shop_id = shop.shop_id",
             "    AND isnull(CS_BSN_FM_DT, '2000-01-01') BETWEEN :fm_dt AND :to_dt")
_SHOP_NEW = ("WHERE customer.h_id = shop.h_id\n    AND customer.s_id = shop.s_id\n    AND customer.shop_id = shop.shop_id",
             "    AND (customer.CS_BSN_FM_DT BETWEEN :fm_dt AND :to_dt\n"
             "         OR (customer.CS_BSN_FM_DT IS NULL AND '2000-01-01' BETWEEN :fm_dt AND :to_dt))")
for _o, _n in zip(_SHOP_OLD, _SHOP_NEW):
    assert _SHOP_SQL.count(_o) == 1, f"{DW_SHOP}: PB 원본이 바뀌었는지 확인 ({_o.strip()[:40]})"
    _SHOP_SQL = _SHOP_SQL.replace(_o, _n)
pbdw_db.OVERRIDE_SQL[DW_SHOP] = _SHOP_SQL


def fetch_minor_options(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    rows = pbdw_db.retrieve(conn, DW_MINOR, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id})
    return [{"csmr_id": (r.get("csmr_id") or "").strip(), "csmr_nm": r.get("csmr_nm")} for r in rows]


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, csmr_id: str, live_yn: str,
               fm_dt: str, to_dt: str, unmask: bool) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "csmr_id": csmr_id, "live_yn": live_yn,
            "fm_dt": fm_dt, "to_dt": to_dt}
    keep = pbdw_db.visible_columns(DW_LIST)
    rows = [mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask)
            for r in pbdw_db.retrieve(conn, DW_LIST, args)]
    names = {o["csmr_id"]: o["csmr_nm"] for o in fetch_minor_options(conn, h_id, s_id, shop_id) if o["csmr_id"]}
    return {"dw": DW_LIST, "args": args, "rows": rows, "nested": {}, "dddw": {"csmr_id": names}}


def fetch_shop(conn: pyodbc.Connection, h_id: str, s_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "fm_dt": fm_dt, "to_dt": to_dt}
    return {"dw": DW_SHOP, "args": args, "rows": pbdw_db.retrieve(conn, DW_SHOP, args), "nested": {}}
