import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { FieldHook } from 'payload'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Carrier credentials on the settings screen are stored encrypted
 * (AES-256-GCM) and never sent back to the browser.
 *
 *  - The key comes from SHIPPING_ENCRYPTION_KEY, or else from Payload's own
 *    secret (PAYLOAD_SECRET). It never touches the database, so a database
 *    dump or backup alone does not reveal the credentials.
 *  - Reading the global through the admin, REST or GraphQL returns a mask in
 *    place of the value. Only the plugin's own read (marked through `context`)
 *    gets the stored value, and decrypts it in memory for the carrier call.
 *  - Saving the form with the mask untouched keeps the stored value; typing
 *    a new value replaces it; emptying the field removes it.
 */

export const SECRET_PREFIX = 'enc:v1:'
export const SECRET_MASK = '••••••••'
/** `context` flag for the plugin's own read of the settings global. */
export const RAW_CONTEXT = 'shippingSettingsRaw'

export const isEncrypted = (v: unknown): boolean => typeof v === 'string' && v.startsWith(SECRET_PREFIX)

const keyFrom = (secret: string) => createHash('sha256').update(`@webnetsi/shipping-carriers:settings:${secret}`).digest()

/** The secret the key is derived from: SHIPPING_ENCRYPTION_KEY, else Payload's secret. */
export function encryptionSecret(payload: { secret?: string } | undefined): string {
  const s = process.env.SHIPPING_ENCRYPTION_KEY || payload?.secret || ''
  if (!s) throw new Error('@webnetsi/shipping-carriers: no encryption key — set PAYLOAD_SECRET (or SHIPPING_ENCRYPTION_KEY).')
  return s
}

export function encryptSecret(plain: string, secret: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return SECRET_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}

/**
 * The plain value. A value without the prefix is returned as it is (entered
 * before encryption existed, or supplied from code). Throws when the value
 * cannot be decrypted — the key changed or the data was altered.
 */
export function decryptSecret(stored: string, secret: string): string {
  if (!isEncrypted(stored)) return stored
  const raw = Buffer.from(stored.slice(SECRET_PREFIX.length), 'base64')
  if (raw.length < 28) throw new Error('corrupt value')
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
}

const isRaw = (args: any) => Boolean((args.context ?? args.req?.context)?.[RAW_CONTEXT])

/** Field hooks for one secret setting at `<group>.<name>` of the settings global. */
export function secretHooks(slug: string, group: string, name: string): { beforeChange: FieldHook[]; afterRead: FieldHook[] } {
  return {
    beforeChange: [
      async ({ value, req }) => {
        if (value === null || value === undefined || value === '') return null
        const v = String(value)
        // Already encrypted (a value read raw and written back): leave it.
        if (isEncrypted(v)) return v
        if (v === SECRET_MASK) {
          // Untouched in the form: keep what is stored. The original document
          // the hook receives is already masked, so read the stored value.
          const saved = (await req.payload.findGlobal({ slug: slug as any, depth: 0, overrideAccess: true, context: { [RAW_CONTEXT]: true } }).catch(() => null)) as any
          const stored = saved?.[group]?.[name]
          if (!stored || stored === SECRET_MASK) return null
          return isEncrypted(stored) ? stored : encryptSecret(String(stored), encryptionSecret(req.payload))
        }
        return encryptSecret(v.trim(), encryptionSecret(req.payload))
      },
    ],
    afterRead: [
      (args) => {
        const { value } = args
        if (value === null || value === undefined || value === '') return value
        return isRaw(args) ? value : SECRET_MASK
      },
    ],
  }
}
