import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useSharedStrings } from './language'
import { Body, Screen } from './ui'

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
            <View key={title} className="rounded-2xl border border-line bg-white">
              <Pressable
                role="button"
                aria-expanded={on}
                onPress={() => setOpen(on ? null : title)}
                className="min-h-[56px] flex-row items-center gap-3 rounded-2xl px-[18px] py-3 web:focus-visible:outline web:focus-visible:outline-[3px] web:outline-sun"
              >
                <Text className="flex-1 font-semibold text-base text-ink">{title}</Text>
                <View
                  className={`h-2.5 w-2.5 border-b-2 border-r-2 border-ink ${on ? 'mt-1.5 -rotate-[135deg]' : '-mt-1.5 rotate-45'}`}
                />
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
    </Screen>
  )
}
