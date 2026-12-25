import { type AdminReview, type AdminUser, type Compliment, can } from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'
import { formatDay, t } from '../lang'

const COMPLIMENTS: Record<Compliment, [string, string]> = {
  on_time: ['On time', 'Ponctualité'],
  thorough: ['Thorough work', 'Travail soigné'],
  friendly: ['Friendly', 'Gentillesse'],
  careful: ['Careful with the home', 'Respect du logement'],
  communicates: ['Good communication', 'Bonne communication'],
}

function Row({ review, name, canHide }: { review: AdminReview; name: string; canHide: boolean }) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const hide = useMutation({
    mutationFn: () => api.hideReview(review.booking_id, review.author, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reviews'] }),
  })
  return (
    <li className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-5">
      <h2 className="text-lg font-semibold">
        <span role="img" aria-label={t(`${review.rating} out of 5 stars`, `${review.rating} étoiles sur 5`)}>
          {'★'.repeat(review.rating)}
          {'☆'.repeat(5 - review.rating)}
        </span>{' '}
        {review.author === 'customer' 
          ? t(`for ${name}`, `pour ${name}`)
          : t(`by ${name}, for the customer`, `par ${name}, pour le client`)}
      </h2>
      <p className="text-sm text-muted">
        {review.reference}, {formatDay(review.created_at)}
      </p>
      {review.compliments.length > 0 && (
        <p>{review.compliments.map((c) => t(...COMPLIMENTS[c])).join(', ')}</p>
      )}
      {review.comment && <p className="whitespace-pre-wrap break-words">{review.comment}</p>}
      {review.hidden_reason && (
        <p className="font-semibold">{t('Hidden, and not counted. Reason: ', 'Masqué, et non compté. Raison : ')}
          {review.hidden_reason}</p>
      )}
      {canHide && !review.hidden_reason && !asking && (
        <button
          type="button"
          className="min-h-[44px] self-start font-semibold text-brand underline"
          onClick={() => setAsking(true)}
        >
          {t('Hide this review', 'Masquer cet avis')}
        </button>
      )}
      {asking && !review.hidden_reason && (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            hide.mutate()
          }}
        >
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {t('Why it breaks the rules', 'Pourquoi il enfreint les règles')}
            <input
              className="input font-normal"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={!reason.trim() || hide.isPending}>
            {t('Hide it', 'Masquer')}
          </button>
        </form>
      )}
      {hide.error && (
        <p role="alert" className="text-danger">
          {errorText(hide.error)}
        </p>
      )}
    </li>
  )
}

export function Reviews({ admin }: { admin: AdminUser }) {
  const reviews = useQuery({ queryKey: ['reviews'], queryFn: api.getAllReviews })
  const cleaners = useQuery({ queryKey: ['cleaner-summaries'], queryFn: api.getCleanerSummaries })
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold">{t('Reviews', 'Avis')}</h1>
        <p className="mt-1 text-muted">
          {t(
            'Hide one only if it breaks the rules, for example insults or private details. A low rating is not a reason.',
            'Masquez un avis seulement s’il enfreint les règles, par exemple des insultes ou des détails privés. Une note basse n’est pas une raison.',
          )}
        </p>
      </header>
      {reviews.error && <p role="alert">{errorText(reviews.error)}</p>}
      {reviews.data?.length === 0 && <p className="text-muted">{t('There are no reviews yet.', 'Il n’y a pas encore d’avis.')}</p>}
      <ul className="flex flex-col gap-3">
        {reviews.data?.map((r) => (
          <Row
            key={r.booking_id + r.author}
            review={r}
            name={cleaners.data?.find((c) => c.user_id === r.cleaner_id)?.name || t('a cleaner', 'un préposé')}
            canHide={can(admin, 'reviews', 'change')}
          />
        ))}
      </ul>
    </div>
  )
}
