import { tabelleHerunterladen, type Auswahl, type Wert } from '../lib/tabellenDatei'
import { t } from '../lib/sprache'

/**
 * Zwei Knöpfe „… Excel“ und „… CSV“: Export einer Liste oder leere Vorlage zum Ausfüllen und Einlesen.
 * `zeilen` wird erst beim Klick berechnet; erste Zeile = Überschriften.
 */
export function DateiKnoepfe({ art, name, zeilen, auswahl, blattName, disabled, onDatei }: {
  art: 'export' | 'vorlage'
  name: string
  zeilen: () => Wert[][]
  auswahl?: () => Auswahl[]
  blattName?: string
  disabled?: boolean
  /** nach dem Herunterladen, z. B. um die Datei abzulegen */
  onDatei?: (datei: File) => void
}) {
  const laden = (format: 'xlsx' | 'csv') => { const datei = tabelleHerunterladen(zeilen(), name, format, { blattName, auswahl: auswahl?.() }); onDatei?.(datei) }
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-sekundaer" disabled={disabled} onClick={() => laden('xlsx')}>{art === 'export' ? t('Export Excel') : t('Vorlage Excel')}</button>
      <button type="button" className="btn-sekundaer" disabled={disabled} onClick={() => laden('csv')}>{art === 'export' ? t('Export CSV') : t('Vorlage CSV')}</button>
    </div>
  )
}
