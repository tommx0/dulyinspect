// Baumdiagramm als PDF (Vektor, A4 quer) oder PNG herunterladen. Entsteht ganz im Browser, also auch ohne Netz.
// Aufteilung und Zeichnung: src/lib/baumExport.ts. Wird erst beim Export geladen.
import { zipSync } from 'fflate'
import type { LucideIcon } from 'lucide-react'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { baumLayout, pngFaktor, pngLayout, seitenHoehe, seiteSvg, type BaumDaten } from '../lib/baumExport'
import { herunterladen } from '../lib/csv'
import { t } from '../lib/sprache'
import { bereinigt } from '../protokoll/pdfDoc'

/** Inhalt eines Lucide-Symbols als SVG-Text (ohne das äußere <svg>). */
export function symbolInhalt(symbol: LucideIcon): string {
  const huelle = document.createElement('div')
  const wurzel = createRoot(huelle)
  flushSync(() => wurzel.render(createElement(symbol)))
  const inhalt = huelle.querySelector('svg')?.innerHTML ?? ''
  wurzel.unmount()
  return inhalt
}

const fuss = (seite: number, seiten: number) => t('Seite {seite} von {seiten}', { seite, seiten })

// A4 quer in Punkt; 0,72 pt je Pixel: Knoten rund 11 mm, Nummern gut 7 pt
const A4 = { breite: 841.89, hoehe: 595.28 }
const PT = 0.72

async function pdf(roh: BaumDaten): Promise<Blob> {
  const d = bereinigt(roh) // Zeichen, die der eingebetteten Schrift fehlen
  const l = baumLayout(d, { breite: Math.floor(A4.breite / PT), hoehe: Math.floor(A4.hoehe / PT) - 2, rand: 38 })
  const [{ default: pdfMake }, { default: vfs }] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')])
  pdfMake.addVirtualFileSystem(vfs)
  return pdfMake.createPdf({
    pageSize: 'A4', pageOrientation: 'landscape', pageMargins: 0, info: { title: `${d.ueberschrift} – ${d.wurzel.titel}` },
    content: l.seiten.map((_, i) => ({ svg: seiteSvg(d, l, i, { schrift: 'Roboto', fuss }), width: A4.breite, ...(i ? { pageBreak: 'before' as const } : {}) })),
  }).getBlob()
}

async function svgAlsPng(svg: string, breite: number, hoehe: number): Promise<Blob> {
  const faktor = pngFaktor(breite, hoehe)
  const bild = new Image()
  bild.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await bild.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(breite * faktor)
  canvas.height = Math.floor(hoehe * faktor)
  canvas.getContext('2d')!.drawImage(bild, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((fertig) => canvas.toBlob(fertig, 'image/png'))
  canvas.width = canvas.height = 0 // Speicher gleich freigeben (iOS)
  if (!blob) throw new Error(t('Das Bild ließ sich nicht erzeugen.'))
  return blob
}

/** Exportieren und herunterladen; sehr große Anlagen ergeben mehrere PNG in einer ZIP-Datei. */
export async function baumExportieren(d: BaumDaten, format: 'pdf' | 'png', name: string): Promise<void> {
  if (format === 'pdf') return herunterladen(await pdf(d), `${name}.pdf`, 'application/pdf')
  const l = pngLayout(d)
  const bilder: Blob[] = []
  for (let i = 0; i < l.seiten.length; i++) {
    bilder.push(await svgAlsPng(seiteSvg(d, l, i, { schrift: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", fuss }), l.mass.breite, seitenHoehe(l, i)))
  }
  if (bilder.length === 1) return herunterladen(bilder[0], `${name}.png`, 'image/png')
  const dateien: Record<string, Uint8Array> = {}
  for (const [i, b] of bilder.entries()) dateien[`${name}_${i + 1}.png`] = new Uint8Array(await b.arrayBuffer())
  herunterladen(zipSync(dateien, { level: 0 }) as Uint8Array<ArrayBuffer>, `${name}_PNG.zip`, 'application/zip')
}
