import { FOCUS } from '@marketplace/mobile'
import { StackActions, useNavigation, useRoute } from '@react-navigation/native'
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useStrings } from '../data'

export const TABS = ['Home', 'Calendar', 'Earnings', 'Me'] as const

const ICONS: Record<(typeof TABS)[number], (color: string) => ReactNode> = {
  Home: (color) => (
    <View className="items-center">
      <View className="h-1.5 w-2.5 rounded-t border-2 border-b-0" style={{ borderColor: color }} />
      <View className="h-[14px] w-[22px] justify-center rounded border-2" style={{ borderColor: color }}>
        <View className="h-0.5" style={{ backgroundColor: color }} />
      </View>
    </View>
  ),
  Calendar: (color) => (
    <View className="h-5 w-5 overflow-hidden rounded border-2" style={{ borderColor: color }}>
      <View className="h-1.5" style={{ backgroundColor: color }} />
    </View>
  ),
  Earnings: (color) => (
    <View className="h-5 flex-row items-end gap-1">
      {[9, 20, 14].map((height) => (
        <View key={height} className="w-1 rounded-sm" style={{ height, backgroundColor: color }} />
      ))}
    </View>
  ),
  Me: (color) => (
    <View className="items-center gap-0.5">
      <View className="h-[9px] w-[9px] rounded-full" style={{ backgroundColor: color }} />
      <View className="h-[9px] w-[18px] rounded-t-full" style={{ backgroundColor: color }} />
    </View>
  ),
}

/** The four main pages. On a computer they are in the menu at the top of the website instead. */
export function Tabs() {
  const { t } = useStrings()
  const navigation = useNavigation()
  const current = useRoute().name
  const { bottom } = useSafeAreaInsets()

  // Home stays underneath the other three, so that going back always leads there.
  function open(tab: string) {
    if (tab === current) return
    if (tab === 'Home') navigation.dispatch(StackActions.popTo('Home'))
    else if (current === 'Home') navigation.dispatch(StackActions.push(tab))
    else navigation.dispatch(StackActions.replace(tab))
  }

  return (
    <View
      role="navigation"
      aria-label={t.mainPages}
      className="flex-row border-t border-line bg-white px-2 pt-1.5 web:md:hidden"
      style={{ paddingBottom: Math.max(bottom, 8) }}
    >
      {TABS.map((tab) => {
        const on = tab === current
        return (
          <Pressable
            key={tab}
            role="link"
            aria-current={on ? 'page' : undefined}
            aria-label={t.tabs[tab]}
            onPress={() => open(tab)}
            className={`min-h-[52px] flex-1 items-center justify-center gap-1 rounded-xl ${FOCUS}`}
          >
            <View className="h-[22px] justify-center">{ICONS[tab](on ? '#1F4BD8' : '#52627A')}</View>
            <Text className={`font-semibold text-[13px] ${on ? 'text-brand' : 'text-muted'}`}>
              {t.tabs[tab]}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
