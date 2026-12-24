import { ChatPage } from '@marketplace/mobile'
import type { ScreenProps } from '../navigation'

export const ChatScreen = ({ navigation, route }: ScreenProps<'Chat'>) => (
  <ChatPage bookingId={route.params.id} onBack={navigation.goBack} />
)
