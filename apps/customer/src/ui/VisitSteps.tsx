import type { Booking, BookingStatus } from '@marketplace/core'
import { Body, Card, Heading, Progress } from '@marketplace/mobile'
import { Text, View } from 'react-native'
import { useStrings } from '../store'

const STEP: Partial<Record<BookingStatus, number>> = {
  requested: 1,
  accepted: 2,
  on_the_way: 3,
  arrived: 3,
  in_progress: 4,
  finished: 5,
}

/** From the request to the finished clean, as five segments. For the yellow banner. */
export function VisitSteps({ status }: { status: BookingStatus }) {
  const { t } = useStrings()
  const step = STEP[status]
  if (!step) return null
  return (
    <View className="gap-1.5 pb-1.5 pt-1">
      <View className="flex-row gap-1.5" aria-hidden>
        {t.steps.map((name, i) => (
          <View
            key={name}
            className={`h-2 flex-1 rounded-full ${i < step ? 'bg-ink' : 'border border-ink'}`}
          />
        ))}
      </View>
      <Text className="font-medium text-[15px] text-ink">
        {t.stepOf(step, t.steps.length)}, {status === 'arrived' ? t.atYourHome : t.steps[step - 1]?.toLowerCase()}
      </Text>
    </View>
  )
}

/** What the cleaner has ticked off, while they work. */
export function LiveTasks({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const { tasks, tasks_done } = booking
  return (
    <Card>
      <Heading>{t.taskList}</Heading>
      <Progress label={t.taskList} value={tasks_done.length} max={tasks.length} />
      <View className="gap-1">
        {tasks.map((task) => {
          const done = tasks_done.includes(task)
          return (
            <Body key={task} muted={!done}>
              {done ? '✓' : '○'} {t.tasks[task]}
            </Body>
          )
        })}
      </View>
    </Card>
  )
}
