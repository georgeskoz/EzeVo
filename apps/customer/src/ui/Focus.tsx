import type { Booking, Task } from '@marketplace/core'
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  Tags,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useStrings } from '../store'

const MAX = 3

/** Up to three tasks that matter most, until the clean starts. */
export function Focus({ booking }: { booking: Booking }) {
  const { t } = useStrings()
  const [draft, setDraft] = useState<Task[] | null>(null)
  const save = useMutation({
    mutationFn: (tasks: Task[]) => api.setFocus(booking.id, tasks),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      setDraft(null)
    },
  })
  const { focus } = booking
  const canChange = ['requested', 'accepted', 'on_the_way', 'arrived'].includes(booking.status)
  if (!canChange && !focus.length) return null
  return (
    <Card>
      <Heading>{t.mattersMost}</Heading>
      {draft ? (
        <>
          <Body muted>{t.focusHelp(MAX)}</Body>
          <Tags
            label={t.mattersMost}
            options={booking.tasks.map((value) => ({ value, label: t.tasks[value] }))}
            chosen={draft}
            max={MAX}
            onChange={setDraft}
          />
          <ErrorText>{save.error && errorText(save.error, t)}</ErrorText>
          <Button label={t.save} busy={save.isPending} onPress={() => save.mutate(draft)} />
        </>
      ) : (
        <>
          {focus.length > 0 ? (
            focus.map((task) => <Body key={task}>★ {t.tasks[task]}</Body>)
          ) : (
            <Body muted>{t.focusNone}</Body>
          )}
          {canChange && (
            <Button
              kind="plain"
              label={focus.length ? t.focusChange : t.focusChoose}
              onPress={() => setDraft(focus)}
            />
          )}
        </>
      )}
    </Card>
  )
}
