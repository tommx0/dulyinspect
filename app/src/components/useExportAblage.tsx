import { useState } from 'react'
import { Link } from 'react-router'
import { demoSperreAktiv } from '../lib/demo'
import { t } from '../lib/sprache'
import { fehlertext } from '../lib/supabase'

/**
 * Exporte einer Anlage zusätzlich in ihrer Dateiablage ablegen (Ordner „Exporte“). Der Download hat Vorrang: scheitert das
 * Ablegen, sagt das der Hinweis, die heruntergeladene Datei ist trotzdem da.
 */
export function useExportAblage(anlageId: string) {
  const [stand, setStand] = useState<{ text: string; ordner?: string; fehler?: boolean } | null>(null)
  const ablegen = async (datei: File) => {
    if (demoSperreAktiv()) return
    if (!navigator.onLine) return setStand({ text: t('Ohne Netz nur heruntergeladen, nicht in den Dateien der Anlage abgelegt.'), fehler: true })
    setStand({ text: t('Wird in den Dateien der Anlage abgelegt …') })
    try {
      const ordner = await (await import('../lib/anlageDateien')).exportAblegen(anlageId, datei)
      setStand({ text: t('Auch in den Dateien der Anlage abgelegt.'), ordner })
    } catch (e) {
      setStand({ text: t('Heruntergeladen, aber nicht in den Dateien der Anlage abgelegt: {grund}', { grund: fehlertext(e) }), fehler: true })
    }
  }
  const hinweis = stand && (
    <p role="status" className={`basis-full text-sm ${stand.fehler ? 'text-amber-800' : 'text-slate-500'}`} data-export-ablage>
      {stand.text}{stand.ordner && <> <Link className="link" to={`/anlagen/${anlageId}/dateien?ordner=${stand.ordner}`}>{t('Öffnen')}</Link></>}
    </p>
  )
  return { ablegen, hinweis }
}
