// Prüfart „schließt ein“ mit Checkliste (pruefart.einschluss_checkliste): Die Prüfung fragt die Punkte der eingeschlossenen
// Prüfart mit ab, z. B. die Wartung einer Brandmeldeanlage auch die Punkte der Inspektion.
// Die Punkte der eingeschlossenen Checkliste bekommen das Präfix „ein:“ (Antworten, Mängel, Bedingungen) und stehen in
// eigenen Abschnitten „<Prüfart>: <Abschnitt>“ hinter denen der Hauptcheckliste. Punkte, die es in der Hauptcheckliste
// schon gibt (gleicher Text und Typ, beide ohne Bedingung), werden nur einmal abgefragt.
import { istGruppe, type Bedingung, type Punkt } from './checkliste'
import { t } from './sprache'

export const EINSCHLUSS_PRAEFIX = 'ein:'

export const istEingeschlossen = (punktId: string) => punktId.startsWith(EINSCHLUSS_PRAEFIX)

const textNorm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
/** Gleiche Punkte: gleicher Text und Typ, bei Arbeitsanweisungen auch dieselbe Anweisung */
const kennung = (p: Punkt) => [p.typ, textNorm(p.text), textNorm(p.anweisung ?? '')].join('|')

function umbenannt(b: Bedingung, id: (alt: string) => string): Bedingung {
  if (!istGruppe(b)) return { ...b, punkt: id(b.punkt) }
  const art = b.alle ? 'alle' : 'eine'
  return { [art]: (b[art] ?? []).map((x) => umbenannt(x, id)) }
}

/**
 * Punkte einer Prüfung: die der Hauptcheckliste, dahinter die der eingeschlossenen Checkliste (ohne doppelte).
 * Ohne eingeschlossene Checkliste unverändert.
 */
export function pruefungsPunkte(haupt: Punkt[], einschluss?: { punkte: Punkt[]; name: string } | null): Punkt[] {
  if (!einschluss?.punkte.length) return haupt
  const gleich = new Map<string, string>()
  for (const p of haupt) if (!p.nur_wenn) gleich.set(kennung(p), p.id)
  // Eingeschlossener Punkt → ID in der Prüfung (doppelte zeigen auf den Punkt der Hauptcheckliste)
  const ids = new Map<string, string>()
  const doppelt = new Set<string>()
  for (const p of einschluss.punkte) {
    const da = !p.nur_wenn ? gleich.get(kennung(p)) : undefined
    if (da) doppelt.add(p.id)
    ids.set(p.id, da ?? EINSCHLUSS_PRAEFIX + p.id)
  }
  const id = (alt: string) => ids.get(alt) ?? EINSCHLUSS_PRAEFIX + alt
  const dazu = einschluss.punkte.filter((p) => !doppelt.has(p.id)).map((p): Punkt => ({
    ...p,
    id: id(p.id),
    abschnitt: `${einschluss.name}: ${p.abschnitt}`,
    ...(p.nur_wenn ? { nur_wenn: umbenannt(p.nur_wenn, id) } : {}),
    ...(p.wirkungen ? { wirkungen: p.wirkungen.map((w) => ({ ...w, wenn: umbenannt(w.wenn, id) })) } : {}),
  }))
  return [...haupt, ...dazu]
}

export interface PruefartEinschluss { id: string; name: string; schliesst_ein_id?: string | null; einschluss_checkliste?: boolean }

/** Name der Prüfart mit Hinweis auf die mit abgefragte Checkliste: „Wartung (inkl. Inspektion)“. */
export function pruefartAnzeige(p: PruefartEinschluss, alle: PruefartEinschluss[]): string {
  const z = p.einschluss_checkliste && p.schliesst_ein_id ? alle.find((x) => x.id === p.schliesst_ein_id) : undefined
  return z ? t('{pruefart} (inkl. {eingeschlossen})', { pruefart: p.name, eingeschlossen: z.name }) : p.name
}

function plusTage(tag: string, tage: number): string {
  const d = new Date(`${tag}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + tage)
  return d.toISOString().slice(0, 10)
}

/**
 * Fälligkeiten einer Anlage zusammenfassen: Eine eingeschlossene Prüfart (Inspektion) erscheint nicht als eigener Termin,
 * wenn die Prüfart, die ihre Checkliste mit abfragt (Wartung), höchstens `tage` Tage nach ihr fällig ist – sie wird dann
 * mit der Wartung erledigt. Nie geprüft zählt als heute fällig. Ergebnis: IDs der Prüfarten, die entfallen.
 */
export function mitErledigt(arten: PruefartEinschluss[], naechste: (pruefartId: string) => string | null, heute: string, tage = 30): Set<string> {
  const weg = new Set<string>()
  for (const p of arten) {
    if (!p.einschluss_checkliste || !p.schliesst_ein_id || !arten.some((x) => x.id === p.schliesst_ein_id)) continue
    const wartung = naechste(p.id) ?? heute
    const inspektion = naechste(p.schliesst_ein_id) ?? heute
    if (wartung <= plusTage(inspektion < heute ? heute : inspektion, tage)) weg.add(p.schliesst_ein_id)
  }
  return weg
}
