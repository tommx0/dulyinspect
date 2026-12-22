import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '../auth'
import { LIZENZ_LINK, LIZENZ_NAME } from '../lib/entwickler'
import { freigabeGemerkt, freigabePruefen, freigeben } from '../lib/lizenzAkzeptanz'
import { LIZENZBEDINGUNGEN, LIZENZBEDINGUNGEN_STAND } from '../lib/lizenzbedingungen'
import { t } from '../lib/sprache'
import { Entwickler } from './Entwickler'
import { Logo } from './Logo'
import { RechtstextInhalt } from './Rechtstext'

const ERNEUT_MS = 30_000

/**
 * Nach der Ersteinrichtung und jedem Update: Ein Admin bestätigt die Nutzungs- und Lizenzbedingungen für die ganze Instanz.
 * Bis dahin sehen Prüfer und Planer nur einen Hinweis. Geprüft wird einmal beim Start: Wer offline gestartet ist, wird nicht
 * mitten in einer Prüfung angehalten. Eingaben auf dem Gerät (Dexie, Outbox) bleiben in jedem Fall liegen.
 */
export function LizenzFreigabe({ children }: { children: ReactNode }) {
  const { benutzer, istSystemadmin, abmelden } = useAuth()
  // Der Supportzugang gehört dem Lizenzgeber: Er kann nicht bestätigen und wird nicht angehalten
  const support = !!benutzer?.support
  const [stand, setStand] = useState<'prueft' | 'frei' | 'offen'>(() => (support || freigabeGemerkt() ? 'frei' : 'prueft'))

  useEffect(() => {
    if (stand === 'frei') return
    let aktiv = true
    const pruefen = () => void freigabePruefen().then((ja) => { if (aktiv) setStand(ja ? 'frei' : 'offen') })
    if (stand === 'prueft') {
      pruefen()
      return () => { aktiv = false }
    }
    // Gesperrt: von selbst weitermachen, sobald ein Admin (auch auf einem anderen Gerät) bestätigt hat
    const sichtbar = () => { if (document.visibilityState === 'visible') pruefen() }
    const takt = setInterval(sichtbar, ERNEUT_MS)
    document.addEventListener('visibilitychange', sichtbar)
    return () => {
      aktiv = false
      clearInterval(takt)
      document.removeEventListener('visibilitychange', sichtbar)
    }
  }, [stand])

  if (stand === 'frei') return <>{children}</>
  if (stand === 'prueft') return <div className="flex min-h-dvh items-center justify-center p-4 text-slate-600">{t('Laden …')}</div>
  if (istSystemadmin) return <Bestaetigung onFertig={() => setStand('frei')} onAbmelden={() => void abmelden()} />
  return <Warten onPruefen={async () => { if (await freigabePruefen()) setStand('frei') }} onAbmelden={() => void abmelden()} />
}

/**
 * Admin: Text lesen, Haken setzen, bestätigen. In der freien Fassung nur zur Kenntnis nehmen (AGPL verlangt keine Zustimmung).
 * LIZENZ_LINK direkt abfragen, nicht über eine Variable: Nur dann entfernt der Build die Bedingungen aus der freien Fassung.
 */
function Bestaetigung({ onFertig, onAbmelden }: { onFertig: () => void; onAbmelden: () => void }) {
  const [gelesen, setGelesen] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')

  const bestaetigen = async () => {
    setFehler(''); setLaeuft(true)
    const meldung = await freigeben()
    setLaeuft(false)
    if (meldung) setFehler(meldung)
    else onFertig()
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-100 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="lizenz-titel" className="karte flex max-h-[95dvh] w-full max-w-3xl flex-col gap-4 p-6">
        <div>
          <h1 id="lizenz-titel" className="text-lg font-bold text-marke">{LIZENZ_LINK ? t('Lizenz und Nutzungshinweise') : t('Nutzungs- und Lizenzbedingungen bestätigen')}</h1>
          <p className="text-sm text-slate-600">
            {LIZENZ_LINK
              ? t('Version {version} · Lizenz: {lizenz}. Bitte nehmen Sie die Hinweise als Administrator einmal je Version zur Kenntnis. Bis dahin ist die App für Prüfer und Planer angehalten.', { version: __APP_VERSION__, lizenz: LIZENZ_NAME })
              : t('Version {version} · Stand der Bedingungen: {stand}. Bitte bestätigen Sie die Bedingungen als Administrator für alle Benutzer. Bis dahin ist die App für Prüfer und Planer angehalten.', { version: __APP_VERSION__, stand: LIZENZBEDINGUNGEN_STAND })}
          </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-slate-200 p-4 text-sm" tabIndex={0} role="region"
          aria-label={LIZENZ_LINK ? t('Lizenz und Nutzungshinweise') : t('Text der Nutzungs- und Lizenzbedingungen')}>
          {LIZENZ_LINK ? <FreieFassung /> : <RechtstextInhalt text={LIZENZBEDINGUNGEN} />}
        </div>
        <label className="flex items-start gap-2 text-sm font-normal text-slate-800">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={gelesen} onChange={(e) => setGelesen(e.target.checked)} />
          {LIZENZ_LINK ? t('Ich habe die Hinweise zur Kenntnis genommen.') : t('Ich habe die Nutzungs- und Lizenzbedingungen gelesen und akzeptiere sie.')}
        </label>
        {fehler && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{t('Die Bestätigung konnte nicht gespeichert werden: {fehler}', { fehler })}</p>}
        <div className="flex flex-wrap gap-3">
          <button className="btn-primaer" disabled={!gelesen || laeuft} onClick={() => void bestaetigen()}>{t('Bestätigen und fortfahren')}</button>
          <button className="btn-sekundaer" onClick={onAbmelden}>{t('Abmelden')}</button>
        </div>
        <Entwickler className="border-t border-slate-100 pt-3" />
      </div>
    </div>
  )
}

function FreieFassung() {
  const [vorName, nachName] = t('Diese Fassung von DulyInspect ist freie Software unter der {lizenz}.').split('{lizenz}')
  return (
    <ul className="list-disc space-y-2 pl-5">
      <li>{vorName}<b>{LIZENZ_NAME}</b>{nachName} <a className="link" href={LIZENZ_LINK} target="_blank" rel="noopener noreferrer">{t('Lizenztext und Quellcode')}</a></li>
      <li>{t('Die Software wird ohne Gewährleistung bereitgestellt, soweit das Gesetz es zulässt. Einzelheiten stehen im Lizenztext.')}</li>
      <li>{t('Die Software hilft beim Dokumentieren von Prüfungen und ersetzt nicht die Sachkunde der Prüfer. Mitgelieferte Checklisten sind unverbindliche Vorlagen.')}</li>
      <li>{t('Diese Kenntnisnahme fügt der Lizenz keine Pflichten hinzu. Um die Software auszuführen, müssen Sie der Lizenz nicht zustimmen.')}</li>
    </ul>
  )
}

/** Prüfer und Planer: warten, bis ein Admin bestätigt hat. */
function Warten({ onPruefen, onAbmelden }: { onPruefen: () => Promise<void>; onAbmelden: () => void }) {
  const [laeuft, setLaeuft] = useState(false)
  return (
    <div className="flex min-h-dvh items-center justify-center p-4" data-lizenz-offen>
      <div className="karte w-full max-w-md space-y-4 p-6 text-center">
        <Logo className="mx-auto max-h-24 w-full max-w-64 object-contain" />
        <h1 className="text-xl font-semibold">{t('Bestätigung durch den Administrator steht aus')}</h1>
        <p className="text-slate-600">
          {LIZENZ_LINK
            ? t('Die App wurde aktualisiert (Version {version}). Ein Administrator muss sich anmelden und die Hinweise zur Lizenz zur Kenntnis nehmen. Danach geht es hier von selbst weiter.', { version: __APP_VERSION__ })
            : t('Die App wurde aktualisiert (Version {version}). Ein Administrator muss sich anmelden und die Nutzungs- und Lizenzbedingungen bestätigen. Danach geht es hier von selbst weiter.', { version: __APP_VERSION__ })}
        </p>
        <p className="text-sm text-slate-500">{t('Laufende Prüfungen und noch nicht übertragene Eingaben auf diesem Gerät bleiben erhalten. Bitte nicht abmelden, solange noch Eingaben zu übertragen sind.')}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <button className="btn-primaer" disabled={laeuft} onClick={() => { setLaeuft(true); void onPruefen().finally(() => setLaeuft(false)) }}>{t('Erneut prüfen')}</button>
          <button className="btn-sekundaer" onClick={onAbmelden}>{t('Abmelden')}</button>
        </div>
      </div>
    </div>
  )
}
