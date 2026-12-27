import { formatDate } from '@marketplace/core'
import { Avatar, ChatPage, capital } from '@marketplace/mobile'
import { useJobsQuery, useStrings } from '../data'
import type { ScreenProps } from '../navigation'

export function ChatScreen({ navigation, route }: ScreenProps<'Chat'>) {
  const { lang, t } = useStrings()
  const { id } = route.params
  const job = useJobsQuery().data?.find((j) => j.id === id)
  return (
    <ChatPage
      bookingId={id}
      quick={t.quickMessages}
      name={job?.contact_name}
      subtitle={job && capital(formatDate(job.visit_date, lang))}
      before={job && <Avatar name={job.contact_name} size={46} />}
      phone={job?.contact_phone}
      onBack={navigation.goBack}
    />
  )
}
