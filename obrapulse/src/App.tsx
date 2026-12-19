import { useCallback, useEffect, useState } from 'react';
import {
  decideApproval,
  fetchHealth,
  fetchSampleDte,
  fetchState,
  inspectDte,
  resetDemo,
  sendDriverAudio,
  sendDriverMessage,
  triggerGpsDelay,
  triggerRfidScan,
} from './api';
import { AgentBrainColumn } from './components/AgentBrainColumn';
import { DemoScriptBar } from './components/DemoScriptBar';
import { DteGatekeeperColumn } from './components/DteGatekeeperColumn';
import { HeaderKpis } from './components/HeaderKpis';
import { JitTimelineColumn } from './components/JitTimelineColumn';
import { OtifScorecardSection } from './components/OtifScorecardSection';
import type { ObraPulseState } from './types';

interface Toast {
  type: 'ok' | 'error';
  text: string;
}

export default function App() {
  const [state, setState] = useState<ObraPulseState | null>(null);
  const [activeModel, setActiveModel] = useState('gemini-3.5-flash-lite');
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [dtePreviewUrl, setDtePreviewUrl] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const showToast = useCallback((type: 'ok' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const next = await fetchState();
      setState(next);
      setLoadError(null);
      setLastSyncedAt(
        new Date().toLocaleTimeString('es-CL', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'No se pudo conectar al backend /api');
    }
  }, []);

  useEffect(() => {
    fetchHealth()
      .then((h) => {
        if (h.model) setActiveModel(h.model);
      })
      .catch(() => {});
    refreshState();
    const id = window.setInterval(refreshState, 2000);
    return () => window.clearInterval(id);
  }, [refreshState]);

  async function runAction(label: string, fn: () => Promise<void>) {
    setBusyTask(label);
    try {
      await fn();
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : String(error));
    } finally {
      setBusyTask(null);
    }
  }

  const handleReset = () =>
    runAction('Reseteando demo…', async () => {
      const res = await resetDemo();
      setState(res.state);
      setDtePreviewUrl(null);
      showToast('ok', 'Demo restaurada al escenario limpio (Edificio Apoquindo Norte).');
    });

  const handleSimulateGps = () =>
    runAction('Gemini analizando atraso GPS + permuta…', async () => {
      const res = await triggerGpsDelay('OC-4410', 50);
      setState(res.state);
      if (res.result?.model) setActiveModel(res.result.model);
      showToast('ok', 'Agente JIT propuso permuta y envió correo de aprobación 1-clic.');
    });

  const handleSendDriverMessage = (msg: string) =>
    runAction('Gemini procesando mensaje del chofer…', async () => {
      const res = await sendDriverMessage(msg, 'OC-4410');
      setState(res.state);
      if (res.result?.model) setActiveModel(res.result.model);
      showToast('ok', 'Mensaje del chofer procesado por el Agente JIT.');
    });

  const handleSendDriverAudio = (base64: string, mimeType: string) =>
    runAction('Gemini escuchando audio real del chofer…', async () => {
      const res = await sendDriverAudio(base64, mimeType, 'OC-4410');
      setState(res.state);
      if (res.result?.model) setActiveModel(res.result.model);
      showToast('ok', 'Audio procesado multimodalmente por Gemini y permuta generada.');
    });

  const handleSimulateRfid = () =>
    runAction('Registrando escaneo RFID en portón…', async () => {
      const current = state?.deliveries.find((d) => d.id === 'OC-4410');
      const atraso = current && current.minutos_atraso > 0 ? current.minutos_atraso : 50;
      const res = await triggerRfidScan('TAG-OC-4410', atraso);
      setState(res.state);
      showToast('ok', `Llegada RFID registrada para OC-4410 (atraso: ${atraso} min).`);
    });

  const handleUseSampleDte = () =>
    runAction('Extrayendo DTE 52 con Gemini Vision…', async () => {
      const sample = await fetchSampleDte();
      setDtePreviewUrl(sample.data_url);
      const current = state?.deliveries.find((d) => d.id === 'OC-4410');
      const atraso = current && current.minutos_atraso > 0 ? current.minutos_atraso : 50;
      const res = await inspectDte({
        oc_id: 'OC-4410',
        image_base64: sample.image_base64,
        mime_type: sample.mime_type,
        minutos_atraso: atraso,
      });
      setState(res.state);
      if (res.result?.model) setActiveModel(res.result.model);
      showToast('ok', 'Guía DTE 52 conciliada, ticket Operaciones creado y OTIF recalculado.');
    });

  const handleUploadDteFile = (file: File) =>
    runAction(`Analizando foto "${file.name}" con Gemini Vision…`, async () => {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
        reader.readAsDataURL(file);
      });
      setDtePreviewUrl(dataUrl);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const mimeType: 'image/png' | 'image/jpeg' = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      const current = state?.deliveries.find((d) => d.id === 'OC-4410');
      const atraso = current && current.minutos_atraso > 0 ? current.minutos_atraso : 50;
      const res = await inspectDte({
        oc_id: 'OC-4410',
        image_base64: base64,
        mime_type: mimeType,
        minutos_atraso: atraso,
      });
      setState(res.state);
      if (res.result?.model) setActiveModel(res.result.model);
      showToast('ok', 'Foto DTE 52 procesada por Gemini Vision.');
    });

  const handleDecideApproval = (token: string, decision: 'approve' | 'reject') =>
    runAction(decision === 'approve' ? 'Aplicando aprobación…' : 'Registrando rechazo…', async () => {
      const res = await decideApproval(token, decision);
      setState(res.state);
      showToast('ok', res.message);
    });

  if (!state) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-200">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
          <h1 className="text-lg font-black text-white">ObraPulse · Control Tower</h1>
          <p className="mt-2 text-sm text-slate-400">
            {loadError ? `Error conectando con /api: ${loadError}` : 'Conectando con backend en puerto 3001…'}
          </p>
        </div>
      </main>
    );
  }

  const pendingApprovals = state.approvals.filter((a) => a.status === 'PENDING');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <main className="mx-auto max-w-[1600px] space-y-4 p-4 lg:p-5">
        {toast && (
          <div
            className={`fixed bottom-4 right-4 z-50 rounded-xl border px-4 py-2.5 text-xs font-bold shadow-2xl ${
              toast.type === 'ok'
                ? 'border-emerald-500/50 bg-slate-900 text-emerald-300'
                : 'border-rose-500/50 bg-slate-900 text-rose-300'
            }`}
          >
            {toast.text}
          </div>
        )}

        <HeaderKpis
          state={state}
          activeModel={activeModel}
          isBusy={busyTask !== null}
          onReset={handleReset}
          lastSyncedAt={lastSyncedAt}
        />

        <DemoScriptBar
          busyTask={busyTask}
          pendingApprovals={pendingApprovals}
          onSimulateGps={handleSimulateGps}
          onSendDriverMessage={handleSendDriverMessage}
          onSendDriverAudio={handleSendDriverAudio}
          onSimulateRfid={handleSimulateRfid}
          onUseSampleDte={handleUseSampleDte}
          onUploadDteFile={handleUploadDteFile}
          onDecideApproval={handleDecideApproval}
        />

        {/* Main 3-Column Control Tower Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <JitTimelineColumn
              deliveries={state.deliveries}
              approvals={state.approvals}
              cutoffTime={state.site.municipal_cutoff_time}
            />
          </div>
          <div className="lg:col-span-4">
            <DteGatekeeperColumn
              deliveries={state.deliveries}
              inspections={state.dte_inspections}
              claims={state.claims}
              approvals={state.approvals}
              dtePreviewUrl={dtePreviewUrl}
              isBusy={busyTask !== null}
              onDecideApproval={handleDecideApproval}
            />
          </div>
          <div className="lg:col-span-4">
            <AgentBrainColumn logs={state.agent_logs} />
          </div>
        </div>

        {/* Bottom OTIF Scorecard */}
        <OtifScorecardSection providers={state.providers} />
      </main>
    </div>
  );
}
