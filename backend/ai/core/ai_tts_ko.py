"""AI 공통 기반 - 한국어 음성용 숫자 읽기 (음성 합성 앞 단계)

음성 엔진은 숫자를 그대로 주면 '19시'를 '십구 시', '1만 원'을 '일만 원', '3잔'을 '삼 잔'처럼 읽어 어색하다
(2026-10-01 사용자 지적). 화면 글은 숫자 그대로 두고, 음성 엔진에 보낼 때만 한글 발음으로 바꾼다.
  · 고유어로 읽는 단위: 시(시각)·시간·개·잔·명·번·번째·배·가지·곳·살·마리·그릇·병·판·팀·테이블·군데·달
  · 금액 단위(만·억·천)는 값으로 합쳐 읽는다: 1만 → 만, 356만 → 삼백오십육만, 1.5억 → 일억 오천만
  · 24시간제 시각은 때를 붙인다: 19시 → 저녁 일곱 시 (앞에 오전·오후 등이 있으면 그대로)
  · 그 밖의 단위(원·건·일·년·주·분·위·회·개월 …)와 단위 없는 숫자는 한자어: 311건 → 삼백십일건
순수 함수 — DB·패키지 없음.
"""
import re

_SINO = "영일이삼사오육칠팔구"
_N1 = ("", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉")
_N10 = ("", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔")
_MONTH = {6: "유월", 10: "시월"}
_MULT = {"조": 10 ** 12, "억": 10 ** 8, "만": 10 ** 4, "천": 1000}
# 긴 것부터 (개월·주일을 개·주보다, 달러를 달보다, 시즌을 시보다 먼저)
_SINO_FIRST = ("개월", "주일", "시즌", "달러")
_NATIVE = ("시간", "테이블", "그릇", "가지", "군데", "마리", "번째", "개", "잔", "명", "번", "배", "곳", "살",
           "병", "판", "팀", "달")
_SYMBOL = (("%p", "퍼센트포인트"), ("%", "퍼센트"), ("℃", "도"), ("mm", "밀리미터"), ("ml", "밀리리터"),
           ("mL", "밀리리터"), ("kg", "킬로그램"), ("km", "킬로미터"))
_PERIOD = ("오전", "오후", "아침", "낮", "저녁", "밤", "새벽")
# 한자어로 읽고 한 칸 띄울 단위 (삼백십일 건 · 칠 일) — 띄어야 엔진이 자연스럽게 끊어 읽는다
_SINO_SPACED = ("개월", "주일", "달러", "원", "건", "일", "년", "주", "분", "초", "위", "회", "도", "층", "호", "점",
                "차", "등")
_UNIT_HEADS = tuple({u[0] for u in (*_SINO_FIRST, *_NATIVE, *_MULT, "시", "월", "원", "건", "일", "년", "주",
                                    "분", "초", "위", "회", "도")} | {s[0][0] for s in _SYMBOL})

_NUM_RE = re.compile(r"(?<![0-9A-Za-z.])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?")


def _sino4(n: int) -> str:
    out = ""
    for val, nm in ((1000, "천"), (100, "백"), (10, "십"), (1, "")):
        d, n = divmod(n, val)
        if d:
            out += ("" if d == 1 and nm else _SINO[d]) + nm
    return out


def sino(n: int) -> str:
    """한자어 수: 11450 → 만 천사백오십, 150000000 → 일억 오천만."""
    if n == 0:
        return "영"
    if n < 0:
        return "마이너스 " + sino(-n)
    parts = []
    for val, nm in ((10 ** 12, "조"), (10 ** 8, "억"), (10 ** 4, "만"), (1, "")):
        g, n = divmod(n, val)
        if g:
            parts.append(("" if (nm == "만" and g == 1) else _sino4(g)) + nm)
    return " ".join(parts)


def native(n: int) -> str:
    """고유어 수 (단위 앞 꼴): 3 → 세, 20 → 스무, 21 → 스물한, 123 → 백스물세. 0·만 이상은 한자어."""
    if n <= 0 or n >= 10000:
        return sino(n)
    h, r = divmod(n, 100)
    head = sino(h * 100) if h else ""
    if not r:
        return head
    t, o = divmod(r, 10)
    return head + ("스무" if r == 20 else _N10[t] + _N1[o])


def _decimal(int_s: str, frac: str) -> str:
    return sino(int(int_s)) + " 점 " + "".join(_SINO[int(d)] for d in frac)


def _hour(h: int, text_before: str) -> str:
    """시각 → '저녁 일곱 시'. 앞에 때(오전·오후 …)가 이미 있으면 붙이지 않는다."""
    prefix = ""
    if text_before.rstrip().endswith(_PERIOD):
        if h > 12:
            h -= 12
    elif h in (0, 24):
        prefix, h = "밤 ", 12
    elif 13 <= h <= 17:
        prefix, h = "오후 ", h - 12
    elif 18 <= h <= 20:
        prefix, h = "저녁 ", h - 12
    elif 21 <= h <= 23:
        prefix, h = "밤 ", h - 12
    elif 25 <= h <= 28:
        prefix, h = "새벽 ", h - 24
    return f"{prefix}{native(h)} 시"


def _symbol_at(text: str, j: int):
    for sym, word in _SYMBOL:
        if text.startswith(sym, j):
            nxt = text[j + len(sym): j + len(sym) + 1]
            if not (sym.isascii() and sym[-1].isalpha() and nxt.isascii() and nxt.isalpha()):
                return sym, word
    return None


# 영문 낱말 읽기 (엔진이 철자로 읽는 것만) — 앞뒤가 영문이 아닐 때만 바꾼다 ('POS에서' → '포스에서')
_WORDS = {"POS": "포스"}
_WORD_RE = re.compile(r"(?<![A-Za-z])(" + "|".join(_WORDS) + r")(?![A-Za-z])")


def to_speech(text: str) -> str:
    """화면 글 → 음성 엔진에 보낼 글 (숫자·일부 영문 낱말만 한글 발음으로)."""
    text = _WORD_RE.sub(lambda m: _WORDS[m.group(1)], text or "")
    if not text or not any(ch.isdigit() for ch in text):
        return text or ""
    out, pos = [], 0
    for m in _NUM_RE.finditer(text):
        s, e = m.start(), m.end()
        if s < pos:
            continue
        int_s, frac = m.group(1).replace(",", ""), m.group(2)
        neg = s > 0 and text[s - 1] == "-" and (s == 1 or text[s - 2] in " (~/")
        if neg:
            s -= 1
        # 시:분 (14:30)
        if not frac and text[e:e + 1] == ":" and re.match(r"\d{2}(?!\d)", text[e + 1:e + 3] + text[e + 3:e + 4]):
            mm = int(text[e + 1:e + 3])
            spoken = _hour(int(int_s), text[:s]) + (f" {sino(mm)} 분" if mm else "")
            out.append(text[pos:s] + spoken)
            pos = e + 3
            continue
        j = e
        if text[j:j + 1] == " " and text[j + 1:j + 2].startswith(_UNIT_HEADS):
            j += 1
        rest = text[j:]
        num = int(int_s)
        spoken, used = None, 0

        mult = next((u for u in _MULT if rest.startswith(u)), None)
        sym = _symbol_at(text, j)
        if mult:                                           # 356만 · 1.5억 · 2천
            val = num * _MULT[mult] + (int(frac) * _MULT[mult] // 10 ** len(frac) if frac else 0)
            exact = not frac or (int(frac) * _MULT[mult]) % (10 ** len(frac)) == 0
            spoken = sino(val) if exact else _decimal(int_s, frac) + " " + mult
            used = len(mult)
        elif sym:                                          # 42% · 3℃ · 5mm
            body = _decimal(int_s, frac) if frac else sino(num)
            if neg:
                body = ("영하 " if sym[1] == "도" else "마이너스 ") + body
                neg = False
            spoken, used = f"{body} {sym[1]}", len(sym[0])
        elif rest.startswith(_SINO_FIRST):
            spoken = (_decimal(int_s, frac) if frac else sino(num)) + " "
        elif rest.startswith("시") and not rest.startswith("시간") and not frac:     # 시각
            spoken, used = _hour(num, text[:s]), 1
        elif rest.startswith("월") and not frac and 1 <= num <= 12 and not rest.startswith("월요"):
            spoken, used = _MONTH.get(num, sino(num) + "월"), 1
        else:
            nat = next((u for u in _NATIVE if rest.startswith(u)), None)
            if nat and not frac:
                if nat == "번째" and num == 1:
                    spoken = "첫 번째"
                else:
                    spoken = f"{native(num)} {nat}"
                used = len(nat)
            elif rest.startswith("도") and neg:
                spoken, used, neg = "영하 " + (_decimal(int_s, frac) if frac else sino(num)) + " 도", 1, False
            else:
                spoken = _decimal(int_s, frac) if frac else sino(num)
                if rest.startswith(_SINO_SPACED):
                    spoken += " "
        if neg:
            spoken = "마이너스 " + spoken
        if not used and j > e:                 # 원문에 이미 띄어 쓴 칸이 남아 있다
            spoken = spoken.rstrip()
        out.append(text[pos:s] + spoken)
        pos = j + used if used else e
    out.append(text[pos:])
    return "".join(out)
