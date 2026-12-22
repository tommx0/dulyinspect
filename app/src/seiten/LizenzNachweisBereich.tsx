import { Fehler } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useAbfrage } from '../lib/useAbfrage'
import { gebietsschema, t } from '../lib/sprache'

const zeit = (iso: string) => new Date(iso).toLocaleString(gebietsschema(), { dateStyle: 'medium', timeStyle: 'medium' })

/** Nachweis, welcher Admin die Bedingungen für welche App-Version wann bestätigt hat, samt früherer Zustimmungen je Benutzer (nur Admin). */
export function LizenzNachweisBereich() {
  const liste = useAbfrage(() => supabase.from('lizenz_akzeptanz').select('*').order('akzeptiert_am', { ascending: false }).limit(200))
  return (
    <section className="karte space-y-3 p-4">
      <h2 className="font-semibold">{t('Nutzungs- und Lizenzbedingungen: Bestätigungen')}</h2>
      <p className="text-sm text-slate-600">
        {t('Nach der Erstinstallation und nach jedem Update bestätigt ein Administrator einmal für alle Benutzer. Festgehalten werden Zeitpunkt, Benutzer, Version und Stand. Bis Version 2.104 hat jeder Benutzer für sich zugestimmt.')}
      </p>
      <Fehler text={liste.fehler} />
      {liste.daten && liste.daten.length === 0 && <p className="text-sm text-slate-500">{t('Noch keine Bestätigungen erfasst.')}</p>}
      {!!liste.daten?.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-600">
              <tr><th className="py-1 pr-3">{t('Datum und Uhrzeit')}</th><th className="pr-3">{t('Benutzer')}</th><th className="pr-3">{t('Gilt für')}</th><th className="pr-3">{t('Version')}</th><th>{t('Stand')}</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {liste.daten.map((z) => (
                <tr key={z.id}>
                  <td className="whitespace-nowrap py-1 pr-3">{zeit(z.akzeptiert_am)}</td>
                  <td className="pr-3">{z.benutzer_name}</td>
                  <td className="pr-3">{z.rolle === 'admin' ? t('alle Benutzer') : t('nur sich selbst')}</td>
                  <td className="pr-3">{z.version}</td>
                  <td>{z.lizenz_stand ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
