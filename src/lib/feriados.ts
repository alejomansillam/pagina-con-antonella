// Feriados nacionales (fechas nominales; los trasladables pueden moverse por decreto).
// Los feriados cargados a mano en el Calendario (tipo "feriado") se suman a esta lista.
export const HOLIDAYS: Record<string, string> = {
  "2026-01-01": "Año Nuevo", "2026-02-16": "Carnaval", "2026-02-17": "Carnaval",
  "2026-03-24": "Día de la Memoria", "2026-04-02": "Malvinas", "2026-04-03": "Viernes Santo",
  "2026-05-01": "Día del Trabajador", "2026-05-25": "Revolución de Mayo", "2026-06-17": "Paso a la Inmortalidad de Güemes",
  "2026-06-20": "Día de la Bandera", "2026-07-09": "Día de la Independencia", "2026-08-17": "San Martín",
  "2026-10-12": "Diversidad Cultural", "2026-11-20": "Soberanía Nacional", "2026-12-08": "Inmaculada Concepción",
  "2026-12-25": "Navidad",
  "2027-01-01": "Año Nuevo", "2027-02-08": "Carnaval", "2027-02-09": "Carnaval",
  "2027-03-24": "Día de la Memoria", "2027-03-26": "Viernes Santo", "2027-04-02": "Malvinas",
  "2027-05-01": "Día del Trabajador", "2027-05-25": "Revolución de Mayo", "2027-06-17": "Paso a la Inmortalidad de Güemes",
  "2027-06-20": "Día de la Bandera", "2027-07-09": "Día de la Independencia", "2027-08-17": "San Martín",
  "2027-10-12": "Diversidad Cultural", "2027-11-20": "Soberanía Nacional", "2027-12-08": "Inmaculada Concepción",
  "2027-12-25": "Navidad",
};

export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Suma días hábiles salteando sábados, domingos y feriados. */
export function addBusinessDays(from: Date, days: number, extraHolidays: Iterable<string> = []) {
  const skip = new Set([...Object.keys(HOLIDAYS), ...extraHolidays]);
  const d = new Date(from);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6 && !skip.has(isoDate(d))) added++;
  }
  return d;
}
