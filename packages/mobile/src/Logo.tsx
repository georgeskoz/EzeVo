import { APP_NAME } from '@marketplace/core'
import { Text, View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { isPro } from './connect'
import { K } from './look'
import { useOnDark } from './ui'

/** The logo with the app's name, and "Pro" beside it in the cleaner app. */
export function Logo() {
  const pro = isPro()
  const onDark = useOnDark()
  const back = pro ? (onDark ? '#24375A' : K.ink) : onDark ? K.deep : K.brand
  return (
    <View className="flex-row items-center gap-2.5">
      {/* The website's menu needs the room on the narrowest phones. */}
      <View aria-hidden className="web:max-[359px]:hidden">
        <Svg width={38} height={38} viewBox="0 0 100 100">
          <Rect width={100} height={100} rx={22.5} fill={back} />
          <Path
            d="M77 45L50 22L27 41.5V77H73"
            fill="none"
            stroke={pro ? K.sun : K.white}
            strokeWidth={11}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M45 59.5H63"
            fill="none"
            stroke={pro ? K.white : K.sun}
            strokeWidth={11}
            strokeLinecap="round"
          />
        </Svg>
      </View>
      <Text
        className={`font-name text-[23px] tracking-[-0.4px] ${onDark ? 'text-white' : pro ? 'text-ink' : 'text-brand'}`}
      >
        {APP_NAME}
      </Text>
      {pro && (
        <View className="rounded-lg bg-sun px-2 py-[3px]">
          <Text className="font-name text-[13px] text-ink">Pro</Text>
        </View>
      )}
    </View>
  )
}
