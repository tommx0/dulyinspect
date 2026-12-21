import { useEffect, useRef, useState } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs'
// legacy: läuft auch auf älteren iPhones und Tablets
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'
import { t } from '../lib/sprache'
import { Laden } from './ui'

/** Größte Fläche einer Seite in Pixeln – iPhones zeigen darüber hinaus ein leeres Bild */
const MAX_PIXEL = 12_000_000

/**
 * PDF in der App ansehen. Mit pdf.js statt in einem <iframe>: Android zeigt PDFs darin gar nicht, das iPhone nur die erste Seite.
 * Seiten werden erst gezeichnet, wenn sie in die Nähe des sichtbaren Bereichs kommen.
 */
export default function PdfAnsicht({ blob }: { blob: Blob }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [verhaeltnis, setVerhaeltnis] = useState(1.414)
  const [fehler, setFehler] = useState('')
  const [zoom, setZoom] = useState(1)
  const rahmen = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let weg = false
    const worker = new PdfWorker()
    GlobalWorkerOptions.workerPort = worker
    const basis = new URL('pdfjs/', document.baseURI).href
    let aufgabe: ReturnType<typeof getDocument> | undefined
    void (async () => {
      try {
        aufgabe = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useWasm: false, wasmUrl: `${basis}wasm/`, standardFontDataUrl: `${basis}standard_fonts/` })
        const d = await aufgabe.promise
        const v = (await d.getPage(1)).getViewport({ scale: 1 })
        if (weg) return
        setVerhaeltnis(v.height / v.width)
        setPdf(d)
      } catch (e) {
        if (!weg) setFehler((e as Error)?.name === 'PasswordException' ? t('Das PDF ist mit einem Passwort geschützt. Bitte herunterladen und dort öffnen.')
          : t('Das PDF lässt sich nicht anzeigen. Bitte herunterladen und dort öffnen.'))
      }
    })()
    return () => {
      weg = true
      void Promise.resolve(aufgabe?.destroy()).catch(() => undefined).finally(() => worker.terminate())
    }
  }, [blob])

  if (fehler) return <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{fehler}</p>
  if (!pdf) return <Laden />
  const stufe = (z: number) => setZoom(Math.min(4, Math.max(0.5, Math.round(z * 4) / 4)))
  return (
    <div className="space-y-2" data-pdf-seiten={pdf.numPages}>
      <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
        <span>{pdf.numPages === 1 ? t('1 Seite') : t('{n} Seiten', { n: pdf.numPages })}</span>
        <div className="flex items-center gap-1">
          <button type="button" className="btn-sekundaer px-2 py-1" onClick={() => stufe(zoom - 0.25)} disabled={zoom <= 0.5} aria-label={t('Verkleinern')}><ZoomOut className="size-4" aria-hidden /></button>
          <button type="button" className="min-w-14 text-center tabular-nums" onClick={() => setZoom(1)} title={t('Auf Breite einpassen')}>{Math.round(zoom * 100)} %</button>
          <button type="button" className="btn-sekundaer px-2 py-1" onClick={() => stufe(zoom + 0.25)} disabled={zoom >= 4} aria-label={t('Vergrößern')}><ZoomIn className="size-4" aria-hidden /></button>
        </div>
      </div>
      <div ref={rahmen} className="h-[65dvh] space-y-3 overflow-auto rounded-md bg-slate-200 p-2">
        {Array.from({ length: pdf.numPages }, (_, i) => <PdfSeite key={i} pdf={pdf} nr={i + 1} zoom={zoom} rahmen={rahmen} verhaeltnis={verhaeltnis} />)}
      </div>
    </div>
  )
}

function PdfSeite({ pdf, nr, zoom, rahmen, verhaeltnis }: {
  pdf: PDFDocumentProxy; nr: number; zoom: number; rahmen: React.RefObject<HTMLDivElement | null>
  /** Höhe zu Breite der ersten Seite, bis die eigene bekannt ist */
  verhaeltnis: number
}) {
  const huelle = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [nah, setNah] = useState(false)
  const [eigenes, setEigenes] = useState(verhaeltnis)

  useEffect(() => {
    const o = new IntersectionObserver((e) => setNah(e[e.length - 1].isIntersecting), { root: rahmen.current, rootMargin: '800px 0px' })
    o.observe(huelle.current!)
    return () => o.disconnect()
  }, [rahmen])

  useEffect(() => {
    const c = canvas.current!
    if (!nah) { c.width = c.height = 0; return }  // weit weg: Speicher freigeben
    let weg = false
    let zeichnen: RenderTask | undefined
    void (async () => {
      try {
        const seite = await pdf.getPage(nr)
        if (weg) return
        const v1 = seite.getViewport({ scale: 1 })
        setEigenes(v1.height / v1.width)
        const wunsch = (huelle.current!.clientWidth * Math.min(3, window.devicePixelRatio || 1)) / v1.width
        const v = seite.getViewport({ scale: Math.min(wunsch, Math.sqrt(MAX_PIXEL / (v1.width * v1.height))) })
        c.width = Math.floor(v.width)
        c.height = Math.floor(v.height)
        zeichnen = seite.render({ canvas: c, viewport: v })
        await zeichnen.promise
        c.dataset.fertig = 'ja'
      } catch { /* abgebrochen (Zoom, geschlossen) oder defekte Seite: bleibt weiß */ }
    })()
    return () => { weg = true; zeichnen?.cancel() }
  }, [pdf, nr, nah, zoom])

  return (
    <div ref={huelle} className="mx-auto bg-white shadow" style={{ width: `${zoom * 100}%`, aspectRatio: `1 / ${eigenes}` }}>
      <canvas ref={canvas} className="block h-full w-full" role="img" aria-label={t('Seite {n}', { n: nr })} />
    </div>
  )
}
