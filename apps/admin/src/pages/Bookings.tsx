import {
  type BookingStatus,
  type Catalogue,
  formatDate,
  formatMoney,
  formatWindow,
} from '@marketplace/core'
import { useQuery } from '@tanstack/react-query'
import { api, errorText } from '../api'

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

export function Bookings({ catalogue }: { catalogue: Catalogue }) {
  const bookings = useQuery({ queryKey: ['bookings'], queryFn: api.getBookings })
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">Bookings</h1>
        <p className="mt-1 text-muted">The latest 200 requests, newest first.</p>
      </header>
      {bookings.error && <p role="alert">{errorText(bookings.error)}</p>}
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
                  </td>
                  <td>{catalogue.cities.find((c) => c.id === b.city_id)?.name_en}</td>
                  <td>{formatMoney(b.total_cents, 'en', true)}</td>
                  <td>
                    {STATUS[b.status]}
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
