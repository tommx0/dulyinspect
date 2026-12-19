// Symbole je Art eines Elements (Melder, Leuchten, Komponenten …) für den Baum der Elemente (src/components/ElementBaum.tsx).
// Schlüssel wie in src/lib/anlagenarten.ts; gleiche Schlüssel in verschiedenen Anlagenarten (z. B. „rauchmelder“ bei BMA und RWA)
// meinen dasselbe Gerät; Ausnahmen stehen in JE_ANLAGENART. Arten ohne Eintrag zeigen nur ihre Nummer.
import {
  AlarmSmoke, AudioWaveform, BellRing, Blinds, BrickWallShield, Cable, CircleDot, CloudFog, CloudRain, Coffee, Cog, Combine, Cpu, DoorOpen, Drill,
  Droplets, Fan, FireExtinguisher, Flame, Footprints, Gauge, Grid2x2X, Heater, Keyboard, KeyRound, LampDesk, Lightbulb, LockKeyhole, Magnet, Megaphone,
  Monitor, MoveHorizontal, Plug, Pointer, Radar, Radio, ScanLine, ShieldAlert, Siren, SolarPanel, Spool, Thermometer, ToggleRight, Wind, WindArrowDown,
  Zap, createLucideIcon, type LucideIcon,
} from 'lucide-react'

// Eigene Symbole im Strichstil von Lucide (24 × 24), wo dort nichts Passendes ist
/** Schuko-Steckdose: zwei Kontakte, oben und unten die Schutzkontakte */
const Schuko = createLucideIcon('schuko', [
  ['circle', { cx: '12', cy: '12', r: '10', key: 'rand' }],
  ['path', { d: 'M12 2v4', key: 'oben' }],
  ['path', { d: 'M12 18v4', key: 'unten' }],
  ['path', { d: 'M8 12h.01', strokeWidth: 3.5, key: 'links' }],
  ['path', { d: 'M16 12h.01', strokeWidth: 3.5, key: 'rechts' }],
])
/** CEE-Drehstromdose: fünf Kontakte im Kreis, unten die Nase */
const Cee = createLucideIcon('cee', [
  ['path', { d: 'M9 20.5a9.5 9.5 0 1 1 6 0V22H9z', key: 'rand' }],
  ['path', { d: 'M12 6.5h.01', strokeWidth: 3, key: 'k1' }],
  ['path', { d: 'M16.8 10h.01', strokeWidth: 3, key: 'k2' }],
  ['path', { d: 'M15 15.5h.01', strokeWidth: 3, key: 'k3' }],
  ['path', { d: 'M9 15.5h.01', strokeWidth: 3, key: 'k4' }],
  ['path', { d: 'M7.2 10h.01', strokeWidth: 3, key: 'k5' }],
])
/** Steckdosenleiste mit drei Steckplätzen und Anschlussleitung */
const Steckdosenleiste = createLucideIcon('steckdosenleiste', [
  ['rect', { x: '5', y: '5', width: '18', height: '9', rx: '2.5', key: 'leiste' }],
  ['path', { d: 'M5 9.5H4a3 3 0 0 0-3 3V20', key: 'leitung' }],
  ['path', { d: 'M9.5 9.5h.01', strokeWidth: 3, key: 's1' }],
  ['path', { d: 'M14 9.5h.01', strokeWidth: 3, key: 's2' }],
  ['path', { d: 'M18.5 9.5h.01', strokeWidth: 3, key: 's3' }],
])
/** Rauchabzugsgerät: geöffnete Klappe auf dem Dach, Rauch zieht nach oben ab */
const Rauchabzug = createLucideIcon('rauchabzug', [
  ['path', { d: 'M2 21h20', key: 'dach' }],
  ['path', { d: 'M5 21v-5h14v5', key: 'rahmen' }],
  ['path', { d: 'M5 16 13 6', key: 'klappe' }],
  ['path', { d: 'M18 12V3', key: 'zug' }],
  ['path', { d: 'm15 6 3-3 3 3', key: 'spitze' }],
])
/** Klappe im Kanal, schräg gestellt um ihre Achse */
const Kanalklappe = createLucideIcon('kanalklappe', [
  ['path', { d: 'M2 4h20', key: 'oben' }],
  ['path', { d: 'M2 20h20', key: 'unten' }],
  ['path', { d: 'm7 17 3.2-3.2', key: 'blatt1' }],
  ['path', { d: 'm13.8 10.2 3.2-3.2', key: 'blatt2' }],
  ['circle', { cx: '12', cy: '12', r: '2.5', key: 'achse' }],
])
/** Druckgasflasche (CO₂-Auslöseeinrichtung) */
const Druckflasche = createLucideIcon('druckflasche', [
  ['path', { d: 'M7 12a5 5 0 0 1 10 0v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z', key: 'flasche' }],
  ['path', { d: 'M12 7V2', key: 'ventil' }],
  ['path', { d: 'M9 3h6', key: 'rad' }],
  ['path', { d: 'M7 15h10', key: 'band' }],
])
/** Löschdecke: Behälter mit Flamme, unten die beiden Zugbänder */
const Loeschdecke = createLucideIcon('loeschdecke', [
  ['rect', { x: '3', y: '2', width: '18', height: '15', rx: '2', key: 'behaelter' }],
  ['path', { d: 'M8 17v5', key: 'band1' }],
  ['path', { d: 'M16 17v5', key: 'band2' }],
  ['path', { d: 'M12 5.5c.5 2 3 2.8 3 5a3 3 0 0 1-6 0c0-1.2.8-1.8 1.5-2.5.7-.7 1.3-1.5 1.5-2.5z', key: 'flamme' }],
])
/** PV-Strang mit Leistungsoptimierern: Modul mit Blitz */
const SolarOptimierer = createLucideIcon('solar-optimierer', [
  ['path', { d: 'M6.2 3.2A2 2 0 0 1 8 2h12a1 1 0 0 1 .9 1.5l-5.2 12.3A2 2 0 0 1 13.9 17H3a1 1 0 0 1-.9-1.5z', key: 'modul' }],
  ['path', { d: 'm12.5 5.5-3 4h4l-3 4', key: 'blitz' }],
  ['path', { d: 'M9 17v5', key: 'fuss' }],
  ['path', { d: 'M5 22h8', key: 'boden' }],
])

const SYMBOLE: Record<string, LucideIcon> = {
  // Brandmeldeanlage
  rauchmelder: AlarmSmoke,
  waermemelder: Thermometer,
  multisensor: Combine,
  handfeuermelder: Pointer,
  linienmelder: MoveHorizontal,
  ansaugrauchmelder: Fan,
  signalgeber: Siren,
  signalgeber_kombi: Siren,
  signalgeber_akustisch: Megaphone,
  signalgeber_optisch: Zap,
  steuerung: Cpu,
  flammenmelder: Flame,
  linienwaermemelder: Cable,
  kanalrauchmelder: WindArrowDown,
  brandgasmelder: CloudFog,
  loeschanlage: Gauge,
  ein_ausgang: ToggleRight,
  // Einbruchmeldeanlage
  bewegungsmelder: Radar,
  oeffnungsmelder: Magnet,
  glasbruchmelder: Grid2x2X,
  riegelkontakt: LockKeyhole,
  koerperschall: AudioWaveform,
  ueberfallmelder: BellRing,
  bedienteil: Keyboard,
  lichtschranke: ScanLine,
  vorhangmelder: Blinds,
  flaechenueberwachung: BrickWallShield,
  trittmatte: Footprints,
  sabotagekontakt: ShieldAlert,
  schalteinrichtung: KeyRound,
  technischer_melder: Droplets,
  // Rauch- und Wärmeabzug
  antrieb: Cog,
  rwa_taster: Pointer,
  lueftungstaster: Wind,
  wind_regen: CloudRain,
  zuluft: DoorOpen,
  ventilator: Fan,
  rauchabzugsgeraet: Rauchabzug,
  entrauchungsklappe: Kanalklappe,
  rauchschuerze: Blinds,
  // Rauchwarnmelder
  rauchwarnmelder: AlarmSmoke,
  waermewarnmelder: Thermometer,
  kombimelder: Combine,
  co_melder: CloudFog,
  funkmodul: Radio,
  // Sicherheitsbeleuchtung
  sicherheitsleuchte: Lightbulb,
  rettungszeichenleuchte: DoorOpen,
  // Elektrische Anlagen
  stromkreis: Schuko,
  drehstromkreis: Cee,
  verbraucher: Heater,
  // Ortsveränderliche Geräte
  handgeraet: Drill,
  buerogeraet: Monitor,
  haushaltsgeraet: Coffee,
  leuchte: LampDesk,
  heizgeraet: Heater,
  verlaengerung: Cable,
  mehrfachsteckdose: Steckdosenleiste,
  leitungsroller: Spool,
  sonstiges: Plug,
  // Photovoltaik
  strang: SolarPanel,
  strang_optimierer: SolarOptimierer,
  // Feuerlöscher
  pulver: FireExtinguisher,
  schaum: FireExtinguisher,
  wasser: FireExtinguisher,
  fettbrand: FireExtinguisher,
  metallbrand: FireExtinguisher,
  co2: FireExtinguisher,
  loeschdecke: Loeschdecke,
}

/** Gleicher Schlüssel, anderes Gerät: geht vor SYMBOLE */
const JE_ANLAGENART: Record<string, Record<string, LucideIcon>> = {
  rwa: { co2: Druckflasche },
}

/** Symbol einer Elementart, z. B. Rauchmelder → Rauch, Bewegungsmelder → Radar; ohne Eintrag null. */
export function elementSymbol(art: string | null | undefined, anlagenart: string | null | undefined): LucideIcon | null {
  return (art && (JE_ANLAGENART[anlagenart ?? '']?.[art] ?? SYMBOLE[art])) || null
}

/**
 * Farbfamilie je Art, damit Verwandtes gleich aussieht: Rauch rot, Wärme/Flamme orange, Gas gelb, mehrere Prinzipien violett,
 * von Hand ausgelöst blau, Alarmierung pink, Steuerung und Bedienung grau, Löschanlage und technische Melder grün,
 * Bewegung und Strahl indigo, Öffnung und Verschluss türkis, Durchbruch und Erschütterung braun. Stromkreise wie CEE-Steckvorrichtungen:
 * 230 V blau, 400 V rot; Verbraucher grün. PV-Stränge orange, mit Optimierern violett. Index in FARBEN.
 */
const FAMILIE: Record<string, number> = {
  rauchmelder: 0, ansaugrauchmelder: 0, kanalrauchmelder: 0, rauchwarnmelder: 0, linienmelder: 0,
  waermemelder: 1, linienwaermemelder: 1, flammenmelder: 1, waermewarnmelder: 1,
  brandgasmelder: 2, co_melder: 2,
  multisensor: 3, kombimelder: 3,
  handfeuermelder: 4, rwa_taster: 4, ueberfallmelder: 4, lueftungstaster: 4,
  signalgeber: 5, signalgeber_kombi: 5, signalgeber_akustisch: 5, signalgeber_optisch: 5,
  steuerung: 6, ein_ausgang: 6, bedienteil: 6, schalteinrichtung: 6, funkmodul: 6, antrieb: 6,
  loeschanlage: 7, technischer_melder: 7, wind_regen: 7,
  bewegungsmelder: 8, lichtschranke: 8, vorhangmelder: 8, trittmatte: 8,
  oeffnungsmelder: 9, riegelkontakt: 9, sabotagekontakt: 9, zuluft: 9,
  glasbruchmelder: 10, flaechenueberwachung: 10, koerperschall: 10,
  rauchabzugsgeraet: 3, entrauchungsklappe: 9, rauchschuerze: 10,
  stromkreis: 4, drehstromkreis: 0, verbraucher: 7,
  strang: 1, strang_optimierer: 3,
}

/** Farbfamilie einer Art (Index in FARBEN), ohne Eintrag null: dann zählt die Reihenfolge der Arten. */
export function elementFamilie(art: string | null | undefined): number | null {
  return art != null && art in FAMILIE ? FAMILIE[art] : null
}

/** Farben eines Elements: Klassen für die Oberfläche, dieselben Farben als Hexwert für den Export (src/lib/baumExport.ts) */
export interface ElementFarbe {
  /** Rand und Schrift des Knotens */
  ring: string
  /** volle Fläche (Legende) */
  voll: string
  /** Fläche beim Auswählen */
  hell: string
  /** Rand bzw. volle Fläche im Export */
  linie: string
  /** Schrift und Symbol im Export */
  schrift: string
}

// Reihenfolge = Farbfamilien in FAMILIE
const FARBEN: ElementFarbe[] = [
  { ring: 'border-red-500 text-red-800', voll: 'bg-red-500', hell: 'bg-red-50', linie: '#fb2c36', schrift: '#9f0712' },
  { ring: 'border-orange-500 text-orange-800', voll: 'bg-orange-500', hell: 'bg-orange-50', linie: '#ff6900', schrift: '#9f2d00' },
  { ring: 'border-amber-500 text-amber-800', voll: 'bg-amber-500', hell: 'bg-amber-50', linie: '#fe9a00', schrift: '#973c00' },
  { ring: 'border-violet-500 text-violet-800', voll: 'bg-violet-500', hell: 'bg-violet-50', linie: '#8e51ff', schrift: '#5d0ec0' },
  { ring: 'border-sky-500 text-sky-800', voll: 'bg-sky-500', hell: 'bg-sky-50', linie: '#00a6f4', schrift: '#00598a' },
  { ring: 'border-pink-500 text-pink-800', voll: 'bg-pink-500', hell: 'bg-pink-50', linie: '#f6339a', schrift: '#a3004c' },
  { ring: 'border-slate-500 text-slate-800', voll: 'bg-slate-500', hell: 'bg-slate-100', linie: '#62748e', schrift: '#1d293d' },
  { ring: 'border-emerald-500 text-emerald-800', voll: 'bg-emerald-500', hell: 'bg-emerald-50', linie: '#00bc7d', schrift: '#006045' },
  { ring: 'border-indigo-500 text-indigo-800', voll: 'bg-indigo-500', hell: 'bg-indigo-50', linie: '#615fff', schrift: '#372aac' },
  { ring: 'border-teal-500 text-teal-800', voll: 'bg-teal-500', hell: 'bg-teal-50', linie: '#00bba7', schrift: '#005f5a' },
  { ring: 'border-amber-800 text-amber-900', voll: 'bg-amber-800', hell: 'bg-amber-50', linie: '#973c00', schrift: '#7b3306' },
]
const OHNE_ART: ElementFarbe = { ring: 'border-slate-400 text-slate-700', voll: 'bg-slate-400', hell: 'bg-slate-50', linie: '#90a1b9', schrift: '#314158' }

/** Farbe einer Art: nach ihrer Farbfamilie, sonst nach ihrer Stelle in der Liste der Arten (`index`), ohne Art grau. */
export function elementFarbe(art: string | null | undefined, index: number | null): ElementFarbe {
  const familie = elementFamilie(art)
  if (familie !== null) return FARBEN[familie]
  return index !== null ? FARBEN[index % FARBEN.length] : OHNE_ART
}

/** Ersatz in der Legende, wenn eine Art kein eigenes Symbol hat */
export const OHNE_SYMBOL = CircleDot
