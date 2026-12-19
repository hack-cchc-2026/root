import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ApprovalRecord } from '../types';
import {
  CheckCircleIcon,
  MailIcon,
  MicIcon,
  RadioIcon,
  ScanIcon,
  SendIcon,
  SpinnerIcon,
  SquareIcon,
  TruckIcon,
  UploadIcon,
  XCircleIcon,
} from './Icons';

interface DemoScriptBarProps {
  busyTask: string | null;
  pendingApprovals: ApprovalRecord[];
  onSimulateGps: () => void;
  onSendDriverMessage: (msg: string) => void;
  onSendDriverAudio: (base64: string, mimeType: string) => void;
  onSimulateRfid: () => void;
  onUseSampleDte: () => void;
  onUploadDteFile: (file: File) => void;
  onDecideApproval: (token: string, decision: 'approve' | 'reject') => void;
}

export function DemoScriptBar({
  busyTask,
  pendingApprovals,
  onSimulateGps,
  onSendDriverMessage,
  onSendDriverAudio,
  onSimulateRfid,
  onUseSampleDte,
  onUploadDteFile,
  onDecideApproval,
}: DemoScriptBarProps) {
  const [driverText, setDriverText] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = busyTask !== null;
  const topApproval = pendingApprovals[0] ?? null;

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  async function toggleRecording() {
    setMicError(null);
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Este navegador no soporta grabación de audio.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blobMime = recorder.mimeType || 'audio/webm';
        const normalizedMime = blobMime.includes('wav')
          ? 'audio/wav'
          : blobMime.includes('mp3') || blobMime.includes('mpeg')
            ? 'audio/mp3'
            : 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: blobMime });
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result ?? '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          if (base64) {
            onSendDriverAudio(base64, normalizedMime);
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setMicError('No se pudo acceder al micrófono. Verifica permisos del navegador.');
    }
  }

  function handleSendText() {
    const trimmed = driverText.trim();
    if (!trimmed) return;
    onSendDriverMessage(trimmed);
    setDriverText('');
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onUploadDteFile(file);
      e.target.value = '';
    }
  }

  return (
    <section className="rounded-2xl border border-amber-500/30 bg-slate-900/95 p-4 shadow-lg shadow-black/25">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-amber-500 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-slate-950">
            Guion Demo en Vivo
          </span>
          <span className="text-xs font-semibold text-slate-300">
            3 pasos desde el atraso en ruta hasta el ajuste automático del Scorecard OTIF
          </span>
        </div>
        {busyTask && (
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/50 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300">
            <SpinnerIcon className="h-3.5 w-3.5" />
            {busyTask}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Step 1: GPS / Driver Text / Audio */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-black text-amber-400">
              1
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-200">
              Atraso GPS / Chofer (OC-4410)
            </h2>
          </div>

          <button
            type="button"
            disabled={isBusy || recording}
            onClick={onSimulateGps}
            className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <TruckIcon className="h-4 w-4" />
            Simular Atraso GPS 50 min (Fierro OC-4410)
          </button>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={driverText}
              disabled={isBusy || recording}
              onChange={(e) => setDriverText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendText()}
              placeholder="Ej: Taco en Vespucio, llego 45 min tarde..."
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500 disabled:opacity-50"
            />
            <button
              type="button"
              title="Enviar mensaje de texto del chofer"
              disabled={isBusy || recording || !driverText.trim()}
              onClick={handleSendText}
              className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-200 transition hover:border-amber-500 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SendIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={isBusy && !recording}
              onClick={toggleRecording}
              title={recording ? 'Detener y enviar audio a Gemini' : 'Grabar audio real del chofer'}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                recording
                  ? 'animate-pulse bg-rose-500 text-white hover:bg-rose-400'
                  : 'border border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-500 hover:text-amber-300'
              }`}
            >
              {recording ? (
                <>
                  <SquareIcon className="h-3 w-3" />
                  {recordSeconds}s
                </>
              ) : (
                <MicIcon className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          {micError && <p className="mt-1.5 text-[11px] text-rose-400">{micError}</p>}
        </div>

        {/* Step 2: RFID + DTE 52 Vision */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-black text-amber-400">
              2
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-200">
              Llegada RFID + Guía DTE 52
            </h2>
          </div>

          <div className="mb-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={onSimulateRfid}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-2 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RadioIcon className="h-3.5 w-3.5 text-sky-400" />
              Simular Escaneo RFID
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-bold text-slate-200 transition hover:border-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <UploadIcon className="h-3.5 w-3.5 text-amber-400" />
              Subir Foto DTE 52
            </button>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onUseSampleDte}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ScanIcon className="h-4 w-4 text-emerald-400" />
            Usar Guía DTE 52 de Prueba (Faltante 12,5%)
          </button>
        </div>

        {/* Step 3: Pending Approvals (Gmail + Local Backup) */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-black text-amber-400">
                3
              </span>
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-200">
                Aprobaciones Humanas
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                pendingApprovals.length > 0
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <MailIcon className="h-3 w-3" />
              {pendingApprovals.length} pendiente{pendingApprovals.length === 1 ? '' : 's'}
            </span>
          </div>

          {topApproval ? (
            <div className="space-y-2">
              <p className="line-clamp-2 text-[11px] leading-snug text-slate-300">
                <strong className="text-amber-300">{topApproval.delivery_id}:</strong>{' '}
                {topApproval.title}
                {topApproval.email_sent && (
                  <span className="ml-1 text-emerald-400">(enviado por Gmail)</span>
                )}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDecideApproval(topApproval.token, 'approve')}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CheckCircleIcon className="h-3.5 w-3.5" />
                  Aprobar 1-clic
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDecideApproval(topApproval.token, 'reject')}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2.5 py-1.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <XCircleIcon className="h-3.5 w-3.5" />
                  Rechazar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex h-[68px] items-center justify-center rounded-lg border border-dashed border-slate-800 px-3 text-center text-[11px] text-slate-500">
              Al ejecutar el Paso 1 o 2 aparecerán aquí las aprobaciones enviadas por Gmail (con respaldo 1-clic).
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
