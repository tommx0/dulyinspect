// Antwort auf eine Arbeitsanweisung (Liste und Protokollblatt): erledigt ohne/mit Mängeln, Ergebnis als Freitext und bei
// Mängeln die Stufe. Der Mangel entsteht erst mit der gewählten Stufe; seine Beschreibung ist das Ergebnis.
import { useState, type ReactNode } from 'react'
import { Auswahl } from '../../components/Auswahl'
import { STUFEN, type Punkt, type Stufe } from '../../lib/checkliste'
import type { AntwortWert } from '../../lib/pruefung'
import { t } from '../../lib/sprache'

type Status = NonNullable<AntwortWert['status']>

export function AnweisungEingabe({ punkt, antwort, hatMangel, nurLesen, onSetze, onStufe, knopf, feldKlasse }: {
  punkt: Punkt
  antwort?: { status: string | null; text: string | null }
  /** Mangel zum Punkt ist schon angelegt (Stufe gewählt, weiter geht es in der Mangelkarte) */
  hatMangel: boolean
  nurLesen: boolean
  onSetze: (w: AntwortWert) => void
  onStufe: (stufe: Stufe, w: AntwortWert) => void
  /** Antwortknopf im Aussehen der Ansicht */
  knopf: (status: Status, an: boolean, text: string, onClick: () => void) => ReactNode
  feldKlasse?: string
}) {
  const bisher = antwort?.text ?? ''
  const [text, setText] = useState(bisher)
  // Ergebnis von außen geändert (Mitprüfer, Abgleich): übernehmen
  const [gespeichert, setGespeichert] = useState(bisher)
  if (gespeichert !== bisher && antwort?.status !== 'entfaellt') { setGespeichert(bisher); setText(bisher) }

  const status = antwort?.status
  const mitMangel = status === 'nio'
  const wert = (s: Status): AntwortWert => (s === 'entfaellt' ? { status: s } : { status: s, text: text.trim() || null })
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {([['io', t('Erledigt ohne Mängel')], ['nio', t('Erledigt mit Mängeln')], ['entfaellt', t('entfällt')]] as [Status, string][])
          .map(([s, beschriftung]) => knopf(s, status === s, beschriftung, () => { if (status !== s) onSetze(wert(s)) }))}
      </div>
      {(status === 'io' || mitMangel) && (
        <label className="block text-sm font-medium">{t('Ergebnis')}{mitMangel && <span className="text-red-600"> *</span>}
          <textarea rows={2} disabled={nurLesen} value={text} className={feldKlasse}
            placeholder={mitMangel ? t('Welche Mängel wurden festgestellt?') : t('Was wurde gemacht oder festgestellt?')}
            onChange={(e) => setText(e.target.value)} onBlur={() => { if (text.trim() !== bisher.trim()) onSetze(wert(status)) }} />
        </label>
      )}
      {mitMangel && !hatMangel && !nurLesen && (
        <label className="block text-sm font-medium" data-stufe-waehlen={punkt.id}>{t('Mangelstufe')}<span className="text-red-600"> *</span>
          <Auswahl aria-label={t('Mangelstufe wählen')} value="" onChange={(e) => { if (e.target.value) onStufe(Number(e.target.value) as Stufe, wert('nio')) }}>
            <option value="">{t('– bitte wählen –')}</option>
            {([1, 2, 3] as Stufe[]).map((s) => <option key={s} value={s}>{t('Stufe {stufe} – {text}', { stufe: s, text: STUFEN[s] })}</option>)}
          </Auswahl>
        </label>
      )}
    </div>
  )
}
