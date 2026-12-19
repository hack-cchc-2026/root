"""End-to-end verification: YOLO + Gemini plate OCR -> POST /api/gate/yolo -> GET /api/gate/captures."""
from __future__ import annotations

import os
import sys
import httpx

from detector import GateYoloDetector, load_project_env
from sample_truck import build_sample_truck_image


def main() -> int:
    load_project_env()
    api_base = os.getenv("OBRAPULSE_API_URL", "http://127.0.0.1:8787").rstrip("/")
    token = os.getenv("POSITIONS_TOKEN", "").strip() or os.getenv("ADMIN_TOKEN", "").strip() or "demo-positions-local"

    print("1) Generating synthetic truck + Chilean plate KJTR-48...")
    img_bytes = build_sample_truck_image("KJTR-48")
    print(f"   Image bytes: {len(img_bytes)}")

    print("2) Running GateYoloDetector (Ultralytics YOLO + Gemini Vision OCR)...")
    det = GateYoloDetector()
    res = det.scan_image(
        img_bytes,
        camera_source="sim",
        site_id="site-1",
        auto_scan=False,
        forward_webhook=True,
        api_token=token,
    )
    print(
        f"   Detected class={res['vehicle_class']} | plate={res['plate']} | "
        f"yolo_conf={res['yolo_confidence']} | ocr_conf={res['ocr_confidence']} | "
        f"bbox={res['bbox']} | photo_len={len(res['photo_data_url'])}"
    )
    print(f"   Webhook result: {res['webhook']}")

    if not res["webhook"] or res["webhook"].get("status_code") not in (200, 201):
        print("FAIL: Webhook POST /api/gate/yolo did not succeed")
        return 1

    print("3) Verifying GET /api/gate/captures returns saved photograph...")
    with httpx.Client(timeout=10.0) as client:
        caps = client.get(f"{api_base}/api/gate/captures").json()
    items = caps.get("captures", [])
    print(f"   Captures stored in D1: {len(items)}")
    if not items:
        print("FAIL: No captures returned from /api/gate/captures")
        return 1
    top = items[0]
    print(
        f"   Latest: id={top['id']} plate={top['plate']} order_id={top.get('order_id')} "
        f"source={top['camera_source']} photo_prefix={str(top['photo_data_url'])[:30]}"
    )
    print("PASS: E2E YOLO -> D1 plate_captures verified!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
