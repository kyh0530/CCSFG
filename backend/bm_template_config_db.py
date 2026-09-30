"""
배달 영수증 파싱 템플릿 DB 함수 (CUBE_ACCDT)
- bm_template: 플랫폼별 파싱 템플릿 (배민, 쿠팡, 요기요 등)
- bm_template_rule: 템플릿별 필드 추출 규칙
"""
import json
import logging
from datetime import datetime
from decimal import Decimal

import pyodbc

logger = logging.getLogger("bm_template_config_db")


# ── 헬퍼 ─────────────────────────────────────────

def _parse_json(val, default):
    """JSON 문자열 파싱, 실패 시 기본값"""
    if not val:
        return default
    try:
        return json.loads(val)
    except (json.JSONDecodeError, TypeError):
        return default


def _convert_row(columns, row):
    """pyodbc Row → dict + datetime/Decimal 변환"""
    d = {}
    for i, col in enumerate(columns):
        v = row[i]
        if hasattr(v, 'isoformat'):
            v = v.isoformat()
        elif isinstance(v, Decimal):
            v = int(v) if v == int(v) else float(v)
        d[col] = v
    return d


# ── 템플릿 목록 조회 ─────────────────────────────

def fetch_templates(conn: pyodbc.Connection):
    """전체 활성 템플릿 목록"""
    cur = conn.cursor()
    cur.execute("""
        SELECT tpl_id, tpl_nm, ib_bm_st, detect_keywords, detect_skip_keywords,
               detect_priority, item_option_json, sort_no, live_yn
          FROM bm_template WITH(NOLOCK)
         WHERE live_yn = 'Y'
         ORDER BY detect_priority, sort_no, tpl_id
    """)
    columns = [desc[0] for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        r = _convert_row(columns, row)
        r['detect_keywords'] = _parse_json(r.get('detect_keywords'), [])
        r['detect_skip_keywords'] = _parse_json(r.get('detect_skip_keywords'), [])
        r['item_option_json'] = _parse_json(r.get('item_option_json'), {})
        rows.append(r)
    return rows


# ── 템플릿 상세 조회 ─────────────────────────────

def fetch_template_detail(conn: pyodbc.Connection, tpl_id: str):
    """템플릿 1건 + 규칙 목록"""
    cur = conn.cursor()
    cur.execute("""
        SELECT tpl_id, tpl_nm, ib_bm_st, detect_keywords, detect_skip_keywords,
               detect_priority, item_option_json, sort_no, live_yn
          FROM bm_template WITH(NOLOCK)
         WHERE tpl_id = ?
    """, tpl_id)
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    tpl = _convert_row(columns, row)
    tpl['detect_keywords'] = _parse_json(tpl.get('detect_keywords'), [])
    tpl['detect_skip_keywords'] = _parse_json(tpl.get('detect_skip_keywords'), [])
    tpl['item_option_json'] = _parse_json(tpl.get('item_option_json'), {})

    cur.execute("""
        SELECT field_id, field_nm, start_marker, end_marker,
               extract_type, option_json, sort_no, live_yn
          FROM bm_template_rule WITH(NOLOCK)
         WHERE tpl_id = ? AND live_yn = 'Y'
         ORDER BY sort_no, field_id
    """, tpl_id)
    rule_cols = [desc[0] for desc in cur.description]
    rules = []
    for rrow in cur.fetchall():
        r = _convert_row(rule_cols, rrow)
        r['option_json'] = _parse_json(r.get('option_json'), {})
        # skip_keywords는 option_json 안에 저장
        r['skip_keywords'] = r['option_json'].pop('skip_keywords', '')
        rules.append(r)
    tpl['rules'] = rules
    return tpl


# ── 템플릿 저장 (upsert) ────────────────────────

def save_template(conn: pyodbc.Connection, data: dict, username: str):
    """템플릿 + 규칙 저장"""
    cur = conn.cursor()
    now = datetime.now()
    tpl_id = (data.get('tpl_id') or '').strip()

    # 신규: tpl_id 자동 채번
    if not tpl_id:
        cur.execute("SELECT MAX(CAST(tpl_id AS INT)) FROM bm_template WITH(NOLOCK)")
        row = cur.fetchone()
        max_id = row[0] if row and row[0] else 0
        tpl_id = str(int(max_id) + 1)

    # 존재 여부 확인
    cur.execute("SELECT 1 FROM bm_template WITH(NOLOCK) WHERE tpl_id = ?", tpl_id)
    exists = cur.fetchone() is not None

    kw_json = json.dumps(data.get('detect_keywords', []), ensure_ascii=False)
    skip_kw_json = json.dumps(data.get('detect_skip_keywords', []), ensure_ascii=False)
    item_opt_json = json.dumps(data.get('item_option_json', {}), ensure_ascii=False)

    if exists:
        cur.execute("""
            UPDATE bm_template
               SET tpl_nm = ?, ib_bm_st = ?, detect_keywords = ?,
                   detect_skip_keywords = ?, detect_priority = ?,
                   item_option_json = ?, sort_no = ?,
                   mod_usrid = ?, mod_dt = ?
             WHERE tpl_id = ?
        """, data['tpl_nm'], data['ib_bm_st'], kw_json,
             skip_kw_json, data.get('detect_priority', 10),
             item_opt_json, data.get('sort_no', 0),
             username, now, tpl_id)
    else:
        cur.execute("""
            INSERT INTO bm_template
                   (tpl_id, tpl_nm, ib_bm_st, detect_keywords, detect_skip_keywords,
                    detect_priority, item_option_json, sort_no, live_yn,
                    cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Y', ?, ?, ?, ?)
        """, tpl_id, data['tpl_nm'], data['ib_bm_st'], kw_json,
             skip_kw_json, data.get('detect_priority', 10),
             item_opt_json, data.get('sort_no', 0),
             username, now, username, now)

    # 기존 규칙 삭제 후 재삽입
    cur.execute("DELETE FROM bm_template_rule WHERE tpl_id = ?", tpl_id)
    for rule in data.get('rules', []):
        # skip_keywords를 option_json 안에 저장
        opt = dict(rule.get('option_json') or {})
        sk = rule.get('skip_keywords', '')
        if sk:
            opt['skip_keywords'] = sk
        cur.execute("""
            INSERT INTO bm_template_rule
                   (tpl_id, field_id, field_nm, start_marker, end_marker,
                    extract_type, option_json, sort_no, live_yn)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Y')
        """, tpl_id, rule['field_id'], rule['field_nm'],
             rule.get('start_marker', ''), rule.get('end_marker', ''),
             rule.get('extract_type', 'SAME_LINE'),
             json.dumps(opt, ensure_ascii=False),
             rule.get('sort_no', 0))

    # 규칙 변경 시에도 부모 템플릿의 mod_dt 갱신
    cur.execute("""
        UPDATE bm_template SET mod_usrid = ?, mod_dt = ? WHERE tpl_id = ?
    """, username, now, tpl_id)

    conn.commit()
    return {"result": "ok", "tpl_id": tpl_id}


# ── 템플릿 삭제 (soft delete) ────────────────────

def delete_template(conn: pyodbc.Connection, tpl_id: str, username: str):
    """템플릿 soft delete"""
    cur = conn.cursor()
    cur.execute("""
        UPDATE bm_template SET live_yn = 'N', mod_usrid = ?, mod_dt = ?
         WHERE tpl_id = ?
    """, username, datetime.now(), tpl_id)
    conn.commit()


# ── 테스트 파싱용: 활성 템플릿 전체 + 규칙 ─────────
# 매장(CubeStation)이 실제로 쓰는 것과 같은 목록 — live_yn='Y' 템플릿과 live_yn='Y' 규칙만.

def fetch_templates_with_rules(conn: pyodbc.Connection):
    """활성 템플릿 전체 + 각 템플릿의 규칙 (쿼리 2회)"""
    templates = fetch_templates(conn)
    by_id = {t['tpl_id']: t for t in templates}
    for t in templates:
        t['rules'] = []

    cur = conn.cursor()
    cur.execute("""
        SELECT r.tpl_id, r.field_id, r.field_nm, r.start_marker, r.end_marker,
               r.extract_type, r.option_json, r.sort_no, r.live_yn
          FROM bm_template_rule r WITH(NOLOCK)
          JOIN bm_template t WITH(NOLOCK) ON t.tpl_id = r.tpl_id
         WHERE t.live_yn = 'Y' AND r.live_yn = 'Y'
         ORDER BY r.tpl_id, r.sort_no, r.field_id
    """)
    rule_cols = [desc[0] for desc in cur.description]
    for rrow in cur.fetchall():
        r = _convert_row(rule_cols, rrow)
        r['option_json'] = _parse_json(r.get('option_json'), {})
        r['skip_keywords'] = r['option_json'].pop('skip_keywords', '')
        tpl = by_id.get(r.pop('tpl_id'))
        if tpl is not None:
            tpl['rules'].append(r)
    return templates


# ── 파싱 샘플 (BM_TEMPLATE_SAMPLE) ──────────────
# 매장 CubeStation 이 [webCC 전송] 으로 올린 bm_if 영수증 원문.
# 원문에 고객 주소·전화번호가 들어 있어 삭제는 물리 삭제.

def fetch_samples(conn: pyodbc.Connection, limit: int = 200):
    """샘플 목록 (최근순, 원문 제외)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP (?) SAMPLE_NO AS sample_no, SHOP_NM AS shop_nm, BSN_DT AS bsn_dt,
               BM_FAIL_REASON AS bm_fail_reason, CRET_DT AS cret_dt,
               LEN(BM_CONTENTS) AS content_len
          FROM BM_TEMPLATE_SAMPLE WITH(NOLOCK)
         ORDER BY SAMPLE_NO DESC
    """, limit)
    columns = [desc[0] for desc in cur.description]
    return [_convert_row(columns, row) for row in cur.fetchall()]


def fetch_sample(conn: pyodbc.Connection, sample_no: int):
    """샘플 1건 (원문 포함)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT SAMPLE_NO AS sample_no, SHOP_ACCDT_ID AS shop_accdt_id, SHOP_BIZ_NO AS shop_biz_no,
               SHOP_NM AS shop_nm, BM_PK AS bm_pk, BSN_DT AS bsn_dt,
               BM_CONTENTS AS bm_contents, BM_FAIL_REASON AS bm_fail_reason,
               CRET_USRID AS cret_usrid, CRET_DT AS cret_dt
          FROM BM_TEMPLATE_SAMPLE WITH(NOLOCK)
         WHERE SAMPLE_NO = ?
    """, sample_no)
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    return _convert_row(columns, row) if row else None


def fetch_sample_contents(conn: pyodbc.Connection, limit: int = 50):
    """일괄 테스트용 — 최근 N건 원문"""
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP (?) SAMPLE_NO AS sample_no, SHOP_NM AS shop_nm, BM_CONTENTS AS bm_contents
          FROM BM_TEMPLATE_SAMPLE WITH(NOLOCK)
         ORDER BY SAMPLE_NO DESC
    """, limit)
    columns = [desc[0] for desc in cur.description]
    return [_convert_row(columns, row) for row in cur.fetchall()]


def delete_sample(conn: pyodbc.Connection, sample_no: int) -> int:
    """샘플 물리 삭제 — 삭제 행 수 반환"""
    cur = conn.cursor()
    try:
        cur.execute("DELETE FROM BM_TEMPLATE_SAMPLE WHERE SAMPLE_NO = ?", sample_no)
        affected = cur.rowcount
        conn.commit()
        return affected
    except Exception:
        conn.rollback()
        raise
