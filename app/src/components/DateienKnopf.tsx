import { useState } from 'react'
import { Download, FolderOpen } from 'lucide-react'
import { Link } from 'react-router'
import { herunterladen } from '../lib/csv'
import type { Umfang } from '../lib/dateienExport'
import { t } from '../lib/sprache'
import { fehlertext } from '../lib/supabase'
import { hinweisen } from './Bestaetigung'

/** Öffnet die Dateiablage einer Anlage; `zurueck` = Seite, zu der ihr Zurück-Link führt */
export function DateienKnopf({ anlageId, zurueck, klein }: { anlageId: string; zurueck?: { zu: string; text: string }; klein?: boolean }) {
  return (
    <Link to={`/anlagen/${anlageId}/dateien`} state={zurueck ? { zurueck } : undefined} onClick={(e) => e.stopPropagation()} data-dateien-knopf
      className={`btn-sekundaer inline-flex items-center gap-1.5 ${klein ? 'px-2.5 py-1 text-xs' : ''}`}>
      <FolderOpen className="size-4" aria-hidden />{t('Dateien')}
    </Link>
  )
}

/** Alle Dateien einer Anlage, eines Objekts oder eines Kunden als ZIP mit Ordnern Kunde/Objekt/Anlage */
export function DateienExport({ umfang }: { umfang: Umfang }) {
  const [laeuft, setLaeuft] = useState('')
  const start = async () => {
    setLaeuft(t('Dateien werden gesucht …'))
    try {
      const r = await (await import('../lib/dateienExport')).dateienExportieren(umfang, setLaeuft)
      if (!r) return await hinweisen(t('Es sind noch keine Dateien abgelegt.'))
      herunterladen(r.blob, r.name, 'application/zip')
      if (r.fehlend.length) await hinweisen(`${t('{n} Dateien fehlen im ZIP, weil sie sich nicht laden ließen:', { n: r.fehlend.length })}\n\n${r.fehlend.slice(0, 20).join('\n')}`)
    } catch (e) {
      await hinweisen(fehlertext(e))
    } finally {
      setLaeuft('')
    }
  }
  return (
    <button type="button" className="btn-sekundaer inline-flex items-center gap-1.5" disabled={!!laeuft} onClick={() => void start()} data-dateien-zip>
      <Download className="size-4" aria-hidden /><span role={laeuft ? 'status' : undefined}>{laeuft || t('Dateien als ZIP')}</span>
    </button>
  )
}
