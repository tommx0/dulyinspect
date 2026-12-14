// Prüfstand aus einem Vorprotokoll übernehmen: Prüfart, Datum und Quelle für ausgewählte Elemente (Melder, Leuchten …).
// Nur für Elemente, die in der Prüfart noch nie in der App geprüft wurden (docs/KONZEPT-MELDER-STARTSTAND-UND-KOMBITERMIN.md).
import { useMemo, useState } from 'react'
import type { ElementDefinition } from '../lib/anlagenarten'
import { elementVergleich } from '../lib/elemente'
import { t, tMeldung } from '../lib/sprache'
import { uebernahmePruefarten, uebernahmeVon, uebernahmeZeitraum, uebernehmbar, type PruefartElemente } from '../lib/standUebernahme'
import { fehlertext, supabase, type Zeile } from '../lib/supabase'
import { Auswahl } from './Auswahl'
import { Badge, datum, Fehler } from './ui'

type Element = Zeile<'anlage_element'>

export function StandUebernehmen({ def, elemente, pruefarten, onFertig }: {
  def: ElementDefinition
  elemente: Element[]
  pruefarten: PruefartElemente[]
  onFertig: (meldung: string) => void
}) {
  const einzahl = t(def.einzahl), mehrzahl = t(def.mehrzahl), gruppeName = t(def.gruppe)
  const { liste: arten, vorgabe } = useMemo(() => uebernahmePruefarten(pruefarten), [pruefarten])
  const [pruefartId, setPruefartId] = useState(vorgabe?.id ?? '')
  const pruefart = arten.find((p) => p.id === pruefartId)
  const [heute] = useState(() => new Date().toISOString().slice(0, 10))
  const zeitraum = uebernahmeZeitraum(heute, pruefart?.elemente_zyklus_monate ?? 12)
  const [tag, setTag] = useState('')
  const [quelle, setQuelle] = useState('')
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  const moeglich = useMemo(() => elemente.filter((e) => uebernehmbar(e, pruefartId)).sort(elementVergleich), [elemente, pruefartId])
  const mitAppStand = elemente.filter((e) => e.aktiv && !uebernehmbar(e, pruefartId)).length
  const gruppen = useMemo(() => {
    const m = new Map<string, Element[]>()
    for (const e of moeglich) m.set(e.gruppe ?? '', [...(m.get(e.gruppe ?? '') ?? []), e])
    return [...m.entries()]
  }, [moeglich])
  const auswahl = moeglich.filter((e) => gewaehlt.has(e.id))
  const zurueckZahl = auswahl.filter((e) => uebernahmeVon(e, pruefartId)).length

  const umschalten = (ids: string[], an: boolean) => setGewaehlt((s) => {
    const neu = new Set(s)
    for (const id of ids) if (an) neu.add(id); else neu.delete(id)
    return neu
  })

  const ausfuehren = async (art: 'uebernehmen' | 'zuruecknehmen') => {
    setFehler('')
    if (art === 'uebernehmen' && (!tag || !quelle.trim())) return setFehler(t('Bitte Datum und Quelle angeben.'))
    setLaeuft(true)
    const ids = auswahl.map((e) => e.id)
    const { data, error } = art === 'uebernehmen'
      ? await supabase.rpc('elemente_stand_uebernehmen', { p_element_ids: ids, p_pruefart_id: pruefartId, p_tag: tag, p_quelle: quelle.trim() })
      : await supabase.rpc('elemente_stand_zuruecknehmen', { p_element_ids: ids, p_pruefart_id: pruefartId })
    setLaeuft(false)
    if (error) return setFehler(tMeldung(fehlertext(error)))
    onFertig(art === 'uebernehmen'
      ? t('Prüfstand für {n} {elemente} übernommen ({pruefart}, {datum}).', { n: data ?? 0, elemente: mehrzahl, pruefart: pruefart?.name ?? '', datum: datum(tag) })
      : t('Übernommener Prüfstand bei {n} {elemente} zurückgenommen.', { n: data ?? 0, elemente: mehrzahl }))
  }

  if (!arten.length) return <p className="text-sm text-slate-600">{t('Keine Prüfart dieses Typs prüft einzelne {elemente}.', { elemente: mehrzahl })}</p>

  return (
    <div className="space-y-4" data-stand-uebernehmen>
      <p className="text-sm text-slate-600">
        {t('Für {elemente}, die vor der Erfassung schon geprüft wurden (z. B. laut Prüfprotokoll des Vorgängers). Sie gelten dann bis zum Ende ihres Zyklus als geprüft, die Teilprüfung schlägt zuerst die übrigen vor. Das ist kein Prüfergebnis: Liste und Protokoll weisen den Stand als übernommen aus.', { elemente: mehrzahl })}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{t('Prüfart')}
          <Auswahl value={pruefartId} onChange={(e) => { setPruefartId(e.target.value); setGewaehlt(new Set()) }}>
            {arten.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Auswahl>
        </label>
        <label>{t('Geprüft am')}
          <input type="date" value={tag} min={zeitraum.min} max={zeitraum.max} onChange={(e) => setTag(e.target.value)} />
        </label>
        <label className="sm:col-span-2">{t('Quelle')}
          <input value={quelle} onChange={(e) => setQuelle(e.target.value)} placeholder={t('z. B. Prüfprotokoll Fa. Muster vom 12.08.2026')} />
        </label>
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <strong>{t('{n} von {m} ausgewählt', { n: auswahl.length, m: moeglich.length })}</strong>
          <span className="flex gap-3">
            <button type="button" className="link" onClick={() => umschalten(moeglich.map((e) => e.id), true)}>{t('alle')}</button>
            <button type="button" className="link" onClick={() => setGewaehlt(new Set())}>{t('keine')}</button>
          </span>
        </div>
        {mitAppStand > 0 && <p className="text-xs text-slate-500">{t('{n} {elemente} haben in dieser Prüfart schon einen Prüfstand aus der App und fehlen hier.', { n: mitAppStand, elemente: mehrzahl })}</p>}
        <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
          {gruppen.length === 0 && <p className="p-3 text-sm text-slate-500">{t('Keine {elemente} ohne Prüfstand aus der App.', { elemente: mehrzahl })}</p>}
          {gruppen.map(([gruppe, liste]) => {
            const an = liste.filter((e) => gewaehlt.has(e.id)).length
            return (
              <details key={gruppe} className="border-b border-slate-100 last:border-0">
                <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                  <input type="checkbox" aria-label={t('{gruppe} {name} auswählen', { gruppe: gruppeName, name: gruppe || '–' })}
                    checked={an === liste.length} ref={(el) => { if (el) el.indeterminate = an > 0 && an < liste.length }}
                    onClick={(e) => e.stopPropagation()} onChange={(e) => umschalten(liste.map((x) => x.id), e.target.checked)} />
                  <span className="font-medium">{gruppe ? `${gruppeName} ${gruppe}` : t('ohne {gruppe}', { gruppe: gruppeName })}</span>
                  <span className="text-slate-500">{t('{n} von {m}', { n: an, m: liste.length })}</span>
                </summary>
                <ul className="grid gap-1 px-8 pb-2 sm:grid-cols-2">
                  {liste.map((e) => {
                    const u = uebernahmeVon(e, pruefartId)
                    return (
                      <li key={e.id}>
                        <label className="flex items-center gap-2 font-normal">
                          <input type="checkbox" checked={gewaehlt.has(e.id)} onChange={(x) => umschalten([e.id], x.target.checked)} />
                          {einzahl} {e.nummer}{e.ort ? ` · ${e.ort}` : ''}
                          {u && <Badge farbe="blau">{t('übernommen {datum}', { datum: datum(u.tag) })}</Badge>}
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </details>
            )
          })}
        </div>
      </div>

      <Fehler text={fehler} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primaer" disabled={laeuft || auswahl.length === 0} onClick={() => void ausfuehren('uebernehmen')}>
          {t('Prüfstand für {n} übernehmen', { n: auswahl.length })}
        </button>
        {zurueckZahl > 0 && (
          <button type="button" className="btn-sekundaer" disabled={laeuft} onClick={() => void ausfuehren('zuruecknehmen')}>
            {t('Übernahme bei {n} zurücknehmen', { n: zurueckZahl })}
          </button>
        )}
      </div>
    </div>
  )
}
