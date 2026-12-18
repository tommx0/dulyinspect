const SEITE = 1000

/** Alle Zeilen einer Abfrage seitenweise (der Server liefert höchstens 1000 auf einmal); die Abfrage braucht eine eindeutige Sortierung. */
export async function seitenweise<T>(abfrage: (von: number, bis: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const alle: T[] = []
  for (let von = 0; ; von += SEITE) {
    const { data, error } = await abfrage(von, von + SEITE - 1)
    if (error) throw error
    const liste = (data ?? []) as T[]
    alle.push(...liste)
    if (liste.length < SEITE) return alle
  }
}
