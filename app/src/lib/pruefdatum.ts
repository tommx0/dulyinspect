// Prüfdatum einer nachträglich erfassten Prüfung (z. B. aus einem handschriftlichen Protokoll): anlagenpruefung.pruefdatum.
// Ohne Angabe gilt der Tag der Erfassung. Dieselben Regeln prüft die Datenbank (anlagenpruefung_pruefdatum).
import { t } from './sprache'

const FRUEHESTENS = '2000-01-01'

/** Tag bzw. Zeitpunkt, an dem geprüft wurde: das nacherfasste Prüfdatum, sonst das Ende der Prüfung in der App */
export function geprueftAm(p: { pruefdatum?: string | null; beendet_am: string | null }): string | null {
  return p.pruefdatum ?? p.beendet_am
}

/** Stichtag für „fällig beim Beginn der Prüfung“ (Türen einer Türanlage, Elemente eines Bestands; wie der Server beim Abschluss) */
export function faelligkeitsStichtag(p: { pruefdatum?: string | null; begonnen_am: string }): string {
  return p.pruefdatum ?? p.begonnen_am
}

/** Warum der Tag (JJJJ-MM-TT) kein gültiges Prüfdatum ist – oder null */
export function pruefdatumFehler(tag: string, heute: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) return t('Bitte ein vollständiges Datum angeben.')
  if (tag > heute) return t('Das Prüfdatum darf nicht in der Zukunft liegen')
  if (tag < FRUEHESTENS) return t('Bitte das Prüfdatum prüfen: Es liegt vor dem Jahr 2000')
  return null
}

/**
 * Was gespeichert wird: Der Tag der Erfassung selbst ist keine Nacherfassung (null). Nach dem Wiederöffnen ist das der Tag des
 * ersten Abschlusses, nicht heute.
 */
export function pruefdatumWert(tag: string, p: { beendet_am: string | null }, heute: string): string | null {
  return tag === (p.beendet_am?.slice(0, 10) ?? heute) ? null : tag
}
