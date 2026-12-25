import type { Chat } from '@marketplace/core'
import { useMutation, useQuery } from '@tanstack/react-query'
import { randomUUID } from 'expo-crypto'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { api } from './connect'
import { LIVE, errorText, queryClient, useUser } from './data'
import { useLanguage, useSharedStrings } from './language'
import { SignIn } from './SignIn'
import { Body, Button, ErrorText, Field, Loading, Screen } from './ui'

const useUnread = () =>
  useQuery({ queryKey: ['unread'], queryFn: () => api.getUnread(), ...LIVE }).data

/** Opens the conversation, and says when something new waits there. */
export function ChatButton(props: { bookingId: string; onPress: () => void }) {
  const t = useSharedStrings()
  const waiting = useUnread()?.[props.bookingId]
  return (
    <Button
      kind={waiting ? 'primary' : 'plain'}
      label={waiting ? t.messagesWaiting(waiting) : t.messages}
      onPress={props.onPress}
    />
  )
}

export function ChatPage(props: { bookingId: string; quick: string[]; onBack: () => void }) {
  const t = useSharedStrings()
  const lang = useLanguage((s) => s.lang)
  const key = ['chat', props.bookingId]
  const user = useUser()
  // The same id is sent again after a failure, so a message never arrives twice.
  const [draft, setDraft] = useState({ id: randomUUID() as string, body: '' })
  const chat = useQuery({
    queryKey: key,
    queryFn: async () => {
      const found = await api.getChat(props.bookingId)
      queryClient.invalidateQueries({ queryKey: ['unread'] })
      return found
    },
    ...LIVE,
    refetchInterval: 4_000,
    enabled: !!user,
  })
  const send = useMutation({
    mutationFn: (message: { id: string; body: string }) =>
      api.sendChatMessage(props.bookingId, message),
    onSuccess: (_, message) => {
      setDraft({ id: randomUUID(), body: '' })
      queryClient.setQueryData<Chat>(
        key,
        (old) =>
          old && {
            ...old,
            messages: [
              ...old.messages.filter((m) => m.id !== message.id),
              { ...message, mine: true, read: false, created_at: new Date().toISOString() },
            ],
          },
      )
      chat.refetch()
    },
  })
  const time = new Intl.DateTimeFormat(`${lang}-CA`, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

  if (user === null) {
    return (
      <Screen title={t.messages} onBack={props.onBack}>
        <SignIn />
      </Screen>
    )
  }
  if (!chat.data) return <Loading failed={chat.isError} onRetry={chat.refetch} />
  const { messages, open } = chat.data
  return (
    <Screen
      title={t.messages}
      onBack={props.onBack}
      startAtEnd
      footer={
        open ? (
          <>
            <ErrorText>{send.error && errorText(send.error, t)}</ErrorText>
            {/* They fill in the field, so nothing is sent by a slip of the finger. */}
            {draft.body === '' && (
              <View role="group" aria-label={t.quickReplies} className="flex-row flex-wrap gap-2">
                {props.quick.map((body) => (
                  <Pressable
                    key={body}
                    role="button"
                    onPress={() => setDraft((d) => ({ ...d, body }))}
                    className="min-h-[44px] justify-center rounded-full border border-line bg-ground px-3.5 py-1.5 active:bg-line web:focus-visible:outline web:focus-visible:outline-[3px] web:outline-sun"
                  >
                    <Text className="font-medium text-[15px] text-ink">{body}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Field
              label={t.yourMessage}
              value={draft.body}
              onChangeText={(body) => setDraft((d) => ({ ...d, body }))}
              maxLength={2000}
              editable={!send.isPending}
            />
            <Button
              label={t.send}
              busy={send.isPending}
              disabled={!draft.body.trim()}
              onPress={() => send.mutate({ id: draft.id, body: draft.body.trim() })}
            />
          </>
        ) : (
          <Body muted>{t.chatClosed}</Body>
        )
      }
    >
      {messages.length === 0 && <Body muted>{t.noMessages}</Body>}
      <View className="gap-3">
        {messages.map((m) => (
          <View key={m.id} className={`max-w-[85%] gap-1 ${m.mine ? 'self-end' : 'self-start'}`}>
            <View
              className={`rounded-2xl px-4 py-3 ${m.mine ? 'bg-brand' : 'border border-line bg-white'}`}
            >
              <Text className={`font-body text-base ${m.mine ? 'text-white' : 'text-ink'}`}>
                {m.body}
              </Text>
            </View>
            <Text className={`font-body text-[13px] text-muted ${m.mine ? 'text-right' : ''}`}>
              {m.mine && `${t.you}, `}
              {time.format(new Date(m.created_at))}
              {m.mine && m.read && `, ${t.seen}`}
            </Text>
          </View>
        ))}
      </View>
    </Screen>
  )
}
