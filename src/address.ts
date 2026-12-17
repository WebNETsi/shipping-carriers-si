/**
 * Small address helpers shared by the carriers.
 */

/**
 * "Celovška cesta 492" → { street: "Celovška cesta", number: "492" }.
 * Understands 12a, 12 A, 12/3, 12-14, and a leading number ("12 Main Street").
 * When no number is found, `number` is '' and `street` is returned whole.
 */
export function splitStreet(input: string): { street: string; number: string } {
  const s = String(input ?? '').trim().replace(/\s+/g, ' ')
  const tail = s.match(/^(.*?)[\s,]+(\d+\s?[a-zA-Z]?(?:\s?[/-]\s?\d+\s?[a-zA-Z]?)?)$/)
  if (tail && tail[1]) return { street: tail[1].replace(/[\s,]+$/, ''), number: tail[2].replace(/\s+/g, '') }
  const head = s.match(/^(\d+[a-zA-Z]?)[\s,]+(.+)$/)
  if (head) return { street: head[2], number: head[1] }
  return { street: s, number: '' }
}

/** Digits only, in international form without "+": 041 123 456 (SI) → 38641123456. */
export function phoneInternational(raw: string, country: string): string {
  const prefix: Record<string, string> = { SI: '386', HR: '385', AT: '43', DE: '49', IT: '39', HU: '36', RS: '381', BA: '387', MK: '389', ME: '382' }
  let p = String(raw ?? '').replace(/[^\d+]/g, '')
  if (!p) return ''
  if (p.startsWith('+')) return p.slice(1)
  if (p.startsWith('00')) return p.slice(2)
  const cc = prefix[String(country || '').toUpperCase()]
  if (cc && p.startsWith('0')) return cc + p.slice(1)
  return p
}

/** Phone in national form for domestic numbers, "+…" kept for the rest: +386 41 123 456 → 041123456. */
export function phoneNational(raw: string, country: string, home = 'SI'): string {
  const prefix: Record<string, string> = { SI: '386', HR: '385' }
  let p = String(raw ?? '').replace(/[^\d+]/g, '')
  const cc = prefix[home.toUpperCase()]
  if (cc && String(country || home).toUpperCase() === home.toUpperCase()) p = p.replace(new RegExp(`^(\\+|00)${cc}`), '0')
  return p
}

const money = (n: number) => Math.round(n * 100) / 100
export { money }
