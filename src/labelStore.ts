import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

/**
 * Where label PDFs are kept. Some carriers hand a label out only once (DPD:
 * after the data is transmitted, a second print request returns an empty PDF),
 * so the A6 label is stored at creation and every later print comes from here.
 */
export type LabelStore = {
  save(key: string, pdf: Buffer): Promise<void>
  load(key: string): Promise<Buffer | null>
}

const safe = (key: string) => key.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 180)

/** Labels as PDF files in a folder (default `./shipping-labels`). Keep the folder out of git and in your backups. */
export function fileLabelStore(dir = 'shipping-labels'): LabelStore {
  const root = resolve(dir)
  return {
    async save(key, pdf) {
      await mkdir(root, { recursive: true })
      await writeFile(join(root, `${safe(key)}.pdf`), pdf)
    },
    async load(key) {
      try {
        return await readFile(join(root, `${safe(key)}.pdf`))
      } catch {
        return null
      }
    },
  }
}

/** For tests. */
export function memoryLabelStore(): LabelStore & { items: Map<string, Buffer> } {
  const items = new Map<string, Buffer>()
  return { items, save: async (k, pdf) => void items.set(k, pdf), load: async (k) => items.get(k) ?? null }
}
