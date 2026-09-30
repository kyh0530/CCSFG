"""
매장 옵션 설정 등록 - API 라우터

데이터는 센터 업무 DB가 아니라 전 매장 공용 인증 DB(CUBE_ACCDT)에 있으므로
common_db.get_db(세션 cc_id 기반 풀) 를 쓰지 않고 요청마다 인증 DB에 직접 붙는다.
bm_template_config_router.py:23-30 과 같은 방식.
"""
from typing import Any, Dict

from fastapi import APIRouter, Body, HTTPException, Query, Request

from shop_cfg import cfg_schema as S
from shop_cfg import cfg_store as C
from shop_cfg import shop_cfg_cret_db as db
from shop_cfg.cfg_accdt_db import (accdt_conn, assert_shop_allowed, count_unassigned,
                                   fetch_ai_yn, fetch_shop_list, is_cc_master,
                                   reissue_token, revoke_token, scope_notice, scope_of,
                                   set_ai_yn)

router = APIRouter(prefix="/api/shop-cfg-cret", tags=["매장 POS 설정 등록"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


def _username(session: dict) -> str:
    return session.get("username", "")


# ── 항목 정의 ────────────────────────────────────────
@router.get("/schema")
def get_schema(
    request: Request,
    group: str = Query("", description="설정 그룹 (SHOP_OPT/TABLET/KIOSK, 비우면 매장 옵션)"),
):
    """항목 정의. 화면은 이걸 받아 폼을 그린다 (정의는 백엔드가 유일한 원본).

    화면 하나에서 드롭다운으로 그룹을 골라 쓴다 — 메뉴를 그룹 수만큼 만들지 않는다.
    """
    _session(request)
    try:
        return S.schema_payload(group)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 매장 목록 ────────────────────────────────────────
@router.get("/shops")
def get_shops(
    request: Request,
    biz_no: str = Query("", description="사업자번호 (앞자리 일치)"),
    shop_nm: str = Query("", description="매장명 (부분 일치)"),
    p_id: str = Query("", description="설치 대리점 (CC 마스터만 지정 가능)"),
    include_stopped: str = Query("N", description="중지 매장 포함 (Y/N)"),
):
    session = _session(request)
    conn = accdt_conn()
    try:
        scope = scope_of(session)
        rows = fetch_shop_list(conn, scope, biz_no, shop_nm, p_id, include_stopped)

        # 본사 계정인데 한 건도 없으면, 본사 정보가 비어 있어 빠진 매장이 있는지
        # 건수만 확인한다. "없는 것" 과 "안 보이는 것" 은 대처가 다르다.
        unassigned = 0
        if not rows and scope.get("kind") == "hq":
            unassigned = count_unassigned(conn, biz_no, shop_nm, include_stopped)

        return {
            "rows": rows,
            "limited": len(rows) >= 300,
            "is_cc_master": is_cc_master(session),
            # 결과가 비었을 때 "범위 때문" 인지 알려주기 위해 함께 내린다
            "scope_kind": scope.get("kind"),
            "scope_notice": scope_notice(scope),
            "unassigned_cnt": unassigned,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 매장 상세 (매장본 + 배포본 + 차이) ───────────────
@router.get("/detail")
def get_detail(
    request: Request,
    accdt_id: str = Query(..., description="인증 아이디 (매장 키)"),
    group: str = Query("", description="설정 그룹"),
    row_id: str = Query("", description="편집 대상 행 (POS별 설정의 POS)"),
):
    session = _session(request)
    conn = accdt_conn()
    try:
        shop = assert_shop_allowed(conn, session, accdt_id)
        return db.fetch_detail(conn, shop, group, row_id)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 저장 (배포본 DRAFT) ──────────────────────────────
@router.post("/save")
def post_save(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    session = _session(request)
    accdt_id = (payload.get("accdt_id") or "").strip()
    form = payload.get("form") or {}
    rows = payload.get("rows")
    group = (payload.get("group") or "").strip()
    if not accdt_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")

    conn = accdt_conn()
    try:
        shop = assert_shop_allowed(conn, session, accdt_id)
        if S.mode_of(group) == "grid":
            if not isinstance(rows, list):
                raise HTTPException(status_code=400, detail="rows 는 배열이어야 합니다.")
            return db.save_rows(conn, shop, rows, _username(session), group)
        row_id = (payload.get("row_id") or "").strip()
        return db.save_detail(conn, shop, form, _username(session), group, row_id)
    except S.ValidationError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
    finally:
        conn.close()


# ── 배포 (READY 로 올림) ─────────────────────────────
@router.post("/publish")
def post_publish(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    session = _session(request)
    accdt_id = (payload.get("accdt_id") or "").strip()
    group = (payload.get("group") or "").strip()
    if not accdt_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")

    conn = accdt_conn()
    try:
        shop = assert_shop_allowed(conn, session, accdt_id)
        return db.publish_detail(conn, shop, _username(session), group)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"배포 오류: {e}") from e
    finally:
        conn.close()


# ── 표준 템플릿 목록 ─────────────────────────────────
@router.get("/templates")
def get_templates(
    request: Request,
    group: str = Query("", description="설정 그룹 — 주면 그 종류가 든 템플릿만"),
):
    _session(request)
    conn = accdt_conn()
    try:
        return {"rows": C.list_templates(conn, group)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 가져오기 미리보기 (저장하지 않는다) ──────────────
@router.post("/copy-preview")
def post_copy_preview(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    session = _session(request)
    src_accdt_id = (payload.get("src_accdt_id") or "").strip()
    tpl_id = (payload.get("tpl_id") or "").strip()
    group = (payload.get("group") or "").strip()
    if not src_accdt_id and not tpl_id:
        raise HTTPException(status_code=400, detail="가져올 매장이나 템플릿을 고르세요.")

    conn = accdt_conn()
    try:
        # 다른 매장에서 가져올 때도 그 매장을 볼 수 있는 권한이 있어야 한다.
        if src_accdt_id:
            assert_shop_allowed(conn, session, src_accdt_id)
        return db.preview_copy(conn, src_accdt_id, tpl_id, group)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 표준 템플릿으로 저장 (CC 마스터 전용) ────────────
@router.post("/save-template")
def post_save_template(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    session = _session(request)
    if not is_cc_master(session):
        raise HTTPException(status_code=403, detail="표준 템플릿 저장은 CC 마스터만 할 수 있습니다.")

    accdt_id = (payload.get("accdt_id") or "").strip()
    tpl_id = (payload.get("tpl_id") or "").strip().upper()
    tpl_nm = (payload.get("tpl_nm") or "").strip()
    bsn_type = (payload.get("bsn_type") or "").strip().upper()
    group = (payload.get("group") or "").strip()
    if not (accdt_id and tpl_id and tpl_nm):
        raise HTTPException(status_code=400, detail="매장, 템플릿 코드, 템플릿 이름을 모두 입력하세요.")

    conn = accdt_conn()
    try:
        assert_shop_allowed(conn, session, accdt_id)
        return db.save_as_template(conn, accdt_id, tpl_id, tpl_nm, bsn_type,
                                   _username(session), group)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
    finally:
        conn.close()


# ── 배포/적용 이력 ───────────────────────────────────
@router.get("/log")
def get_log(
    request: Request,
    accdt_id: str = Query(..., description="인증 아이디"),
    limit: int = Query(100, description="최대 건수"),
):
    session = _session(request)
    conn = accdt_conn()
    try:
        assert_shop_allowed(conn, session, accdt_id)
        return {"rows": db.fetch_log(conn, accdt_id, min(limit, 500))}
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()

# ── 다운로드 토큰 (재발급·회수) ──────────────────────
@router.post("/token")
def post_token(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    """매장이 설정을 받아갈 때 쓰는 토큰을 다시 내거나 거둬들인다.

    발급 API 는 따로 두지 않는다. 매장 인증을 적용할 때 CubeStation 이
    인증 DB에 직접 채운다 — 값을 추측할 수 있게 되면 위조가 가능해진다.
    여기서는 이미 있는 것을 바꾸거나 지우기만 한다.
    """
    session = _session(request)
    # 화면(도구 > 다운로드 토큰 탭)은 CC 마스터에게만 보이지만 API 도 같은 규칙으로 막는다.
    # 토큰을 거둬들이면 그 매장은 설정을 더는 받아가지 못한다.
    if not is_cc_master(session):
        raise HTTPException(status_code=403, detail="다운로드 토큰은 CC 마스터만 다룰 수 있습니다.")
    accdt_id = (payload.get("accdt_id") or "").strip()
    action = (payload.get("action") or "").strip().lower()
    if not accdt_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    if action not in ("reissue", "revoke"):
        raise HTTPException(status_code=400, detail="재발급 또는 회수만 할 수 있습니다.")

    conn = accdt_conn()
    try:
        assert_shop_allowed(conn, session, accdt_id)
        r = reissue_token(conn, accdt_id) if action == "reissue" else revoke_token(conn, accdt_id)
        # 검증 캐시를 즉시 끊는다 (기본 60초를 기다리지 않게)
        from shop_cfg.accdt_token_auth import invalidate
        invalidate(accdt_id)
        return {"ok": True, "action": action, **r}
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"토큰 처리 오류: {e}") from e
    finally:
        conn.close()


# ── AI 기능 사용 (SHOP_AI_YN) ─────────────────────────
# webCC AI 기능(상품 다국어 번역 등) 전체의 매장별 공통 스위치.
# 본사가 무료로 켜 주는 기능이라 CC 마스터만 보고 바꾼다 (인증 사이트도 본사 관리자만).
@router.get("/ai-yn")
def get_ai_yn(
    request: Request,
    accdt_id: str = Query(..., description="인증 아이디 (매장 키)"),
):
    session = _session(request)
    if not is_cc_master(session):
        raise HTTPException(status_code=403, detail="AI 기능 사용 설정은 CC 마스터만 볼 수 있습니다.")
    conn = accdt_conn()
    try:
        assert_shop_allowed(conn, session, accdt_id)
        return fetch_ai_yn(conn, accdt_id)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


@router.post("/ai-yn")
def post_ai_yn(
    request: Request,
    payload: Dict[str, Any] = Body(...),
):
    session = _session(request)
    if not is_cc_master(session):
        raise HTTPException(status_code=403, detail="AI 기능 사용 설정은 CC 마스터만 바꿀 수 있습니다.")
    accdt_id = (payload.get("accdt_id") or "").strip()
    ai_yn = (payload.get("ai_yn") or "").strip().upper()
    if not accdt_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    if ai_yn not in ("Y", "N"):
        raise HTTPException(status_code=400, detail="켜기 또는 끄기만 할 수 있습니다.")

    conn = accdt_conn()
    try:
        assert_shop_allowed(conn, session, accdt_id)
        r = set_ai_yn(conn, accdt_id, ai_yn, _username(session))
        # AI 사용 허용 판정 캐시를 즉시 끊는다 (10분 캐시를 기다리지 않게).
        # AI 모듈이 없거나 실패해도 설정 저장은 이미 끝났으므로 무시한다.
        try:
            from ai.core.ai_allow import invalidate_all
            invalidate_all()
        except Exception:
            pass
        return {"ok": True, **r}
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except HTTPException:
        raise
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        raise HTTPException(status_code=500, detail=f"AI 기능 사용 설정 오류: {e}") from e
    finally:
        conn.close()
