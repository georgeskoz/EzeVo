import type { Booking, Task } from '@marketplace/core'
import {
  Body,
  Button,
  ErrorText,
  FOCUS,
  Screen,
  Star,
  api,
  errorText,
  queryClient,
} from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import type { ScreenProps } from '../navigation'
import { useStrings } from '../store'
import { WithBooking } from '../ui/WithBooking'

const MAX = 3

function Choose({ booking, onBack }: { booking: Booking; onBack: () => void }) {
  const { t } = useStrings()
  const [chosen, setChosen] = useState<Task[]>(booking.focus)
  const save = useMutation({
    mutationFn: () => api.setFocus(booking.id, chosen),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bookings'] })
      onBack()
    },
  })
  return (
    <Screen
      title={t.mattersMost}
      onBack={onBack}
      footerFollows
      footer={
        <>
          <ErrorText>{save.error && errorText(save.error, t)}</ErrorText>
          <Button label={t.save} busy={save.isPending} onPress={() => save.mutate()} />
        </>
      }
    >
      <Body muted>{t.focusHelp(MAX)}</Body>
      <View role="group" aria-label={t.mattersMost} className="gap-2">
        {booking.tasks.map((task) => {
          const on = chosen.includes(task)
          const full = !on && chosen.length >= MAX
          return (
            <Pressable
              key={task}
              role="checkbox"
              aria-checked={on}
              aria-disabled={full}
              disabled={full}
              onPress={() => setChosen(on ? chosen.filter((x) => x !== task) : [...chosen, task])}
              className={`min-h-[60px] flex-row items-center gap-3 rounded-[22px] border-[2.5px] bg-white px-[18px] py-2.5 ${on ? 'border-pick' : 'border-white'} ${FOCUS}`}
            >
              <Star on={on} size={24} />
              <Text className={`flex-1 font-semibold text-base ${full ? 'text-muted' : 'text-ink'}`}>
                {t.tasks[task]}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </Screen>
  )
}

export function FocusScreen({ navigation, route }: ScreenProps<'Focus'>) {
  const back = () => navigation.popTo('Booking', route.params)
  return (
    <WithBooking id={route.params.id} onBack={back}>
      {(booking) => <Choose booking={booking} onBack={back} />}
    </WithBooking>
  )
}
