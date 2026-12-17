import { labelFormat, toA5, toA5Pair, type LabelFormat } from '../../labels'
import { getDocument } from './client'
import type { PostaConfig } from './config'

/**
 * Labels for one or more parcel numbers of the same submission (guid), in the
 * format asked for: A6 as Pošta makes it, A5 (the A6 enlarged locally), or
 * Pošta's own A4 sheet.
 */
export async function labelPdf(cfg: PostaConfig, guid: string, numbers: string[], format?: LabelFormat, marginMm = 3): Promise<Buffer> {
  const f = labelFormat(format, 'a5')
  const data = numbers.join(';')
  if (f === 'a4') return getDocument(cfg, guid, data, { paperSize: 'A4' })
  const a6 = await getDocument(cfg, guid, data, { paperSize: null })
  return f === 'a6' ? a6 : f === 'a5x2' ? toA5Pair(a6, marginMm) : toA5(a6, marginMm)
}
