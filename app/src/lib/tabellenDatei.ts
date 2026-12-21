// Tabellen als Excel- oder CSV-Datei herunterladen (Exporte und leere Vorlagen zum Einlesen).
import { csvText, herunterladen } from './csv'
import { loggen } from './log'
import { xlsxErzeugen, type Auswahl, type Wert } from './xlsx'

export type Format = 'xlsx' | 'csv'
export type { Auswahl, Wert }

/** Liefert die heruntergeladene Datei. `name` ohne Endung; Sonderzeichen werden für den Dateinamen ersetzt. */
export function tabelleHerunterladen(zeilen: Wert[][], name: string, format: Format, optionen: { blattName?: string; auswahl?: Auswahl[] } = {}): File {
  const datei = name.replace(/[^\wäöüÄÖÜß.-]+/g, '_')
  const f = format === 'xlsx'
    ? new File([xlsxErzeugen(zeilen, optionen) as BlobPart], `${datei}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    : new File([csvText(zeilen)], `${datei}.csv`, { type: 'text/csv;charset=utf-8' })
  herunterladen(f, f.name, f.type)
  void loggen('Datei heruntergeladen', `${datei}.${format} (${Math.max(zeilen.length - 1, 0)} Zeilen)`)
  return f
}
