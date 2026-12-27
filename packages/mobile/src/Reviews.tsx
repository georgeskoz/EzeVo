import { type Compliment, COMPLIMENTS, type Rating, type Review } from '@marketplace/core'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { api } from './connect'
import { errorText } from './data'
import { Star } from './Icon'
import { useLanguage, useSharedStrings } from './language'
import { K } from './look'
import { Compliments, Tags } from './Tags'
import { Body, Button, Card, ErrorText, FOCUS, Field, Heading, useOnDark } from './ui'

/** A star, and "4.8, 12 reviews" */
export function RatingLine({ rating }: { rating: Rating }) {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const onDark = useOnDark()
  if (rating.average === null) return <Body muted>{t.noReviews}</Body>
  const average = new Intl.NumberFormat(`${lang}-CA`, { minimumFractionDigits: 1 })
  return (
    <View className="flex-row items-center gap-1.5">
      <Star size={17} color={onDark ? K.sun : K.star} />
      <Body>
        {average.format(rating.average)}, {t.reviewCount(rating.count)}
      </Body>
    </View>
  )
}

export function Stars({ count, size = 22, color }: { count: number; size?: number; color?: string }) {
  const t = useSharedStrings()
  return (
    <View role="img" aria-label={t.stars(count)} className="flex-row gap-[3px]">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} on={n <= count} size={size} color={color} />
      ))}
    </View>
  )
}

export function ReviewText({ review }: { review: Review }) {
  return (
    <View className="gap-2.5">
      <Stars count={review.rating} />
      <Compliments kinds={review.compliments} />
      {review.comment && <Body>“{review.comment}”</Body>}
    </View>
  )
}

/** Both sides' reviews of a finished visit, and the form for the one still to write. */
export function Reviews(props: {
  bookingId: string
  ask: string
  theirs: string
  /** Offer ready-made compliments with a good rating? */
  praise?: boolean
}) {
  const t = useSharedStrings()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [compliments, setCompliments] = useState<Compliment[]>([])
  const [tried, setTried] = useState(false)
  const reviews = useQuery({
    queryKey: ['reviews', props.bookingId],
    queryFn: () => api.getReviews(props.bookingId),
    refetchOnMount: 'always',
  })
  const send = useMutation({
    mutationFn: () => api.leaveReview(props.bookingId, rating, comment, rating >= 4 ? compliments : []),
    onSettled: () => reviews.refetch(),
  })
  if (!reviews.data) return null
  const { mine, theirs, open } = reviews.data
  if (!mine && !theirs && !open) return null
  return (
    <Card>
      {mine && (
        <>
          <Heading>{t.yourReview}</Heading>
          <ReviewText review={mine} />
        </>
      )}
      {theirs && (
        <>
          <Heading>{props.theirs}</Heading>
          <ReviewText review={theirs} />
        </>
      )}
      {!mine && open && (
        <>
          <Heading>{props.ask}</Heading>
          <View role="radiogroup" aria-label={t.rate} className="flex-row justify-between gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                role="radio"
                aria-checked={n === rating}
                aria-label={t.stars(n)}
                onPress={() => setRating(n)}
                className={`h-[54px] max-w-[54px] flex-1 items-center justify-center rounded-2xl ${FOCUS}`}
              >
                <Star on={n <= rating} size={44} />
              </Pressable>
            ))}
          </View>
          {props.praise && rating >= 4 && (
            <View className="gap-2">
              <Body strong>{t.compliments}</Body>
              <Tags
                label={t.compliments}
                options={COMPLIMENTS.map((value) => ({ value, label: t.complimentNames[value] }))}
                chosen={compliments}
                onChange={setCompliments}
              />
            </View>
          )}
          <Field
            label={t.comment}
            value={comment}
            onChangeText={setComment}
            multiline
            maxLength={1000}
          />
          <ErrorText>
            {tried && !rating ? t.chooseRating : send.error && errorText(send.error, t)}
          </ErrorText>
          <Button
            label={t.sendReview}
            busy={send.isPending}
            onPress={() => {
              setTried(true)
              if (rating) send.mutate()
            }}
          />
        </>
      )}
      {!theirs && <Body muted>{t.reviewHidden}</Body>}
    </Card>
  )
}
