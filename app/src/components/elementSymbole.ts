// Symbole je Art eines Elements (Melder, Leuchten, Komponenten …) für den Baum der Elemente (src/components/ElementBaum.tsx).
// Schlüssel wie in src/lib/anlagenarten.ts; gleiche Schlüssel in verschiedenen Anlagenarten (z. B. „rauchmelder“ bei BMA und RWA)
// meinen dasselbe Gerät. Arten ohne Eintrag zeigen nur ihre Nummer.
import {
  AlarmSmoke, AudioWaveform, BellRing, Blinds, BrickWallShield, Cable, CircleDot, CloudFog, CloudRain, Cog, Combine, Cpu, DoorOpen, Droplets,
  Fan, FireExtinguisher, Flame, Footprints, Gauge, Grid2x2X, Keyboard, KeyRound, Lightbulb, LockKeyhole, Magnet, Megaphone, MoveHorizontal, Pointer,
  Radar, Radio, ScanLine, ShieldAlert, Siren, Thermometer, ToggleRight, Wind, WindArrowDown, Zap, type LucideIcon,
} from 'lucide-react'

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
  // Rauchwarnmelder
  rauchwarnmelder: AlarmSmoke,
  waermewarnmelder: Thermometer,
  kombimelder: Combine,
  co_melder: CloudFog,
  funkmodul: Radio,
  // Sicherheitsbeleuchtung
  sicherheitsleuchte: Lightbulb,
  rettungszeichenleuchte: DoorOpen,
  // Feuerlöscher
  pulver: FireExtinguisher,
  schaum: FireExtinguisher,
  wasser: FireExtinguisher,
  fettbrand: FireExtinguisher,
  metallbrand: FireExtinguisher,
}

/** Symbol einer Elementart, z. B. Rauchmelder → Rauch, Bewegungsmelder → Radar; ohne Eintrag null. */
export function elementSymbol(art: string | null | undefined): LucideIcon | null {
  return (art && SYMBOLE[art]) || null
}

/**
 * Farbfamilie je Art, damit Verwandtes gleich aussieht: Rauch rot, Wärme/Flamme orange, Gas gelb, mehrere Prinzipien violett,
 * von Hand ausgelöst blau, Alarmierung pink, Steuerung und Bedienung grau, Löschanlage und technische Melder grün,
 * Bewegung und Strahl indigo, Öffnung und Verschluss türkis, Durchbruch und Erschütterung braun. Index in FARBEN.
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
