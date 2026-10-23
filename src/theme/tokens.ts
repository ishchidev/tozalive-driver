// Raw color tokens for inline styles (react-native-maps polylines, markers,
// shadows) where NativeWind classNames can't reach. Mirrors tailwind.config.js.
export const colors = {
  primary: '#0B7A3B',
  primaryDeep: '#075C2C',
  primarySoft: '#E4F4EA',
  record: '#E4442A',
  recordSoft: '#FCE7E2',
  canvas: '#F5F7F5',
  card: '#FFFFFF',
  line: '#E4E9E4',
  ink: '#12211A',
  body: '#3C4A43',
  muted: '#6A7A71',
  amber: '#C77A18',
  sky: '#2E6CA6',
  white: '#FFFFFF',
} as const;

/** HAYDOVCHI dizayn tizimi — tailwind.config.js dagi driver tokenlari bilan
 *  bir xil (inline style / ikonka ranglari uchun). */
export const drv = {
  dark: '#072E1B',
  brand: '#0F7A3C',
  brandPress: '#0B6531',
  accent: '#6FBF3F',
  accentSoft: '#E9F6E0',
  accentInk: '#2C6B15',
  ink: '#0E1A13',
  ink2: '#5C6B62',
  ink3: '#8A968E',
  line: '#E6EBE7',
  bg: '#EEF2EE',
  surface: '#FFFFFF',
  warn: '#E0930F',
  warnSoft: '#FBF0DC',
  warnInk: '#96610A',
  danger: '#DE3B3B',
  dangerSoft: '#FBE7E7',
  dangerInk: '#B02A2A',
  info: '#2F6FED',
  infoSoft: '#E6EEFD',
  infoInk: '#1F52C0',
  white: '#FFFFFF',
} as const;

/** Karta/panel soyasi (maketdagi --shadow-sm / --shadow). */
export const drvShadow = {
  sm: {
    shadowColor: '#072E1B',
    shadowOpacity: 0.07,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  md: {
    shadowColor: '#072E1B',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

// Fallback map center (Yoshlik MFY, Sherobod) used ONLY when the backend has no
// polygon centroid for the selected mahalla. NOT baked into any logic — the app
// always prefers the mahalla's real center from the backend.
export const DEFAULT_CENTER = {
  latitude: 37.6747652,
  longitude: 67.0059649,
} as const;
