// Nach der Ersteinrichtung und nach jedem Update (neue App-Version) bestätigt ein Admin die Nutzungs- und Lizenzbedingungen für die
// ganze Instanz. Der Nachweis (Person, Zeitpunkt, Version, Stand) liegt in der Datenbank (lizenz_akzeptanz); nur ein Admin kann ihn
// anlegen (lizenz_akzeptieren). Das Gerät merkt sich die bestätigte Version und fragt danach nicht mehr nach.
import { LIZENZ_LINK, LIZENZ_NAME } from './entwickler'
import { LIZENZBEDINGUNGEN_STAND } from './lizenzbedingungen'
import { fehlertext, supabase } from './supabase'

const SCHLUESSEL = 'tuerpruefung:lizenz-freigabe'
/** Länger wird vor Ort bei schlechtem Netz nicht gewartet, dann gilt das Gerät als offline. */
const WARTEN_MS = 8000

function merken() {
  try { localStorage.setItem(SCHLUESSEL, __APP_VERSION__) } catch { /* Speicher gesperrt: beim nächsten Start erneut fragen */ }
}

export function freigabeGemerkt(): boolean {
  try { return localStorage.getItem(SCHLUESSEL) === __APP_VERSION__ } catch { return false }
}

/**
 * Ist diese App-Version bestätigt? Nur ein klares Nein der Datenbank hält die App an. Ohne Verbindung (Prüfung vor Ort), bei einer
 * Störung oder solange die Datenbank die Funktion noch nicht hat (Update steht aus, siehe SchemaPruefung) wird weitergearbeitet.
 */
export async function freigabePruefen(): Promise<boolean> {
  if (freigabeGemerkt()) return true
  if (!navigator.onLine) return true
  const { data, error } = await supabase.rpc('lizenz_freigabe', { p_version: __APP_VERSION__ }).abortSignal(AbortSignal.timeout(WARTEN_MS))
  if (error || data !== false) {
    if (!error && data) merken()
    return true
  }
  return false
}

/** Als Admin bestätigen. Liefert eine Fehlermeldung oder '' – erst mit dem Nachweis in der Datenbank gilt die Bestätigung. */
export async function freigeben(): Promise<string> {
  // Freie Fassung: zur Kenntnis genommen wird die Lizenz im Repository, nicht die Bedingungen des Entwicklers
  const { error } = await supabase.rpc('lizenz_akzeptieren', { p_version: __APP_VERSION__, p_stand: LIZENZ_LINK ? LIZENZ_NAME : LIZENZBEDINGUNGEN_STAND })
  if (error) return fehlertext(error)
  merken()
  return ''
}
