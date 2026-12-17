import type { PickupPoint } from '../types'

/** Helpers for parcel shops and lockers: distance, nearest, text search, and Slovenia's national grid. */

export type LatLng = { lat: number; lng: number }
export type PickupPointWithDistance = PickupPoint & { distanceKm?: number }

const rad = (d: number) => (d * Math.PI) / 180

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)))
}

const hasCoords = (p: PickupPoint) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0)

/** The points closest to a place, nearest first, each with `distanceKm`. Points without coordinates are left out. */
export function nearestPoints(points: PickupPoint[], from: LatLng, limit = 20): PickupPointWithDistance[] {
  return points
    .filter(hasCoords)
    .map((p) => ({ ...p, distanceKm: Math.round(distanceKm(from, { lat: p.lat!, lng: p.lng! }) * 100) / 100 }))
    .sort((a, b) => a.distanceKm! - b.distanceKm!)
    .slice(0, limit)
}

/** Lower-case, without diacritics — "Šentvid" matches "sentvid". */
export const fold = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim()

/**
 * Text search for when there are no coordinates to measure from: every word of
 * the query must appear in the postal code, town, name or street. Matches on
 * the start of the postal code or town come first.
 */
export function searchPoints(points: PickupPoint[], query: string, limit = 20): PickupPoint[] {
  const words = fold(query).split(/[\s,]+/).filter(Boolean)
  if (!words.length) return []
  const scored: { p: PickupPoint; score: number }[] = []
  for (const p of points) {
    const pc = fold(p.postalCode)
    const city = fold(p.city)
    const rest = `${fold(p.name)} ${fold(p.street)} ${fold(p.id)}`
    let score = 0
    let all = true
    for (const w of words) {
      if (pc.startsWith(w)) score += 3
      else if (city.startsWith(w)) score += 3
      else if (city.includes(w)) score += 2
      else if (rest.includes(w)) score += 1
      else {
        all = false
        break
      }
    }
    if (all) scored.push({ p, score })
  }
  return scored.sort((a, b) => b.score - a.score || fold(a.p.city).localeCompare(fold(b.p.city)) || fold(a.p.name).localeCompare(fold(b.p.name))).slice(0, limit).map((x) => x.p)
}

/**
 * Slovenia's national grid D96/TM (EPSG:3794) → WGS84 latitude / longitude.
 * Transverse Mercator on GRS80: central meridian 15° E, scale 0.9999, false
 * easting 500 000 m, false northing −5 000 000 m. ETRS89 and WGS84 differ by
 * well under a metre, which does not matter for "which locker is nearest".
 */
export function d96ToWgs84(e: number, n: number): LatLng {
  const a = 6378137
  const f = 1 / 298.257222101
  const k0 = 0.9999
  const e2 = f * (2 - f)
  const ep2 = e2 / (1 - e2)
  const x = e - 500000
  const m = (n + 5000000) / k0
  const mu = m / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256))
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2))
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu)
  const sin1 = Math.sin(phi1)
  const cos1 = Math.cos(phi1)
  const tan1 = Math.tan(phi1)
  const c1 = ep2 * cos1 ** 2
  const t1 = tan1 ** 2
  const n1 = a / Math.sqrt(1 - e2 * sin1 ** 2)
  const r1 = (a * (1 - e2)) / (1 - e2 * sin1 ** 2) ** 1.5
  const d = x / (n1 * k0)
  const lat = phi1 - ((n1 * tan1) / r1) * (d ** 2 / 2 - ((5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4) / 24 + ((61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6) / 720)
  const lng = rad(15) + (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5) / 120) / cos1
  return { lat: Math.round(((lat * 180) / Math.PI) * 1e6) / 1e6, lng: Math.round(((lng * 180) / Math.PI) * 1e6) / 1e6 }
}
