import {
  type AdminUser,
  type Booking,
  type BookingStatus,
  type CancelReason,
  type Catalogue,
  formatDate,
  formatMoney,
  formatWindow,
  type Problem,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { Files } from '../Files'

const STATUS: Record<BookingStatus, string> = {
  requested: 'Looking for a cleaner',
  accepted: 'Accepted',
  on_the_way: 'On the way',
  arrived: 'Arrived',
  in_progress: 'In progress',
  finished: 'Finished',
  cancelled: 'Cancelled',
  no_match: 'Nobody accepted',
}
const TYPE = { standard: 'Standard', deep: 'Deep', move: 'Move-out' }

const CANCELLED: Record<CancelReason, string> = {
  customer: 'By the customer',
  no_access: 'Cleaner could not get in',
  cleaner_left: 'Cleaner left the home',
  payment_failed: 'The card did not work',
}
const PROBLEM: Record<Problem['kind'], string> = {
  missed: 'Something was missed',
  damage: 'Damage or missing item',
  left: 'The cleaner left the home',
}
const when = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short' })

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
        Read their messages
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-ground p-4">
      {chat.error && <p role="alert">{errorText(chat.error)}</p>}
      {chat.data?.length === 0 && <p className="text-muted">They wrote no messages.</p>}
      {chat.data?.map((m) => (
        <p key={m.id} className="whitespace-pre-wrap break-words">
          <span className="font-semibold">
            {m.sender === 'customer' ? 'Customer' : 'Cleaner'}, {when.format(new Date(m.created_at))}:
          </span>{' '}
          {m.body}
        </p>
      ))}
    </div>
  )
}

/** Only owners block. Everyone sees that a customer is blocked, and why. */
function Block({ customerId, owner }: { customerId: string; owner: boolean }) {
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
      {why && <span className="text-sm font-semibold text-danger">Blocked: {why}</span>}
      {owner && why && (
        <button type="button" className={link} onClick={() => change.mutate(null)}>
          Lift the block
        </button>
      )}
      {owner && blocked.data && !why && !asking && (
        <button type="button" className={link} onClick={() => setAsking(true)}>
          Block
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
            Reason, for our records
            <input
              className="input font-normal"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className="text-sm text-muted">
            They cannot book again, and repeat visits stop. Visits already booked stay.
          </p>
          <div className="flex gap-2">
            <button type="submit" className="button" disabled={!reason.trim() || change.isPending}>
              Block this customer
            </button>
            <button type="button" className="button-plain" onClick={() => setAsking(false)}>
              Cancel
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
        <h3 className="text-lg font-semibold">{PROBLEM[problem.kind]}</h3>
        <p className="text-sm text-muted">
          {booking.reference}, {when.format(new Date(problem.created_at))}. Customer{' '}
          {booking.contact_name}, {booking.contact_phone}. Cleaner {props.cleaner || 'unknown'}.
        </p>
      </div>
      <p className="whitespace-pre-wrap">{problem.details}</p>
      <Files bucket="booking-photos" paths={problem.photo_paths} label="Photo from the customer" />
      <Files
        bucket="job-photos"
        paths={Object.values(booking.finish_photos)}
        label="Photo of the finished work"
      />
      <Conversation bookingId={booking.id} />
      {admin.role === 'owner' && (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            settle.mutate()
          }}
        >
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            Your answer{problem.kind === 'left' ? '' : ', shown to the customer'}
            <input
              className="input font-normal"
              value={answer}
              maxLength={1000}
              onChange={(e) => setAnswer(e.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={!answer.trim() || settle.isPending}>
            Settle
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
  const open = (bookings.data ?? []).flatMap((booking) =>
    booking.problems.filter((p) => !p.resolved_at).map((problem) => ({ booking, problem })),
  )
  const unmatched = bookings.data?.filter((b) => b.status === 'no_match') ?? []
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">Bookings</h1>
        <p className="mt-1 text-muted">The latest 200 requests, newest first.</p>
      </header>
      {bookings.error && <p role="alert">{errorText(bookings.error)}</p>}
      {(open.length > 0 || unmatched.length > 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Waiting for a person</h2>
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
                <h3 className="text-lg font-semibold">Nobody accepted {b.reference}</h3>
                <p className="text-sm text-muted">
                  {formatDate(b.visit_date, 'en')}, {formatWindow(b.window_start, 'en')},{' '}
                  {b.postal_code}. The customer has been offered other times: {b.contact_name},{' '}
                  {b.contact_phone}.
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {bookings.data?.length === 0 && <p className="text-muted">There are no bookings yet.</p>}
      {!!bookings.data?.length && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">Booking</th>
                <th scope="col">Visit</th>
                <th scope="col">Clean</th>
                <th scope="col">Customer</th>
                <th scope="col">City</th>
                <th scope="col">Total</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {bookings.data.map((b) => (
                <tr key={b.id} className="align-top">
                  <th scope="row">{b.reference}</th>
                  <td>
                    {formatDate(b.visit_date, 'en', { month: 'short', day: 'numeric' })}
                    <span className="block text-sm text-muted">
                      {formatWindow(b.window_start, 'en')}
                    </span>
                  </td>
                  <td>
                    {TYPE[b.clean_type]}
                    <span className="block text-sm text-muted">
                      {b.bedrooms} bed, {b.bathrooms} bath
                    </span>
                  </td>
                  <td>
                    {b.contact_name}
                    <span className="block text-sm text-muted">{b.contact_phone}</span>
                    <Block customerId={b.customer_id} owner={admin.role === 'owner'} />
                  </td>
                  <td>{catalogue.cities.find((c) => c.id === b.city_id)?.name_en}</td>
                  <td>{formatMoney(b.total_cents, 'en', true)}</td>
                  <td>
                    {STATUS[b.status]}
                    {b.cleaner_id && (
                      <span className="block text-sm text-muted">
                        Cleaner: {cleanerName(b.cleaner_id)}
                      </span>
                    )}
                    {b.cancel_reason && (
                      <span className="block text-sm text-muted">{CANCELLED[b.cancel_reason]}</span>
                    )}
                    {!!b.cancellation_fee_cents && (
                      <span className="block text-sm text-muted">
                        Fee owed: {formatMoney(b.cancellation_fee_cents, 'en')}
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
