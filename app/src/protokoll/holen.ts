// Gespeichertes Protokoll auf Echtheit prüfen (ohne pdfmake und Gerätespeicher, auch für die Dateiablage der Anlagen).
import { loggen } from '../lib/log'
import { t } from '../lib/sprache'
import { istVerschluesselterPfad } from '../lib/verschluesselung'

export async function sha256(b: Blob): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer())
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/**
 * Bei verschlüsselten Protokollen muss der Inhalt zur gespeicherten Prüfsumme passen (sha256 der unverschlüsselten PDF,
 * unveränderlich in der Datenbank): Den Dateipfad kann ein Admin beim Umschlüsseln umsetzen, und den Inhalt prüft der Server
 * nicht – ein ausgetauschtes PDF gilt so als „nicht lesbar“. Lädt den Inhalt nur, wenn er zu prüfen ist.
 */
export async function protokollPruefen(p: { id: string; storage_pfad: string; sha256?: string | null }, inhalt: () => Promise<Blob>): Promise<void> {
  if (!istVerschluesselterPfad(p.storage_pfad) || !p.sha256) return
  if (await sha256(await inhalt()) === p.sha256) return
  void loggen('Protokoll nicht lesbar', `Protokoll ${p.id}: Inhalt passt nicht zur gespeicherten Prüfsumme`)
  throw new Error(t('Prüfsumme des Protokolls passt nicht'))
}
