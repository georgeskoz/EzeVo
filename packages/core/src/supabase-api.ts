import type { SupabaseClient } from '@supabase/supabase-js'
import {
  type Api,
  ApiError,
  type Bucket,
  DATABASE_ERRORS,
  type ErrorCode,
  type Photo,
  type User,
} from './api'
import { isReviewer } from './brand'
import { today } from './dates'
import type {
  AdminUser,
  Booking,
  Category,
  CategoryCity,
  City,
  Cleaner,
  HistoryEntry,
  PaymentMode,
  PostalPrefix,
  ServiceArea,
  Setting,
  Tax,
} from './types'

const BOOKING_COLUMNS = `id, customer_id, reference, status, created_at, starts_at, language, contact_name,
  contact_phone, street, unit, postal_code, city_id, home_type, bedrooms, bathrooms, clean_type,
  extras, has_pets, customer_has_supplies, photo_consent, access_method, notes, photo_paths,
  visit_date, window_start, express, asap, frequency, quote, total_cents, late_cancel_fee_cents,
  late_cancel_cleaner_share_cents, free_cancel_hours, cancelled_at, cancellation_fee_cents,
  cancel_reason, cleaner_id, offers_until, preferred_until, tasks, tasks_done, focus, late_minutes, finished_at, confirmed_at,
  finish_photos, price_requests(id, extra_cents, reason, status),
  problems(id, kind, reported_by, details, photo_paths, created_at, resolved_at, resolution),
  plan:repeat_plans(id, stopped_at), payment_required,
  payments(id, kind, status, amount_cents, captured_cents, refunded_cents, created_at)`

const CLEANER_COLUMNS = '*, documents:cleaner_documents(*)'

interface Failure {
  message: string
  code?: string
  status?: number
}

function toApiError(error: Failure): ApiError {
  if ((DATABASE_ERRORS as readonly string[]).includes(error.message)) return new ApiError(error.message as ErrorCode)
  if (error.status === 429) return new ApiError('too_many_requests', error.message)
  if (/fetch|network/i.test(error.message)) return new ApiError('network', error.message)
  return new ApiError('unknown', error.message)
}

async function run<T>(request: PromiseLike<{ data: unknown; error: Failure | null }>): Promise<T> {
  const { data, error } = await request
  if (error) throw toApiError(error)
  return data as T
}

const toUser = (user: { id: string; email?: string } | null | undefined): User | null =>
  user ? { id: user.id, email: user.email ?? '' } : null

export function createSupabaseApi(client: SupabaseClient): Api {
  const getUser = async () => toUser((await client.auth.getSession()).data.session?.user)
  const requireUser = async () => {
    const user = await getUser()
    if (!user) throw new ApiError('not_allowed')
    return user
  }
  const call = async (name: string, values?: Record<string, unknown>) => {
    await run(client.rpc(name, values))
  }
  const pay = async (action: string, values?: Record<string, unknown>): Promise<{ url: string }> => {
    const { data, error } = await client.functions.invoke('pay', { body: { action, ...values } })
    if (error) throw toApiError(error)
    return data
  }
  const upload = async (bucket: Bucket, path: string, photo: Photo) => {
    const body = await (await fetch(photo.uri)).arrayBuffer()
    const { error } = await client.storage
      .from(bucket)
      .upload(path, body, { contentType: photo.mimeType })
    // Already there means an earlier attempt got this far.
    if (error && !/already exists/i.test(error.message)) throw toApiError(error)
    return path
  }

  return {
    getUser,
    onUserChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) =>
        listener(toUser(session?.user)),
      )
      return () => data.subscription.unsubscribe()
    },
    async sendCode(email) {
      if (isReviewer(email)) return
      const { error } = await client.auth.signInWithOtp({ email })
      if (error) throw toApiError(error)
    },
    async verifyCode(email, token) {
      const { error } = isReviewer(email)
        ? await client.auth.signInWithPassword({ email, password: token })
        : await client.auth.verifyOtp({ email, token, type: 'email' })
      if (!error) return
      const known = toApiError(error)
      throw known.code === 'unknown' ? new ApiError('wrong_code', error.message) : known
    },
    async signInWith(provider, back, open) {
      const { data, error } = await client.auth.signInWithOAuth({
        provider,
        options: { redirectTo: back, skipBrowserRedirect: true },
      })
      if (error) throw toApiError(error)
      const address = await open(data.url)
      if (!address) return
      const code = new URL(address).searchParams.get('code')
      if (!code) throw new ApiError('unknown', address)
      const { error: refused } = await client.auth.exchangeCodeForSession(code)
      if (refused) throw toApiError(refused)
    },
    async signOut() {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw toApiError(error)
    },

    async deleteAccount() {
      await call('delete_my_account')
      // The account is gone, so only this phone has to forget it.
      await client.auth.signOut({ scope: 'local' }).catch(() => {})
    },

    setLanguage: (language) => call('set_language', { p_language: language }),
    savePushToken: (token, app) => call('save_push_token', { p_token: token, p_app: app }),
    removePushToken: (token) => call('remove_push_token', { p_token: token }),

    async getCatalogue() {
      const [cities, taxes, categories, categoryCities, postalPrefixes, areas, settings, payment] =
        await Promise.all([
          run<City[]>(client.from('cities').select('*').order('sort')),
          run<Tax[]>(client.from('province_taxes').select('*').order('sort')),
          run<Category[]>(client.from('categories').select('*').order('sort')),
          run<CategoryCity[]>(client.from('category_cities').select('*')),
          run<PostalPrefix[]>(client.from('postal_prefixes').select('*')),
          run<ServiceArea[]>(client.from('service_areas').select('*').order('sort')),
          run<Setting[]>(
            client.from('settings').select('key, city_id, value').eq('category_id', 'home_cleaning'),
          ),
          run<{ mode: PaymentMode }>(client.from('payment_mode').select('mode').single()),
        ])
      return { cities, taxes, categories, categoryCities, postalPrefixes, areas, settings, paymentMode: payment.mode }
    },

    async fileUrl(bucket, path) {
      const { signedUrl } = await run<{ signedUrl: string }>(
        client.storage.from(bucket).createSignedUrl(path, 3600),
      )
      return signedUrl
    },
    async uploadPhoto(requestId, photo) {
      const user = await requireUser()
      return upload('booking-photos', `${user.id}/${requestId}/${photo.id}`, photo)
    },
    createBooking: (input, expectedTotal) =>
      run(client.rpc('create_booking', { p: input, p_expected_total: expectedTotal })),
    checkPromotion: (code, cityId, subtotal) =>
      run(client.rpc('check_promotion', { p_code: code, p_city: cityId, p_subtotal: subtotal })),
    getBookings: () =>
      run<Booking[]>(
        client
          .from('bookings')
          .select(BOOKING_COLUMNS)
          .order('created_at', { ascending: false })
          .limit(200),
      ),
    previewCancellation: (id) => run(client.rpc('preview_cancellation', { p_booking: id })),
    cancelBooking: (id, fee) =>
      run(client.rpc('cancel_booking', { p_booking: id, p_expected_fee: fee })),

    getMyCleaner: (id) => run(client.rpc('get_my_cleaner', { p_booking: id })),
    answerPrice: (id, approve) => call('answer_price', { p_request: id, p_approve: approve }),
    previewTime: (id, window, date) =>
      run(client.rpc('preview_time', { p_booking: id, p_window: window, p_date: date })),
    chooseAnotherTime: (id, date, window, total) =>
      call('choose_another_time', {
        p_booking: id,
        p_date: date,
        p_window: window,
        p_expected_total: total,
      }),
    moveBooking: (id, date, window, total) =>
      call('move_booking', { p_booking: id, p_date: date, p_window: window, p_expected_total: total }),
    setFocus: (id, tasks) => call('set_focus', { p_booking: id, p_tasks: tasks }),
    getMyCleaners: () => run(client.rpc('get_my_cleaners')),
    confirmJob: (id) => call('confirm_job', { p_booking: id }),
    async reportProblem(id, kind, details, photos) {
      const user = await requireUser()
      const paths = await Promise.all(
        photos.map((p) => upload('booking-photos', `${user.id}/${id}/${p.id}`, p)),
      )
      await call('report_problem', {
        p_booking: id,
        p_kind: kind,
        p_details: details,
        p_photos: paths,
      })
    },

    getRepeats: () => run(client.rpc('get_repeats')),
    requestNextVisit: (planId, visitDate) =>
      run(client.rpc('request_next_visit', { p_plan: planId, p_date: visitDate })),
    setAutoRepeat: (on) => call('set_auto_repeat', { p_on: on }),
    stopRepeating: (planId) => call('stop_repeating', { p_plan: planId }),
    getPosition: (id) => run(client.rpc('get_position', { p_booking: id })),

    async hasAcceptedTerms(kind, version) {
      const rows = await run<{ version: string }[]>(
        client.from('terms_acceptances').select('version').eq('kind', kind).eq('version', version),
      )
      return rows.length > 0
    },
    acceptTerms: (kind, version, language) =>
      call('accept_terms', { p_kind: kind, p_version: version, p_language: language }),

    getOfferChoices: () => run(client.rpc('get_offer_choices')),
    saveOfferChoices: (choices) =>
      call('save_offer_choices', {
        p_email: choices.email,
        p_sms: choices.sms,
        p_phone: choices.phone,
        p_city: choices.city_id,
        p_language: choices.language,
        p_place: choices.place,
      }),
    stopOffers: (token) => run(client.rpc('stop_offers', { p_token: token })),
    getMailingAddress: () => run(client.rpc('get_mailing_address')),

    getMyCard: () => run(client.rpc('get_my_card')),
    cardPage: async (language, back) => (await pay('card_page', { language, back })).url,
    async checkCard() {
      await pay('check_card')
    },
    addTip: (id, cents) => call('add_tip', { p_booking: id, p_cents: cents }),

    getReviews: (id) => run(client.rpc('get_reviews', { p_booking: id })),
    leaveReview: (id, rating, comment, compliments) =>
      call('leave_review', {
        p_booking: id,
        p_rating: rating,
        p_comment: comment,
        p_compliments: compliments,
      }),
    getChat: (id) => run(client.rpc('get_chat', { p_booking: id })),
    sendChatMessage: (id, message) =>
      call('send_chat_message', { p_id: message.id, p_booking: id, p_body: message.body }),
    reportPerson: (id, details, block) =>
      call('report_person', { p_booking: id, p_details: details, p_block: block }),
    getUnread: () => run(client.rpc('get_unread')),

    async getCleaner() {
      const user = await requireUser()
      return run<Cleaner | null>(
        client
          .from('cleaners')
          .select(CLEANER_COLUMNS)
          .eq('user_id', user.id)
          .order('uploaded_at', { referencedTable: 'documents', ascending: false })
          .maybeSingle(),
      )
    },
    startApplication: (language) => call('start_application', { p_language: language }),
    saveCleanerDetails: (details) => call('save_cleaner_details', { p: details }),
    saveCleanerAvailability: (availability) =>
      call('save_cleaner_availability', { p: availability }),
    async addCleanerDocument(kind, file, consent) {
      const user = await requireUser()
      const path = await upload('cleaner-documents', `${user.id}/${kind}/${file.id}`, file)
      await call('add_cleaner_document', { p_kind: kind, p_path: path, p_consent: consent })
    },
    submitApplication: () => call('submit_application'),
    async getDaysOff() {
      const days = await run<{ day: string }[]>(
        client.from('cleaner_days_off').select('day').gte('day', today()).order('day'),
      )
      return days.map((d) => d.day)
    },
    setDayOff: (day, off) => call('set_day_off', { p_day: day, p_off: off }),
    reportLate: (id, minutes) => call('report_late', { p_booking: id, p_minutes: minutes }),
    getMyMilestones: () => run(client.rpc('get_my_milestones')),
    getExamplePay: (cityId) => run(client.rpc('example_pay', { p_city: cityId })),
    setExtraWork: (express, afterHours) =>
      call('set_extra_work', { p_express: express, p_after_hours: afterHours }),
    getOffers: () => run(client.rpc('get_offers')),
    answerOffer: (id, accept) => call('answer_offer', { p_booking: id, p_accept: accept }),
    getJobs: () => run(client.rpc('get_jobs')),
    cancelJob: (id) => call('cleaner_cancel', { p_booking: id }),
    advanceJob: (id, to) => call('advance_job', { p_booking: id, p_to: to }),
    setTask: (id, task, done) => call('set_task', { p_booking: id, p_task: task, p_done: done }),
    async finishJob(id, photos) {
      const paths = photos && {
        kitchen: await upload('job-photos', `${id}/${photos.kitchen.id}`, photos.kitchen),
        bathroom: await upload('job-photos', `${id}/${photos.bathroom.id}`, photos.bathroom),
      }
      await call('finish_job', { p_booking: id, p_photos: paths ?? {} })
    },
    reportNoAccess: (id) => call('report_no_access', { p_booking: id }),
    leaveJob: (id, reason) => call('leave_job', { p_booking: id, p_reason: reason }),
    requestPrice: (id, extraCents, reason) =>
      call('request_price', { p_booking: id, p_extra_cents: extraCents, p_reason: reason }),

    getMyRating: () => run(client.rpc('get_my_rating')),
    sharePosition: (id, latitude, longitude) =>
      call('share_position', { p_booking: id, p_latitude: latitude, p_longitude: longitude }),
    stopSharingPosition: (id) => call('stop_sharing_position', { p_booking: id }),

    getMyPayouts: () => run(client.rpc('get_my_payouts')),
    getPayoutStatus: () => run(client.rpc('get_my_payout_status')),
    payoutPage: async (back) => (await pay('payout_page', { back })).url,
    async checkPayouts() {
      await pay('check_payouts')
    },
    getJobPayments: () => run(client.rpc('get_job_payments')),
    getStatementLines: () => run(client.rpc('get_statement_lines')),
    getStatementPayouts: () => run(client.rpc('get_statement_payouts')),

    async getAdmin() {
      return (await getUser()) ? run<AdminUser | null>(client.rpc('open_admin')) : null
    },
    getTeam: () => run(client.rpc('get_team')),
    saveAdmin: (admin) => call('save_admin', { p: admin }),
    removeAdmin: (email) => call('remove_admin', { p_email: email }),
    saveJobRole: (role) =>
      call('save_job_role', {
        p_id: role.id,
        p_name_en: role.name_en,
        p_name_fr: role.name_fr,
        p_rights: role.rights,
      }),
    deleteJobRole: (id) => call('delete_job_role', { p_id: id }),
    getBlockedCustomers: () => run(client.rpc('get_blocked_customers')),
    blockCustomer: (id, reason) => call('block_customer', { p_customer: id, p_reason: reason }),
    saveSettings: (categoryId, changes) =>
      call('save_settings', { p_category: categoryId, p_changes: changes }),
    setServiceStatus: (categoryId, cityId, status) =>
      call('set_service_status', { p_category: categoryId, p_city: cityId, p_status: status }),
    async getHistory() {
      type Row = Omit<HistoryEntry, 'changed_by_email'> & { changed_by: string | null }
      const [rows, admins] = await Promise.all([
        run<Row[]>(
          client.from('change_history').select('*').order('id', { ascending: false }).limit(50),
        ),
        run<{ user_id: string; email: string }[]>(client.from('admin_users').select('user_id, email')),
      ])
      return rows.map(({ changed_by, ...row }) => ({
        ...row,
        changed_by_email: admins.find((a) => a.user_id === changed_by)?.email ?? null,
      }))
    },
    getApplications: () =>
      run<Cleaner[]>(
        client
          .from('cleaners')
          .select(CLEANER_COLUMNS)
          .neq('status', 'closed')
          .order('submitted_at', { ascending: true, nullsFirst: false })
          .order('uploaded_at', { referencedTable: 'documents', ascending: false }),
      ),
    getCleanerSummaries: () => run(client.rpc('get_cleaner_summaries')),
    reviewDocument: (id, decision) =>
      call('review_document', {
        p_document: id,
        p_approve: decision.approve,
        p_note: decision.note,
        p_expires_on: decision.expiresOn,
      }),
    saveCleanerChecks: (id, referencesChecked, callDone) =>
      call('save_cleaner_checks', {
        p_cleaner: id,
        p_references_checked: referencesChecked,
        p_call_done: callDone,
      }),
    decideCleaner: (id, status, note) =>
      call('decide_cleaner', { p_cleaner: id, p_status: status, p_note: note }),
    resolveProblem: (id, resolution) =>
      call('resolve_problem', { p_problem: id, p_resolution: resolution }),
    getPayments: () => run(client.rpc('get_payments')),
    getPayouts: () => run(client.rpc('get_payouts')),
    retryPayout: (id) => call('retry_payout', { p_payout: id }),
    refundPayment: (id, cents, reason) =>
      call('refund_payment', { p_payment: id, p_cents: cents, p_reason: reason }),
    setPaymentMode: (mode) => call('set_payment_mode', { p_mode: mode }),
    getBooks: (from, to, withTests) =>
      run(client.rpc('get_books', { p_from: from, p_to: to, p_test: withTests })),
    getExpense: (id) =>
      run(
        client
          .from('expenses')
          .select('id, paid_on, vendor, category, province, total_cents, gst_hst_cents, qst_cents, note, receipt_path')
          .eq('id', id)
          .single(),
      ),
    async saveExpense(expense, receipt, replaces) {
      const receipt_path = receipt
        ? await upload('receipts', `${expense.id}/${receipt.id}`, receipt)
        : expense.receipt_path
      await call('save_expense', { p: { ...expense, receipt_path }, p_replaces: replaces })
    },
    voidExpense: (id) => call('void_expense', { p_id: id }),
    getTaxSettings: () =>
      run(
        client
          .from('tax_settings')
          .select('gst_hst_number, gst_hst_since, qst_number, qst_since, income_tax_bps, other_sales_quarter, other_sales_year, other_sales_on')
          .single(),
      ),
    saveTaxSettings: (settings) => call('save_tax_settings', { p: settings }),
    getSales: (withTests) => run(client.rpc('get_sales', { p_test: withTests })),
    getPromotions: () => run(client.rpc('get_promotions')),
    createPromotion: (promotion) => call('create_promotion', { p: promotion }),
    stopPromotion: (id) => call('stop_promotion', { p_promotion: id }),
    saveMailingAddress: (address) => call('save_mailing_address', { p_address: address }),
    sendPromotion: (id, channel, note, test) =>
      run(
        client.rpc('send_promotion', {
          p_promotion: id,
          p_channel: channel,
          p_note_en: note.en,
          p_note_fr: note.fr,
          p_test: test,
        }),
      ),
    getApplicationWarnings: (id) =>
      run(client.rpc('get_application_warnings', { p_cleaner: id })),
    getAllReviews: () => run(client.rpc('get_all_reviews')),
    hideReview: (id, author, reason) =>
      call('hide_review', { p_booking: id, p_author: author, p_reason: reason }),
    readChat: (id) =>
      run(
        client
          .from('chat_messages')
          .select('id, sender, body, created_at')
          .eq('booking_id', id)
          .order('created_at'),
      ),
  }
}
