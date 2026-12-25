import type { ExpoConfig } from 'expo/config'
import brand from '../../packages/core/src/brand.json'
import project from './expo-project.json'

const config: ExpoConfig = {
  name: brand.name,
  slug: brand.slug,
  scheme: brand.scheme,
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // The stores never let these identifiers change once the app is out.
  ios: {
    bundleIdentifier: 'ca.ezevo.app',
    config: { usesNonExemptEncryption: false },
  },
  android: { package: 'ca.ezevo.app' },
  web: { bundler: 'metro', favicon: './assets/favicon.png' },
  // The path this app has on the website, when it is not at the top of it.
  experiments: { baseUrl: process.env.WEB_PATH },
  // Phone notifications start working once this app has an Expo project.
  extra: { eas: { projectId: project.id || undefined } },
  plugins: [
    'expo-font',
    'expo-localization',
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-notifications',
    // Google Maps on Android needs a key. iPhones use Apple Maps, which needs none.
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_KEY }],
    [
      'expo-image-picker',
      { photosPermission: 'Add photos of the home so the cleaner knows what to expect.', microphonePermission: false },
    ],
  ],
}

export default config
