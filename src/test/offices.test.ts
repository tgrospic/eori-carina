import { describe, expect, it } from 'vitest'
import { officeFor } from '../offices'

describe('officeFor', () => {
  it('finds the office of a city written almost right', () => {
    expect(officeFor('Zagreb')).toBe('eori.zg1@carina.hr')
    expect(officeFor(' zagreb-Sesvete ')).toBe('eori.zg1@carina.hr')
    expect(officeFor('Sibenik')).toBe('eori.si@carina.hr')
    expect(officeFor('SLAVONSKI BROD')).toBe('eori.sb@carina.hr')
    expect(officeFor('Varazdinn')).toBe('eori.vz@carina.hr')
    expect(officeFor('Ploce')).toBe('eori.pl@carina.hr')
  })

  it('leaves other places to the user', () => {
    for (const c of ['', 'Samobor', 'Velika Gorica', 'Pag', 'Hvar', 'Solin', 'Brod Moravice']) expect(officeFor(c)).toBeNull()
  })
})
