import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { isPro } from './connect'
import { Icon } from './Icon'
import { useSharedStrings } from './language'
import { K } from './look'
import { Links } from './Links'
import { Body, FOCUS, Screen } from './ui'

export interface Question {
  title: string
  answer: string
}

/** Questions that open one at a time. */
export function HelpPage(props: { text: string; questions: Question[]; onBack: () => void }) {
  const t = useSharedStrings()
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Screen title={t.help} onBack={props.onBack}>
      <Body muted>{props.text}</Body>
      <View className="gap-2.5">
        {props.questions.map(({ title, answer }) => {
          const on = open === title
          return (
            <View key={title} className="rounded-3xl bg-white">
              <Pressable
                role="button"
                aria-expanded={on}
                onPress={() => setOpen(on ? null : title)}
                className={`min-h-[62px] flex-row items-center gap-3 rounded-3xl px-[18px] py-3 ${FOCUS}`}
              >
                <Text className="flex-1 font-bold text-base leading-[21px] text-ink">{title}</Text>
                <Icon name={on ? 'up' : 'down'} size={18} color={isPro() ? K.ink : K.brand} weight={2.6} />
              </Pressable>
              {on && (
                <View className="px-[18px] pb-4">
                  <Body>{answer}</Body>
                </View>
              )}
            </View>
          )
        })}
      </View>
      <Links />
    </Screen>
  )
}
