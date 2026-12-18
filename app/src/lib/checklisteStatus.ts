// Stand einer Checkliste über ihre Versionen, Verwendung und die beiden Aktionen „löschen“ und „für ungültig erklären“.
// Löschen geht nur, solange nie eine Version freigegeben war; danach bleibt nur „ungültig“ (endgültig, mit Grund).
// Regeln und Log liegen in der Datenbank (Migration 20261218091000_checkliste_ungueltig.sql).
import { STANDARD_PRUEFART } from './anlagenarten'
import { demoSperreAktiv } from './demo'
import { simLoeschen, simVersionenSetzen, simulation, versionUngueltig, type DemoVersion } from './demoCheckliste'
import { supabase } from './supabase'

type Stand = { version: number; status: string }

/** Neueste Version, die kein Entwurf ist: freigegeben – oder ungültig, dann ist die Checkliste derzeit nicht verwendbar. */
export function geltendeVersion<V extends Stand>(versionen: V[]): V | undefined {
  return versionen.filter((v) => v.status !== 'entwurf').sort((a, b) => b.version - a.version)[0]
}

export const istUngueltig = (versionen: Stand[]) => geltendeVersion(versionen)?.status === 'ungueltig'

/** War die Checkliste schon einmal freigegeben? Nur wenn nicht, lässt sie sich löschen. */
export const nieFreigegeben = (versionen: Stand[]) => versionen.every((v) => v.status === 'entwurf')

export interface Verwendung {
  /** „Typ – Prüfart“, denen die Checkliste zugeordnet ist */
  zugeordnet: string[]
  /** Prüfarten, die sie über „schließt ein“ mit abfragen */
  mitAbgefragt: string[]
  /** Laufende Prüfungen mit der angegebenen Version */
  laufend: number
}

export async function verwendungLaden(checklisteId: string, versionId?: string): Promise<Verwendung> {
  const [arten, laufend] = await Promise.all([
    supabase.from('pruefart').select('id, name, checkliste_id, schliesst_ein_id, einschluss_checkliste, anlagentyp(name)').eq('aktiv', true).order('name'),
    versionId ? supabase.from('anlagenpruefung').select('id', { count: 'exact', head: true }).eq('status', 'in_pruefung')
      .or(`checkliste_version_id.eq.${versionId},einschluss_version_id.eq.${versionId}`) : { count: 0, error: null },
  ])
  if (arten.error) throw arten.error
  if (laufend.error) throw laufend.error
  const name = (p: (typeof arten.data)[number]) => [p.anlagentyp?.name, p.name === STANDARD_PRUEFART ? '' : p.name].filter(Boolean).join(' – ')
  const direkt = arten.data.filter((p) => p.checkliste_id === checklisteId)
  const mit = arten.data.filter((p) => p.einschluss_checkliste && direkt.some((d) => d.id === p.schliesst_ein_id))
  return { zugeordnet: direkt.map(name), mitAbgefragt: mit.map(name), laufend: laufend.count ?? 0 }
}

/** Nie freigegebene Checkliste mit ihren Entwürfen löschen; Zuordnungen zu Prüfarten werden gelöst. Im Demomodus nur simuliert. */
export async function checklisteLoeschen(id: string) {
  if (demoSperreAktiv()) return simLoeschen(id)
  const { error } = await supabase.rpc('checkliste_loeschen', { p_checkliste_id: id })
  if (error) throw error
}

/** Freigegebene Version für ungültig erklären (endgültig). Im Demomodus nur simuliert. */
export async function versionFuerUngueltigErklaeren(checklisteId: string, versionId: string, grund: string) {
  if (demoSperreAktiv()) {
    const versionen = simulation(checklisteId)?.versionen ?? await alleVersionen(checklisteId)
    return simVersionenSetzen(checklisteId, versionUngueltig(versionen, versionId, grund))
  }
  const { error } = await supabase.rpc('checkliste_version_ungueltig', { p_version_id: versionId, p_grund: grund })
  if (error) throw error
}

async function alleVersionen(checklisteId: string): Promise<DemoVersion[]> {
  const { data, error } = await supabase.from('checkliste_version').select('*').eq('checkliste_id', checklisteId).order('version', { ascending: false })
  if (error) throw error
  return data
}
