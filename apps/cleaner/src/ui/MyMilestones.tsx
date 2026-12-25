import { Body, Card, ComplimentCounts, Heading, Progress, api } from '@marketplace/mobile'
import { useQuery } from '@tanstack/react-query'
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
      <Body>{t.jobsDone(data.jobs)}</Body>
      {goal && (
        <>
          <Progress label={t.nextMilestone(goal - data.jobs, goal)} value={data.jobs} max={goal} />
          <Body muted>{t.nextMilestone(goal - data.jobs, goal)}</Body>
        </>
      )}
      {data.five_stars > 0 && <Body>★ {t.fiveStars(data.five_stars)}</Body>}
      {data.returning_customers > 0 && <Body>✓ {t.returning(data.returning_customers)}</Body>}
      <ComplimentCounts counts={data.compliments} />
    </Card>
  )
}
