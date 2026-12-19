import { useCallback, useEffect, useState } from 'react';
import {
  decideApproval,
  fetchSampleDte,
  fetchState,
  inspectDte,
  resetDemo,
  sendDriverAudio,
  sendDriverMessage,
  triggerGpsDelay,
  triggerRfidScan,
} from './api';
import { ActionStrip } from './components/ActionStrip';
import { AgentDrawer } from './components/AgentDrawer';
import { DteView } from './components/DteView';
import { PortonView } from './components/PortonView';
import { ProveedoresView } from './components/ProveedoresView';
import { TopBar, type ActiveTab } from './components/TopBar';
import type { ObraPulseState } from './types';

interface Toast {
  type: 'ok' | 'error';
  text: string;
}

export default function App() {
  const [state, setState] = useState<ObraPulseState | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('porton');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [dtePreviewUrl, setDtePreviewUrl] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const showToast = useCallback((type: 'ok' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const next = await fetchState();
      setState(next);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Sin conexión al servidor');
    }
  }, []);

  useEffect(() => {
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
      setActiveTab('porton');
      showToast('ok', 'Demo lista desde cero.');
    });

  const handleSimulateGps = () =>
    runAction('Analizando atraso y buscando mejor horario…', async () => {
      const res = await triggerGpsDelay('OC-4410', 50);
      setState(res.state);
      setActiveTab('porton');
      showToast('ok', 'Propuesta de cambio de horario lista para aprobar.');
    });

  const handleSendDriverMessage = (msg: string) =>
    runAction('Procesando aviso del chofer…', async () => {
      const res = await sendDriverMessage(msg, 'OC-4410');
      setState(res.state);
      setActiveTab('porton');
      showToast('ok', 'Aviso procesado. Revisa la propuesta arriba.');
    });

  const handleSendDriverAudio = (base64: string, mimeType: string) =>
    runAction('Escuchando audio del chofer…', async () => {
      const res = await sendDriverAudio(base64, mimeType, 'OC-4410');
      setState(res.state);
      setActiveTab('porton');
      showToast('ok', 'Audio entendido. Revisa la propuesta arriba.');
    });

  const handleSimulateRfid = () =>
    runAction('Registrando llegada en portón…', async () => {
      const current = state?.deliveries.find((d) => d.id === 'OC-4410');
      const atraso = current && current.minutos_atraso > 0 ? current.minutos_atraso : 50;
      const res = await triggerRfidScan('TAG-OC-4410', atraso);
      setState(res.state);
      setActiveTab('porton');
      showToast('ok', 'Camión OC-4410 marcado en portón.');
    });

  const handleUseSampleDte = () =>
    runAction('Leyendo Guía DTE 52 con cámara IA…', async () => {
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
      setActiveTab('dte');
      showToast('ok', 'Guía revisada: faltan 15 paquetes. Reclamo listo.');
    });

  const handleUploadDteFile = (file: File) =>
    runAction(`Leyendo "${file.name}"…`, async () => {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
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
      setActiveTab('dte');
      showToast('ok', 'Foto de guía revisada.');
    });

  const handleDecideApproval = (token: string, decision: 'approve' | 'reject') =>
    runAction(decision === 'approve' ? 'Aplicando aprobación…' : 'Guardando rechazo…', async () => {
      const res = await decideApproval(token, decision);
      setState(res.state);
      showToast('ok', decision === 'approve' ? 'Cambio aprobado.' : 'Cambio rechazado.');
    });

  if (!state) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-300">
        <p className="text-sm">
          {loadError ? `Sin conexión al servidor: ${loadError}` : 'Cargando ObraPulse…'}
        </p>
      </main>
    );
  }

  const pendingCount = state.approvals.filter((a) => a.status === 'PENDING').length;
  const hasOtifAlert = state.providers.some((p) => p.alerta_preventiva || p.otif < 85);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <TopBar
          siteName={state.site.name}
          cutoffTime={state.site.municipal_cutoff_time}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          pendingCount={pendingCount}
          hasDteInspection={state.dte_inspections.length > 0}
          hasOtifAlert={hasOtifAlert}
          logCount={state.agent_logs.length}
          onOpenLogs={() => setDrawerOpen(true)}
          onReset={handleReset}
          isBusy={busyTask !== null}
        />

        <ActionStrip
          busyTask={busyTask}
          onSimulateGps={handleSimulateGps}
          onSendDriverMessage={handleSendDriverMessage}
          onSendDriverAudio={handleSendDriverAudio}
          onSimulateRfid={handleSimulateRfid}
          onUseSampleDte={handleUseSampleDte}
          onUploadDteFile={handleUploadDteFile}
        />

        <div className="pt-1">
          {activeTab === 'porton' && (
            <PortonView
              deliveries={state.deliveries}
              approvals={state.approvals}
              cutoffTime={state.site.municipal_cutoff_time}
              isBusy={busyTask !== null}
              onDecideApproval={handleDecideApproval}
            />
          )}

          {activeTab === 'dte' && (
            <DteView
              deliveries={state.deliveries}
              inspections={state.dte_inspections}
              claims={state.claims}
              approvals={state.approvals}
              dtePreviewUrl={dtePreviewUrl}
              isBusy={busyTask !== null}
              onUseSampleDte={handleUseSampleDte}
              onUploadDteFile={handleUploadDteFile}
              onDecideApproval={handleDecideApproval}
            />
          )}

          {activeTab === 'proveedores' && (
            <ProveedoresView providers={state.providers} />
          )}
        </div>
      </main>

      <AgentDrawer
        open={drawerOpen}
        logs={state.agent_logs}
        onClose={() => setDrawerOpen(false)}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-3 text-sm font-semibold shadow-2xl ${
            toast.type === 'ok'
              ? 'border-emerald-500/40 bg-slate-900 text-emerald-300'
              : 'border-rose-500/40 bg-slate-900 text-rose-300'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
