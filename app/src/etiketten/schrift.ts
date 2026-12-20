// Druckschrift der Etiketten (Roboto aus pdfmake) für die Voransicht: damit misst und zeigt der Browser dieselben Zeilen wie das PDF.
import type { Messen } from './bogen'

export const DRUCKSCHRIFT = 'Etikett-Roboto'
const FETT = 500 // pdfmake druckt „bold“ mit Roboto Medium

let laufend: Promise<Messen> | null = null

const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer

/** Schrift einmal laden und eine Messfunktion (Breite in pt) liefern. */
export function druckschriftLaden(): Promise<Messen> {
  laufend ??= (async () => {
    const { default: vfs } = await import('pdfmake/build/vfs_fonts') as unknown as { default: Record<string, string> }
    for (const [datei, gewicht] of [['Roboto-Regular.ttf', 400], ['Roboto-Medium.ttf', FETT]] as const) {
      document.fonts.add(await new FontFace(DRUCKSCHRIFT, bytes(vfs[datei]), { weight: String(gewicht) }).load())
    }
    const ctx = document.createElement('canvas').getContext('2d')!
    // Bei 100 px messen und umrechnen: kleine Größen rundet der Browser
    return (text: string, groesse: number, fett: boolean) => {
      ctx.font = `${fett ? FETT : 400} 100px ${DRUCKSCHRIFT}`
      return (ctx.measureText(text).width * groesse) / 100
    }
  })()
  laufend.catch(() => { laufend = null })
  return laufend
}
