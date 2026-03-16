"""
PWA 아이콘 생성 스크립트
원본 app_icon.png를 그대로 리사이즈
"""
from PIL import Image
import os

SRC = r"H:\webCC\외부적용\기획\app_icon.png"
OUT_DIR = r"H:\webCC\mobile-frontend\public\icons"
os.makedirs(OUT_DIR, exist_ok=True)

def make_icon(src_path, size, out_path):
    img = Image.open(src_path).convert("RGBA")
    # 1) 흰 배경 위에 합성
    white_bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    white_bg.paste(img, (0, 0), img)
    rgb = white_bg.convert("RGB")
    # 2) 그림자 무시하고 로고 본체만 크롭 (임계값 200 이하 = 로고)
    threshold = 200
    px = rgb.load()
    w_orig, h_orig = rgb.size
    top = bottom = left = right = None
    for y in range(h_orig):
        for x in range(w_orig):
            r, g, b = px[x, y]
            if r < threshold or g < threshold or b < threshold:
                if top is None: top = y
                bottom = y
                if left is None or x < left: left = x
                if right is None or x > right: right = x
    if top is not None:
        rgb = rgb.crop((left, top, right + 1, bottom + 1))
    # 3) 정사각형 + 5% 패딩 (흰 배경)
    w, h = rgb.size
    max_side = max(w, h)
    pad = int(max_side * 0.05)
    canvas_size = max_side + pad * 2
    square = Image.new("RGB", (canvas_size, canvas_size), (255, 255, 255))
    square.paste(rgb, (pad + (max_side - w) // 2, pad + (max_side - h) // 2))
    # 4) 최종 리사이즈 + 256색 팔레트 PNG 저장 (투명도 없음)
    square = square.resize((size, size), Image.LANCZOS)
    palettized = square.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
    palettized.save(out_path, "PNG", optimize=True)
    file_kb = os.path.getsize(out_path) / 1024
    print(f"  -> {out_path} ({size}x{size}) {file_kb:.1f}KB")

print("PWA 아이콘 생성 중...")
make_icon(SRC, 192, os.path.join(OUT_DIR, "icon-192.png"))
make_icon(SRC, 512, os.path.join(OUT_DIR, "icon-512.png"))
make_icon(SRC, 180, os.path.join(OUT_DIR, "apple-touch-icon.png"))
print("완료!")
