import { seitenweise } from './seitenweise'

/** So viele IDs passen sicher in die Adresse einer Anfrage (ab einigen Hundert antwortet der Server mit 414) */
const BLOCK = 100

/**
 * Alle Zeilen zu einer Liste von IDs (`in`-Filter): die IDs in Blöcken, jeder Block seitenweise. Die Abfrage braucht eine
 * eindeutige Sortierung; sie gilt je Block, Zeilen zur selben ID bleiben also in ihrer Reihenfolge.
 */
export async function alleZu<T>(ids: string[], abfrage: (block: string[], von: number, bis: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const bloecke = Array.from({ length: Math.ceil(ids.length / BLOCK) }, (_, i) => ids.slice(i * BLOCK, (i + 1) * BLOCK))
  return (await Promise.all(bloecke.map((b) => seitenweise<T>((von, bis) => abfrage(b, von, bis))))).flat()
}
