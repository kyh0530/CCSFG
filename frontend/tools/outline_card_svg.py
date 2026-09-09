# -*- coding: utf-8 -*-
"""
QR 카드 배경 SVG 의 글자를 아웃라인(패스)으로 바꾸는 도구.

왜 필요한가
    인쇄소에서 Illustrator 로 열면 "사용할 수 없는 글꼴" 경고가 뜨고 글자가 다른
    글꼴로 대체된다. 카드 SVG 가 Pretendard 를 이름으로만 참조하기 때문이다.
    글자를 미리 패스로 만들어 두면 글꼴이 없는 PC 에서도 모양이 그대로 나온다.
    (래스터 이미지가 아니라 벡터 패스라 인쇄 품질 손실도 없다.)

언제 돌리나
    디자이너에게 새 카드 SVG 를 받았을 때 한 번. 결과물을
    frontend/src/assets/ 에 넣으면 QR 발행 화면이 그대로 쓴다.

사용
    python frontend/tools/outline_card_svg.py <원본.svg> <출력.svg>
    python frontend/tools/outline_card_svg.py --badge      # cubeQR 배지 패스만 출력

    의존: pip install fonttools   (Pretendard 는 C:/Windows/Fonts 에 설치돼 있어야 함)

같이 하는 정리
    - C2PA 서명 메타데이터 제거 (카드마다 8KB 씩 붙어 판 파일이 커진다)
    - "QR 코드 배치 영역 41×41mm" 같은 시안 안내 문구 제거
    - 글꼴 관련 속성(font-family/size/weight/letter-spacing/text-anchor) 제거
    남기는 것: id="qr-slot" 자리표시 사각형, 재단선 점선 가이드 (화면에서 선택)
"""
import io
import re
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

FONT_DIR = "C:/Windows/Fonts"
WEIGHT_FILE = {
    900: "Pretendard-Black.ttf",   800: "Pretendard-ExtraBold.ttf",
    700: "Pretendard-Bold.ttf",    600: "Pretendard-SemiBold.ttf",
    500: "Pretendard-Medium.ttf",  400: "Pretendard-Regular.ttf",
}
# 좌표 소수점 자리. 2 = 0.01mm(10μm) — 인쇄 해상도(2400dpi ≈ 10.6μm)보다 곱다.
PRECISION = 2

_cache = {}


def _load(weight):
    w = min(WEIGHT_FILE, key=lambda k: abs(k - weight))
    if w not in _cache:
        f = TTFont(f"{FONT_DIR}/{WEIGHT_FILE[w]}")
        _cache[w] = (f['head'].unitsPerEm, f.getBestCmap(), f['hmtx'], f.getGlyphSet())
    return _cache[w]


def text_path(text, size, weight, spacing, x, y, anchor):
    """글자 → SVG path d 문자열. 좌표는 이미 mm 로 변환돼 있어 transform 이 필요 없다."""
    upem, cmap, hmtx, gs = _load(weight)
    s = size / upem
    runs, total = [], 0.0
    for ch in text:
        gn = cmap.get(ord(ch))
        adv = (hmtx[gn][0] * s) if gn else 0.0
        runs.append((gn, adv))
        total += adv + spacing          # letter-spacing 은 마지막 글자 뒤에도 붙는다(CSS 규칙)
    cx = x - total / 2 if anchor == 'middle' else (x - total if anchor == 'end' else x)
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.{PRECISION}f}".rstrip('0').rstrip('.'))
    for gn, adv in runs:
        if gn:
            # 폰트는 Y 가 위로, SVG 는 아래로 → y 를 뒤집어(-s) 베이스라인에 맞춘다
            gs[gn].draw(TransformPen(pen, (s, 0, 0, -s, cx, y)))
        cx += adv + spacing
    return pen.getCommands()


TEXT_RE = re.compile(r'<text\b([^>]*)>(.*?)</text>', re.S)
ATTR_RE = re.compile(r'(\S+?)="([^"]*)"')


def outline_svg(svg):
    """SVG 안의 <text> 를 전부 <path> 로 바꾼다. 부모 <g> 속성 상속을 처리한다."""
    g_open = [(m.start(), dict(ATTR_RE.findall(m.group(1))))
              for m in re.finditer(r'<g\b([^>]*)>', svg)]
    n = 0

    def repl(m):
        nonlocal n
        attrs = dict(ATTR_RE.findall(m.group(1)))
        text = re.sub(r'\s+', ' ', m.group(2)).strip()
        if not text:
            return m.group(0)

        def inh(name, default):
            if name in attrs:
                return attrs[name]
            for gpos, ga in reversed(g_open):       # 자기를 감싸는 가장 가까운 <g>
                if gpos < m.start() and name in ga:
                    return ga[name]
            return default

        weight = str(inh('font-weight', '400')).replace('normal', '400').replace('bold', '700')
        d = text_path(text,
                      float(attrs.get('font-size', 3)), int(weight),
                      float(inh('letter-spacing', '0')),
                      float(attrs['x']), float(attrs['y']),
                      inh('text-anchor', 'start'))
        n += 1
        op = f' fill-opacity="{attrs["fill-opacity"]}"' if 'fill-opacity' in attrs else ''
        # 뒤의 주석은 나중에 사람이 볼 때 어떤 글자였는지 알기 위한 것 (인쇄에 영향 없음)
        return f'<path d="{d}" fill="{inh("fill", "#000000")}"{op}/><!-- {text} -->'

    return TEXT_RE.sub(repl, svg), n


def clean(svg):
    """인쇄 납품물에 남으면 안 되는 것 제거 (QrCardIssue.jsx sanitizeBg 와 같은 규칙)."""
    svg = re.sub(r'<metadata>[\s\S]*?</metadata>\s*', '', svg)
    svg = re.sub(r'\s*xmlns:c2pa="[^"]*"', '', svg)
    svg = re.sub(r'<g\b[^>]*>(?:(?!</?g\b)[\s\S])*?배치 영역(?:(?!</?g\b)[\s\S])*?</g>\s*', '', svg)
    return svg


def strip_font_attrs(svg):
    for a in ('font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor'):
        svg = re.sub(rf'\s*{a}="[^"]*"', '', svg)
    # 속성을 다 뺀 빈 <g> 는 지운다 (<g > 또는 <g>)
    return re.sub(r'<g\s*>\s*\n?', '<g>', svg)


def main():
    if sys.argv[1:2] == ['--badge']:
        # QR 중앙 cubeQR 배지 — QrCardIssue.jsx 가 배지 중심으로 translate 해서 쓴다.
        # 원점(0,0)이 글자 베이스라인의 가운데가 되도록 x=0, y=0 으로 뽑는다.
        print(text_path('cubeQR', 3.0, 800, -0.06, 0, 0, 'middle'))
        return 0

    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    src, dst = sys.argv[1], sys.argv[2]
    svg = io.open(src, encoding='utf-8').read()
    out, n = outline_svg(clean(svg))
    out = strip_font_attrs(out)
    io.open(dst, 'w', encoding='utf-8').write(out)
    print(f"<text> {n}개 → <path> 변환")
    print(f"  남은 <text> {len(re.findall('<text', out))}개 / "
          f"font-family {len(re.findall('font-family', out))}개 / "
          f"metadata {len(re.findall('<metadata', out))}개")
    print(f"  {len(svg):,}B → {len(out):,}B")
    return 0


if __name__ == '__main__':
    sys.exit(main())
