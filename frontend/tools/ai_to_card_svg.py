# -*- coding: utf-8 -*-
"""
업체가 보낸 일러스트(.ai) 카드 디자인을 QR 카드 발행 화면용 SVG 로 바꾸는 도구.

왜 필요한가
    QR 카드 발행 화면은 배경으로 SVG 만 받는다. 업체 본사 디자이너는 보통 .ai 로 준다.
    .ai 는 "PDF 호환 파일"로 저장돼 있으면 속이 PDF 라서 여기서 읽을 수 있다.

하는 일
    1. .ai(PDF) 를 벡터 그대로 SVG 로 바꾼다. 글꼴로 남은 글자도 윤곽선(패스)으로 바꾼다
       → 인쇄소 Illustrator 에서 "사용할 수 없는 글꼴" 경고가 안 뜬다.
    2. 좌표를 pt → mm 로 바꾼다 (화면이 mm 기준으로 QR 자리·판 격자를 계산한다).
    3. QR 자리(id="qr-slot", 41×41mm)와 그 뒤 흰 여백 사각형을 넣는다.
       디자인 배경이 투명이어도 QR 이 읽히도록 흰 바탕을 깐다(흰 원단이면 안 보인다).
    4. 카드가 78×109mm(표준, 도련 2mm 포함)면 재단선 가이드를 넣어 화면이 도련을 알게 한다.
       화면에서 [재단선 점선 표시]를 끄면(기본) 인쇄물에는 안 나온다.
    5. QR 자리에 디자인이 겹치면 알려준다.

사용
    python frontend/tools/ai_to_card_svg.py <업체디자인.ai> <출력.svg>
    python frontend/tools/ai_to_card_svg.py <업체디자인.ai> <출력.svg> --slot 18.5,49.6
                                    # QR 자리 왼쪽 위 좌표(mm)를 직접 지정

    의존: pip install pymupdf
    결과 SVG 를 QR 카드 발행 화면의 [SVG 파일 선택] 으로 고르면 된다.
"""
import argparse
import re
import sys

import fitz  # PyMuPDF

PT2MM = 25.4 / 72
SLOT_MM = 41.0            # QrCardIssue.jsx SLOT_SIZE_MM 과 같아야 한다 (41칸 × 1mm)
QUIET_MM = 3.0            # QR 둘레 흰 여백
STD_CARD = (78.0, 109.0)  # 표준 카드(도련 포함) — 재단 후 74×105mm
STD_BLEED = 2.0
STD_SLOT = (18.5, 49.6)   # 표준 카드의 QR 자리 (기본 디자인과 같은 위치)


def mm(v):
    return v * PT2MM


def fmt(v):
    return f"{v:.3f}".rstrip('0').rstrip('.')


def find_slot(page, card_w, card_h):
    """QR 자리 왼쪽 위(mm). 표준 카드면 표준 위치, 아니면 가장 큰 빈 가로띠 가운데."""
    if (round(card_w, 1), round(card_h, 1)) == STD_CARD:
        return STD_SLOT
    spans = sorted((mm(d["rect"].y0), mm(d["rect"].y1)) for d in page.get_drawings())
    merged = []
    for y0, y1 in spans:
        if merged and y0 <= merged[-1][1] + 1.0:
            merged[-1][1] = max(merged[-1][1], y1)
        else:
            merged.append([y0, y1])
    gaps = [(0.0, merged[0][0])] if merged else [(0.0, card_h)]
    gaps += [(a[1], b[0]) for a, b in zip(merged, merged[1:])]
    if merged:
        gaps.append((merged[-1][1], card_h))
    top, bottom = max(gaps, key=lambda g: g[1] - g[0])
    return ((card_w - SLOT_MM) / 2, (top + bottom) / 2 - SLOT_MM / 2)


def overlaps(page, box):
    """box(mm, x0,y0,x1,y1) 안으로 들어오는 디자인 도형 수."""
    x0, y0, x1, y1 = box
    n = 0
    for d in page.get_drawings():
        r = d["rect"]
        if mm(r.x1) > x0 and mm(r.x0) < x1 and mm(r.y1) > y0 and mm(r.y0) < y1:
            n += 1
    return n


def convert(src, dst, slot=None):
    try:
        doc = fitz.open(src)
    except Exception as e:
        raise SystemExit(f"[오류] 파일을 열 수 없습니다: {e}\n"
                         "       일러스트에서 [다른 이름으로 저장 → PDF 호환 파일 만들기] 를 켜고 "
                         "다시 저장해 달라고 하세요.")
    if doc.page_count != 1:
        print(f"  [주의] 아트보드가 {doc.page_count}개입니다. 첫 번째만 씁니다.")
    page = doc[0]
    card_w, card_h = mm(page.rect.width), mm(page.rect.height)

    fonts = page.get_fonts()
    images = page.get_images()
    if fonts:
        print(f"  [알림] 글꼴로 남은 글자가 있어 윤곽선으로 바꿉니다: {[f[3] for f in fonts]}")
    if images:
        print(f"  [주의] 사진/비트맵 {len(images)}개가 들어 있습니다. 인쇄 해상도를 확인하세요.")

    body = page.get_svg_image(text_as_path=True)

    # 루트 태그·Inkscape 전용 속성 제거, 알맹이만 남긴다
    body = body[body.index('>', body.index('<svg')) + 1:body.rindex('</svg>')]
    body = re.sub(r'\s+inkscape:[\w-]+="[^"]*"', '', body)
    # 아트보드 전체를 자르는 clipPath 는 의미가 없고, 판에 70장 반복되면 id 가 겹친다 → 제거
    clip = re.search(r'<clipPath id="([^"]+)">\s*<path[^>]*d="M0 [\d.]+H[\d.]+V0H0Z"/>\s*</clipPath>',
                     body)
    if clip:
        cid = clip.group(1)
        body = body.replace(clip.group(0), '')
        body = re.sub(rf'<g clip-path="url\(#{re.escape(cid)}\)">', '<g>', body)
    body = re.sub(r'<defs>\s*</defs>\s*', '', body)
    if re.search(r'\bid="', body):
        print("  [주의] 디자인 안에 id 가 남아 있습니다. 판에서 여러 장 반복되면 id 가 겹칩니다.")

    sx, sy = slot or find_slot(page, card_w, card_h)
    quiet = (sx - QUIET_MM, sy - QUIET_MM, sx + SLOT_MM + QUIET_MM, sy + SLOT_MM + QUIET_MM)
    hit = overlaps(page, quiet)
    if quiet[0] < 0 or quiet[1] < 0 or quiet[2] > card_w or quiet[3] > card_h:
        raise SystemExit(f"[오류] QR 자리({fmt(sx)},{fmt(sy)})가 카드 밖으로 나갑니다. --slot 으로 지정하세요.")

    std = (round(card_w, 1), round(card_h, 1)) == STD_CARD
    trim = ('<g fill="none" stroke="#0F172A" stroke-width="0.15" stroke-dasharray="1.5 1.5" '
            f'opacity="0.35"><rect x="{fmt(STD_BLEED)}" y="{fmt(STD_BLEED)}" '
            f'width="{fmt(card_w - STD_BLEED * 2)}" height="{fmt(card_h - STD_BLEED * 2)}"/></g>\n'
            if std else '')

    out = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{fmt(card_w)}mm" height="{fmt(card_h)}mm" '
        f'viewBox="0 0 {fmt(card_w)} {fmt(card_h)}">'
        f'<title>테이블 QR 카드 — {fmt(card_w)}×{fmt(card_h)}mm (원본 {src.replace(chr(92), "/").split("/")[-1]})</title>\n'
        f'<g transform="scale({PT2MM:.7f})">{body}</g>\n'
        # QR 뒤 흰 여백 — 디자인 배경이 투명이어도 QR 이 읽히게 한다
        f'<rect x="{fmt(quiet[0])}" y="{fmt(quiet[1])}" width="{fmt(SLOT_MM + QUIET_MM * 2)}" '
        f'height="{fmt(SLOT_MM + QUIET_MM * 2)}" rx="4" fill="#FFFFFF"/>\n'
        # QR 자리 — 발행 화면이 이 사각형을 QR 로 바꿔 끼운다
        f'<rect id="qr-slot" x="{fmt(sx)}" y="{fmt(sy)}" width="{fmt(SLOT_MM)}" '
        f'height="{fmt(SLOT_MM)}" fill="#FFFFFF"/>\n'
        f'{trim}</svg>\n'
    )
    with open(dst, 'w', encoding='utf-8') as f:
        f.write(out)

    print(f"  카드 {fmt(card_w)}×{fmt(card_h)}mm"
          + (f" (재단 후 {fmt(card_w - 4)}×{fmt(card_h - 4)}mm, 도련 2mm)" if std else ""))
    print(f"  QR 자리 ({fmt(sx)}, {fmt(sy)}) {fmt(SLOT_MM)}×{fmt(SLOT_MM)}mm · 흰 여백 {fmt(QUIET_MM)}mm")
    print(f"  QR 자리에 겹치는 디자인: {'없음' if hit == 0 else f'{hit}개 — 위치를 확인하세요!'}")
    print(f"  {len(out):,}B → {dst}")
    return hit


def main():
    ap = argparse.ArgumentParser(description="업체 .ai 카드 디자인 → QR 카드 발행 화면용 SVG")
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--slot", help="QR 자리 왼쪽 위 x,y (mm)")
    a = ap.parse_args()
    slot = tuple(float(v) for v in a.slot.split(",")) if a.slot else None
    hit = convert(a.src, a.dst, slot)
    return 1 if hit else 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
