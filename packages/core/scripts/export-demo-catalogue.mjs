// Copies the starting catalogue out of the local database for the demo and the unit tests.
// Run after `npm run db:reset`: node packages/core/scripts/export-demo-catalogue.mjs
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const sql = `select jsonb_pretty(jsonb_build_object(
  'cities', (select jsonb_agg(t order by sort) from cities t),
  'taxes', (select jsonb_agg(t order by province, sort) from province_taxes t),
  'categories', (select jsonb_agg(t order by sort) from categories t),
  'categoryCities', (select jsonb_agg(t order by category_id, city_id) from category_cities t),
  'postalPrefixes', (select jsonb_agg(t order by prefix) from postal_prefixes t),
  'areas', (select jsonb_agg(t order by city_id, sort) from service_areas t),
  'settings', (select jsonb_agg(jsonb_build_object('key', key, 'city_id', city_id, 'value', value)
    order by key, city_id) from settings)))`
const url = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
writeFileSync(
  new URL('../src/demo/catalogue.json', import.meta.url),
  execFileSync('psql', [url, '-Atc', sql]),
)
