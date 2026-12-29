import type { ExpoConfig } from 'expo/config'
import brand from '../../packages/core/src/brand.json'
import project from './expo-project.json'

const LOCATION =
  'Shown to the customer while you are on the way to a job, only when you turn it on for that job.'
const NOT_USED = `${brand.name} does not use this.`

const config: ExpoConfig = {
  name: `${brand.name} Pro`,
  slug: `${brand.slug}-pro`,
  scheme: `${brand.scheme}pro`,
  version: '1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // The stores never let these identifiers change once the app is out.
  ios: {
    bundleIdentifier: 'ca.ezevo.pro',
    config: { usesNonExemptEncryption: false },
    // Buttons that belong to the phone, such as in the photo picker, follow its language too.
    infoPlist: { CFBundleAllowMixedLocalizations: true },
  },
  // What the phone itself asks, in French. The English words are in the plugins below.
  locales: { en: './locales/en.json', fr: './locales/fr.json' },
  android: {
    package: 'ca.ezevo.pro',
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
      backgroundColor: '#13233B',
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
    ['expo-notifications', { icon: './assets/android-icon-monochrome.png', color: '#13233B' }],
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 160, backgroundColor: '#13233B' },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission: LOCATION,
        locationAlwaysPermission: LOCATION,
        locationAlwaysAndWhenInUsePermission: LOCATION,
        motionUsagePermission: NOT_USED,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'Add your documents and photos of finished work.',
        cameraPermission: 'Take your selfie and photos of your documents and finished work.',
        microphonePermission: NOT_USED,
      },
    ],
  ],
}

export default config
