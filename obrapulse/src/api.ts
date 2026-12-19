import type { ObraPulseState, SampleDteResponse } from './types';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data;
}

export async function fetchState(): Promise<ObraPulseState> {
  const res = await fetch('/api/state', { cache: 'no-store' });
  return parseJsonOrThrow<ObraPulseState>(res);
}

export async function fetchHealth(): Promise<{ ok: boolean; model?: string; site?: string }> {
  const res = await fetch('/api/health', { cache: 'no-store' });
  return parseJsonOrThrow(res);
}

export async function resetDemo(): Promise<{ ok: boolean; state: ObraPulseState }> {
  const res = await fetch('/api/reset', { method: 'POST' });
  return parseJsonOrThrow(res);
}

export async function fetchSampleDte(): Promise<SampleDteResponse> {
  const res = await fetch('/api/sample-dte', { cache: 'no-store' });
  return parseJsonOrThrow<SampleDteResponse>(res);
}

export async function triggerGpsDelay(
  ocId = 'OC-4410',
  delayMinutes = 50,
  message = 'Camión detenido por congestión en Autopista Central; ETA actualizado +50 min.'
): Promise<{ ok: boolean; result?: { summary?: string; model?: string }; state: ObraPulseState }> {
  const res = await fetch('/api/iot/gps', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      oc_id: ocId,
      delay_minutes: delayMinutes,
      message,
      source: 'demo',
    }),
  });
  return parseJsonOrThrow(res);
}

export async function sendDriverMessage(
  message: string,
  ocId = 'OC-4410'
): Promise<{ ok: boolean; result?: { summary?: string; model?: string }; state: ObraPulseState }> {
  const res = await fetch('/api/agent/driver-message', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ oc_id: ocId, message }),
  });
  return parseJsonOrThrow(res);
}

export async function sendDriverAudio(
  audioBase64: string,
  mimeType: string,
  ocId = 'OC-4410'
): Promise<{ ok: boolean; result?: { summary?: string; model?: string }; state: ObraPulseState }> {
  const res = await fetch('/api/agent/driver-audio', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      oc_id: ocId,
      audio_base64: audioBase64,
      mime_type: mimeType,
    }),
  });
  return parseJsonOrThrow(res);
}

export async function triggerRfidScan(
  tagUid = 'TAG-OC-4410',
  minutosAtraso?: number
): Promise<{ ok: boolean; state: ObraPulseState }> {
  const res = await fetch('/api/iot/rfid', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tag_uid: tagUid,
      ...(typeof minutosAtraso === 'number' ? { minutos_atraso: minutosAtraso } : {}),
    }),
  });
  return parseJsonOrThrow(res);
}

export async function inspectDte(payload: {
  oc_id: string;
  image_base64?: string;
  mime_type?: 'image/png' | 'image/jpeg';
  use_sample?: boolean;
  minutos_atraso?: number;
}): Promise<{ ok: boolean; result?: { summary?: string; model?: string }; state: ObraPulseState }> {
  const res = await fetch('/api/agent/inspect-dte', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function decideApproval(
  token: string,
  decision: 'approve' | 'reject'
): Promise<{ ok: boolean; message: string; state: ObraPulseState }> {
  const res = await fetch(`/api/approvals/${encodeURIComponent(token)}/${decision}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ resolved_by: 'Jefe de Obra (Panel Control Tower)' }),
  });
  return parseJsonOrThrow(res);
}
