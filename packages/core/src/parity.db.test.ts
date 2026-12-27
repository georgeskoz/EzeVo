// Needs the local database: npm run db:start
import { createClient } from '@supabase/supabase-js'
import { expect, test } from 'vitest'
import { createSupabaseApi, quoteClean } from '.'
import { CLEAN_TYPES, EXTRAS, FREQUENCIES } from './types'

const client = createClient(
  process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321',
  process.env.SUPABASE_PUBLISHABLE_KEY ?? '',
)

test('the app and the database agree on every kind of price', async () => {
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
        })),
      ),
    ),
  )
  expect(cases).toHaveLength(192)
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
      })
      expect(error).toBeNull()
      expect(data, JSON.stringify(input)).toEqual(quoteClean(catalogue, input))
    }),
  )
})
