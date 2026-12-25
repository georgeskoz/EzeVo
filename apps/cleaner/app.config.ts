import type { ExpoConfig } from 'expo/config'
import brand from '../../packages/core/src/brand.json'
import project from './expo-project.json'

const config: ExpoConfig = {
  name: `${brand.name} Pro`,
  slug: `${brand.slug}-pro`,
  scheme: `${brand.scheme}pro`,
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // The stores never let these identifiers change once the app is out.
  ios: {
    bundleIdentifier: 'ca.ezevo.pro',
    config: { usesNonExemptEncryption: false },
  },
  android: { package: 'ca.ezevo.pro' },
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
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Shown to the customer while you are on the way, only when you turn it on.',
      },
    ],
    [
      'expo-image-picker',
      { photosPermission: 'Add your documents and photos of finished work.', microphonePermission: false },
    ],
  ],
}

export default config
