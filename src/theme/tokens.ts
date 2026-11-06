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
  dark: '#06291E',
  darkSoft: '#0E3D2E',
  brand: '#046854',
  brandPress: '#03523F',
  accent: '#C6F135',
  accentSoft: '#E1F2EA',
  accentInk: '#03523F',
  ink: '#0B1A14',
  ink2: '#43534C',
  ink3: '#6B7A73',
  line: '#D5DFD9',
  bg: '#EBF0ED',
  surface: '#FFFFFF',
  warn: '#B45F06',
  warnSoft: '#FCEBD2',
  warnInk: '#8A4A05',
  danger: '#C62828',
  dangerSoft: '#FBE4E2',
  dangerInk: '#A01E1E',
  info: '#1D5FD1',
  infoSoft: '#E3ECFC',
  infoInk: '#174BA8',
  white: '#FFFFFF',
} as const;

/** Karta/panel soyasi (maketdagi --shadow-sm / --shadow). */
export const drvShadow = {
  sm: {
    shadowColor: '#06291E',
    shadowOpacity: 0.07,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  md: {
    shadowColor: '#06291E',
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
