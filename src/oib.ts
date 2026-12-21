/** Reads an OIB however it was typed: spaces, dots, dashes, `HR` prefix, `OIB:` label. */
export function parseOib(input: string): string {
  return input.replace(/\D/g, '')
}

/** ISO 7064 MOD 11,10 check used by the Croatian OIB. */
export function validOib(oib: string): boolean {
  if (!/^\d{11}$/.test(oib)) return false
  let a = 10
  for (const c of oib.slice(0, 10)) {
    a = (a + Number(c)) % 10 || 10
    a = (2 * a) % 11
  }
  return (11 - a) % 10 === Number(oib[10])
}

export type OibState = 'empty' | 'typing' | 'invalid' | 'valid'

export function oibState(input: string): OibState {
  const digits = parseOib(input)
  if (!digits) return 'empty'
  if (digits.length < 11) return 'typing'
  return digits.length === 11 && validOib(digits) ? 'valid' : 'invalid'
}
