import type { ExpoConfig } from 'expo/config'
import brand from '../../packages/core/src/brand.json'
import project from './expo-project.json'

const NOT_USED = `${brand.name} does not use this.`

const config: ExpoConfig = {
  name: brand.name,
  slug: brand.slug,
  scheme: brand.scheme,
  version: '1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // The stores never let these identifiers change once the app is out.
  ios: {
    bundleIdentifier: 'ca.ezevo.app',
    config: { usesNonExemptEncryption: false },
    // Buttons that belong to the phone, such as in the photo picker, follow its language too.
    infoPlist: { CFBundleAllowMixedLocalizations: true },
  },
  // What the phone itself asks, in French. The English words are in the plugins below.
  locales: { en: './locales/en.json', fr: './locales/fr.json' },
  android: {
    package: 'ca.ezevo.app',
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
      backgroundColor: '#1F4BD8',
    },
  },
  web: { bundler: 'metro', favicon: './assets/favicon.png' },
  // The path this app has on the website, when it is not at the top of it.
  experiments: { baseUrl: process.env.WEB_PATH },
  // Phone notifications start working once this app has an Expo project.
  extra: { eas: { projectId: project.id || undefined } },
  plugins: [
    'expo-font',
    'expo-localization',
    // Apple wants words for these too, because the code we build on could ask. We never do.
    ['expo-secure-store', { faceIDPermission: NOT_USED }],
    ['expo-notifications', { icon: './assets/android-icon-monochrome.png', color: '#1F4BD8' }],
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 160, backgroundColor: '#1F4BD8' },
    ],
    // Google Maps on Android needs a key. iPhones use Apple Maps, which needs none.
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_KEY }],
    [
      'expo-image-picker',
      {
        photosPermission: 'Add photos of the home so the cleaner knows what to expect.',
        cameraPermission: 'Take photos of the home so the cleaner knows what to expect.',
        microphonePermission: NOT_USED,
      },
    ],
  ],
}

export default config
