import type { Expense, TaxSettings } from '../books'
import type {
  AdminPayment,
  AdminInput,
  AdminReview,
  Booking,
  Catalogue,
  Cleaner,
  CleanerDocument,
  HistoryEntry,
  JobRole,
  OfferChoices,
  Position,
  Promotion,
  Task,
} from '../types'
import { DOCUMENT_KINDS } from '../types'
import catalogueJson from './catalogue.json'
import { sampleVisits } from './sample'

export const demoCatalogue = { ...catalogueJson, paymentMode: 'test' } as unknown as Catalogue

export interface DemoBooking extends Booking {
  promotion_id: string | null
  promo_cents: number
  commission_bps: number
  pay_cents: number
  access_code: string
  arrived_at: string | null
  /** Cleaners who said no, or gave the job back. */
  refused_by: string[]
  preferred_cleaner_id: string | null
  /** One of the two blocked the other. */
  blocked?: boolean
}

export interface DemoMessage {
  id: string
  booking_id: string
  sender: 'customer' | 'cleaner'
  body: string
  created_at: string
  read: boolean
}

export interface DemoState {
  catalogue: Catalogue
  bookings: DemoBooking[]
  history: HistoryEntry[]
  reviews: Omit<AdminReview, 'reference'>[]
  chats: DemoMessage[]
  positions: Record<string, Position>
  /** People who added the sample card. */
  cards: string[]
  payments: AdminPayment[]
  cleaners: Cleaner[]
  team: AdminInput[]
  jobRoles: JobRole[]
  blocked: Record<string, string>
  expenses: Expense[]
  taxSettings: TaxSettings
  promotions: Omit<Promotion, 'uses' | 'given_cents' | 'email_audience' | 'sms_audience'>[]
  offerChoices: Record<string, OfferChoices>
  mailingAddress: string | null
  /** Customers whose next repeat visits are booked without asking. */
  autoRepeats?: string[]
  /** Accepted terms: person, kind and version. */
  terms?: string[]
  /** By cleaner. */
  daysOff: Record<string, string[]>
}

/** A plain picture with a word on it, standing in for a photo or document. */
const picture = (label: string, color: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${color}"/><text x="100" y="112" text-anchor="middle" font-family="Arial" font-size="${label.length > 2 ? 22 : 72}" font-weight="700" fill="#13233B">${label}</text></svg>`,
  )}`

const ALL_SLOTS = [0, 1, 2, 3, 4, 5, 6].flatMap((day) => [9, 11, 13, 15].map((h) => day * 100 + h))
const nextYear = `${new Date().getFullYear() + 1}-06-30`

function sampleCleaner(id: string, name: string, legalName: string, approved: boolean): Cleaner {
  const documents = DOCUMENT_KINDS.map(
    (kind): CleanerDocument => ({
      id: `${id}-${kind}`,
      kind,
      path: kind === 'profile_photo' ? picture(name.charAt(0), '#FFD24A') : picture('Sample', '#D5DDEA'),
      uploaded_at: new Date().toISOString(),
      status: approved ? 'approved' : 'pending',
      expires_on: approved && kind === 'insurance' ? nextYear : null,
      note: null,
      file_deleted_at: null,
    }),
  )
  return {
    user_id: id,
    email: `${name.toLowerCase()}@example.com`,
    status: approved ? 'approved' : 'submitted',
    display_name: name,
    legal_name: legalName,
    phone: approved ? '+14165550199' : '+14165550177',
    birth_date: '1990-05-01',
    home_address: '2 Example Street, Toronto',
    hst_number: null,
    reference_contacts: [
      { name: 'Reference One', phone: '+14165550101' },
      { name: 'Reference Two', phone: '+14165550102' },
    ],
    languages: ['en', 'fr'],
    has_supplies: true,
    areas: demoCatalogue.areas.map((a) => a.id),
    slots: ALL_SLOTS,
    submitted_at: new Date().toISOString(),
    references_checked: approved,
    call_done: approved,
    decision_note: null,
    documents,
    takes_express: approved,
    takes_after_hours: approved,
  }
}

const fresh = (): DemoState =>
  structuredClone({
    catalogue: demoCatalogue,
    history: [],
    ...sampleVisits(demoCatalogue, tasksFor, payFor),
    chats: [],
    positions: {},
    cards: [],
    payments: [],
    team: [],
    jobRoles: [
      {
        id: 'demo-support',
        name_en: 'Customer support',
        name_fr: 'Service à la clientèle',
        rights: { prices: 'see', services: 'see', bookings: 'change', cleaners: 'see', reviews: 'change', payments: 'see' },
      },
      {
        id: 'demo-accountant',
        name_en: 'Accountant',
        name_fr: 'Comptable',
        rights: { payments: 'see', accounting: 'change' },
      },
    ],
    blocked: {},
    expenses: [],
    taxSettings: {
      gst_hst_number: null,
      gst_hst_since: null,
      qst_number: null,
      qst_since: null,
      income_tax_bps: null,
      other_sales_quarter: null,
      other_sales_year: null,
      other_sales_on: null,
    },
    promotions: [],
    offerChoices: {},
    mailingAddress: null,
    daysOff: {},
    cleaners: [
      sampleCleaner('demo-ana', 'Ana', 'Ana Example', true),
      sampleCleaner('demo-marc', 'Marc', 'Marc Sample', false),
    ],
  })

const KEY = 'marketplace-demo-v12'
let memory: DemoState | null = null

export function readState(): DemoState {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return JSON.parse(saved)
  } catch {
    // No browser storage here: keep going from memory.
  }
  memory ??= fresh()
  return memory
}

/** Changes the shared state, and returns what `change` returns. */
export function changeState<T>(change: (state: DemoState) => T): T {
  const state = readState()
  const result = change(state)
  memory = state
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Same as above.
  }
  return result
}

/** The same lists as private.tasks_for() in the database. */
export function tasksFor(booking: Pick<Booking, 'clean_type' | 'extras'>): Task[] {
  const deep = booking.clean_type !== 'standard'
  return [
    'floors',
    'dust',
    'kitchen',
    'appliances',
    'bathroom',
    'bins',
    ...(deep ? (['baseboards', 'cabinet_fronts', 'under_furniture'] as const) : []),
    ...(booking.clean_type === 'move' ? (['walls', 'vents', 'behind_appliances'] as const) : []),
    ...(['oven', 'fridge', 'cabinets', 'windows'] as const)
      .filter((e) => booking.extras.includes(e))
      .map((e) => `extra_${e}` as const),
  ]
}

export const payFor = (subtotal: number, commissionBps: number) =>
  subtotal - Math.floor((subtotal * commissionBps + 5_000) / 10_000)

/** Small enough for the browser store. A file that is not a picture becomes a sample page. */
export async function keepPhoto(uri: string): Promise<string> {
  try {
    const image = new Image()
    image.src = uri
    await image.decode()
    const scale = Math.min(1, 480 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.7)
  } catch {
    return picture('File', '#D5DDEA')
  }
}
