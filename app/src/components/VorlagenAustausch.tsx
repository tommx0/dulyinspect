import { useRef, useState } from 'react'
import { Auswahl } from './Auswahl'
import { hinweisen } from './Bestaetigung'
import { Dialog, Fehler } from './ui'
import { herunterladen } from '../lib/csv'
import { demoKnopf } from '../lib/demo'
import { fehlertext } from '../lib/supabase'
import { tb } from '../lib/begriffe'
import { t } from '../lib/sprache'
import {
  austauschImportieren, austauschLesen, bestandLaden, exportLoggen, importPlanen, kopieName, wahlPruefen,
  type AustauschDatei, type Bestand, type Export, type ImportBericht, type ListenWahl,
} from '../lib/vorlagenAustausch'

/** Austauschdatei speichern und ins Log schreiben; ausgelassene (ungültige) Checklisten nennen. */
async function austauschSpeichern({ datei, ungueltig }: Export, dateiname: string) {
  herunterladen(JSON.stringify(datei, null, 2), dateiname, 'application/json')
  exportLoggen(datei, dateiname)
  if (ungueltig.length) await hinweisen(t('Nicht exportiert, weil für ungültig erklärt: {liste}', { liste: ungueltig.join(', ') }))
}

/** Knopf „Exportieren“: lädt die Daten und speichert die Datei; Fehler gehen an `onFehler`. */
export function ExportKnopf({ laden, dateiname, text = t('Exportieren'), className = 'btn-sekundaer', label, onFehler }: {
  laden: () => Promise<Export>
  dateiname: string
  text?: string
  className?: string
  label?: string
  onFehler: (text: string) => void
}) {
  const [laeuft, setLaeuft] = useState(false)
  return (
    <button type="button" className={className} disabled={laeuft} aria-label={label} onClick={async (e) => {
      e.stopPropagation()
      setLaeuft(true); onFehler('')
      try { await austauschSpeichern(await laden(), dateiname) } catch (err) { onFehler(fehlertext(err)) }
      setLaeuft(false)
    }}>{text}</button>
  )
}

/** Knopf „Importieren“: Datei wählen, Inhalt zeigen, nach Bestätigung einlesen und das Ergebnis berichten. */
export function ImportKnopf({ onFertig }: { onFertig: () => void }) {
  const datei = useRef<HTMLInputElement>(null)
  const [inhalt, setInhalt] = useState<{ name: string; d: AustauschDatei; bestand: Bestand } | null>(null)
  const [wahl, setWahl] = useState<Record<number, ListenWahl>>({})
  const [bericht, setBericht] = useState<ImportBericht | null>(null)
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const offen = !!inhalt || !!bericht || !!fehler
  const schliessen = () => { setInhalt(null); setBericht(null); setFehler(''); setWahl({}) }

  const einlesen = async (f: File | undefined) => {
    if (datei.current) datei.current.value = ''
    if (!f) return
    schliessen()
    try {
      const d = austauschLesen(await f.text())
      setInhalt({ name: f.name, d, bestand: await bestandLaden() })
    } catch (e) { setFehler(fehlertext(e)) }
  }
  const starten = async () => {
    if (!inhalt) return
    setLaeuft(true); setFehler('')
    try {
      setBericht(await austauschImportieren(inhalt.d, inhalt.name, wahl))
      setInhalt(null)
      onFertig()
    } catch (e) { setFehler(fehlertext(e)) }
    setLaeuft(false)
  }

  const wahlFehler = inhalt && wahlPruefen(inhalt.d, inhalt.bestand, wahl)

  return (
    <>
      <button type="button" className="btn-sekundaer" {...demoKnopf()} onClick={() => datei.current?.click()}>{t('Importieren')}</button>
      <input ref={datei} type="file" accept=".json,application/json" className="hidden" aria-label={t('Exportdatei wählen')}
        onChange={(e) => void einlesen(e.target.files?.[0])} />
      <Dialog offen={offen} titel={bericht ? t('Import abgeschlossen') : tb('Checklisten und Türtypen importieren')} onSchliessen={schliessen}>
        <div className="space-y-3 text-sm">
          {inhalt && (
            <>
              <p>{tb('Datei „{datei}“ enthält {listen} Checkliste(n) und {typen} Türtyp(en).', { datei: inhalt.name, listen: inhalt.d.checklisten.length, typen: inhalt.d.anlagentypen.length })}</p>
              <ListenAuswahl d={inhalt.d} bestand={inhalt.bestand} wahl={wahl} onWahl={setWahl} />
              <Liste titel={tb('Türtypen')} namen={inhalt.d.anlagentypen.map((ty) => ty.name)} />
              <p className="text-slate-600">
                {tb('Neue Checklisten werden als Entwurf angelegt. Vorhandene Türtypen bleiben, fehlende Prüfarten werden ergänzt. Freigegeben wird nichts automatisch.')}
              </p>
            </>
          )}
          {bericht && <Bericht b={bericht} />}
          <Fehler text={fehler || wahlFehler || ''} />
          <div className="flex justify-end gap-2">
            {inhalt ? <>
              <button type="button" className="btn-sekundaer" onClick={schliessen}>{t('Abbrechen')}</button>
              <button type="button" className="btn-primaer" disabled={laeuft || !!wahlFehler} onClick={() => void starten()}>{laeuft ? t('Importiere …') : t('Importieren')}</button>
            </> : <button type="button" className="btn-primaer" onClick={schliessen}>{t('Schließen')}</button>}
          </div>
        </div>
      </Dialog>
    </>
  )
}

/** Checklisten der Datei mit dem, was geschieht; bei gleichem Namen und anderem Inhalt wählt der Benutzer. */
function ListenAuswahl({ d, bestand, wahl, onWahl }: {
  d: AustauschDatei
  bestand: Bestand
  wahl: Record<number, ListenWahl>
  onWahl: (w: Record<number, ListenWahl>) => void
}) {
  if (!d.checklisten.length) return null
  // Was ohne Auswahl möglich wäre: danach richtet sich, ob es etwas zu wählen gibt
  const vorgabe = importPlanen(d, bestand).listen
  const namen = [...bestand.checklisten.map((c) => c.name), ...d.checklisten.map((c) => c.name)]
  const setze = (i: number, w: ListenWahl) => onWahl({ ...wahl, [i]: w })
  return (
    <div>
      <div className="font-medium">{t('Checklisten')}</div>
      <ul className="max-h-72 divide-y divide-slate-100 overflow-auto rounded-md border border-slate-200">
        {d.checklisten.map((c, i) => {
          const s = vorgabe[i]
          const vorhanden = bestand.checklisten.some((x) => x.name.trim() === c.name.trim())
          // Vorhanden, aber als Version nicht möglich (offener Entwurf, ungültiger Inhalt): nur Kopie oder auslassen
          const waehlbar = s.art === 'entwurf' || (s.art === 'uebersprungen' && s.id !== undefined)
          const w = wahl[i] ?? { art: s.art === 'entwurf' ? 'version' : 'auslassen' }
          return (
            <li key={i} className="space-y-1.5 px-3 py-2" data-import={c.name}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words">{c.name}</span>
                {waehlbar ? (
                  <Auswahl aria-label={t('{name}: was tun?', { name: c.name })} className="mt-0 w-auto py-1 text-sm" value={w.art}
                    onChange={(e) => setze(i, e.target.value === 'kopie' ? { art: 'kopie', name: kopieName(c.name, namen) } : { art: e.target.value as 'version' | 'auslassen' })}>
                    {s.art === 'entwurf' && <option value="version">{t('als neue Version (Entwurf v{version})', { version: s.version })}</option>}
                    <option value="kopie">{t('als Kopie unter anderem Namen')}</option>
                    <option value="auslassen">{t('nicht importieren')}</option>
                  </Auswahl>
                ) : (
                  <span className="text-slate-500">{s.art === 'neu' ? t('neu (Entwurf v1)') : s.art === 'gleich' ? t('unverändert') : t('wird übersprungen')}</span>
                )}
              </div>
              {waehlbar && vorhanden && <p className="text-xs text-slate-500">{s.art === 'uebersprungen' ? s.grund : t('Es gibt schon eine Checkliste mit diesem Namen und anderem Inhalt.')}</p>}
              {!waehlbar && s.art === 'uebersprungen' && <p className="text-xs text-red-700">{s.grund}</p>}
              {w.art === 'kopie' && (
                <input aria-label={t('Name der Kopie von {name}', { name: c.name })} value={w.name} onChange={(e) => setze(i, { art: 'kopie', name: e.target.value })} />
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Liste({ titel, namen }: { titel: string; namen: string[] }) {
  if (!namen.length) return null
  return (
    <div>
      <div className="font-medium">{titel}</div>
      <ul className="max-h-40 list-disc overflow-auto pl-5 text-slate-700">{namen.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </div>
  )
}

function Bericht({ b }: { b: ImportBericht }) {
  const gruppen: [string, string[]][] = [
    [t('Neue Checklisten (Entwurf v1)'), b.listenNeu],
    [t('Als Kopie unter anderem Namen (Entwurf v1)'), b.listenKopie],
    [t('Neue Entwurfsversion'), b.listenEntwurf],
    [t('Checklisten unverändert (gleicher Inhalt)'), b.listenGleich],
    [tb('Neue Türtypen'), b.typenNeu],
    [tb('Türtypen ergänzt'), b.typenErgaenzt],
    [tb('Türtypen unverändert'), b.typenGleich],
    [t('Übersprungen'), b.uebersprungen],
    [t('Prüfarten ohne Checkliste (bitte zuordnen)'), b.ohneCheckliste],
  ]
  const leer = gruppen.every(([, n]) => !n.length)
  return (
    <div role="status" className="space-y-2">
      {leer ? <p>{t('Die Datei enthielt nichts zum Importieren.')}</p> : gruppen.map(([titel, namen]) => <Liste key={titel} titel={titel} namen={namen} />)}
      {b.listenNeu.length + b.listenKopie.length + b.listenEntwurf.length > 0 && <p className="text-slate-600">{t('Entwürfe bitte fachlich prüfen und freigeben, bevor mit ihnen geprüft wird.')}</p>}
    </div>
  )
}
