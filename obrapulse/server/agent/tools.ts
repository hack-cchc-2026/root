import { randomUUID } from 'node:crypto';
import type { GeminiFunctionDeclaration } from '../clients/gemini.ts';
import { sendApprovalEmail } from '../clients/gmail.ts';
import {
  appendAgentLog,
  findDeliveryById,
  findProviderByIdOrName,
  loadDatabase,
  saveDatabase,
  type ApprovalRecord,
  type ClaimRecord,
  type DteInspectionRecord,
  type DteItemRecord,
} from '../db.ts';

function toMinutes(hhmm: string): number | null {
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function normalizeStr(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const JIT_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: 'consultar_agenda_ventanas_y_grua',
    description:
      'Devuelve la agenda completa del día en la obra: las 3 entregas programadas, sus ventanas horarias, uso de Grúa Torre #1, ruta crítica y el corte municipal obligatorio.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'verificar_ordenanza_municipal',
    description:
      'Valida si una descarga que termina en hora_fin_estimada cumple con el corte municipal obligatorio de Las Condes (13:00 hrs).',
    parameters: {
      type: 'OBJECT',
      properties: {
        hora_fin_estimada: {
          type: 'STRING',
          description: 'Hora estimada de término de la descarga en formato HH:MM (ej. "11:20").',
        },
      },
      required: ['hora_fin_estimada'],
    },
  },
  {
    name: 'evaluar_impacto_ruta_critica',
    description:
      'Evalúa la criticidad de una orden de compra (OC), la cuadrilla afectada, las horas-hombre en riesgo y la holgura de las otras entregas del día.',
    parameters: {
      type: 'OBJECT',
      properties: {
        oc_id: {
          type: 'STRING',
          description: 'Identificador de la Orden de Compra (ej. "OC-4410").',
        },
      },
      required: ['oc_id'],
    },
  },
  {
    name: 'proponer_permuta_ventana',
    description:
      'Crea una propuesta pendiente de permuta de ventanas horarias en approvals con token único. NO aplica cambios en las entregas hasta aprobación humana.',
    parameters: {
      type: 'OBJECT',
      properties: {
        oc_atrasada: {
          type: 'STRING',
          description: 'OC que presenta atraso (ej. "OC-4410").',
        },
        oc_desplazada: {
          type: 'STRING',
          description: 'OC con holgura que se desplaza o permuta (ej. "OC-4415").',
        },
        nueva_ventana_atrasada: {
          type: 'STRING',
          description: 'Nueva ventana para la OC atrasada en formato HH:MM-HH:MM (ej. "10:00-11:30").',
        },
        nueva_ventana_desplazada: {
          type: 'STRING',
          description: 'Nueva ventana para la OC desplazada en formato HH:MM-HH:MM (ej. "11:30-13:00").',
        },
        mensaje_cuadrilla: {
          type: 'STRING',
          description: 'Instrucción operativa breve para la cuadrilla afectada.',
        },
        motivo: {
          type: 'STRING',
          description: 'Justificación técnica y operativa de la permuta propuesta.',
        },
      },
      required: [
        'oc_atrasada',
        'oc_desplazada',
        'nueva_ventana_atrasada',
        'nueva_ventana_desplazada',
        'mensaje_cuadrilla',
        'motivo',
      ],
    },
  },
  {
    name: 'solicitar_aprobacion_humana_gmail',
    description:
      'Envía un correo HTML real vía Gmail al Administrador de Obra con botones de 1 clic (Aprobar / Rechazar) vinculados al approval_id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        approval_id: {
          type: 'STRING',
          description: 'ID de la solicitud creada previamente en approvals.',
        },
        destinatario_rol: {
          type: 'STRING',
          description: 'Rol del aprobador humano (ej. "Administrador de Obra").',
        },
        asunto: {
          type: 'STRING',
          description: 'Asunto claro y ejecutivo del correo.',
        },
        resumen_ejecutivo: {
          type: 'STRING',
          description: 'Resumen conciso con la recomendación, impacto y acción solicitada.',
        },
      },
      required: ['approval_id', 'destinatario_rol', 'asunto', 'resumen_ejecutivo'],
    },
  },
];

export const GATEKEEPER_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: 'conciliar_dte_contra_oc',
    description:
      'Cruza los datos extraídos de la Guía de Despacho Electrónica DTE 52 (Res. Ex. SII Nº 144) contra la OC en db.json y calcula el porcentaje exacto de desviación.',
    parameters: {
      type: 'OBJECT',
      properties: {
        oc_id: {
          type: 'STRING',
          description: 'ID de la Orden de Compra esperada (ej. "OC-4410").',
        },
        datos_dte: {
          type: 'OBJECT',
          description: 'Campos extraídos desde la foto del DTE 52.',
          properties: {
            folio_dte: { type: 'STRING' },
            patente: { type: 'STRING' },
            chofer_nombre: { type: 'STRING' },
            chofer_rut: { type: 'STRING' },
            rut_transportista: { type: 'STRING' },
            fecha_emision: { type: 'STRING' },
            items: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  descripcion: { type: 'STRING' },
                  cantidad: { type: 'NUMBER' },
                  unidad: { type: 'STRING' },
                },
                required: ['descripcion', 'cantidad', 'unidad'],
              },
            },
          },
        },
      },
      required: ['oc_id', 'datos_dte'],
    },
  },
  {
    name: 'registrar_recepcion_porton',
    description:
      'Registra la recepción física en portón. Estados permitidos: ACEPTADO (desviación <= 2%), ACEPTADO_CON_REPARO (> 2% y <= 20%), ESCALADO (> 20% o material equivocado). NUNCA rechaza un camión de forma autónoma.',
    parameters: {
      type: 'OBJECT',
      properties: {
        oc_id: { type: 'STRING' },
        estado: {
          type: 'STRING',
          enum: ['ACEPTADO', 'ACEPTADO_CON_REPARO', 'ESCALADO'],
        },
        discrepancias: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
        minutos_atraso: { type: 'NUMBER' },
      },
      required: ['oc_id', 'estado', 'discrepancias', 'minutos_atraso'],
    },
  },
  {
    name: 'crear_reclamo_operaciones_y_reposicion',
    description:
      'Regla CChC–Gemines: se salta al vendedor comercial y crea un ticket formal de reclamo y reposición directo a Operaciones/Post-venta del proveedor, crea una aprobación humana en approvals y envía correo 1-clic vía Gmail.',
    parameters: {
      type: 'OBJECT',
      properties: {
        oc_id: { type: 'STRING' },
        proveedor: { type: 'STRING' },
        contacto_operaciones: { type: 'STRING' },
        detalle_faltante: { type: 'STRING' },
        sla_horas: { type: 'NUMBER' },
      },
      required: ['oc_id', 'proveedor', 'contacto_operaciones', 'detalle_faltante', 'sla_horas'],
    },
  },
  {
    name: 'actualizar_scorecard_otif',
    description:
      'Recalcula On-Time, In-Full y OTIF combinado del proveedor. Si el OTIF cae bajo 85%, activa alerta_preventiva=true para futuras órdenes de compra.',
    parameters: {
      type: 'OBJECT',
      properties: {
        proveedor_id: {
          type: 'STRING',
          description: 'ID o nombre del proveedor (ej. "prov-aceros-pacifico" o "Aceros Pacífico S.A.").',
        },
        oc_id: {
          type: 'STRING',
          description: 'Orden de Compra asociada a la evaluación (ej. "OC-4410").',
        },
        a_tiempo: { type: 'BOOLEAN' },
        completo: { type: 'BOOLEAN' },
        incidencia_resumen: { type: 'STRING' },
      },
      required: ['proveedor_id', 'a_tiempo', 'completo', 'incidencia_resumen'],
    },
  },
];

export const ALL_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  ...JIT_TOOL_DECLARATIONS,
  ...GATEKEEPER_TOOL_DECLARATIONS,
];

function handleConsultarAgenda(): Record<string, unknown> {
  const db = loadDatabase();
  return {
    site: db.site,
    corte_municipal: db.site.municipal_cutoff_time,
    recurso_critico: db.site.critical_resource,
    entregas: db.deliveries.map((d) => ({
      oc_id: d.oc_number,
      proveedor: d.proveedor,
      material: d.descripcion,
      ventana: d.ventana,
      ventana_inicio: d.ventana_inicio,
      ventana_fin: d.ventana_fin,
      ruta_critica: d.ruta_critica,
      requiere_grua: d.requiere_grua,
      estado: d.estado,
      minutos_atraso: d.minutos_atraso,
      impacto_obra: d.impacto_obra,
    })),
  };
}

function handleVerificarOrdenanza(args: Record<string, unknown>): Record<string, unknown> {
  const db = loadDatabase();
  const horaFin = String(args.hora_fin_estimada ?? '');
  const endMin = toMinutes(horaFin);
  const cutoffMin = toMinutes(db.site.municipal_cutoff_time) ?? 13 * 60;

  if (endMin === null) {
    return {
      cumple: false,
      error: `Formato de hora inválido: "${horaFin}". Use HH:MM.`,
    };
  }

  const margenMinutos = cutoffMin - endMin;
  const cumple = margenMinutos >= 0;

  return {
    comuna: db.site.commune,
    corte_municipal: db.site.municipal_cutoff_time,
    hora_fin_estimada: horaFin,
    margen_minutos: margenMinutos,
    cumple,
    dictamen: cumple
      ? `CUMPLE ordenanza de ${db.site.commune}: finaliza ${margenMinutos} min antes del corte de las ${db.site.municipal_cutoff_time}.`
      : `INCUMPLE ordenanza de ${db.site.commune}: excede el corte de las ${db.site.municipal_cutoff_time} por ${Math.abs(margenMinutos)} min.`,
  };
}

function handleEvaluarImpacto(args: Record<string, unknown>): Record<string, unknown> {
  const db = loadDatabase();
  const ocId = String(args.oc_id ?? '');
  const target = findDeliveryById(db, ocId);
  if (!target) {
    return { error: `No existe la orden de compra "${ocId}".` };
  }

  const alternativas = db.deliveries
    .filter((d) => d.id !== target.id)
    .map((d) => ({
      oc_id: d.oc_number,
      proveedor: d.proveedor,
      ventana: d.ventana,
      ruta_critica: d.ruta_critica,
      requiere_grua: d.requiere_grua,
      impacto_obra: d.impacto_obra,
    }));

  return {
    oc_id: target.oc_number,
    proveedor: target.proveedor,
    ruta_critica: target.ruta_critica,
    requiere_grua: target.requiere_grua,
    cuadrilla_afectada: target.cuadrilla_afectada,
    horas_hombre_riesgo_por_hora: target.horas_hombre_riesgo_por_hora,
    impacto_obra: target.impacto_obra,
    severidad: target.ruta_critica ? 'CRITICA' : target.requiere_grua ? 'MEDIA' : 'BAJA',
    otras_entregas_del_dia: alternativas,
  };
}

function handleProponerPermuta(args: Record<string, unknown>): Record<string, unknown> {
  const db = loadDatabase();
  const ocAtrasada = String(args.oc_atrasada ?? '');
  const ocDesplazada = String(args.oc_desplazada ?? '');
  const nuevaVentanaAtrasada = String(args.nueva_ventana_atrasada ?? '');
  const nuevaVentanaDesplazada = String(args.nueva_ventana_desplazada ?? '');
  const mensajeCuadrilla = String(args.mensaje_cuadrilla ?? '');
  const motivo = String(args.motivo ?? '');

  const dAtrasada = findDeliveryById(db, ocAtrasada);
  const dDesplazada = findDeliveryById(db, ocDesplazada);
  if (!dAtrasada || !dDesplazada) {
    return {
      error: `No se encontraron las órdenes indicadas (${ocAtrasada}, ${ocDesplazada}).`,
    };
  }

  const approvalId = `apr-${randomUUID().slice(0, 8)}`;
  const token = `tok-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();

  const record: ApprovalRecord = {
    id: approvalId,
    token,
    type: 'WINDOW_SWAP',
    delivery_id: dAtrasada.oc_number,
    destinatario_rol: 'Administrador de Obra',
    title: `Permuta de ventana: ${dAtrasada.oc_number} ↔ ${dDesplazada.oc_number}`,
    summary: `${motivo} Propuesta: ${dAtrasada.oc_number} (${dAtrasada.ventana} → ${nuevaVentanaAtrasada}) y ${dDesplazada.oc_number} (${dDesplazada.ventana} → ${nuevaVentanaDesplazada}).`,
    payload: {
      oc_atrasada: dAtrasada.oc_number,
      oc_desplazada: dDesplazada.oc_number,
      ventana_original_atrasada: dAtrasada.ventana,
      ventana_original_desplazada: dDesplazada.ventana,
      nueva_ventana_atrasada: nuevaVentanaAtrasada,
      nueva_ventana_desplazada: nuevaVentanaDesplazada,
      mensaje_cuadrilla: mensajeCuadrilla,
      motivo,
    },
    status: 'PENDING',
    email_sent: false,
    email_message_id: null,
    email_error: null,
    created_at: now,
    resolved_at: null,
    resolved_by: null,
    comment: null,
  };

  db.approvals.push(record);
  saveDatabase(db);

  return {
    ok: true,
    approval_id: record.id,
    token: record.token,
    status: record.status,
    nota: 'Propuesta registrada como PENDING. Ninguna ventana fue modificada hasta aprobación humana.',
    propuesta: record.payload,
  };
}

async function handleSolicitarAprobacionGmail(
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const approvalId = String(args.approval_id ?? '');
  const destinatarioRol = String(args.destinatario_rol ?? 'Administrador de Obra');
  const asunto = String(args.asunto ?? '[ObraPulse] Solicitud de aprobación');
  const resumenEjecutivo = String(args.resumen_ejecutivo ?? '');

  const db = loadDatabase();
  const approval = db.approvals.find((a) => a.id === approvalId || a.token === approvalId);
  if (!approval) {
    return { ok: false, error: `No existe la aprobación "${approvalId}".` };
  }

  if (approval.email_sent) {
    return {
      ok: true,
      already_sent: true,
      approval_id: approval.id,
      message_id: approval.email_message_id,
    };
  }

  approval.destinatario_rol = destinatarioRol;

  const details: Array<{ label: string; value: string }> = [
    { label: 'Obra', value: `${db.site.name} (${db.site.commune})` },
    { label: 'Tipo de decisión', value: approval.type },
    { label: 'Aprobador', value: destinatarioRol },
    { label: 'ID Solicitud', value: approval.id },
  ];

  if (approval.type === 'WINDOW_SWAP') {
    details.push(
      {
        label: String(approval.payload.oc_atrasada ?? 'OC atrasada'),
        value: `${String(approval.payload.ventana_original_atrasada ?? '')} → ${String(approval.payload.nueva_ventana_atrasada ?? '')}`,
      },
      {
        label: String(approval.payload.oc_desplazada ?? 'OC desplazada'),
        value: `${String(approval.payload.ventana_original_desplazada ?? '')} → ${String(approval.payload.nueva_ventana_desplazada ?? '')}`,
      },
      {
        label: 'Mensaje cuadrilla',
        value: String(approval.payload.mensaje_cuadrilla ?? '—'),
      }
    );
  }

  const emailResult = await sendApprovalEmail({
    token: approval.token,
    deliveryId: approval.delivery_id,
    subject: asunto,
    summary: resumenEjecutivo || approval.summary,
    details,
  });

  if (emailResult.ok) {
    approval.email_sent = true;
    approval.email_message_id = emailResult.messageId;
    approval.email_error = null;
  } else {
    approval.email_sent = false;
    approval.email_error = emailResult.error;
  }
  saveDatabase(db);

  return {
    ok: emailResult.ok,
    approval_id: approval.id,
    token: approval.token,
    email_sent: approval.email_sent,
    message_id: approval.email_message_id,
    recipient: emailResult.to,
    fallback_ui: true,
    ...(emailResult.ok ? {} : { warning: emailResult.error }),
  };
}

function handleConciliarDte(args: Record<string, unknown>): Record<string, unknown> {
  const db = loadDatabase();
  const ocId = String(args.oc_id ?? '');
  const datosDte = (args.datos_dte ?? {}) as Record<string, unknown>;
  const delivery = findDeliveryById(db, ocId);

  if (!delivery) {
    return { ok: false, error: `No existe la OC "${ocId}".` };
  }

  const patenteDetectada = String(datosDte.patente ?? '').trim().toUpperCase();
  const patenteEsperada = delivery.patente_esperada.trim().toUpperCase();
  const rawItems = Array.isArray(datosDte.items) ? datosDte.items : [];
  const items: DteItemRecord[] = rawItems.map((it) => {
    const obj = (it ?? {}) as Record<string, unknown>;
    return {
      descripcion: String(obj.descripcion ?? ''),
      cantidad: Number(obj.cantidad ?? 0),
      unidad: String(obj.unidad ?? ''),
    };
  });

  const discrepancias: string[] = [];
  if (patenteDetectada && patenteDetectada !== patenteEsperada) {
    discrepancias.push(
      `Patente distinta: esperada ${patenteEsperada}, en DTE ${patenteDetectada}.`
    );
  }

  const totalCantidadDte = items.reduce(
    (sum, item) => sum + (Number.isFinite(item.cantidad) ? item.cantidad : 0),
    0
  );
  const esperado = delivery.cantidad;
  const diferenciaUnidades = esperado - totalCantidadDte;
  const desviacionPct =
    esperado > 0 ? round1((Math.abs(diferenciaUnidades) / esperado) * 100) : 0;

  let materialEquivocado = false;
  if (items.length === 0) {
    discrepancias.push('No se detectaron ítems en la Guía de Despacho DTE 52.');
    materialEquivocado = true;
  } else {
    const expectedToken = normalizeStr(delivery.material).split(' ')[0];
    const anyMatch = items.some((i) => normalizeStr(i.descripcion).includes(expectedToken));
    if (!anyMatch) {
      discrepancias.push(
        `Material no coincide: esperado "${delivery.material}", recibido "${items.map((i) => i.descripcion).join(', ')}".`
      );
      materialEquivocado = true;
    }
  }

  if (diferenciaUnidades > 0) {
    discrepancias.push(
      `Faltante de ${diferenciaUnidades} ${delivery.unidad} (${totalCantidadDte}/${esperado} recibidos, desviación ${desviacionPct}%).`
    );
  } else if (diferenciaUnidades < 0) {
    discrepancias.push(
      `Excedente de ${Math.abs(diferenciaUnidades)} ${delivery.unidad} (${totalCantidadDte}/${esperado} recibidos, desviación ${desviacionPct}%).`
    );
  }

  let estadoRecomendado: 'ACEPTADO' | 'ACEPTADO_CON_REPARO' | 'ESCALADO';
  if (materialEquivocado || desviacionPct > 20) {
    estadoRecomendado = 'ESCALADO';
  } else if (desviacionPct > 2) {
    estadoRecomendado = 'ACEPTADO_CON_REPARO';
  } else {
    estadoRecomendado = 'ACEPTADO';
  }

  const inspection: DteInspectionRecord = {
    id: `dte-${randomUUID().slice(0, 8)}`,
    delivery_id: delivery.oc_number,
    folio_dte: datosDte.folio_dte ? String(datosDte.folio_dte) : null,
    patente_detectada: patenteDetectada || null,
    chofer_nombre: datosDte.chofer_nombre ? String(datosDte.chofer_nombre) : null,
    chofer_rut: datosDte.chofer_rut ? String(datosDte.chofer_rut) : null,
    rut_transportista: datosDte.rut_transportista ? String(datosDte.rut_transportista) : null,
    fecha_emision: datosDte.fecha_emision ? String(datosDte.fecha_emision) : null,
    items_detectados: items,
    desviacion_pct: desviacionPct,
    estado_recepcion: estadoRecomendado,
    discrepancias,
    raw_extraction: datosDte,
    created_at: new Date().toISOString(),
  };

  db.dte_inspections.push(inspection);
  saveDatabase(db);

  return {
    ok: true,
    inspection_id: inspection.id,
    oc_id: delivery.oc_number,
    folio_dte: inspection.folio_dte,
    patente_coincide: !patenteDetectada || patenteDetectada === patenteEsperada,
    cantidad_esperada: esperado,
    cantidad_recibida: totalCantidadDte,
    diferencia_unidades: diferenciaUnidades,
    unidad: delivery.unidad,
    desviacion_pct: desviacionPct,
    estado_recomendado: estadoRecomendado,
    discrepancias,
    proveedor: delivery.proveedor,
    contacto_operaciones: delivery.contacto_operaciones,
    regla_autonomia:
      estadoRecomendado === 'ACEPTADO'
        ? 'Puede aceptarse directamente.'
        : 'PROHIBIDO rechazar el camión solo: requiere aprobación humana.',
  };
}

function handleRegistrarRecepcion(args: Record<string, unknown>): Record<string, unknown> {
  const db = loadDatabase();
  const ocId = String(args.oc_id ?? '');
  const estado = String(args.estado ?? 'ACEPTADO_CON_REPARO') as
    | 'ACEPTADO'
    | 'ACEPTADO_CON_REPARO'
    | 'ESCALADO';
  const discrepancias = Array.isArray(args.discrepancias)
    ? args.discrepancias.map((d) => String(d))
    : [];
  const minutosAtraso = Number(args.minutos_atraso ?? 0);

  if (!['ACEPTADO', 'ACEPTADO_CON_REPARO', 'ESCALADO'].includes(estado)) {
    return { ok: false, error: `Estado no permitido "${estado}". El agente jamás rechaza un camión solo.` };
  }

  const delivery = findDeliveryById(db, ocId);
  if (!delivery) {
    return { ok: false, error: `No existe la OC "${ocId}".` };
  }

  delivery.estado = estado;
  delivery.discrepancias = discrepancias;
  if (Number.isFinite(minutosAtraso) && minutosAtraso >= 0) {
    delivery.minutos_atraso = minutosAtraso;
  }
  delivery.updated_at = new Date().toISOString();
  saveDatabase(db);

  return {
    ok: true,
    oc_id: delivery.oc_number,
    estado_registrado: delivery.estado,
    minutos_atraso: delivery.minutos_atraso,
    discrepancias: delivery.discrepancias,
    requiere_aprobacion_humana: estado !== 'ACEPTADO',
  };
}

async function handleCrearReclamoOperaciones(
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const db = loadDatabase();
  const ocId = String(args.oc_id ?? '');
  const delivery = findDeliveryById(db, ocId);
  const proveedor = String(args.proveedor ?? delivery?.proveedor ?? '');
  const contactoOperaciones = String(
    args.contacto_operaciones ?? delivery?.contacto_operaciones ?? ''
  );
  const detalleFaltante = String(args.detalle_faltante ?? '');
  const slaHoras = Number(args.sla_horas ?? 24) || 24;

  const claimId = `clm-${randomUUID().slice(0, 8)}`;
  const approvalId = `apr-${randomUUID().slice(0, 8)}`;
  const token = `tok-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const now = new Date().toISOString();

  const claim: ClaimRecord = {
    id: claimId,
    delivery_id: delivery?.oc_number ?? ocId,
    provider_name: proveedor,
    contacto_operaciones: contactoOperaciones,
    detalle_faltante: detalleFaltante,
    sla_horas: slaHoras,
    approval_id: approvalId,
    status: 'PENDING_APPROVAL',
    created_at: now,
  };

  const approval: ApprovalRecord = {
    id: approvalId,
    token,
    type: 'RECEPTION_CLAIM',
    delivery_id: delivery?.oc_number ?? ocId,
    destinatario_rol: 'Administrador de Obra',
    title: `Reclamo Operaciones (SLA ${slaHoras}h): ${delivery?.oc_number ?? ocId} — ${proveedor}`,
    summary: `Recepción con reparo en ${delivery?.oc_number ?? ocId}. Regla CChC–Gemines: escalar directo a ${contactoOperaciones} (sin pasar por vendedor comercial). Detalle: ${detalleFaltante}`,
    payload: {
      claim_id: claimId,
      proveedor,
      contacto_operaciones: contactoOperaciones,
      detalle_faltante: detalleFaltante,
      sla_horas: slaHoras,
    },
    status: 'PENDING',
    email_sent: false,
    email_message_id: null,
    email_error: null,
    created_at: now,
    resolved_at: null,
    resolved_by: null,
    comment: null,
  };

  db.claims.push(claim);
  db.approvals.push(approval);
  saveDatabase(db);

  const emailResult = await sendApprovalEmail({
    token: approval.token,
    deliveryId: approval.delivery_id,
    subject: `[ObraPulse] Aprobar reclamo Operaciones (${approval.delivery_id}) — SLA ${slaHoras}h`,
    summary: approval.summary,
    details: [
      { label: 'Proveedor', value: proveedor },
      { label: 'Canal directo Operaciones', value: contactoOperaciones },
      { label: 'SLA comprometido', value: `${slaHoras} horas` },
      { label: 'Detalle faltante / reparo', value: detalleFaltante },
      { label: 'ID Ticket', value: claimId },
    ],
  });

  const dbAfter = loadDatabase();
  const storedApproval = dbAfter.approvals.find((a) => a.id === approvalId);
  if (storedApproval) {
    if (emailResult.ok) {
      storedApproval.email_sent = true;
      storedApproval.email_message_id = emailResult.messageId;
    } else {
      storedApproval.email_error = emailResult.error;
    }
    saveDatabase(dbAfter);
  }

  return {
    ok: true,
    claim_id: claimId,
    approval_id: approvalId,
    token,
    contacto_operaciones: contactoOperaciones,
    sla_horas: slaHoras,
    email_sent: emailResult.ok,
    message_id: emailResult.ok ? emailResult.messageId : null,
    ...(emailResult.ok ? {} : { email_warning: emailResult.error }),
  };
}

function handleActualizarScorecardOtif(args: Record<string, unknown>): Record<string, unknown> {
  const db = loadDatabase();
  const providerRef = String(args.proveedor_id ?? '');
  const aTiempo = Boolean(args.a_tiempo);
  const completo = Boolean(args.completo);
  const incidenciaResumen = String(args.incidencia_resumen ?? '').trim();

  const provider = findProviderByIdOrName(db, providerRef);
  if (!provider) {
    return { ok: false, error: `No se encontró el proveedor "${providerRef}".` };
  }

  const matchedDelivery =
    (args.oc_id ? findDeliveryById(db, String(args.oc_id)) : undefined) ??
    db.deliveries.find((d) => d.proveedor === provider.name);
  const resolvedOcId = String(args.oc_id ?? matchedDelivery?.oc_number ?? 'OC-DESCONOCIDA');

  const prevTotal = provider.total_deliveries;
  const onTimeCount = Math.round((provider.on_time / 100) * prevTotal);
  const inFullCount = Math.round((provider.in_full / 100) * prevTotal);
  const otifCount = Math.round((provider.otif / 100) * prevTotal);

  const newTotal = prevTotal + 1;
  const newOnTimeCount = onTimeCount + (aTiempo ? 1 : 0);
  const newInFullCount = inFullCount + (completo ? 1 : 0);
  const newOtifCount = otifCount + (aTiempo && completo ? 1 : 0);

  const prevOtif = provider.otif;
  provider.total_deliveries = newTotal;
  provider.on_time = round1((newOnTimeCount / newTotal) * 100);
  provider.in_full = round1((newInFullCount / newTotal) * 100);
  provider.otif = round1((newOtifCount / newTotal) * 100);
  provider.alerta_preventiva = provider.otif < 85;
  provider.updated_at = new Date().toISOString();

  if (incidenciaResumen && (!aTiempo || !completo)) {
    provider.incidencias.push({
      fecha: new Date().toISOString(),
      oc_id: resolvedOcId,
      resumen: incidenciaResumen,
    });
  }

  saveDatabase(db);

  if (provider.alerta_preventiva) {
    appendAgentLog({
      level: 'WARN',
      source: 'scorecard_otif',
      action: 'alerta_preventiva_activada',
      message: `ALERTA PREVENTIVA: ${provider.name} bajó de ${prevOtif}% a ${provider.otif}% OTIF (umbral 85%).`,
      metadata: {
        provider_id: provider.id,
        on_time: provider.on_time,
        in_full: provider.in_full,
        otif: provider.otif,
        total_deliveries: provider.total_deliveries,
      },
    });
  }

  return {
    ok: true,
    proveedor: provider.name,
    proveedor_id: provider.id,
    otif_anterior: prevOtif,
    on_time: provider.on_time,
    in_full: provider.in_full,
    otif: provider.otif,
    total_deliveries: provider.total_deliveries,
    alerta_preventiva: provider.alerta_preventiva,
  };
}

export async function executeAgentTool(
  name: string,
  args: Record<string, unknown>,
  source: string,
  allowedTools?: ReadonlySet<string>
): Promise<Record<string, unknown>> {
  if (allowedTools && !allowedTools.has(name)) {
    const blocked = {
      ok: false,
      error: `Herramienta "${name}" no permitida para el agente "${source}".`,
    };
    appendAgentLog({
      level: 'ERROR',
      source,
      action: `tool_blocked:${name}`,
      message: blocked.error,
      metadata: { args, allowed: Array.from(allowedTools) },
    });
    return blocked;
  }

  let result: Record<string, unknown>;

  switch (name) {
    case 'consultar_agenda_ventanas_y_grua':
      result = handleConsultarAgenda();
      break;
    case 'verificar_ordenanza_municipal':
      result = handleVerificarOrdenanza(args);
      break;
    case 'evaluar_impacto_ruta_critica':
      result = handleEvaluarImpacto(args);
      break;
    case 'proponer_permuta_ventana':
      result = handleProponerPermuta(args);
      break;
    case 'solicitar_aprobacion_humana_gmail':
      result = await handleSolicitarAprobacionGmail(args);
      break;
    case 'conciliar_dte_contra_oc':
      result = handleConciliarDte(args);
      break;
    case 'registrar_recepcion_porton':
      result = handleRegistrarRecepcion(args);
      break;
    case 'crear_reclamo_operaciones_y_reposicion':
      result = await handleCrearReclamoOperaciones(args);
      break;
    case 'actualizar_scorecard_otif':
      result = handleActualizarScorecardOtif(args);
      break;
    default:
      result = { error: `Herramienta desconocida: "${name}".` };
  }

  appendAgentLog({
    level: 'error' in result ? 'ERROR' : 'INFO',
    source,
    action: `tool:${name}`,
    message: `Ejecutada herramienta ${name}`,
    metadata: {
      args,
      result,
    },
  });

  return result;
}
