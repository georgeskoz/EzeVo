import { StackActions, useNavigation, useRoute } from '@react-navigation/native'
import { Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { isPro } from './connect'
import { Icon, type IconName } from './Icon'
import { K, SHADOW } from './look'
import { FOCUS } from './ui'

export interface Tab {
  screen: string
  label: string
  icon: IconName
}

/** The main pages, `Home` first. On a computer they are in the menu at the top of the website. */
export function TabBar({ label, tabs }: { label: string; tabs: Tab[] }) {
  const navigation = useNavigation()
  const current = useRoute().name
  const { bottom } = useSafeAreaInsets()

  // Home stays underneath the others, so that going back always leads there.
  function open(screen: string) {
    if (screen === current) return
    if (screen === 'Home') navigation.dispatch(StackActions.popTo('Home'))
    else if (current === 'Home') navigation.dispatch(StackActions.push(screen))
    else navigation.dispatch(StackActions.replace(screen))
  }

  return (
    <View
      role="navigation"
      aria-label={label}
      className="flex-row rounded-t-[26px] bg-white px-3.5 pt-2.5 web:md:hidden"
      style={{ paddingBottom: Math.max(bottom, 12), ...SHADOW }}
    >
      {tabs.map((tab) => {
        const on = tab.screen === current
        const color = on ? (isPro() ? K.ink : K.brand) : K.muted
        return (
          <Pressable
            key={tab.screen}
            role="link"
            aria-current={on ? 'page' : undefined}
            aria-label={tab.label}
            onPress={() => open(tab.screen)}
            className={`min-h-[56px] flex-1 items-center justify-center gap-1 rounded-2xl ${FOCUS}`}
          >
            <View
              className={`h-[34px] w-[62px] items-center justify-center rounded-full ${on ? (isPro() ? 'bg-sun' : 'bg-sky') : ''}`}
            >
              <Icon name={tab.icon} size={23} color={color} />
            </View>
            <Text className={`text-[13px] ${on ? 'font-bold' : 'font-semibold'}`} style={{ color }}>
              {tab.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
