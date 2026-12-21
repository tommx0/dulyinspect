import { lazy, Suspense, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ChevronRight, Ellipsis, File as DateiBild, FileArchive, FileImage, FileText, Folder, Trash2, Upload } from 'lucide-react'
import { useLocation, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth'
import { bestaetigen } from '../components/Bestaetigung'
import { DateienExport } from '../components/DateienKnopf'
import { Lesbar } from '../components/Lesbar'
import { Badge, datum, Dialog, Fehler, Laden, Leer, Seite } from '../components/ui'
import {
  aktuelle, ablageLaden, dateiFehler, dateiHochladen, eintragAendern, endgueltigLoeschen, endung, groesseText, inhaltHolen, istDatei, istFest, namensFehler, ordnerAnlegen,
  PAPIERKORB_TAGE, vorschauArt, wiederherstellen, type Ablage, type Datei, type Fassung, type Ordner,
} from '../lib/anlageDateien'
import { istBestandArt } from '../lib/bestand'
import { herunterladen } from '../lib/csv'
import { demoKnopf, demoSperreAktiv } from '../lib/demo'
import { entschluesselt } from '../lib/entschluesselt'
import { gebietsschema, t } from '../lib/sprache'
import { fehlertext, supabase } from '../lib/supabase'
import { useAbfrage } from '../lib/useAbfrage'

const PdfAnsicht = lazy(() => import('../components/PdfAnsicht'))

type Eintrag = Ordner | Datei
type Offen =
  | { art: 'menue' | 'umbenennen' | 'verschieben' | 'fassungen'; x: Eintrag }
  | { art: 'ordner' }
  | { art: 'ansicht'; name: string; fassung: Fassung }

const ZIEH_TYP = 'application/x-dulyinspect-eintrag'

/** Dateien einer Anlage: Ordner, Hochladen, Ansehen, Fassungen, Papierkorb. Ändern dürfen nur Admin und Planer. */
export default function AnlageDateien() {
  const { id = '' } = useParams()
  const { istAdmin } = useAuth()
  const [such, setSuch] = useSearchParams()
  const herkunft = (useLocation().state as { zurueck?: { zu: string; text: string } } | null)?.zurueck
  const [offen, setOffen] = useState<Offen | null>(null)
  const [papierkorb, setPapierkorb] = useState(false)
  const [laeuft, setLaeuft] = useState('')
  const [meldung, setMeldung] = useState('')
  const [fehler, setFehler] = useState<string[]>([])
  const [ziel, setZiel] = useState<string | null>(null)
  const eingabe = useRef<HTMLInputElement>(null)
  const darf = istAdmin && !demoSperreAktiv()

  const anlage = useAbfrage(() => entschluesselt('anlage', supabase.from('anlage')
    .select('id, etikett_id, kunden_bezeichnung, objekt_id, objekt(id, name, endkunde(id, name)), anlagentyp(name, anlagenart)').eq('id', id).single()), [id])
  const abfrage = useAbfrage(async () => ({ data: await ablageLaden(id), error: null }), [id])

  // Abgelaufenes im Papierkorb und Reste abgebrochener Vorgänge entfernen; scheitert es, holt es der nächste Aufruf nach
  useEffect(() => { if (darf) void endgueltigLoeschen().catch(() => undefined) }, [darf, id])

  const a = anlage.daten
  const ablage = abfrage.daten
  if ((anlage.laedt && !a) || (abfrage.laedt && !ablage)) return <Laden />
  if (!a || !a.objekt?.endkunde || !ablage) return <Seite titel={t('Dateien')}><Fehler text={anlage.fehler || abfrage.fehler || t('Nicht gefunden')} /></Seite>

  const gewaehlt = such.get('ordner')
  const hier = gewaehlt && !ablage.geloescht(gewaehlt) ? gewaehlt : null
  const darfHier = darf && !istFest(hier)
  const ort = { anlageId: id, objektId: a.objekt_id, kundeId: a.objekt.endkunde.id }
  const titel = (istBestandArt(a.anlagentyp?.anlagenart) ? null : [a.etikett_id, a.kunden_bezeichnung].filter(Boolean).join(' · ')) || a.anlagentyp?.name || t('Anlage')
  const korb = ablage.papierkorb()
  const korbAnzahl = korb.ordner.length + korb.dateien.length
  const ordner = ablage.unterordner(hier)
  const dateien = ablage.dateienIn(hier)
  const oeffnen = (o: string | null) => { setMeldung(''); setFehler([]); setSuch(o ? { ordner: o } : {}, { state: herkunft ? { zurueck: herkunft } : undefined }) }

  // „close“ eines Fensters kommt verzögert: es darf nicht das nächste schließen, das aus ihm heraus geöffnet wurde
  const zu = (art: Offen['art']) => setOffen((o) => (o?.art === art ? null : o))

  /** Eine Änderung ausführen, danach neu laden; Fehler erscheinen oben auf der Seite */
  const tun = async (was: () => Promise<unknown>, fertig?: string) => {
    setMeldung(''); setFehler([])
    try {
      await was()
      if (fertig) setMeldung(fertig)
    } catch (e) {
      setFehler([fehlertext(e)])
    }
    await abfrage.neuLaden()
  }

  const hochladen = async (liste: File[], nach: string | null) => {
    if (!liste.length || laeuft) return
    setMeldung(''); setFehler([])
    const probleme: string[] = []
    let neu = 0, fassungen = 0
    let stand = ablage
    for (const [i, d] of liste.entries()) {
      setLaeuft(t('{n} von {m} wird hochgeladen: {name}', { n: i + 1, m: liste.length, name: d.name }))
      try {
        const f = await dateiFehler(d)
        if (f) { probleme.push(`${d.name}: ${f}`); continue }
        if (await dateiHochladen(ort, stand, nach, d) > 1) fassungen++
        else neu++
        // Neu laden, damit eine zweite Datei gleichen Namens zur Fassung wird und nicht zur zweiten Datei
        stand = await ablageLaden(id)
      } catch (e) {
        probleme.push(`${d.name}: ${fehlertext(e)}`)
      }
    }
    setLaeuft('')
    setFehler(probleme)
    setMeldung([neu && (neu === 1 ? t('1 Datei hochgeladen.') : t('{n} Dateien hochgeladen.', { n: neu })),
      fassungen && (fassungen === 1 ? t('1 Datei gab es schon, sie hat jetzt eine neue Fassung.') : t('{n} Dateien gab es schon, sie haben jetzt eine neue Fassung.', { n: fassungen }))].filter(Boolean).join(' '))
    await abfrage.neuLaden()
  }

  const laden = async (name: string, f: Fassung) => {
    setMeldung(''); setFehler([])
    setLaeuft(t('{name} wird geladen …', { name }))
    try {
      herunterladen(await inhaltHolen(name, f), name, 'application/octet-stream')
    } catch (e) {
      setFehler([fehlertext(e)])
    }
    setLaeuft('')
  }
  const zeigen = (d: Datei) => {
    const f = aktuelle(d)
    if (!f) return
    if (vorschauArt(d.name)) setOffen({ art: 'ansicht', name: d.name, fassung: f })
    else void laden(d.name, f)
  }

  const verschieben = async (x: Eintrag, nach: string | null) => {
    if ((istDatei(x) ? x.ordner_id : x.eltern_id) === nach) return
    const f = ablage.verschiebenFehler(x, nach)
    if (f) return void setFehler([f])
    await tun(() => eintragAendern(x, { ziel: nach }), t('„{name}“ verschoben nach „{ordner}“.', { name: x.name, ordner: ablage.weg(nach).at(-1)?.name ?? t('Dateien') }))
  }
  const loeschen = async (x: Eintrag) => {
    setOffen(null)
    const i = istDatei(x) ? null : ablage.inhalt(x.id)
    const frage = istDatei(x) ? t('Datei „{name}“ löschen?', { name: x.name })
      : i!.dateien || i!.ordner ? t('Ordner „{name}“ mit {dateien} Dateien und {ordner} Unterordnern löschen?', { name: x.name, dateien: i!.dateien, ordner: i!.ordner })
        : t('Ordner „{name}“ löschen?', { name: x.name })
    if (!await bestaetigen(`${frage}\n\n${t('Aus dem Papierkorb lässt es sich noch {n} Tage zurückholen.', { n: PAPIERKORB_TAGE })}`, { ok: t('Löschen'), gefahr: true })) return
    await tun(() => eintragAendern(x, { geloescht: true }), t('„{name}“ liegt im Papierkorb.', { name: x.name }))
  }
  const endgueltig = async (auswahl: Eintrag[]) => {
    const frage = auswahl.length === 1 ? t('„{name}“ endgültig löschen?', { name: auswahl[0].name }) : t('Papierkorb leeren? {n} Einträge werden endgültig gelöscht.', { n: auswahl.length })
    if (!await bestaetigen(`${frage}\n\n${t('Das lässt sich nicht rückgängig machen.')}`, { ok: t('Endgültig löschen'), gefahr: true })) return
    await tun(() => endgueltigLoeschen(auswahl), t('Endgültig gelöscht.'))
  }

  // Ziehen: Einträge der Liste auf einen Ordner, Dateien vom Rechner auf die Seite oder einen Ordner
  const ablegbar = (nach: string | null, kennung: string) => !darf || istFest(nach) ? {} : {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(ZIEH_TYP) && !e.dataTransfer.types.includes('Files')) return
      e.preventDefault(); e.stopPropagation(); setZiel(kennung)
    },
    onDragLeave: () => setZiel((z) => (z === kennung ? null : z)),
    onDrop: (e: DragEvent) => {
      e.preventDefault(); e.stopPropagation(); setZiel(null)
      const eintrag = e.dataTransfer.getData(ZIEH_TYP)
      if (eintrag) {
        const x = [...ablage.ordner, ...ablage.dateien].find((y) => y.id === eintrag)
        if (x) void verschieben(x, nach)
      } else void hochladen([...e.dataTransfer.files], nach)
    },
  }
  const ziehbar = (x: Eintrag) => !darf || istFest(x) ? {} : {
    draggable: true, onDragStart: (e: DragEvent) => { e.dataTransfer.setData(ZIEH_TYP, x.id); e.dataTransfer.effectAllowed = 'move' },
  }
  const markiert = (kennung: string) => (ziel === kennung ? 'bg-akzent-hell ring-2 ring-inset ring-akzent' : '')

  return (
    <Seite titel={<>{t('Dateien')}: <Lesbar>{titel}</Lesbar></>}
      zurueck={herkunft ?? { zu: `/objekte/${a.objekt_id}?anlage=${id}`, text: a.objekt.name }}
      aktionen={<>
        <DateienExport umfang={{ anlage: id }} />
        {istAdmin && !istFest(hier) && <button className="btn-sekundaer" {...demoKnopf()} onClick={() => setOffen({ art: 'ordner' })}>{t('+ Ordner')}</button>}
        {istAdmin && !istFest(hier) && <button className="btn-primaer inline-flex items-center gap-1.5" {...demoKnopf()} disabled={!darfHier || !!laeuft} onClick={() => eingabe.current?.click()}>
          <Upload className="size-4" aria-hidden />{t('Hochladen')}</button>}
      </>}>
      <p className="text-sm text-slate-500">{[a.objekt.endkunde.name, a.objekt.name, a.anlagentyp?.name].filter(Boolean).join(' / ')}</p>
      <input ref={eingabe} type="file" multiple hidden aria-label={t('Dateien auswählen')}
        onChange={(e) => { const l = [...e.target.files ?? []]; e.target.value = ''; void hochladen(l, hier) }} />

      <Fehler text={abfrage.fehler} />
      {fehler.length > 0 && <div role="alert" className="space-y-1 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{fehler.map((f) => <p key={f}>{f}</p>)}</div>}
      {laeuft ? <p role="status" className="text-sm text-slate-600">{laeuft}</p>
        : meldung && <p role="status" className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">{meldung}</p>}

      <nav aria-label={t('Ordner')} className="flex flex-wrap items-center gap-0.5 text-sm" data-ordner-weg>
        {[null, ...ablage.weg(hier)].map((o, i, alle) => (
          <span key={o?.id ?? 'oben'} className="flex items-center">
            {i > 0 && <ChevronRight className="size-4 text-slate-400" aria-hidden />}
            <button type="button" onClick={() => oeffnen(o?.id ?? null)} aria-current={i === alle.length - 1 ? 'page' : undefined}
              className={`rounded px-1.5 py-1 hover:bg-akzent-hell ${i === alle.length - 1 ? 'font-semibold' : 'text-slate-600'} ${markiert(`weg:${o?.id ?? ''}`)}`}
              {...ablegbar(o?.id ?? null, `weg:${o?.id ?? ''}`)}>{o?.name ?? t('Dateien')}</button>
          </span>
        ))}
      </nav>

      {istFest(hier) && <p className="text-sm text-slate-500">{t('Hier liegen automatisch alle Prüfberichte dieser Anlage. Sie lassen sich nicht ändern, verschieben oder löschen.')}</p>}

      <div className={`rounded-lg ${markiert('seite')}`} {...ablegbar(hier, 'seite')} data-ablage>
        {ordner.length + dateien.length === 0 ? (
          <Leer>{hier ? t('Dieser Ordner ist leer.') : t('Noch keine Dateien abgelegt.')}
            {darf && <p className="mt-1 text-sm">{t('Dateien hochladen oder hierher ziehen: Dokumentation, Pläne, Parameterdateien … bis 50 MB, keine Programme.')}</p>}
          </Leer>
        ) : (
          <ul className="karte divide-y divide-slate-100">
            {ordner.map((o) => {
              const i = ablage.inhalt(o.id)
              return (
                <Zeile key={o.id} name={o.name} bild={<Folder className="size-6 fill-akzent-hell text-slate-600" strokeWidth={1.5} aria-hidden />}
                  klasse={markiert(o.id)} rest={{ ...ziehbar(o), ...ablegbar(o.id, o.id), 'data-ordner': o.name }}
                  info={i.dateien + i.ordner === 0 ? t('leer') : [i.ordner && (i.ordner === 1 ? t('1 Ordner') : t('{n} Ordner', { n: i.ordner })), i.dateien && (i.dateien === 1 ? t('1 Datei') : t('{n} Dateien', { n: i.dateien }))].filter(Boolean).join(', ')}
                  onOeffnen={() => oeffnen(o.id)} onMenue={darf && !istFest(o) ? () => setOffen({ art: 'menue', x: o }) : undefined} />
              )
            })}
            {dateien.map((d) => {
              const f = aktuelle(d)
              return (
                <Zeile key={d.id} name={d.name} bild={<Dateisymbol name={d.name} />} rest={{ ...ziehbar(d), 'data-datei': d.name }}
                  info={f ? fassungInfo(f, d.pruefart) : t('keine Fassung')}
                  zusatz={f && d.fassungen.length > 1 && <Badge>{fassungName(f)}</Badge>}
                  onOeffnen={() => zeigen(d)} onMenue={() => setOffen({ art: 'menue', x: d })} />
              )
            })}
          </ul>
        )}
      </div>

      {darf && korbAnzahl > 0 && (
        <section className="space-y-2 pt-2" data-papierkorb>
          <button type="button" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-marke" aria-expanded={papierkorb} onClick={() => setPapierkorb(!papierkorb)}>
            <Trash2 className="size-4" aria-hidden />{t('Papierkorb ({n})', { n: korbAnzahl })}
          </button>
          {papierkorb && <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
              <span>{t('Nach {n} Tagen wird Gelöschtes endgültig entfernt.', { n: PAPIERKORB_TAGE })}</span>
              <button type="button" className="btn-sekundaer text-red-700" onClick={() => void endgueltig([...korb.ordner, ...korb.dateien])}>{t('Papierkorb leeren')}</button>
            </div>
            <ul className="karte divide-y divide-slate-100">
              {[...korb.ordner, ...korb.dateien].map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-2" data-geloescht={x.name}>
                  {istDatei(x) ? <Dateisymbol name={x.name} /> : <Folder className="size-6 text-slate-400" strokeWidth={1.5} aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="break-words text-slate-600">{x.name}</div>
                    <div className="text-xs text-slate-500">{t('gelöscht am {datum}', { datum: datum(x.geloescht_am) })} · {[t('Dateien'), ...ablage.weg(istDatei(x) ? x.ordner_id : x.eltern_id).map((o) => o.name)].join(' / ')}</div>
                  </div>
                  <button type="button" className="btn-sekundaer px-2.5 py-1 text-xs" onClick={() => void tun(() => wiederherstellen(ablage, x), t('„{name}“ ist wiederhergestellt.', { name: x.name }))}>{t('Wiederherstellen')}</button>
                  <button type="button" className="btn-sekundaer px-2.5 py-1 text-xs text-red-700" onClick={() => void endgueltig([x])}>{t('Endgültig löschen')}</button>
                </li>
              ))}
            </ul>
          </>}
        </section>
      )}

      <Dialog offen={offen?.art === 'menue'} titel={offen?.art === 'menue' ? offen.x.name : ''} onSchliessen={() => zu('menue')}>
        {offen?.art === 'menue' && (() => {
          const x = offen.x
          const f = istDatei(x) ? aktuelle(x) : undefined
          const punkt = (text: string, tut: () => void, gefahr = false) => (
            <button type="button" className={`btn-sekundaer w-full justify-start text-left ${gefahr ? 'text-red-700' : ''}`} onClick={tut}>{text}</button>)
          return (
            <div className="grid gap-2">
              {istDatei(x) && f && vorschauArt(x.name) && punkt(t('Ansehen'), () => setOffen({ art: 'ansicht', name: x.name, fassung: f }))}
              {f && punkt(t('Herunterladen'), () => { setOffen(null); void laden(x.name, f) })}
              {istDatei(x) && x.fassungen.length > 1 && punkt(t('Frühere Fassungen ({n})', { n: x.fassungen.length - 1 }), () => setOffen({ art: 'fassungen', x }))}
              {darf && !istFest(x) && punkt(t('Umbenennen …'), () => setOffen({ art: 'umbenennen', x }))}
              {darf && !istFest(x) && punkt(t('Verschieben …'), () => setOffen({ art: 'verschieben', x }))}
              {darf && !istFest(x) && punkt(t('Löschen'), () => void loeschen(x), true)}
            </div>
          )
        })()}
      </Dialog>

      <Dialog offen={offen?.art === 'ordner'} titel={t('Neuer Ordner')} onSchliessen={() => zu('ordner')}>
        {offen?.art === 'ordner' && <NameEingabe start="" art="ordner" knopf={t('Anlegen')} ablage={ablage} ordnerId={hier} onAbbrechen={() => setOffen(null)}
          onFertig={async (name) => { setOffen(null); await tun(() => ordnerAnlegen(id, hier, name)) }} />}
      </Dialog>
      <Dialog offen={offen?.art === 'umbenennen'} titel={t('Umbenennen')} onSchliessen={() => zu('umbenennen')}>
        {offen?.art === 'umbenennen' && <NameEingabe start={offen.x.name} art={istDatei(offen.x) ? 'datei' : 'ordner'} knopf={t('Umbenennen')} ablage={ablage}
          ordnerId={istDatei(offen.x) ? offen.x.ordner_id : offen.x.eltern_id} ausser={offen.x.id} onAbbrechen={() => setOffen(null)}
          onFertig={async (name) => { const x = offen.x; setOffen(null); if (name !== x.name) await tun(() => eintragAendern(x, { name })) }} />}
      </Dialog>
      <Dialog offen={offen?.art === 'verschieben'} titel={offen?.art === 'verschieben' ? t('„{name}“ verschieben nach', { name: offen.x.name }) : ''} onSchliessen={() => zu('verschieben')}>
        {offen?.art === 'verschieben' && <OrdnerWahl ablage={ablage} x={offen.x} onWahl={(nach) => { const x = offen.x; setOffen(null); void verschieben(x, nach) }} />}
      </Dialog>
      <Dialog offen={offen?.art === 'fassungen'} titel={offen?.art === 'fassungen' ? t('Fassungen von „{name}“', { name: offen.x.name }) : ''} onSchliessen={() => zu('fassungen')}>
        {offen?.art === 'fassungen' && istDatei(offen.x) && (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-sm" data-fassungen>
            {[...offen.x.fassungen].sort((p, q) => q.nummer - p.nummer).map((f, i) => (
              <li key={f.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1"><strong>{fassungName(f)}</strong>{i === 0 && <> <Badge farbe="gruen">{t('aktuell')}</Badge></>}
                  <span className="block text-xs text-slate-500">{new Date(f.erstellt_am).toLocaleString(gebietsschema(), { dateStyle: 'medium', timeStyle: 'short' })}{f.groesse !== undefined && ` · ${groesseText(f.groesse, gebietsschema())}`}</span></span>
                {vorschauArt(offen.x.name) && <button type="button" className="btn-sekundaer px-2.5 py-1 text-xs" onClick={() => setOffen({ art: 'ansicht', name: offen.x.name, fassung: f })}>{t('Ansehen')}</button>}
                <button type="button" className="btn-sekundaer px-2.5 py-1 text-xs" onClick={() => { const x = offen.x; setOffen(null); void laden(x.name, f) }}>{t('Herunterladen')}</button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
      <Dialog breit offen={offen?.art === 'ansicht'} titel={offen?.art === 'ansicht' ? offen.name : ''} onSchliessen={() => zu('ansicht')}>
        {offen?.art === 'ansicht' && <Ansicht name={offen.name} fassung={offen.fassung} />}
      </Dialog>
    </Seite>
  )
}

/** Prüfberichte zählen ihre Revisionen ab 0, abgelegte Dateien ihre Fassungen ab 1 */
function fassungName(f: Fassung): string {
  return f.bericht ? t('Revision {r}', { r: f.bericht.revision }) : t('Fassung {n}', { n: f.nummer })
}

function fassungInfo(f: Fassung, pruefart?: string): string {
  return f.groesse === undefined ? pruefart ?? '' : `${groesseText(f.groesse, gebietsschema())} · ${datum(f.erstellt_am)}`
}

function Dateisymbol({ name }: { name: string }) {
  const Bild = vorschauArt(name) === 'bild' ? FileImage : ['pdf', 'txt', 'doc', 'docx', 'csv', 'xls', 'xlsx', 'md', 'rtf', 'odt'].includes(endung(name)) ? FileText
    : ['zip', '7z', 'rar', 'gz', 'tar'].includes(endung(name)) ? FileArchive : DateiBild
  return <Bild className="size-6 shrink-0 text-slate-500" strokeWidth={1.5} aria-hidden />
}

function Zeile({ name, bild, info, zusatz, klasse = '', rest, onOeffnen, onMenue }: {
  name: string; bild: ReactNode; info: string; zusatz?: ReactNode; klasse?: string; rest: Record<string, unknown>; onOeffnen: () => void; onMenue?: () => void
}) {
  return (
    <li className={`flex items-center gap-1 pr-2 hover:bg-akzent-hell/40 ${klasse}`} {...rest}>
      <button type="button" onClick={onOeffnen} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left">
        {bild}
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{name}</span>
          <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">{info}{zusatz}</span>
        </span>
      </button>
      {onMenue && <button type="button" onClick={onMenue} className="rounded-md p-2.5 text-slate-500 hover:bg-slate-100 hover:text-marke" aria-label={t('Aktionen für {name}', { name })}>
        <Ellipsis className="size-5" aria-hidden /></button>}
    </li>
  )
}

function NameEingabe({ start, art, knopf, ablage, ordnerId, ausser, onFertig, onAbbrechen }: {
  start: string; art: 'ordner' | 'datei'; knopf: string; ablage: Ablage; ordnerId: string | null; ausser?: string
  onFertig: (name: string) => Promise<void>; onAbbrechen: () => void
}) {
  const [name, setName] = useState(start)
  const [fehler, setFehler] = useState('')
  const feld = useRef<HTMLInputElement>(null)
  // Bei Dateien nur den Namen ohne Endung markieren, damit sie beim Überschreiben erhalten bleibt
  useEffect(() => { feld.current?.focus(); feld.current?.setSelectionRange(0, art === 'datei' && endung(start) ? start.length - endung(start).length - 1 : start.length) }, [start, art])
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault()
      const f = namensFehler(name, art) || (ablage.belegt(ordnerId, name, ausser) ? t('„{name}“ gibt es hier schon.', { name: name.trim() }) : '')
      setFehler(f)
      if (!f) void onFertig(name.trim())
    }}>
      <label>{t('Name')}<input ref={feld} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
      <Fehler text={fehler} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-sekundaer" onClick={onAbbrechen}>{t('Abbrechen')}</button>
        <button className="btn-primaer">{knopf}</button>
      </div>
    </form>
  )
}

/** Alle Ordner der Anlage als eingerückte Liste; der jetzige und unmögliche sind gesperrt */
function OrdnerWahl({ ablage, x, onWahl }: { ablage: Ablage; x: Eintrag; onWahl: (nach: string | null) => void }) {
  const jetzt = istDatei(x) ? x.ordner_id : x.eltern_id
  const zeilen: { id: string | null; name: string; tiefe: number }[] = [{ id: null, name: t('Dateien'), tiefe: 0 }]
  const gehen = (id: string | null, tiefe: number) => { for (const o of ablage.unterordner(id).filter((y) => !istFest(y))) { zeilen.push({ id: o.id, name: o.name, tiefe }); gehen(o.id, tiefe + 1) } }
  gehen(null, 1)
  return (
    <ul className="max-h-[60dvh] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200" data-ordner-wahl>
      {zeilen.map((z) => {
        const grund = z.id === jetzt ? t('liegt schon hier') : ablage.verschiebenFehler(x, z.id)
        return (
          <li key={z.id ?? 'oben'}>
            <button type="button" disabled={!!grund} onClick={() => onWahl(z.id)} className="flex w-full items-center gap-2 py-2 pr-3 text-left hover:bg-akzent-hell disabled:text-slate-400 disabled:hover:bg-transparent"
              style={{ paddingLeft: `${0.75 + z.tiefe * 1.25}rem` }}>
              <Folder className="size-5 shrink-0" strokeWidth={1.5} aria-hidden /><span className="min-w-0 break-words">{z.name}{grund && <span className="block text-xs">{grund}</span>}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Ansicht({ name, fassung }: { name: string; fassung: Fassung }) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [fehler, setFehler] = useState('')
  const bild = vorschauArt(name) === 'bild'
  useEffect(() => {
    let weg = false
    let u = ''
    inhaltHolen(name, fassung).then((b) => {
      if (weg) return
      setBlob(b)
      if (bild) setUrl(u = URL.createObjectURL(b))
    }).catch((e) => { if (!weg) setFehler(fehlertext(e)) })
    return () => { weg = true; if (u) URL.revokeObjectURL(u) }
  }, [name, fassung, bild])
  if (fehler) return <Fehler text={fehler} />
  if (!blob) return <Laden />
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><button type="button" className="btn-sekundaer" onClick={() => herunterladen(blob, name, 'application/octet-stream')}>{t('Herunterladen')}</button></div>
      {bild ? url && <img src={url} alt={name} className="mx-auto max-h-[65dvh] max-w-full" />
        : <Suspense fallback={<Laden />}><PdfAnsicht blob={blob} /></Suspense>}
    </div>
  )
}
