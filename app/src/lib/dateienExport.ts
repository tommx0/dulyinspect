// Dateien einer Anlage, eines Objekts oder eines Kunden als ZIP mit lesbaren Ordnern Kunde/Objekt/Anlage/Unterordner.
import { Zip, ZipPassThrough } from 'fflate'
import { Ablage, aktuelle, berichte, inhaltHolen, nameBereinigen, protokolleLaden, type Datei, type Fassung, type Ordner } from './anlageDateien'
import { entschluesselt } from './entschluesselt'
import { seitenweise } from './seitenweise'
import { t } from './sprache'
import { supabase } from './supabase'

export type Umfang = { anlage: string } | { objekt: string } | { kunde: string }

/** Das ZIP entsteht im Browser und ohne ZIP64: darüber wird es unzuverlässig */
const MAX_GESAMT = 1.5 * 1024 * 1024 * 1024

interface AnlageZeile {
  id: string; etikett_id: string | null; kunden_bezeichnung: string | null; anlagentyp: { name: string } | null
  objekt: { id: string; name: string; endkunde: { id: string; name: string } | null } | null
}

const RESERVIERT = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i
/** Name für einen Ordner oder eine Datei im ZIP, auf Windows, macOS und Linux zulässig */
export function zipName(name: string): string {
  const n = nameBereinigen(name)
  return RESERVIERT.test(n) ? `_${n}` : n
}

/** Verteilt eindeutige Namen: zwei Anlagen gleicher Bezeichnung landen nicht im selben Ordner */
export function eindeutig(): (ordner: string, name: string) => string {
  const vergeben = new Set<string>()
  return (ordner, name) => {
    const punkt = name.lastIndexOf('.')
    for (let n = 1; ; n++) {
      const x = n === 1 ? name : punkt > 0 ? `${name.slice(0, punkt)} (${n})${name.slice(punkt)}` : `${name} (${n})`
      const pfad = `${ordner}${x}`
      if (!vergeben.has(pfad.toLowerCase())) { vergeben.add(pfad.toLowerCase()); return pfad }
    }
  }
}

export interface Eintrag { pfad: string; datei?: { name: string; fassung: Fassung } }

/** Einträge des ZIPs: aktuelle Fassung jeder Datei, leere Ordner als eigene Einträge. Anlagen ohne Dateien und Ordner fehlen. */
export function zipEintraege(anlagen: AnlageZeile[], ordner: Ordner[], dateien: Datei[]): Eintrag[] {
  const frei = eindeutig()
  const eintraege: Eintrag[] = []
  const kunden = new Map<string, string>()
  const objekte = new Map<string, string>()
  const merken = (m: Map<string, string>, id: string, basis: string, name: string) => {
    if (!m.has(id)) m.set(id, `${frei(basis, zipName(name))}/`)
    return m.get(id)!
  }
  for (const a of anlagen) {
    const ablage = new Ablage(ordner.filter((o) => o.anlage_id === a.id), dateien.filter((d) => d.anlage_id === a.id))
    if (!ablage.unterordner(null).length && !ablage.dateienIn(null).length) continue
    const kunde = merken(kunden, a.objekt?.endkunde?.id ?? '', '', a.objekt?.endkunde?.name ?? t('Kunde'))
    const objekt = merken(objekte, a.objekt?.id ?? '', kunde, a.objekt?.name ?? t('Objekt'))
    const name = [a.etikett_id, a.kunden_bezeichnung].filter(Boolean).join(' ') || a.anlagentyp?.name || t('Anlage')
    const anlage = `${frei(objekt, zipName(name))}/`
    const gehen = (id: string | null, basis: string) => {
      const unter = ablage.unterordner(id)
      const hier = ablage.dateienIn(id)
      if (id && !unter.length && !hier.length) eintraege.push({ pfad: basis })
      for (const d of hier) {
        const f = aktuelle(d)
        if (f) eintraege.push({ pfad: frei(basis, zipName(d.name)), datei: { name: d.name, fassung: f } })
      }
      for (const o of unter) gehen(o.id, `${frei(basis, zipName(o.name))}/`)
    }
    gehen(null, anlage)
  }
  return eintraege
}

/** ZIP erzeugen; null, wenn es keine Dateien gibt. Nicht lesbare Dateien stehen in `fehlend`. */
export async function dateienExportieren(umfang: Umfang, fortschritt: (text: string) => void): Promise<{ blob: Blob; name: string; fehlend: string[] } | null> {
  // Alles über die Anlage eingrenzen (Verknüpfung), nicht über lange ID-Listen in der Adresse
  const [spalte, id] = 'anlage' in umfang ? ['id', umfang.anlage] : 'objekt' in umfang ? ['objekt_id', umfang.objekt] : ['objekt.endkunde_id', umfang.kunde]
  const verknuepfung = 'anlage!inner(id, objekt_id, objekt!inner(id, endkunde_id))'
  const [anlagen, ordner, dateien, protokolle] = await Promise.all([
    seitenweise<AnlageZeile>((von, bis) => entschluesselt('anlage', supabase.from('anlage')
      .select('id, etikett_id, kunden_bezeichnung, anlagentyp(name), objekt!inner(id, name, endkunde_id, endkunde(id, name))').eq(spalte, id).order('id').range(von, bis))),
    seitenweise<Ordner>((von, bis) => entschluesselt('anlage_ordner', supabase.from('anlage_ordner').select(`*, ${verknuepfung}`).eq(`anlage.${spalte}`, id).order('id').range(von, bis))),
    seitenweise<Datei>((von, bis) => entschluesselt('anlage_datei', supabase.from('anlage_datei').select(`*, fassungen:anlage_datei_version(*), ${verknuepfung}`).eq(`anlage.${spalte}`, id).order('id').range(von, bis))),
    protokolleLaden(spalte, id),
  ])
  const b = berichte(protokolle)
  const eintraege = zipEintraege(anlagen, [...ordner, ...b.ordner], [...dateien, ...b.dateien])
  const anzahl = eintraege.filter((e) => e.datei).length
  if (!anzahl) return null
  if (eintraege.reduce((s, e) => s + (e.datei?.fassung.groesse ?? 0), 0) > MAX_GESAMT) {
    throw new Error(t('Die Dateien sind zusammen größer als 1,5 GB. Bitte einzelne Objekte oder Anlagen herunterladen.'))
  }

  // Je Stück ein Blob: der Browser darf ihn auslagern, statt alles im Arbeitsspeicher zu halten
  const teile: Blob[] = []
  const fehlend: string[] = []
  let zipFehler: Error | null = null
  const zip = new Zip((e, daten) => { if (e) zipFehler = e; else teile.push(new Blob([daten as Uint8Array<ArrayBuffer>])) })
  let nr = 0
  for (const e of eintraege) {
    let daten = new Uint8Array(0)
    if (e.datei) {
      fortschritt(t('Dateien {n}/{gesamt} …', { n: ++nr, gesamt: anzahl }))
      try {
        daten = new Uint8Array(await (await inhaltHolen(e.datei.name, e.datei.fassung)).arrayBuffer())
      } catch {
        fehlend.push(e.pfad)
        continue
      }
    }
    const eintrag = new ZipPassThrough(e.pfad)
    if (e.datei) eintrag.mtime = e.datei.fassung.erstellt_am
    zip.add(eintrag)
    eintrag.push(daten, true)
    if (zipFehler) throw zipFehler
  }
  zip.end()
  const o = anlagen[0]?.objekt
  const titel = 'anlage' in umfang ? [anlagen[0].etikett_id, anlagen[0].kunden_bezeichnung].filter(Boolean).join(' ') || anlagen[0].anlagentyp?.name
    : 'objekt' in umfang ? o?.name : o?.endkunde?.name
  return { blob: new Blob(teile, { type: 'application/zip' }), name: `${zipName(titel ?? t('Dateien'))}_${new Date().toISOString().slice(0, 10)}.zip`, fehlend }
}
