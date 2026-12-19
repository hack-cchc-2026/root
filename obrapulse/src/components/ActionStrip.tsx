import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  MicIcon,
  RadioIcon,
  ScanIcon,
  SendIcon,
  SpinnerIcon,
  SquareIcon,
  TruckIcon,
  UploadIcon,
} from './Icons';

interface ActionStripProps {
  busyTask: string | null;
  onSimulateGps: () => void;
  onSendDriverMessage: (msg: string) => void;
  onSendDriverAudio: (base64: string, mimeType: string) => void;
  onSimulateRfid: () => void;
  onUseSampleDte: () => void;
  onUploadDteFile: (file: File) => void;
}

export function ActionStrip({
  busyTask,
  onSimulateGps,
  onSendDriverMessage,
  onSendDriverAudio,
  onSimulateRfid,
  onUseSampleDte,
  onUploadDteFile,
}: ActionStripProps) {
  const [showDriverInput, setShowDriverInput] = useState(false);
  const [driverText, setDriverText] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = busyTask !== null;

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
      setMicError('Tu navegador no permite grabar audio.');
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
            setShowDriverInput(false);
            onSendDriverAudio(base64, normalizedMime);
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setMicError('Sin permiso de micrófono. Revisa la configuración del navegador.');
    }
  }

  function handleSendText() {
    const trimmed = driverText.trim();
    if (!trimmed) return;
    setDriverText('');
    setShowDriverInput(false);
    onSendDriverMessage(trimmed);
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onUploadDteFile(file);
      e.target.value = '';
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={isBusy || recording}
          onClick={onSimulateGps}
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <TruckIcon className="h-4 w-4" />
          1. Simular atraso (50 min)
        </button>

        <button
          type="button"
          disabled={isBusy || recording}
          onClick={onSimulateRfid}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RadioIcon className="h-4 w-4 text-sky-400" />
          2. Llegó camión (RFID)
        </button>

        <button
          type="button"
          disabled={isBusy || recording}
          onClick={onUseSampleDte}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:border-emerald-500/60 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ScanIcon className="h-4 w-4 text-emerald-400" />
          3. Revisar Guía DTE 52
        </button>

        <div className="flex items-center gap-2 md:ml-auto">
          <button
            type="button"
            disabled={isBusy && !recording}
            onClick={() => setShowDriverInput((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
              showDriverInput || recording
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            <MicIcon className="h-4 w-4" />
            Audio / texto chofer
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
            disabled={isBusy || recording}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:text-white disabled:opacity-50"
          >
            <UploadIcon className="h-4 w-4" />
            Subir foto
          </button>
        </div>
      </div>

      {/* Expandable clean driver voice/text bar */}
      {showDriverInput && (
        <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={driverText}
            disabled={isBusy || recording}
            onChange={(e) => setDriverText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendText()}
            placeholder="Escribe lo que avisó el chofer (ej: taco en Autopista Central, llego 45 min tarde)"
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-500"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy || recording || !driverText.trim()}
              onClick={handleSendText}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
            >
              <SendIcon className="h-4 w-4" />
              Enviar
            </button>
            <button
              type="button"
              disabled={isBusy && !recording}
              onClick={toggleRecording}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-bold transition ${
                recording
                  ? 'animate-pulse bg-rose-500 text-white hover:bg-rose-400'
                  : 'border border-slate-700 bg-slate-800 text-white hover:border-amber-500'
              }`}
            >
              {recording ? (
                <>
                  <SquareIcon className="h-3.5 w-3.5" />
                  Enviar ({recordSeconds}s)
                </>
              ) : (
                <>
                  <MicIcon className="h-4 w-4 text-amber-400" />
                  Grabar audio
                </>
              )}
            </button>
          </div>
          {micError && <p className="text-xs text-rose-400">{micError}</p>}
        </div>
      )}

      {/* Clear processing feedback banner */}
      {busyTask && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-200">
          <SpinnerIcon className="h-4 w-4 text-amber-400" />
          <span>{busyTask}</span>
        </div>
      )}
    </section>
  );
}
