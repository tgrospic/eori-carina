import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FillError } from './errors'
import { emptyForm, extraPairs, formatDate, parseDate, type FormData } from './form'
import { OFFICES, mailLink, officeFor, pdfName } from './offices'
import { oibState, parseOib } from './oib'
import { lookupCompany } from './sudreg'
import { DRAFT_ID, hasContent, sameForm, useEntries, useTheme, type Entry, type Theme } from './storage'

type Lookup =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; source: 'saved' | 'register' }
  | { kind: 'missing' }
  | { kind: 'offline' }

// Opened on the click itself, while it still counts as the user's: a tab opened after an await is blocked.
const openTab = () => window.open('', '_blank')

/** The official form filled with `data`, as a blob URL. */
async function pdfUrl(data: FormData) {
  const [template, font] = await Promise.all(['obrazac.pdf', 'font.ttf'].map(async url => {
    const r = await fetch(url)
    if (!r.ok) throw new FillError('Nisam mogao učitati obrazac. Pokušaj ponovno.')
    return r.arrayBuffer()
  }))
  const { fillPdf } = await import('./fill')
  const pdf = await fillPdf(template, font, data)
  return URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }))
}

function download(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}

/** Shows the filled form in `tab`, or downloads it when pop-ups are blocked. */
async function showPdf(data: FormData, tab: Window | null) {
  const url = await pdfUrl(data)
  if (tab) tab.location.href = url
  else download(url, pdfName(data))
}

/** Day and month; the year only when it is not this year. */
const shortDate = (at: string) => {
  const d = new Date(at)
  return d.toLocaleDateString('hr-HR', d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'numeric' } : undefined)
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

/** The browser's own messages follow its language; these say the same in Croatian. */
function croatianMessage(el: Control) {
  const v = el.validity
  el.setCustomValidity('')
  el.setCustomValidity(
    v.valueMissing ? (el instanceof HTMLInputElement && el.type === 'radio' ? 'Odaberi jednu mogućnost.' : 'Ispuni ovo polje.')
      : v.typeMismatch && el.type === 'email' ? 'Upiši ispravnu adresu e-pošte, npr. ime@tvrtka.hr.'
      : v.patternMismatch ? (el.title || 'Neispravan oblik.')
      : v.tooLong ? 'Predugačko.'
      : v.customError || v.badInput ? 'Neispravna vrijednost.' : '')
}

/** A date as Croatians write it, whichever way it was stored (older records hold 2026-12-21). */
const showDate = (text: string) => { const d = parseDate(text); return d ? formatDate(d) : text }

const groupOib = (oib: string) => oib.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1 $2 $3 $4')

export function App() {
  const [data, setData] = useState<FormData>(emptyForm)
  const [lookup, setLookup] = useState<Lookup>({ kind: 'idle' })
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null)
  /** The saved record whose email is being confirmed. */
  const [mailing, setMailing] = useState<Entry | null>(null)
  const mailDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (mailing) mailDialog.current?.showModal() }, [mailing])
  const [consentHelp, setConsentHelp] = useState(false)
  const helpButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!consentHelp) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest('.help-anchor')) setConsentHelp(false)
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', close)
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', close) }
  }, [consentHelp])
  const store = useEntries()
  const [theme, setTheme] = useTheme()
  const lastLookup = useRef('')

  // Every change is kept at once, so the draft shows in the list while typing.
  // A selected saved record stays selected while the form still matches it; the first change starts the draft.
  const touched = useRef(false)
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => {
    if (!touched.current) return
    const record = store.entries.find(e => e.id === selected)
    if (record && sameForm(record.data, data)) return
    if (selected) setSelected(null)
    store.draft(data)
  }, [data])

  const edit = (next: (d: FormData) => FormData) => { touched.current = true; setStatus(null); setData(next) }

  /** A new city picks its office unless the user chose one: the office is still empty or the old city's guess. */
  const withOffice = (prev: FormData, next: FormData): FormData =>
    next.city !== prev.city && (!prev.office || prev.office === officeFor(prev.city))
      ? { ...next, office: officeFor(next.city) ?? '' } : next
  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => edit(d => withOffice(d, { ...d, [key]: value }))
  const oib = parseOib(data.oib)
  const state = oibState(data.oib)
  // Like a dropdown: digits typed so far narrow the saved records; a complete OIB, like the draft, shows them all.
  const shown = store.entries.filter(e => e.kind === 'draft' || !oib || state === 'valid' || parseOib(e.data.oib).startsWith(oib))

  /** Loads an entry into the form. A saved record stays as it is; changing the form makes a draft from it. */
  function open(e: Entry) {
    const oib = parseOib(e.data.oib)
    setSelected(e.kind === 'saved' ? e.id : null)
    edit(() => ({ ...e.data, oib: oib.length === 11 ? groupOib(oib) : e.data.oib, date: showDate(e.data.date) }))
    lastLookup.current = oib
    setLookup(e.kind === 'saved' ? { kind: 'found', source: 'saved' } : { kind: 'idle' })
    setStatus(null)
  }

  function startNew() {
    touched.current = false
    setSelected(null)
    lastLookup.current = ''
    setData(emptyForm())
    setLookup({ kind: 'idle' })
  }

  useEffect(() => {
    if (state !== 'valid' || lastLookup.current === oib) return
    lastLookup.current = oib
    const ctrl = new AbortController()
    setLookup({ kind: 'loading' })
    lookupCompany(oib, ctrl.signal)
      .then(found => {
        if (!found) return setLookup({ kind: 'missing' })
        edit(d => {
          const next = { ...d }
          for (const k of ['company', 'shortName', 'street', 'city'] as const) if (found[k]) next[k] = found[k]
          return withOffice(d, next)
        })
        setLookup({ kind: 'found', source: 'register' })
      })
      .catch(e => { if (e.name !== 'AbortError') setLookup({ kind: 'offline' }) })
    return () => ctrl.abort()
  }, [oib, state])

  /** The PDF of a saved record, as it was saved. */
  async function recordPdf(e: Entry) {
    const tab = openTab()
    try { await showPdf(e.data, tab) } catch (err) {
      tab?.close()
      setStatus({ text: err instanceof FillError ? err.message : 'PDF se nije mogao pripremiti.', error: true })
    }
  }

  /** Opens the mail app with the email filled in; the PDF is attached by hand. */
  function recordMail(e: Entry) {
    // A webmail registered for mailto: opens in the new tab; without a tab (pop-ups blocked) it opens here.
    if (!window.open(mailLink(e.data), '_blank')) location.href = mailLink(e.data)
  }

  /** Empties the form and drops the draft; saved records stay. */
  function reset() {
    store.remove(DRAFT_ID)
    startNew()
    setStatus(null)
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setStatus(null)
    if (state !== 'valid') {
      document.getElementById('oib')?.focus()
      return setStatus({ text: 'OIB nije ispravan. Provjeri znamenke.', error: true })
    }
    if (!parseDate(data.date)) {
      document.getElementById('date')?.focus()
      return setStatus({ text: 'Datum ne postoji. Upiši ga kao 21.12.2026.', error: true })
    }
    const half = extraPairs.find(([c, id]) => Boolean(data[c].trim()) !== Boolean(data[id].trim()))
    if (half) {
      ;(document.getElementById('extras') as HTMLDetailsElement).open = true
      document.getElementById(data[half[0]].trim() ? half[1] : half[0])?.focus()
      return setStatus({ text: 'Za svaki dodatni broj upiši i državu i broj.', error: true })
    }
    // Identical to a saved record in every field: nothing new is saved.
    const known = store.entries.some(e => e.kind === 'saved' && sameForm(e.data, data))
    if (known) store.remove(DRAFT_ID)
    else store.save(data)
    startNew()
    scrollTo({ top: 0, behavior: 'smooth' })
    setStatus({ text: `${data.company} je ${known ? 'već spremljen' : 'spremljen'}. Klikni PDF uz njega ispod OIB-a i otvorit će se popunjen obrazac.` })
  }

  const text = (key: keyof FormData, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label} id={key} optional={!props.required}>
      <input id={key} name={key} value={data[key]} onChange={e => set(key, e.target.value as never)} {...props} />
    </Field>
  )

  return (
    <div className="page">
      <header className="top">
        <div className="top-bar">
          <span className="overline">Carinski obrasci · Hrvatska</span>
          <ThemeSwitch theme={theme} onChange={setTheme} />
        </div>
        <h1>EORI zahtjev</h1>
        <p className="lead">
          Upiši OIB i provjeri podatke tvrtke. Stranica popuni službeni obrazac kao PDF i pripremi e-poštu nadležnom
          carinskom uredu. Ti preuzmeš PDF, priložiš ga e-pošti i pošalješ.
        </p>
        <p className="lead aside"><em>Carina traži Word (.doc) obrazac e-poštom. Ova stranica ga popunjava umjesto tebe, jer netko mora.</em></p>
      </header>

      {status && !status.error && <p className="notice" role="status">{status.text}</p>}

      <form onSubmit={submit} onInvalidCapture={e => croatianMessage(e.target as Control)} onInputCapture={e => (e.target as Control).setCustomValidity?.('')}>
        <section className="card oib-card">
          <label htmlFor="oib" className="oib-label">OIB tvrtke <span className="muted">(podaci iz Sudskog registra)</span></label>
          <div className={`oib-combo ${shown.length ? 'open' : ''}`}>
            <div className="oib-row">
              <div className={`oib-wrap ${state}`}>
                <input id="oib" name="oib" className="oib-input" inputMode="text" autoComplete="off" spellCheck={false}
                  placeholder="HR 123 456 789 01" value={data.oib} required aria-describedby="oib-hint"
                  aria-controls={shown.length ? 'entries' : undefined}
                  aria-invalid={state === 'invalid'} onChange={e => set('oib', e.target.value)}
                  onBlur={() => state === 'valid' && set('oib', groupOib(oib))} />
                <OibBadge state={state} count={oib.length} />
              </div>
              {hasContent(data) && (
                <button type="button" className="oib-clear" onClick={reset} title="Obriši nacrt i isprazni obrazac; spremljeno ostaje">Očisti</button>
              )}
            </div>
            {shown.length > 0 && (
              <ul id="entries" className="entries" aria-label="Spremljeno u pregledniku">
                {shown.map(e => {
                  const current = e.kind === 'draft' ? !selected && hasContent(data) : e.id === selected
                  const entryOib = parseOib(e.data.oib)
                  const name = e.data.company || (entryOib ? `OIB ${groupOib(entryOib)}` : e.data.contact || 'Novi zahtjev')
                  return (
                    <li key={e.id} className={current ? 'current' : ''}>
                      <button type="button" className="entry" onClick={() => open(e)} aria-current={current || undefined}
                        title={current ? 'Trenutno u obrascu' : `Otvori: ${name}`}>
                        <span className="entry-name">{name}</span>
                        <span className="entry-meta">
                          {e.kind === 'draft'
                            ? <span className={`tag ${current ? 'live' : ''}`}>{current ? 'U izradi' : 'Nacrt'}</span>
                            : <span className="entry-date" title={new Date(e.at).toLocaleString('hr-HR')}>{shortDate(e.at)}</span>}
                          {e.data.company && entryOib.length === 11 && <span className="entry-oib">{groupOib(entryOib)}</span>}
                        </span>
                      </button>
                      {e.kind === 'saved' && (
                        <button type="button" className="pdf-btn soft" aria-label={`Otvori PDF: ${name}`} title="Otvori PDF u novoj kartici"
                          onClick={() => recordPdf(e)}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5" /></svg>
                          PDF
                        </button>
                      )}
                      {e.kind === 'saved' && (
                        <button type="button" className="pdf-btn" aria-label={`Pripremi e-poštu: ${name}`}
                          title="Pripremi e-poštu za carinski ured" onClick={() => setMailing(e)}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3zM3 7l9 6 9-6" /></svg>
                          E-pošta
                        </button>
                      )}
                      <button type="button" className="icon" aria-label={`Obriši ${name}`} title="Obriši iz preglednika"
                        onClick={() => { store.remove(e.id); if (current) startNew() }}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                      </button>
                    </li>
                  )
                })}
                {store.entries.length > 1 && (
                  <li className="entries-foot">
                    <span>{store.entries.length} spremljeno u pregledniku</span>
                    <button type="button" className="link" onClick={() => { store.clear(); startNew() }}>Obriši sve</button>
                  </li>
                )}
              </ul>
            )}
          </div>
          <p id="oib-hint" className={`hint ${state === 'invalid' || lookup.kind === 'offline' ? 'warn' : ''}`} aria-live="polite">
            {hint(state, lookup)}
          </p>
        </section>

        <section className="card" aria-labelledby="company-h">
          <h2 id="company-h">Podaci tvrtke</h2>
          {text('company', 'Puni naziv tvrtke', { required: true, maxLength: 160, autoComplete: 'organization' })}
          {text('shortName', 'Skraćeni naziv', { maxLength: 100 })}
          {text('street', 'Ulica i kućni broj', { required: true, maxLength: 90, autoComplete: 'address-line1' })}
          <div className="row zip-row">
            {text('zip', 'Poštanski broj', { required: true, inputMode: 'numeric', pattern: '[0-9]{5}', title: 'Pet znamenki, npr. 10000.', maxLength: 5, autoComplete: 'postal-code' })}
            {text('city', 'Mjesto', { required: true, maxLength: 70, autoComplete: 'address-level2' })}
          </div>
        </section>

        <section className="card" aria-labelledby="contact-h">
          <h2 id="contact-h">Kontakt i potpis</h2>
          {text('contact', 'Kontakt osoba', { required: true, maxLength: 80, autoComplete: 'name' })}
          <div className="row">
            {text('phone', 'Telefon', { required: true, type: 'tel', maxLength: 45, autoComplete: 'tel' })}
            {text('email', 'E-pošta', { required: true, type: 'email', maxLength: 90, autoComplete: 'email' })}
          </div>
          <div className="office">
            <Field label="Carinski ured kojem šalješ zahtjev" id="office">
              <select id="office" name="office" value={data.office} onChange={e => set('office', e.target.value)} required
                aria-describedby="office-hint">
                <option value="">Odaberi grad</option>
                {OFFICES.map(([name, email]) => <option key={email} value={email}>{name} · {email}</option>)}
              </select>
            </Field>
            <p id="office-hint" className="hint">
              🛡️ Samo ured nadležan za sjedište tvrtke. Zahtjev poslan na više adresa bit će{' '}
              <a href="https://carina.gov.hr/e-carina/eori/2486" target="_blank" rel="noopener">odbijen 😠</a>
            </p>
          </div>
          <div className="row">
            {text('place', 'Mjesto potpisa', { maxLength: 35, placeholder: data.city || 'Kao sjedište' })}
<Field label="Datum" id="date">
              <div className="date-field">
                <input id="date" name="date" value={data.date} onChange={e => set('date', e.target.value)} required
                  inputMode="numeric" placeholder="dd.mm.gggg." maxLength={12} title="Datum kao 21.12.2026."
                  pattern={'\\s*\\d{1,2}\\s*[.\\/\\-]\\s*\\d{1,2}\\s*[.\\/\\-]\\s*\\d{4}\\.?\\s*'} />
                <CalendarButton value={data.date} onPick={d => set('date', formatDate(d))} />
              </div>
            </Field>
          </div>
          <fieldset className="consent">
            <legend className="with-help">
              Javna objava podataka uz EORI
              <span className="help-anchor">
                <button type="button" className="help" ref={helpButton} aria-expanded={consentHelp} aria-controls="consent-help"
                  aria-label="Što znači javna objava?" title="Što znači javna objava?" onClick={() => setConsentHelp(o => !o)}>
                  <span aria-hidden="true">?</span>
                </button>
                {consentHelp && (
                  <span id="consent-help" role="dialog" aria-label="Javna objava podataka" className="popover"
                    style={{ '--arrow': `${(helpButton.current?.offsetLeft ?? 0) + (helpButton.current?.offsetWidth ?? 0) / 2}px` } as React.CSSProperties}>
                    <button type="button" className="popover-close" aria-label="Zatvori" onClick={() => setConsentHelp(false)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                    <span className="popover-p">Ako pristaneš, Carinska uprava šalje Europskoj komisiji tvoj EORI broj, naziv i adresu sjedišta. Komisija ih objavljuje na svojoj stranici za provjeru EORI brojeva, pa svatko može vidjeti da tvrtka ima EORI broj. Ako ne pristaneš, stranica potvrđuje samo da je broj valjan.</span>
                    <span className="popover-p quote">„Pristajem / ne pristajem da Ministarstvo financija, Carinska uprava podatke o EORI broju, prezimenu i imenu, nazivu i adresi prebivališta/sjedišta dostavi Europskoj komisiji radi javne objave na Internet stranici Europske komisije.”</span>
                  </span>
                )}
              </span>
            </legend>
            <div className="segmented">
              {([['yes', 'Pristajem'], ['no', 'Ne pristajem']] as const).map(([v, l]) => (
                <label key={v} className={data.consent === v ? 'on' : ''}>
                  <input type="radio" name="consent" value={v} checked={data.consent === v} required
                    onChange={() => set('consent', v)} />
                  {l}
                </label>
              ))}
            </div>
            <p className="hint">Objava nije obvezna.</p>
          </fieldset>
        </section>

        <details className="card extras" id="extras">
          <summary>Dodatni PDV i carinski brojevi <span className="muted">ako postoje</span></summary>
          {[1, 2].map(i => (
            <div className="row extra" key={`vat${i}`}>
              {text(`vatCountry${i}` as keyof FormData, `Država ${i}`, { maxLength: 55 })}
              {text(`vatId${i}` as keyof FormData, `PDV broj u EU ${i}`, { maxLength: 55 })}
            </div>
          ))}
          {[1, 2].map(i => (
            <div className="row extra" key={`cus${i}`}>
              {text(`customsCountry${i}` as keyof FormData, `Država ${i}`, { maxLength: 55 })}
              {text(`customsId${i}` as keyof FormData, `Carinski broj izvan EU ${i}`, { maxLength: 55 })}
            </div>
          ))}
        </details>

        <div className="actions">
          <button type="submit" className="primary">Spremi</button>
        </div>
        <ol className="hint save-hint">
          <li>Spremi: podaci se spremaju u ovaj preglednik.</li>
          <li>Zahtjev se pojavi gore, ispod OIB-a.</li>
          <li>Klikni PDF uz njega: popunjen obrazac otvara se u novoj kartici.</li>
          <li>Ispiši ga, potpiši i predaj Carini.</li>
          <li>Ili spremi PDF i klikni E-pošta: otvori se e-pošta odabranom carinskom uredu. Priloži PDF i pošalji.</li>
        </ol>
        <p role="alert" className="status error">{status?.error ? status.text : ''}</p>
      </form>

      {mailing && (
        <dialog ref={mailDialog} className="modal" aria-labelledby="mail-h" onClose={() => setMailing(null)}>
          <h2 id="mail-h">Priprema e-pošte</h2>
          <p className="modal-label">Stranica će:</p>
          <ul>
            <li>✉️ Otvoriti e-poštu {mailing.data.office
              ? <>uredu <strong>{mailing.data.office}</strong></>
              : <>bez primatelja (upiši adresu carinskog ureda)</>} s popunjenim predmetom i tekstom.</li>
          </ul>
          <div className="modal-you">
            <p className="modal-label">Ti zatim:</p>
            <p>📎 <strong>Priloži PDF zahtjeva e-pošti i pošalji.</strong></p>
            <p className="modal-note">PDF otvoriš gumbom PDF uz zapis i spremiš ga na računalo.</p>
          </div>
          <form method="dialog" className="actions">
            <button className="ghost">Odustani</button>
            <button className="primary" autoFocus onClick={() => recordMail(mailing)}>Nastavi</button>
          </form>
        </dialog>
      )}

      <footer className="foot">
        <p>PDF nastaje u pregledniku i podaci ostaju na ovom uređaju. Alat ne predaje zahtjev Carini i nije službeni.</p>
        <a href="https://carina.gov.hr/e-carina/eori/2486" target="_blank" rel="noopener">Upute za predaju na carina.gov.hr</a>
        <Skyline />
        <a className="repo" href="https://github.com/tgrospic/eori-carina" target="_blank" rel="noopener">
          <GitHubMark />
          Izvorni kod na GitHubu
        </a>
      </footer>
    </div>
  )
}

function hint(state: ReturnType<typeof oibState>, lookup: Lookup): string {
  if (state === 'empty') return ''
  if (state === 'typing') return 'OIB ima 11 znamenki.'
  if (state === 'invalid') return 'Ovaj OIB nije ispravan. Provjeri znamenke.'
  switch (lookup.kind) {
    case 'loading': return 'Tražim tvrtku u Sudskom registru…'
    case 'found': return lookup.source === 'saved' ? 'Otvoren spremljeni zapis. Izmjena stvara novi nacrt.' : 'Popunjeno iz Sudskog registra. Provjeri podatke.'
    case 'missing': return 'Tvrtka nije pronađena u Sudskom registru. Upiši podatke ručno.'
    case 'offline': return 'Sudski registar trenutno nije dostupan. Upiši podatke ručno.'
    default: return 'OIB je ispravan.'
  }
}

function OibBadge({ state, count }: { state: ReturnType<typeof oibState>; count: number }) {
  if (state === 'empty') return null
  if (state === 'valid') return <span className="badge ok" aria-label="Ispravan">✓</span>
  if (state === 'invalid') return <span className="badge bad" aria-label="Neispravan">!</span>
  return <span className="badge count">{count}/11</span>
}

const MONTHS = ['siječanj', 'veljača', 'ožujak', 'travanj', 'svibanj', 'lipanj', 'srpanj', 'kolovoz', 'rujan', 'listopad', 'studeni', 'prosinac']
const WEEKDAYS = ['Po', 'Ut', 'Sr', 'Če', 'Pe', 'Su', 'Ne']
const sameDay = (a: Date | null, b: Date) => !!a && a.toDateString() === b.toDateString()

/** A Croatian month calendar under the date field; the chosen day is written back in Croatian form. */
function CalendarButton({ value, onPick }: { value: string; onPick: (d: Date) => void }) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => new Date())
  const root = useRef<HTMLSpanElement>(null)
  const picked = parseDate(value)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', close)
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', close) }
  }, [open])
  const y = month.getFullYear(), m = month.getMonth()
  const lead = (new Date(y, m, 1).getDay() + 6) % 7
  const days = new Date(y, m + 1, 0).getDate()
  const today = new Date()
  return (
    <span ref={root}>
      <button type="button" className="date-btn" aria-label="Odaberi datum u kalendaru" aria-expanded={open} title="Kalendar"
        onClick={() => { setMonth(picked ?? new Date()); setOpen(o => !o) }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
      </button>
      {open && (
        <div className="cal" role="dialog" aria-label="Kalendar">
          <div className="cal-head">
            <button type="button" aria-label="Prethodni mjesec" onClick={() => setMonth(new Date(y, m - 1, 1))}>‹</button>
            <strong>{MONTHS[m]} {y}.</strong>
            <button type="button" aria-label="Sljedeći mjesec" onClick={() => setMonth(new Date(y, m + 1, 1))}>›</button>
          </div>
          <div className="cal-grid">
            {WEEKDAYS.map(w => <span key={w} className="cal-wd">{w}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
            {Array.from({ length: days }, (_, i) => {
              const d = new Date(y, m, i + 1)
              return (
                <button type="button" key={i} className={`cal-day ${sameDay(picked, d) ? 'sel' : ''} ${sameDay(today, d) ? 'today' : ''}`}
                  aria-label={formatDate(d)} aria-pressed={sameDay(picked, d)} onClick={() => { onPick(d); setOpen(false) }}>{i + 1}</button>
              )
            })}
          </div>
          <button type="button" className="link cal-today" onClick={() => { onPick(new Date()); setOpen(false) }}>Danas</button>
        </div>
      )}
    </span>
  )
}

function Field({ label, id, optional, children }: { label: string; id: string; optional?: boolean; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{optional && <span className="muted"> · neobvezno</span>}</label>
      {children}
    </div>
  )
}

const themeIcons: Record<Theme, ReactNode> = {
  system: <path d="M4 5h16v11H4zM9 20h6M12 16v4" />,
  light: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  dark: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />,
}
const themeNames: Record<Theme, string> = { system: 'Prema sustavu', light: 'Svijetla tema', dark: 'Tamna tema' }

function ThemeSwitch({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  return (
    <div className="theme" role="radiogroup" aria-label="Tema">
      {(['system', 'light', 'dark'] as const).map(t => (
        <button key={t} type="button" role="radio" aria-checked={theme === t} title={themeNames[t]}
          aria-label={themeNames[t]} onClick={() => onChange(t)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{themeIcons[t]}</svg>
        </button>
      ))}
    </div>
  )
}

// Cable car gondolas, as the [x, y] where each hangs from the cable.
const GONDOLAS: [number, number][] = [[232, 27], [256.5, 36.6]]

// Low houses in front, as [x, width, height]: each gets a tiled roof and a window.
const HOUSES: [number, number, number][] = [
  [0, 9, 8], [8, 9, 11], [16, 9, 7], [24, 9, 9], [96, 8, 6], [195, 8, 9], [202, 9, 7], [210, 8, 8],
  [218, 8, 8], [225, 9, 10], [233, 8, 7], [250, 9, 7], [286, 9, 9], [294, 8, 6], [301, 10, 10], [310, 9, 8],
  [318, 9, 11], [326, 9, 7], [334, 10, 9], [343, 9, 7], [351, 9, 10],
]

/** Zagreb skyline, traced from photos, in four layers from far to near so buildings overlap:
 * Medvednica with the Sljeme tower and the cable car; Cibona and Zagrepčanka on both sides of Sljeme, and a smaller cathedral; the Croatian National Theatre and
 * Lotrščak tower; St. Mark's church, the funicular (uspinjača) and low houses. */
function Skyline() {
  return (
    <svg className="skyline" viewBox="0 -44 360 124" aria-hidden="true" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="ridge-fade" gradientUnits="userSpaceOnUse" x1="-180" x2="540">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".3" stopColor="#fff" />
          <stop offset=".7" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="ridge-mask"><rect x="-180" y="-44" width="720" height="124" fill="url(#ridge-fade)" /></mask>
      </defs>
      {/* Medvednica, fading out to both sides, with the Sljeme TV tower on its top */}
      <path className="far" mask="url(#ridge-mask)" d={[
        // Medvednica: a long, wooded ridge running west to east past both edges, rising gently to a broad crest with Sljeme in the
        // middle, with a few soft secondary summits along it
        'M-180 80V61C-120 57-76 50-36 42S28 31 56 26C84 20 104 14 132 12S160 8 180 8S216 11 240 13C264 16 276 13 '
          + '296 17S344 30 380 36S460 50 540 57V80z',
        // Sljeme TV tower, traced from a photo: the wide ribbed drum near the base, the slim shaft, the head with
        // its narrower cap, and the tall antenna mast
        'M178.4 9.5v-3.5h-3.1v-6.4h2.9v-11h-1.8v-3.7h2.3V-17.5h.8l.25-23h.5l.25 23h.8v2.4h2.3v3.7h-1.8v11h2.9v6.4h-3.1V9.5z',
      ].join('')} />
      {/* Sljeme cable car (žičara): the cable from the valley up to the summit, with two gondolas */}
      <path className="cable" d="M340 68.7L184 8.5" />
      {GONDOLAS.map(([x, y]) => (
        <g key={x}>
          <path className="gondola" d={`M${x} ${y}v2.4`} />
          <path className="gondola-car" d={`M${x - 1} ${y + 2.4}h2v.6h-2zM${x - 1.2} ${y + 3}h2.4a1.4 1.4 0 0 1 1.4 1.4v2.6a1.6 1.6 0 0 1-1.6 1.6h-2a1.6 1.6 0 0 1-1.6-1.6v-2.6a1.4 1.4 0 0 1 1.4-1.4z`} />
          <path className="windows" d={`M${x - 2} ${y + 4.4}h4v1.8h-4z`} />
        </g>
      ))}
      <g className="back">
        <path d={[
          // Cibona: a glass cylinder with a rounded top, left of Sljeme
          'M140 80V14a9 7 0 0 1 18 0V80z',
          // Zagrepčanka: tall slab with an antenna mast, right of Sljeme
          'M200 80V16h5V6h2v10h15V80z',
        ].join('')} />
        <path className="windows" d="M148 18h2v62h-2z" />
        {/* cathedral, smaller and further right: two towers with slender spires, a gable between them */}
        <g transform="translate(262 80) scale(.8) translate(-232 -80)">
          <path d="M232 80V56h6V28l2-2 4-22 4 22 2 2V56l4-6 4 6V28l2-2 4-22 4 22 2 2V56h6V80z" />
          <path className="windows" d="M242 32h4v8h-4zM262 32h4v8h-4zM251 80v-12a3 3 0 0 1 6 0v12z" />
        </g>
      </g>
      <g className="mid">
        <path d={[
          // Croatian National Theatre: two wings with small corner domes, the raised centre with its main dome
          'M40 80V62h4v-3a2.5 2.5 0 0 1 5 0v3h3v-10h1q1-6 10-7v-3h1v3q9 1 10 7h1v10h3v-3a2.5 2.5 0 0 1 5 0v3h4V80z',
        ].join('')} />
        <path className="windows" d="M57 68a2 2 0 0 1 4 0v5h-4zM65 68a2 2 0 0 1 4 0v5h-4zM45 68h3v4h-3zM78 68h3v4h-3z" />
      </g>
      <g className="near">
        <path d={[
          // uspinjača: the hill and the arched upper station
          'M84 80L106 58V80zM106 80V50a6 3 0 0 1 12 0V80z',
          // Lotrščak: wide square tower under a jutting cornice, the round lookout with its balcony and cap,
          // and the flagpole
          'M124 80V32h26V80zM122 32v-3h30v3zM130 29v-2.5h14v2.5zM132.5 26.5v-7h9v7zM131 19.5l6-4 6 4z',
          'M136.6 15.5v-10h.8v10z',
          // St. Mark's: the broad steep roof seen from the side and the bell tower with its bulb cap
          'M152 80V60l6-16h22l6 16V40h1v-3l3-5 3 5v3h1V80z',
        ].join('')} />
        {/* St. Mark's roof, without color: Croatia's checks on the left, Zagreb's three white towers on the right */}
        <path className="slate" d="M153 60l6-15h20l6 15z" />
        <path className="roof" d="M158 47h8v6.5l-4 3-4-3zM172 47h8v6.5l-4 3-4-3z" />
        <path className="slate" d="M158 47h2v2h-2zM162 47h2v2h-2zM160 49h2v2h-2zM164 49h2v2h-2zM158 51h2v2h-2zM162 51h2v2h-2zM160 53h2v1.8h-2zM173 48h6v5.5l-3 2.2-3-2.2z" />
        <path className="roof" d="M173.2 54v-1.4h5.6V54zM173.2 54V50.4h.4v-.6h.4v.6h.4v-.6h.4v.6V54zM175.2 54V49.2h.4v-.6h.4v.6h.4v-.6h.4v.6V54zM177.2 54V50.4h.4v-.6h.4v.6h.4v-.6h.4v.6V54z" />
        {/* Lotrščak: windows, the iron wall anchors and the Croatian flag */}
        <path className="windows" d="M129 40a2.5 2.5 0 0 1 5 0v5h-5zM140 40a2.5 2.5 0 0 1 5 0v5h-5zM135 22h4v2.5h-4z" />
        <path className="anchors" d="M128 53l3 3m0-3l-3 3M143 53l3 3m0-3l-3 3M128 65l3 3m0-3l-3 3M143 65l3 3m0-3l-3 3" />
        <path className="tiles" d="M137.4 5.5h6v1.4h-6z" />
        <path className="roof" d="M137.4 6.9h6v1.4h-6z" />
        <path d="M137.4 8.3h6v1.4h-6z" />
        {HOUSES.map(([x, w, h]) => (
          <g key={x}>
            <path d={`M${x} 80v${-h}h${w}v${h}z`} />
            <path className="tiles" d={`M${x - 1} ${80 - h}L${x + w / 2} ${80 - h - w * 0.4}L${x + w + 1} ${80 - h}z`} />
            <path className="windows" d={`M${x + w / 2 - 1} ${80 - h + 2.5}h2v2h-2z`} />
          </g>
        ))}
        <path className="windows" d="M109 62v-8a3 3 0 0 1 6 0v8z" />
        <path className="track" d="M88 80L106 62" />
        <path className="car" d="M92.5 72.5l5.7-5.7 4.2 4.2-5.7 5.7z" />
      </g>
    </svg>
  )
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}
