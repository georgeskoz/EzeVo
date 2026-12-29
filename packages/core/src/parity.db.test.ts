// Needs the local database: npm run db:start
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { afterAll, expect, test } from 'vitest'
import { addDays, createSupabaseApi, quoteClean, today } from '.'
import { CLEAN_TYPES, EXTRAS, FREQUENCIES } from './types'

const client = createClient(
  process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
  process.env.SUPABASE_PUBLISHABLE_KEY ?? '',
)

const DB = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
/** Registered for the taxes from these days, or not at all. */
const register = (gst: string | null, qst: string | null) => {
  const day = (value: string | null) => (value ? `'${value}'` : 'null')
  execFileSync('psql', [DB, '-qc', `update tax_settings set gst_hst_number = '1', qst_number = '1',
    gst_hst_since = ${day(gst)}, qst_since = ${day(qst)}`])
}
afterAll(() => register(null, null))

// Before any tax; with it; and with GST and HST starting in between the visits.
test.each([
  [null, null, 0],
  ['2020-01-01', '2020-01-01', 288],
  [addDays(today(), 5), null, 96],
])('the app and the database agree on every kind of price: %s, %s', async (gst, qst, taxed) => {
  register(gst, qst)
  const catalogue = await createSupabaseApi(client).getCatalogue()
  const cases = catalogue.cities.flatMap((city) =>
    [1, 2, 3, 4].flatMap((bedrooms) =>
      CLEAN_TYPES.flatMap((cleanType, i) =>
        FREQUENCIES.map((frequency, j) => ({
          cityId: city.id,
          bedrooms,
          bathrooms: ((bedrooms + i + j) % 3) + 1,
          cleanType,
          extras: EXTRAS.filter((_, k) => ((bedrooms * 5 + i * 3 + j) >> k) & 1),
          frequency,
          start: [9, 15, 17, 23, 3, 6][(bedrooms + i * 2 + j) % 6],
          express: frequency === 'once' && bedrooms % 2 === 0,
          day: addDays(today(), (bedrooms + j) % 2 ? 9 : 1),
        })),
      ),
    ),
  )
  expect(cases).toHaveLength(192)
  const count = cases.reduce((sum, input) => sum + quoteClean(catalogue, input).taxes.length, 0)
  expect(count).toBe(taxed)
  await Promise.all(
    cases.map(async (input) => {
      const { data, error } = await client.rpc('quote_clean', {
        p_city: input.cityId,
        p_bedrooms: input.bedrooms,
        p_bathrooms: input.bathrooms,
        p_clean_type: input.cleanType,
        p_extras: input.extras,
        p_frequency: input.frequency,
        p_start: input.start,
        p_express: input.express,
        p_day: input.day,
      })
      expect(error).toBeNull()
      expect(data, JSON.stringify(input)).toEqual(quoteClean(catalogue, input))
    }),
  )
})
