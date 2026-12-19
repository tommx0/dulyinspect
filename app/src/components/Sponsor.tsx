import { Heart } from 'lucide-react'
import { SPONSOR_LINK } from '../lib/entwickler'
import { t } from '../lib/sprache'

const ziel = { href: SPONSOR_LINK, target: '_blank', rel: 'noopener noreferrer' }

/** Link zu GitHub Sponsors (nur freie Fassung) in der Kopfzeile jeder Seite: in der Menüleiste (PC) mit Text, am Handy und Tablet nur das Herz. */
export function SponsorMenue({ nurHerz }: { nurHerz?: boolean }) {
  if (!SPONSOR_LINK) return null
  const herz = `fill-pink-500 text-pink-500 transition group-hover:scale-125 motion-reduce:transition-none ${nurHerz ? 'size-6' : 'size-4'}`
  return nurHerz
    ? <a {...ziel} data-sponsor-menue aria-label={t('Projekt unterstützen')} className="group rounded-md p-2 hover:bg-pink-50 md:hidden"><Heart className={herz} aria-hidden /></a>
    : <a {...ziel} data-sponsor-menue className="group flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-pink-50"><Heart className={herz} aria-hidden /><span className="md:max-lg:sr-only">{t('Projekt unterstützen')}</span></a>
}

function SponsorKnopf() {
  return (
    <a {...ziel} data-sponsor
      className="group inline-flex items-center gap-2 rounded-full border border-pink-200 bg-white px-4 py-2 text-sm font-semibold text-marke transition hover:border-pink-300 hover:bg-pink-50">
      <Heart className="size-4 fill-pink-500 text-pink-500 transition group-hover:scale-125 motion-reduce:transition-none" aria-hidden />
      {t('Projekt unterstützen')}
    </a>
  )
}

/** Hinweis unter einer abgeschlossenen Prüfung (nur freie Fassung). */
export function SponsorHinweis() {
  if (!SPONSOR_LINK) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-green-200 pt-3">
      <p className="text-sm text-green-900">{t('Prüfung geschafft! Hilft Ihnen die App bei der Arbeit? Dann unterstützen Sie gern die Weiterentwicklung.')}</p>
      <SponsorKnopf />
    </div>
  )
}
