import {
  type AdminPayment,
  type AdminUser,
  type PaymentMode,
  formatMoney,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'

const KIND = { visit: 'Clean', late_fee: 'Late-cancellation fee', tip: 'Tip' }
const STATUS = {
  pending: 'Going through',
  held: 'Held on the card',
  captured: 'Paid',
  released: 'Released, not charged',
  failed: 'Refused by the bank',
}
const day = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium' })
const money = (cents: number) => formatMoney(cents, 'en', true)

function Mode({ mode, owner }: { mode: PaymentMode; owner: boolean }) {
  const queryClient = useQueryClient()
  const change = useMutation({
    mutationFn: api.setPaymentMode,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['catalogue'] }),
  })
  return (
    <section className="flex flex-col items-start gap-3 rounded-[14px] border border-line bg-white p-5">
      <h2 className="text-xl font-semibold">
        {mode === 'test' ? 'Test payments are on' : 'Payments are off'}
      </h2>
      <p className="text-muted">
        {mode === 'test'
          ? 'New bookings need a Stripe test card, such as 4242 4242 4242 4242. No real money moves.'
          : 'New bookings need no card, and nobody is charged.'}{' '}
        Real payments cannot be switched on until the payment setup has been approved.
      </p>
      {owner && (
        <button
          type="button"
          className="button-plain"
          disabled={change.isPending}
          onClick={() => change.mutate(mode === 'test' ? 'off' : 'test')}
        >
          {mode === 'test' ? 'Switch payments off' : 'Switch test payments on'}
        </button>
      )}
      {change.error && (
        <p role="alert" className="text-danger">
          {errorText(change.error)}
        </p>
      )}
    </section>
  )
}

function Refund({ payment, onDone }: { payment: AdminPayment; onDone: () => void }) {
  const queryClient = useQueryClient()
  const left = payment.captured_cents - payment.refunded_cents - payment.refund_pending_cents
  const [amount, setAmount] = useState((left / 100).toFixed(2))
  const [reason, setReason] = useState('')
  const cents = Math.round(Number(amount) * 100)
  const valid = cents > 0 && cents <= left && !!reason.trim()
  const send = useMutation({
    mutationFn: () => api.refundPayment(payment.id, cents, reason),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['payments'] })
      onDone()
    },
  })
  return (
    <form
      className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-5"
      onSubmit={(e) => {
        e.preventDefault()
        send.mutate()
      }}
    >
      <h2 className="text-xl font-semibold">Refund {payment.reference}</h2>
      <p className="text-muted">
        Up to {money(left)}. We and the cleaner each give back our own share of it.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Amount in dollars
          <input
            className="input font-normal"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
          Reason, for our records
          <input
            className="input font-normal"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={!valid || send.isPending}>
          Refund {cents > 0 ? money(cents) : ''}
        </button>
        <button type="button" className="button-plain" onClick={onDone}>
          Cancel
        </button>
      </div>
      {send.error && (
        <p role="alert" className="text-danger">
          {errorText(send.error)}
        </p>
      )}
    </form>
  )
}

export function Payments({ mode, admin }: { mode: PaymentMode; admin: AdminUser }) {
  const owner = admin.role === 'owner'
  const [refunding, setRefunding] = useState<string | null>(null)
  const payments = useQuery({
    queryKey: ['payments'],
    queryFn: api.getPayments,
    refetchInterval: 15_000,
  })
  const opened = payments.data?.find((p) => p.id === refunding)
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">Payments</h1>
        <p className="mt-1 text-muted">
          The price is held when free cancellation ends, and taken when the job is finished.
        </p>
      </header>
      <Mode mode={mode} owner={owner} />
      {payments.error && <p role="alert">{errorText(payments.error)}</p>}
      {opened && <Refund key={opened.id} payment={opened} onDone={() => setRefunding(null)} />}
      {payments.data?.length === 0 && <p className="text-muted">There are no payments yet.</p>}
      {!!payments.data?.length && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">Booking</th>
                <th scope="col">For</th>
                <th scope="col">Amount</th>
                <th scope="col">We keep, with taxes</th>
                <th scope="col">Status</th>
                {owner && <th scope="col">Refund</th>}
              </tr>
            </thead>
            <tbody>
              {payments.data.map((p) => (
                <tr key={p.id} className="align-top">
                  <th scope="row">
                    {p.reference}
                    <span className="block text-sm font-normal text-muted">
                      {day.format(new Date(p.created_at))}
                    </span>
                  </th>
                  <td>{KIND[p.kind]}</td>
                  <td>{money(p.captured_cents || p.amount_cents)}</td>
                  <td>{money(p.platform_cents)}</td>
                  <td>
                    {STATUS[p.status]}
                    {p.refunded_cents > 0 && (
                      <span className="block text-sm text-muted">
                        Refunded: {money(p.refunded_cents)}
                      </span>
                    )}
                    {p.refund_pending_cents > 0 && (
                      <span className="block text-sm text-muted">
                        Refund going through: {money(p.refund_pending_cents)}
                      </span>
                    )}
                    {p.disputed_at && (
                      <span className="block font-semibold text-danger">
                        Disputed by the customer. Answer it in Stripe.
                      </span>
                    )}
                    {p.stuck && (
                      <span className="block font-semibold text-danger">
                        Stopped after 8 tries. Check it in Stripe.
                      </span>
                    )}
                    {p.last_error && (
                      <span className="block text-sm text-muted">{p.last_error}</span>
                    )}
                  </td>
                  {owner && (
                    <td>
                      {p.captured_cents > p.refunded_cents + p.refund_pending_cents && (
                        <button
                          type="button"
                          className="min-h-[44px] font-semibold text-brand underline"
                          aria-label={`Refund ${p.reference}, ${KIND[p.kind]}`}
                          onClick={() => setRefunding(p.id)}
                        >
                          Refund
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
