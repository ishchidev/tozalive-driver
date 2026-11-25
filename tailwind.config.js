const palette = require('./src/theme/palette.json');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  // Rejim `dark:` klassi bilan emas, CSS o'zgaruvchilar bilan almashadi. 'media'
  // bo'lsa css-interop veb'da xato tashlaydi.
  darkMode: 'class',
  theme: {
    extend: {
      // Ranglar palette.json dan: klass CSS o'zgaruvchini o'qiydi, qiymati esa
      // yorug'/qorong'i rejimga qarab ildizda beriladi (theme/tokens.ts THEME_VARS).
      colors: Object.fromEntries(
        Object.keys(palette.light).map((name) => [name, `rgb(var(--c-${name}) / <alpha-value>)`]),
      ),
      fontFamily: {
        // Montserrat (expo-google-fonts) — Android custom font'da font-weight
        // sintez qilinmaydi, shuning uchun har vazn alohida oila.
        m500: ['Montserrat_500Medium'],
        m600: ['Montserrat_600SemiBold'],
        m700: ['Montserrat_700Bold'],
        m800: ['Montserrat_800ExtraBold'],
      },
      borderRadius: {
        card: '22px',
        field: '14px',
        pill: '999px',
        dlg: '22px',
        dmd: '16px',
        dsm: '12px',
      },
    },
  },
  plugins: [],
};
