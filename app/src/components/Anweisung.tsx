/** Text einer Arbeitsanweisung mit Zeilenumbrüchen, wie ihn der Prüfer sieht. */
export function Anweisung({ text }: { text?: string }) {
  if (!text?.trim()) return null
  return <div className="rounded-md border-l-4 border-sky-400 bg-sky-50 px-3 py-2 text-sm whitespace-pre-line text-slate-800" data-anweisung>{text.trim()}</div>
}
