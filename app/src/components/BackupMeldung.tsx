import type { BackupErgebnis } from '../datensicherung/sicherung'
import { t } from '../lib/sprache'

/** Nach dem Backup: welche Dateien zu speichern waren und – deutlich – was darin fehlt (Datensicherung und Update-Assistent). */
export function BackupMeldung({ ergebnis: { namen, fehlend } }: { ergebnis: BackupErgebnis }) {
  return (
    <>
      {namen.length > 1 && (
        <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900" data-backup-teile>
          <p>{t('Das Backup besteht aus {n} Dateien. Bitte prüfen, ob alle im Download-Ordner liegen (fragt der Browser nach, mehrere Downloads erlauben), und zusammen aufbewahren:', { n: namen.length })}</p>
          <ul className="mt-1 list-disc break-all pl-5 font-mono text-xs">{namen.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
      {fehlend.length > 0 && (
        <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900" data-backup-fehlend>
          <p className="font-semibold">{t('Backup unvollständig: {n} Datei(en) ließen sich nicht laden.', { n: fehlend.length })}</p>
          <p>{t('Bitte das Backup wiederholen. Fehlen dieselben Dateien erneut, sind sie im Speicher des Servers nicht mehr vorhanden.')}</p>
          <ul className="mt-1 max-h-60 list-disc overflow-y-auto break-all pl-5 text-xs">{fehlend.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </div>
      )}
    </>
  )
}
