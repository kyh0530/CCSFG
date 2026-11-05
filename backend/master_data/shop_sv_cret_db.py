"""
shop_sv_cret_db.py  –  슈퍼바이저 관리 DB 모듈 (환경관리 > 슈퍼바이저 관리)  [CCSFG 2026-10-29]

PB 원본: w_shop_sv_cret (ccshop.pbl) / 보이는 탭 1개 '관리 매장 등록' (부서 등록·지사 등록 탭은 PB 숨김)
  왼쪽  dw_sv   d_cc_user_cret_list(h_id, '', '', 'ALL', 'V', 'Y', p_id) — 본사의 슈퍼바이저 계정(ccu_st 'V'), 사용 안 함 포함
               → 웹은 보이는 칸(본사ID·사용자 ID·사용자 명·사용)만 따로 읽는다 (PB SQL 은 비밀번호 칸까지 읽음)
  가운데 dw_shop d_shop_select_rtv — 본사의 사용 중 매장 전체(PB 동적 SQL, 브랜드 조건 주석 처리), 고른 슈퍼바이저가 이미 관리하는 매장은 뺌(ue_drag_end)
  오른쪽 dw_1   d_shop_sv_cret(h_id) — 본사 관리 매장 전체를 고른 슈퍼바이저로 거름(ue_filter), 고칠 칸 없음
저장 (PB dragdrop·ue_setdata·ue_save·ue_dw_validation·ue_delete):
  - 가운데에서 끌어 놓은 매장 → 새 줄 (ccu_id, s_id, shop_id, 매장 순서), h_id·cret·live_yn 'Y' (b_id 는 PB 처럼 비움)
  - 오른쪽에서 고른 줄 삭제 → 확인 후 바로 저장
  - 키 SHOP_SV PK (CCU_ID, H_ID, S_ID, SHOP_ID)
  - 웹 보강: 슈퍼바이저가 그 본사의 'V' 계정인지·매장이 그 본사 매장인지 확인, 같은 매장 두 번 막기(PB 는 저장 오류),
    SHOP_SV.CCU_ID varchar(10) 한도(CC_USER.CCU_ID 는 20) 확인, 순서 smallint 범위 밖이면 비움
"""

import pyodbc

from common_db import check_varchar_bytes
from master_data.shop_asset_cret_db import fetch_shops as _fetch_shops
from pbdw import pbdw_db

DW_SV = "d_shop_sv_cret"
_KEY = "ccu_id = ? AND h_id = ? AND s_id = ? AND shop_id = ?"


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def fetch_users(conn: pyodbc.Connection, h_id: str) -> list:
    """PB dw_sv — 본사의 슈퍼바이저(ccu_st 'V'), 사용 여부 상관없이 (PB live_yn 인자 'Y' = 전체). CC_USER 1천여 행 — PK 는 ccu_id 뿐"""
    cur = conn.cursor()
    cur.execute("SELECT h_id, ccu_id, ccu_nm, live_yn FROM cc_user WITH(NOLOCK) WHERE h_id = ? AND ccu_st = 'V' ORDER BY ccu_nm, ccu_id", h_id)
    cols = [d[0].lower() for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def fetch_shops(conn: pyodbc.Connection, h_id: str) -> list:
    """PB dw_shop.ue_retrieve — 본사의 사용 중 매장 전체 (브랜드 조건 없음)"""
    return _fetch_shops(conn, h_id, "", "", "ALL", all_row=False)


def fetch_list(conn: pyodbc.Connection, h_id: str) -> dict:
    args = {"h_id": h_id}
    return {"dw": DW_SV, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW_SV, args)], "nested": {}}


def save(conn: pyodbc.Connection, h_id: str, user_id: str, adds: list, deletes: list) -> dict:
    """adds: [{ccu_id, s_id, shop_id, sort_no}] · deletes: [{ccu_id, s_id, shop_id}]"""
    cur = conn.cursor()
    ins = dele = 0
    try:
        for d in deletes or []:
            cur.execute(f"DELETE shop_sv WHERE {_KEY}", str(d.get("ccu_id") or ""), h_id, str(d.get("s_id") or ""), str(d.get("shop_id") or ""))
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        seen, ok_sv = set(), {}
        for a in adds or []:
            ccu, s_id, shop = (str(a.get(k) or "").strip() for k in ("ccu_id", "s_id", "shop_id"))
            if not ccu:
                raise ValueError("사용자ID를 선택하세요.")   # PB 문구
            if not s_id or not shop:
                raise ValueError("매장을 알 수 없습니다. 다시 조회하세요.")
            if ccu not in ok_sv:
                check_varchar_bytes([("슈퍼바이저 ID", ccu, 10)])   # SHOP_SV.CCU_ID varchar(10)
                cur.execute("SELECT COUNT(*) FROM cc_user WITH(NOLOCK) WHERE ccu_id = ? AND h_id = ? AND ccu_st = 'V'", ccu, h_id)
                ok_sv[ccu] = bool(cur.fetchone()[0])
            if not ok_sv[ccu]:
                raise ValueError(f"{ccu} 는 이 본사의 슈퍼바이저 계정이 아닙니다.")
            cur.execute("SELECT shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, s_id, shop)
            sh = cur.fetchone()
            if not sh:
                raise ValueError(f"매장 {shop} 을(를) 찾을 수 없습니다. 다시 조회하세요.")
            k = (ccu.upper(), s_id.upper(), shop.upper())
            if k in seen:
                raise ValueError(f"{sh[0]} 매장이 두 번 들어 있습니다.")
            seen.add(k)
            cur.execute(f"SELECT COUNT(*) FROM shop_sv WITH(NOLOCK) WHERE {_KEY}", ccu, h_id, s_id, shop)
            if cur.fetchone()[0]:
                raise ValueError(f"{sh[0]} 매장은 이미 이 슈퍼바이저의 관리 매장입니다.")
            try:
                srt = int(a.get("sort_no")) if a.get("sort_no") not in (None, "") else None
            except (TypeError, ValueError):
                srt = None
            if srt is not None and not -32768 <= srt <= 32767:   # SHOP_SV.SORT_NO smallint
                srt = None
            cur.execute("INSERT INTO shop_sv (h_id, s_id, shop_id, ccu_id, live_yn, sort_no, cret_usrid, cret_dt) "
                        "VALUES (?, ?, ?, ?, 'Y', ?, ?, GETDATE())", h_id, s_id, shop, ccu, srt, user_id)
            ins += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "deleted": dele}
