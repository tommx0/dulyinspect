import { fehlertext } from './supabase'
import { t, tMeldung } from './sprache'

/**
 * Fehlertext eines Aufrufs supabase.functions.invoke(). Meldungen der Funktion selbst ({ fehler }) werden übersetzt. Antwortet statt
 * der Funktion der Server davor (Funktion startet nicht, fehlt oder läuft nicht), gibt es keinen Text dazu, nur die technische
 * Meldung „Edge Function returned a non-2xx status code“: dann sagen, was los ist und wo es weitergeht.
 */
export async function funktionsfehler(error: unknown, funktion: string): Promise<string> {
  const e = error as { name?: string; context?: Response }
  try {
    const j = await e.context?.json()
    if (j?.fehler) return tMeldung(String(j.fehler))
  } catch { /* keine JSON-Antwort */ }
  if (e.name === 'FunctionsFetchError') return t('Der Server ist nicht erreichbar. Bitte die Verbindung prüfen.')
  const status = e.context?.status
  if (status === 404) return t('Die Serverfunktion „{funktion}“ ist auf diesem Server noch nicht eingerichtet.', { funktion })
  if (status) {
    return t('Die Serverfunktion „{funktion}“ antwortet nicht (HTTP {status}). Bitte später erneut versuchen; bleibt der Fehler, hilft das Protokoll des Servers (Container-Log) weiter.', { funktion, status })
  }
  return fehlertext(error)
}
