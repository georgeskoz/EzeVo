/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}', '../../packages/mobile/src/**/*.{ts,tsx}'],
  presets: [require('../../packages/mobile/tailwind-preset.cjs')],
  theme: {
    extend: {
      colors: {
        // Blue buttons, and blue for what is chosen.
        main: { DEFAULT: '#1F4BD8', dark: '#1638AD' },
        onmain: '#FFFFFF',
        pick: '#1F4BD8',
        onpick: '#FFFFFF',
        onsky: '#1638AD',
      },
    },
  },
}
