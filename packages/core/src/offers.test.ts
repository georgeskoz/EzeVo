import { expect, test } from 'vitest'
import {
  CITY_SITE,
  DOMAIN,
  type OfferTerms,
  offerEmail,
  offerPost,
  offerSms,
} from '../../../supabase/functions/_shared/offers'
import brand from './brand.json'
import sites from './sites.json'

const promotion: OfferTerms = {
  code: 'HELLO20',
  percent_bps: 2000,
  amount_cents: null,
  min_subtotal_cents: 0,
  ends_on: '2027-01-31',
  first_booking_only: true,
}
const message = {
  language: 'en' as const,
  token: 'abc',
  city_id: 'gatineau',
  note: '<b>Happy</b> new year',
  mailing_address: 'PO Box 1, Toronto ON M5V 1A1',
  promotion,
}

test('links go to the real websites', () => {
  expect(DOMAIN).toBe(brand.domain)
  expect(CITY_SITE).toEqual(
    Object.fromEntries(sites.flatMap((s) => s.cities.map((city) => [city, s.name]))),
  )
})

test('an email says what the law asks: who, where, and how to stop', () => {
  for (const language of ['en', 'fr'] as const) {
    const { html, text } = offerEmail({ ...message, language })
    for (const body of [html, text]) {
      expect(body).toContain('EzeVo')
      expect(body).toContain('PO Box 1, Toronto ON M5V 1A1')
      expect(body).toContain('https://ottawa.ezevo.ca/offers/abc')
      expect(body).toContain('https://ottawa.ezevo.ca/?code=HELLO20')
    }
    expect(html).toContain('&lt;b&gt;Happy&lt;/b&gt;')
  }
})

test('the words follow the promotion, in both languages', () => {
  expect(offerPost(promotion, 'en', 'toronto')).toBe(
    '20% off your first clean. Use the code HELLO20 when you book, until January 31, 2027. Once per person.\nhttps://toronto.ezevo.ca/?code=HELLO20',
  )
  const french = offerPost(
    { ...promotion, percent_bps: null, amount_cents: 2500, min_subtotal_cents: 16050, first_booking_only: false },
    'fr',
    'montreal',
  )
  expect(french.replace(/\s/g, ' ')).toBe(
    '25 $ de rabais sur votre prochain ménage. Entrez le code HELLO20 en réservant, jusqu’au 31 janvier 2027. Pour un ménage de 160,50 $ ou plus, avant taxes. Une fois par personne. https://montreal.ezevo.ca/?code=HELLO20',
  )
})

test('a text message says how to stop, and stays in the cheap alphabet', () => {
  for (const language of ['en', 'fr'] as const) {
    const text = offerSms({
      ...message,
      language,
      note: 'Ça va ? « Joyeuses fêtes » à tous',
      promotion: { ...promotion, ends_on: '2027-08-31' },
    })
    expect(text).toContain('/offers/abc')
    expect(text).toContain('STOP')
    // The letters of the GSM alphabet that our words may use.
    expect(text).toMatch(/^[\w @$£¥èéùìòÇ\n!"#%&'()*+,\-./:;<=>?àäöñüÄÖÑÜÉ§]*$/)
  }
})
