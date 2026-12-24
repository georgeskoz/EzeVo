/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}', '../../packages/mobile/src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset'), require('../../packages/core/tailwind-preset.cjs')],
  theme: {
    extend: {
      // React Native has no synthetic weights, so every weight is its own family.
      fontFamily: {
        body: ['Inter_400Regular'],
        medium: ['Inter_500Medium'],
        semibold: ['Inter_600SemiBold'],
        bold: ['Inter_700Bold'],
        title: ['SpaceGrotesk_600SemiBold'],
        display: ['SpaceGrotesk_700Bold'],
      },
    },
  },
}
