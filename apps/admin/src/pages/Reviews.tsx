import type { AdminReview, AdminUser } from '@marketplace/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api'

const day = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium' })

function Row({ review, name, owner }: { review: AdminReview; name: string; owner: boolean }) {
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
        <span role="img" aria-label={`${review.rating} out of 5 stars`}>
          {'★'.repeat(review.rating)}
          {'☆'.repeat(5 - review.rating)}
        </span>{' '}
        {review.author === 'customer' ? `for ${name}` : `by ${name}, for the customer`}
      </h2>
      <p className="text-sm text-muted">
        {review.reference}, {day.format(new Date(review.created_at))}
      </p>
      {review.comment && <p className="whitespace-pre-wrap break-words">{review.comment}</p>}
      {review.hidden_reason && (
        <p className="font-semibold">Hidden, and not counted. Reason: {review.hidden_reason}</p>
      )}
      {owner && !review.hidden_reason && !asking && (
        <button
          type="button"
          className="min-h-[44px] self-start font-semibold text-brand underline"
          onClick={() => setAsking(true)}
        >
          Hide this review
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
            Why it breaks the rules
            <input
              className="input font-normal"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={!reason.trim() || hide.isPending}>
            Hide it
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
        <h1 className="text-3xl font-bold">Reviews</h1>
        <p className="mt-1 text-muted">
          Hide one only if it breaks the rules, for example insults or private details. A low rating
          is not a reason.
        </p>
      </header>
      {reviews.error && <p role="alert">{errorText(reviews.error)}</p>}
      {reviews.data?.length === 0 && <p className="text-muted">There are no reviews yet.</p>}
      <ul className="flex flex-col gap-3">
        {reviews.data?.map((r) => (
          <Row
            key={r.booking_id + r.author}
            review={r}
            name={cleaners.data?.find((c) => c.user_id === r.cleaner_id)?.name || 'a cleaner'}
            owner={admin.role === 'owner'}
          />
        ))}
      </ul>
    </div>
  )
}
