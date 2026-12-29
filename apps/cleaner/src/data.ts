import {
  ApiError,
  type Cleaner,
  type CleanerDocument,
  type DocumentKind,
  type Job,
  type Lang,
  type Offer,
  TIME_ZONE,
  type User,
  formatMoney,
  isOpen,
  serviceStatus,
  today,
} from '@marketplace/core'
import {
  LIVE,
  api,
  citySite,
  nameOf,
  queryClient,
  shared,
  useCatalogue,
  useLanguage,
  useUser,
} from '@marketplace/mobile'
import { useMutation, useQuery } from '@tanstack/react-query'
import { strings } from './strings'

const all = {
  en: { ...shared.en, ...strings.en },
  fr: { ...shared.fr, ...strings.fr },
}

export function useStrings() {
  const lang = useLanguage((s) => s.lang)
  return { lang, t: all[lang] }
}

/** The signed-in person's application, started the first time they sign in. */
export function useCleanerQuery(user: User | null | undefined) {
  const lang = useLanguage((s) => s.lang)
  return useQuery({
    queryKey: ['cleaner', user?.id],
    queryFn: async () => {
      const found = await api.getCleaner()
      if (found) return found
      await api.startApplication(lang)
      const started = await api.getCleaner()
      if (!started) throw new Error('The application did not start')
      return started
    },
    enabled: !!user,
    ...LIVE,
    refetchInterval: (query) =>
      query.state.data?.status === 'submitted' ? LIVE.refetchInterval : false,
  })
}

export function useCleaner(): Cleaner | undefined {
  return useCleanerQuery(useUser()).data
}

export const useOffersQuery = (enabled: boolean) =>
  useQuery({
    queryKey: ['offers'],
    queryFn: () => api.getOffers(),
    enabled,
    ...LIVE,
  })

export const useJobsQuery = (enabled = true) =>
  useQuery({
    queryKey: ['jobs'],
    queryFn: () => api.getJobs(),
    enabled,
    ...LIVE,
  })

export const useJobPayments = () =>
  useQuery({ queryKey: ['job-payments'], queryFn: () => api.getJobPayments(), ...LIVE }).data

export const useDaysOffQuery = () =>
  useQuery({
    queryKey: ['days-off'],
    queryFn: () => api.getDaysOff(),
    refetchOnMount: 'always',
  })

export const LIVE_JOB = ['accepted', 'on_the_way', 'arrived', 'in_progress']

export const addressOf = (job: Job) => [job.unit, job.street].filter(Boolean).join(' - ')

export const mapOf = (job: Job) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${job.street}, ${job.postal_code}`)}`

/** What a job brings in: the pay for a finished one, the share of the fee for a late cancellation. */
const earned = (job: Job) =>
  job.status === 'finished'
    ? job.pay_cents
    : job.status === 'cancelled' && job.cancellation_fee_cents
      ? job.late_cancel_cleaner_share_cents
      : 0

/** Everything that brought in money, the newest first. Tips are included in `cents`. */
export function useIncome() {
  const jobs = useJobsQuery()
  const payments = useJobPayments()
  const list = (jobs.data ?? [])
    .filter((job) => earned(job) > 0)
    .reverse()
    .map((job) => {
      const tip = payments?.[job.id]?.tip_cents ?? 0
      return { id: job.id, date: job.visit_date, tip, cents: earned(job) + tip }
    })
  return { jobs, list }
}
/** For the monthly statements: what was paid, and not what the calendar says. */
export const useStatementLines = () =>
  useQuery({ queryKey: ['statement'], queryFn: () => api.getStatementLines(), refetchOnMount: 'always' })

export const useStatementPayouts = () =>
  useQuery({
    queryKey: ['statement-payouts'],
    queryFn: () => api.getStatementPayouts(),
    refetchOnMount: 'always',
  })

export type Income = ReturnType<typeof useIncome>['list']

export const perHour = (work: Pick<Offer, 'pay_cents' | 'minutes'>, lang: Lang) =>
  formatMoney(Math.round((work.pay_cents * 60) / work.minutes), lang, true)

/** "4:00 p.m." */
export function useClock() {
  const { lang } = useStrings()
  const format = new Intl.DateTimeFormat(`${lang}-CA`, { timeStyle: 'short', timeZone: TIME_ZONE })
  return (time: string) => format.format(new Date(time))
}

export const refreshCleaner = () => queryClient.invalidateQueries({ queryKey: ['cleaner'] })
export const refreshWork = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ['offers'] }),
    queryClient.invalidateQueries({ queryKey: ['jobs'] }),
    queryClient.invalidateQueries({ queryKey: ['job-payments'] }),
  ])

/** Says yes or no to an offer. */
export const useAnswer = (id: string, onAnswered: (accepted: boolean) => void, onGone?: () => void) =>
  useMutation({
    mutationFn: (accept: boolean) => api.answerOffer(id, accept),
    onSuccess: async (_, accept) => {
      onAnswered(accept)
      await refreshWork()
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'offer_gone') onGone?.()
      return refreshWork()
    },
  })

export const latest = (cleaner: Cleaner, kind: DocumentKind): CleanerDocument | undefined =>
  cleaner.documents.find((d) => d.kind === kind)

/** Uploaded, not refused, and not out of date. */
export function isInPlace(cleaner: Cleaner, kind: DocumentKind): boolean {
  const document = latest(cleaner, kind)
  return (
    !!document &&
    document.status !== 'rejected' &&
    (!document.expires_on || document.expires_on >= today())
  )
}

export function useArea(areaId: string, lang: Lang): string {
  const area = useCatalogue().areas.find((a) => a.id === areaId)
  return area ? nameOf(area, lang) : ''
}

const isHere = (cityId: string) => !!citySite?.cities.includes(cityId)

/** Cities where home cleaning is open now or announced, those of this city site first. */
export function useCities() {
  const catalogue = useCatalogue()
  return catalogue.cities
    .map((city) => ({ ...city, status: serviceStatus(catalogue, 'home_cleaning', city.id) }))
    .filter((city) => isOpen(city.status) || city.status === 'coming_soon')
    .sort((a, b) => Number(isHere(b.id)) - Number(isHere(a.id)))
}
