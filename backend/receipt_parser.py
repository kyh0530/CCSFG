# ⚠ CubeStation backend/receipt_parser.py 복사본 — 수정은 CubeStation 원본에서 하고 이 파일로 다시 복사한다.
#    webCC 배달영수증 템플릿 [테스트] 탭 전용. 매장 파싱 결과와 같아야 하므로 이 파일만 따로 고치지 않는다.
"""
배달 영수증 템플릿 기반 파서 엔진
- bm_template / bm_template_rule 설정에 따라 영수증 텍스트를 파싱
- 플랫폼 자동 식별 → 필드 추출 → 상품 파싱
"""
import re
import logging

from receipt_cleaner import clean_and_normalize

logger = logging.getLogger("receipt_parser")


def match_template(cleaned_text: str, templates: list) -> dict | None:
    """영수증 텍스트에 매칭되는 템플릿 찾기 (우선순위순)

    templates: bm_template 목록 (detect_priority ASC 정렬)
    감지 키워드 중 하나라도 포함되면 매칭 (OR 조건)
    스킵 키워드가 하나라도 포함되면 해당 템플릿 제외
    """
    if not cleaned_text or not templates:
        return None

    # 식별 범위: 앞 300자
    detect_area = cleaned_text[:300]

    for tpl in templates:
        keywords = tpl.get('detect_keywords', [])
        if not keywords:
            continue
        # 스킵 키워드: 하나라도 포함되면 이 템플릿 제외
        skip_keywords = tpl.get('detect_skip_keywords', [])
        if skip_keywords and any(sk in detect_area for sk in skip_keywords):
            continue
        # 감지 키워드: 하나라도 포함되면 매칭 (OR)
        if any(kw in detect_area for kw in keywords):
            return tpl
    return None


def extract_field(text: str, rule: dict) -> str:
    """규칙에 따라 필드 값 추출

    extract_type:
      BETWEEN  — start_marker와 end_marker 사이 텍스트
      SAME_LINE — start_marker가 있는 줄에서 마커 이후 텍스트
      KEYWORD  — start_marker 키워드가 포함된 줄의 전체 텍스트
    """
    start = rule.get('start_marker', '')
    end = rule.get('end_marker', '')
    etype = rule.get('extract_type', 'BETWEEN')
    opts = rule.get('option_json', {}) or {}

    # 규칙별 스킵 키워드 (rule 직접 또는 option_json 안)
    skip_kw = rule.get('skip_keywords', '') or (opts.get('skip_keywords', '') if opts else '')
    _skip_list = [k.strip() for k in str(skip_kw).split(',') if k.strip()] if skip_kw else []

    if not start:
        return ''

    # start_marker가 | 로 구분된 OR 조건 지원
    start_markers = [s.strip() for s in start.split('|') if s.strip()]

    # 시작 위치 찾기
    start_pos, matched_marker = _find_marker(text, start_markers, 0)
    if start_pos < 0:
        return ''

    if etype == 'SAME_LINE':
        # 해당 줄에서 마커 이후 텍스트
        line_start = text.rfind('\n', 0, start_pos)
        line_start = line_start + 1 if line_start >= 0 else 0
        line_end = text.find('\n', start_pos)
        line_end = line_end if line_end >= 0 else len(text)
        line = text[line_start:line_end]
        value = line[line.find(matched_marker) + len(matched_marker):]
        # 값이 비어있거나 구분선 문자만 남으면 → 다음 줄 사용
        if not value.strip() or _is_separator_line(value.strip()):
            next_start = line_end + 1 if line_end < len(text) else -1
            if next_start >= 0 and next_start < len(text):
                next_end = text.find('\n', next_start)
                next_end = next_end if next_end >= 0 else len(text)
                value = text[next_start:next_end]
        # 스킵 키워드가 포함된 줄이면 빈값
        if _skip_list and any(kw in value for kw in _skip_list):
            return ''
        return _apply_post_process(value.strip(), opts)

    if etype == 'KEYWORD':
        line_start = text.rfind('\n', 0, start_pos)
        line_start = line_start + 1 if line_start >= 0 else 0
        line_end = text.find('\n', start_pos)
        line_end = line_end if line_end >= 0 else len(text)
        return _apply_post_process(text[line_start:line_end].strip(), opts)

    # BETWEEN: start_marker ~ end_marker 사이
    # 마커가 있는 줄의 나머지가 비거나 구분선이면 다음 줄부터 시작
    after_marker = start_pos + len(matched_marker)
    line_end_pos = text.find('\n', start_pos)
    line_end_pos = line_end_pos if line_end_pos >= 0 else len(text)
    rest_of_line = text[after_marker:line_end_pos].strip()
    if not rest_of_line or _is_separator_line(rest_of_line):
        content_start = line_end_pos + 1 if line_end_pos < len(text) else after_marker
    else:
        content_start = after_marker

    if end:
        end_markers = [e.strip() for e in end.split('|') if e.strip()]
        end_pos, _ = _find_marker(text, end_markers, content_start)
        if end_pos < 0:
            end_pos = len(text)
    else:
        # 끝 마커 없으면 다음 줄까지
        end_pos = text.find('\n', content_start)
        if end_pos < 0:
            end_pos = len(text)

    value = text[content_start:end_pos]
    # 스킵 키워드가 포함된 줄 제거 (BETWEEN 추출 시)
    if _skip_list and value:
        lines = value.split('\n')
        lines = [ln for ln in lines if not any(kw in ln for kw in _skip_list)]
        value = '\n'.join(lines)
    return _apply_post_process(value.strip(), opts)


def parse_items(text: str, item_options: dict) -> list:
    """상품 영역 텍스트를 파싱하여 상품 목록 반환

    item_options:
      min_spaces: 상품명/수량/금액 구분 최소 공백 수 (기본 2)
      col_order: 컬럼 순서 (기본 'name,qty,amt') — 'qty,name,amt' 등
      line_pattern: 커스텀 정규식 (그룹: col_order 순서대로 캡처)
      qty_prefix: 수량 접두사 (예: 'x', '*') — '2x 떡볶이' 패턴
      option_prefix: 추가옵션 행 접두사 목록 (기본 ['+'])
      opt_has_amt: 추가옵션에 금액 표기 여부 (기본 true) — true면 금액 파싱 시도
      opt_amt_include: 추가옵션 금액을 합계에 포함할지 (기본 true)
      set_prefix: 세트구성상품 행 접두사 목록 (기본 ['└', 'ㄴ', '-'])
      set_has_amt: 세트구성에 금액 표기 여부 (기본 false) — true면 금액 파싱 시도
      set_amt_include: 세트구성 금액을 합계에 포함할지 (기본 false)
      skip_keywords: 스킵할 키워드 목록
      indent_as_set: 들여쓰기 행을 세트구성으로 처리 (기본 true)
    """
    if not text:
        return [], []

    min_spaces = item_options.get('min_spaces', 2)
    col_order = item_options.get('col_order', 'name,qty,amt')
    custom_pattern = item_options.get('line_pattern', '')
    qty_prefix = item_options.get('qty_prefix', '')
    option_prefixes = item_options.get('option_prefix', ['+'])
    opt_has_amt = item_options.get('opt_has_amt', True)
    opt_amt_include = item_options.get('opt_amt_include', True)
    set_prefixes = item_options.get('set_prefix', ['└', 'ㄴ', '-'])
    set_has_amt = item_options.get('set_has_amt', False)
    set_amt_include = item_options.get('set_amt_include', False)
    skip_keywords = item_options.get('skip_keywords', [])
    negate_keywords = item_options.get('negate_keywords', [])
    indent_as_option = item_options.get('indent_as_option', False)
    indent_as_set = item_options.get('indent_as_set', not indent_as_option)
    name_multiline = item_options.get('name_multiline', False)
    separator = ' ' * min_spaces

    # 타입 안전: 문자열이면 리스트로 변환
    if isinstance(option_prefixes, str):
        option_prefixes = [p.strip() for p in option_prefixes.split(',') if p.strip()]
    if isinstance(set_prefixes, str):
        set_prefixes = [p.strip() for p in set_prefixes.split(',') if p.strip()]
    if isinstance(skip_keywords, str):
        skip_keywords = [k.strip() for k in skip_keywords.split(',') if k.strip()]
    if isinstance(negate_keywords, str):
        negate_keywords = [k.strip() for k in negate_keywords.split(',') if k.strip()]

    # 접두사 유사 문자 정규화 (프린터마다 다른 박스 드로잉 문자 대응)
    _PREFIX_NORMALIZE = {
        '└': '└', '┗': '└', '╚': '└', '∟': '└', 'ㄴ': 'ㄴ',
    }
    def _normalize_prefix_char(s):
        if not s:
            return s
        first = s[0]
        norm = _PREFIX_NORMALIZE.get(first)
        return (norm + s[1:]) if norm else s

    option_prefixes = [_normalize_prefix_char(p) for p in option_prefixes]
    set_prefixes = [_normalize_prefix_char(p) for p in set_prefixes]

    _parse_debug = []

    lines = text.split('\n')
    items = []
    current_item = None
    last_sub = None  # 직전에 추가된 옵션/세트 (금액 줄바꿈 대응)

    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue

        # 옵션/세트 이름·금액이 다음 줄로 넘어간 경우
        if last_sub is not None:
            # 1) 숫자만 있는 줄 → 금액
            bare_num = re.match(r'^-?\d[\d,]*$', stripped)
            if bare_num:
                num = int(stripped.replace(',', ''))
                if abs(num) >= 10:
                    last_sub['amt'] = num
                    _parse_debug.append(f"AMT  | → {last_sub['name'][:30]} | {stripped}")
                    last_sub = None
                    continue
            # 2) 파싱 불가 + 새 접두사 아닌 줄 → 이름 이어붙이기
            if not _is_separator_line(stripped):
                _norm = _normalize_prefix_char(stripped)
                is_prefix = any(p and _norm.startswith(p) for p in option_prefixes + set_prefixes)
                is_item = _split_item_line(stripped, separator, col_order, custom_pattern, qty_prefix)
                if not is_prefix and not is_item:
                    last_sub['name'] = last_sub['name'] + ' ' + stripped
                    _parse_debug.append(f"NAME | → {last_sub['name'][:40]} | {stripped}")
                    continue
            last_sub = None

        # 구분선 스킵
        if _is_separator_line(stripped):
            continue

        # 접두사 비교용 정규화
        stripped_norm = _normalize_prefix_char(stripped)

        # 스킵 키워드 체크
        if any(kw in stripped for kw in skip_keywords):
            continue

        # ── 1) 추가옵션 행 판별 (+ 접두사 또는 indent_as_option) ──
        is_option = False
        for prefix in option_prefixes:
            if prefix and stripped_norm.startswith(prefix):
                is_option = True
                break
        # 들여쓰기 행 → 옵션 (indent_as_option: true)
        if not is_option and indent_as_option and line.startswith(' ') and current_item:
            is_option = True

        if is_option:
            _parse_debug.append(f"OPT  | has_parent={'Y' if current_item else 'N'} | {stripped[:40]}")
        if is_option and current_item:
            # 접두사 제거
            clean = stripped
            for prefix in option_prefixes:
                if prefix and _normalize_prefix_char(clean).startswith(prefix):
                    clean = clean[len(prefix):].strip()
                    break
            if opt_has_amt:
                # 금액 표기 있는 경우 — 파싱 시도
                opt_parts = _split_item_line(clean, separator, col_order, custom_pattern, qty_prefix)
                if opt_parts and opt_parts.get('name'):
                    opt_parts['type'] = 'option'
                    opt_parts['amt_include'] = opt_amt_include
                    current_item.setdefault('options', []).append(opt_parts)
                    last_sub = opt_parts if not opt_parts.get('amt') else None
                else:
                    sub = {'name': clean or stripped, 'qty': 1, 'amt': 0, 'type': 'option', 'amt_include': opt_amt_include}
                    current_item.setdefault('options', []).append(sub)
                    last_sub = sub
            else:
                # 금액 표기 없는 경우 — 이름만
                current_item.setdefault('options', []).append(
                    {'name': clean or stripped, 'qty': 1, 'amt': 0, 'type': 'option', 'amt_include': False})
            continue

        # ── 2) 세트구성상품 행 판별 (ㄴ, └, - 접두사) ──
        is_set = False
        for prefix in set_prefixes:
            if prefix and stripped_norm.startswith(prefix):
                is_set = True
                break

        # 들여쓰기 행 → 세트구성 (쿠팡이츠 등 스페이스 1칸 들여쓰기)
        if not is_set and not is_option and indent_as_set and line.startswith(' ') and current_item:
            is_set = True

        if is_set:
            _parse_debug.append(f"SET  | has_parent={'Y' if current_item else 'N'} | {stripped[:40]}")
        if not is_option and not is_set:
            _parse_debug.append(f"ITEM | {stripped[:40]}")
        if is_set and current_item:
            # 접두사 제거 (원본 stripped에서 제거)
            clean_name = stripped
            for prefix in set_prefixes:
                if prefix and _normalize_prefix_char(clean_name).startswith(prefix):
                    # 원본 첫 문자 길이만큼 제거
                    clean_name = clean_name[len(prefix):].strip()
                    break
            if set_has_amt:
                # 금액 표기 있는 배달사 — 파싱 시도
                set_parts = _split_item_line(clean_name, separator, col_order, custom_pattern, qty_prefix)
                if set_parts and set_parts.get('name'):
                    set_parts['type'] = 'set'
                    set_parts['amt_include'] = set_amt_include
                    current_item.setdefault('set_items', []).append(set_parts)
                    last_sub = set_parts if not set_parts.get('amt') else None
                else:
                    sub = {'name': clean_name or stripped, 'qty': 1, 'amt': 0, 'type': 'set', 'amt_include': set_amt_include}
                    current_item.setdefault('set_items', []).append(sub)
                    last_sub = sub
            else:
                # 금액 표기 없는 배달사 — 이름만
                sub = {'name': clean_name or stripped, 'qty': 1, 'amt': 0, 'type': 'set', 'amt_include': False}
                current_item.setdefault('set_items', []).append(sub)
                last_sub = sub
            continue

        # ── 3) 상품 행 파싱 ──
        parts = _split_item_line(stripped, separator, col_order, custom_pattern, qty_prefix)

        # 이전 상품이 미완성(수량 없음)이면 수량/금액 줄 또는 이름 이어붙이기 우선
        if current_item and not current_item.get('qty'):
            # 숫자만으로 구성된 줄 → 수량/금액 (예: "1  500", "2  3,000")
            qty_amt_match = re.match(r'^\s*(\d+)\s{2,}(\d[\d,]*)\s*$', stripped)
            if qty_amt_match:
                current_item['qty'] = int(qty_amt_match.group(1))
                current_item['amt'] = int(qty_amt_match.group(2).replace(',', ''))
                _parse_debug.append(f"QTY  | → {current_item['name'][:30]} | {stripped[:40]}")
                continue
            # 숫자 1개만 있는 줄 → 수량 (예: "1")
            qty_only_match = re.match(r'^\s*(\d+)\s*$', stripped)
            if qty_only_match:
                current_item['qty'] = int(qty_only_match.group(1))
                _parse_debug.append(f"QTY  | → {current_item['name'][:30]} | {stripped[:40]}")
                continue
            if not parts or not parts.get('name'):
                # 이름 이어붙이기
                current_item['name'] = current_item['name'] + ' ' + stripped
                continue

        if parts and parts.get('name'):
            current_item = parts
            items.append(current_item)
        elif current_item and stripped:
            if current_item.get('qty') and not name_multiline:
                # 이전 상품이 이미 완성 (수량 있음) → 새 상품 시작
                current_item = {'name': stripped, 'qty': 0, 'amt': 0}
                items.append(current_item)
            else:
                # 미완성 또는 name_multiline → 이름 이어붙이기
                current_item['name'] = current_item['name'] + ' ' + stripped
        elif not current_item and stripped:
            # 첫 상품 시작 (긴 상품명으로 수량/금액이 다음 줄에 오는 경우)
            current_item = {'name': stripped, 'qty': 0, 'amt': 0}
            items.append(current_item)

    # 음수 키워드 처리 (할인 등 양수 표기 → 음수 변환)
    if negate_keywords:
        def _negate_if_match(entry):
            if any(kw in entry.get('name', '') for kw in negate_keywords):
                amt = entry.get('amt', 0) or 0
                if amt > 0:
                    entry['amt'] = -amt
        for item in items:
            _negate_if_match(item)
            for o in item.get('options', []):
                _negate_if_match(o)
            for si in item.get('set_items', []):
                _negate_if_match(si)

    return items, _parse_debug


def parse_receipt(raw_text: str, templates: list) -> dict | None:
    """영수증 전체 파싱 (메인 함수)

    Args:
        raw_text: bm_if.bm_contents 원문
        templates: bm_template 목록 (rules 포함)

    Returns:
        {
            "template": { tpl_id, tpl_nm, ib_bm_st },
            "fields": { field_id: value, ... },
            "items": [ {name, qty, amt, options}, ... ],
            "cleaned_text": "클린 텍스트"
        }
    """
    cleaned = clean_and_normalize(raw_text)
    if not cleaned or len(cleaned) < 20:
        return None

    template = match_template(cleaned, templates)
    if not template:
        return None

    rules = template.get('rules', [])
    fields = {}
    items_text = ''

    for rule in rules:
        field_id = rule['field_id']
        if field_id == 'ITEMS_AREA':
            # 상품 영역은 시작/끝 마커 사이 텍스트만 추출
            items_text = extract_field(cleaned, rule)
        else:
            fields[field_id] = extract_field(cleaned, rule)

    # 상품 파싱
    item_options = template.get('item_option_json', {}) or {}
    items, parse_debug = parse_items(items_text, item_options)

    return {
        "template": {
            "tpl_id": template['tpl_id'],
            "tpl_nm": template['tpl_nm'],
            "ib_bm_st": template['ib_bm_st'],
        },
        "fields": fields,
        "items": items,
        "items_raw": items_text,
        "cleaned_text": cleaned,
        "_parse_debug": parse_debug,
    }


# ── 내부 헬퍼 ─────────────────────────────────────
def _split_item_line(line: str, separator: str,
                     col_order: str = 'name,qty,amt',
                     custom_pattern: str = '',
                     qty_prefix: str = '') -> dict | None:
    """상품 1줄을 상품명/수량/금액으로 분리

    col_order: 컬럼 순서 (기본 'name,qty,amt')
    custom_pattern: 커스텀 정규식 (그룹은 col_order 순서)
    qty_prefix: 수량 접두사 (예: 'x') — '2x 떡볶이  8000' 패턴
    """
    cols = [c.strip() for c in col_order.split(',')]

    # ── 커스텀 패턴 ──
    if custom_pattern:
        try:
            match = re.match(custom_pattern, line)
            if match:
                groups = match.groups()
                result = {'name': '', 'qty': 0, 'amt': 0}
                for i, col in enumerate(cols):
                    if i < len(groups):
                        val = (groups[i] or '').strip().replace(',', '')
                        if col == 'name':
                            result['name'] = val
                        elif col == 'qty':
                            result['qty'] = int(val) if val.isdigit() else 1
                        elif col == 'amt':
                            result['amt'] = int(val) if val.isdigit() else 0
                return result if result['name'] else None
        except re.error:
            pass  # 패턴 오류 시 기본 로직으로 폴백

    # ── qty_prefix 패턴 (예: '2x 떡볶이  8000') ──
    if qty_prefix:
        pattern = rf'^(\d+){re.escape(qty_prefix)}\s*(.+?)\s{{2,}}(\d[\d,]*)$'
        match = re.match(pattern, line)
        if match:
            return {
                'name': match.group(2).strip(),
                'qty': int(match.group(1)),
                'amt': int(match.group(3).replace(',', '')) if match.group(3).replace(',', '').isdigit() else 0,
            }

    # ── 기본 패턴: col_order에 따라 분기 ──
    if cols == ['name', 'qty', 'amt']:
        return _split_default(line)
    elif cols == ['qty', 'name', 'amt']:
        # 수량  상품명  금액
        match = re.match(r'^(\d[\d,]*)\s{2,}(.+?)\s{2,}(\d[\d,]*)$', line)
        if match:
            return {
                'name': match.group(2).strip(),
                'qty': int(match.group(1).replace(',', '')) if match.group(1).replace(',', '').isdigit() else 1,
                'amt': int(match.group(3).replace(',', '')) if match.group(3).replace(',', '').isdigit() else 0,
            }
        return _split_default(line)
    elif cols == ['name', 'amt', 'qty']:
        # 상품명  금액  수량
        match = re.match(r'^(.+?)\s{2,}(\d[\d,]*)\s+(\d[\d,]*)$', line)
        if match:
            return {
                'name': match.group(1).strip(),
                'qty': int(match.group(3).replace(',', '')) if match.group(3).replace(',', '').isdigit() else 1,
                'amt': int(match.group(2).replace(',', '')) if match.group(2).replace(',', '').isdigit() else 0,
            }
        return _split_default(line)
    elif cols == ['name', 'amt']:
        # 상품명  금액 (수량 없음)
        match = re.match(r'^(.+?)\s{2,}(\d[\d,]*)$', line)
        if match:
            return {
                'name': match.group(1).strip(),
                'qty': 1,
                'amt': int(match.group(2).replace(',', '')) if match.group(2).replace(',', '').isdigit() else 0,
            }
        return None
    else:
        return _split_default(line)


def _split_default(line: str) -> dict | None:
    """기본 상품행 분리 (상품명  수량  금액)"""
    match = re.match(r'^(.+?)\s{2,}(\d[\d,]*)\s+(-?\d[\d,]*)$', line)
    if match:
        name = match.group(1).strip()
        qty_str = match.group(2).replace(',', '')
        amt_str = match.group(3).replace(',', '')
        return {
            'name': name,
            'qty': int(qty_str) if qty_str.lstrip('-').isdigit() else 1,
            'amt': int(amt_str) if amt_str.lstrip('-').isdigit() else 0,
        }

    # 숫자 1개만 있는 경우: 10 미만이면 수량, 10 이상이면 금액
    match = re.match(r'^(.+?)\s{2,}(-?\d[\d,]*)$', line)
    if match:
        name = match.group(1).strip()
        num_str = match.group(2).replace(',', '')
        num = int(num_str) if num_str.lstrip('-').isdigit() else 0
        if 0 < abs(num) < 10:
            return {'name': name, 'qty': num, 'amt': 0}
        return {
            'name': name,
            'qty': 1,
            'amt': num,
        }

    return None


_SEPARATOR_CHARS = set('-─=.┌┐└┘━│')


def _is_separator_marker(marker: str) -> bool:
    """마커가 구분선 패턴인지 (대시/점/등호만으로 구성)"""
    stripped = marker.strip()
    return len(stripped) >= 1 and set(stripped) <= _SEPARATOR_CHARS


def _find_marker(text: str, markers: list, search_from: int = 0) -> tuple:
    """텍스트에서 마커 위치 찾기

    - 일반 마커: 줄 시작 또는 앞에 한글/영문이 아닌 경우에만 매칭
    - 구분선 마커(----,....): 해당 문자가 연속된 줄이면 매칭 (길이 무관)
    Returns: (pos, matched_marker) 또는 (-1, '')
    """
    best_pos = -1
    best_marker = ''

    for sm in markers:
        if _is_separator_marker(sm):
            # 구분선 마커 — 해당 문자의 반복 줄을 찾기
            sep_char = sm.strip()[0]
            lines = text.split('\n')
            offset = 0
            for line in lines:
                if offset >= search_from:
                    stripped = line.strip()
                    if len(stripped) >= 4 and set(stripped) <= _SEPARATOR_CHARS and sep_char in stripped:
                        if best_pos < 0 or offset < best_pos:
                            # 줄 시작 위치 ~ 줄 끝 위치, 줄 전체를 matched_marker로
                            best_pos = offset
                            best_marker = stripped
                        break
                offset += len(line) + 1  # +1 for \n
        else:
            # 일반 마커 — 단어 경계 검사
            pos = search_from
            while pos < len(text):
                pos = text.find(sm, pos)
                if pos < 0:
                    break
                if pos == 0 or text[pos - 1] in '\n\r\t :：' or not text[pos - 1].isalpha():
                    if best_pos < 0 or pos < best_pos:
                        best_pos = pos
                        best_marker = sm
                    break
                pos += 1

    return best_pos, best_marker


def _is_separator_line(line: str) -> bool:
    """구분선 여부 (-, ─, =, . 반복)"""
    cleaned = line.strip()
    if len(cleaned) < 5:
        return False
    unique = set(cleaned)
    return unique <= {'-', '─', '=', '.', '┌', '┐', '└', '┘', '━', '│'}


def _apply_post_process(value: str, opts: dict) -> str:
    """후처리 옵션 적용"""
    if not value or not opts:
        return value

    # 콤마 제거 (금액 파싱용)
    if opts.get('remove_comma'):
        value = value.replace(',', '')

    # 숫자만 추출
    if opts.get('numbers_only'):
        value = re.sub(r'[^\d]', '', value)

    # 특정 문자 제거
    remove_chars = opts.get('remove_chars', '')
    for ch in remove_chars:
        value = value.replace(ch, '')

    return value.strip()
