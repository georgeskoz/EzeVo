import { APP_NAME } from '@marketplace/core'
import { Image, Text, View } from 'react-native'

/** The logo with the app's name, and "Pro" beside it in the cleaner app. */
export function Logo({ pro }: { pro?: boolean }) {
  return (
    <View className="flex-row items-center gap-2.5">
      <Image
        accessible={false}
        alt=""
        // The website's menu needs the room on the narrowest phones.
        className="web:max-[359px]:hidden"
        source={pro ? require('../assets/logo-pro.png') : require('../assets/logo.png')}
        style={{ width: 36, height: 36 }}
      />
      <Text className={`font-display text-2xl ${pro ? 'text-ink' : 'text-brand'}`}>{APP_NAME}</Text>
      {pro && (
        <View className="rounded-md bg-ink px-2 py-0.5">
          <Text className="font-display text-sm text-sun">Pro</Text>
        </View>
      )}
    </View>
  )
}
