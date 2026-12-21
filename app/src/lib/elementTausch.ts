// Melder tauschen: Der neue Melder kommt an die Stelle des alten (Gruppe, Nummer, Art, Ort und Angaben zum Platz bleiben),
// der alte wird stillgelegt und behält Code, Seriennummer und Prüfgeschichte. anlage_element.ersetzt_id verbindet beide.
import type { ArtFeld, Eigenschaften, ElementDefinition } from './anlagenarten'

/** Angaben des neuen Melders; alles andere übernimmt er vom alten. */
export interface TauschNeu {
  code: string | null
  typ: string | null
  /** Nur die Felder des Geräts (Seriennummer, Einbau- und Austauschdatum) */
  eigenschaften: Eigenschaften
}

interface Vorgaenger {
  id: string
  anlage_id: string
  gruppe: string | null
  nummer: string
  elementart: string | null
  ort: string | null
  eigenschaften: unknown
}

/** Felder, die zum Gerät gehören und beim Tausch neu erfasst werden */
export const geraetFelder = (def: ElementDefinition): ArtFeld[] => def.felder.filter((f) => f.geraet)

/** Der neue Melder an der Stelle des alten. */
export function nachfolger(alt: Vorgaenger, neu: TauschNeu, def: ElementDefinition) {
  const geraet = new Set(geraetFelder(def).map((f) => f.schluessel))
  const platz = Object.fromEntries(Object.entries((alt.eigenschaften ?? {}) as Eigenschaften).filter(([k]) => !geraet.has(k)))
  return {
    anlage_id: alt.anlage_id, gruppe: alt.gruppe, nummer: alt.nummer, elementart: alt.elementart, ort: alt.ort,
    typ: neu.typ, code: neu.code, eigenschaften: { ...platz, ...neu.eigenschaften } as Eigenschaften, ersetzt_id: alt.id,
  }
}

/** Je stillgelegtem Element das Element, das an seine Stelle kam. */
export function nachfolgerJe<E extends { ersetzt_id: string | null }>(elemente: E[]): Map<string, E> {
  return new Map(elemente.filter((e) => e.ersetzt_id).map((e) => [e.ersetzt_id!, e]))
}
