"""AI 공통 기반 - 세션·소속 범위 검증

요청 파라미터(h_id/s_id/shop_id)가 로그인한 사람이 다룰 수 있는 범위인지 확인한다.
확인하지 않으면 남의 매장 코드를 넣어 그 매장 한도로 번역하고 그 매장 상품을 바꿀 수 있다.

규칙은 기존 두 곳을 합쳤다.
  · kiosk_ctrl_router._check_scope (:31-48)   — 본사/브랜드/매장 계정은 자기 범위만
  · stt_bsn_mst_router._check_hq_scope (:60-78) — 대리점(P)은 담당 본사(HEADQUARTERS.P_ID)만
"""
import os

from ai.core.ai_errors import AiDenied

from common_db import CC_AUTH_TYPES  # [CCSFG] CC 계정 종류 공통 (common_db)


def is_cc_master(session: dict) -> bool:
    return (session or {}).get("auth_type") in CC_AUTH_TYPES


def resolve_center(session: dict) -> str:
    """세션 센터 코드. common_db.get_center_conn_str 와 같은 규칙 —
    세션 cc_id 의 연결 문자열이 없으면 WEBCC_CENTER_IDS 첫 센터 (풀 연결과 한도·캐시 키가 어긋나지 않게)."""
    cc = ((session or {}).get("cc_id") or "").strip().upper()
    if cc:
        safe = "".join(c if c.isalnum() else "_" for c in cc)
        if os.getenv(f"WEBCC_CENTER_DB_CONN_STR_{safe}", ""):
            return cc
    ids = [s.strip().upper() for s in os.getenv("WEBCC_CENTER_IDS", "").split(",") if s.strip()]
    return ids[0] if ids else cc


def check_scope(session: dict, h_id: str, s_id: str, shop_id: str, center_conn) -> None:
    """범위 밖이면 AiDenied(403). center_conn 은 세션 센터 DB 연결 (대리점 담당 본사 확인용)."""
    if is_cc_master(session):
        return
    ccu_st = (session.get("ccu_st") or "").strip()
    auth_type = session.get("auth_type") or ""
    if ccu_st == "A":
        # 전체 관리자 — 본사 드롭다운이 전 본사를 보여주는 계정 (common_shop_db.fetch_headquarters 와 같은 범위)
        return

    if auth_type == "partner" or ccu_st == "P":
        p_id = (session.get("p_id") or "").strip()
        if not p_id:
            raise AiDenied("대리점 정보가 없습니다.", 403)
        cur = center_conn.cursor()
        cur.execute(
            "SELECT TOP 1 1 FROM HEADQUARTERS WITH(NOLOCK) WHERE H_ID = ? AND P_ID = ?",
            (h_id, p_id),
        )
        if cur.fetchone() is None:
            raise AiDenied("담당 본사가 아닙니다.", 403)
        return

    u_hid = (session.get("h_id") or "").strip()
    u_sid = (session.get("s_id") or "").strip()
    u_shop = (session.get("shop_id") or "").strip()
    if not u_hid or u_hid != h_id:
        raise AiDenied("본사 권한이 없습니다.", 403)
    if ccu_st in ("B", "R", "S", "U") and u_sid and u_sid != s_id:
        raise AiDenied("브랜드 권한이 없습니다.", 403)
    if ccu_st in ("S", "U") and u_shop and u_shop != shop_id:
        raise AiDenied("매장 권한이 없습니다.", 403)
