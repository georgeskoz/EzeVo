import {
  type AdminUser,
  type Booking,
  type BookingStatus,
  type CancelReason,
  type Catalogue,
  formatArrival,
  formatDate,
  formatMoney,
  type Problem,
  can,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { Files } from '../Files'
import { type Words, formatMoment, lang, nameOf, t } from '../lang'

const STATUS: Record<BookingStatus, Words> = {
  requested: ['Looking for a cleaner', 'Recherche en cours'],
  accepted: ['Accepted', 'Acceptée'],
  on_the_way: ['On the way', 'En route'],
  arrived: ['Arrived', 'Sur place'],
  in_progress: ['In progress', 'En cours'],
  finished: ['Finished', 'Terminée'],
  cancelled: ['Cancelled', 'Annulée'],
  no_match: ['Nobody accepted', 'Personne n’a accepté'],
}
const TYPE: Record<Booking['clean_type'], Words> = { standard: ['Standard', 'Régulier'], deep: ['Deep', 'Grand ménage'], move: ['Move-out', 'Départ'] }

const CANCELLED: Record<CancelReason, Words> = {
  customer: ['By the customer', 'Par le client'],
  no_access: ['Cleaner could not get in', 'Impossible d’entrer'],
  cleaner_left: ['Cleaner left the home', 'Le préposé est parti'],
  payment_failed: ['The card did not work', 'La carte n’a pas fonctionné'],
}
const PROBLEM: Record<Problem['kind'], Words> = {
  missed: ['Something was missed', 'Quelque chose a été oublié'],
  damage: ['Damage or missing item', 'Dommage ou objet manquant'],
  left: ['The cleaner left the home', 'Le préposé est parti'],
  conduct: ['Report about a person', 'Signalement d’une personne'],
}

/** What the customer and the cleaner wrote to each other, loaded only when asked for. */
function Conversation({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false)
  const chat = useQuery({
    queryKey: ['chat', bookingId],
    queryFn: () => api.readChat(bookingId),
    enabled: open,
  })
  if (!open) {
    return (
      <button
        type="button"
        className="min-h-[44px] self-start font-semibold text-brand underline"
        onClick={() => setOpen(true)}
      >
        {t('Read their messages', 'Lire leurs messages')}
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-ground p-4">
      {chat.error && <p role="alert">{errorText(chat.error)}</p>}
      {chat.data?.length === 0 && <p className="text-muted">{t('They wrote no messages.', 'Ils n’ont écrit aucun message.')}</p>}
      {chat.data?.map((m) => (
        <p key={m.id} className="whitespace-pre-wrap break-words">
          <span className="font-semibold">
            {m.sender === 'customer' ? t('Customer', 'Client') : t('Cleaner', 'Préposé')}, {formatMoment(m.created_at)}
            {t(':', ' :')}
          </span>{' '}
          {m.body}
        </p>
      ))}
    </div>
  )
}

/** Everyone who sees bookings sees that a customer is blocked, and why. */
function Block({ customerId, canBlock }: { customerId: string; canBlock: boolean }) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const blocked = useQuery({ queryKey: ['blocked'], queryFn: api.getBlockedCustomers })
  const change = useMutation({
    mutationFn: (why: string | null) => api.blockCustomer(customerId, why),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['blocked'] })
      setAsking(false)
      setReason('')
    },
  })
  const why = blocked.data?.[customerId]
  const link = 'min-h-[44px] self-start text-sm font-semibold text-brand underline'
  return (
    <div className="flex flex-col items-start gap-1">
      {why && <span className="text-sm font-semibold text-danger">{t('Blocked: ', 'Bloqué : ')}
          {why}</span>}
      {canBlock && why && (
        <button type="button" className={link} onClick={() => change.mutate(null)}>
          {t('Lift the block', 'Lever le blocage')}
        </button>
      )}
      {canBlock && blocked.data && !why && !asking && (
        <button type="button" className={link} onClick={() => setAsking(true)}>
          {t('Block', 'Bloquer')}
        </button>
      )}
      {asking && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            change.mutate(reason)
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('Reason, for our records', 'Raison, pour nos dossiers')}
            <input
              className="input font-normal"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className="text-sm text-muted">
            {t('They cannot book again, and repeat visits stop. Visits already booked stay.', 'Le client ne peut plus réserver et ses visites régulières s’arrêtent. Les visites déjà réservées restent.')}
          </p>
          <div className="flex gap-2">
            <button type="submit" className="button" disabled={!reason.trim() || change.isPending}>
              {t('Block this customer', 'Bloquer ce client')}
            </button>
            <button type="button" className="button-plain" onClick={() => setAsking(false)}>
              {t('Cancel', 'Annuler')}
            </button>
          </div>
        </form>
      )}
      {change.error && (
        <p role="alert" className="text-sm text-danger">
          {errorText(change.error)}
        </p>
      )}
    </div>
  )
}

function Report(props: { booking: Booking; problem: Problem; cleaner: string; admin: AdminUser }) {
  const { booking, problem, admin } = props
  const queryClient = useQueryClient()
  const [answer, setAnswer] = useState('')
  const settle = useMutation({
    mutationFn: () => api.resolveProblem(problem.id, answer),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  return (
    <li className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-5">
      <div>
        <h3 className="text-lg font-semibold">{t(...PROBLEM[problem.kind])}</h3>
        <p className="text-sm text-muted">
          {booking.reference}, {formatMoment(problem.created_at)}. {t('Customer', 'Client')}{t(' ', ' : ')}
          {booking.contact_name}, {booking.contact_phone}. {t('Cleaner', 'Préposé')}{t(' ', ' : ')}
          {props.cleaner || t('unknown', 'inconnu')}.
        </p>
      </div>
      {problem.kind === 'conduct' && (
        <p className="font-semibold">
          {problem.reported_by === booking.customer_id
            ? t('Reported by the customer', 'Signalé par le client')
            : t('Reported by the cleaner', 'Signalé par le préposé')}
        </p>
      )}
      <p className="whitespace-pre-wrap">{problem.details}</p>
      <Files bucket="booking-photos" paths={problem.photo_paths} label={t('Photo from the customer', 'Photo du client')} />
      <Files
        bucket="job-photos"
        paths={Object.values(booking.finish_photos)}
        label={t('Photo of the finished work', 'Photo du travail terminé')}
      />
      <Conversation bookingId={booking.id} />
      {can(admin, 'bookings', 'change') && (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            settle.mutate()
          }}
        >
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {problem.kind === 'left' || problem.kind === 'conduct'
              ? t('Your answer', 'Votre réponse')
              : t('Your answer, shown to the customer', 'Votre réponse, montrée au client')}
            <input
              className="input font-normal"
              value={answer}
              maxLength={1000}
              onChange={(e) => setAnswer(e.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={!answer.trim() || settle.isPending}>
            {t('Settle', 'Régler')}
          </button>
        </form>
      )}
      {settle.error && (
        <p role="alert" className="text-danger">
          {errorText(settle.error)}
        </p>
      )}
    </li>
  )
}

export function Bookings({ catalogue, admin }: { catalogue: Catalogue; admin: AdminUser }) {
  const bookings = useQuery({ queryKey: ['bookings'], queryFn: api.getBookings })
  const cleaners = useQuery({ queryKey: ['cleaner-summaries'], queryFn: api.getCleanerSummaries })
  const cleanerName = (id: string | null) =>
    cleaners.data?.find((c) => c.user_id === id)?.name ?? ''
  const cityName = (id: string) => {
    const city = catalogue.cities.find((c) => c.id === id)
    return city && nameOf(city)
  }
  const open = (bookings.data ?? []).flatMap((booking) =>
    booking.problems.filter((p) => !p.resolved_at).map((problem) => ({ booking, problem })),
  )
  const unmatched = bookings.data?.filter((b) => b.status === 'no_match') ?? []
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('Bookings', 'Réservations')}</h1>
        <p className="mt-1 text-muted">{t('The latest 200 requests, newest first.', 'Les 200 dernières demandes, les plus récentes en premier.')}</p>
      </header>
      {bookings.error && <p role="alert">{errorText(bookings.error)}</p>}
      {(open.length > 0 || unmatched.length > 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">{t('Waiting for a person', 'En attente de quelqu’un')}</h2>
          <ul className="flex flex-col gap-3">
            {open.map(({ booking, problem }) => (
              <Report
                key={problem.id}
                booking={booking}
                problem={problem}
                cleaner={cleanerName(booking.cleaner_id)}
                admin={admin}
              />
            ))}
            {unmatched.map((b) => (
              <li key={b.id} className="rounded-[14px] border border-line bg-white p-5">
                <h3 className="text-lg font-semibold">
                  {t('Nobody accepted', 'Personne n’a accepté')} {b.reference}
                </h3>
                <p className="text-sm text-muted">
                  {formatDate(b.visit_date, lang)}, {formatArrival(b, lang)},{' '}
                  {b.postal_code}.{' '}
                  {t(
                    'The customer has been offered other times: ',
                    'D’autres moments ont été proposés au client : ',
                  )}
                  {b.contact_name}, {b.contact_phone}.
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {bookings.data?.length === 0 && <p className="text-muted">{t('There are no bookings yet.', 'Il n’y a pas encore de réservation.')}</p>}
      {!!bookings.data?.length && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('Booking', 'Réservation')}</th>
                <th scope="col">{t('Visit', 'Visite')}</th>
                <th scope="col">{t('Clean', 'Ménage')}</th>
                <th scope="col">{t('Customer', 'Client')}</th>
                <th scope="col">{t('City', 'Ville')}</th>
                <th scope="col">{t('Total', 'Total')}</th>
                <th scope="col">{t('Status', 'Statut')}</th>
              </tr>
            </thead>
            <tbody>
              {bookings.data.map((b) => (
                <tr key={b.id} className="align-top">
                  <th scope="row">
                    {b.reference}
                    {b.express && <span className="block text-sm font-normal text-muted">Express</span>}
                  </th>
                  <td>
                    {formatDate(b.visit_date, lang, { month: 'short', day: 'numeric' })}
                    <span className="block text-sm text-muted">
                      {formatArrival(b, lang)}
                    </span>
                  </td>
                  <td>
                    {t(...TYPE[b.clean_type])}
                    <span className="block text-sm text-muted">
                      {t(
                        `${b.bedrooms} bed, ${b.bathrooms} bath`,
                        `${b.bedrooms} ch., ${b.bathrooms} s. de b.`,
                      )}
                    </span>
                  </td>
                  <td>
                    {b.contact_name}
                    <span className="block text-sm text-muted">{b.contact_phone}</span>
                    <Block customerId={b.customer_id} canBlock={can(admin, 'bookings', 'change')} />
                  </td>
                  <td>{cityName(b.city_id)}</td>
                  <td>{formatMoney(b.total_cents, lang, true)}</td>
                  <td>
                    {t(...STATUS[b.status])}
                    {b.cleaner_id && (
                      <span className="block text-sm text-muted">
                        {t('Cleaner: ', 'Préposé : ')}
                        {cleanerName(b.cleaner_id)}
                      </span>
                    )}
                    {b.cancel_reason && (
                      <span className="block text-sm text-muted">{t(...CANCELLED[b.cancel_reason])}</span>
                    )}
                    {!!b.cancellation_fee_cents && (
                      <span className="block text-sm text-muted">
                        {t('Fee owed: ', 'Frais dus : ')}
                        {formatMoney(b.cancellation_fee_cents, lang)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
