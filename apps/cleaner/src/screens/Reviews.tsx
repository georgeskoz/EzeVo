import {
  Body,
  Card,
  Figure,
  K,
  Loading,
  ReviewText,
  Screen,
  Stars,
  Surface,
  api,
} from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { useStrings } from '../data'
import type { ScreenProps } from '../navigation'
import { MyMilestones } from '../ui/MyMilestones'

export function ReviewsScreen({ navigation }: ScreenProps<'Reviews'>) {
  const { lang, t } = useStrings()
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
      {rating.data?.average ? (
        <Surface tone="sun" className="flex-row items-center gap-4 rounded-[26px] p-5">
          <Figure size={58}>
            {new Intl.NumberFormat(`${lang}-CA`, { minimumFractionDigits: 1 }).format(rating.data.average)}
          </Figure>
          <View className="flex-1 gap-1">
            <Stars count={Math.round(rating.data.average)} color={K.ink} />
            <Body strong>{t.reviewCount(rating.data.count)}</Body>
          </View>
        </Surface>
      ) : (
        <Body muted>{t.noReviews}</Body>
      )}
      <MyMilestones />
      {rating.data?.comments.map((review, i) => (
        <Card key={i}>
          <ReviewText review={review} />
        </Card>
      ))}
    </Screen>
  )
}
