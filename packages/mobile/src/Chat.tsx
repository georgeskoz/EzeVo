import type { Chat } from '@marketplace/core'
import { useMutation, useQuery } from '@tanstack/react-query'
import { randomUUID } from 'expo-crypto'
import { type ReactNode, useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { api } from './connect'
import { LIVE, errorText, queryClient, useUser } from './data'
import { useLanguage, useSharedStrings } from './language'
import { SignIn } from './SignIn'
import { ReportPerson } from './ReportPerson'
import { Body, Button, ErrorText, FOCUS, Field, Loading, RoundButton, Screen } from './ui'

const useUnread = () =>
  useQuery({ queryKey: ['unread'], queryFn: () => api.getUnread(), ...LIVE }).data

/** Opens the conversation, and says when something new waits there. */
export function ChatButton(props: {
  bookingId: string
  onPress: () => void
  /** While nothing new waits. */
  kind?: 'plain' | 'dark'
}) {
  const t = useSharedStrings()
  const waiting = useUnread()?.[props.bookingId]
  return (
    <Button
      small
      icon="chat"
      kind={waiting ? 'sun' : (props.kind ?? 'plain')}
      label={waiting ? t.messagesWaiting(waiting) : t.messages}
      onPress={props.onPress}
    />
  )
}

export function ChatPage(props: {
  bookingId: string
  quick: string[]
  /** Who it is with. */
  name?: string
  subtitle?: string
  before?: ReactNode
  phone?: string | null
  onBack: () => void
}) {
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
  const [reporting, setReporting] = useState(false)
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
  if (reporting) {
    return (
      <ReportPerson
        bookingId={props.bookingId}
        name={props.name}
        onBack={() => {
          setReporting(false)
          chat.refetch()
        }}
      />
    )
  }
  const { messages, open } = chat.data
  return (
    <Screen
      title={props.name ?? t.messages}
      subtitle={props.subtitle}
      before={props.before}
      after={
        <View className="flex-row gap-2">
          <RoundButton icon="shield" label={t.report} onPress={() => setReporting(true)} />
          {props.phone && (
            <RoundButton
              icon="phone"
              label={t.call(props.name ?? '')}
              onPress={() => Linking.openURL(`tel:${props.phone}`)}
            />
          )}
        </View>
      }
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
                    className={`min-h-[44px] max-w-full justify-center rounded-[22px] border-2 border-[#D3DCEA] bg-white px-3.5 py-1.5 active:bg-ground ${FOCUS}`}
                  >
                    <Text className="font-semibold text-sm text-ink">{body}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View className="flex-row items-center gap-2.5">
              <View className="flex-1">
                <Field
                  label={t.yourMessage}
                  value={draft.body}
                  onChangeText={(body) => setDraft((d) => ({ ...d, body }))}
                  maxLength={2000}
                  editable={!send.isPending}
                />
              </View>
              <RoundButton
                kind="main"
                icon="send"
                label={t.send}
                disabled={send.isPending || !draft.body.trim()}
                onPress={() => send.mutate({ id: draft.id, body: draft.body.trim() })}
              />
            </View>
          </>
        ) : (
          <Body muted>{t.chatClosed}</Body>
        )
      }
    >
      {messages.length === 0 && <Body muted>{t.noMessages}</Body>}
      <View className="gap-3">
        {messages.map((m) => (
          <View key={m.id} className={`max-w-[80%] gap-1 ${m.mine ? 'self-end' : 'self-start'}`}>
            <View
              className={`rounded-[22px] px-4 py-3 ${m.mine ? 'rounded-br-md bg-pick' : 'rounded-bl-md bg-white'}`}
            >
              <Text className={`font-body text-base ${m.mine ? 'text-white' : 'text-ink'}`}>
                {m.body}
              </Text>
            </View>
            <Text className={`font-body px-1.5 text-[13px] text-muted ${m.mine ? 'text-right' : ''}`}>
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
