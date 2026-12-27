/** The look of both apps. Each adds its own `main` and `pick` colours. */
module.exports = {
  presets: [require('nativewind/preset'), require('../core/tailwind-preset.cjs')],
  theme: {
    extend: {
      colors: {
        line: '#E1E7F1',
        edge: '#C9D3E3',
        field: '#7C8BA1',
        ground: '#F3F6FC',
        brand: { DEFAULT: '#1F4BD8', dark: '#1638AD', soft: '#E6EDFF' },
        sky: { DEFAULT: '#E6EDFF', deep: '#C9D8FF' },
        sun: { DEFAULT: '#FFD24A', soft: '#FFF3CC' },
        mint: '#D9F2E5',
        leaf: '#125C40',
        coral: '#FFE5DE',
        /** Express: a visit today. */
        express: '#FF9A70',
        quiet: '#DDE4EF',
      },
      // React Native has no synthetic weights, so every weight is its own family.
      fontFamily: {
        body: ['Figtree_400Regular'],
        medium: ['Figtree_500Medium'],
        semibold: ['Figtree_600SemiBold'],
        bold: ['Figtree_700Bold'],
        title: ['BricolageGrotesque_700Bold'],
        name: ['SpaceGrotesk_700Bold'],
      },
    },
  },
}
