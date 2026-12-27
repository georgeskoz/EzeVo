import {
  Body,
  House,
  LanguageSwitch,
  Screen,
  Title,
  isSite,
} from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { useStrings } from '../data'
import { STEPS } from '../steps'

/** Signing in counts as the start of the first part. */
const FLOW: { id: string; part: number }[] = [
  { id: 'email', part: 0 },
  { id: 'code', part: 0 },
  ...STEPS,
]

function Parts({ at, part }: { at: number; part: number }) {
  const { t } = useStrings()
  return (
    <View className="flex-row gap-1.5" aria-hidden>
      {t.parts.map((name, i) => {
        const steps = FLOW.filter((s) => s.part === i)
        const done = steps.filter((s) => FLOW.indexOf(s) < at).length + (i === part ? 1 : 0)
        return (
          <View key={name} className="h-2 flex-1 overflow-hidden rounded-full bg-white/25">
            <View
              className="h-full rounded-full bg-sun"
              style={{ width: `${(done / steps.length) * 100}%` }}
            />
          </View>
        )
      })}
    </View>
  )
}

/** One question of the sign-up: where you are, what is asked, and one button to go on. */
export function StepFrame(props: {
  /** Shows how far along the sign-up is. Left out when only one answer is being changed. */
  step?: string
  title: string
  help?: string
  onBack: () => void
  footer: ReactNode
  children?: ReactNode
}) {
  const { t } = useStrings()
  const at = FLOW.findIndex((s) => s.id === props.step)
  const part = FLOW[at]?.part
  return (
    <Screen
      onBack={props.onBack}
      footer={props.footer}
      footerFollows
      hero={{
        tone: 'ink',
        end: !isSite && <LanguageSwitch />,
        children: (
          <>
            {part !== undefined && <Parts at={at} part={part} />}
            <View className="flex-row items-end gap-3">
              <View className="flex-1 gap-2">
                {part !== undefined && (
                  <Text className="font-semibold text-sm text-sun">
                    {t.partOf(part + 1, t.parts.length, t.parts[part] ?? '')}
                  </Text>
                )}
                <Title size="small">{props.title}</Title>
              </View>
              <House
                lit={part === undefined ? 5 : Math.min(5, Math.floor(at / 2.4))}
                width={84}
                off="#7486A5"
                sparks="#FFD24A"
              />
            </View>
            {props.help && <Body muted>{props.help}</Body>}
          </>
        ),
      }}
    >
      {props.children}
    </Screen>
  )
}
