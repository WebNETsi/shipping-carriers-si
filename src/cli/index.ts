import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { convertLabel, settingsFromEnv, toA4Sheet, toA5, type Carrier } from '../index'
import { dpd } from '../carriers/dpd/index'
import { createExpressOneConfig, expressOne, expressOneDryRun } from '../carriers/expressone/index'
import { gls } from '../carriers/gls/index'
import {
  buildRecord,
  configFromEnv,
  getDocument,
  getGuid,
  getPopis,
  posta,
  postData,
  validateShipment,
  waitForStatus,
  type Addressee,
  type PostaConfig,
  type ShipmentInput,
} from '../carriers/posta/index'

/** Labels as the Pošta test files expect them: A6 from the service, A5 / A4 laid out here. */
async function labelPdf(cfg: PostaConfig, guid: string, numbers: string[], format: 'a5' | 'a6' | 'a4'): Promise<Buffer> {
  if (format === 'a4') return getDocument(cfg, guid, numbers.join(';'), { paperSize: 'A4' }).catch(async () => toA4Sheet(await getDocument(cfg, guid, numbers.join(';'), { paperSize: null })))
  const a6 = await getDocument(cfg, guid, numbers.join(';'), { paperSize: null })
  return format === 'a6' ? a6 : toA5(a6, cfg.a5MarginMm ?? 3)
}

/**
 * shipping-carriers — command line helper. Works from environment variables.
 *
 *   shipping-carriers check                    are the credentials of every configured carrier accepted?
 *   shipping-carriers check --carrier=dpd      … of one carrier (posta | dpd | expressone | gls)
 *   shipping-carriers posta-test               Pošta: 10 made-up parcels in one submission → labels + popis
 *   shipping-carriers posta-test --final       Pošta: the closing test (one submission per parcel + a VEČ KOS series)
 *
 * Options:  --env-file=<path>  (default .env when it exists)   --out=<dir>
 *
 * `check` creates nothing at any carrier. `posta-test` only ever runs against Pošta's test server.
 */

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(`--${name}`)
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=')

const loadEnv = () => {
  const file = option('env-file') ?? (existsSync('.env') ? '.env' : undefined)
  if (file) process.loadEnvFile(file)
}

function config(): PostaConfig {
  loadEnv()
  const cfg = configFromEnv()
  if (!cfg) throw new Error('POSTA_USER, POSTA_PASS, POSTA_KOMITENT_ID and POSTA_POGODBA_ID must be set (see .env.example).')
  return cfg
}

const testOnly = (cfg: PostaConfig) => {
  if (!cfg.test) throw new Error('POSTA_ENV is "production" — refusing to send test parcels to the production server.')
}

const A = (name: string, street: string, postalCode: string, post: string, phone: string, email: string, name2 = ''): Addressee => ({
  name, name2, street, postalCode, post, country: 'SI', phone, email,
})

const CARRIERS: Carrier[] = [posta(), dpd(), expressOne(), gls()]

async function check() {
  loadEnv()
  const only = option('carrier')
  const list = CARRIERS.filter((c) => !only || c.id === only)
  if (!list.length) throw new Error(`Unknown carrier "${only}". Use one of: ${CARRIERS.map((c) => c.id).join(', ')}.`)
  let failed = 0
  let checked = 0
  for (const carrier of list) {
    const settings = settingsFromEnv(carrier)
    if (!carrier.isConfigured(settings)) {
      const missing = carrier.settings.filter((f) => f.required && !settings[f.name]).map((f) => f.env)
      console.log(`–  ${carrier.name}: not configured (missing ${missing.join(', ')})`)
      if (only) failed++
      continue
    }
    checked++
    try {
      console.log(`OK ${await carrier.connect(settings).check()}`)
    } catch (err) {
      failed++
      console.log(`✗  ${carrier.name}: ${(err as Error).message}`)
    }
  }
  if (!checked && !only) console.log('No carrier is configured — see .env.example.')
  if (failed) throw new Error(`${failed} carrier check(s) failed.`)
}

const bulk: (Omit<ShipmentInput, 'addressee'> & { label: string })[] = [
  { label: 'Mini', parcelType: 138, weightGrams: 300, services: [], reference: 'TEST 1 Mini' },
  { label: 'Mini odkupnina + D+1', parcelType: 138, weightGrams: 450, codAmount: 24.9, services: ['D+1'], reference: 'TEST 2 Mini ODKBN' },
  { label: 'Midi', parcelType: 133, weightGrams: 2500, services: [], reference: 'TEST 3 Midi' },
  { label: 'Midi odkupnina', parcelType: 133, weightGrams: 4200, codAmount: 129.9, services: [], reference: 'TEST 4 Midi ODKBN' },
  { label: 'Midi odkupnina + vrednost', parcelType: 133, weightGrams: 8000, codAmount: 310.1, declaredValue: 310.1, services: [], reference: 'TEST 5 Midi ODKBN V' },
  { label: 'Midi D+1', parcelType: 133, weightGrams: 12000, services: ['D+1'], reference: 'TEST 6 Midi D+1' },
  { label: 'Midi do 10. ure + DOB', parcelType: 133, weightGrams: 6000, services: ['DO10.URE', 'DOB'], reference: 'TEST 7 Midi DO10' },
  { label: 'Midi 28,5 kg', parcelType: 133, weightGrams: 28500, codAmount: 110.1, services: [], reference: 'TEST 8 Midi tezek' },
  { label: 'Maxi', parcelType: 135, weightGrams: 45000, services: [], reference: 'TEST 9 Maxi' },
  { label: 'Maxi odkupnina + DOB', parcelType: 135, weightGrams: 60000, codAmount: 500.11, declaredValue: 500.11, services: ['DOB'], reference: 'TEST 10 Maxi ODKBN V DOB' },
]

const record = (cfg: PostaConfig, input: ShipmentInput, recordNumber: number) =>
  buildRecord(input, { codCode: cfg.codCode, codIban: cfg.codIban, recordNumber })

async function test() {
  const cfg = config()
  testOnly(cfg)
  const dir = option('out') ?? 'posta-test'
  mkdirSync(dir, { recursive: true })
  const addressee = A('Bine Testni', 'Testna ulica 34', '2000', 'Maribor', '041123456', 'test@example.com', 'Testno podjetje')

  const guid = await getGuid(cfg)
  console.log('GUID', guid)
  const records = bulk.map(({ label, ...p }, i) => {
    const input: ShipmentInput = { ...p, addressee }
    const problems = validateShipment(input)
    if (problems.length) throw new Error(`${label}: ${problems.join(' ')}`)
    return record(cfg, input, i + 1)
  })
  writeFileSync(join(dir, 'oddaja.json'), JSON.stringify(records, null, 2))
  await postData(cfg, guid, records)
  console.log('C_PostData OK, waiting for status …')

  const st = await waitForStatus(cfg, guid, 60_000)
  console.log('ResultCode', st.resultCode, 'popis', st.processNumber)
  for (const e of st.errors) console.log('  napaka', e.row, e.sl, '/', e.en)
  if (st.resultCode !== 3) throw new Error('Pošta did not process the data without errors — see above.')

  for (const n of st.parcels) {
    writeFileSync(join(dir, `spremnica-${String(n.recordNumber).padStart(2, '0')}-${n.parcelNumber}.pdf`), await labelPdf(cfg, guid, [n.parcelNumber], 'a5'))
    console.log(`  ${n.recordNumber}. ${bulk[n.recordNumber - 1]?.label ?? ''}: ${n.parcelNumber}`)
  }
  try {
    writeFileSync(join(dir, 'vse-nalepke-A4.pdf'), await labelPdf(cfg, guid, st.parcels.map((p) => p.parcelNumber), 'a4'))
  } catch (err) {
    console.log(`  all labels on A4 failed: ${(err as Error).message}`)
  }
  try {
    writeFileSync(join(dir, 'popis-oddanih-posiljk.pdf'), await getPopis(cfg, guid))
  } catch (err) {
    console.log(`  popis failed: ${(err as Error).message}`)
  }
  console.log(`Done — files are in ./${dir}/`)
}

/**
 * Closing test, as production will run it:
 *  - every order in its OWN submission (own GUID);
 *  - a different addressee for each, so nothing merges into VEČ KOS by accident;
 *  - Mini, Midi, Maxi with ODKBN, V, D+1, DO10.URE, DOB;
 *  - one INTENDED VEČ KOS series: 3 × Midi for one addressee in one submission,
 *    D+1 on all three (time services must be on every parcel), ODKBN with the
 *    full order amount on the last parcel only.
 * Then each label (A5 + Pošta's A6) and the day's popis.
 */
async function final() {
  const cfg = config()
  testOnly(cfg)
  const dir = option('out') ?? 'posta-test-final'
  mkdirSync(dir, { recursive: true })

  const singles: { label: string; input: Omit<ShipmentInput, 'reference'> }[] = [
    { label: 'Mini', input: { parcelType: 138, weightGrams: 320, services: [], addressee: A('Janez Novak', 'Prešernova ulica 12', '4000', 'Kranj', '041111222', 'janez.novak@example.com') } },
    { label: 'Mini + ODKBN + D+1', input: { parcelType: 138, weightGrams: 450, codAmount: 24.9, services: ['D+1'], addressee: A('Maja Kovač', 'Gosposka ulica 5', '2000', 'Maribor', '031222333', 'maja.kovac@example.com') } },
    { label: 'Midi + V + ODKBN', input: { parcelType: 133, weightGrams: 3200, codAmount: 129.9, declaredValue: 129.9, services: [], addressee: A('Peter Horvat', 'Cankarjeva cesta 8', '5000', 'Nova Gorica', '040333444', 'peter.horvat@example.com') } },
    { label: 'Midi + D+1', input: { parcelType: 133, weightGrams: 6500, services: ['D+1'], addressee: A('Ana Zupan', 'Kidričeva ulica 21', '8000', 'Novo mesto', '051444555', 'ana.zupan@example.com') } },
    { label: 'Midi + DO10.URE', input: { parcelType: 133, weightGrams: 4800, services: ['DO10.URE'], addressee: A('Luka Mlakar', 'Slovenska cesta 40', '1000', 'Ljubljana', '041555666', 'luka.mlakar@example.com') } },
    { label: 'Midi + DOB', input: { parcelType: 133, weightGrams: 9200, services: ['DOB'], addressee: A('Marko Potočnik', 'Ljubljanska cesta 3', '6000', 'Koper', '031666777', 'nabava@example.com', 'Delavnica Potočnik d.o.o.') } },
    { label: 'Maxi', input: { parcelType: 135, weightGrams: 42000, services: [], addressee: A('Nina Kranjc', 'Ljubljanska cesta 77', '4260', 'Bled', '040777888', 'nina.kranjc@example.com') } },
    { label: 'Maxi + DOB + V + ODKBN', input: { parcelType: 135, weightGrams: 58000, codAmount: 489.0, declaredValue: 489.0, services: ['DOB'], addressee: A('Ivan Testić', 'Celovška cesta 150', '1000', 'Ljubljana', '041888999', 'servis@example.com', 'Avtoservis Testić s.p.') } },
  ]

  const lines: string[] = []
  const numbers: string[] = []
  let lastGuid = ''

  const submit = async (label: string, inputs: ShipmentInput[]) => {
    for (const i of inputs) {
      const problems = validateShipment(i)
      if (problems.length) throw new Error(`${label}: ${problems.join(' ')}`)
    }
    const guid = await getGuid(cfg)
    lastGuid = guid
    const records = inputs.map((i, n) => record(cfg, i, n + 1))
    await postData(cfg, guid, records)
    const st = await waitForStatus(cfg, guid, 60_000)
    if (st.resultCode !== 3) {
      for (const e of st.errors) console.log('  napaka', e.row, e.sl, '/', e.en)
      throw new Error(`${label}: ResultCode ${st.resultCode}`)
    }
    for (const p of st.parcels) {
      const name = `${String(numbers.length + 1).padStart(2, '0')}-${p.parcelNumber}`
      writeFileSync(join(dir, `spremnica-${name}-A5.pdf`), await labelPdf(cfg, guid, [p.parcelNumber], 'a5'))
      writeFileSync(join(dir, `spremnica-${name}-A6.pdf`), await labelPdf(cfg, guid, [p.parcelNumber], 'a6'))
      numbers.push(p.parcelNumber)
      const i = inputs[p.recordNumber - 1]
      const row = `${p.parcelNumber}  ${label}${inputs.length > 1 ? ` (kos ${p.recordNumber}/${inputs.length})` : ''} — ${i.addressee.name}, ${i.addressee.postalCode} ${i.addressee.post}`
      lines.push(row)
      console.log('  ' + row)
    }
    writeFileSync(join(dir, `oddaja-${String(numbers.length).padStart(2, '0')}-${guid}.json`), JSON.stringify(records, null, 2))
  }

  console.log('Posamične pošiljke — vsaka v svoji oddaji:')
  for (const [n, s] of singles.entries()) await submit(s.label, [{ ...s.input, reference: `Narocilo T${n + 1}` }])

  console.log('Namerna serija VEČ KOS — 3 × Midi, isti naslovnik, ena oddaja:')
  const same = A('Tadej Vidmar', 'Mariborska cesta 15', '3000', 'Celje', '040999000', 'tadej.vidmar@example.com')
  await submit('VEČ KOS Midi', [
    { parcelType: 133, weightGrams: 12000, services: ['D+1'], addressee: same, reference: 'Narocilo T9' },
    { parcelType: 133, weightGrams: 9500, services: ['D+1'], addressee: same, reference: 'Narocilo T9' },
    // ODKBN with the full order amount, on the last parcel only.
    { parcelType: 133, weightGrams: 7300, services: ['D+1'], codAmount: 245.7, addressee: same, reference: 'Narocilo T9' },
  ])

  try {
    writeFileSync(join(dir, 'vse-spremnice-A4.pdf'), await labelPdf(cfg, lastGuid, numbers.slice(-3), 'a4'))
  } catch (err) {
    console.log(`  A4 failed: ${(err as Error).message}`)
  }
  const day = new Date().toISOString().slice(0, 10)
  try {
    // The day's popis covers all of today's submissions.
    writeFileSync(join(dir, `popis-oddanih-posiljk-${day}.pdf`), await getDocument(cfg, lastGuid, day, { paperSize: null }))
  } catch {
    writeFileSync(join(dir, `popis-oddanih-posiljk-${day}.pdf`), await getPopis(cfg, lastGuid, day))
  }
  writeFileSync(join(dir, 'seznam.txt'), lines.join('\n') + '\n')
  console.log(`\nDone — ${numbers.length} parcels, labels (A5 + A6), A4 sheet of the series, popis and seznam.txt in ./${dir}/`)
}

/**
 * Express One has no test environment. This checks the real service without
 * dispatching anything: create → label with skipimport (no commit) → cancel.
 */
async function expressOneTest() {
  loadEnv()
  const settings = settingsFromEnv(expressOne())
  if (!settings.apiKey) throw new Error('EXPRESSONE_API_KEY must be set (see .env.example).')
  const cfg = createExpressOneConfig({ apiKey: String(settings.apiKey), baseUrl: settings.baseUrl || undefined, codIban: settings.codIban, codBic: settings.codBic })
  console.log(`OK ${await expressOne().connect(settings).check()}`)
  const points = await expressOne().connect(settings).pickupPoints!()
  console.log(`OK parcel shops and lockers that accept deliveries: ${points.length}${points[0] ? ` (first: ${points[0].id} ${points[0].name}, ${points[0].city})` : ''}`)
  console.log('Creating a test shipment (it is NOT committed and is cancelled right away) …')
  const r = await expressOneDryRun(cfg, {
    service: 'standard',
    weightGrams: 1000,
    options: [],
    reference: 'TEST - ne prevzeti',
    addressee: { name: 'TEST Web-NET', street: 'Pod Lipami 21', postalCode: '1218', city: 'Komenda', country: 'SI', phone: '041 000 000', email: '' },
  })
  console.log(`   shipment id ${r.shipmentId}`)
  if (r.label) {
    const dir = option('out') ?? 'expressone-test'
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'label-a6.pdf'), r.label)
    writeFileSync(join(dir, 'label-a5.pdf'), await convertLabel(r.label, 'a5'))
    console.log(`OK label received — saved to ./${dir}/ (compare it with a label from the portal)`)
  } else console.log(`✗  no label: ${r.labelError}`)
  if (r.cancelled) console.log('OK test shipment cancelled — nothing will be collected.')
  else throw new Error(`The test shipment ${r.shipmentId} could NOT be cancelled (${r.cancelError}). It is not committed, so it will not be collected, but remove it in the Express One portal or tell Express One.`)
  if (!r.label) throw new Error('The label step failed.')
}

const HELP = `shipping-carriers <command> [options]

  check                  verify the credentials of every configured carrier (creates nothing)
  check --carrier=<id>   … of one carrier: posta | dpd | expressone | gls
  posta-test             Pošta: submit 10 made-up parcels to the TEST server, save labels + popis
  posta-test --final     Pošta: closing test — each parcel in its own submission + one VEČ KOS series
  expressone-test        Express One: live check that dispatches nothing — create, label without commit, cancel

  --env-file=<path>   file with the carrier variables (default: .env if present)
  --out=<dir>         where to save PDFs (default: posta-test / posta-test-final)
`

const command = args.find((a) => !a.startsWith('--'))
const run = command === 'check' ? check : command === 'posta-test' ? (flag('final') ? final : test) : command === 'expressone-test' ? expressOneTest : null

if (!run) {
  console.log(HELP)
  process.exit(command && command !== 'help' ? 1 : 0)
} else {
  run().then(
    () => process.exit(0),
    (err) => {
      console.error(err instanceof Error ? err.message : err)
      process.exit(1)
    },
  )
}
