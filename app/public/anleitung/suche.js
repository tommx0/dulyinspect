// Suche in der Bedienungsanleitung: läuft ganz im Browser über den Text dieser Seite, ohne Server und ohne eigenes Verzeichnis.
// Neue Abschnitte in index.html sind dadurch von selbst auffindbar. Eigene Datei statt Inline-Skript wegen script-src 'self'.
(() => {
  const leiste = document.querySelector('.suche')
  const main = document.querySelector('main')
  if (!leiste || !main) return
  const feld = leiste.querySelector('input')
  const fenster = leiste.querySelector('.suche-fenster')
  const liste = leiste.querySelector('.suche-treffer')
  const meldung = leiste.querySelector('.suche-meldung')
  const MAX = 20

  // ---------- Text angleichen: Groß/klein, ä = ae, ß = ss, Akzente und Bindestriche egal („Email“ findet „E-Mail“)
  const UMLAUT = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }
  const zeichen = (z) => {
    const k = z.toLowerCase()
    if (UMLAUT[k]) return UMLAUT[k]
    if (/[-\u00ad\u2010\u2011]/.test(k)) return ''
    if (/\s/.test(k)) return ' '
    return k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  }
  /** Angeglichener Text und je Zeichen die Stelle im Original (für Auszug und Markierung). */
  const angleichen = (text) => {
    let norm = ''
    const stelle = []
    for (let i = 0; i < text.length; i++) for (const z of zeichen(text[i])) { norm += z; stelle.push(i) }
    return { norm, stelle }
  }

  // ---------- Verzeichnis: ein Eintrag je Überschrift mit dem Text bis zur nächsten
  const BLOCK = 'p, li, td, th, figcaption, div, h2, h3, h4'
  const ohneNummer = (h) => {
    const k = h.cloneNode(true)
    k.querySelectorAll('.kapitelnr').forEach((n) => n.remove())
    return k.textContent.replace(/\s+/g, ' ').trim()
  }
  const abschnitte = []
  {
    let kapitel = null, thema = null, offen = null, block = null
    const gang = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeType === 1 && n.matches('.nur-druck, .einleitung') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    })
    while (gang.nextNode()) {
      const n = gang.currentNode
      if (n.nodeType === 1) {
        if (!/^H[234]$/.test(n.tagName)) continue
        const titel = ohneNummer(n)
        if (n.tagName === 'H2') { kapitel = titel; thema = null }
        const pfad = n.tagName === 'H2' ? [] : n.tagName === 'H3' ? [kapitel] : [kapitel, thema]
        if (n.tagName === 'H3') thema = titel
        offen = { h: n, titel, pfad: pfad.filter(Boolean).join(' › '), anker: n.id || offen?.anker || '', text: '', knoten: [] }
        block = null
        abschnitte.push(offen)
      } else if (offen && !n.parentElement.closest('h2, h3, h4')) {
        const b = n.parentElement.closest(BLOCK)
        if (b !== block && offen.text) offen.text += ' '
        block = b
        offen.knoten.push({ n, ab: offen.text.length })
        offen.text += n.data
      }
    }
    for (const a of abschnitte) {
      a.t = angleichen(a.text)
      a.titelNorm = angleichen(a.titel).norm
      a.pfadNorm = angleichen(a.pfad).norm
    }
  }

  // ---------- Suchen
  const FUELLWOERTER = new Set(('aber als am an auf aus bei bin das dem den der des die ein eine einen einer eines er es fuer habe hat ich im in ist '
    + 'kann man mein meine mich mir mit muss oder sich sie sind so um und vom von warum was wenn werden wie wird wo zu zum zur').split(' '))
  /** Wortstamm, grob: „austauschen“ findet auch „Austausch“, „drucke“ auch „drucken“. */
  const stamm = (w) => {
    if (w === 'email') return 'mail' // das Kapitel heißt „Mail“
    const s = w.replace(/(ungen|ung|en|er|es|e|n|s)$/, '')
    return s.length >= 4 ? s : w
  }
  const woerter = (eingabe) => {
    const alle = [...new Set(angleichen(eingabe).norm.split(/[^\p{L}\p{N}]+/u).filter(Boolean))]
    const ohne = alle.filter((w) => !FUELLWOERTER.has(w))
    return ohne.length ? ohne : alle
  }
  const amWortanfang = (text, w) => {
    for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) if (i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1])) return true
    return false
  }
  const suchen = (eingabe) => {
    const ww = woerter(eingabe)
    if (!ww.length) return []
    const wendung = angleichen(eingabe).norm.trim().replace(/\s+/g, ' ')
    const treffer = []
    for (const a of abschnitte) {
      let punkte = 0
      for (const w of ww) {
        const s = stamm(w)
        let p = 0
        if (a.titelNorm.includes(w)) p += amWortanfang(a.titelNorm, w) ? 20 : 12
        else if (a.titelNorm.includes(s)) p += 9
        if (a.t.norm.includes(w)) p += amWortanfang(a.t.norm, w) ? 5 : 3
        else if (a.t.norm.includes(s)) p += 1
        if (!p && a.pfadNorm.includes(s)) p = 1
        if (!p) { punkte = 0; break }
        punkte += p
      }
      if (!punkte) continue
      if (ww.length > 1 && a.titelNorm.includes(wendung)) punkte += 20
      if (ww.length > 1 && a.t.norm.includes(wendung)) punkte += 10
      treffer.push({ a, punkte })
    }
    return treffer.sort((x, y) => y.punkte - x.punkte).map((t) => t.a)
  }

  /** Fundstellen [von, bis) im Original; je Wort die genaue Schreibweise, sonst der Wortstamm. */
  const stellen = ({ norm, stelle }, ww) => {
    const roh = []
    for (const w of ww) {
      const s = norm.includes(w) ? w : stamm(w)
      for (let i = norm.indexOf(s); i >= 0; i = norm.indexOf(s, i + s.length)) roh.push([stelle[i], stelle[i + s.length - 1] + 1])
    }
    roh.sort((x, y) => x[0] - y[0])
    const aus = []
    for (const r of roh) {
      const letzte = aus.at(-1)
      if (letzte && r[0] <= letzte[1]) letzte[1] = Math.max(letzte[1], r[1])
      else aus.push([...r])
    }
    return aus
  }
  /** Fundstelle, um die herum die meisten verschiedenen Suchwörter stehen. */
  const besteStelle = (text, funde) => {
    let beste = funde[0], meiste = 0
    for (const f of funde) {
      const n = new Set(funde.filter((g) => g[0] >= f[0] && g[1] <= f[0] + 120).map((g) => angleichen(text.slice(...g)).norm)).size
      if (n > meiste) { meiste = n; beste = f }
    }
    return beste
  }

  // ---------- Anzeige
  const mitMarken = (ziel, text, funde, von = 0, bis = text.length) => {
    let pos = von
    for (const [a, b] of funde) {
      if (a < pos || b > bis) continue
      ziel.append(text.slice(pos, a))
      const m = document.createElement('mark')
      m.textContent = text.slice(a, b)
      ziel.append(m)
      pos = b
    }
    ziel.append(text.slice(pos, bis))
  }
  const element = (tag, klasse) => Object.assign(document.createElement(tag), { className: klasse })

  let gezeigt = [], aktiv = -1
  const offenIst = () => !fenster.hidden
  const aktivieren = (i) => {
    aktiv = i
    ;[...liste.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i)))
    if (i < 0) return feld.removeAttribute('aria-activedescendant')
    feld.setAttribute('aria-activedescendant', liste.children[i].id)
    liste.children[i].scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }
  const oeffnen = (auf) => {
    fenster.hidden = !auf
    feld.setAttribute('aria-expanded', String(auf && gezeigt.length > 0))
  }
  const zeigen = () => {
    const eingabe = feld.value.trim()
    const ww = woerter(eingabe)
    liste.replaceChildren()
    gezeigt = []
    aktivieren(-1)
    if (eingabe.length < 2 || !ww.length) { meldung.textContent = ''; markieren(null); return oeffnen(false) }
    const alle = suchen(eingabe)
    gezeigt = alle.slice(0, MAX)
    gezeigt.forEach((a, i) => {
      const li = element('li', '')
      li.id = `treffer-${i}`
      li.setAttribute('role', 'option')
      li.setAttribute('aria-selected', 'false')
      if (a.pfad) li.append(Object.assign(element('span', 'pfad'), { textContent: a.pfad }))
      const titel = element('span', 'name')
      mitMarken(titel, a.titel, stellen(angleichen(a.titel), ww))
      li.append(titel)
      const funde = stellen(a.t, ww)
      const mitte = funde.length ? besteStelle(a.text, funde)[0] : 0
      let von = Math.max(0, mitte - 50)
      if (von) von = a.text.indexOf(' ', von) + 1
      if (von > mitte) von = mitte
      let bis = Math.min(a.text.length, von + 170)
      if (bis < a.text.length) bis = Math.max(a.text.lastIndexOf(' ', bis), von + 60)
      if (a.text.trim()) {
        const auszug = element('span', 'auszug')
        if (von) auszug.append('… ')
        mitMarken(auszug, a.text, funde, von, bis)
        if (bis < a.text.length) auszug.append(' …')
        li.append(auszug)
      }
      li.addEventListener('click', () => springen(i))
      liste.append(li)
    })
    meldung.textContent = !alle.length ? `Nichts gefunden zu „${eingabe}“. Versuchen Sie ein kürzeres oder anderes Wort.`
      : alle.length > MAX ? `${alle.length} Treffer, die besten ${MAX} werden gezeigt`
        : alle.length === 1 ? '1 Treffer' : `${alle.length} Treffer`
    fenster.scrollTop = 0
    oeffnen(true)
  }

  /** Fundstellen im Abschnitt farbig hinterlegen, ohne die Seite zu verändern (ältere Browser: ohne Farbe). */
  const bereich = (a, [von, bis]) => {
    const ort = (p) => { const k = a.knoten.findLast((x) => x.ab <= p); return [k.n, Math.min(p - k.ab, k.n.data.length)] }
    const r = new Range()
    r.setStart(...ort(von))
    const [n, p] = ort(bis - 1)
    r.setEnd(n, Math.min(p + 1, n.data.length))
    return r
  }
  const markieren = (bereiche) => {
    if (!globalThis.CSS?.highlights || !globalThis.Highlight) return
    if (bereiche?.length) CSS.highlights.set('suche', new Highlight(...bereiche))
    else CSS.highlights.delete('suche')
  }
  const springen = (i) => {
    const a = gezeigt[i]
    if (!a) return
    const ww = woerter(feld.value)
    const funde = stellen(a.t, ww)
    markieren(funde.map((f) => bereich(a, f)))
    oeffnen(false)
    feld.blur()
    if (a.anker) history.pushState(null, '', `#${a.anker}`)
    // Zur Überschrift; steht die Fundstelle weit darunter, direkt dorthin
    let ziel = a.h
    if (funde.length && !ww.every((w) => a.titelNorm.includes(stamm(w)))) {
      const r = bereich(a, besteStelle(a.text, funde))
      if (r.getBoundingClientRect().top - a.h.getBoundingClientRect().top > innerHeight * 0.6) ziel = r.startContainer.parentElement.closest(BLOCK)
    }
    ziel.scrollIntoView({ block: 'start', behavior: 'instant' })
    a.h.tabIndex = -1
    a.h.focus({ preventScroll: true })
  }

  // ---------- Bedienung
  feld.addEventListener('input', zeigen)
  feld.addEventListener('focus', () => { if (gezeigt.length) oeffnen(true) })
  feld.addEventListener('keydown', (e) => {
    if (e.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!offenIst()) { feld.value = ''; zeigen() }
      oeffnen(false)
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && gezeigt.length) {
      e.preventDefault()
      oeffnen(true)
      const n = gezeigt.length
      aktivieren(e.key === 'ArrowDown' ? (aktiv + 1) % n : (aktiv <= 0 ? n : aktiv) - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      springen(Math.max(aktiv, 0))
    }
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.target === feld) return
    e.preventDefault()
    feld.focus()
    feld.select()
  })
  document.addEventListener('pointerdown', (e) => { if (!leiste.contains(e.target)) oeffnen(false) })
  leiste.addEventListener('focusout', (e) => { if (e.relatedTarget && !leiste.contains(e.relatedTarget)) oeffnen(false) })

  leiste.hidden = false
  document.documentElement.classList.add('mit-suche')
})()
