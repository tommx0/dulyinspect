// Dateiablage je Anlage (Dokumentation, Parameterdateien der Programmiersoftware …): Regeln für Namen und Dateitypen, Ordnerbaum,
// Hochladen, Papierkorb. Tabellen anlage_ordner, anlage_datei, anlage_datei_version (Migration 20261221100000), Bucket
// „anlagendateien“: <kunde>/<objekt>/<anlage>/<fassung>.<endung> mit Kennungen statt Namen. Nur mit Netz, nichts liegt auf dem Gerät.
import { unzipSync } from 'fflate'
import { entschluesselt } from './entschluesselt'
import { demoSperreAktiv } from './demo'
import { protokollPruefen } from '../protokoll/holen'
import { seitenweise } from './seitenweise'
import { t } from './sprache'
import { supabase, type Zeile } from './supabase'
import { holenOhneSpeicher, hochladen, pfadBasis, verschluesseln } from './verschluesselung'

export const BUCKET = 'anlagendateien'
/** Grenze des Buckets (50 MB), abzüglich des Kopfs verschlüsselter Dateien */
export const MAX_BYTES = 50 * 1024 * 1024 - 1024
/** So lange bleibt Gelöschtes im Papierkorb (anlage_dateien_endgueltig in der Datenbank) */
export const PAPIERKORB_TAGE = 30

/** Ausführbare Dateien und Skripte, wie datei_endung_gesperrt() in der Migration (Test vergleicht beide) */
export const GESPERRTE_ENDUNGEN = [
  'exe', 'com', 'scr', 'pif', 'cpl', 'msi', 'msp', 'msix', 'appx', 'dll', 'ocx', 'sys', 'drv', 'bat', 'cmd', 'ps1', 'psm1',
  'vb', 'vbs', 'vbe', 'js', 'jse', 'mjs', 'ws', 'wsf', 'wsh', 'hta', 'jar', 'reg', 'lnk', 'url', 'inf', 'gadget', 'application',
  'sh', 'bash', 'zsh', 'command', 'csh', 'ksh', 'run', 'elf', 'so', 'dylib', 'dmg', 'pkg', 'deb', 'rpm', 'apk',
  'aab', 'ipa', 'appimage', 'py', 'pyc', 'pyw', 'pl', 'rb', 'php']

export type Ordner = Zeile<'anlage_ordner'>
export type Fassung = Pick<Zeile<'anlage_datei_version'>, 'id' | 'nummer' | 'pfad' | 'erstellt_am'> & {
  /** fehlt bei Prüfberichten */
  groesse?: number
  /** Prüfbericht: Revision und Prüfsumme; die Datei liegt im Bucket „protokolle“ */
  bericht?: { revision: number; sha256: string }
}
export type Datei = Zeile<'anlage_datei'> & { fassungen: Fassung[]; /** Prüfbericht: Prüfart */ pruefart?: string }

// ---------------------------------------------------------------------------
// Namen und Dateitypen
// ---------------------------------------------------------------------------
export function endung(name: string): string {
  return /[^.]\.([^.]+)$/.exec(name.trim())?.[1]?.toLowerCase() ?? ''
}

const istGesperrt = (name: string) => GESPERRTE_ENDUNGEN.includes(endung(name))

// Zeichen, die Windows in Dateinamen nicht erlaubt, und Steuerzeichen (auch die, die Text rückwärts anzeigen: „gpj.exe“ als „exe.jpg“)
// eslint-disable-next-line no-control-regex
const UNZULAESSIG = /[\\/:*?"<>|\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/

/** Fehlertext zu einem eingegebenen Namen, sonst leer. */
export function namensFehler(name: string, art: 'ordner' | 'datei'): string {
  const n = name.trim()
  if (!n) return t('Bitte einen Namen eingeben.')
  if (n.length > 150) return t('Der Name darf höchstens 150 Zeichen lang sein.')
  if (UNZULAESSIG.test(n)) return t('Diese Zeichen sind nicht erlaubt: {zeichen}', { zeichen: '\\ / : * ? " < > |' })
  if (/\.$/.test(n)) return t('Der Name darf nicht mit einem Punkt enden.')
  if (art === 'datei' && istGesperrt(n)) return t('Ausführbare Dateien (.{endung}) sind nicht erlaubt.', { endung: endung(n) })
  return ''
}

/** Name einer hochgeladenen Datei: unzulässige Zeichen ersetzen, auf 150 Zeichen kürzen, Endung behalten. */
export function nameBereinigen(name: string): string {
  const n = name.normalize('NFC').split('').map((z) => (UNZULAESSIG.test(z) ? '_' : z)).join('').trim().replace(/\.+$/, '')
  if (n.length <= 150) return n || t('Datei')
  const e = endung(n)
  return e && e.length < 20 ? `${n.slice(0, 149 - e.length)}.${e}` : n.slice(0, 150)
}

/** Programm am Inhalt erkennen, auch unter falscher Endung: Windows (MZ), Linux (ELF), macOS (Mach-O), Java-Klasse, Skript (#!). */
export function istProgramm(b: Uint8Array): boolean {
  const [a = 0, c = 0, d = 0, e = 0] = b
  if (a === 0x4d && c === 0x5a) return b.subarray(2, 64).includes(0) // „MZ“ am Anfang eines Textes ist kein Programm
  if (a === 0x23 && c === 0x21) return true
  const wort = ((a << 24) | (c << 16) | (d << 8) | e) >>> 0
  return [0x7f454c46, 0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe].includes(wort)
}

/** Erste ausführbare Datei in einem ZIP-Archiv (nur das Inhaltsverzeichnis, ohne zu entpacken), sonst leer. */
export function programmImZip(b: Uint8Array): string {
  let gefunden = ''
  try {
    unzipSync(b, { filter: (f) => { if (!gefunden && istGesperrt(f.name)) gefunden = f.name; return false } })
  } catch { /* kein lesbares ZIP: als Datei ablegen, ausführen lässt es sich nicht */ }
  return gefunden
}

/** Darf die Datei hochgeladen werden? Fehlertext, sonst leer. */
export async function dateiFehler(datei: File): Promise<string> {
  if (istGesperrt(datei.name)) return t('Ausführbare Dateien (.{endung}) sind nicht erlaubt.', { endung: endung(datei.name) })
  if (datei.size > MAX_BYTES) return t('Die Datei ist größer als 50 MB.')
  if (istProgramm(new Uint8Array(await datei.slice(0, 64).arrayBuffer()))) return t('Die Datei ist ein ausführbares Programm und nicht erlaubt.')
  if (endung(datei.name) === 'zip') {
    const programm = programmImZip(new Uint8Array(await datei.arrayBuffer()))
    if (programm) return t('Das ZIP-Archiv enthält eine ausführbare Datei: {name}', { name: programm })
  }
  return ''
}

const BILDER: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' }

/** Was sich in der App ansehen lässt */
export function vorschauArt(name: string): 'pdf' | 'bild' | null {
  const e = endung(name)
  return e === 'pdf' ? 'pdf' : BILDER[e] ? 'bild' : null
}

export function groesseText(bytes: number, sprache: string): string {
  const [wert, einheit] = bytes < 1024 ? [bytes, 'B'] : bytes < 1024 * 1024 ? [bytes / 1024, 'KB'] : [bytes / 1024 / 1024, 'MB']
  return `${wert.toLocaleString(sprache, { maximumFractionDigits: einheit === 'MB' ? 1 : 0 })} ${einheit}`
}

// ---------------------------------------------------------------------------
// Ordnerbaum
// ---------------------------------------------------------------------------
const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const nachName = <T extends { name: string }>(l: T[]) => l.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true, sensitivity: 'base' }))

/**
 * Fester Ordner mit den Prüfberichten der Anlage. Er steht nicht in der Datenbank: Die Berichte bleiben unveränderlich bei ihrer
 * Prüfung (Tabelle protokoll) und werden hier nur gezeigt, jede Revision als Fassung.
 */
export const BERICHTE = 'pruefberichte'

/** Gehört zu den Prüfberichten: nicht umbenennen, verschieben, löschen oder hineinlegen */
export function istFest(x: Ordner | Datei | string | null): boolean {
  return x === BERICHTE || (!!x && typeof x === 'object' && (x.id === BERICHTE || ('ordner_id' in x && x.ordner_id === BERICHTE)))
}

export interface Protokoll {
  id: string; revision: number; storage_pfad: string; sha256: string; erzeugt_am: string
  anlagenpruefung: { id: string; anlage_id: string; beendet_am: string | null; pruefdatum: string | null; pruefart: { name: string } | null } | null
}
const PROTOKOLL_SPALTEN = 'id, revision, storage_pfad, sha256, erzeugt_am, '
  + 'anlagenpruefung!inner(id, anlage_id, beendet_am, pruefdatum, pruefart(name), anlage!inner(id, objekt_id, objekt!inner(id, endkunde_id)))'

/** Gespeicherte Protokolle (eine Zeile je Prüfung und Revision) einer Anlage, eines Objekts oder eines Kunden */
export function protokolleLaden(spalte: string, id: string): Promise<Protokoll[]> {
  return seitenweise<Protokoll>((von, bis) => supabase.from('protokoll').select(PROTOKOLL_SPALTEN)
    .eq(`anlagenpruefung.anlage.${spalte}`, id).order('id').range(von, bis))
}

/** Ordner „Prüfberichte“ und seine Dateien je Anlage; ohne Protokolle leer */
export function berichte(protokolle: Protokoll[]): { ordner: Ordner[]; dateien: Datei[] } {
  const dateien = new Map<string, Datei>()
  const ordner = new Map<string, Ordner>()
  for (const p of protokolle) {
    const ap = p.anlagenpruefung
    if (!ap) continue
    const leer = { anlage_id: ap.anlage_id, erstellt_von: null, geloescht_am: null, geloescht_von: null }
    if (!ordner.has(ap.anlage_id)) ordner.set(ap.anlage_id, { ...leer, id: BERICHTE, eltern_id: null, name: t('Prüfberichte'), erstellt_am: p.erzeugt_am, geaendert_am: p.erzeugt_am })
    const d = dateien.get(ap.id) ?? { ...leer, id: ap.id, ordner_id: BERICHTE, name: '', erstellt_am: p.erzeugt_am, geaendert_am: p.erzeugt_am, fassungen: [], pruefart: ap.pruefart?.name }
    d.fassungen.push({ id: p.id, nummer: p.revision + 1, pfad: p.storage_pfad, erstellt_am: p.erzeugt_am, bericht: { revision: p.revision, sha256: p.sha256 } })
    dateien.set(ap.id, d)
    // „2026-12-21 Pruefprotokoll_2026-0042_FT-00001.pdf“: das Datum vorn sortiert, die Revision steht bei den Fassungen
    const tag = ap.pruefdatum ?? new Date(ap.beendet_am ?? p.erzeugt_am).toLocaleDateString('sv')
    d.name = `${tag.slice(0, 10)} ${pfadBasis(p.storage_pfad).split('/').at(-1)!.replace(/_Rev\d+(?=_)/, '')}`
  }
  return { ordner: [...ordner.values()], dateien: [...dateien.values()] }
}

export class Ablage {
  private je: Map<string, Ordner>
  ordner: Ordner[]
  dateien: Datei[]
  constructor(ordner: Ordner[], dateien: Datei[]) {
    this.ordner = ordner
    this.dateien = dateien
    this.je = new Map(ordner.map((o) => [o.id, o]))
  }

  /** Ordner von der obersten Ebene bis `id`; ein Kreis (dürfte es nicht geben) bricht ab. */
  weg(id: string | null): Ordner[] {
    const weg: Ordner[] = []
    for (let o = id ? this.je.get(id) : undefined; o && !weg.includes(o); o = o.eltern_id ? this.je.get(o.eltern_id) : undefined) weg.unshift(o)
    return weg
  }

  /** Liegt der Ordner oder einer darüber im Papierkorb? Ein für den Benutzer unsichtbarer Ordner zählt als gelöscht. */
  geloescht(id: string | null): boolean {
    if (!id) return false
    const weg = this.weg(id)
    return !weg.length || !!weg[0].eltern_id || weg.some((o) => o.geloescht_am)
  }

  unterordner(id: string | null): Ordner[] {
    return nachName(this.ordner.filter((o) => (o.eltern_id ?? null) === id && !this.geloescht(o.id)))
  }

  dateienIn(id: string | null): Datei[] {
    if (this.geloescht(id)) return []
    const l = nachName(this.dateien.filter((d) => (d.ordner_id ?? null) === id && !d.geloescht_am))
    return id === BERICHTE ? l.reverse() : l  // neueste Prüfung zuerst
  }

  /** Alle Dateien und Unterordner darin, auch tiefer liegende (ohne schon Gelöschtes) */
  inhalt(id: string): { ordner: number; dateien: number } {
    const kinder = this.unterordner(id)
    return kinder.reduce((s, o) => { const k = this.inhalt(o.id); return { ordner: s.ordner + 1 + k.ordner, dateien: s.dateien + k.dateien } },
      { ordner: 0, dateien: this.dateienIn(id).length })
  }

  /** Papierkorb: einzeln Gelöschtes; was nur mit seinem Ordner gelöscht wurde, steckt in diesem Ordner */
  papierkorb(): { ordner: Ordner[]; dateien: Datei[] } {
    return { ordner: nachName(this.ordner.filter((o) => o.geloescht_am && !this.geloescht(o.eltern_id))), dateien: nachName(this.dateien.filter((d) => d.geloescht_am && !this.geloescht(d.ordner_id))) }
  }

  belegt(ziel: string | null, name: string, ausser?: string): boolean {
    return [...this.unterordner(ziel), ...this.dateienIn(ziel)].some((x) => x.id !== ausser && gleich(x.name, name))
  }

  /** „Plan.pdf“ → „Plan (2).pdf“, wenn es den Namen im Ziel schon gibt */
  freierName(ziel: string | null, name: string, ausser?: string): string {
    if (!this.belegt(ziel, name, ausser)) return name
    const e = endung(name)
    const stamm = e ? name.slice(0, -(e.length + 1)) : name
    for (let n = 2; ; n++) {
      const neu = `${stamm} (${n})${e ? name.slice(stamm.length) : ''}`
      if (!this.belegt(ziel, neu, ausser)) return neu
    }
  }

  /** Fehlertext, wenn sich `x` nicht nach `ziel` verschieben lässt */
  verschiebenFehler(x: Ordner | Datei, ziel: string | null): string {
    if (istFest(x) || istFest(ziel)) return t('Prüfberichte legt die App selbst ab.')
    if (!istDatei(x) && this.weg(ziel).some((o) => o.id === x.id)) return t('Ein Ordner lässt sich nicht in sich selbst verschieben.')
    if (this.belegt(ziel, x.name, x.id)) return t('„{name}“ gibt es im Zielordner schon.', { name: x.name })
    return ''
  }
}

export function istDatei(x: Ordner | Datei): x is Datei {
  return 'fassungen' in x
}

export function aktuelle(d: Datei): Fassung | undefined {
  return d.fassungen.reduce<Fassung | undefined>((a, f) => (!a || f.nummer > a.nummer ? f : a), undefined)
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------
export async function ablageLaden(anlageId: string): Promise<Ablage> {
  const [ordner, dateien, protokolle] = await Promise.all([
    seitenweise<Ordner>((von, bis) => entschluesselt('anlage_ordner', supabase.from('anlage_ordner').select('*').eq('anlage_id', anlageId).order('id').range(von, bis))),
    seitenweise<Datei>((von, bis) => entschluesselt('anlage_datei', supabase.from('anlage_datei').select('*, fassungen:anlage_datei_version(*)').eq('anlage_id', anlageId).order('id').range(von, bis))),
    protokolleLaden('id', anlageId),
  ])
  const b = berichte(protokolle)
  return new Ablage([...ordner, ...b.ordner], [...dateien, ...b.dateien])
}

export interface AnlageOrt { anlageId: string; objektId: string; kundeId: string }

/**
 * Datei verschlüsselt hochladen und eintragen. Gibt es im Ordner schon eine gleichen Namens, wird es deren nächste Fassung.
 * Liefert die Nummer der Fassung. Wirft bei Fehlern.
 */
export async function dateiHochladen(ort: AnlageOrt, ablage: Ablage, ordnerId: string | null, datei: File): Promise<number> {
  const name = nameBereinigen(datei.name)
  if (ablage.unterordner(ordnerId).some((o) => gleich(o.name, name))) throw new Error(t('„{name}“ gibt es hier schon als Ordner.', { name }))
  const vorhanden = ablage.dateienIn(ordnerId).find((d) => gleich(d.name, name))
  const id = vorhanden?.id ?? crypto.randomUUID()
  // Die Endung steht lesbar im Speicherort, damit der Server Programme abweisen kann; „.enc“ kennzeichnet verschlüsselte Dateien
  const e = endung(name)
  const zusatz = /^[a-z0-9]{1,12}$/.test(e) && e !== 'enc' ? `.${e}` : ''
  const pfad = await hochladen(BUCKET, `${ort.kundeId}/${ort.objektId}/${ort.anlageId}/${crypto.randomUUID()}${zusatz}`,
    new Blob([datei], { type: 'application/octet-stream' }))
  const geheim = await verschluesseln('anlage_datei', { id, name: vorhanden?.name ?? name })
  const { data, error } = await supabase.rpc('anlage_datei_ablegen', {
    p_datei_id: id, p_anlage_id: ort.anlageId, p_ordner_id: ordnerId as string, p_name: geheim.name, p_pfad: pfad, p_groesse: datei.size,
  })
  if (error) {
    await supabase.storage.from(BUCKET).remove([pfad]).catch(() => undefined)
    throw error
  }
  return data
}

export async function ordnerAnlegen(anlageId: string, elternId: string | null, name: string): Promise<string> {
  const zeile = await verschluesseln('anlage_ordner', { id: crypto.randomUUID() as string, anlage_id: anlageId, eltern_id: elternId, name: name.trim() })
  const { error } = await supabase.from('anlage_ordner').insert(zeile)
  if (error) throw error
  return zeile.id
}

/**
 * Export (Baumdiagramm, Elementliste) im Ordner „Exporte“ ablegen; ein weiterer gleichen Namens wird die nächste Fassung.
 * Liefert den Ordner. Der Ordner heißt je nach Sprache der App anders, gesucht wird unter beiden Namen.
 */
export async function exportAblegen(anlageId: string, datei: File): Promise<string> {
  const { data, error } = await supabase.from('anlage').select('objekt_id, objekt(endkunde_id)').eq('id', anlageId).single()
  if (error) throw error
  let ablage = await ablageLaden(anlageId)
  const finden = () => ablage.unterordner(null).find((o) => ['Exporte', 'Exports'].some((n) => gleich(n, o.name)))?.id
  let ordner = finden()
  if (!ordner) {
    ordner = await ordnerAnlegen(anlageId, null, t('Exporte'))
    ablage = await ablageLaden(anlageId)
  }
  await dateiHochladen({ anlageId, objektId: data.objekt_id, kundeId: data.objekt!.endkunde_id }, ablage, ordner, datei)
  return ordner
}

/** Umbenennen, verschieben, in den Papierkorb legen oder zurückholen */
export async function eintragAendern(x: Ordner | Datei, was: { name?: string; ziel?: string | null; geloescht?: boolean }): Promise<void> {
  const zeit = was.geloescht === undefined ? {} : { geloescht_am: was.geloescht ? new Date().toISOString() : null }
  const datei = istDatei(x)
  const name = was.name === undefined ? {} : { name: (await verschluesseln(datei ? 'anlage_datei' : 'anlage_ordner', { id: x.id, name: was.name.trim() })).name }
  const { data, error } = datei
    ? await supabase.from('anlage_datei').update({ ...zeit, ...name, ...(was.ziel === undefined ? {} : { ordner_id: was.ziel }) }).eq('id', x.id).select('id')
    : await supabase.from('anlage_ordner').update({ ...zeit, ...name, ...(was.ziel === undefined ? {} : { eltern_id: was.ziel }) }).eq('id', x.id).select('id')
  if (error) throw error
  if (!data.length) throw new Error(t('„{name}“ gibt es nicht mehr. Bitte die Seite neu laden.', { name: x.name }))
}

/** Aus dem Papierkorb an die alte Stelle zurück; ist der Name dort inzwischen vergeben, mit angehängter Nummer */
export async function wiederherstellen(ablage: Ablage, x: Ordner | Datei): Promise<void> {
  const ziel = istDatei(x) ? x.ordner_id : x.eltern_id
  const name = ablage.freierName(ziel, x.name, x.id)
  await eintragAendern(x, { geloescht: false, ...(name === x.name ? {} : { name }) })
}

/** Aus dem Papierkorb endgültig löschen; entfernt dabei auch alles, was dort länger als 30 Tage liegt. */
export async function endgueltigLoeschen(auswahl: (Ordner | Datei)[] = []): Promise<void> {
  if (demoSperreAktiv()) return
  const { data, error } = await supabase.rpc('anlage_dateien_endgueltig', {
    p_ordner: auswahl.filter((x) => !istDatei(x)).map((x) => x.id), p_dateien: auswahl.filter(istDatei).map((x) => x.id),
  })
  if (error) throw error
  // Bleibt hier etwas liegen (Verbindung weg), meldet der nächste Aufruf es wieder
  for (let i = 0; i < data.length; i += 100) {
    const { error: e } = await supabase.storage.from(BUCKET).remove(data.slice(i, i + 100))
    if (e) throw e
  }
}

/** Inhalt einer Fassung holen und entschlüsseln; Bilder und PDFs mit ihrem Typ, alles andere ohne (öffnet sich nie im Browser) */
export async function inhaltHolen(name: string, f: Fassung): Promise<Blob> {
  const blob = await holenOhneSpeicher(f.bericht ? 'protokolle' : BUCKET, f.pfad)
  if (f.bericht) await protokollPruefen({ id: f.id, storage_pfad: f.pfad, sha256: f.bericht.sha256 }, async () => blob)
  const e = endung(name)
  return new Blob([blob], { type: e === 'pdf' ? 'application/pdf' : BILDER[e] ?? 'application/octet-stream' })
}
