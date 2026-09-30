# -*- coding: utf-8 -*-
r"""
PWA/모바일 웹 아이콘 생성 스크립트 (앱 전체 CC 통일)
=================================================
PC 프론트 favicon(파란 라운드 사각형 + 흰 'CC')을 소스로 웹 아이콘을 만든다.
- icon-192 / icon-512 / apple-touch-icon : 풀블리드 파란 배경 + CC (불투명 RGB)
    · icon-512 는 manifest 에서 purpose "any maskable" → 반드시 풀블리드
    · apple-touch 는 iOS 가 자체 라운드 + 투명 비허용 → 불투명 풀블리드
- badge-72 : 알림 배지용 CC 모노크롬 실루엣 (흰색 + 알파, 안드로이드가 틴트)

⚠️ 소스가 예전엔 `외부적용/기획/app_icon.png`(빨강 큐브)였으나 CC 로 통일하며 favicon 으로 교체.
사용법:  python gen_icons.py   (실행 후 웹 빌드/배포는 별도)
"""
from PIL import Image
import os

SRC = r"H:\a.dev\webCC\frontend\public\favicon.ico"   # 파란 'CC' 라운드 아이콘
OUT_DIR = r"H:\a.dev\webCC\mobile-frontend\public\icons"
BLUE = (31, 95, 209)     # favicon CC 배경색
CC_FRAC = 0.64           # 최종 아이콘에서 CC 글자 폭 비율 (마스크 안전영역 내)
FAV_CC_FRAC = 0.6875     # favicon 원본에서 CC 글자 폭 비율(측정값 176/256)
os.makedirs(OUT_DIR, exist_ok=True)


def _favicon():
    return Image.open(SRC).convert("RGBA")


def make_full_bleed(size, out_path):
    """풀블리드 파란 + CC(64%), 불투명 RGB 저장 (iOS/Chrome 이 자체 마스크)."""
    scale = CC_FRAC / FAV_CC_FRAC          # ≈ 0.931
    w = max(1, int(round(size * scale)))
    logo = _favicon().resize((w, w), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), BLUE + (255,))
    off = (size - w) // 2
    canvas.alpha_composite(logo, (off, off))
    canvas.convert("RGB").save(out_path, "PNG", optimize=True)
    print(f"  -> {out_path} ({size}x{size}) {os.path.getsize(out_path)/1024:.1f}KB")


def make_badge(size, out_path):
    """알림 배지: CC 흰색 실루엣 + 투명 배경 (색은 시스템이 틴트)."""
    fav = _favicon()
    px = fav.load()
    w, h = fav.size
    mask = Image.new("L", (w, h), 0)
    mpx = mask.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            # 흰 글자(CC)만 실루엣으로
            mpx[x, y] = a if (a > 128 and r > 180 and g > 180 and b > 180) else 0
    badge = Image.new("RGBA", (w, h), (255, 255, 255, 0))
    badge.putalpha(mask)
    badge = badge.resize((size, size), Image.LANCZOS)
    badge.save(out_path, "PNG", optimize=True)
    print(f"  -> {out_path} ({size}x{size}) {os.path.getsize(out_path)/1024:.1f}KB")


if __name__ == "__main__":
    print("PWA/웹 아이콘 생성 중 (CC)...")
    make_full_bleed(192, os.path.join(OUT_DIR, "icon-192.png"))
    make_full_bleed(512, os.path.join(OUT_DIR, "icon-512.png"))
    make_full_bleed(192, os.path.join(OUT_DIR, "apple-touch-icon.png"))  # 기존 크기 192 유지
    make_badge(96,  os.path.join(OUT_DIR, "badge-72.png"))               # 기존 크기 96 유지
    print("완료!")
