import { Heart } from 'lucide-react'
import { SPONSOR_LINK } from '../lib/entwickler'
import { t } from '../lib/sprache'

/** Link zu GitHub Sponsors (nur freie Fassung): Startseite. */
export function SponsorKnopf() {
  if (!SPONSOR_LINK) return null
  return (
    <a href={SPONSOR_LINK} target="_blank" rel="noopener noreferrer" data-sponsor
      className="group inline-flex items-center gap-2 rounded-full border border-pink-200 bg-white px-4 py-2 text-sm font-semibold text-marke transition hover:border-pink-300 hover:bg-pink-50">
      <Heart className="size-4 fill-pink-500 text-pink-500 transition group-hover:scale-125 motion-reduce:transition-none" aria-hidden />
      {t('Projekt unterstützen')}
    </a>
  )
}

/** Dezenter Hinweis unter einer abgeschlossenen Prüfung (nur freie Fassung). */
export function SponsorHinweis() {
  if (!SPONSOR_LINK) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-green-200 pt-3">
      <p className="text-sm text-green-900">{t('Prüfung geschafft! Hilft Ihnen die App bei der Arbeit? Dann unterstützen Sie gern die Weiterentwicklung.')}</p>
      <SponsorKnopf />
    </div>
  )
}
