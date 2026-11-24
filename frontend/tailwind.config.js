/** @type {import('tailwindcss').Config} */
export default {
  // Nessun reset globale: Tailwind convive con styles.css esistente.
  corePlugins: {
    preflight: false,
  },
  // Prefisso "tw-" per evitare qualunque collisione con classi CSS esistenti.
  prefix: 'tw-',
  content: [
    './index.html',
    './src/pages/*.tsx',
    './src/components/**/*.tsx',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          // Palette centrale: deve restare allineata a styles.css (:root --brand-*)
          50: '#eef6f8', 100: '#e8f4f7', 200: '#c3e2e9', 300: '#8ed2d9',
          500: '#3d899b', 600: '#237687', 700: '#176780', 800: '#12566c',
          DEFAULT: '#176780',
          dark: '#12566c',
          light: '#3d899b',
        },
      },
      fontFamily: {
        sans: ['DM Sans', 'Manrope', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
