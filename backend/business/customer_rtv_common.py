"""
customer_rtv_common.py  –  고객관리 조회 화면 공통 (PB ccCustomer.pbl 화면들)  [CCSFG 2026-10-20]

1) 라우터 공통 — 인증·원본 보기 권한·고객 매장 확인
   개인정보 권한은 webCC 고객관리(master_data/customer_cret_router.py)와 같은 함수를 쓴다:
     _can_unmask(원본 보기 권한자) · _scope_shop_user(매장 S·U 계정 매장 고정) · _is_shop_locked
   사용: customer_cret_rtv · customer_bsn_goods_rtv · customer_use_style_rtv · customer_shop_rtv · customer_mng_rtv
         · customer_shop_tick_rtv · customer_tick_rtv · customer_shop_pnt_rtv · customer_pnt_rtv (business/*_router.py)

2) '왼쪽 고객 찾기 + 오른쪽 탭' 화면 공통 (PB dw_cs d_customer_rtv + 탭)
   사용: 구매 내역 분석(customer_bsn_goods_rtv) · 고객 선/미수 현황(customer_tick_rtv) · 고객 포인트 현황(customer_pnt_rtv)
   API: customer_pick_router.py (/api/customer-pick/customers·goods), 화면 frontend/src/CustomerPickRtv.jsx
   - 고객 목록: PB 는 브랜드 고객 전부(개인정보 67칸)를 불러와 화면에서 거름
     → webCC 고객관리 검색 함수(master_data/customer_cret_db.fetch_customer_list: 서버 검색·상한 MAX_PICK_ROWS·주민/계좌 제외)를 쓰고
       목록에 필요한 칸만 가려서 보낸다.
   - 고객 한 줄(d_customer_1row_rtv / d_customer_1row_pnt_rtv): 보이는 칸만 + 가림 (주민·계좌·주소 제외)
   - 구매 상품 합계 d_customer_entry_goods_rtv (h, s, shop, fm, to, cs_id): 매장 CASE → 매장 목록 IN(BSN_MST (SHOP_ID, BSN_DT) Seek 후 cs_id 로 거름)
"""

import pyodbc
from fastapi import HTTPException, Request

from common_db import shop_ids_for_seek
from mask_utils import mask_customer_cols
from master_data.customer_cret_db import fetch_customer_list
from pbdw import pbdw_db

DW_GOODS = "d_customer_entry_goods_rtv"

# 왼쪽 고객 목록에 보내는 칸 (PB d_customer_rtv 패널에 보이는 앞쪽 칸: ID·고객명·전화번호·유효 포인트 + 선택에 필요한 키)
_LIST_KEYS = ("cs_id", "cs_nm", "cs_mst_tel", "cs_avb_pnt", "csmr_id", "shop_id", "shop_nm", "s_id", "live_yn")


# ── 라우터 공통 ─────────────────────────────────────────────────────────

def session_of(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def want_unmask(session: dict, unmask: str) -> bool:
    """unmask='Y' 요청은 원본 보기 권한자만 (아니면 403)"""
    from master_data.customer_cret_router import _can_unmask
    if unmask == "Y" and not _can_unmask(session):
        raise HTTPException(status_code=403, detail="고객 원본 조회 권한이 없습니다.")
    return unmask == "Y"


def can_unmask(session: dict) -> bool:
    from master_data.customer_cret_router import _can_unmask
    return _can_unmask(session)


def scope_shop(session: dict, h_id: str, s_id: str, shop_id: str):
    """매장 S·U 계정은 자기 매장으로 고정 → (h_id, s_id, shop_id)"""
    from master_data.customer_cret_router import _scope_shop_user
    return _scope_shop_user(session, h_id, s_id, shop_id)


def customer_shop(conn: pyodbc.Connection, h_id: str, cs_id: str):
    """고객의 (s_id, shop_id) — CUSTOMER PK (H_ID, CS_ID) Seek"""
    cur = conn.cursor()
    cur.execute("SELECT s_id, shop_id FROM customer WITH(NOLOCK) WHERE h_id = ? AND cs_id = ?", h_id, cs_id)
    r = cur.fetchone()
    return ((r[0] or "").strip(), (r[1] or "").strip()) if r else ("", "")


def check_customer(conn: pyodbc.Connection, session: dict, h_id: str, cs_id: str):
    """고객 ID 를 직접 넣어 다른 매장 고객을 보지 못하게 — 매장 고정 계정은 고객의 매장을 확인"""
    from master_data.customer_cret_router import _is_shop_locked
    if not cs_id:
        raise HTTPException(status_code=400, detail="고객을 선택하세요.")
    if _is_shop_locked(session):
        _s, shop = customer_shop(conn, h_id, cs_id)
        if shop != (session.get("shop_id") or "").strip():
            raise HTTPException(status_code=403, detail="다른 매장 고객은 볼 수 없습니다.")


# ── 고객 찾기 + 탭 화면 공통 DB ──────────────────────────────────────────

def search_customers(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, csmr_id: str, status: str,
                     kw_nm: str, kw_tel: str, kw_id: str, unmask: bool) -> dict:
    """PB dw_cs ue_setfilter: 분류 = / 고객명·전화번호·(고객 포인트 현황) 고객ID 포함 / (고객 포인트 현황) 전체·가입·탈퇴"""
    rows, truncated = fetch_customer_list(conn, h_id, s_id, shop_id, csmr_id, status, kw_nm, kw_tel, kw_id, "", "", pick=True)
    out = [mask_customer_cols({k: r.get(k) for k in _LIST_KEYS}, unmask=unmask) for r in rows]
    out.sort(key=lambda r: ((r.get("cs_nm") or ""), r.get("shop_id") or ""))   # PB sort: cs_nm A shop_id A
    return {"rows": out, "truncated": truncated}


def fetch_dw(conn: pyodbc.Connection, dw: str, args: dict, unmask: bool, open_cols: tuple = ()) -> dict:
    """DataWindow 1개 — 보이는 칸(계산식이 쓰는 칸 포함)만 + 고객 칸 가림
    open_cols: 고객 정보가 아니라서 가리지 않는 칸 (예: 포인트 내역의 memo = 적립·소멸 사유)"""
    keep = pbdw_db.visible_columns(dw, band=None)
    rows = [{**mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask), **{k: r.get(k) for k in open_cols}}
            for r in pbdw_db.retrieve(conn, dw, args)]
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


def fetch_goods(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, cs_id: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt, "cs_id": cs_id}
    ids = shop_ids_for_seek(conn, h_id, s_id, shop_id)
    rows = pbdw_db.retrieve(conn, DW_GOODS, args, seek_shops=ids) if ids else []
    return {"dw": DW_GOODS, "args": args, "rows": rows, "nested": {}}
