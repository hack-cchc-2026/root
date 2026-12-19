# ObraPulse — Microservicio Cámara de Portón (`vision-yolo`)

Microservicio edge en Python (FastAPI + Ultralytics YOLO + Gemini Vision OCR) que corre fuera de Cloudflare Workers (en el notebook del portón o mini-PC) y envía cada detección + fotografía comprimida a `POST /api/gate/yolo`.

## Características
- **Ultralytics YOLO (`yolo11n.pt`)**: detecta `truck`, `bus`, `car`, `cell phone` y `book` con bounding box `[x1, y1, x2, y2]` y confianza.
- **OCR de patente chilena (`ABCD-12` / `ABCD12` / `AB-1234`)**: usa Gemini Vision (`gemini-3.5-flash-lite`) sobre el recorte prioritario o frame completo (funciona incluso mostrando una patente en papel o celular frente a la webcam).
- **Fotografía anotada + original**: comprimidas en JPEG (máx. 640 px, calidad 75%) en `data:image/jpeg;base64,...`.
- **Cooldown anti-duplicados**: 15 s por patente en modo escaneo continuo.

## Uso local (Windows PowerShell)
```powershell
py -3.10 -m venv vision-yolo\.venv
.\vision-yolo\.venv\Scripts\python.exe -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
.\vision-yolo\.venv\Scripts\python.exe -m pip install -r vision-yolo\requirements.txt
.\vision-yolo\.venv\Scripts\uvicorn.exe app:app --app-dir vision-yolo --host 127.0.0.1 --port 8001
```

## Prueba E2E (con `wrangler dev --port 8787` encendido)
```powershell
.\vision-yolo\.venv\Scripts\python.exe vision-yolo\test_yolo_gate.py
```

> **Seguridad:** `.venv/`, `outputs/`, `*.pt` y `*.onnx` están ignorados por `.gitignore`. Nunca subas pesos binarios ni claves al repositorio público.
