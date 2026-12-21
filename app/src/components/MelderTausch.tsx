import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { geraetFelder, type TauschNeu } from '../lib/elementTausch'
import type { ElementDefinition } from '../lib/anlagenarten'
import { elementName, elementVergleich, schreibweiseAngleichen, typenVorhanden } from '../lib/elemente'
import { scanAuswerten, type CodeErgebnis } from '../lib/herstellercode'
import { codeAnzeige } from '../lib/melderCode'
import { t, tMeldung } from '../lib/sprache'
import { fehlertext, type Zeile } from '../lib/supabase'
import type { CodeTreffer } from '../offline/aktionen'
import { eigenschaftenAusWerten, eigenschaftenStart, eigenschaftFelder, typAusWerten, typFelder, typStart } from './elementFelder'
import { Formular, type FeldDef } from './Formular'

const QrScanner = lazy(() => import('./QrScanner'))

type Element = Zeile<'anlage_element'>

/**
 * Melder tauschen in drei Schritten: alten scannen (oder aus der Liste wählen), neuen scannen, Angaben prüfen. Erst „Tauschen“
 * speichert; der neue Melder steht dann an der Stelle des alten, der alte ist stillgelegt.
 */
export function MelderTausch({ def, elemente, start, mangel, sucheCode, onTauschen, onFertig, simulation }: {
  def: ElementDefinition
  /** Alle Elemente der Anlage, auch stillgelegte */
  elemente: Element[]
  /** Der alte Melder steht schon fest (aus der Liste oder nach einem Scan geöffnet) */
  start?: Element
  /** Offener, noch nicht als behoben gemeldeter Mangel eines Melders */
  mangel: (e: Element) => string | undefined
  /** Gehört der Code schon zu einem aktiven Element (auch einer anderen Anlage)? */
  sucheCode: (code: string) => Promise<CodeTreffer | null>
  /** Speichern; ein Text ist eine Fehlermeldung, dann bleibt der Dialog offen */
  onTauschen: (alt: Element, neu: TauschNeu, mangelBehoben: boolean) => Promise<string | void>
  onFertig: () => void
  /** Speichert nur auf dem Gerät (Prüfung vor Ort) */
  simulation?: boolean
}) {
  const [alt, setAlt] = useState<Element | null>(start ?? null)
  const [neu, setNeu] = useState<CodeErgebnis | 'ohne' | null>(null)
  const [getauscht, setGetauscht] = useState<Element | null>(null)
  const [hinweis, setHinweis] = useState('')
  const [filter, setFilter] = useState('')
  const [heute] = useState(() => new Date().toISOString().slice(0, 10))
  const beschaeftigt = useRef(false)
  const einzahl = t(def.einzahl)
  const mehrzahl = t(def.mehrzahl)

  const aktive = useMemo(() => elemente.filter((e) => e.aktiv).sort(elementVergleich), [elemente])
  const typen = useMemo(() => typenVorhanden(elemente), [elemente])
  const artName = (e: Element) => def.arten.find((a) => a.schluessel === e.elementart)?.name
  const gleich = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase()

  const waehlen = (e: Element) => { setHinweis(''); setFilter(''); setAlt(e) }
  const vonVorn = () => { setAlt(null); setNeu(null); setGetauscht(null); setHinweis('') }

  const auswerten = async (inhalt: string) => {
    const r = scanAuswerten(inhalt)
    if (r.art === 'leer') return
    if (r.art === 'etikett') return setHinweis(t('{etikett} ist ein Etikett einer Anlage, kein Code eines {einzahl}s.', { etikett: r.etikett, einzahl }))
    if (!alt) {
      const hier = aktive.find((e) => gleich(e.code, r.code))
      if (hier) return waehlen(hier)
      if (elemente.some((e) => gleich(e.code, r.code))) return setHinweis(t('Der {einzahl} mit diesem Code ist schon stillgelegt.', { einzahl }))
    } else if (gleich(alt.code, r.code)) return setHinweis(t('Das ist noch der alte {einzahl}. Bitte jetzt den neuen scannen.', { einzahl }))
    const treffer = await sucheCode(r.code)
    if (treffer) {
      const name = elementName({ ...treffer, elementart: null }, def)
      return setHinweis(treffer.anlageId === elemente[0]?.anlage_id
        ? t('Dieser Code gehört schon zu {name}.', { name })
        : t('Dieser Code gehört zu {name} in der Anlage „{anlage}“, nicht zu dieser.', { name, anlage: treffer.anlage || t('andere Anlage') }))
    }
    if (!alt) return setHinweis(t('Dieser Code gehört zu keinem {einzahl} dieser Anlage. Bitte den alten unten aus der Liste wählen.', { einzahl }))
    setHinweis('')
    setNeu(r)
  }
  const beiScan = (inhalt: string) => {
    if (beschaeftigt.current) return
    beschaeftigt.current = true
    auswerten(inhalt).catch((e) => setHinweis(fehlertext(e))).finally(() => { beschaeftigt.current = false })
  }

  if (getauscht) {
    return (
      <div className="space-y-4 text-sm" data-tausch="fertig">
        <p role="status" className="rounded-md border border-green-200 bg-green-50 p-3 text-green-800">
          {t('{name} ist getauscht. Der alte ist stillgelegt, der neue steht an seiner Stelle.', { name: elementName(getauscht, def) })}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-sekundaer" onClick={vonVorn}>{t('Nächsten tauschen')}</button>
          <button type="button" className="btn-primaer" onClick={onFertig}>{t('Fertig')}</button>
        </div>
      </div>
    )
  }

  const altKarte = alt && (
    <div className="flex items-start justify-between gap-2 rounded-md bg-slate-50 p-3" data-tausch-alt>
      <div>
        <div className="text-xs text-slate-500">{t('Alter {einzahl} (wird stillgelegt)', { einzahl })}</div>
        <div className="font-semibold">{elementName(alt, def)}</div>
        <div className="text-slate-600">{[artName(alt) && t(artName(alt)!), alt.ort, alt.typ].filter(Boolean).join(' · ')}</div>
        {alt.code && <div className="break-all font-mono text-xs text-slate-500">{codeAnzeige(alt.code)}</div>}
      </div>
      <button type="button" className="btn-sekundaer shrink-0 whitespace-nowrap px-2 py-1 text-xs" onClick={vonVorn}>{t('Anderer …')}</button>
    </div>
  )

  if (alt && neu) {
    const scan = neu === 'ohne' ? null : neu
    const felder = geraetFelder(def)
    const typ = schreibweiseAngleichen(scan ? [scan.hersteller, scan.modell].filter(Boolean).join(' ') : null, typen) ?? alt.typ
    const altMangel = mangel(alt)
    return (
      <div className="space-y-4 text-sm" data-tausch="angaben">
        {altKarte}
        <div className="rounded-md border border-green-200 bg-green-50 p-3" data-tausch-neu>
          <div className="text-xs text-green-800">{t('Neuer {einzahl} (gleiche Stelle)', { einzahl })}</div>
          <div className="break-all font-mono">{scan ? codeAnzeige(scan.code) : t('ohne Code')}</div>
        </div>
        <Formular simulation={simulation}
          felder={(w): FeldDef[] => [
            ...typFelder(def, w, typen), ...eigenschaftFelder(felder),
            ...(altMangel ? [{ name: 'mangelBehoben', label: t('Offenen Mangel als behoben melden'), typ: 'checkbox', breit: true, hinweis: altMangel } as FeldDef] : []),
          ]}
          start={{ ...typStart(def, typ, false, typen), ...eigenschaftenStart(felder, { einbau: heute, ...(scan?.seriennummer ? { seriennummer: scan.seriennummer } : {}) }),
            mangelBehoben: true }}
          speichernText={t('Tauschen')} onAbbrechen={() => { setHinweis(''); setNeu(null) }}
          onSpeichern={async (w) => {
            const e = eigenschaftenAusWerten(felder, w)
            if ('fehler' in e) return tMeldung(e.fehler)
            const fehler = await onTauschen(alt, { code: scan?.code ?? null, typ: typAusWerten(def, w, typen), eigenschaften: e.eigenschaften }, !!altMangel && !!w.mangelBehoben)
            if (fehler) return fehler
            setGetauscht(alt)
          }} />
      </div>
    )
  }

  const treffer = aktive.filter((e) => `${e.gruppe ?? ''} ${e.nummer} ${e.ort ?? ''} ${e.code ?? ''}`.toLowerCase().includes(filter.trim().toLowerCase()))
  return (
    <div className="space-y-4 text-sm" data-tausch={alt ? 'neu' : 'alt'}>
      <h3 className="text-base font-semibold">{alt ? t('2. Neuen {einzahl} scannen', { einzahl }) : t('1. Alten {einzahl} scannen', { einzahl })}</h3>
      {altKarte}
      {/* Ein Scanner für beide Schritte: Die Kamera bleibt an, und der alte Code im Bild zählt nicht gleich als neuer */}
      <div className="mx-auto max-w-xs">
        <Suspense fallback={<p className="text-slate-500">{t('Kamera wird vorbereitet …')}</p>}>
          <QrScanner roh eingabe fortlaufend onErkannt={beiScan} />
        </Suspense>
      </div>
      {hinweis && <p role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900" data-tausch-hinweis>{hinweis}</p>}
      {alt ? (
        <button type="button" className="btn-sekundaer" onClick={() => { setHinweis(''); setNeu('ohne') }}>{t('Neuer {einzahl} hat keinen Code', { einzahl })}</button>
      ) : (
        <div className="space-y-2">
          <label>{t('Kein lesbarer Code? Aus der Liste wählen:')}
            <input type="search" placeholder={t('Nummer suchen …')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200" data-tausch-liste>
            {treffer.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => waehlen(e)} className="block w-full px-3 py-2 text-left hover:bg-akzent-hell">
                  <span className="block font-medium">{elementName(e, def)}</span>
                  <span className="block text-xs text-slate-500">{[artName(e) && t(artName(e)!), e.ort].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
            {treffer.length === 0 && <li className="px-3 py-2 text-slate-500">{aktive.length ? t('Kein Treffer.') : t('Noch keine {elemente} erfasst.', { elemente: mehrzahl })}</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
