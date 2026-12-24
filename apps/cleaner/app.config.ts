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
  plugins: [
    'expo-font',
    'expo-localization',
    'expo-secure-store',
    [
      'expo-image-picker',
      { photosPermission: 'Add your documents and photos of finished work.' },
    ],
  ],
}

export default config
