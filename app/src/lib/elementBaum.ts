// Baumansicht der Elemente einer Anlage: Anlage → Gruppen (Meldergruppen / Linien, Stromkreise …) → Elemente (Melder …).
// Reine Logik ohne Oberfläche, damit sie sich testen lässt (src/components/ElementBaum.tsx zeichnet den Baum).
import { elementVergleich, imAktivFilter, freieNummern, gruppenListe, naechsteNummer, nummernReihe, type AktivFilter, type ElementKurz } from './elemente'

type Kurz = Pick<ElementKurz, 'id' | 'gruppe' | 'nummer' | 'aktiv'>

export interface Ast<E extends Kurz> {
  /** null = Elemente ohne Gruppe */
  name: string | null
  elemente: E[]
  /** aktive Elemente im Ast (auch wenn stillgelegte nicht gezeigt werden) */
  aktiv: number
}

/**
 * Äste des Baums: jede angelegte oder verwendete Gruppe der Reihe nach (Linie 2 vor Linie 10), darin die Elemente nach
 * Nummer. Elemente ohne Gruppe bilden einen eigenen Ast am Ende, aber nur, wenn es solche gibt.
 */
export function baumAeste<E extends Kurz>(gruppen: string[], elemente: E[], filter: AktivFilter): Ast<E>[] {
  const sichtbar = elemente.filter((e) => imAktivFilter(e, filter))
  const namen = gruppenListe(gruppen, sichtbar)
  const aeste: Ast<E>[] = namen.map((name) => ({ name, elemente: [], aktiv: 0 }))
  const je = new Map(aeste.map((a) => [a.name, a]))
  let ohne: Ast<E> | null = null
  for (const e of elemente) {
    const ast = e.gruppe ? je.get(e.gruppe) : (ohne ??= { name: null, elemente: [], aktiv: 0 })
    if (!ast) continue
    if (e.aktiv) ast.aktiv++
    if (imAktivFilter(e, filter)) ast.elemente.push(e)
  }
  for (const a of aeste) a.elemente.sort(elementVergleich)
  if (ohne && ohne.elemente.length) {
    ohne.elemente.sort(elementVergleich)
    aeste.push(ohne)
  }
  return aeste
}

/**
 * Vorschlag für den Namen der nächsten Gruppe: der höchste Name mit Zahl am Ende zählt hoch („Linie 9“ → „Linie 10“,
 * „03“ → „04“); ohne Gruppen „1“. Liefert nie einen vorhandenen Namen.
 */
export function naechsterGruppenName(namen: string[]): string {
  let hoechste: { zahl: number; text: string } | null = null
  for (const n of namen) {
    const m = n.trim().match(/^(.*?)(\d+)$/)
    if (m && (!hoechste || Number(m[2]) > hoechste.zahl)) hoechste = { zahl: Number(m[2]), text: n.trim() }
  }
  const belegt = new Set(namen.map((n) => n.trim().toLowerCase()))
  let vorschlag = hoechste ? nummernReihe(hoechste.text, 2)![1] : '1'
  while (belegt.has(vorschlag.toLowerCase())) vorschlag = nummernReihe(vorschlag, 2)![1]
  return vorschlag
}

/** Nummern für `anzahl` neue Elemente am Ende einer Gruppe: ab der höchsten Nummer + 1, belegte werden übersprungen. */
export function nummernZumAnhaengen(elemente: Kurz[], gruppe: string | null, anzahl: number): string[] {
  return freieNummern(elemente, gruppe, naechsteNummer(elemente, gruppe), anzahl) ?? []
}

/**
 * Nummer eines Elements, das in eine andere Gruppe gezogen wird: es behält seine Nummer, wenn sie dort frei ist,
 * sonst bekommt es die nächste am Ende der Gruppe.
 */
export function nummerBeimVerschieben(elemente: Kurz[], element: Kurz, ziel: string | null): string {
  const andere = elemente.filter((e) => e.id !== element.id)
  const belegt = andere.some((e) => e.aktiv && (e.gruppe ?? null) === ziel && e.nummer.trim().toLowerCase() === element.nummer.trim().toLowerCase())
  return belegt ? naechsteNummer(andere, ziel) : element.nummer
}

export interface Umnummerierung { id: string; alt: string; neu: string }

/**
 * Element innerhalb seiner Gruppe an die Stelle eines anderen setzen. Die Reihenfolge ergibt sich aus der Nummer, darum reichen
 * die Elemente dazwischen ihre Nummern weiter: 5 an die Stelle von 2 → 5 wird 2, 2 wird 3, 3 wird 4, 4 wird 5. Es bleiben
 * dieselben Nummern (auch Lücken, Präfixe und führende Nullen), alle anderen Elemente behalten ihre. Das gezogene Element steht
 * zuerst. Leer, wenn sich nichts ändert oder die beiden nicht aktiv in derselben Gruppe sind.
 */
export function umsortieren(elemente: Kurz[], id: string, zielId: string): Umnummerierung[] {
  const element = elemente.find((e) => e.id === id)
  if (!element) return []
  const reihe = elemente.filter((e) => e.aktiv && (e.gruppe ?? null) === (element.gruppe ?? null)).sort(elementVergleich)
  const von = reihe.findIndex((e) => e.id === id)
  const nach = reihe.findIndex((e) => e.id === zielId)
  if (von < 0 || nach < 0 || von === nach) return []
  const neu = reihe.filter((e) => e.id !== id)
  neu.splice(nach, 0, element)
  const geaendert = neu.map((e, i) => ({ id: e.id, alt: e.nummer, neu: reihe[i].nummer })).filter((x) => x.alt !== x.neu)
  return geaendert.sort((a, b) => Number(b.id === id) - Number(a.id === id))
}
