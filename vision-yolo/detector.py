"""Edge detector for ObraPulse gate camera: Ultralytics YOLO + Gemini Vision plate OCR.

Designed for notebook webcams today and mobile cameras later. Runs outside Cloudflare Workers
because isolates do not support PyTorch/YOLO natively.
"""
from __future__ import annotations

import base64
import io
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from PIL import Image, ImageDraw, ImageFont
from ultralytics import YOLO

TARGET_CLASSES = {"truck", "bus", "car", "cell phone", "book"}
VEHICLE_PRIORITY = {"truck": 4, "bus": 3, "car": 2, "cell phone": 1, "book": 1}
PLATE_REGEX = re.compile(r"\b([A-Z]{4}[-\s]?\d{2}|[A-Z]{2}[-\s]?\d{4})\b")
MAX_WIDTH = 640
JPEG_QUALITY = 75
COOLDOWN_SECONDS = 15.0
GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models"


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def load_project_env() -> None:
    root = Path(__file__).resolve().parent.parent
    _load_env_file(root / ".env")
    _load_env_file(root / "api" / ".dev.vars")


def normalize_plate(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = re.sub(r"[^A-Z0-9]", "", raw.upper())
    if len(cleaned) == 6 and cleaned[:4].isalpha() and cleaned[4:].isdigit():
        return f"{cleaned[:4]}-{cleaned[4:]}"
    if len(cleaned) == 6 and cleaned[:2].isalpha() and cleaned[2:].isdigit():
        return f"{cleaned[:2]}-{cleaned[2:]}"
    m = PLATE_REGEX.search(raw.upper())
    if m:
        token = re.sub(r"[\s-]", "", m.group(1))
        if len(token) == 6 and token[:4].isalpha():
            return f"{token[:4]}-{token[4:]}"
        if len(token) == 6 and token[:2].isalpha():
            return f"{token[:2]}-{token[2:]}"
    return None


def _compress_to_data_url(img: Image.Image) -> str:
    work = img.convert("RGB")
    if work.width > MAX_WIDTH:
        ratio = MAX_WIDTH / float(work.width)
        work = work.resize((MAX_WIDTH, max(1, int(work.height * ratio))), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    work.save(buf, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _image_to_jpeg_base64(img: Image.Image) -> str:
    work = img.convert("RGB")
    if work.width > 960:
        ratio = 960 / float(work.width)
        work = work.resize((960, max(1, int(work.height * ratio))), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    work.save(buf, format="JPEG", quality=82)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _draw_annotations(
    img: Image.Image,
    bbox: list[int] | None,
    vehicle_class: str,
    confidence: float,
    plate: str | None,
) -> Image.Image:
    annotated = img.convert("RGB").copy()
    draw = ImageDraw.Draw(annotated)
    try:
        font = ImageFont.truetype("arial.ttf", max(16, int(annotated.width * 0.032)))
        font_sm = ImageFont.truetype("arial.ttf", max(13, int(annotated.width * 0.022)))
    except OSError:
        font = ImageFont.load_default()
        font_sm = ImageFont.load_default()

    if bbox and len(bbox) == 4:
        x1, y1, x2, y2 = bbox
        color = (245, 158, 11) if plate else (56, 189, 248)
        draw.rectangle([x1, y1, x2, y2], outline=color, width=4)
        label = f"YOLO {vehicle_class} {confidence * 100:.0f}%"
        tb = draw.textbbox((x1, max(0, y1 - 24)), label, font=font_sm)
        draw.rectangle([tb[0] - 4, tb[1] - 2, tb[2] + 6, tb[3] + 2], fill=color)
        draw.text((tb[0] + 1, tb[1]), label, fill=(2, 6, 23), font=font_sm)

    # Prominent Chilean plate banner at bottom-left
    if plate:
        banner = f"PATENTE: {plate}"
        bx, by = 14, max(14, annotated.height - 52)
        tb = draw.textbbox((bx, by), banner, font=font)
        draw.rectangle([tb[0] - 8, tb[1] - 6, tb[2] + 10, tb[3] + 6], fill=(248, 250, 252), outline=(15, 23, 42), width=3)
        draw.text((bx, by), banner, fill=(15, 23, 42), font=font)
    else:
        banner = f"DETECCION: {vehicle_class.upper()} (sin patente legible)"
        bx, by = 14, max(14, annotated.height - 44)
        tb = draw.textbbox((bx, by), banner, font=font_sm)
        draw.rectangle([tb[0] - 6, tb[1] - 4, tb[2] + 8, tb[3] + 4], fill=(15, 23, 42), outline=(244, 63, 94), width=2)
        draw.text((bx, by), banner, fill=(253, 164, 175), font=font_sm)

    return annotated


class GateYoloDetector:
    def __init__(self, model_name: str = "yolo11n.pt") -> None:
        load_project_env()
        self.model_name = model_name
        self.model = self._load_model(model_name)
        self._last_seen: dict[str, float] = {}
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
        self.api_base = os.getenv("OBRAPULSE_API_URL", "http://127.0.0.1:8787").rstrip("/")
        self.positions_token = os.getenv("POSITIONS_TOKEN", "").strip() or os.getenv("ADMIN_TOKEN", "").strip()

    @staticmethod
    def _load_model(name: str) -> YOLO:
        weights_dir = Path(__file__).resolve().parent / "outputs"
        weights_dir.mkdir(parents=True, exist_ok=True)
        try:
            return YOLO(str(weights_dir / name))
        except Exception:
            return YOLO(str(weights_dir / "yolov8n.pt"))

    def _read_plate_gemini(self, img: Image.Image) -> tuple[str | None, float]:
        if not self.gemini_api_key:
            return None, 0.0
        b64 = _image_to_jpeg_base64(img)
        prompt = (
            "Lee la patente vehicular chilena visible en la imagen (formatos ABCD-12, ABCD12 o AB-1234). "
            "Puede estar en un camion, auto, hoja impresa o pantalla de celular. "
            'Responde SOLO JSON valido: {"plate": "ABCD-12" o null, "confidence": 0.0}'
        )
        models = [self.gemini_model]
        if "gemini-flash-latest" not in models:
            models.append("gemini-flash-latest")

        for model in models:
            url = f"{GEMINI_BASE}/{model}:generateContent"
            payload = {
                "contents": [
                    {
                        "role": "user",
                        "parts": [
                            {"text": prompt},
                            {"inlineData": {"mimeType": "image/jpeg", "data": b64}},
                        ],
                    }
                ],
                "generationConfig": {
                    "temperature": 0,
                    "maxOutputTokens": 128,
                    "responseMimeType": "application/json",
                },
            }
            try:
                with httpx.Client(timeout=18.0) as client:
                    res = client.post(
                        url,
                        headers={"x-goog-api-key": self.gemini_api_key, "content-type": "application/json"},
                        json=payload,
                    )
                if res.status_code != 200:
                    continue
                data = res.json()
                parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts).strip()
                if text.startswith("```"):
                    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE).strip()
                parsed = json.loads(text)
                plate = normalize_plate(parsed.get("plate"))
                conf = float(parsed.get("confidence") or (0.88 if plate else 0.0))
                return plate, max(0.0, min(1.0, conf))
            except Exception:
                continue
        return None, 0.0

    def _in_cooldown(self, plate: str) -> bool:
        now = time.monotonic()
        last = self._last_seen.get(plate)
        if last is not None and (now - last) < COOLDOWN_SECONDS:
            return True
        self._last_seen[plate] = now
        return False

    def scan_image(
        self,
        image_bytes: bytes,
        camera_source: str = "notebook_webcam",
        site_id: str = "site-1",
        auto_scan: bool = False,
        forward_webhook: bool = False,
        api_token: str | None = None,
    ) -> dict[str, Any]:
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        results = self.model.predict(img, verbose=False, conf=0.20)
        detections: list[dict[str, Any]] = []

        for r in results:
            names = r.names
            for box in r.boxes:
                cls_id = int(box.cls[0].item())
                cls_name = str(names.get(cls_id, cls_id))
                conf = float(box.conf[0].item())
                x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
                detections.append(
                    {
                        "class": cls_name,
                        "confidence": round(conf, 4),
                        "bbox": [x1, y1, x2, y2],
                        "priority": VEHICLE_PRIORITY.get(cls_name, 0) if cls_name in TARGET_CLASSES else 0,
                    }
                )

        # Pick best target detection (truck > bus > car > cell phone/book)
        targets = [d for d in detections if d["class"] in TARGET_CLASSES]
        best = sorted(targets, key=lambda d: (d["priority"], d["confidence"]), reverse=True)[0] if targets else None
        vehicle_class = best["class"] if best else "plate_card"
        bbox = best["bbox"] if best else None
        yolo_conf = best["confidence"] if best else 0.0

        # Priority crop for plate OCR; fallback to full frame (vital for printed/phone plate cards)
        plate: str | None = None
        ocr_conf = 0.0
        if bbox:
            pad = 12
            crop = img.crop(
                (
                    max(0, bbox[0] - pad),
                    max(0, bbox[1] - pad),
                    min(img.width, bbox[2] + pad),
                    min(img.height, bbox[3] + pad),
                )
            )
            plate, ocr_conf = self._read_plate_gemini(crop)
        if not plate:
            plate, ocr_conf = self._read_plate_gemini(img)

        combined_conf = round(max(yolo_conf, ocr_conf) if not (yolo_conf and ocr_conf) else (yolo_conf * 0.4 + ocr_conf * 0.6), 4)
        annotated = _draw_annotations(img, bbox, vehicle_class, max(yolo_conf, ocr_conf), plate)
        photo_data_url = _compress_to_data_url(img)
        annotated_data_url = _compress_to_data_url(annotated)
        detected_at = datetime.now(timezone.utc).isoformat()

        cooldown_skipped = False
        webhook_result: dict[str, Any] | None = None
        if plate and auto_scan and self._in_cooldown(plate):
            cooldown_skipped = True
        elif plate and forward_webhook:
            token = (api_token or self.positions_token).strip()
            headers = {"content-type": "application/json"}
            if token:
                headers["authorization"] = f"Bearer {token}"
            try:
                with httpx.Client(timeout=15.0) as client:
                    resp = client.post(
                        f"{self.api_base}/api/gate/yolo",
                        headers=headers,
                        json={
                            "site_id": site_id,
                            "plate": plate,
                            "vehicle_class": vehicle_class,
                            "confidence": combined_conf,
                            "bbox": bbox,
                            "camera_source": camera_source,
                            "photo_data_url": photo_data_url,
                            "annotated_photo_data_url": annotated_data_url,
                            "detected_at": detected_at,
                        },
                    )
                webhook_result = {"status_code": resp.status_code, "body": resp.json() if "json" in resp.headers.get("content-type", "") else resp.text}
            except Exception as exc:
                webhook_result = {"error": str(exc)}

        return {
            "ok": True,
            "plate": plate,
            "vehicle_class": vehicle_class,
            "confidence": combined_conf,
            "yolo_confidence": yolo_conf,
            "ocr_confidence": ocr_conf,
            "bbox": bbox,
            "detections_count": len(detections),
            "camera_source": camera_source,
            "site_id": site_id,
            "photo_data_url": photo_data_url,
            "annotated_photo_data_url": annotated_data_url,
            "detected_at": detected_at,
            "cooldown_skipped": cooldown_skipped,
            "webhook": webhook_result,
        }
