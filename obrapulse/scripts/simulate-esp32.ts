import { loadEnv } from '../server/env.ts';

loadEnv();

const API_URL = (process.env.API_URL || 'http://localhost:3001').replace(/\/+$/, '');
const DEVICE_TOKEN = (process.env.DEVICE_TOKEN || '').trim();

async function sendGpsEvent(): Promise<void> {
  const payload = {
    oc_id: 'OC-4410',
    delay_minutes: 50,
    lat: -33.4148,
    lng: -70.5941,
    message: 'ESP32-S3 4G GPS: detención detectada en Autopista Central (+50 min).',
  };

  console.log(`[ESP32-S3] Enviando POST ${API_URL}/api/iot/gps ...`);
  const res = await fetch(`${API_URL}/api/iot/gps`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(DEVICE_TOKEN ? { 'x-device-token': DEVICE_TOKEN } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string; result?: { model?: string; steps?: number } };
  if (!res.ok) {
    throw new Error(`GPS HTTP ${res.status}: ${data.error ?? JSON.stringify(data)}`);
  }
  console.log(
    `  OK — Agente JIT ejecutado (modelo=${data.result?.model ?? 'n/a'}, steps=${data.result?.steps ?? 'n/a'})`
  );
}

async function sendRfidEvent(): Promise<void> {
  const payload = {
    tag_uid: 'TAG-OC-4410',
    timestamp: new Date().toISOString(),
    minutos_atraso: 50,
  };

  console.log(`[ESP32-S3] Enviando POST ${API_URL}/api/iot/rfid ...`);
  const res = await fetch(`${API_URL}/api/iot/rfid`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(DEVICE_TOKEN ? { 'x-device-token': DEVICE_TOKEN } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string; delivery?: { oc_number?: string; estado?: string } };
  if (!res.ok) {
    throw new Error(`RFID HTTP ${res.status}: ${data.error ?? JSON.stringify(data)}`);
  }
  console.log(
    `  OK — ${data.delivery?.oc_number ?? 'OC-4410'} marcada ${data.delivery?.estado ?? 'EN_PORTERIA'}`
  );
}

async function main(): Promise<void> {
  const mode = (process.argv[2] || 'both').toLowerCase();
  if (!DEVICE_TOKEN) {
    console.warn('Aviso: DEVICE_TOKEN está vacío en .env; el servidor solo exigirá token si DEVICE_TOKEN está configurado.');
  }

  if (mode === 'gps') {
    await sendGpsEvent();
  } else if (mode === 'rfid') {
    await sendRfidEvent();
  } else if (mode === 'both') {
    await sendGpsEvent();
    await sendRfidEvent();
  } else {
    throw new Error(`Modo no reconocido: "${mode}". Usa: gps | rfid | both`);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error en simulate-esp32: ${message}`);
  process.exit(1);
});
