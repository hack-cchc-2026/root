"""Carta Gantt (xlsx, hojas Programa y Feriados) -> data/seed_ruido.sql, data/gantt_a.json y data/demo_config.json.

Uso (desde la raíz del repo):
  uv run --with openpyxl python scripts/import_gantt.py

Lee la obra A del paquete de documentación tipo de la CChC (ficticio). La clasificación de ruido NO va aquí:
la hace el Worker al reiniciar (api/src/lib/noise_classify.ts), para que haya una sola fuente de reglas.
El JSON de la Gantt lo usan los tests (schedule.test.ts reproduce las fechas del Excel).
"""

import json
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PKG = ROOT / "data/obra-tipo/Hack2026_CChC_Documentacion_Tipo/A_Edificio_Mirador_Los_Aromos_14p"
GANTT = PKG / "02_Carta_Gantt_A_Edificio_Mirador_Los_Aromos.xlsx"

PRED_RE = re.compile(r"^(\d+)(FC|CC|FF|CF)?([+-]\d+)?$")


def parse_predecessors(text):
    """'19FC, 31FC-5' -> [(19, 'FC', 0), (31, 'FC', -5)]. Vacío -> []."""
    if text is None or str(text).strip() == "":
        return []
    out = []
    for part in str(text).split(","):
        part = part.strip().replace(" ", "")
        m = PRED_RE.match(part)
        if not m:
            raise ValueError(f"predecesora no reconocida: {part!r}")
        out.append((int(m.group(1)), m.group(2) or "FC", int(m.group(3) or 0)))
    return out


def role_for(edt):
    """Quién responde por la faena en terreno, por capítulo de la EDT."""
    chapter = edt.split(".")[0]
    return {"1": "capataz_tierras", "2": "capataz_tierras", "3": "capataz_og", "4": "jefe_terminaciones"}.get(chapter, "jefe_obra")


def iso(v):
    if v is None:
        return None
    return (v.date() if isinstance(v, datetime) else v).isoformat()


def read_gantt(path):
    import openpyxl

    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb["Programa"]
    project = {"inicio": iso(ws["C5"].value), "corte": iso(ws["F5"].value), "termino": iso(ws["I5"].value)}
    acts = []
    for row in ws.iter_rows(min_row=8, max_col=15, values_only=True):
        if not isinstance(row[0], int):
            break
        (aid, edt, name, dur, preds, start, end, slack, crit, _pplan, preal, _dev, _rs, _re, cost) = row
        acts.append(
            {
                "id": aid,
                "edt": str(edt),
                "nombre": name,
                "dur": int(dur),
                "preds": parse_predecessors(preds),
                "inicio": iso(start),
                "fin": iso(end),
                "holgura": int(slack),
                "critica": crit == "Sí",
                "pct_real": round(float(preal or 0), 4),
                "costo_uf": cost,
            }
        )
    holidays = sorted(iso(r[0]) for r in wb["Feriados"].iter_rows(min_row=2, max_col=1, values_only=True) if isinstance(r[0], (date, datetime)))
    return project, acts, holidays


def workdays_back(day, n, holidays):
    """n días hábiles antes de `day` (L-V sin feriados), como WORKDAY(day, -n)."""
    d = date.fromisoformat(day)
    off = set(holidays)
    while n > 0:
        d -= timedelta(days=1)
        if d.weekday() < 5 and d.isoformat() not in off:
            n -= 1
    return d.isoformat()


def demo_config(acts, holidays, lead_dh=10):
    """Día de la demo: el aviso de la excavación masiva vence hoy y las pilas de socalzado están en curso."""
    by_name = {a["nombre"]: a for a in acts}
    upcoming = by_name["Excavación masiva por etapas"]
    running = by_name["Excavación y hormigonado pilas de socalzado"]
    today = workdays_back(upcoming["inicio"], lead_dh, holidays)
    assert running["inicio"] <= today <= running["fin"], "la faena medida no está en curso ese día"
    return {
        "today": today,
        "notice_lead_dh": lead_dh,
        "aviso_vence_hoy": {"activity_id": upcoming["id"], "nombre": upcoming["nombre"], "inicio": upcoming["inicio"]},
        "faena_en_curso": {"activity_id": running["id"], "nombre": running["nombre"], "inicio": running["inicio"], "fin": running["fin"]},
        "nota": f"{today} = inicio de la excavación masiva menos {lead_dh} días hábiles (L-V, sin feriados de la Gantt). Generado por scripts/import_gantt.py.",
    }


def sql_str(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def values(rows):
    return ",\n  ".join("(" + ", ".join(sql_str(v) for v in r) + ")" for r in rows)


# Todo ficticio. Los correos NO van al repo: el Worker los toma de DEMO_EMAIL_* según el rol o tipo.
PEOPLE = [
    ("jefe_obra", "Patricio Lagos", "Jefe de obra"),
    ("jefe_terreno", "Andrea Soto", "Jefa de terreno"),
    ("capataz_tierras", "Luis Morales", "Capataz de excavaciones"),
    ("capataz_og", "Juan Carrasco", "Capataz de obra gruesa"),
    ("jefe_terminaciones", "Marcela Rojas", "Jefa de terminaciones"),
]
SITE = (-33.4569, -70.5975)  # punto ficticio en Ñuñoa
RECEPTORS = [
    ("Comunidad Edificio Los Aromos 1180 (vecinos colindantes)", "vecino", -33.4566, -70.5980),
    ("Colegio Los Aromos (ficticio)", "colegio", -33.4578, -70.5966),
    ("Junta de Vecinos N° 12 (ficticia)", "junta", -33.4560, -70.5962),
    ("Municipalidad: Dirección de Medio Ambiente", "municipio", -33.4545, -70.6005),
]
# Reclamos del QR público: sin token (no tiene página propia), así nadie ve los reportes de otros.
QR_RECEPTOR = ("Vecino vía QR público", "vecino", -33.4569, -70.5975)
SENSORS = [("cierro-norte", "Cierro norte (hacia vecinos)", -33.4567, -70.5976)]


def build_sql(acts, holidays, today):
    deps = [(p, a["id"], lag) for a in acts for (p, _t, lag) in a["preds"]]
    lines = [
        "-- Generado por scripts/import_gantt.py desde la Carta Gantt de la obra A (documentación tipo CChC, ficticia).",
        "-- No editar a mano. Lo carga POST /api/reset, que además clasifica el ruido de cada faena.",
        "DELETE FROM complaints;",
        "DELETE FROM noise_alerts;",
        "DELETE FROM noise_samples;",
        "DELETE FROM notices;",
        "DELETE FROM activity_noise;",
        "DELETE FROM noise_profiles;",
        "DELETE FROM sensors;",
        "DELETE FROM receptors;",
        "DELETE FROM gantt_deps;",
        "DELETE FROM gantt_activities;",
        "DELETE FROM holidays;",
        "DELETE FROM people;",
        "DELETE FROM demo_state;",
        "DELETE FROM noise_config;",
        "DELETE FROM proposals;",
        "DELETE FROM events;",
        f"INSERT INTO demo_state (id, today) VALUES (1, {sql_str(today)});",
        "INSERT INTO holidays (fecha) VALUES\n  " + values([(h,) for h in holidays]) + ";",
        "INSERT INTO gantt_activities (id, edt, nombre, dur, inicio, fin, critica, holgura, responsable_role) VALUES\n  "
        + values([(a["id"], a["edt"], a["nombre"], a["dur"], a["inicio"], a["fin"], a["critica"], a["holgura"], role_for(a["edt"])) for a in acts])
        + ";",
        "INSERT INTO gantt_deps (pred, succ, lag) VALUES\n  " + values(deps) + ";",
        "INSERT INTO people (rol, nombre, cargo) VALUES\n  " + values(PEOPLE) + ";",
        # Token aleatorio al cargar (no en el repo): es la credencial del enlace /vecino/<token>.
        "INSERT INTO receptors (nombre, tipo, lat, lng, token) VALUES\n  "
        + ",\n  ".join(f"({sql_str(n)}, {sql_str(t)}, {lat}, {lng}, lower(hex(randomblob(16))))" for n, t, lat, lng in RECEPTORS)
        + ",\n  " + "({}, {}, {}, {}, NULL)".format(sql_str(QR_RECEPTOR[0]), sql_str(QR_RECEPTOR[1]), QR_RECEPTOR[2], QR_RECEPTOR[3])
        + ";",
        "INSERT INTO sensors (id, nombre, lat, lng) VALUES\n  " + values(SENSORS) + ";",
    ]
    return "\n".join(lines) + "\n"


def main():
    if not GANTT.exists():
        sys.exit(f"Falta {GANTT}. Descomprime Hack2026_CChC_Documentacion_Tipo.zip en data/obra-tipo/.")
    project, acts, holidays = read_gantt(GANTT)
    cfg = demo_config(acts, holidays)
    cfg["site"] = {"lat": SITE[0], "lng": SITE[1]}
    (ROOT / "data/seed_ruido.sql").write_text(build_sql(acts, holidays, cfg["today"]), encoding="utf-8")
    (ROOT / "data/gantt_a.json").write_text(json.dumps({"project": project, "holidays": holidays, "activities": acts}, ensure_ascii=False, indent=1), encoding="utf-8")
    (ROOT / "data/demo_config.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(acts)} actividades, {sum(len(a['preds']) for a in acts)} dependencias, {len(holidays)} feriados; demo: {cfg['today']}")


if __name__ == "__main__":
    main()
