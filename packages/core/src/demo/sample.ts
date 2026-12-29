import { addDays, currentHour, today } from '../dates'
import { quoteClean, settingValue } from '../pricing'
import type { Booking, Catalogue } from '../types'
import type { DemoBooking, DemoState } from './state'

export const SAMPLE_CUSTOMER = { id: 'demo-sam', email: 'sam@example.com' }

const at = (date: string, hour: number) =>
  new Date(`${date}T${String(hour).padStart(2, '0')}:00:00-05:00`).toISOString()

interface Sample {
  customer: string
  name: string
  /** From today. */
  day: number
  bedrooms: number
  cleanType: Booking['clean_type']
  window: Booking['window_start']
  /** Still on offer. */
  open?: boolean
  /** Today, as soon as possible. */
  express?: boolean
}

const visit = (
  customer: string,
  name: string,
  day: number,
  bedrooms: number,
  cleanType: Booking['clean_type'] = 'standard',
  window: Booking['window_start'] = 11,
): Sample => ({ customer, name, day, bedrooms, cleanType, window })

const VISITS: Sample[] = [
  visit(SAMPLE_CUSTOMER.id, 'Sam Sample', 3, 2),
  visit('demo-lee', 'Lee Sample', 4, 1, 'standard', 9),
  visit('demo-lee', 'Lee Sample', -7, 1, 'standard', 9),
  visit(SAMPLE_CUSTOMER.id, 'Sam Sample', -11, 2),
  visit('demo-noor', 'Noor Sample', -13, 3, 'deep'),
  visit('demo-lee', 'Lee Sample', -21, 1, 'standard', 9),
  visit(SAMPLE_CUSTOMER.id, 'Sam Sample', -25, 2),
  visit('demo-noor', 'Noor Sample', -29, 3),
  visit('demo-lee', 'Lee Sample', -35, 1, 'standard', 9),
  visit(SAMPLE_CUSTOMER.id, 'Sam Sample', -39, 2, 'deep'),
  { ...visit('demo-noor', 'Noor Sample', 5, 2), open: true },
  { ...visit('demo-lee', 'Lee Sample', 0, 1), open: true, express: true },
  visit('demo-noor', 'Noor Sample', 4, 2, 'standard', 13),
  visit('demo-lee', 'Lee Sample', 11, 1, 'standard', 9),
]

/** Made-up visits, so that the preview opens on more than empty pages: Ana's, and one on offer. */
export function sampleVisits(
  catalogue: Catalogue,
  tasksFor: (b: Pick<Booking, 'clean_type' | 'extras'>) => Booking['tasks'],
  payFor: (subtotal: number, commissionBps: number) => number,
): Pick<DemoState, 'bookings' | 'reviews'> {
  const setting = (key: string) => settingValue(catalogue.settings, key, 'toronto')
  const bookings = VISITS.map((v, i): DemoBooking => {
    const id = `demo-visit-${i}`
    const date = addDays(today(), v.day)
    const done = v.day < 0
    const window = v.express ? currentHour() : v.window
    const kind = { clean_type: v.cleanType, extras: [] }
    const quote = quoteClean(catalogue, {
      start: window,
      express: v.express,
      cityId: 'toronto',
      bedrooms: v.bedrooms,
      bathrooms: 1,
      cleanType: v.cleanType,
      extras: [],
      frequency: 'once',
    })
    return {
      ...kind,
      id,
      reference: `HC-SAMPLE${String(i).padStart(2, '0')}`,
      customer_id: v.customer,
      status: v.open ? 'requested' : done ? 'finished' : 'accepted',
      language: 'en',
      contact_name: v.name,
      contact_phone: '+14165550123',
      street: '1 Example Street',
      unit: `${i}04`,
      postal_code: 'M6K 3P6',
      city_id: 'toronto',
      home_type: 'condo',
      bedrooms: v.bedrooms,
      bathrooms: 1,
      has_pets: false,
      customer_has_supplies: false,
      photo_consent: false,
      access_method: 'home',
      access_code: '',
      notes: '',
      visit_date: date,
      window_start: window,
      express: !!v.express,
      asap: !!v.express,
      starts_at: at(date, window),
      frequency: 'once',
      photo_paths: [],
      created_at: at(addDays(date, -12), 12),
      quote,
      total_cents: quote.total,
      late_cancel_fee_cents: setting('late_cancel_fee'),
      late_cancel_cleaner_share_cents: setting('late_cancel_cleaner_share'),
      free_cancel_hours: setting('free_cancel_hours'),
      commission_bps: setting('commission'),
      promotion_id: null,
      promo_cents: 0,
      pay_cents: payFor(quote.subtotal, setting('commission')),
      cancelled_at: null,
      cancellation_fee_cents: null,
      cancel_reason: null,
      cleaner_id: v.open ? null : 'demo-ana',
      offers_until: v.open ? at(addDays(today(), 2), 12) : at(addDays(date, -11), 12),
      tasks: tasksFor(kind),
      tasks_done: done ? tasksFor(kind) : [],
      focus: v.customer === SAMPLE_CUSTOMER.id ? ['kitchen', 'bathroom'] : [],
      late_minutes: null,
      arrived_at: done ? at(date, v.window) : null,
      finished_at: done ? at(date, v.window + 3) : null,
      confirmed_at: done ? at(date, v.window + 4) : null,
      finish_photos: {},
      price_requests: [],
      problems: [],
      refused_by: [],
      payment_required: false,
      payments: [],
      plan: null,
      preferred_cleaner_id: null,
      preferred_until: null,
    }
  })
  const reviews = [3, 4].flatMap((n) =>
    (['customer', 'cleaner'] as const).map((author): DemoState['reviews'][number] => ({
      booking_id: `demo-visit-${n}`,
      author,
      cleaner_id: 'demo-ana',
      rating: 5,
      comment: null,
      compliments:
        author === 'cleaner' ? [] : n === 3 ? ['on_time', 'thorough', 'friendly'] : ['thorough'],
      created_at: at(addDays(today(), -6), 12),
      hidden_reason: null,
    })),
  )
  return { bookings, reviews }
}
