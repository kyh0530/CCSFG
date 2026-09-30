"""
배달 영수증 파싱 템플릿 API 라우터 (CUBE_ACCDT DB)
- 템플릿 CRUD
- 테스트 파싱: 매장이 [webCC 전송]으로 올린 영수증 원문(BM_TEMPLATE_SAMPLE)을
  화면에서 편집 중인 템플릿으로 파싱 (파서는 CubeStation receipt_parser 복사본)
- CC 아이디 전용 기능
"""
import logging
import os
import pyodbc
from fastapi import APIRouter, HTTPException, Query, Request
from common_db import get_conn
import bm_template_config_db as tpl_db
from receipt_parser import parse_receipt
from receipt_cleaner import clean_and_normalize

logger = logging.getLogger("bm_template_config_router")

router = APIRouter(prefix="/api/bm-template", tags=["배달 영수증 템플릿"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _auth_conn() -> pyodbc.Connection:
    """CUBE_ACCDT 연결"""
    conn_str = os.getenv("WEBCC_AUTH_DB_CONN_STR", "")
    if not conn_str:
        raise HTTPException(status_code=500, detail="AUTH DB 설정 없음")
    conn = get_conn(conn_str)
    conn.timeout = 120
    return conn


# ── 템플릿 목록 ──────────────────────────────────
@router.get("/list")
def get_template_list(request: Request):
    _get_username(request)
    conn = _auth_conn()
    try:
        return tpl_db.fetch_templates(conn)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 템플릿 상세 ──────────────────────────────────
@router.get("/detail")
def get_template_detail(
    request: Request,
    tpl_id: str = Query(..., description="템플릿 ID"),
):
    _get_username(request)
    conn = _auth_conn()
    try:
        result = tpl_db.fetch_template_detail(conn, tpl_id)
        if not result:
            raise HTTPException(status_code=404, detail="템플릿 없음")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
    finally:
        conn.close()


# ── 템플릿 저장 ──────────────────────────────────
@router.post("/save")
def save_template(request: Request, body: dict):
    username = _get_username(request)
    conn = _auth_conn()
    try:
        return tpl_db.save_template(conn, body, username)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
    finally:
        conn.close()


# ── 템플릿 삭제 ──────────────────────────────────
@router.post("/delete")
def delete_template(request: Request, body: dict):
    username = _get_username(request)
    conn = _auth_conn()
    try:
        tpl_db.delete_template(conn, body['tpl_id'], username)
        return {"result": "ok"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
    finally:
        conn.close()


# ══════════════════════════════════════════════
#  테스트 파싱 (매장 전송 샘플 + 편집 중 템플릿)
# ══════════════════════════════════════════════

# ── 샘플 목록 ────────────────────────────────────
@router.get("/samples")
def get_sample_list(request: Request):
    _get_username(request)
    conn = _auth_conn()
    try:
        return tpl_db.fetch_samples(conn)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"샘플 조회 오류: {e}") from e
    finally:
        conn.close()


# ── 샘플 상세 (원문 + 클린 텍스트) ────────────────
@router.get("/sample")
def get_sample(
    request: Request,
    sample_no: int = Query(..., description="샘플 순번"),
):
    _get_username(request)
    conn = _auth_conn()
    try:
        row = tpl_db.fetch_sample(conn, sample_no)
        if not row:
            raise HTTPException(status_code=404, detail="샘플 없음")
        row['cleaned_text'] = clean_and_normalize(row.pop('bm_contents', '') or '')
        return row
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"샘플 조회 오류: {e}") from e
    finally:
        conn.close()


# ── 샘플 삭제 (물리 삭제 — 고객 주소·전화번호 포함 원문) ──
@router.post("/sample/delete")
def delete_sample(request: Request, body: dict):
    username = _get_username(request)
    sample_no = body.get('sample_no')
    if not sample_no:
        raise HTTPException(status_code=400, detail="sample_no 필수")
    conn = _auth_conn()
    try:
        affected = tpl_db.delete_sample(conn, int(sample_no))
        logger.info("배달영수증 샘플 삭제: sample_no=%s, rows=%s, user=%s", sample_no, affected, username)
        return {"result": "ok", "deleted": affected}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"샘플 삭제 오류: {e}") from e
    finally:
        conn.close()


# ── 테스트 파싱 (단건) ────────────────────────────
@router.post("/test-parse")
def test_parse(request: Request, body: dict):
    """샘플 1건을 편집 중 템플릿으로 파싱

    body: { sample_no: int, template: {저장 payload 와 같은 형식} }
    서버에 저장된 활성 템플릿 전체에서 편집 중 템플릿만 화면 내용으로 바꿔 끼운 뒤
    매장과 같은 규칙으로 자동 매칭한다 (다른 템플릿이 먼저 잡히는 경우도 그대로 드러남).
    """
    _get_username(request)
    sample_no = body.get('sample_no')
    if not sample_no:
        raise HTTPException(status_code=400, detail="sample_no 필수")
    conn = _auth_conn()
    try:
        row = tpl_db.fetch_sample(conn, int(sample_no))
        if not row:
            raise HTTPException(status_code=404, detail="샘플 없음")
        templates, edit_info = _merge_edit_template(
            tpl_db.fetch_templates_with_rules(conn), body.get('template'))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"테스트 파싱 오류: {e}") from e
    finally:
        conn.close()

    try:
        raw = row.get('bm_contents') or ''
        result = parse_receipt(raw, templates)
        if not result:
            return {"success": False, "message": "매칭되는 템플릿 없음",
                    "cleaned_text": clean_and_normalize(raw), **edit_info}

        result['matched_edit'] = result['template']['tpl_id'] == edit_info['edit_tpl_id']
        if not result.get('items'):
            return {"success": False, "message": "상품 파싱 실패 (0건)",
                    "cleaned_text": clean_and_normalize(raw), **result, **edit_info}

        mismatch = _amt_mismatch(result)
        if mismatch:
            result['_amt_mismatch'] = mismatch

        # 디버그: 상품영역 각 줄의 첫 글자 코드포인트 (접두사 인식 문제 진단용)
        items_raw = result.get('items_raw', '')
        if items_raw:
            debug_lines = []
            for ln in items_raw.split('\n'):
                s = ln.strip()
                if s:
                    first_chars = ', '.join(f'U+{ord(c):04X}' for c in s[:3])
                    debug_lines.append(f"{first_chars} | {s[:40]}")
            result['_debug_codepoints'] = debug_lines

        return {"success": True, **result, **edit_info}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"파싱 오류: {e}") from e


# ── 일괄 테스트 ───────────────────────────────────
@router.post("/batch-test")
def batch_test(request: Request, body: dict):
    """최근 샘플 N건(최대 50)을 편집 중 템플릿으로 일괄 파싱

    body: { template: {저장 payload 와 같은 형식}, limit?: int }
    """
    _get_username(request)
    limit = min(int(body.get('limit') or 50), 50)
    conn = _auth_conn()
    try:
        rows = tpl_db.fetch_sample_contents(conn, limit)
        templates, edit_info = _merge_edit_template(
            tpl_db.fetch_templates_with_rules(conn), body.get('template'))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일괄 테스트 오류: {e}") from e
    finally:
        conn.close()

    try:
        results = []
        success = 0
        for row in rows:
            parsed = parse_receipt(row.get('bm_contents') or '', templates)
            items = parsed.get('items') if parsed else None
            # bool() 필수: items(리스트)를 그대로 두면 JSON []→JS truthy 로 OK 오표시
            ok = bool(items)
            if ok:
                success += 1
            results.append({
                "sample_no": row['sample_no'],
                "shop_nm": row.get('shop_nm') or '',
                "success": ok,
                "template": parsed['template']['tpl_nm'] if parsed else None,
                "matched_edit": bool(parsed) and parsed['template']['tpl_id'] == edit_info['edit_tpl_id'],
                "item_count": len(items) if items else 0,
                # 단건 '합계'와 동일 기준: 본품 + 옵션/세트(합산대상) 포함
                "total_amt": _sum_item_amt(items) if items else 0,
                "amt_mismatch": _amt_mismatch(parsed) if ok else '',
            })
        return {
            "total": len(results),
            "success": success,
            "fail": len(results) - success,
            "results": results,
            **edit_info,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일괄 테스트 오류: {e}") from e


def _sum_item_amt(items) -> int:
    """상품 금액 합계 — 본품 + 옵션(amt_include 기본 True) + 세트구성(amt_include True) 합산.
    CubeStation bm_template_router._sum_item_amt 와 같은 기준."""
    total = 0
    for it in (items or []):
        total += it.get('amt', 0) or 0
        for o in it.get('options', []):
            if o.get('amt_include', True):
                total += o.get('amt', 0) or 0
        for si in it.get('set_items', []):
            if si.get('amt_include'):
                total += si.get('amt', 0) or 0
    return total


def _amt_mismatch(result) -> str:
    """영수증 합계금액(TOTAL_AMT)과 상품 합산이 다르면 안내 문구, 같거나 비교 불가면 ''"""
    parsed_total = ((result or {}).get('fields') or {}).get('TOTAL_AMT', '')
    total_str = str(parsed_total).replace(',', '').strip()
    if not total_str.isdigit():
        return ''
    expected = int(total_str)
    item_sum = _sum_item_amt(result.get('items'))
    return f"합계 {expected:,} ≠ 상품합산 {item_sum:,}" if expected != item_sum else ''


def _merge_edit_template(db_templates: list, edit: dict | None):
    """저장된 활성 템플릿 목록에 편집 중 템플릿을 끼워 매장과 같은 매칭 순서로 정렬.

    - 저장된 템플릿이면 같은 tpl_id 를 편집 내용으로 교체, 신규면 추가
    - 편집 중 사용여부(live_yn)가 'N' 이면 매장처럼 매칭 대상에서 뺀다
    - 정렬: detect_priority, sort_no, tpl_id (매장 bm_template_db.fetch_templates 의 ORDER BY 와 같음)
      sort_no 는 저장 payload 에 없어 저장 시 0 으로 들어가므로(save_template) 편집 중 템플릿도 0

    반환: (templates, {"edit_tpl_id", "edit_excluded"})
    """
    templates = list(db_templates or [])
    if not edit:
        return templates, {"edit_tpl_id": None, "edit_excluded": False}

    edit_id = str(edit.get('tpl_id') or '').strip()
    if not edit_id:
        # 신규: save_template 채번(MAX+1)과 같은 ID 로 흉내 (정렬 위치를 맞추기 위함)
        ids = [int(t['tpl_id']) for t in templates if str(t.get('tpl_id', '')).isdigit()]
        edit_id = str(max(ids) + 1 if ids else 1)

    rules = []
    for r in edit.get('rules') or []:
        rules.append({
            'field_id': r.get('field_id', ''),
            'field_nm': r.get('field_nm', ''),
            'start_marker': r.get('start_marker', '') or '',
            'end_marker': r.get('end_marker', '') or '',
            'extract_type': r.get('extract_type', 'SAME_LINE') or 'SAME_LINE',
            'option_json': dict(r.get('option_json') or {}),
            'skip_keywords': r.get('skip_keywords', '') or '',
            'sort_no': int(r.get('sort_no') or 0),
            'live_yn': 'Y',
        })
    rules.sort(key=lambda r: (r['sort_no'], r['field_id']))

    edit_tpl = {
        'tpl_id': edit_id,
        'tpl_nm': edit.get('tpl_nm', '') or '(편집 중)',
        'ib_bm_st': edit.get('ib_bm_st', '') or '',
        'detect_keywords': list(edit.get('detect_keywords') or []),
        'detect_skip_keywords': list(edit.get('detect_skip_keywords') or []),
        'detect_priority': int(edit.get('detect_priority') or 10),
        'item_option_json': dict(edit.get('item_option_json') or {}),
        'sort_no': 0,
        'live_yn': edit.get('live_yn') or 'Y',
        'rules': rules,
    }

    templates = [t for t in templates if str(t.get('tpl_id')) != edit_id]
    excluded = edit_tpl['live_yn'] != 'Y'
    if not excluded:
        templates.append(edit_tpl)

    def _key(t):
        sort_no = t.get('sort_no')
        return (int(t.get('detect_priority') or 0),
                -1 if sort_no is None else int(sort_no),
                str(t.get('tpl_id', '')))
    templates.sort(key=_key)
    return templates, {"edit_tpl_id": edit_id, "edit_excluded": excluded}
