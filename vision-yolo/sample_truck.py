"""Generates a clean synthetic Chilean truck + license plate JPEG for local YOLO/OCR testing."""
from __future__ import annotations

import io
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


def build_sample_truck_image(plate: str = "KJTR-48") -> bytes:
    w, h = 960, 540
    img = Image.new("RGB", (w, h), (226, 232, 240))
    draw = ImageDraw.Draw(img)

    # Road / sky background
    draw.rectangle([0, 0, w, 340], fill=(148, 197, 235))
    draw.rectangle([0, 340, w, h], fill=(51, 65, 85))
    draw.line([(0, 445), (w, 445)], fill=(245, 158, 11), width=6)

    # Simple truck silhouette (front/side)
    draw.rounded_rectangle([180, 120, 640, 345], radius=12, fill=(248, 250, 252), outline=(15, 23, 42), width=4)
    draw.rounded_rectangle([620, 185, 800, 345], radius=14, fill=(217, 119, 6), outline=(15, 23, 42), width=4)
    draw.rectangle([665, 205, 775, 265], fill=(30, 41, 59))
    for cx in (290, 540, 725):
        draw.ellipse([cx - 46, 308, cx + 46, 400], fill=(15, 23, 42))
        draw.ellipse([cx - 22, 332, cx + 22, 376], fill=(148, 163, 184))

    # Crisp Chilean plate displayed prominently on the lower front/center
    px1, py1, px2, py2 = 290, 398, 670, 512
    draw.rounded_rectangle([px1, py1, px2, py2], radius=12, fill=(255, 255, 255), outline=(15, 23, 42), width=6)
    draw.rectangle([px1 + 8, py1 + 8, px2 - 8, py1 + 26], fill=(30, 58, 138))

    try:
        font_lg = ImageFont.truetype("arialbd.ttf", 64)
        font_sm = ImageFont.truetype("arialbd.ttf", 14)
    except OSError:
        try:
            font_lg = ImageFont.truetype("arial.ttf", 64)
            font_sm = ImageFont.truetype("arial.ttf", 14)
        except OSError:
            font_lg = ImageFont.load_default()
            font_sm = ImageFont.load_default()

    draw.text((px1 + 150, py1 + 9), "CHILE", fill=(255, 255, 255), font=font_sm)
    draw.text((px1 + 42, py1 + 30), plate, fill=(15, 23, 42), font=font_lg)

    # Branding on truck box
    draw.text((225, 195), "ACEROS DEL SUR", fill=(15, 23, 42), font=font_lg if hasattr(font_lg, "size") and font_lg.size < 40 else font_sm)
    draw.text((225, 225), "DESPACHO OBRA  OC-1001", fill=(71, 85, 105), font=font_sm)

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


if __name__ == "__main__":
    out_dir = Path(__file__).resolve().parent / "outputs"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "sample_truck_kjtr48.jpg"
    out_file.write_bytes(build_sample_truck_image("KJTR-48"))
    print(f"SAVED: {out_file} ({out_file.stat().st_size} bytes)")
