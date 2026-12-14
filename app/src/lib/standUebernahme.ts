// Prüfstand aus einem Vorprotokoll übernehmen (docs/KONZEPT-MELDER-STARTSTAND-UND-KOMBITERMIN.md, Teil 1).
// Die Regeln prüft die Datenbank (elemente_stand_uebernehmen); hier nur, was die Oberfläche anbietet.

export interface UebernahmeEintrag { tag: string; quelle: string; von?: string | null; am?: string }

export interface ElementStand {
  aktiv: boolean
  geprueft_je_pruefart?: unknown
  stand_uebernommen?: unknown
}

export interface PruefartElemente { id: string; name: string; elemente: string; intervall_monate: number; elemente_zyklus_monate: number; reihenfolge: number }

const alsObjekt = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {})

/** Übernommener Stand des Elements in der Prüfart, sonst null. */
export function uebernahmeVon(e: Pick<ElementStand, 'stand_uebernommen'>, pruefartId: string): UebernahmeEintrag | null {
  const x = alsObjekt(alsObjekt(e.stand_uebernommen)[pruefartId])
  return typeof x.tag === 'string' ? { tag: x.tag, quelle: String(x.quelle ?? ''), von: (x.von as string | null) ?? null, am: x.am as string | undefined } : null
}

/** Hat das Element irgendeinen übernommenen Stand (für die Kennzeichnung in Liste und Baum)? Der späteste. */
export function letzteUebernahme(e: Pick<ElementStand, 'stand_uebernommen'>): UebernahmeEintrag | null {
  let beste: UebernahmeEintrag | null = null
  for (const id of Object.keys(alsObjekt(e.stand_uebernommen))) {
    const u = uebernahmeVon(e, id)
    if (u && (!beste || u.tag > beste.tag)) beste = u
  }
  return beste
}

/** Darf der Stand übernommen werden? Aktiv und in der Prüfart noch nie in der App geprüft (eine Übernahme darf ersetzt werden). */
export function uebernehmbar(e: ElementStand, pruefartId: string): boolean {
  if (!e.aktiv) return false
  return alsObjekt(e.geprueft_je_pruefart)[pruefartId] == null || uebernahmeVon(e, pruefartId) !== null
}

/** Prüfarten mit Elementen; vorgewählt die mit Teilprüfung und kürzestem Intervall (bei der BMA die Inspektion). */
export function uebernahmePruefarten<P extends PruefartElemente>(arten: P[]): { liste: P[]; vorgabe: P | undefined } {
  const liste = arten.filter((p) => p.elemente !== 'keine').sort((a, b) => a.reihenfolge - b.reihenfolge)
  const vorgabe = [...liste].sort((a, b) => Number(b.elemente === 'anteil') - Number(a.elemente === 'anteil') || a.intervall_monate - b.intervall_monate)[0]
  return { liste, vorgabe }
}

/** Erlaubter Zeitraum für das Datum: nicht in der Zukunft, nicht älter als der Zyklus (sonst wäre das Element ohnehin fällig). */
export function uebernahmeZeitraum(heute: string, zyklusMonate: number): { min: string; max: string } {
  const [j, m, t] = heute.split('-').map(Number)
  const min = new Date(Date.UTC(j, m - 1 - zyklusMonate, t)).toISOString().slice(0, 10)
  return { min, max: heute }
}
