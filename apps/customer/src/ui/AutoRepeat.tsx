import { Card, ErrorText, Heading, Toggle, api, errorText, queryClient } from '@marketplace/mobile'
import { useMutation } from '@tanstack/react-query'
import { useRepeats } from '../data'
import { useStrings } from '../store'

/** In the profile: whether the next repeat visit is booked without asking. */
export function AutoRepeat() {
  const { t } = useStrings()
  const repeats = useRepeats()
  const save = useMutation({
    mutationFn: (on: boolean) => api.setAutoRepeat(on),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['bookings'] }),
  })
  if (!repeats) return null
  const on = save.isPending ? save.variables : repeats.automatic
  return (
    <Card>
      <Heading>{t.repeatVisits}</Heading>
      <Toggle
        label={t.autoRepeat}
        help={on ? t.autoRepeatOn : t.autoRepeatOff}
        checked={on}
        onChange={(next) => !save.isPending && save.mutate(next)}
      />
      <ErrorText>{save.error && errorText(save.error, t)}</ErrorText>
    </Card>
  )
}
