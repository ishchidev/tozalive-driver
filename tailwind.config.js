/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  // Ilova faqat yorug' rejimda (app.json). 'media' bo'lsa css-interop veb'da xato tashlaydi.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // TOZALIVE eco-green identity — field app, sunlight-readable.
        primary: '#0B7A3B',
        primaryDeep: '#075C2C',
        primaryFill: '#0B7A3B',
        primarySoft: '#E4F4EA',
        // Recording / live state (warm, unmistakable outdoors).
        record: '#E4442A',
        recordSoft: '#FCE7E2',
        // Surfaces & lines (light, high-contrast).
        canvas: '#F5F7F5',
        card: '#FFFFFF',
        line: '#E4E9E4',
        // Text.
        ink: '#12211A',
        body: '#3C4A43',
        muted: '#6A7A71',
        // Accents.
        amber: '#C77A18',
        sky: '#2E6CA6',
        // ── HAYDOVCHI dizayn tizimi (TOZALIVE Haydovchi maketi) ──────────────
        // Faqat driver/* + login/register ekranlarida. Mapper tokenlariga tegmaydi.
        dark: '#06291E',
        brand: '#046854',
        brandPress: '#03523F',
        accent: '#C6F135',
        accentSoft: '#E1F2EA',
        ink2: '#43534C',
        ink3: '#6B7A73',
        dline: '#D5DFD9',
        dbg: '#EBF0ED',
        warn: '#B45F06',
        warnSoft: '#FCEBD2',
        danger: '#C62828',
        dangerSoft: '#FBE4E2',
        info: '#1D5FD1',
        infoSoft: '#E3ECFC',
      },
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
