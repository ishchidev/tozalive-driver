/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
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
        dark: '#072E1B',
        brand: '#0F7A3C',
        brandPress: '#0B6531',
        accent: '#6FBF3F',
        accentSoft: '#E9F6E0',
        ink2: '#5C6B62',
        ink3: '#8A968E',
        dline: '#E6EBE7',
        dbg: '#EEF2EE',
        warn: '#E0930F',
        warnSoft: '#FBF0DC',
        danger: '#DE3B3B',
        dangerSoft: '#FBE7E7',
        info: '#2F6FED',
        infoSoft: '#E6EEFD',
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
        dlg: '20px',
        dmd: '14px',
        dsm: '10px',
      },
    },
  },
  plugins: [],
};
