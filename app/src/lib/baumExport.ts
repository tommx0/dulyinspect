// Baumdiagramm der Elemente als Bild: eigenes Layout (ganzer Baum, unabhängig vom sichtbaren Ausschnitt) und SVG je Seite.
// Dasselbe SVG wird Vektor-PDF (pdfmake, A4 quer, mehrere Seiten) und PNG (Canvas) – siehe src/components/baumExportieren.ts.
// Reine Funktionen ohne Browser, damit sie sich testen lassen. Maße in CSS-Pixeln wie in src/index.css (.baum-…).

export interface ExportKnoten {
  nummer: string
  /** Inhalt des Symbols (SVG, 24 × 24) oder null: nur die Nummer */
  symbol: string | null
  /** Farbe des Rands */
  linie: string
  /** Farbe von Symbol und Nummer */
  schrift: string
  aktiv: boolean
  /** Punkt am Knoten bei offenem Mangel */
  mangel: 'rot' | 'gelb' | null
}

export interface ExportAst {
  /** kleine Zeile im Gruppenknoten, z. B. „Meldergruppe“ */
  art: string
  name: string
  aktiv: number
  knoten: ExportKnoten[]
}

export interface ExportLegende {
  text: string
  form: 'art' | 'punkt' | 'stillgelegt'
  farbe: string
  symbol?: string | null
}

export interface BaumDaten {
  /** Überschrift, z. B. „Baum der Melder“ */
  ueberschrift: string
  /** Zeilen im Kopf der ersten Seite, z. B. Kunde, Objekt, Anlage */
  kopf: { name: string; wert: string }[]
  /** rechts oben, z. B. „Stand: 17.12.2026“ */
  stand: string
  /** Wurzel des Baums: Anlage */
  wurzel: { titel: string; zusatz: string; symbol: string; flaeche: string; schrift: string; rand: string }
  legende: ExportLegende[]
  aeste: ExportAst[]
  /** Hinweis am Gruppenknoten, wenn die Gruppe auf der vorigen Seite begonnen hat */
  fortsetzung: string
}

export interface SeitenMass {
  breite: number
  /** Infinity: alles auf eine Seite */
  hoehe: number
  rand: number
  /** letzte Seite nur so hoch wie ihr Inhalt (Bilder) */
  letzteKurz?: boolean
}

/** Ein Teil eines Asts auf einer Seite: Zeilen `von` bis `bis` (ausschließlich) */
export interface AstTeil { ast: number; von: number; bis: number; y: number; hoehe: number }
export interface Seite { teile: AstTeil[]; kopfHoehe: number; hoehe: number }
export interface BaumLayout { seiten: Seite[]; spalten: number; gruppenBreite: number; breite: number; legende: LegendenPlatz[]; mass: SeitenMass }
interface LegendenPlatz { x: number; y: number; eintrag: ExportLegende }

const KNOTEN = 44 // Durchmesser
const STUMMEL = 12 // Strich vor jedem Knoten
const RASTER = KNOTEN + STUMMEL
const ZEILE = KNOTEN + 16
const STAMM_X = 24 // linker Rand der Äste
const AST_X = STAMM_X + 28 // Gruppenknoten
const AST_OBEN = 8
const GRUPPE_HOEHE = 45
const WURZEL_HOEHE = 58
const FUSS = 22 // Platz für „Seite 1 von 3“
const LEITUNG = '#cad5e2'
const DUNKEL = '#1c1c1c'
const GRAU = '#62748e'

// ---------------------------------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------------------------------

/** Geschätzte Textbreite (Roboto und Systemschriften, eher etwas zu breit): ohne Browser und für PDF und PNG gleich. */
export function textBreite(text: string, groesse: number, fett = false): number {
  let b = 0
  for (const z of text) {
    b += /[iljI.,:;|!'’()[\]/ ]/.test(z) ? 0.31 : /[ftr\-–·]/.test(z) ? 0.4 : /[mwMW@%—…]/.test(z) ? 0.89 : /[A-ZÄÖÜ]/.test(z) ? 0.68 : /[ -ɏ]/.test(z) ? 0.57 : 1
  }
  return b * groesse * (fett ? 1.05 : 1)
}

/** Text auf eine Breite kürzen, mit „…“ am Ende. */
export function kuerzen(text: string, breite: number, groesse: number, fett = false): string {
  if (textBreite(text, groesse, fett) <= breite) return text
  const zeichen = [...text]
  while (zeichen.length > 1 && textBreite(`${zeichen.join('')}…`, groesse, fett) > breite) zeichen.pop()
  return `${zeichen.join('').trimEnd()}…`
}

/** Für SVG maskieren; Steuerzeichen sind in XML nicht erlaubt und machten das ganze Bild unlesbar. */
export function xml(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Dateiname ohne Endung: „Melderbaum_BMA-01_Lager_Nord_2026-12-17“ (Umlaute ausgeschrieben, nur Zeichen, die jedes System nimmt). */
export function exportDateiname(teile: (string | null | undefined)[], tag: string): string {
  const umlaute: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' }
  const sauber = teile.map((x) => (x ?? '').normalize('NFC').replace(/[äöüÄÖÜß]/g, (z) => umlaute[z]).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9.-]+/g, '_').slice(0, 40).replace(/^[_.-]+|[_.-]+$/g, '')).filter(Boolean)
  return [...sauber, tag].join('_')
}

// ---------------------------------------------------------------------------------------------------------------------
// Aufteilung
// ---------------------------------------------------------------------------------------------------------------------

const gruppenBreite = (d: BaumDaten) => Math.ceil(d.aeste.reduce((max, a) => {
  const text = Math.max(textBreite(a.art.toUpperCase(), 10.5) * 1.06, Math.min(240, textBreite(a.name, 15, true)), a.knoten.length ? textBreite(d.fortsetzung, 9.5) : 0)
  return Math.max(max, 12 + text + 10 + zaehlerBreite(a.aktiv) + 8)
}, 110))
const zaehlerBreite = (n: number) => 12 + textBreite(String(n), 12, true)

const zeilenHoehe = (zeilen: number) => Math.max(GRUPPE_HOEHE, zeilen * ZEILE - (ZEILE - KNOTEN))

/** Legende in Zeilen umbrechen. */
function legendePlatzieren(legende: ExportLegende[], breite: number): { plaetze: LegendenPlatz[]; hoehe: number } {
  const plaetze: LegendenPlatz[] = []
  let x = 0, y = 0
  for (const eintrag of legende) {
    const b = 24 + textBreite(eintrag.text, 12) + 18
    if (x > 0 && x + b - 18 > breite) { x = 0; y += 26 }
    plaetze.push({ x, y, eintrag })
    x += b
  }
  return { plaetze, hoehe: legende.length ? y + 20 + 16 : 0 }
}

/** Höhe des Kopfs: erste Seite mit Kunde, Objekt, Anlage, Legende und Wurzel, weitere Seiten mit einer Zeile. */
const kopfErste = (d: BaumDaten, legende: number) => 30 + d.kopf.length * 18 + 16 + legende + WURZEL_HOEHE + 8
const KOPF_WEITERE = 34

/**
 * Baum auf Seiten verteilen. Eine Gruppe bleibt zusammen, wenn sie auf eine Seite passt und höchstens vier Zeilen hat; größere
 * teilen sich nach einer ganzen Zeile, mit mindestens zwei Zeilen vor dem Umbruch. Auf der nächsten Seite steht der Gruppenknoten noch einmal.
 */
export function baumLayout(d: BaumDaten, mass: SeitenMass): BaumLayout {
  const breite = mass.breite - 2 * mass.rand
  const gruppe = gruppenBreite(d)
  const spalten = Math.max(1, Math.floor((breite - AST_X - gruppe - 10) / RASTER))
  const { plaetze, hoehe: legendeHoehe } = legendePlatzieren(d.legende, breite)
  const unten = mass.hoehe - 2 * mass.rand - FUSS
  const seiten: Seite[] = []
  let teile: AstTeil[] = []
  let kopfHoehe = kopfErste(d, legendeHoehe)
  let y = kopfHoehe
  const seiteFertig = () => {
    seiten.push({ teile, kopfHoehe, hoehe: y })
    teile = []
    kopfHoehe = KOPF_WEITERE
    y = kopfHoehe
  }
  d.aeste.forEach((a, ast) => {
    const gesamt = Math.max(1, Math.ceil(a.knoten.length / spalten))
    let von = 0
    while (von < gesamt) {
      const rest = gesamt - von
      // Fortsetzung braucht unter dem Gruppenknoten Platz für den Hinweis
      const hoehe = (zeilen: number) => AST_OBEN + Math.max(zeilenHoehe(zeilen), von > 0 ? GRUPPE_HOEHE + 16 : 0)
      let nehmen = 0
      while (nehmen < rest && y + hoehe(nehmen + 1) <= unten) nehmen++
      const neueSeiteHilft = teile.length > 0 || seiten.length === 0
      const zusammen = von === 0 && gesamt <= 4 && KOPF_WEITERE + AST_OBEN + zeilenHoehe(gesamt) <= unten
      if (nehmen < rest && neueSeiteHilft && (zusammen || nehmen < 2)) { seiteFertig(); continue }
      nehmen = Math.max(1, nehmen) // winzige Seite: wenigstens eine Zeile, sonst endet die Schleife nie
      const h = hoehe(nehmen)
      teile.push({ ast, von, bis: von + nehmen, y, hoehe: h })
      y += h
      von += nehmen
      if (von < gesamt) seiteFertig()
    }
  })
  seiten.push({ teile, kopfHoehe, hoehe: y })
  return { seiten, spalten, gruppenBreite: gruppe, breite, legende: plaetze, mass }
}

// ---------------------------------------------------------------------------------------------------------------------
// PNG: Breite, Auflösung und Aufteilung
// ---------------------------------------------------------------------------------------------------------------------

/** Canvas in iOS Safari: höchstens 16 777 216 Bildpunkte, sonst bleibt das Bild leer; je Seite sicher bis 8192. */
export const CANVAS_FLAECHE = 16_700_000
export const CANVAS_SEITE = 8192
/** Darunter wird die Nummer im Knoten unscharf: dann lieber mehrere Bilder */
const MIN_FAKTOR = 1.5

/** Vergrößerung für ein scharfes Bild (höchstens 3-fach) innerhalb der Canvas-Grenzen. */
export function pngFaktor(breite: number, hoehe: number): number {
  return Math.min(3, CANVAS_SEITE / breite, CANVAS_SEITE / hoehe, Math.sqrt(CANVAS_FLAECHE / (breite * hoehe)))
}

/**
 * Layout für PNG: ein Bild mit dem ganzen Baum, so breit, dass es nicht zu lang und schmal wird, rechts ohne Leerraum.
 * Würde es dafür zu klein (über etwa 1500 Elemente), entstehen mehrere Bilder.
 */
export function pngLayout(d: BaumDaten): BaumLayout {
  const rand = 24
  let layout: BaumLayout | null = null
  // Größte Breite: 32 Melder (üblicher Höchstwert je Meldergruppe) in einer Zeile
  for (const breite of [1000, 1400, 2120]) {
    layout = baumLayout(d, { breite, hoehe: Infinity, rand })
    if (layout.seiten[0].hoehe <= breite * 1.4) break
  }
  const l = layout!
  // Nicht breiter als der Inhalt, aber breit genug für Kopf und Legende
  const meiste = Math.min(l.spalten, d.aeste.reduce((max, a) => Math.max(max, a.knoten.length), 0))
  const inhalt = Math.max(AST_X + l.gruppenBreite + meiste * RASTER + 10, 26 + WURZEL_HOEHE + textBreite(d.wurzel.titel, 16, true), 620)
  const breite = Math.min(l.mass.breite, Math.ceil(inhalt) + 2 * rand)
  const eins = baumLayout(d, { breite, hoehe: Infinity, rand })
  if (pngFaktor(breite, seitenHoehe(eins, 0)) >= MIN_FAKTOR) return eins
  return baumLayout(d, { breite, hoehe: Math.floor(Math.min(CANVAS_SEITE / MIN_FAKTOR, CANVAS_FLAECHE / MIN_FAKTOR ** 2 / breite)), rand, letzteKurz: true })
}

/** Höhe einer Seite: die vorgegebene, ohne Vorgabe (ein Bild) der Inhalt. */
export function seitenHoehe(l: BaumLayout, seite: number): number {
  const inhalt = Math.ceil(l.seiten[seite].hoehe + 2 * l.mass.rand)
  if (!Number.isFinite(l.mass.hoehe)) return inhalt
  return l.mass.letzteKurz && seite === l.seiten.length - 1 ? Math.min(l.mass.hoehe, inhalt + FUSS) : l.mass.hoehe
}

// ---------------------------------------------------------------------------------------------------------------------
// Zeichnen
// ---------------------------------------------------------------------------------------------------------------------

interface TextOptionen { groesse: number; farbe?: string; fett?: boolean; anker?: 'start' | 'middle' | 'end'; sperrung?: number }
const text = (x: number, y: number, s: string, o: TextOptionen) =>
  `<text x="${r(x)}" y="${r(y)}" font-size="${o.groesse}" fill="${o.farbe ?? DUNKEL}"${o.fett ? ' font-weight="bold"' : ''}${o.anker && o.anker !== 'start' ? ` text-anchor="${o.anker}"` : ''}${o.sperrung ? ` letter-spacing="${o.sperrung}"` : ''}>${xml(s)}</text>`
const r = (n: number) => Math.round(n * 100) / 100
const bild = (inhalt: string, x: number, y: number, groesse: number, farbe: string, strich: number) =>
  `<g transform="translate(${r(x)} ${r(y)}) scale(${r(groesse / 24 * 1000) / 1000})" fill="none" stroke="${farbe}" stroke-width="${strich}" stroke-linecap="round" stroke-linejoin="round">${inhalt}</g>`
const strich = (d: string) => `<path d="${d}" fill="none" stroke="${LEITUNG}" stroke-width="2"/>`

function knotenSvg(k: ExportKnoten, x: number, y: number): string {
  const m = KNOTEN / 2
  // Lange Nummern erst kleiner setzen, dann kürzen
  const basis = k.symbol ? 10 : 12
  const passend = [basis, basis - 1.5, basis - 3].find((g) => textBreite(k.nummer, g, true) <= 34) ?? basis - 3
  const nummer = kuerzen(k.nummer, 34, passend, true)
  return `<g${k.aktiv ? '' : ' opacity="0.5"'}><circle cx="${x + m}" cy="${y + m}" r="${m - 1.25}" fill="#ffffff" stroke="${k.linie}" stroke-width="2.5"${k.aktiv ? '' : ' stroke-dasharray="5 3"'}/>`
    + (k.symbol ? bild(k.symbol, x + m - 8.4, y + 7.5, 16.8, k.schrift, 2) + text(x + m, y + 34.5, nummer, { groesse: passend, farbe: k.schrift, fett: true, anker: 'middle' })
      : text(x + m, y + m + passend * 0.35, nummer, { groesse: passend, farbe: k.schrift, fett: true, anker: 'middle' }))
    + '</g>'
    + (k.mangel ? `<circle cx="${x + KNOTEN - 4}" cy="${y + 4}" r="8" fill="#ffffff"/><circle cx="${x + KNOTEN - 4}" cy="${y + 4}" r="6" fill="${k.mangel === 'rot' ? '#e7000b' : '#ffb900'}"/>` : '')
}

/** Leitung vom letzten Knoten einer Zeile hinunter in die Lücke und zurück zum ersten der nächsten (wie MelderZeilen im Baum). */
function umbruchSvg(links: number, rechts: number, y: number): string {
  const q = 6
  const ay = y + KNOTEN / 2, luecke = y + KNOTEN + (ZEILE - KNOTEN) / 2, by = ay + ZEILE, ax = rechts + 8, bx = links + 1
  return strich(`M${rechts} ${ay}H${ax - q}Q${ax} ${ay} ${ax} ${ay + q}V${luecke - q}Q${ax} ${luecke} ${ax - q} ${luecke}H${bx + q}Q${bx} ${luecke} ${bx} ${luecke + q}V${by - q}Q${bx} ${by} ${bx + q} ${by}H${links + STUMMEL}`)
}

function astSvg(d: BaumDaten, l: BaumLayout, teil: AstTeil): string {
  const a = d.aeste[teil.ast]
  const y = teil.y + AST_OBEN
  const mitte = y + KNOTEN / 2
  const gb = l.gruppenBreite
  const teile = [strich(`M${STAMM_X} ${mitte}H${AST_X}`)]
  // Gruppenknoten
  const zb = zaehlerBreite(a.aktiv)
  const platz = gb - 12 - 10 - zb - 8
  teile.push(`<rect x="${AST_X + 0.5}" y="${y + 0.5}" width="${gb - 1}" height="${GRUPPE_HOEHE - 1}" rx="8" fill="#ffffff" stroke="${LEITUNG}"/>`)
  teile.push(text(AST_X + 12, y + 17, kuerzen(a.art.toUpperCase(), platz + 4, 10.5), { groesse: 10.5, farbe: GRAU, sperrung: 0.3 }))
  teile.push(text(AST_X + 12, y + 34.5, kuerzen(a.name, platz + 2, 15, true), { groesse: 15, fett: true }))
  teile.push(`<rect x="${r(AST_X + gb - 8 - zb)}" y="${y + 14}" width="${r(zb)}" height="17" rx="8.5" fill="#f1f5f9"/>`)
  teile.push(text(AST_X + gb - 8 - zb / 2, y + 26.7, String(a.aktiv), { groesse: 12, farbe: '#45556c', fett: true, anker: 'middle' }))
  if (teil.von > 0) teile.push(text(AST_X + 12, y + GRUPPE_HOEHE + 12, d.fortsetzung, { groesse: 9.5, farbe: GRAU }))
  // Elemente
  const x0 = AST_X + gb
  const rechts = x0 + l.spalten * RASTER
  for (let z = teil.von; z < teil.bis; z++) {
    const zy = y + (z - teil.von) * ZEILE
    const zeile = a.knoten.slice(z * l.spalten, (z + 1) * l.spalten)
    zeile.forEach((k, i) => {
      const x = x0 + i * RASTER
      if (i > 0 || z === teil.von) teile.push(strich(`M${x} ${zy + KNOTEN / 2}H${x + STUMMEL}`))
      teile.push(knotenSvg(k, x + STUMMEL, zy))
    })
    const weiter = (z + 1) * l.spalten < a.knoten.length
    if (weiter && z + 1 < teil.bis) teile.push(umbruchSvg(x0, rechts, zy))
    // Gruppe geht auf der nächsten Seite weiter: kurzer offener Strich am Zeilenende
    else if (weiter) teile.push(`<path d="M${rechts} ${zy + KNOTEN / 2}H${rechts + 10}" fill="none" stroke="${LEITUNG}" stroke-width="2" stroke-dasharray="3 2"/>`)
  }
  return teile.join('')
}

function legendeSvg(p: LegendenPlatz, y0: number): string {
  const { x, eintrag: e } = p
  const y = y0 + p.y
  const zeichen = e.form === 'art'
    ? `<circle cx="${r(x + 10)}" cy="${y + 10}" r="10" fill="${e.farbe}"/>${e.symbol ? bild(e.symbol, x + 4, y + 4, 12, '#ffffff', 2.25) : ''}`
    : e.form === 'punkt' ? `<circle cx="${r(x + 10)}" cy="${y + 10}" r="6" fill="${e.farbe}"/>`
      : `<circle cx="${r(x + 10)}" cy="${y + 10}" r="8.75" fill="#ffffff" stroke="${e.farbe}" stroke-width="2" stroke-dasharray="4 2.5" opacity="0.5"/>`
  return zeichen + text(x + 25, y + 14.2, e.text, { groesse: 12, farbe: '#314158' })
}

export interface ZeichenOptionen {
  /** Schriftfamilie: „Roboto“ im PDF, Systemschrift im PNG */
  schrift: string
  /** Text unten rechts, z. B. „Seite 1 von 3“; nur bei mehreren Seiten */
  fuss?: (seite: number, seiten: number) => string
}

/** Eine Seite als vollständiges SVG mit weißem Grund. */
export function seiteSvg(d: BaumDaten, l: BaumLayout, nr: number, o: ZeichenOptionen): string {
  const seite = l.seiten[nr]
  const { breite, rand } = l.mass
  const hoehe = seitenHoehe(l, nr)
  const b = l.breite
  const teile: string[] = []
  const standBreite = textBreite(d.stand, 12)
  let stammOben = 0
  if (nr === 0) {
    teile.push(text(0, 18, kuerzen(d.ueberschrift, b - standBreite - 20, 20, true), { groesse: 20, fett: true }))
    teile.push(text(b, 18, d.stand, { groesse: 12, farbe: GRAU, anker: 'end' }))
    const spalte = Math.max(0, ...d.kopf.map((k) => textBreite(`${k.name}:`, 12.5))) + 10
    d.kopf.forEach((k, i) => {
      const y = 30 + 12 + i * 18
      teile.push(text(0, y, `${k.name}:`, { groesse: 12.5, farbe: GRAU }), text(spalte, y, kuerzen(k.wert, b - spalte, 12.5, true), { groesse: 12.5, fett: true }))
    })
    const y = 30 + d.kopf.length * 18 + 4
    teile.push(`<path d="M0 ${y}H${b}" stroke="#e2e8f0" stroke-width="1"/>`)
    for (const p of l.legende) teile.push(legendeSvg(p, y + 12))
    // Wurzel: die Anlage
    const w = d.wurzel
    const wy = seite.kopfHoehe - WURZEL_HOEHE - 8
    const platz = b - 80
    const titel = kuerzen(w.titel, platz, 16, true), zusatz = kuerzen(w.zusatz, platz, 12)
    const wb = Math.ceil(62 + Math.max(textBreite(titel, 16, true), textBreite(zusatz, 12)) + 14)
    teile.push(`<rect x="0.5" y="${wy + 0.5}" width="${wb}" height="${WURZEL_HOEHE - 1}" rx="12" fill="#ffffff" stroke="${LEITUNG}"/>`)
    teile.push(`<rect x="9.5" y="${wy + 9.5}" width="39" height="39" rx="8" fill="${w.flaeche}" stroke="${w.rand}"/>`, bild(w.symbol, 19, wy + 19, 20, w.schrift, 1.75))
    teile.push(text(61, wy + 26, titel, { groesse: 16, fett: true }), text(61, wy + 44, zusatz, { groesse: 12, farbe: GRAU }))
    stammOben = wy + WURZEL_HOEHE
  } else {
    const platz = b - standBreite - 20
    teile.push(text(0, 14, kuerzen([d.wurzel.titel, ...d.kopf.slice(0, 2).map((k) => k.wert)].join(' · '), platz, 12.5, true), { groesse: 12.5, fett: true }))
    teile.push(text(b, 14, d.stand, { groesse: 12, farbe: GRAU, anker: 'end' }), `<path d="M0 22H${b}" stroke="#e2e8f0" stroke-width="1"/>`)
    stammOben = KOPF_WEITERE - 8
  }
  const letzte = seite.teile[seite.teile.length - 1]
  if (letzte || nr < l.seiten.length - 1) {
    // Stamm bis zum letzten Ast; geht es auf der nächsten Seite weiter, bis ans Ende des Inhalts
    const bis = nr < l.seiten.length - 1 ? seite.hoehe + 8 : letzte.y + AST_OBEN + KNOTEN / 2 + 1
    teile.push(strich(`M${STAMM_X} ${stammOben}V${bis}`))
  }
  for (const t of seite.teile) teile.push(astSvg(d, l, t))
  if (o.fuss && l.seiten.length > 1) teile.push(text(b, hoehe - 2 * rand - 2, o.fuss(nr + 1, l.seiten.length), { groesse: 11, farbe: GRAU, anker: 'end' }))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}" viewBox="0 0 ${breite} ${hoehe}" font-family="${xml(o.schrift)}">`
    + `<rect width="${breite}" height="${hoehe}" fill="#ffffff"/><g transform="translate(${rand} ${rand})">${teile.join('')}</g></svg>`
}
