import type { ExpoConfig } from 'expo/config'
import brand from '../../packages/core/src/brand.json'

const config: ExpoConfig = {
  name: brand.name,
  slug: brand.slug,
  scheme: brand.scheme,
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // Set ios.bundleIdentifier and android.package once the name is final: stores never let them change.
  web: { bundler: 'metro', favicon: './assets/favicon.png' },
  // Phone notifications start working once this app has an Expo project.
  extra: { eas: { projectId: process.env.CUSTOMER_EAS_PROJECT_ID } },
  plugins: [
    'expo-font',
    'expo-localization',
    'expo-secure-store',
    'expo-notifications',
    // Google Maps on Android needs a key. iPhones use Apple Maps, which needs none.
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_KEY }],
    [
      'expo-image-picker',
      { photosPermission: 'Add photos of the home so the cleaner knows what to expect.' },
    ],
  ],
}

export default config
