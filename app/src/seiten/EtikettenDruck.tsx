import QRCode from 'qrcode'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Fehler, Laden, Seite } from '../components/ui'
import { bogenAnzahl, bogenPdf, etikettAufteilung, FORMATE, SCHRIFTGROESSEN, standardGroessen, type Bogenformat, type BogenOptionen, type Etikett, type Messen } from '../etiketten/bogen'
import { EtikettVorschau } from '../etiketten/EtikettVorschau'
import { druckschriftLaden } from '../etiketten/schrift'
import { DIREKTE_ADRESSE, qrInhalt } from '../lib/etikett'
import { loggen } from '../lib/log'
import { melderCodesErzeugen, melderQrInhalt } from '../lib/melderCode'
import { fehlertext, supabase } from '../lib/supabase'
import { entschluesselt } from '../lib/entschluesselt'
import { seitenweise } from '../lib/seitenweise'
import { useAbfrage } from '../lib/useAbfrage'
import { tb } from '../lib/begriffe'
import { t, tIn, type Sprache } from '../lib/sprache'
import { Auswahl } from '../components/Auswahl'

const MAX = 240
const SPEICHER = 'tuerpruefung:etikettendruck'

/** App-Adresse für die QR-Codes – nie der Share-Link (dort ist die Kamera gesperrt). */
function standardAdresse(): string {
  const { origin, pathname } = window.location
  if (origin.includes('deploybase.eu') && !origin.includes('previews') && !origin.includes('sites')) return DIREKTE_ADRESSE
  return origin + pathname.replace(/index\.html$/, '')
}

type EtikettZeile = { id: string; anlage: { kunden_bezeichnung: string | null; objekt: { id: string; name: string; endkunde: { id: string; name: string } | null } | null } | null }
type Groessen = ReturnType<typeof standardGroessen>
type Mitdrucken = { firma: boolean; anschrift: boolean; telefon: boolean; email: boolean; web: boolean }
type Einstellung = {
  formatId: string; eigen: Bogenformat; versatzX: number; versatzY: number; zeile2: boolean
  mitdrucken: { anlage: Mitdrucken; melder: Mitdrucken }
  groessen: Record<string, Groessen> // je Etikettenformat, ohne Eintrag gilt die Vorbelegung nach Etikettengröße
}
// Auf den kleinen Melder-Etiketten ist neben dem Code kaum Platz, daher dort ohne Firmendaten vorbelegt
const MITDRUCKEN: Einstellung['mitdrucken'] = {
  anlage: { firma: true, anschrift: false, telefon: true, email: false, web: false },
  melder: { firma: false, anschrift: false, telefon: false, email: false, web: false },
}
const EIGEN: Bogenformat = { id: 'eigen', name: 'Eigenes Format', breite: 63.5, hoehe: 33.9, spalten: 3, zeilen: 8, abstandX: 2.5, abstandY: 0 }

function geladen(): Einstellung {
  try {
    const x = JSON.parse(localStorage.getItem(SPEICHER) ?? 'null') as Einstellung | null
    // Einstellungen älterer Versionen ergänzen: Fehlt eine Angabe, gilt ihre Vorbelegung
    if (x) return {
      ...x, eigen: { ...EIGEN, ...x.eigen }, groessen: x.groessen ?? {},
      mitdrucken: { anlage: { ...MITDRUCKEN.anlage, ...x.mitdrucken?.anlage }, melder: { ...MITDRUCKEN.melder, ...x.mitdrucken?.melder } },
    }
  } catch { /* nicht verfügbar */ }
  return { formatId: FORMATE[0].id, eigen: EIGEN, versatzX: 0, versatzY: 0, zeile2: true, mitdrucken: MITDRUCKEN, groessen: {} }
}

/** Zwei Zeilen für kleine Etiketten: M4F7K2QXD3 → „M4F7K“ / „2QXD3“ */
const codeZeilen = (code: string) => `${code.slice(0, 5)}\n${code.slice(5)}`

/**
 * Etiketten-Druckbögen (PDF in exakten Maßen). Mit ?art=melder die eigenen Melder-Etiketten: die Codes entstehen hier
 * und gehören erst zu einem Melder, wenn er sie beim ersten Scan zugewiesen bekommt.
 */
export default function EtikettenDruck() {
  const melder = useSearchParams()[0].get('art') === 'melder'
  const [codes, setCodes] = useState<string[]>([])
  const [codeAnzahl, setCodeAnzahl] = useState(30)
  const [e, setE] = useState<Einstellung>(geladen)
  const [adresse, setAdresse] = useState(standardAdresse)
  const [filter, setFilter] = useState<'frei' | 'zugeordnet' | 'alle'>('frei')
  const [suche, setSuche] = useState('')
  const [auswahl, setAuswahl] = useState<Set<string> | null>(null)
  const [start, setStart] = useState(1)
  const [freitext, setFreitext] = useState('')
  const [probedruck, setProbedruck] = useState(false)
  const [pdf, setPdf] = useState<{ url: string; name: string } | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')

  useEffect(() => { try { localStorage.setItem(SPEICHER, JSON.stringify(e)) } catch { /* egal */ } }, [e])
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf.url) }, [pdf])
  // Ohne Druckschrift (z. B. offline) zeigt die Voransicht geschätzte Umbrüche
  const [messen, setMessen] = useState<Messen>()
  useEffect(() => { druckschriftLaden().then((m) => setMessen(() => m), () => {}) }, [])

  const format = e.formatId === 'eigen' ? e.eigen : FORMATE.find((f) => f.id === e.formatId) ?? FORMATE[0]
  const jeBogen = format.spalten * format.zeilen

  const firma = useAbfrage(() => supabase.from('firma').select('name, strasse, plz, ort, telefon, email, web, mandantencode, protokoll_sprache').single())
  const liste = useAbfrage(async () => ({ data: await seitenweise<EtikettZeile>((von, bis) => {
    let q = supabase.from('etikett')
      .select('id, anlage:anlage!etikett_anlage_fk(kunden_bezeichnung, objekt(id, name, endkunde(id, name)))')
      .order('erstellt_am').order('id').range(von, bis)
    if (filter === 'zugeordnet') q = q.not('anlage_id', 'is', null)
    if (filter === 'frei') q = q.is('anlage_id', null)
    return entschluesselt('etikett', q)
  }), error: null }), [filter])

  const etiketten = useMemo(() => (liste.daten ?? []).filter((x) =>
    `${x.id} ${x.anlage?.kunden_bezeichnung ?? ''} ${x.anlage?.objekt?.name ?? ''} ${x.anlage?.objekt?.endkunde?.name ?? ''}`.toLowerCase().includes(suche.toLowerCase())), [liste.daten, suche])
  const gewaehlt = auswahl ?? new Set(etiketten.slice(0, jeBogen).map((x) => x.id))
  const zuDrucken = etiketten.filter((x) => gewaehlt.has(x.id)).slice(0, MAX)
  const anzahl = melder ? codes.length : zuDrucken.length

  const setzeEigen = (k: keyof Bogenformat, v: number) => { setE({ ...e, eigen: { ...e.eigen, [k]: v } }); setPdf(null) }
  const umschalten = (id: string) => {
    const neu = new Set(gewaehlt)
    if (neu.has(id)) neu.delete(id)
    else neu.add(id)
    setAuswahl(neu)
    setPdf(null)
  }

  // Aufdruck in der Sprache der Protokolle (Einstellungen › Firmendaten), nicht der Oberfläche
  const druckSprache: Sprache = firma.daten?.protokoll_sprache === 'en' ? 'en' : 'de'

  const art = melder ? 'melder' : 'anlage'
  const mit = e.mitdrucken[art]
  const ort = [firma.daten?.plz, firma.daten?.ort].filter(Boolean).join(' ')
  const firmendaten: [keyof Mitdrucken, string, string | null | undefined][] = [
    ['firma', t('Firmenname'), firma.daten?.name],
    ['anschrift', t('Anschrift'), [firma.daten?.strasse, ort].filter(Boolean).join(', ')],
    ['telefon', t('Telefon'), firma.daten?.telefon],
    ['email', t('E-Mail'), firma.daten?.email],
    ['web', t('Website'), firma.daten?.web],
  ]
  const groessen = { ...standardGroessen(format), ...e.groessen[format.id] }
  const setzeGroesse = (x: Partial<Groessen>) => { setE({ ...e, groessen: { ...e.groessen, [format.id]: { ...groessen, ...x } } }); setPdf(null) }
  const optionen: BogenOptionen = {
    format, startPosition: start, versatzX: e.versatzX, versatzY: e.versatzY, probedruck, sprache: druckSprache,
    firma: firma.daten?.name ?? '', mandantencode: firma.daten?.mandantencode,
    firmaGroesse: mit.firma ? groessen.firma : null, freitext, freitextGroesse: groessen.freitext, messen,
    anschrift: mit.anschrift ? { strasse: firma.daten?.strasse, ort } : null, telefon: mit.telefon ? firma.daten?.telefon : null,
    email: mit.email ? firma.daten?.email : null, web: mit.web ? firma.daten?.web : null,
    angabenGroesse: groessen.angaben,
  }
  const melderEtikett = (c: string): Etikett => ({ id: c, anzeige: codeZeilen(c), hinweis: tIn(druckSprache, 'Melder-Code'), zeile2: null, qr: '' })
  const ohneQr: Etikett[] = melder ? codes.map(melderEtikett) : zuDrucken.map((x) => ({
    id: x.id, qr: '', zeile2: e.zeile2 && x.anlage ? [x.anlage.kunden_bezeichnung, x.anlage.objekt?.name].filter(Boolean).join(' · ') : null,
  }))
  const qrBild = (id: string) => QRCode.toDataURL((melder ? melderQrInhalt : qrInhalt)(adresse, id, firma.daten?.mandantencode), { margin: 1, errorCorrectionLevel: 'M', width: 300 })

  // Voransicht: das erste Etikett, auf das nicht alles passt, sonst das erste gewählte, ohne Auswahl ein Beispiel
  const zuVoll = ohneQr.find((x) => !etikettAufteilung(x, optionen).passt)
  const muster = zuVoll ?? ohneQr[0] ?? (melder ? melderEtikett('M4F7K2QXD3') : { id: 'PK-0000427', qr: '' })
  const gekuerzt = !etikettAufteilung(muster, optionen).passt
  const [musterQr, setMusterQr] = useState('')
  useEffect(() => {
    let aktiv = true
    qrBild(muster.id).then((x) => { if (aktiv) setMusterQr(x) }, () => { if (aktiv) setMusterQr('') })
    return () => { aktiv = false }
  }, [muster.id, adresse, melder, firma.daten?.mandantencode]) // eslint-disable-line react-hooks/exhaustive-deps

  const erstellen = async () => {
    setLaeuft(true)
    setFehler('')
    try {
      const daten = await Promise.all(ohneQr.map(async (x) => ({ ...x, qr: await qrBild(x.id) })))
      const doc = bogenPdf(daten, { ...optionen, messen: await druckschriftLaden().catch(() => undefined) })
      const [{ default: pdfMake }, { default: vfs }] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')])
      pdfMake.addVirtualFileSystem(vfs)
      const blob = await pdfMake.createPdf(doc).getBlob()
      const ids = daten.map((x) => x.id)
      setPdf({ url: URL.createObjectURL(blob), name: `${melder ? 'Melder-Etiketten' : 'Etiketten'}_${ids[0] ?? ''}_${ids.at(-1) ?? ''}${probedruck ? '_Probedruck' : ''}.pdf` })
      void loggen(melder ? 'Melder-Etiketten-PDF erzeugt' : 'Etiketten-PDF erzeugt', `${ids.length} Etikett(en) ${ids[0] ?? ''} bis ${ids.at(-1) ?? ''}, ${format.name}${probedruck ? ', Probedruck' : ''}`)
    } catch (err) {
      setFehler(fehlertext(err))
    } finally {
      setLaeuft(false)
    }
  }

  const zahl = (wert: string) => Number(wert.replace(',', '.')) || 0

  return (
    <Seite titel={melder ? t('Melder-Etiketten drucken') : t('Etiketten drucken')} zurueck={{ zu: '/etiketten', text: t('Etiketten') }}>
      <section className="karte space-y-3 p-4">
        <h2 className="font-semibold">{t('1. Bogen')}</h2>
        <div>
          <label htmlFor="format">{t('Etikettenformat (A4)')}</label>
          <Auswahl id="format" value={e.formatId} onChange={(x) => { setE({ ...e, formatId: x.target.value }); setStart(1); setPdf(null) }}>
            {FORMATE.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            <option value="eigen">{t('Eigenes Format …')}</option>
          </Auswahl>
        </div>
        {e.formatId === 'eigen' && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            {([['breite', t('Breite mm')], ['hoehe', t('Höhe mm')], ['spalten', t('Spalten')], ['zeilen', t('Zeilen')], ['abstandX', t('Abstand X mm')], ['abstandY', t('Abstand Y mm')]] as const).map(([k, l]) => (
              <div key={k}><label htmlFor={`eigen-${k}`}>{l}</label><input id={`eigen-${k}`} inputMode="decimal" value={String(e.eigen[k])} onChange={(x) => setzeEigen(k, zahl(x.target.value))} /></div>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="start">{t('Erstes freies Feld (angebrochener Bogen)')}</label>
            <input id="start" type="number" min={1} max={jeBogen} value={start} onChange={(x) => { setStart(Math.min(jeBogen, Math.max(1, Number(x.target.value) || 1))); setPdf(null) }} />
          </div>
          <div>
            <label htmlFor="versatz-x">{t('Druckerversatz nach rechts (mm)')}</label>
            <input id="versatz-x" inputMode="decimal" value={String(e.versatzX)} onChange={(x) => { setE({ ...e, versatzX: zahl(x.target.value) }); setPdf(null) }} />
          </div>
          <div>
            <label htmlFor="versatz-y">{t('Druckerversatz nach unten (mm)')}</label>
            <input id="versatz-y" inputMode="decimal" value={String(e.versatzY)} onChange={(x) => { setE({ ...e, versatzY: zahl(x.target.value) }); setPdf(null) }} />
          </div>
        </div>
        {/* Bogenvorschau: belegte Felder grau, zu bedruckende gelb – Klick setzt das erste freie Feld */}
        <div className="grid max-w-56 gap-0.5 rounded border border-slate-300 bg-white p-1" style={{ gridTemplateColumns: `repeat(${format.spalten}, 1fr)` }}>
          {Array.from({ length: jeBogen }, (_, i) => (
            <button key={i} type="button" onClick={() => { setStart(i + 1); setPdf(null) }} aria-label={t('Ab Feld {n} drucken', { n: i + 1 })}
              className={`h-3 rounded-sm ${i + 1 < start ? 'bg-slate-300' : i + 1 < start + anzahl ? 'bg-akzent' : 'bg-slate-100'}`} />
          ))}
        </div>
        <p className="text-xs text-slate-500">{t('Die Ränder sind aus den Etikettenmaßen berechnet. Vor dem ersten Druck auf Etiketten: Probedruck auf Normalpapier, gegen den Bogen halten und ggf. den Versatz anpassen. Die Einstellungen merkt sich dieses Gerät.')}</p>
      </section>

      {melder ? (
        <section className="karte space-y-3 p-4" data-melder-codes>
          <h2 className="font-semibold">{t('2. Melder-Codes')}</h2>
          <p className="text-sm text-slate-600">
            {t('Die Codes entstehen hier im Browser und werden nicht gespeichert. Sie gehören erst zu einem Melder, wenn er einen beim ersten Scan („Melder scannen“ in der Prüfung) zugewiesen bekommt. Jeden Bogen nur einmal ausdrucken: Dieselben Codes ein zweites Mal ergäben doppelte Etiketten.')}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-32">
              <label htmlFor="code-anzahl">{t('Anzahl')}</label>
              <input id="code-anzahl" type="number" min={1} max={MAX} value={codeAnzahl}
                onChange={(x) => setCodeAnzahl(Math.min(MAX, Math.max(1, Number(x.target.value) || 1)))} />
            </div>
            <button className="btn-sekundaer" onClick={() => { setCodes(melderCodesErzeugen(codeAnzahl)); setPdf(null) }}>
              {codes.length ? t('Neue Codes erzeugen') : t('Codes erzeugen')}
            </button>
            <span className="text-sm text-slate-500">
              {codes.length ? t('{n} Codes · {bogen} Bogen', { n: codes.length, bogen: bogenAnzahl(format, codes.length, start) }) : t('noch keine Codes')}
            </span>
          </div>
          {codes.length > 0 && <p className="font-mono text-xs text-slate-600" data-code-bereich>{codes[0]} … {codes[codes.length - 1]}</p>}
          <p className="text-xs text-slate-500">
            {t('Für Melder eignen sich die kleinen Formate (38,1 × 21,2 mm oder 48,5 × 25,4 mm). Der Code steht in zwei Zeilen neben dem QR-Code und lässt sich zur Not eintippen.')}
          </p>
          <div>
            <label htmlFor="adresse">{t('App-Adresse im QR-Code')}</label>
            <input id="adresse" value={adresse} onChange={(x) => { setAdresse(x.target.value); setPdf(null) }} className="font-mono text-sm" />
          </div>
        </section>
      ) : (
      <section className="karte space-y-3 p-4">
        <h2 className="font-semibold">{t('2. Etiketten')}</h2>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {(['frei', 'zugeordnet', 'alle'] as const).map((f) => (
            <label key={f} className="flex items-center gap-1 font-normal">
              <input type="radio" name="filter" checked={filter === f} onChange={() => { setFilter(f); setAuswahl(null); setPdf(null) }} />
              {f === 'zugeordnet' ? tb('mit Tür') : f === 'frei' ? t('frei (neu)') : t('alle')}
            </label>
          ))}
          <input type="search" className="mt-0 max-w-56" placeholder={t('Objekt, Kunde, ID …')} value={suche} onChange={(x) => { setSuche(x.target.value); setAuswahl(null); setPdf(null) }} aria-label={t('Etiketten filtern')} />
          <button className="link" onClick={() => { setAuswahl(new Set(etiketten.slice(0, MAX).map((x) => x.id))); setPdf(null) }}>{t('alle wählen')}</button>
          <button className="link" onClick={() => { setAuswahl(new Set()); setPdf(null) }}>{t('keine')}</button>
          <span className="text-slate-500">{t('{n} gewählt · {bogen} Bogen', { n: zuDrucken.length, bogen: bogenAnzahl(format, zuDrucken.length, start) })}</span>
        </div>
        <Fehler text={liste.fehler} />
        {liste.laedt ? <Laden /> : (
          <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto">
            {etiketten.map((x) => (
              <label key={x.id} title={x.anlage ? `${x.anlage.kunden_bezeichnung ?? ''} ${x.anlage.objekt?.name ?? ''}` : t('frei')}
                className={`flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-normal ${gewaehlt.has(x.id) ? 'border-marke bg-akzent-hell' : 'border-slate-200 bg-white'}`}>
                <input type="checkbox" checked={gewaehlt.has(x.id)} onChange={() => umschalten(x.id)} />
                {x.id}
              </label>
            ))}
            {etiketten.length === 0 && <p className="text-sm text-slate-500">{t('Keine Etiketten. Neue IDs unter „Etiketten“ erzeugen.')}</p>}
          </div>
        )}
        <label className="flex items-center gap-2 font-normal"><input type="checkbox" checked={e.zeile2} onChange={(x) => { setE({ ...e, zeile2: x.target.checked }); setPdf(null) }} /> {tb('Türbezeichnung und Objekt mitdrucken (bei zugeordneten Etiketten)')}</label>
        <div>
          <label htmlFor="adresse">{t('App-Adresse im QR-Code')}</label>
          <input id="adresse" value={adresse} onChange={(x) => { setAdresse(x.target.value); setPdf(null) }} className="font-mono text-sm" />
        </div>
      </section>
      )}

      <section className="karte space-y-3 p-4" data-aufdruck>
        <h2 className="font-semibold">{t('3. Aufdruck')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3">
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">{t('Aus den Firmendaten mitdrucken')}</legend>
              {firmendaten.map(([k, name, wert]) => (
                <label key={k} className="flex items-center gap-2 font-normal">
                  <input type="checkbox" checked={mit[k] && !!wert} disabled={!wert}
                    onChange={(x) => { setE({ ...e, mitdrucken: { ...e.mitdrucken, [art]: { ...mit, [k]: x.target.checked } } }); setPdf(null) }} />
                  <span>{name} <span className="text-slate-500">({wert || t('nicht hinterlegt')})</span></span>
                </label>
              ))}
            </fieldset>
            <div>
              <label htmlFor="freitext">{t('Freitext (auf allen Etiketten)')}</label>
              <textarea id="freitext" rows={3} maxLength={500} value={freitext} onChange={(x) => { setFreitext(x.target.value); setPdf(null) }} />
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              {([['firma', t('Schriftgröße Firmenname'), mit.firma], ['freitext', t('Schriftgröße Freitext'), true],
                ['angaben', t('Schriftgröße Kontaktdaten'), mit.anschrift || mit.telefon || mit.email || mit.web]] as const).map(([k, name, aktiv]) => (
                <div key={k}>
                  <label htmlFor={`${k}-groesse`}>{name}</label>
                  <Auswahl id={`${k}-groesse`} value={groessen[k]} disabled={!aktiv} onChange={(x) => setzeGroesse({ [k]: Number(x.target.value) })}>
                    {SCHRIFTGROESSEN.map((g) => <option key={g} value={g}>{t('{n} pt', { n: g })}</option>)}
                  </Auswahl>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{t('Voransicht (vergrößert)')}</p>
            <EtikettVorschau etikett={{ ...muster, qr: musterQr }} optionen={optionen} beschriftung={t('Voransicht des Etiketts {id}', { id: muster.id })} />
            {gekuerzt && <p role="status" className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">{t('Der Text passt nicht ganz auf das Etikett und wird gekürzt gedruckt. Kleinere Schrift wählen, Text kürzen oder ein größeres Etikettenformat nehmen.')}</p>}
          </div>
        </div>
      </section>

      <section className="karte space-y-3 p-4">
        <h2 className="font-semibold">{t('4. Drucken')}</h2>
        <label className="flex items-center gap-2 font-normal"><input type="checkbox" checked={probedruck} onChange={(x) => { setProbedruck(x.target.checked); setPdf(null) }} /> {t('Probedruck mit Rahmen (auf Normalpapier)')}</label>
        <Fehler text={fehler} />
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primaer" disabled={laeuft || anzahl === 0 || !firma.daten} onClick={() => void erstellen()}>{laeuft ? t('Erstelle PDF …') : t('PDF erstellen')}</button>
          {pdf && <a className="btn-sekundaer" href={pdf.url} target="_blank" rel="noreferrer" data-etiketten-pdf>{t('PDF öffnen')}</a>}
        </div>
        <p className="text-xs text-slate-500">{t('Im Druckdialog')} <strong>{t('„Tatsächliche Größe“ / 100 %')}</strong> {t('wählen, nicht „An Seite anpassen“ – sonst verschieben sich die Etiketten.')}</p>
      </section>
    </Seite>
  )
}
