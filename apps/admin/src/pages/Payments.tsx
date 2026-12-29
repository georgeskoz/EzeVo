import {
  type AdminPayment,
  type AdminUser,
  type PaymentMode,
  formatMoney,
  can,
} from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { fromText } from '../settings'
import { type Words, formatDay, formatLongDate, lang, t } from '../lang'

const KIND: Record<AdminPayment['kind'], Words> = { visit: ['Clean', 'Ménage'], late_fee: ['Late-cancellation fee', 'Frais d’annulation tardive'], tip: ['Tip', 'Pourboire'] }
const STATUS: Record<AdminPayment['status'], Words> = {
  pending: ['Going through', 'En traitement'],
  held: ['Held on the card', 'Retenu sur la carte'],
  captured: ['Paid', 'Payé'],
  released: ['Released, not charged', 'Libéré, non facturé'],
  failed: ['Refused by the bank', 'Refusé par la banque'],
}
const money = (cents: number) => formatMoney(cents, lang, true)

function Mode({ mode, canSwitch }: { mode: PaymentMode; canSwitch: boolean }) {
  const queryClient = useQueryClient()
  const change = useMutation({
    mutationFn: api.setPaymentMode,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['catalogue'] }),
  })
  return (
    <section className="flex flex-col items-start gap-3 rounded-[14px] border border-line bg-white p-5">
      <h2 className="text-xl font-semibold">
        {mode === 'test' ? t('Test payments are on', 'Les paiements d’essai sont activés') : t('Payments are off', 'Les paiements sont désactivés')}
      </h2>
      <p className="text-muted">
        {mode === 'test'
          ? t(
              'New bookings need a Stripe test card, such as 4242 4242 4242 4242. No real money moves.',
              'Les nouvelles réservations demandent une carte d’essai Stripe, comme 4242 4242 4242 4242. Aucun argent réel ne circule.',
            )
          : t(
              'New bookings need no card, and nobody is charged.',
              'Les nouvelles réservations ne demandent pas de carte, et personne n’est facturé.',
            )}{' '}
        {t('Real payments cannot be switched on until the payment setup has been approved.', 'Les vrais paiements ne peuvent pas être activés avant l’approbation du système de paiement.')}
      </p>
      {canSwitch && (
        <button
          type="button"
          className="button-plain"
          disabled={change.isPending}
          onClick={() => change.mutate(mode === 'test' ? 'off' : 'test')}
        >
          {mode === 'test' ? t('Switch payments off', 'Désactiver les paiements') : t('Switch test payments on', 'Activer les paiements d’essai')}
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
  const [amount, setAmount] = useState((left / 100).toFixed(2).replace('.', t('.', ',')))
  const [reason, setReason] = useState('')
  const cents = fromText(amount, '$') ?? 0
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
      <h2 className="text-xl font-semibold">
        {t('Refund', 'Rembourser')} {payment.reference}
      </h2>
      <p className="text-muted">
        {t(
          `Up to ${money(left)}. We and the cleaner each give back our own share of it. The cleaner’s share comes off what we send them.`,
          `Jusqu’à ${money(left)}. Le préposé et nous rendons chacun notre part. La sienne est déduite de ses versements.`,
        )}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('Amount in dollars', 'Montant en dollars')}
          <input
            className="input font-normal"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
          {t('Reason, for our records', 'Raison, pour nos dossiers')}
          <input
            className="input font-normal"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={!valid || send.isPending}>
          {t('Refund', 'Rembourser')} {cents > 0 ? money(cents) : ''}
        </button>
        <button type="button" className="button-plain" onClick={onDone}>
          {t('Cancel', 'Annuler')}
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

function Payouts({ canRetry }: { canRetry: boolean }) {
  const queryClient = useQueryClient()
  const payouts = useQuery({ queryKey: ['payouts'], queryFn: api.getPayouts, refetchInterval: 15_000 })
  const retry = useMutation({
    mutationFn: api.retryPayout,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['payouts'] }),
  })
  const error = payouts.error ?? retry.error
  const { data } = payouts
  return (
    <section className="flex flex-col gap-3" aria-label={t('Weekly payouts', 'Versements de la semaine')}>
      <h2 className="text-xl font-semibold">{t('Weekly payouts', 'Versements de la semaine')}</h2>
      {error && <p role="alert" className="text-danger">{errorText(error)}</p>}
      {data && (
        <p>
          {t(
            `We owe the cleaners ${money(data.owed_cents)}. The next payouts leave on ${formatLongDate(data.next_day)}, for the week before.`,
            `Nous devons ${money(data.owed_cents)} aux préposés. Les prochains versements partent le ${formatLongDate(data.next_day)}, pour la semaine précédente.`,
          )}{' '}
          {data.waiting_cents > 0 &&
            t(
              `${money(data.waiting_cents)} waits for an open report, a dispute or a refund.`,
              `${money(data.waiting_cents)} en attente d’un problème signalé, d’une contestation ou d’un remboursement.`,
            )}
        </p>
      )}
      {!!data?.payouts.length && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('Monday', 'Lundi')}</th>
                <th scope="col">{t('Cleaner', 'Préposé')}</th>
                <th scope="col">{t('Payments', 'Paiements')}</th>
                <th scope="col">{t('Amount', 'Montant')}</th>
                <th scope="col">{t('Status', 'Statut')}</th>
              </tr>
            </thead>
            <tbody>
              {data.payouts.map((p) => (
                <tr key={p.id} className="align-top">
                  <td>{formatLongDate(p.week)}</td>
                  <th scope="row">{p.cleaner}</th>
                  <td>{p.visits}</td>
                  <td>{money(p.amount_cents)}</td>
                  <td>
                    {p.sent_at ? t('Sent', 'Envoyé') : t('Being sent', 'En cours d’envoi')}
                    {p.last_error && <span className="block text-sm text-muted">{p.last_error}</span>}
                    {p.stuck && (
                      <span className="block font-semibold text-danger">
                        {t('Stopped after 8 tries.', 'Arrêté après 8 essais.')}{' '}
                        {canRetry && (
                          <button
                            type="button"
                            className="min-h-[44px] underline"
                            disabled={retry.isPending}
                            onClick={() => retry.mutate(p.id)}
                          >
                            {t('Try again', 'Réessayer')}
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function Payments({ mode, admin }: { mode: PaymentMode; admin: AdminUser }) {
  const canRefund = can(admin, 'payments', 'change')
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
        <h1 className="text-3xl font-bold">{t('Payments', 'Paiements')}</h1>
        <p className="mt-1 text-muted">
          {t('The price is held on the card when free cancellation ends, and goes to EzeVo when the job is done. Every Monday the cleaners get their part.', 'Le prix est retenu sur la carte à la fin de l’annulation gratuite, puis versé à EzeVo quand le ménage est terminé. Chaque lundi, les préposés reçoivent leur part.')}
        </p>
      </header>
      <Mode mode={mode} canSwitch={admin.superadmin} />
      <Payouts canRetry={canRefund} />
      {payments.error && <p role="alert">{errorText(payments.error)}</p>}
      {opened && <Refund key={opened.id} payment={opened} onDone={() => setRefunding(null)} />}
      {payments.data?.length === 0 && <p className="text-muted">{t('There are no payments yet.', 'Il n’y a pas encore de paiement.')}</p>}
      {!!payments.data?.length && (
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('Booking', 'Réservation')}</th>
                <th scope="col">{t('For', 'Pour')}</th>
                <th scope="col">{t('Amount', 'Montant')}</th>
                <th scope="col">{t('We keep, with taxes', 'Notre part, avec taxes')}</th>
                <th scope="col">{t('Status', 'Statut')}</th>
                {canRefund && <th scope="col">{t('Refund', 'Remboursement')}</th>}
              </tr>
            </thead>
            <tbody>
              {payments.data.map((p) => (
                <tr key={p.id} className="align-top">
                  <th scope="row">
                    {p.reference}
                    <span className="block text-sm font-normal text-muted">
                      {formatDay(p.created_at)}
                    </span>
                  </th>
                  <td>{t(...KIND[p.kind])}</td>
                  <td>{money(p.captured_cents || p.amount_cents)}</td>
                  <td>{money(p.platform_cents)}</td>
                  <td>
                    {t(...STATUS[p.status])}
                    {p.refunded_cents > 0 && (
                      <span className="block text-sm text-muted">
                        {t('Refunded: ', 'Remboursé : ')}
                        {money(p.refunded_cents)}
                      </span>
                    )}
                    {p.refund_pending_cents > 0 && (
                      <span className="block text-sm text-muted">
                        {t('Refund going through: ', 'Remboursement en traitement : ')}
                        {money(p.refund_pending_cents)}
                      </span>
                    )}
                    {p.disputed_at && (
                      <span className="block font-semibold text-danger">
                        {t('Disputed by the customer. Answer it in Stripe.', 'Contesté par le client. Répondez dans Stripe.')}
                      </span>
                    )}
                    {p.stuck && (
                      <span className="block font-semibold text-danger">
                        {t('Stopped after 8 tries. Check it in Stripe.', 'Arrêté après 8 essais. Vérifiez dans Stripe.')}
                      </span>
                    )}
                    {p.last_error && (
                      <span className="block text-sm text-muted">{p.last_error}</span>
                    )}
                  </td>
                  {canRefund && (
                    <td>
                      {p.captured_cents > p.refunded_cents + p.refund_pending_cents && (
                        <button
                          type="button"
                          className="min-h-[44px] font-semibold text-brand underline"
                          aria-label={`${t('Refund', 'Rembourser')} ${p.reference}, ${t(...KIND[p.kind])}`}
                          onClick={() => setRefunding(p.id)}
                        >
                          {t('Refund', 'Rembourser')}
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
