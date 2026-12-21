import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FillError } from './errors'
import { emptyForm, extraPairs, formatDate, parseDate, type FormData } from './form'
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

/** Fills the official form with `data` and shows it in `tab`, or downloads it when pop-ups are blocked. */
async function showPdf(data: FormData, tab: Window | null) {
  const [template, font] = await Promise.all(['obrazac.pdf', 'font.ttf'].map(async url => {
    const r = await fetch(url)
    if (!r.ok) throw new FillError('Nisam mogao učitati obrazac. Pokušaj ponovno.')
    return r.arrayBuffer()
  }))
  const { fillPdf } = await import('./fill')
  const pdf = await fillPdf(template, font, data)
  const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }))
  if (tab) tab.location.href = url
  else {
    const a = document.createElement('a')
    a.href = url
    a.download = `EORI-zahtjev-${parseOib(data.oib)}.pdf`
    a.click()
  }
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

  const set = <K extends keyof FormData>(key: K, value: FormData[K]) => edit(d => ({ ...d, [key]: value }))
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
          return next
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
        <p className="lead">Upiši OIB, provjeri podatke i otvori popunjen službeni obrazac.</p>
      </header>

      {status && !status.error && <p className="notice" role="status">{status.text}</p>}

      <form onSubmit={submit} onInvalidCapture={e => croatianMessage(e.target as Control)} onInputCapture={e => (e.target as Control).setCustomValidity?.('')}>
        <section className="card oib-card">
          <label htmlFor="oib" className="oib-label">OIB tvrtke</label>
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
                        <button type="button" className="pdf-btn" aria-label={`Otvori PDF: ${name}`} title="Otvori PDF u novoj kartici"
                          onClick={() => recordPdf(e)}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5" /></svg>
                          PDF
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
        </ol>
        <p role="alert" className="status error">{status?.error ? status.text : ''}</p>
      </form>

      <footer className="foot">
        <p>PDF nastaje u pregledniku i podaci ostaju na ovom uređaju. Alat ne predaje zahtjev Carini i nije službeni.</p>
        <a href="https://carina.gov.hr/e-carina/eori/2486" target="_blank" rel="noopener">Upute za predaju na carina.gov.hr</a>
      </footer>
    </div>
  )
}

function hint(state: ReturnType<typeof oibState>, lookup: Lookup): string {
  if (state === 'empty') return 'Upiši ili zalijepi OIB, s razmacima ili HR prefiksom. Naziv i adresa tvrtke popune se iz Sudskog registra.'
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
