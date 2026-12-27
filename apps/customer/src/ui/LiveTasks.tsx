import type { Booking } from '@marketplace/core'
import { Body, Card, Heading, Progress, TaskMark } from '@marketplace/mobile'
import { View } from 'react-native'
import { useStrings } from '../store'

/** What the cleaner has ticked off, while they work. */
export function LiveTasks({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const { tasks, tasks_done } = booking
  return (
    <Card>
      <Heading>{t.taskList}</Heading>
      <Progress label={t.taskList} value={tasks_done.length} max={tasks.length} />
      <View className="gap-3">
        {tasks.map((task) => {
          const done = tasks_done.includes(task)
          return (
            <View key={task} className="flex-row items-center gap-3">
              <TaskMark on={done} round />
              <View className="flex-1">
                <Body muted={!done}>{t.tasks[task]}</Body>
              </View>
            </View>
          )
        })}
      </View>
    </Card>
  )
}
