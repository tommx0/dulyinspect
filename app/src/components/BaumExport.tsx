// Knöpfe „Export PDF“ und „Export PNG“ der Baumansicht (src/components/ElementBaum.tsx): ganzer Baum samt Kopf und Legende.
import { createElement, useState } from 'react'
import { FileImage, FileText } from 'lucide-react'
import type { ElementDefinition } from '../lib/anlagenarten'
import { exportDateiname, type BaumDaten, type ExportLegende } from '../lib/baumExport'
import { herunterladen } from '../lib/csv'
import { baumAeste } from '../lib/elementBaum'
import type { AktivFilter } from '../lib/elemente'
import { gebietsschema, t } from '../lib/sprache'
import { fehlertext, type Zeile } from '../lib/supabase'
import { elementFarbe, elementSymbol, OHNE_SYMBOL } from './elementSymbole'
import { artKachel } from './Symbole'
import { useExportAblage } from './useExportAblage'

type Element = Zeile<'anlage_element'>

interface Angaben {
  def: ElementDefinition
  anlagenart: string | null | undefined
  /** Beschriftung der Wurzel, z. B. „BMA-01 · Hauptgebäude“ */
  titel: string
  /** Name des Anlagentyps */
  typ: string | null | undefined
  /** kurz für den Dateinamen: Etikett oder Bezeichnung */
  kurz: string | null | undefined
  kunde: string | null | undefined
  objekt: string | null | undefined
  elemente: Element[]
  gruppen: string[]
  mangelJe: Map<string, { stufe: number }>
  filter: AktivFilter
}

type SymbolInhalt = (symbol: typeof OHNE_SYMBOL) => string

function baumDaten(a: Angaben, jetzt: Date, inhalt: SymbolInhalt): BaumDaten {
  const { def } = a
  const mehrzahl = t(def.mehrzahl)
  const artIndex = new Map(def.arten.map((x, i) => [x.schluessel, i]))
  const farbe = (art: string | null) => elementFarbe(art, artIndex.get(art ?? '') ?? null)
  const symbole = new Map<string | null, string | null>()
  const symbol = (art: string | null) => {
    if (!symbole.has(art)) { const s = elementSymbol(art, a.anlagenart); symbole.set(art, s && inhalt(s)) }
    return symbole.get(art)!
  }
  const aeste = baumAeste(a.gruppen, a.elemente, a.filter)
  const gezeigt = aeste.flatMap((x) => x.elemente)
  const aktive = a.elemente.filter((e) => e.aktiv).length
  const gruppen = aeste.filter((x) => x.name !== null).length

  // Legende: nur, was im Baum vorkommt, in der Reihenfolge der Arten
  const jeArt = new Map<string | null, number>()
  for (const e of gezeigt) {
    const art = e.elementart !== null && artIndex.has(e.elementart) ? e.elementart : null
    jeArt.set(art, (jeArt.get(art) ?? 0) + 1)
  }
  const legende: ExportLegende[] = [...def.arten.map((x) => ({ art: x.schluessel as string | null, name: t(x.name) })), { art: null, name: t('ohne Art') }]
    .filter((x) => jeArt.has(x.art))
    .map((x) => ({ text: `${x.name} (${jeArt.get(x.art)})`, form: 'art', farbe: farbe(x.art).linie, symbol: symbol(x.art) ?? inhalt(OHNE_SYMBOL) }))
  const stufen = gezeigt.flatMap((e) => a.mangelJe.get(e.id)?.stufe ?? [])
  if (stufen.some((s) => s >= 3)) legende.push({ text: t('offener Mangel, gefährlich'), form: 'punkt', farbe: '#e7000b' })
  if (stufen.some((s) => s < 3)) legende.push({ text: t('offener Mangel'), form: 'punkt', farbe: '#ffb900' })
  if (gezeigt.some((e) => !e.aktiv)) legende.push({ text: t('stillgelegt'), form: 'stillgelegt', farbe: '#62748e' })

  const kachel = artKachel(a.anlagenart)
  return {
    ueberschrift: t('Baum der {elemente}', { elemente: mehrzahl }),
    kopf: [
      { name: t('Kunde'), wert: a.kunde ?? '' },
      { name: t('Objekt'), wert: a.objekt ?? '' },
      { name: t('Anlage'), wert: [a.titel, a.typ !== a.titel ? a.typ : null].filter(Boolean).join(' · ') },
    ].filter((k) => k.wert),
    stand: t('Stand: {stand}', { stand: jetzt.toLocaleDateString(gebietsschema(), { day: '2-digit', month: '2-digit', year: 'numeric' }) }),
    wurzel: {
      titel: a.titel, symbol: inhalt(kachel.symbol), flaeche: kachel.flaeche, schrift: kachel.schrift, rand: kachel.rand,
      zusatz: `${gruppen} ${gruppen === 1 ? t(def.gruppe) : t(def.gruppeMehrzahl)} · ${aktive} ${aktive === 1 ? t(def.einzahl) : mehrzahl}`,
    },
    legende,
    aeste: aeste.map((x) => ({
      art: t(def.gruppe), name: x.name ?? t('nicht zugeordnet'), aktiv: x.aktiv,
      knoten: x.elemente.map((e) => {
        const f = farbe(e.elementart)
        const mangel = a.mangelJe.get(e.id)
        return { nummer: e.nummer, symbol: symbol(e.elementart), linie: f.linie, schrift: f.schrift, aktiv: e.aktiv, mangel: !mangel ? null : mangel.stufe >= 3 ? 'rot' : 'gelb' }
      }),
    })),
    fortsetzung: t('Fortsetzung'),
  }
}

/** Jetzt und der Tag (Ortszeit) als JJJJ-MM-TT für den Dateinamen */
function heute() {
  const jetzt = new Date()
  return { jetzt, tag: [jetzt.getFullYear(), jetzt.getMonth() + 1, jetzt.getDate()].map((n) => String(n).padStart(2, '0')).join('-') }
}

export function BaumExport({ disabled, anlageId, ...angaben }: Angaben & { anlageId: string; disabled?: boolean }) {
  const { ablegen, hinweis } = useExportAblage(anlageId)
  const [laeuft, setLaeuft] = useState<'pdf' | 'png' | null>(null)
  const [fehler, setFehler] = useState('')
  const exportieren = async (format: 'pdf' | 'png') => {
    setLaeuft(format)
    setFehler('')
    try {
      const { baumExportieren, symbolInhalt } = await import('./baumExportieren')
      const { jetzt, tag } = heute()
      const name = exportDateiname([t('Baum'), t(angaben.def.mehrzahl), angaben.kurz, angaben.objekt], tag)
      const datei = await baumExportieren(baumDaten(angaben, jetzt, symbolInhalt), format, name)
      herunterladen(datei, datei.name, datei.type)
      // In der Ablage ohne Datum im Namen: der nächste Export wird so zur neuen Fassung
      await ablegen(new File([datei], datei.name.replace(`_${tag}`, ''), { type: datei.type }))
    } catch (e) {
      setFehler(t('Export nicht möglich: {grund}', { grund: fehlertext(e) }))
    } finally {
      setLaeuft(null)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-baum-export>
      {([['pdf', t('Export PDF'), FileText], ['png', t('Export PNG'), FileImage]] as const).map(([format, text, symbol]) => (
        <button key={format} type="button" className="btn-sekundaer" disabled={disabled || laeuft !== null} aria-busy={laeuft === format} onClick={() => void exportieren(format)}>
          {createElement(symbol, { className: 'size-4', 'aria-hidden': true })}{laeuft === format ? t('wird erstellt …') : text}
        </button>
      ))}
      {fehler && <p role="alert" className="basis-full text-sm text-red-700">{fehler}</p>}
      {hinweis}
    </div>
  )
}
