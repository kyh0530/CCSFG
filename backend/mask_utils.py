"""
mask_utils.py – 개인정보 마스킹 공통 유틸리티

고객(customer) 등 PII가 포함된 데이터를 API 응답으로 내보내기 직전 마스킹한다.
※ 마스킹은 반드시 백엔드(응답 직렬화 직전)에서 수행 — 프론트 마스킹은 devtools로 노출됨.

설계 문서: docs/고객관리_개인정보보호_설계.md

마스킹 대상(🟨 일반 PII):
  이름 · 전화(대표/1/2) · 이메일 · 주소/우편번호 · 현금영수증번호 · 자유텍스트(특기/메모/정보)
마스킹 제외(노출):
  멤버십 카드번호 · 생년월일 · 성별 · 결혼 · 기념일 · 회사명 · 포인트/금액
이식 제외(이 모듈도 절대 다루지 않음):
  주민/사업자등록번호(cs_rgst_nb) · 계좌번호(cs_bank_nb)
"""


def _s(v) -> str:
    """None/공백 안전 문자열 변환"""
    return '' if v is None else str(v)


def mask_name(v) -> str:
    """이름 마스킹: 홍길동→홍*동, 2자→홍*, 4자+→첫·끝만"""
    s = _s(v).strip()
    n = len(s)
    if n <= 1:
        return s
    if n == 2:
        return s[0] + '*'
    if n == 3:
        return s[0] + '*' + s[2]
    return s[0] + '*' * (n - 2) + s[-1]


def mask_tel(v) -> str:
    """전화번호 가운데 마스킹: 01012345678→010-****-5678"""
    s = _s(v).strip()
    if not s:
        return ''
    digits = ''.join(c for c in s if c.isdigit())
    n = len(digits)
    if n == 0:
        return ''
    if n <= 4:
        return '*' * n
    if n == 11:                       # 휴대폰
        return f"{digits[:3]}-****-{digits[7:]}"
    if n == 10:                       # 010-xxx-xxxx / 02-xxxx-xxxx
        if digits.startswith('02'):
            return f"02-****-{digits[6:]}"
        return f"{digits[:3]}-***-{digits[6:]}"
    # 그 외: 앞 3 + 가운데 마스킹 + 뒤 4
    front, back = 3, 4
    if n <= front + back:
        return digits[:front] + '*' * (n - front)
    return digits[:front] + '*' * (n - front - back) + digits[-back:]


def mask_email(v) -> str:
    """이메일 마스킹: abcde@x.com→a****@x.com (도메인은 노출)"""
    s = _s(v).strip()
    if not s:
        return ''
    if '@' not in s:
        return s[0] + '*' * (len(s) - 1) if len(s) > 1 else '*'
    local, domain = s.split('@', 1)
    if not local:
        masked_local = ''
    elif len(local) == 1:
        masked_local = '*'
    else:
        masked_local = local[0] + '*' * (len(local) - 1)
    return f"{masked_local}@{domain}"


def mask_addr(v) -> str:
    """주소 마스킹: 시/구/동까지 노출, 상세주소(번지·동·호) 마스킹"""
    s = _s(v).strip()
    if not s:
        return ''
    parts = s.split()
    if len(parts) <= 2:
        return s                      # 시/구 수준만 → 그대로
    return f"{parts[0]} {parts[1]} ***"


def mask_postcode(v) -> str:
    """우편번호 마스킹: 06236→06***"""
    s = _s(v).strip()
    if not s:
        return ''
    if len(s) <= 2:
        return '*' * len(s)
    return s[:2] + '*' * (len(s) - 2)


def mask_text(v) -> str:
    """자유텍스트(특기/메모/정보): 패턴 마스킹 불가 → 내용 있으면 *** 로 통째 가림"""
    s = _s(v).strip()
    return '***' if s else ''


# 컬럼 → 마스킹 함수 매핑 (🟨 대상만. 카드·생년월일·성별 등은 미포함=노출)
_CUSTOMER_MASKERS = {
    'cs_nm':           mask_name,
    'cs_kr_nm':        mask_name,
    'cs_mst_tel':      mask_tel,
    'cs_1st_tel':      mask_tel,
    'cs_2nd_tel':      mask_tel,
    'cs_cash_rct_nb':  mask_tel,      # 번호형(휴대폰/사업자)
    'cs_mail_id':      mask_email,    # SELECT에서 id@com 으로 합쳐서 내려옴
    'cs_postcode':     mask_postcode,
    'cs_1st_ads_info': mask_addr,
    'cs_2nd_ads_info': mask_addr,
    'cs_3rd_ads_info': mask_addr,
    'cs_4th_ads_info': mask_addr,
    'cs_etc_ads_info': mask_addr,
    'cs_note':         mask_text,
    'memo':            mask_text,
    'info':            mask_text,
}


def mask_customer(row: dict, unmask: bool = False) -> dict:
    """
    고객 dict 마스킹. unmask=True(권한자 + 명시 요청)이면 원본 그대로 반환.
    검색 내부용 계산컬럼(filter_tel)은 항상 응답에서 제거.
    """
    r = dict(row)
    r.pop('filter_tel', None)
    if unmask:
        return r
    for key, fn in _CUSTOMER_MASKERS.items():
        if key in r and r[key] not in (None, ''):
            r[key] = fn(r[key])
    return r
