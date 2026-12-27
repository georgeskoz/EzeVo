import { Body, Card, Heading, Loading, RatingLine, ReviewText, Screen, api } from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { MyMilestones } from '../ui/MyMilestones'

export function ReviewsScreen({ navigation }: ScreenProps<'Reviews'>) {
  const { t } = useStrings()
  const rating = useQuery({
    queryKey: ['my-rating'],
    queryFn: () => api.getMyRating(),
    refetchOnMount: 'always',
  })
  if (rating.isPending || rating.isError) {
    return <Loading failed={rating.isError} onRetry={rating.refetch} />
  }
  return (
    <Screen title={t.myReviews} onBack={navigation.goBack}>
      {rating.data ? (
        <Card>
          <Heading>{t.yourRating}</Heading>
          <RatingLine rating={rating.data} />
          {rating.data.comments.map((review, i) => (
            <ReviewText key={i} review={review} />
          ))}
        </Card>
      ) : (
        <Body muted>{t.noReviews}</Body>
      )}
      <MyMilestones />
    </Screen>
  )
}
