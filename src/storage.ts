import { useEffect, useState } from 'react'
import { emptyForm, parseDate, type FormData } from './form'
import { parseOib } from './oib'

const ENTRIES = 'eori.entries'

/** A form kept in this browser: the one draft while typing, or a saved record that never changes. */
export interface Entry { id: string; kind: 'draft' | 'saved'; data: FormData; at: string }

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch { /* private mode or full: keep working without storage */ }
}

/** The one draft: the form being typed, not yet saved. */
export const DRAFT_ID = 'draft'
const newId = () => Math.random().toString(36).slice(2, 10)

/** True when the user typed something; the date alone is not content. */
export function hasContent(data: FormData): boolean {
  const empty = emptyForm()
  return (Object.keys(data) as (keyof FormData)[]).some(k => k !== 'date' && data[k] !== empty[k])
}

/** Same content in every field; the OIB and the date compare by meaning, not by how they are written. */
export function sameForm(a: FormData, b: FormData): boolean {
  const day = (t: string) => parseDate(t)?.getTime() ?? t
  return (Object.keys(a) as (keyof FormData)[]).every(k =>
    k === 'oib' ? parseOib(a.oib) === parseOib(b.oib) : k === 'date' ? day(a.date) === day(b.date) : a[k] === b[k])
}

/** At most one draft, then saved companies newest first. Older stores with several drafts keep the newest. */
function normalize(list: Entry[]): Entry[] {
  const byNewest = [...list].sort((a, b) => b.at.localeCompare(a.at))
  const draft = byNewest.find(e => e.kind === 'draft')
  // Records from older versions lack newer fields.
  const full = (e: Entry): Entry => ({ ...e, data: { ...emptyForm(), ...e.data } })
  return [...(draft ? [full({ ...draft, id: DRAFT_ID })] : []), ...byNewest.filter(e => e.kind === 'saved').map(full)]
}

export function useEntries() {
  const [entries, setEntries] = useState<Entry[]>(() => normalize(read<Entry[]>(ENTRIES, [])))
  useEffect(() => write(ENTRIES, entries.length ? entries : null), [entries])
  const at = () => new Date().toISOString()
  const update = (f: (list: Entry[]) => Entry[]) => setEntries(list => normalize(f(list)))
  return {
    entries,
    /** Keeps the form in the one draft; an empty form removes it. */
    draft(data: FormData) {
      update(list => {
        const old = list.find(e => e.kind === 'draft')
        if (old && sameForm(old.data, data)) return list
        const rest = list.filter(e => e.kind !== 'draft')
        return hasContent(data) ? [{ id: DRAFT_ID, kind: 'draft', data, at: at() }, ...rest] : rest
      })
    },
    /** Stores the form as a new saved record and ends the draft. */
    save(data: FormData) {
      update(list => [{ id: newId(), kind: 'saved', data: { ...data, oib: parseOib(data.oib) }, at: at() },
        ...list.filter(e => e.kind !== 'draft')])
    },
    remove(id: string) { update(list => list.filter(e => e.id !== id)) },
    clear() { setEntries([]) },
  }
}

export type Theme = 'system' | 'light' | 'dark'

const THEME = 'eori.theme'

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const t = localStorage.getItem(THEME)
      return t === 'light' || t === 'dark' ? t : 'system'
    } catch {
      return 'system'
    }
  })
  useEffect(() => {
    try {
      if (theme === 'system') localStorage.removeItem(THEME)
      else localStorage.setItem(THEME, theme)
    } catch { /* ignore */ }
    if (theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = theme
  }, [theme])
  return [theme, setTheme] as const
}
