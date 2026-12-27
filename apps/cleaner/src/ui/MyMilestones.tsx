import {
  Badge,
  Body,
  Card,
  ComplimentCounts,
  Figure,
  Heading,
  Progress,
  api,
} from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
import { View } from 'react-native'
import { useStrings } from '../data'

const GOALS = [1, 5, 10, 25, 50, 100, 250, 500, 1000]

export function MyMilestones() {
  const { t } = useStrings()
  const { data } = useQuery({
    queryKey: ['my-milestones'],
    queryFn: () => api.getMyMilestones(),
    refetchOnMount: 'always',
  })
  if (!data) return null
  const goal = GOALS.find((n) => n > data.jobs)
  return (
    <Card>
      <Heading>{t.milestones}</Heading>
      <View className="flex-row items-end justify-between gap-3">
        <Figure size={44}>{data.jobs}</Figure>
        <Body muted>{t.jobsDone(data.jobs)}</Body>
      </View>
      {goal && (
        <>
          <Progress label={t.nextMilestone(goal - data.jobs, goal)} value={data.jobs} max={goal} />
          <Body muted>{t.nextMilestone(goal - data.jobs, goal)}</Body>
        </>
      )}
      {(data.five_stars > 0 || data.returning_customers > 0) && (
        <View className="flex-row flex-wrap gap-2">
          {data.five_stars > 0 && (
            <Badge tone="sunSoft" icon="sparkle">
              {t.fiveStars(data.five_stars)}
            </Badge>
          )}
          {data.returning_customers > 0 && (
            <Badge tone="mint" icon="repeat">
              {t.returning(data.returning_customers)}
            </Badge>
          )}
        </View>
      )}
      <ComplimentCounts counts={data.compliments} />
    </Card>
  )
}
