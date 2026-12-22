// Compares the customs offices in src/offices.ts with the table on the Carinska uprava EORI page.
import { readFileSync } from 'node:fs'

const PAGE = 'https://carina.gov.hr/e-carina/eori/2486'
const ours = new Map([...readFileSync(new URL('../src/offices.ts', import.meta.url), 'utf8')
  .matchAll(/\['([^']+)', '(eori[^']*@carina\.hr)'\]/g)].map(m => [m[1], m[2]]))

const res = await fetch(PAGE)
if (!res.ok) throw new Error(`${PAGE}: HTTP ${res.status}`)
const cell = '<td[^>]*>(?:&nbsp;|\\s)*'
const theirs = new Map([...(await res.text())
  .matchAll(new RegExp(`${cell}([^<]+?)\\s*</td>\\s*${cell}(?:<a[^>]*>)?\\s*(eori[^<\\s]*@carina\\.hr)`, 'g'))]
  .map(m => [m[1].trim(), m[2]]))

const diff = [...new Set([...ours.keys(), ...theirs.keys()])].sort()
  .filter(name => ours.get(name) !== theirs.get(name))
  .map(name => `${name}: ours ${ours.get(name) ?? '(none)'}, page ${theirs.get(name) ?? '(none)'}`)
if (!theirs.size) throw new Error(`${PAGE}: no office table found`)
if (diff.length) {
  console.error(`Customs offices differ from ${PAGE}:\n${diff.join('\n')}`)
  process.exit(1)
}
console.log(`${ours.size} customs offices match ${PAGE}`)
