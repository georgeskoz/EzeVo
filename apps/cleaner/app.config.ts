import type { ExpoConfig } from 'expo/config'
import brand from '../../packages/core/src/brand.json'

const config: ExpoConfig = {
  name: `${brand.name} Pro`,
  slug: `${brand.slug}-pro`,
  scheme: `${brand.scheme}pro`,
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // Set ios.bundleIdentifier and android.package once the name is final: stores never let them change.
  web: { bundler: 'metro', favicon: './assets/favicon.png' },
  // The path this app has on the website, when it is not at the top of it.
  experiments: { baseUrl: process.env.WEB_PATH },
  // Phone notifications start working once this app has an Expo project.
  extra: { eas: { projectId: process.env.CLEANER_EAS_PROJECT_ID } },
  plugins: [
    'expo-font',
    'expo-localization',
    'expo-secure-store',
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
      { photosPermission: 'Add your documents and photos of finished work.' },
    ],
  ],
}

export default config
