import { checklisteLoeschen, verwendungLaden } from '../lib/checklisteStatus'
import { demoSperreAktiv } from '../lib/demo'
import { SIMULATION_TEXT } from '../lib/demoCheckliste'
import { t, tMeldung } from '../lib/sprache'
import { bestaetigen, hinweisen } from './Bestaetigung'

/** Nie freigegebene Checkliste nach Rückfrage löschen. Ergebnis: ob gelöscht wurde. Wirft den Fehler der Datenbank. */
export async function checklisteLoeschenNachRueckfrage(c: { id: string; name: string }): Promise<boolean> {
  const { zugeordnet } = await verwendungLaden(c.id)
  const text = t('Checkliste „{name}“ endgültig löschen?\n\nSie war noch nie freigegeben. Das Löschen lässt sich nicht rückgängig machen.', { name: c.name })
    + (zugeordnet.length ? '\n\n' + t('Sie ist zugeordnet zu: {liste}. Die Zuordnung wird dabei gelöst.', { liste: zugeordnet.join(', ') }) : '')
  if (!await bestaetigen(text, { ok: t('Löschen'), gefahr: true })) return false
  await checklisteLoeschen(c.id)
  if (demoSperreAktiv()) await hinweisen(tMeldung(SIMULATION_TEXT))
  return true
}
