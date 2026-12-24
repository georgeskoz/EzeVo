import preset from '../../packages/core/tailwind-preset.cjs'

/** @type {import('tailwindcss').Config} */
export default {
  presets: [preset],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Arial', 'sans-serif'],
        title: ['"Space Grotesk Variable"', 'Arial', 'sans-serif'],
      },
    },
  },
}
