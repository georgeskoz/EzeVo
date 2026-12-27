import { Body, FOCUS, LanguageSwitch, Screen, isWeb, useSharedStrings } from '@marketplace/mobile'
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useStrings } from '../data'
import { STEPS } from '../steps'

/** Signing in counts as the start of the first part. */
const FLOW: { id: string; part: number }[] = [
  { id: 'email', part: 0 },
  { id: 'code', part: 0 },
  ...STEPS,
]

function Parts({ step }: { step: string }) {
  const { t } = useStrings()
  const at = FLOW.findIndex((s) => s.id === step)
  const part = FLOW[at]?.part
  if (part === undefined) return null
  return (
    <View className="gap-2">
      <View className="flex-row gap-1.5" aria-hidden>
        {t.parts.map((name, i) => {
          const steps = FLOW.filter((s) => s.part === i)
          const done = steps.filter((s) => FLOW.indexOf(s) < at).length
          return (
            <View key={name} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <View
                className="h-full rounded-full bg-brand"
                style={{ width: `${(done / steps.length) * 100}%` }}
              />
            </View>
          )
        })}
      </View>
      <Text className="font-body text-sm text-muted">
        {t.partOf(part + 1, t.parts.length, t.parts[part] ?? '')}
      </Text>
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
  const shared = useSharedStrings()
  return (
    <Screen footer={props.footer} footerFollows>
      <View className="gap-2">
        <View className="min-h-[44px] flex-row items-center justify-between">
          <Pressable
            role="button"
            aria-label={shared.back}
            onPress={props.onBack}
            className={`-ml-3 h-11 w-11 items-center justify-center rounded-xl ${FOCUS}`}
          >
            <View className="ml-1 h-3 w-3 -rotate-45 border-l-2 border-t-2 border-ink" />
          </Pressable>
          {/* The website has it in its menu. */}
          {!isWeb && <LanguageSwitch />}
        </View>
        {props.step && <Parts step={props.step} />}
      </View>
      <View className="gap-1.5">
        <Text role="heading" aria-level={1} className="font-display text-[27px] leading-8 text-ink">
          {props.title}
        </Text>
        {props.help && <Body muted>{props.help}</Body>}
      </View>
      {props.children}
    </Screen>
  )
}
