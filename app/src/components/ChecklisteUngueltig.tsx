import { useEffect, useState } from 'react'
import { demoSperreAktiv } from '../lib/demo'
import { verwendungLaden, versionFuerUngueltigErklaeren, type Verwendung } from '../lib/checklisteStatus'
import { tb } from '../lib/begriffe'
import { t } from '../lib/sprache'
import { fehlertext } from '../lib/supabase'
import { Dialog, Fehler, Laden } from './ui'

export interface UngueltigZiel { id: string; name: string; version: { id: string; version: number } }

/** Freigegebene Checkliste für ungültig erklären: zeigt, was davon betroffen ist, und verlangt einen Grund. */
export function ChecklisteUngueltig({ ziel, onSchliessen, onFertig }: {
  ziel: UngueltigZiel | null
  onSchliessen: () => void
  onFertig: () => void
}) {
  return (
    <Dialog offen={ziel !== null} titel={t('Checkliste für ungültig erklären')} onSchliessen={onSchliessen}>
      {ziel && <Inhalt key={ziel.version.id} ziel={ziel} onSchliessen={onSchliessen} onFertig={onFertig} />}
    </Dialog>
  )
}

function Inhalt({ ziel, onSchliessen, onFertig }: { ziel: UngueltigZiel; onSchliessen: () => void; onFertig: () => void }) {
  const [verwendung, setVerwendung] = useState<Verwendung | null>(null)
  const [grund, setGrund] = useState('')
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    let aktiv = true
    verwendungLaden(ziel.id, ziel.version.id).then((v) => { if (aktiv) setVerwendung(v) }).catch((e) => { if (aktiv) setFehler(fehlertext(e)) })
    return () => { aktiv = false }
  }, [ziel.id, ziel.version.id])

  const speichern = async () => {
    setLaeuft(true)
    setFehler('')
    try {
      await versionFuerUngueltigErklaeren(ziel.id, ziel.version.id, grund.trim())
      onFertig()
    } catch (e) {
      setFehler(fehlertext(e))
      setLaeuft(false)
    }
  }

  return (
    <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); void speichern() }}>
      <p className="text-base font-medium">{t('„{name}“, Version {version}', { name: ziel.name, version: ziel.version.version })}</p>
      <p>{t('Mit dieser Checkliste beginnen dann keine neuen Prüfungen mehr. Das lässt sich nicht zurücknehmen: Erst eine neue, freigegebene Version macht sie wieder verwendbar.')}</p>
      {verwendung ? (
        <ul className="list-disc space-y-1 pl-5" data-betroffen>
          {verwendung.zugeordnet.length === 0
            ? <li>{tb('Sie ist derzeit keinem Türtyp zugeordnet.')}</li>
            : <li>{t('Betroffen: {liste}', { liste: verwendung.zugeordnet.join(', ') })}</li>}
          {verwendung.mitAbgefragt.length > 0 && <li>{t('Auch gesperrt, weil sie die Punkte mit abfragen: {liste}', { liste: verwendung.mitAbgefragt.join(', ') })}</li>}
          {verwendung.laufend > 0 && <li>{t('{n} laufende Prüfung(en) können noch fertig werden.', { n: verwendung.laufend })}</li>}
          <li>{t('Fälligkeiten laufen weiter. Abgeschlossene Prüfungen und Protokolle bleiben unverändert.')}</li>
        </ul>
      ) : !fehler && <Laden />}
      <label className="block font-medium">{t('Grund')} <span className="text-red-600">*</span>
        <textarea rows={3} required autoFocus maxLength={500} value={grund} onChange={(e) => setGrund(e.target.value)}
          placeholder={t('z. B. Grenzwert der Schließkraft falsch angegeben')} />
      </label>
      <p className="text-xs text-slate-500">{t('Den Grund sehen auch die Prüfer, wenn sie eine Prüfung beginnen wollen. Er steht mit Ihrem Namen und der Uhrzeit im Log.')}</p>
      {demoSperreAktiv() && <p className="text-amber-900">{t('Demomodus: wird nur simuliert und nicht gespeichert.')}</p>}
      <Fehler text={fehler} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-sekundaer" onClick={onSchliessen}>{t('Abbrechen')}</button>
        <button type="submit" className="btn-gefahr" disabled={laeuft || !grund.trim()}>{t('Für ungültig erklären')}</button>
      </div>
    </form>
  )
}
