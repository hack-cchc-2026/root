"""FastAPI microservice for ObraPulse gate camera (YOLO + Gemini Vision plate OCR)."""
from __future__ import annotations

import base64
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from detector import GateYoloDetector

detector: GateYoloDetector | None = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global detector
    detector = GateYoloDetector()
    yield


app = FastAPI(title="ObraPulse Vision YOLO", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:8787",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8787",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ScanFrameJson(BaseModel):
    image_base64: str
    camera_source: str = "notebook_webcam"
    site_id: str = "site-1"
    auto_scan: bool = False
    forward_webhook: bool = False
    api_token: str | None = None


def _get_detector() -> GateYoloDetector:
    global detector
    if detector is None:
        detector = GateYoloDetector()
    return detector


@app.get("/health")
def health() -> dict[str, Any]:
    det = _get_detector()
    return {
        "ok": True,
        "service": "vision-yolo",
        "model": det.model_name,
        "gemini_configured": bool(det.gemini_api_key),
        "api_base": det.api_base,
    }


@app.post("/scan-frame")
async def scan_frame(
    file: UploadFile | None = File(default=None),
    camera_source: str = Form(default="notebook_webcam"),
    site_id: str = Form(default="site-1"),
    auto_scan: bool = Form(default=False),
    forward_webhook: bool = Form(default=False),
    api_token: str | None = Form(default=None),
) -> dict[str, Any]:
    if file is None:
        raise HTTPException(status_code=400, detail="Upload an image file or POST JSON to /scan-frame-json")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty image")
    return _get_detector().scan_image(
        data,
        camera_source=camera_source,
        site_id=site_id,
        auto_scan=auto_scan,
        forward_webhook=forward_webhook,
        api_token=api_token,
    )


@app.post("/scan-frame-json")
def scan_frame_json(body: ScanFrameJson) -> dict[str, Any]:
    raw = body.image_base64
    if "," in raw and raw.strip().lower().startswith("data:"):
        raw = raw.split(",", 1)[1]
    try:
        image_bytes = base64.b64decode(raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 image: {exc}") from exc
    return _get_detector().scan_image(
        image_bytes,
        camera_source=body.camera_source,
        site_id=body.site_id,
        auto_scan=body.auto_scan,
        forward_webhook=body.forward_webhook,
        api_token=body.api_token,
    )
