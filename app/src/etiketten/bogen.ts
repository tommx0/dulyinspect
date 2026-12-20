// Etiketten-Druckbögen in exakten Maßen (A4). Reine Funktionen → in Node testbar.
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces'
import { etikettAnzeige } from '../lib/etikett'
import { t, tIn, type Sprache } from '../lib/sprache'

export interface Bogenformat {
  id: string
  name: string
  breite: number // mm je Etikett
  hoehe: number
  spalten: number
  zeilen: number
  abstandX: number // mm zwischen Spalten
  abstandY: number // mm zwischen Zeilen
}

/**
 * Vorlagen gängiger A4-Bögen. Ränder werden symmetrisch berechnet – bitte vor dem ersten Druck
 * mit dem Probedruck (Normalpapier, Rahmen) gegen den echten Bogen halten.
 */
export const FORMATE: Bogenformat[] = [
  { id: '63x34', name: t('63,5 × 33,9 mm · 24 je Bogen (z. B. Avery Zweckform L4773 wetterfest / L7159)'), breite: 63.5, hoehe: 33.9, spalten: 3, zeilen: 8, abstandX: 2.5, abstandY: 0 },
  { id: '99x42', name: t('99,1 × 42,3 mm · 12 je Bogen (z. B. Avery Zweckform L4776 wetterfest)'), breite: 99.1, hoehe: 42.3, spalten: 2, zeilen: 6, abstandX: 2.5, abstandY: 0 },
  { id: '70x36', name: t('70 × 36 mm · 24 je Bogen (randlos, z. B. Avery Zweckform 3475)'), breite: 70, hoehe: 36, spalten: 3, zeilen: 8, abstandX: 0, abstandY: 0 },
  { id: '48x25', name: t('48,5 × 25,4 mm · 40 je Bogen (klein, für Melder)'), breite: 48.5, hoehe: 25.4, spalten: 4, zeilen: 10, abstandX: 0, abstandY: 0 },
  { id: '38x21', name: t('38,1 × 21,2 mm · 65 je Bogen (klein, für Melder)'), breite: 38.1, hoehe: 21.2, spalten: 5, zeilen: 13, abstandX: 2.5, abstandY: 0 },
  { id: '70x42', name: t('70 × 42,3 mm · 21 je Bogen (randlos, z. B. Avery Zweckform 3652)'), breite: 70, hoehe: 42.3, spalten: 3, zeilen: 7, abstandX: 0, abstandY: 0 },
  { id: '99x57', name: t('99,1 × 57 mm · 10 je Bogen (groß, z. B. Avery Zweckform L7173)'), breite: 99.1, hoehe: 57, spalten: 2, zeilen: 5, abstandX: 2.5, abstandY: 0 },
  { id: '99x68', name: t('99,1 × 67,7 mm · 8 je Bogen (groß, z. B. Avery Zweckform L4715 wetterfest / L7165)'), breite: 99.1, hoehe: 67.7, spalten: 2, zeilen: 4, abstandX: 2.5, abstandY: 0 },
  { id: '105x74', name: t('105 × 74 mm · 8 je Bogen (groß, randlos, z. B. Avery Zweckform 3427)'), breite: 105, hoehe: 74, spalten: 2, zeilen: 4, abstandX: 0, abstandY: 0 },
  { id: '99x93', name: t('99,1 × 93,1 mm · 6 je Bogen (sehr groß, z. B. Avery Zweckform L7166)'), breite: 99.1, hoehe: 93.1, spalten: 2, zeilen: 3, abstandX: 2.5, abstandY: 0 },
  { id: '99x139', name: t('99,1 × 139 mm · 4 je Bogen (sehr groß, z. B. Avery Zweckform L4774 wetterfest)'), breite: 99.1, hoehe: 139, spalten: 2, zeilen: 2, abstandX: 2.5, abstandY: 0 },
  { id: '105x148', name: t('105 × 148 mm · 4 je Bogen (sehr groß, randlos, z. B. Avery Zweckform 3483)'), breite: 105, hoehe: 148, spalten: 2, zeilen: 2, abstandX: 0, abstandY: 0 },
]

export interface Etikett {
  id: string
  zeile2?: string | null // z. B. Türbezeichnung
  qr: string // data:-URL des QR-Codes
  anzeige?: string // gedruckter Text statt der ID, Zeilenumbruch erlaubt (Melder-Codes)
  hinweis?: string // Zeile unter dem Code statt „Prüfetikett – nicht entfernen“
}

export interface BogenOptionen {
  format: Bogenformat
  startPosition?: number // 1-basiert: erstes freies Feld auf dem ersten Bogen
  versatzX?: number // mm Korrektur für den Drucker
  versatzY?: number
  probedruck?: boolean // Rahmen um jedes Feld, zum Ausrichten auf Normalpapier
  firma: string
  mandantencode?: string | null // steht immer klein auf dem Etikett: hinter dem Hinweis, sonst in eigener Zeile ganz unten
  /** Sprache des Aufdrucks: die der Protokolle dieser Instanz (firma.protokoll_sprache), ohne Angabe Deutsch */
  sprache?: Sprache
  /** Schriftgröße (pt) des Firmennamens in eigener Zeile oben; ohne Angabe wird er nicht gedruckt */
  firmaGroesse?: number | null
  /** Eigener Text auf allen Etiketten, Zeilenumbrüche erlaubt */
  freitext?: string | null
  freitextGroesse?: number // pt
  /** Weitere Firmendaten, je Angabe eine eigene Zeile unten; ohne Angabe nicht gedruckt */
  anschrift?: { strasse?: string | null; ort?: string | null } | null
  telefon?: string | null
  email?: string | null
  web?: string | null
  angabenGroesse?: number // pt
  /** Textbreite in pt; ohne Angabe geschätzt. Der Browser misst mit der Druckschrift (schrift.ts). */
  messen?: Messen
}

export type Messen = (text: string, groesse: number, fett: boolean) => number

/** Wählbare Schriftgrößen (pt) für Firmenname und Freitext */
export const SCHRIFTGROESSEN = [5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28]

/** Feste Schriftgrößen und Abstände (pt) nach Etikettengröße, dazu die Vorbelegung für Firmenname, Freitext und weitere Firmendaten */
function stufe(f: Bogenformat) {
  if (f.breite >= 90 && f.hoehe >= 110) return { id: 30, zeile2: 14, klein: 10, luft: 3, zeilen2: 2, firma: 18, freitext: 14, angaben: 10 }
  if (f.breite >= 90 && f.hoehe >= 80) return { id: 26, zeile2: 12, klein: 8, luft: 3, zeilen2: 2, firma: 14, freitext: 12, angaben: 9 }
  if (f.breite >= 90 && f.hoehe >= 60) return { id: 22, zeile2: 11, klein: 8, luft: 2, zeilen2: 2, firma: 14, freitext: 11, angaben: 8 }
  if (f.breite >= 90 && f.hoehe >= 55) return { id: 18, zeile2: 10, klein: 7, luft: 2, zeilen2: 2, firma: 12, freitext: 9, angaben: 7 }
  if (f.breite >= 90) return { id: f.hoehe >= 40 ? 15 : 12, zeile2: 7.5, klein: 6, luft: 1, zeilen2: 1, firma: 10, freitext: 9, angaben: 6 }
  const id = f.hoehe >= 40 ? 15 : 12
  if (f.breite >= 50) return { id, zeile2: 6.5, klein: 5.5, luft: 1, zeilen2: 1, firma: 8, freitext: 7, angaben: 6 }
  return { id, zeile2: 6.5, klein: 5.5, luft: 1, zeilen2: 1, firma: 5, freitext: 5, angaben: 5 }
}

/** Vorbelegte Schriftgrößen (pt), passend zur Etikettengröße */
export function standardGroessen(f: Bogenformat) {
  const { firma, freitext, angaben } = stufe(f)
  return { firma, freitext, angaben }
}

export const MM = 72 / 25.4 // pt je mm
const A4 = { breite: 210, hoehe: 297 }

export function raender(f: Bogenformat) {
  return {
    links: (A4.breite - f.spalten * f.breite - (f.spalten - 1) * f.abstandX) / 2,
    oben: (A4.hoehe - f.zeilen * f.hoehe - (f.zeilen - 1) * f.abstandY) / 2,
  }
}

/** Position (mm, linke obere Ecke) des n-ten Feldes (0-basiert) auf einem Bogen. */
export function feldPosition(f: Bogenformat, n: number, versatzX = 0, versatzY = 0) {
  const { links, oben } = raender(f)
  const spalte = n % f.spalten
  const zeile = Math.floor(n / f.spalten)
  return { x: links + spalte * (f.breite + f.abstandX) + versatzX, y: oben + zeile * (f.hoehe + f.abstandY) + versatzY }
}

export function bogenAnzahl(f: Bogenformat, anzahl: number, start = 1) {
  return Math.ceil((anzahl + start - 1) / (f.spalten * f.zeilen))
}

/** Zeilenhöhe und Grundlinie von Roboto (Schrift von pdfmake) je pt Schriftgröße */
export const ZEILENHOEHE = 1.1719
export const GRUNDLINIE = 0.9277

/** Ungefähre Breite in Roboto nach Zeichengruppen – bis die Schrift geladen ist. */
const schaetzen: Messen = (text, groesse, fett) =>
  [...text].reduce((b, c) => b + (/[ .,:;'|!iIjl·-]/.test(c) ? 0.26 : /[tfr()/"]/.test(c) ? 0.35 : /[mMW@—]/.test(c) ? 0.88 : /[A-ZÄÖÜw%–]/.test(c) ? 0.65 : 0.55), 0) * groesse * (fett ? 1.01 : 1)

/** Text auf eine Breite (pt) umbrechen: an Leerzeichen, zu lange Wörter mittendrin. Eigene Zeilenumbrüche bleiben. */
export function umbrechen(text: string, breite: number, passt: (zeile: string, breite: number) => boolean): string[] {
  const zeilen: string[] = []
  for (const absatz of text.trim().split(/\r?\n/)) {
    let zeile = ''
    for (const wort of absatz.split(/\s+/).filter(Boolean)) {
      if (passt(zeile ? `${zeile} ${wort}` : wort, breite)) { zeile = zeile ? `${zeile} ${wort}` : wort; continue }
      if (zeile) zeilen.push(zeile)
      zeile = ''
      for (const c of wort) {
        if (zeile && !passt(zeile + c, breite)) { zeilen.push(zeile); zeile = '' }
        zeile += c
      }
    }
    zeilen.push(zeile)
  }
  return zeilen
}

export interface Textblock {
  art: 'firma' | 'id' | 'zeile2' | 'freitext' | 'hinweis' | 'angaben' | 'code'
  zeilen: string[]
  groesse: number // pt
  fett?: boolean
  grau?: boolean
  abstand: number // pt über dem Block
  sperrung?: number // pt Zeichenabstand
}

export interface Aufteilung {
  qr: { x: number; y: number; groesse: number } // mm ab linker oberer Ecke des Etiketts
  text: { x: number; y: number; breite: number } // mm
  mittig: boolean // Hochformat: Text zentriert unter dem QR-Code statt daneben
  bloecke: Textblock[]
  /** false: Firmenname, Freitext oder weitere Firmendaten sind gekürzt, weil der Platz nicht reicht */
  passt: boolean
}

/**
 * Was wo auf dem Etikett steht – gemeinsame Grundlage für PDF und Voransicht, damit beide dasselbe zeigen.
 * Nummer, Bezeichnung, Hinweis und Mandantencode haben Vorrang; Firmenname, Freitext und weitere Firmendaten teilen sich den übrigen Platz.
 * Ab 55 mm Höhe steht der Text senkrecht mittig, im Hochformat unter dem QR-Code.
 */
export function etikettAufteilung(e: Etikett, o: BogenOptionen): Aufteilung {
  const f = o.format
  const st = stufe(f)
  const gross = f.breite >= 90 && f.hoehe >= 55
  const hoch = f.hoehe > f.breite * 1.1
  const rand = gross ? 4 : Math.min(2.5, f.hoehe * 0.08) // mm Innenabstand
  const qr = hoch ? Math.min(f.breite - 2 * rand, f.hoehe * 0.45) : Math.min(f.hoehe - 2 * rand, f.breite * 0.45)
  const spalt = gross ? 3 : 2 // mm zwischen QR-Code und Text
  const textBreite = f.breite - 2 * rand - (hoch ? 0 : qr + spalt)
  const klein = f.breite < 90
  const messen = o.messen ?? schaetzen
  const zeilen = (text: string, groesse: number, fett = false) =>
    umbrechen(text, textBreite * MM, (z, b) => messen(z, groesse, fett) <= b)
  const id = (e.anzeige ?? etikettAnzeige(e.id)).split('\n')
  // Längere IDs (PK-000 0427) verkleinern, damit sie neben dem QR-Code in einer Zeile bleiben
  // Melder-Codes bestehen aus breiten Großbuchstaben und Ziffern (WWWWW ist der ungünstigste Fall), daher ein Zeichen = 1 Schrifthöhe
  const idGroesse = Math.min(st.id, (textBreite * MM) / (Math.max(...id.map((z) => z.length)) * (e.anzeige ? 1 : 0.64)))
  const firma = o.firmaGroesse ? o.firma.trim() : ''

  const block = (art: Textblock['art'], text: string | null | undefined, groesse: number, rest: Partial<Textblock> = {}): Textblock[] =>
    text?.trim() ? [{ art, zeilen: zeilen(text, groesse, rest.fett), groesse, abstand: 0, ...rest }] : []
  // Anschrift in einer Zeile, wenn sie passt, sonst nach der Straße umbrechen (nicht zwischen PLZ und Ort)
  const angabenGroesse = o.angabenGroesse ?? st.angaben
  const anschrift = [o.anschrift?.strasse, o.anschrift?.ort].map((x) => x?.trim()).filter(Boolean)
  const angaben = [
    anschrift.join(zeilen(anschrift.join(', '), angabenGroesse).length > 1 ? '\n' : ', '),
    o.telefon?.trim(),
    o.email?.trim(),
    o.web?.trim().replace(/^https?:\/\//i, '').replace(/\/$/, ''),
  ].filter(Boolean).join('\n')
  // Der Mandantencode steht hinter dem Hinweis, wenn das keine Zeile mehr kostet. Nicht hinter „Melder-Code“: Dort sähe er wie der Code des Melders aus.
  const hinweis = e.hinweis ?? tIn(o.sprache ?? 'de', 'Prüfetikett – nicht entfernen')
  const mitCode = [hinweis, o.mandantencode].filter(Boolean).join(' · ')
  const codeDahinter = !e.hinweis && zeilen(mitCode, st.klein).length === zeilen(hinweis, st.klein).length
  const hoehe = (b: Textblock, n = b.zeilen.length) => b.abstand + n * b.groesse * ZEILENHOEHE

  const bloecke: Textblock[] = [
    ...block('firma', firma, o.firmaGroesse ?? 0, { fett: true }),
    { art: 'id', zeilen: id, groesse: idGroesse, fett: true, abstand: firma ? st.luft : 0, sperrung: e.anzeige ? 0 : 0.3 },
    ...block('zeile2', e.zeile2, st.zeile2, { abstand: st.luft }).map((b) => ({ ...b, zeilen: b.zeilen.slice(0, st.zeilen2) })),
    ...block('freitext', o.freitext, o.freitextGroesse ?? st.freitext, { abstand: 1.5 * st.luft }),
    ...block('hinweis', codeDahinter ? mitCode : hinweis, st.klein, { grau: true, abstand: klein ? 2 : 3 * st.luft }),
    ...block('angaben', angaben, angabenGroesse, { grau: true, abstand: 0.5 * st.luft }),
    ...block('code', codeDahinter ? null : o.mandantencode, st.klein, { grau: true }),
  ]

  const anpassbar = (b: Textblock) => b.art === 'firma' || b.art === 'freitext' || b.art === 'angaben'
  const platz = f.hoehe - 2 * rand - 0.5 - (hoch ? qr + spalt : 0) // mm
  let frei = platz * MM - bloecke.filter((b) => !anpassbar(b)).reduce((s, b) => s + hoehe(b), 0)
  let passt = true
  const ergebnis = bloecke.map((b) => {
    if (!anpassbar(b)) return b
    const n = Math.max(0, Math.min(b.zeilen.length, Math.floor((frei - b.abstand) / (b.groesse * ZEILENHOEHE) + 0.01)))
    if (n < b.zeilen.length) passt = false
    if (n > 0) frei -= hoehe(b, n)
    return { ...b, zeilen: b.zeilen.slice(0, n) }
  }).filter((b) => b.zeilen.length > 0)

  // Übriger Platz je zur Hälfte darüber und darunter; kleine Etiketten beginnen oben
  const ueber = gross || hoch ? Math.max(0, platz - ergebnis.reduce((s, b) => s + hoehe(b), 0) / MM) / 2 : 0
  return {
    qr: hoch ? { x: (f.breite - qr) / 2, y: rand + ueber, groesse: qr } : { x: rand, y: (f.hoehe - qr) / 2, groesse: qr },
    text: hoch ? { x: rand, y: rand + ueber + qr + spalt, breite: textBreite } : { x: rand + qr + spalt, y: rand + 0.5 + ueber, breite: textBreite },
    mittig: hoch,
    bloecke: ergebnis,
    passt,
  }
}

export const GRAU = '#475569'

function etikettInhalt(e: Etikett, o: BogenOptionen, x: number, y: number): Content[] {
  const a = etikettAufteilung(e, o)
  return [
    { image: e.qr, width: a.qr.groesse * MM, height: a.qr.groesse * MM, absolutePosition: { x: (x + a.qr.x) * MM, y: (y + a.qr.y) * MM } },
    {
      columns: [{
        width: a.text.breite * MM,
        // Umbruch steht schon fest (etikettAufteilung), pdfmake soll nicht noch einmal umbrechen. Jede Zeile ist ein eigener
        // Absatz, denn mit noWrap übergeht pdfmake auch Zeilenumbrüche im Text.
        stack: a.bloecke.flatMap((b) => b.zeilen.map((z, i) => ({
          text: z || ' ', noWrap: true, ...(a.mittig ? { alignment: 'center' as const } : {}), fontSize: b.groesse, bold: b.fett ?? false,
          characterSpacing: b.sperrung ?? 0, margin: [0, i === 0 ? b.abstand : 0, 0, 0] as [number, number, number, number], ...(b.grau ? { color: GRAU } : {}),
        }))),
      }],
      absolutePosition: { x: (x + a.text.x) * MM, y: (y + a.text.y) * MM },
    },
  ]
}

/** PDF-Definition der Druckbögen. */
export function bogenPdf(etiketten: Etikett[], o: BogenOptionen): TDocumentDefinitions {
  const f = o.format
  const jeBogen = f.spalten * f.zeilen
  const start = Math.max(1, Math.min(o.startPosition ?? 1, jeBogen))
  const inhalt: Content[] = []
  const seiten = Math.max(1, bogenAnzahl(f, etiketten.length, start))
  for (let s = 0; s < seiten; s++) {
    const seite: Content[] = []
    for (let feld = 0; feld < jeBogen; feld++) {
      const index = s * jeBogen + feld - (start - 1)
      const { x, y } = feldPosition(f, feld, o.versatzX, o.versatzY)
      if (o.probedruck) {
        seite.push({ canvas: [{ type: 'rect', x: 0, y: 0, w: f.breite * MM, h: f.hoehe * MM, lineWidth: 0.3, lineColor: '#94a3b8', dash: { length: 2 } }], absolutePosition: { x: x * MM, y: y * MM } })
      }
      const e = index >= 0 ? etiketten[index] : undefined
      if (e) seite.push(...etikettInhalt(e, o, x, y))
    }
    // Ein unsichtbarer Anker trägt den Seitenumbruch
    inhalt.push({ text: ' ', fontSize: 1, pageBreak: s > 0 ? 'before' : undefined }, ...seite)
  }
  return {
    pageSize: 'A4',
    pageMargins: [0, 0, 0, 0],
    info: { title: tIn(o.sprache ?? 'de', 'Etiketten {von}–{bis}', { von: etiketten[0]?.id ?? '', bis: etiketten.at(-1)?.id ?? '' }), creator: 'DulyInspect' },
    content: inhalt,
  }
}
