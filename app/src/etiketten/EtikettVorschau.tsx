import { etikettAufteilung, GRAU, GRUNDLINIE, MM, ZEILENHOEHE, type Aufteilung, type BogenOptionen, type Etikett } from './bogen'
import { DRUCKSCHRIFT } from './schrift'

/** Jede Textzeile mit ihrer Grundlinie (pt ab Oberkante des Etiketts) */
function textzeilen(a: Aufteilung) {
  let y = a.text.y * MM
  return a.bloecke.flatMap((b) => {
    y += b.abstand
    return b.zeilen.map((text, i) => {
      const grundlinie = y + b.groesse * GRUNDLINIE
      y += b.groesse * ZEILENHOEHE
      return { schluessel: `${b.art}-${i}`, text, grundlinie, b }
    })
  })
}

/** Ein Etikett vergrößert, so wie es im PDF gedruckt wird (gleiche Aufteilung, gleiche Schrift). */
export function EtikettVorschau({ etikett, optionen, beschriftung }: { etikett: Etikett; optionen: BogenOptionen; beschriftung: string }) {
  const { breite, hoehe } = optionen.format
  const a = etikettAufteilung(etikett, optionen)
  return (
    <svg viewBox={`0 0 ${breite * MM} ${hoehe * MM}`} role="img" aria-label={beschriftung} data-etikett-vorschau
      className="w-full max-w-md rounded-md border border-slate-300 bg-white" style={{ fontFamily: `${DRUCKSCHRIFT}, Roboto, Arial, sans-serif` }}>
      {etikett.qr && <image href={etikett.qr} x={a.qr.x * MM} y={a.qr.y * MM} width={a.qr.groesse * MM} height={a.qr.groesse * MM} />}
      {textzeilen(a).map(({ schluessel, text, grundlinie, b }) => (
        <text key={schluessel} x={(a.text.x + (a.mittig ? a.text.breite / 2 : 0)) * MM} y={grundlinie} textAnchor={a.mittig ? 'middle' : 'start'}
          fontSize={b.groesse} fontWeight={b.fett ? 500 : 400} letterSpacing={b.sperrung ?? 0} fill={b.grau ? GRAU : '#000'} data-zeile={b.art}>{text}</text>
      ))}
    </svg>
  )
}
