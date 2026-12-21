// Datensicherung: Backup aller Daten (+ optional Dateien) als ZIP; Restore ergänzt fehlende Datensätze.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import { supabase } from '../lib/supabase'
import { STANDARD_PRUEFART } from '../lib/anlagenarten'
import { PFAD_FELDER, WERT_FELDER, feldLesen } from '../lib/verschluesselung/felder'
import { geheimtextSchluesselId } from '../lib/verschluesselung/krypto'
import { pruefen, schluesselEntfernen, type ServerKennung } from '../lib/verschluesselung/schluessel'
import { felderUmbenennen, nameUmbenennen } from '../lib/umbenennung'
import { eigenerMandantencode, mandantencodeSetzen } from '../lib/mandantencode'
import { t } from '../lib/sprache'
import { entschluesseln } from '../lib/verschluesselung/werte'
import { schemaStandLaden } from '../lib/schemaStand'

/** Stand des Datenbankschemas, zu dem dieses Backup-Format passt (letzte Migration). */
export const SCHEMA_STAND = __SCHEMA_STAND__
export const FORMAT = 'tuerpruefung-backup'

/** Reihenfolge = Abhängigkeiten (Eltern vor Kindern). audit_log wird gesichert, aber nicht zurückgespielt. */
export const TABELLEN = ['benutzer', 'firma', 'verschluesselung', 'erscheinungsbild', 'anlagenart', 'benutzer_sachkunde', 'endkunde', 'objekt', 'checkliste', 'checkliste_version',
  'anlagentyp', 'pruefart', 'etikett', 'anlage', 'anlage_faelligkeit', 'anlage_gruppe', 'anlage_element',
  'anlage_ordner', 'anlage_datei', 'anlage_datei_version',
  'session', 'session_revision', 'session_teilnehmer', 'anlagenpruefung', 'anlagenpruefung_mitpruefer', 'anlagenpruefung_revision', 'anlagenpruefung_aenderung', 'antwort', 'mangel',
  'element_ergebnis', 'foto', 'protokoll', 'protokoll_zaehler',
  'audit_log'] as const
export type Tabelle = (typeof TABELLEN)[number]
// verschluesselung: nur Kennung und Prüfwert (nie der Schlüssel). Sie wird gesichert, beim Zurückspielen aber gesondert behandelt (restoreVoraussetzung).
const NICHT_WIEDERHERSTELLEN: Tabelle[] = ['audit_log', 'verschluesselung']

const SORTIERUNG: Partial<Record<Tabelle, string[]>> = {
  session_teilnehmer: ['session_id', 'benutzer_id'],
  session_revision: ['session_id', 'revision'],
  anlagenpruefung_mitpruefer: ['anlagenpruefung_id', 'benutzer_id'],
  anlagenpruefung_revision: ['anlagenpruefung_id', 'revision'],
  protokoll_zaehler: ['jahr'],
  anlagenart: ['schluessel'],
  benutzer_sachkunde: ['benutzer_id', 'anlagenart'],
  anlage_faelligkeit: ['anlage_id', 'pruefart_id'],
  // Getauschte Melder verweisen auf ihren Vorgänger (ersetzt_id): der ältere zuerst
  anlage_element: ['erstellt_am', 'id'],
}

type Zeile = Record<string, unknown>

export interface Backup {
  format: typeof FORMAT
  version: 1
  schema: string
  /** Stand der Datenbank, aus der das Backup stammt (fehlt in älteren Backups) */
  datenbank?: string
  erstellt_am: string
  erstellt_von: string
  anzahl: Record<string, number>
  dateien: number
  /** Geteiltes Backup: gemeinsame Kennung und Anzahl der Teile (fehlen in älteren Backups) */
  kennung?: string
  teile?: number
  /** Speicherorte der Dateien, die sich beim Erstellen nicht laden ließen */
  fehlend?: string[]
  tabellen: Record<string, Zeile[]>
}

/** Ordner nach ihrem übergeordneten: Verschobene können älter sein als der Ordner, in dem sie liegen. */
export function elternZuerst(ordner: Zeile[]): Zeile[] {
  const kinder = new Map<unknown, Zeile[]>()
  for (const o of ordner) kinder.set(o.eltern_id ?? null, [...(kinder.get(o.eltern_id ?? null) ?? []), o])
  const reihe: Zeile[] = []
  const anhaengen = (eltern: unknown) => { for (const o of kinder.get(eltern) ?? []) { reihe.push(o); anhaengen(o.id) } }
  anhaengen(null)
  return reihe
}

/** `aeltereDatenbank`: Backup vor dem Update der Datenbank – Tabellen, die erst das Update anlegt, gibt es noch nicht. */
async function alleZeilen(t: Tabelle, aeltereDatenbank: boolean): Promise<Zeile[]> {
  const ergebnis: Zeile[] = []
  const seite = 1000
  for (let von = 0; ; von += seite) {
    let q = supabase.from(t as 'anlage').select('*')
    for (const s of SORTIERUNG[t] ?? ['id']) q = q.order(s as 'id')
    const { data, error } = await q.range(von, von + seite - 1)
    if (error && aeltereDatenbank && ['PGRST205', '42P01'].includes(error.code)) return []
    if (error) throw new Error(`${t}: ${error.message}`)
    ergebnis.push(...((data ?? []) as Zeile[]))
    if (!data || data.length < seite) return t === 'anlage_ordner' ? elternZuerst(ergebnis) : ergebnis
  }
}

const BUCKETS = ['fotos', 'unterschriften', 'protokolle', 'branding', 'nachweise', 'anlagendateien'] as const
type Bucket = (typeof BUCKETS)[number]

function dateipfade(t: Record<string, Zeile[]>): { bucket: Bucket; pfad: string }[] {
  const liste = [
    ...(t.foto ?? []).map((f) => ({ bucket: 'fotos' as const, pfad: f.storage_pfad as string })),
    ...(t.erscheinungsbild ?? []).flatMap((e) => [e.logo_pfad, e.logo_pdf_pfad]).filter(Boolean).map((p) => ({ bucket: 'branding' as const, pfad: p as string })),
    ...(t.protokoll ?? []).map((p) => ({ bucket: 'protokolle' as const, pfad: p.storage_pfad as string })),
    ...(t.session ?? []).flatMap((s) => [s.unterschrift_leiter, s.unterschrift_kunde]).filter(Boolean).map((p) => ({ bucket: 'unterschriften' as const, pfad: p as string })),
    ...(t.session_teilnehmer ?? []).map((x) => x.unterschrift).filter(Boolean).map((p) => ({ bucket: 'unterschriften' as const, pfad: p as string })),
    ...(t.anlagenpruefung ?? []).flatMap((x) => [x.unterschrift, x.kunde_unterschrift]).filter(Boolean).map((p) => ({ bucket: 'unterschriften' as const, pfad: p as string })),
    ...(t.anlagenpruefung_mitpruefer ?? []).map((x) => x.unterschrift).filter(Boolean).map((p) => ({ bucket: 'unterschriften' as const, pfad: p as string })),
    ...(t.benutzer_sachkunde ?? []).map((x) => x.datei_pfad).filter(Boolean).map((p) => ({ bucket: 'nachweise' as const, pfad: p as string })),
    ...(t.anlage_datei_version ?? []).map((v) => ({ bucket: 'anlagendateien' as const, pfad: v.pfad as string })),
  ]
  const gesehen = new Set<string>()
  return liste.filter((d) => d.pfad && !gesehen.has(`${d.bucket}/${d.pfad}`) && gesehen.add(`${d.bucket}/${d.pfad}`))
}

/** Ab dieser Größe beginnt ein neues ZIP: Es entsteht im Arbeitsspeicher, und das Format endet bei 4 GB (Einlesen im Browser bei etwa 2 GB). */
export const TEIL_BYTES = 500 * 1024 * 1024
/** Nach so vielen nicht ladbaren Dateien hintereinander (Netz, Server) abbrechen, statt für jede weitere zu warten */
const ABBRUCH_NACH = 5

/** Inhalt von teil.json in jedem Teil außer dem letzten; der letzte trägt daten.json und damit alle Daten */
interface TeilKopf { format: typeof FORMAT; kennung: string; teil: number }

type SpeicherFehler = { message: string; status?: number; statusCode?: string | number }
const status = (e: SpeicherFehler) => Number(e.statusCode ?? e.status) || Number(e.status) || 0
/** Netz- und Serverfehler vergehen oft; „nicht vorhanden“ oder „keine Berechtigung“ nicht. */
export const vorruebergehend = (e: SpeicherFehler) => !/not.?(found|exist)|exists|duplicate/i.test(e.message) && (status(e) === 0 || status(e) === 429 || status(e) >= 500)

/** Bis zu drei Versuche bei vorübergehenden Fehlern. */
async function mitWiederholung<R extends { error: SpeicherFehler | null }>(f: () => Promise<R>, pause: number): Promise<R> {
  for (let versuch = 1; ; versuch++) {
    const r = await f()
    if (!r.error || versuch === 3 || !vorruebergehend(r.error)) return r
    await new Promise((weiter) => setTimeout(weiter, pause * versuch))
  }
}

const DATEIART: Record<Bucket, string> = {
  fotos: t('Foto'), unterschriften: t('Unterschrift'), protokolle: t('Prüfbericht'), branding: t('Logo'), nachweise: t('Sachkundenachweis'), anlagendateien: t('Datei'),
}

/** Fehlende Dateien so nennen, dass man sie wiederfindet: bei der Dateiablage Anlage und Dateiname, sonst Art und Speicherort. */
async function dateienBenennen(fehlend: { bucket: Bucket; pfad: string }[], tabellen: Record<string, Zeile[]>): Promise<string[]> {
  const liste: string[] = []
  for (const f of fehlend) {
    const fassung = f.bucket === 'anlagendateien' ? tabellen.anlage_datei_version.find((v) => v.pfad === f.pfad) : undefined
    const datei = fassung && tabellen.anlage_datei.find((d) => d.id === fassung.datei_id)
    if (!datei) { liste.push(`${DATEIART[f.bucket]}: ${f.pfad}`); continue }
    const anlage = tabellen.anlage.find((x) => x.id === datei.anlage_id)
    const name = await entschluesseln('anlage_datei', { id: datei.id, name: datei.name }).then((d) => String(d.name), () => f.pfad)
    liste.push(`${anlage?.kunden_bezeichnung || anlage?.etikett_id || t('Anlage')}: ${name} (${t('Fassung {n}', { n: String(fassung.nummer) })})`)
  }
  return liste
}

export interface BackupErgebnis {
  backup: Backup
  /** Dateinamen der gespeicherten ZIPs */
  namen: string[]
  /** Dateien, die sich nicht laden ließen, lesbar benannt (nur für die Anzeige: im ZIP stehen die Speicherorte) */
  fehlend: string[]
}

/**
 * Erstellt das Backup als ZIP (daten.json + dateien/<bucket>/<pfad>) und gibt es über `speichern` aus. Große Backups werden in
 * mehrere ZIPs geteilt; jedes wird ausgegeben, sobald es voll ist, damit nie mehr als eines im Arbeitsspeicher liegt. Die Daten
 * stehen im letzten: Erst dann steht fest, wie viele Teile es sind und was fehlt – und ein abgebrochenes Backup ist als solches zu erkennen.
 */
export async function backupErstellen({ praefix, mitDateien, speichern, teilBytes = TEIL_BYTES, pause = 1000 }: {
  praefix: string
  mitDateien: boolean
  speichern: (zip: Uint8Array, name: string) => void
  teilBytes?: number
  /** Wartezeit in ms vor dem zweiten Versuch einer Datei */
  pause?: number
}, fortschritt: (t: string) => void): Promise<BackupErgebnis> {
  const datenbank = (await schemaStandLaden()) ?? undefined
  const tabellen: Record<string, Zeile[]> = {}
  for (const tabelle of TABELLEN) {
    fortschritt(t('Tabelle {tabelle} …', { tabelle }))
    tabellen[tabelle] = await alleZeilen(tabelle, !!datenbank && datenbank < SCHEMA_STAND)
  }
  const { data: sitzung } = await supabase.auth.getSession()
  const kopf = { schema: SCHEMA_STAND, datenbank, erstellt_am: new Date().toISOString() }
  const kennung = crypto.randomUUID()
  const namen: string[] = []
  const ausgeben = (inhalt: Zippable, teil: number, von?: number) => {
    fortschritt(t('ZIP erstellen …'))
    const name = backupDateiname(praefix, kopf, teil === 1 && von === 1 ? undefined : { teil, von })
    speichern(zipSync(inhalt), name)
    namen.push(name)
  }
  let dateien: Zippable = {}
  let bytes = 0
  let teil = 1
  let anzahl = 0
  let inFolge = 0
  const fehlend: { bucket: Bucket; pfad: string }[] = []
  const pfade = mitDateien ? dateipfade(tabellen) : []
  for (const [i, d] of pfade.entries()) {
    fortschritt(t('Dateien {n}/{gesamt} …', { n: i + 1, gesamt: pfade.length }))
    const { data, error } = await mitWiederholung(() => supabase.storage.from(d.bucket).download(d.pfad), pause)
    if (error || !data) {
      fehlend.push(d)
      inFolge = error && vorruebergehend(error) ? inFolge + 1 : 0
      if (inFolge >= ABBRUCH_NACH) {
        throw new Error(t('Der Dateispeicher ist nicht erreichbar ({fehler}). Das Backup wurde abgebrochen und ist nicht vollständig. Bitte die Verbindung prüfen und erneut versuchen.', { fehler: error!.message }))
      }
      continue
    }
    inFolge = 0
    if (bytes && bytes + data.size > teilBytes) {
      ausgeben({ 'teil.json': strToU8(JSON.stringify({ format: FORMAT, kennung, teil } satisfies TeilKopf)), ...dateien }, teil++)
      dateien = {}
      bytes = 0
    }
    // Bilder/PDFs sind schon komprimiert → nur speichern
    dateien[`dateien/${d.bucket}/${d.pfad}`] = [new Uint8Array(await data.arrayBuffer()), { level: 0 }]
    bytes += data.size
    anzahl++
  }
  const backup: Backup = {
    format: FORMAT, version: 1, ...kopf, kennung, teile: teil,
    erstellt_von: sitzung.session?.user.email ?? '', dateien: anzahl, fehlend: fehlend.map((f) => `${f.bucket}/${f.pfad}`),
    anzahl: Object.fromEntries(Object.entries(tabellen).map(([k, v]) => [k, v.length])), tabellen,
  }
  ausgeben({
    'daten.json': [strToU8(JSON.stringify(backup)), { level: 6 }],
    ...(fehlend.length ? { 'FEHLENDE-DATEIEN.txt': strToU8(backup.fehlend!.join('\r\n')) } : {}),
    ...dateien,
  }, teil, teil)
  fortschritt('')
  return { backup, namen, fehlend: await dateienBenennen(fehlend, tabellen) }
}

/** Dateiname mit Zeitpunkt und Datenbankstand, z. B. Backup_Tuerpruefung_2026-11-03-14-05_DB-20261130090000.zip; Teile enden auf _Teil-1, der letzte auf _Teil-3-von-3 */
export function backupDateiname(praefix: string, backup: Pick<Backup, 'erstellt_am' | 'schema' | 'datenbank'>, teil?: { teil: number; von?: number }): string {
  const zusatz = teil ? `_Teil-${teil.teil}${teil.von ? `-von-${teil.von}` : ''}` : ''
  return `${praefix}_${backup.erstellt_am.slice(0, 16).replace(/[:T]/g, '-')}_DB-${backup.datenbank ?? backup.schema}${zusatz}.zip`
}

export interface GeleseneSicherung {
  backup: Backup
  dateien: { bucket: string; pfad: string; inhalt: Uint8Array }[]
  /** Weitere Teile eines geteilten Backups; gelesen wird jeder erst, wenn er an der Reihe ist */
  weitere?: Blob[]
  /** Nummern der Teile, die nicht ausgewählt wurden */
  fehlendeTeile?: number[]
}

const bytesVon = async (b: Blob) => new Uint8Array(await b.arrayBuffer())

function entpacken(zip: Uint8Array, nur?: string[]): Record<string, Uint8Array> {
  try {
    return unzipSync(zip, nur && { filter: (f) => nur.includes(f.name) })
  } catch {
    throw new Error(t('Die Datei ist kein gültiges ZIP-Archiv.'))
  }
}

/** Ausgewählte Backup-Dateien einlesen: eine einzelne oder alle Teile eines geteilten Backups, Reihenfolge egal. */
export async function backupEinlesen(auswahl: Blob[]): Promise<GeleseneSicherung> {
  if (auswahl.length === 1) {
    const inhalt = await bytesVon(auswahl[0])
    if (entpacken(inhalt, ['teil.json'])['teil.json']) {
      throw new Error(t('Das ist nur ein Teil eines Backups. Bitte alle Teile zusammen auswählen; die Daten stehen im letzten („… von …“ im Namen).'))
    }
    return mitFehlendenTeilen(backupLesen(inhalt), new Map())
  }
  const teile = new Map<number, Blob>()
  const kennungen = new Set<string | undefined>()
  let haupt: GeleseneSicherung | null = null
  for (const datei of auswahl) {
    const inhalt = await bytesVon(datei)
    const teil = entpacken(inhalt, ['teil.json'])['teil.json']
    if (teil) {
      const kopf = JSON.parse(strFromU8(teil)) as TeilKopf
      kennungen.add(kopf.kennung)
      teile.set(kopf.teil, datei)
    } else {
      if (haupt) throw new Error(t('Die ausgewählten Dateien gehören zu verschiedenen Backups. Bitte nur die Teile eines Backups auswählen.'))
      haupt = backupLesen(inhalt)
      kennungen.add(haupt.backup.kennung)
    }
  }
  if (!haupt) throw new Error(t('Der letzte Teil des Backups fehlt („… von …“ im Namen). Er enthält die Daten und wird immer gebraucht.'))
  if (kennungen.size > 1) throw new Error(t('Die ausgewählten Dateien gehören zu verschiedenen Backups. Bitte nur die Teile eines Backups auswählen.'))
  return mitFehlendenTeilen(haupt, teile)
}

function mitFehlendenTeilen(s: GeleseneSicherung, teile: Map<number, Blob>): GeleseneSicherung {
  const nummern = Array.from({ length: (s.backup.teile ?? 1) - 1 }, (_, i) => i + 1)
  return { ...s, weitere: nummern.flatMap((n) => teile.get(n) ?? []), fehlendeTeile: nummern.filter((n) => !teile.has(n)) }
}

/** ZIP mit den Daten einlesen und prüfen. */
export function backupLesen(zip: Uint8Array): GeleseneSicherung {
  const inhalt = entpacken(zip)
  if (!inhalt['daten.json']) throw new Error(t('Die ZIP-Datei enthält keine daten.json – kein Backup dieser App.'))
  const backup = JSON.parse(strFromU8(inhalt['daten.json'])) as Backup
  if (backup.format !== FORMAT) throw new Error(t('Unbekanntes Backup-Format.'))
  // Backup aus Version 1 (Türen): Tabellen- und Spaltennamen übersetzen
  if (backup.tabellen.tuer || backup.tabellen.tuertyp || backup.tabellen.tuerpruefung) {
    backup.tabellen = Object.fromEntries(Object.entries(backup.tabellen).map(([t, zeilen]) => [nameUmbenennen(t), zeilen.map(felderUmbenennen)]))
    backup.anzahl = Object.fromEntries(Object.entries(backup.anzahl).map(([t, n]) => [nameUmbenennen(t), n]))
  }
  // Backup aus Version 2.0 (vor den Prüfarten): Checkliste/Intervall des Typs → Prüfart, Antrieb → eigenschaften, letzte Prüfung → Fälligkeit
  if (!backup.tabellen.pruefart) backup.tabellen = aufPruefartenUmstellen(backup.tabellen)
  return { backup, dateien: dateienAus(inhalt) }
}

function dateienAus(inhalt: Record<string, Uint8Array>): GeleseneSicherung['dateien'] {
  // Nur Buckets, die eine Sicherung dieser App enthält, und Pfade ohne „..“ oder leere Teile: ein untergeschobenes ZIP
  // soll keine Datei in einen anderen Bucket (z. B. den öffentlichen branding) oder an einen unerwarteten Ort legen
  return Object.entries(inhalt)
    .filter(([name]) => name.startsWith('dateien/') && !name.endsWith('/'))
    .map(([name, daten]) => {
      const [, bucket, ...rest] = name.split('/')
      return { bucket, pfad: rest.join('/'), inhalt: daten }
    })
    .filter((d) => (BUCKETS as readonly string[]).includes(d.bucket) && d.pfad.split('/').every((t) => t !== '' && t !== '.' && t !== '..'))
}

/** Datensicherung ohne Prüfarten in das Format ab Version 2.1 übersetzen (wie die Migration 20261022090000). */
export function aufPruefartenUmstellen(t: Record<string, Zeile[]>): Record<string, Zeile[]> {
  const typen = t.anlagentyp ?? []
  const anlagen = t.anlage ?? []
  const typVon = new Map(anlagen.map((a) => [a.id as string, a.anlagentyp_id as string]))
  return {
    ...t,
    anlagentyp: typen.map(({ checkliste_id: _c, intervall_monate: _i, ...rest }) => ({ ...rest, anlagenart: 'tuer' })),
    // Gleiche ID wie der Typ (so legt auch die Migration die erste Prüfart an)
    pruefart: typen.map((x) => ({
      id: x.id, anlagentyp_id: x.id, name: STANDARD_PRUEFART, checkliste_id: x.checkliste_id ?? null,
      intervall_monate: x.intervall_monate ?? 12, reihenfolge: 1, aktiv: true, erstellt_am: x.erstellt_am, erstellt_von: x.erstellt_von ?? null,
    })),
    anlage: anlagen.map(({ antrieb_system, intervall_monate: _i, ...rest }) => ({ ...rest, eigenschaften: antrieb_system ? { antrieb_system } : {} })),
    anlage_faelligkeit: anlagen.filter((a) => a.letzte_pruefung_am || a.intervall_monate).map((a) => ({
      anlage_id: a.id, pruefart_id: a.anlagentyp_id, intervall_monate: a.intervall_monate ?? null,
      letzte_pruefung_am: a.letzte_pruefung_am ?? null, letztes_ergebnis: a.letztes_ergebnis ?? null,
    })),
    anlagenpruefung: (t.anlagenpruefung ?? []).map((p) => ({ ...p, pruefart_id: p.pruefart_id ?? typVon.get(p.anlage_id as string) ?? null })),
  }
}

export interface RestoreBericht {
  tabellen: Record<string, { eingefuegt: number; vorhanden: number; fehlgeschlagen: number }>
  dateienHochgeladen: number
  dateienVorhanden: number
  fehler: string[]
  /** Hinweise zur Verschlüsselung (z. B. Schlüsselblatt scannen) */
  hinweise: string[]
}

export interface BackupVerschluesselung {
  aktiv: boolean
  instanz_id: string
  schluessel_id: string
  pruefwert: string
  tausch_seit?: string | null
  abschaltung_seit?: string | null
  abgeschaltet_am?: string | null
}

export type RestorePlan =
  | { ok: false; grund: string }
  | {
    ok: true
    /** Ziel ohne Verschlüsselung, Backup mit: Kennung des Backups vorher in der Zieldatenbank einrichten */
    einrichten: BackupVerschluesselung | null
    /** Ziel leer, aber schon mit eigener Kennung (frisch eingerichtet): Kennung durch die des Backups ersetzen */
    ersetzen: BackupVerschluesselung | null
    /** danach die Verschlüsselung aktivieren (Backup war aktiv, Bestand ist umgeschlüsselt) */
    aktivieren: boolean
    hinweise: string[]
  }

/**
 * Werte und Pfade der Feldliste im Backup: Klartext und solche mit einer anderen Schlüssel-ID als `schluesselId`
 * (Pfad: Kennung im Dateinamen). Ohne `schluesselId` zählt jeder Geheimtext als fremd.
 */
export function backupInhalt(tabellen: Record<string, Zeile[] | undefined>, schluesselId: string | null): { klartext: number; fremd: number } {
  let klartext = 0
  let fremd = 0
  for (const [t, felder] of Object.entries(WERT_FELDER)) {
    for (const z of tabellen[t] ?? []) for (const f of felder) {
      const w = feldLesen(z, f)
      if (typeof w !== 'string' || w === '') continue
      const id = geheimtextSchluesselId(w)
      if (!id) klartext++
      else if (id !== schluesselId) fremd++
    }
  }
  for (const { tabelle, spalte } of PFAD_FELDER) {
    for (const z of tabellen[tabelle] ?? []) {
      const p = z[spalte]
      if (typeof p !== 'string' || p === '') continue
      const k = /\.k([0-9a-f]{8})\.enc$/.exec(p)?.[1]
      if (!k) klartext++
      else if (k !== schluesselId?.slice(0, 8)) fremd++
    }
  }
  return { klartext, fremd }
}

const KLARTEXT_IN_AKTIV = (n: number) => t('Das Backup enthält {n} unverschlüsselte Werte bzw. Dateien (aus der Zeit vor oder während der Umstellung) und lässt sich nicht in diese Instanz mit aktiver Verschlüsselung zurückspielen – der Server würde jeden davon ablehnen. Möglich ist, es in eine neu aufgesetzte Instanz („aus einem Backup wiederhergestellt“) zurückzuspielen und dort die Umstellung abzuschließen.', { n })

/**
 * Darf das Backup in diese Instanz zurückgespielt werden? (docs/KONZEPT-VERSCHLUESSELUNG.md, „Datensicherung“)
 * - Backup mit Verschlüsselung: nur in dieselbe Instanz (gleiche instanz_id und Schlüssel-ID) oder in eine neu aufgesetzte ohne
 *   Verschlüsselung – dort wird die Kennung des Backups eingerichtet, das Schlüsselblatt der ursprünglichen Instanz öffnet die Daten.
 * - Backup ohne Verschlüsselung (Klartext, aus der Zeit davor oder nach einer Abschaltung): nicht in eine Instanz mit aktiver
 *   Verschlüsselung – ihr Trigger würde Klartext ablehnen, und es wäre Klartext, den man gerade schützen will.
 * - Während einer Abschaltung (Ziel oder Backup) nicht: der Bestand ist dann teils verschlüsselt, teils nicht.
 */
export function restoreVoraussetzung(backup: Pick<Backup, 'tabellen'>, ziel: ServerKennung, optionen: { leer?: boolean } = {}): RestorePlan {
  const zeile = (backup.tabellen.verschluesselung?.[0] ?? null) as Partial<BackupVerschluesselung> | null
  // Nach einer Abschaltung ist das Backup Klartext; die verbliebene Kennung gilt nicht mehr
  const v = zeile?.abgeschaltet_am ? null : zeile
  if (ziel.tausch_seit) return { ok: false, grund: t('Während eines Schlüsseltauschs lässt sich kein Backup zurückspielen. Bitte erst den Tausch abschließen.') }
  if (ziel.abschaltung_seit) return { ok: false, grund: t('Während die Verschlüsselung abgeschaltet wird, lässt sich kein Backup zurückspielen. Bitte erst die Abschaltung abschließen oder abbrechen.') }
  if (v?.abschaltung_seit) {
    return { ok: false, grund: t('Das Backup entstand, während die Verschlüsselung abgeschaltet wurde. Seine Daten sind teils verschlüsselt, teils nicht, und lassen sich so nicht zurückspielen. Bitte ein Backup von vor oder nach der Abschaltung nehmen.') }
  }
  if (v?.tausch_seit) {
    return { ok: false, grund: t('Das Backup entstand während eines Schlüsseltauschs. Seine Daten sind teils mit dem alten, teils mit dem neuen Schlüssel verschlüsselt und lassen sich so nicht zurückspielen. Bitte ein Backup von vor oder nach dem Tausch nehmen.') }
  }
  const SCANNEN = t('Die Daten sind verschlüsselt. Bitte auf jedem Gerät das Schlüsselblatt der ursprünglichen Instanz scannen – ohne dieses Blatt sind sie nicht lesbar.')
  if (v?.instanz_id && v.schluessel_id && v.pruefwert) {
    const kennung = { aktiv: !!v.aktiv, instanz_id: v.instanz_id, schluessel_id: v.schluessel_id, pruefwert: v.pruefwert }
    const inhalt = backupInhalt(backup.tabellen, kennung.schluessel_id)
    if (inhalt.fremd) {
      return { ok: false, grund: t('Das Backup enthält {n} Werte bzw. Dateien, die mit einem anderen Schlüssel verschlüsselt sind als dem der Instanz im Backup. So lässt es sich nicht zurückspielen.', { n: inhalt.fremd }) }
    }
    if (ziel.eingerichtet && (ziel.instanz_id !== kennung.instanz_id || ziel.schluessel_id !== kennung.schluessel_id)) {
      // Frisch eingerichtete, noch leere Instanz: ihre Kennung durch die des Backups ersetzen (verschluesselung_ersetzen)
      if (optionen.leer) return { ok: true, einrichten: null, ersetzen: kennung, aktivieren: kennung.aktiv, hinweise: [SCANNEN] }
      if (ziel.instanz_id !== kennung.instanz_id) {
        return { ok: false, grund: t('Das Backup gehört zu einer anderen Instanz als diese. Es lässt sich nur in dieselbe oder in eine neu aufgesetzte, noch leere Instanz zurückspielen – sonst entstünden Daten, die hier niemand lesen kann.') }
      }
      return { ok: false, grund: t('Das Backup stammt aus der Zeit vor einem Schlüsseltausch. Seine Daten sind mit dem alten Schlüssel verschlüsselt und wären mit dem aktuellen nicht lesbar.') }
    }
    if (ziel.eingerichtet) {
      if (ziel.aktiv && inhalt.klartext) return { ok: false, grund: KLARTEXT_IN_AKTIV(inhalt.klartext) }
      return { ok: true, einrichten: null, ersetzen: null, aktivieren: false, hinweise: [] }
    }
    return { ok: true, einrichten: kennung, ersetzen: null, aktivieren: kennung.aktiv, hinweise: [SCANNEN] }
  }
  const inhalt = backupInhalt(backup.tabellen, null)
  if (inhalt.fremd) {
    return { ok: false, grund: t('Das Backup enthält {n} verschlüsselte Werte bzw. Dateien, aber keine Kennung der Verschlüsselung. So lässt es sich nicht zurückspielen.', { n: inhalt.fremd }) }
  }
  if (ziel.aktiv) return { ok: false, grund: KLARTEXT_IN_AKTIV(inhalt.klartext) }
  return {
    ok: true, einrichten: null, ersetzen: null, aktivieren: false,
    hinweise: ziel.eingerichtet ? [t('Die Verschlüsselung dieser Instanz ist noch nicht abgeschlossen. Bitte danach unter Einstellungen → Verschlüsselung den Bestand umschlüsseln, damit auch die wiederhergestellten Daten verschlüsselt werden.')] : [],
  }
}

/** Abhängigkeiten innerhalb einer Tabelle beachten (Selbstbezüge). */
function ordnen(t: string, zeilen: Zeile[]): Zeile[] {
  if (t === 'anlagenpruefung') return [...zeilen].sort((a, b) => Number(a.status === 'duplikat') - Number(b.status === 'duplikat'))
  if (t === 'session') return [...zeilen].sort((a, b) => Number(!!a.zusammengefuehrt_in) - Number(!!b.zusammengefuehrt_in))
  if (t === 'checkliste_version') return [...zeilen].sort((a, b) => Number(a.version) - Number(b.version))
  return zeilen
}

// Kein svg: im öffentlichen Bucket branding könnte ein SVG Skript enthalten (die App lädt nur PNG, JPEG und WebP hoch)
const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' }

/** Fehlende Datensätze und Dateien aus dem Backup ergänzen. Nichts wird überschrieben oder gelöscht. */
export async function wiederherstellen(s: GeleseneSicherung, fortschritt: (t: string) => void): Promise<RestoreBericht> {
  const bericht: RestoreBericht = { tabellen: {}, dateienHochgeladen: 0, dateienVorhanden: 0, fehler: [], hinweise: [] }
  // Zuerst prüfen, ob das Backup zur Verschlüsselung dieser Instanz passt
  const { data: kennung, error: kennungFehler } = await supabase.rpc('verschluesselung_kennung')
  if (kennungFehler) throw new Error(t('Verschlüsselung: {fehler}', { fehler: kennungFehler.message }))
  const ziel = (kennung ?? { berechtigt: true, eingerichtet: false }) as unknown as ServerKennung
  // Eingerichtete Instanz mit anderer Kennung: leer? (dann lässt sich ihre Kennung durch die des Backups ersetzen)
  let leer = false
  if (ziel.eingerichtet) {
    const { data: stand } = await supabase.rpc('verschluesselung_stand')
    leer = (stand as { leer?: boolean } | null)?.leer === true
  }
  const plan = restoreVoraussetzung(s.backup, ziel, { leer })
  if (!plan.ok) throw new Error(plan.grund)
  if (plan.einrichten) {
    const { error } = await supabase.rpc('verschluesselung_einrichten', {
      p_instanz_id: plan.einrichten.instanz_id, p_schluessel_id: plan.einrichten.schluessel_id, p_pruefwert: plan.einrichten.pruefwert,
    })
    if (error) throw new Error(t('Verschlüsselung einrichten: {fehler}', { fehler: error.message }))
  }
  if (plan.ersetzen) {
    const { error } = await supabase.rpc('verschluesselung_ersetzen', {
      p_instanz_id: plan.ersetzen.instanz_id, p_schluessel_id: plan.ersetzen.schluessel_id, p_pruefwert: plan.ersetzen.pruefwert,
    })
    if (error) throw new Error(t('Verschlüsselung übernehmen: {fehler}', { fehler: error.message }))
    // Der Schlüssel dieses Geräts gehört zur ersetzten Kennung: weg damit, danach das Blatt der ursprünglichen Instanz scannen
    await schluesselEntfernen({ auchUnbestaetigt: true })
  }
  // Die App sperrt dieses Gerät, bis das Blatt gescannt ist; der Bericht erscheint dann auf dem Sperrbildschirm
  if (plan.einrichten || plan.ersetzen) void pruefen().catch(() => undefined)
  bericht.hinweise.push(...plan.hinweise)
  // Mandantencode der gesicherten Instanz übernehmen, solange diese hier noch keine Etiketten hat: gedruckte QR-Codes passen dann weiter
  const code = s.backup.tabellen.firma?.[0]?.mandantencode
  if (typeof code === 'string' && code) {
    const { data: uebernommen, error } = await supabase.rpc('mandantencode_uebernehmen', { p_code: code })
    if (error) bericht.fehler.push(t('Mandantencode: {fehler}', { fehler: error.message }))
    else if (uebernommen) mandantencodeSetzen(code)
    else if (code !== eigenerMandantencode()) {
      bericht.hinweise.push(t('Diese Instanz hat schon Etiketten und behält ihren Mandantencode {eigener}. Gedruckte QR-Codes der gesicherten Instanz (Mandantencode {code}) öffnet sie nicht – diese Etiketten bitte neu drucken.',
        { eigener: eigenerMandantencode() ?? '', code }))
    }
  }
  for (const tabelle of TABELLEN) {
    if (NICHT_WIEDERHERSTELLEN.includes(tabelle)) continue
    const zeilen = ordnen(tabelle, s.backup.tabellen[tabelle] ?? [])
    const summe = { eingefuegt: 0, vorhanden: 0, fehlgeschlagen: 0 }
    for (let i = 0; i < zeilen.length; i += 200) {
      fortschritt(`${tabelle}: ${Math.min(i + 200, zeilen.length)}/${zeilen.length} …`)
      const { data, error } = await supabase.rpc('admin_wiederherstellen', { p_tabelle: tabelle, p_zeilen: zeilen.slice(i, i + 200) as never })
      if (error) throw new Error(`${tabelle}: ${error.message}`)
      const r = data as { eingefuegt: number; vorhanden: number; fehlgeschlagen: number; fehler: string[] }
      summe.eingefuegt += r.eingefuegt
      summe.vorhanden += r.vorhanden
      summe.fehlgeschlagen += r.fehlgeschlagen
      bericht.fehler.push(...r.fehler)
    }
    bericht.tabellen[tabelle] = summe
  }
  // Rauchwarnmelder und Geräte aus Sicherungen vor 2.56: je Objekt zu einem Bestand zusammenführen (docs/KONZEPT-BESTAND-JE-OBJEKT.md)
  const { error: bestandFehler } = await supabase.rpc('bestand_zusammenfuehren')
  if (bestandFehler) bericht.fehler.push(t('Bestände zusammenführen: {fehler}', { fehler: bestandFehler.message }))
  let i = 0
  const hochladen = async (dateien: GeleseneSicherung['dateien']) => {
    for (const d of dateien) {
      fortschritt(t('Dateien {n}/{gesamt} …', { n: ++i, gesamt: Math.max(i, s.backup.dateien || s.dateien.length) }))
      const endung = d.pfad.split('.').pop()?.toLowerCase() ?? ''
      const { error } = await mitWiederholung(() => supabase.storage.from(d.bucket)
        .upload(d.pfad, new Blob([d.inhalt as BlobPart], { type: MIME[endung] ?? 'application/octet-stream' }), { upsert: false }), 1000)
      if (!error) bericht.dateienHochgeladen++
      else if (/exists|duplicate/i.test(error.message)) bericht.dateienVorhanden++
      else bericht.fehler.push(t('Datei {pfad}: {fehler}', { pfad: `${d.bucket}/${d.pfad}`, fehler: error.message }))
    }
  }
  await hochladen(s.dateien)
  for (const teil of s.weitere ?? []) await hochladen(dateienAus(entpacken(await bytesVon(teil))))
  if (s.fehlendeTeile?.length) {
    bericht.hinweise.push(t('Teil {teile} des Backups fehlte, seine Dateien sind nicht wiederhergestellt. Sie lassen sich nachholen: alle Teile auswählen und noch einmal wiederherstellen.', { teile: s.fehlendeTeile.join(', ') }))
  }
  if (s.backup.fehlend?.length) {
    bericht.hinweise.push(t('{n} Dateien fehlten schon beim Erstellen des Backups (Liste in FEHLENDE-DATEIEN.txt im ZIP).', { n: s.backup.fehlend.length }))
  }
  if (plan.aktivieren) {
    if (bericht.fehler.length) {
      bericht.hinweise.push(t('Die Verschlüsselung wurde noch nicht aktiviert, weil nicht alles wiederhergestellt werden konnte. Bitte die Hinweise prüfen und die Wiederherstellung wiederholen.'))
    } else {
      fortschritt(t('Verschlüsselung aktivieren …'))
      const { error } = await supabase.rpc('verschluesselung_aktivieren')
      if (error) bericht.fehler.push(t('Verschlüsselung aktivieren: {fehler}', { fehler: error.message }))
    }
  }
  fortschritt('')
  return bericht
}
