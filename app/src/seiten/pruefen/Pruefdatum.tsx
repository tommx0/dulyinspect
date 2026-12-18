// Prüfdatum einer laufenden Prüfung: normalerweise heute; für eine Nacherfassung (z. B. handschriftliches Protokoll) der Tag,
// an dem wirklich geprüft wurde. Steht über der Prüfung, weil davon abhängt, was fällig ist.
import { useState } from 'react'
import { Fehler, datum } from '../../components/ui'
import { pruefdatumFehler } from '../../lib/pruefdatum'
import { t } from '../../lib/sprache'
import { fehlertext } from '../../lib/supabase'
import { pruefdatumSetzen } from '../../offline/aktionen'
import type { Pruefung } from '../../offline/db'

const heute = () => new Date().toISOString().slice(0, 10)

/** darf: Hauptprüfer, ändert das Datum; Mitprüfer sehen nur ein abweichendes */
export function Pruefdatum({ pruefung, darf }: { pruefung: Pruefung; darf: boolean }) {
  const [offen, setOffen] = useState(false)
  const [tag, setTag] = useState('')
  const [fehler, setFehler] = useState('')
  const nacherfasst = pruefung.pruefdatum ?? null

  if (!darf && !nacherfasst) return null
  const setzen = async (wert: string | null) => {
    setFehler('')
    const grund = wert === null ? null : pruefdatumFehler(wert, heute())
    if (grund) return setFehler(grund)
    try { await pruefdatumSetzen(pruefung.id, wert); setOffen(false) } catch (e) { setFehler(fehlertext(e)) }
  }
  const bearbeiten = () => { setTag(nacherfasst ?? ''); setFehler(''); setOffen(true) }

  return (
    <section aria-label={t('Prüfdatum')}
      className={`space-y-2 rounded-md border px-4 py-2 text-sm ${nacherfasst ? 'border-sky-200 bg-sky-50 text-sky-900' : 'border-slate-200 bg-white'}`}>
      {!offen && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {nacherfasst ? <strong>{t('Nacherfassung: geprüft am {datum}', { datum: datum(nacherfasst) })}</strong>
              : pruefung.beendet_am ? t('Prüfdatum: {datum}', { datum: datum(pruefung.beendet_am) }) : t('Prüfdatum: heute')}
          </span>
          {darf && <span className="flex flex-wrap gap-3">
            <button type="button" className="link" onClick={bearbeiten}>{nacherfasst ? t('Ändern') : t('Anderes Prüfdatum …')}</button>
            {nacherfasst && <button type="button" className="link" onClick={() => void setzen(null)}>{t('Zurücksetzen')}</button>}
          </span>}
        </div>
      )}
      {darf && offen && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void setzen(tag) }}>
          <label htmlFor="pruefdatum">{t('Tag, an dem geprüft wurde')}</label>
          <div className="flex flex-wrap items-center gap-2">
            <input id="pruefdatum" type="date" className="mt-0 w-auto" max={heute()} min="2000-01-01" required value={tag} onChange={(e) => setTag(e.target.value)} />
            <button type="submit" className="btn-primaer">{t('Übernehmen')}</button>
            <button type="button" className="btn-sekundaer" onClick={() => setOffen(false)}>{t('Abbrechen')}</button>
          </div>
        </form>
      )}
      {(offen || nacherfasst) && (
        <p className="text-xs">{t('Für nachträglich erfasste Prüfungen, z. B. aus einem handschriftlichen Protokoll. Die nächste Fälligkeit zählt ab diesem Tag. Das Protokoll nennt auch den Tag der Erfassung, unterschrieben wird mit dem heutigen Datum.')}</p>
      )}
      <Fehler text={fehler} />
    </section>
  )
}
