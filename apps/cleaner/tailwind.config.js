/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}', '../../packages/mobile/src/**/*.{ts,tsx}'],
  presets: [require('../../packages/mobile/tailwind-preset.cjs')],
  theme: {
    extend: {
      colors: {
        // Yellow buttons, and dark for what is chosen.
        main: { DEFAULT: '#FFD24A', dark: '#F5C22B' },
        onmain: '#13233B',
        pick: '#13233B',
        onpick: '#FFD24A',
        onsky: '#13233B',
      },
    },
  },
}
