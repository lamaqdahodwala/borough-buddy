export const palette = {
  cream50: '#FBF7F0',
  cream100: '#F5EFE4',
  stone200: '#E7DFD2',
  stone300: '#D6CBBA',
  stone500: '#8C8173',
  stone700: '#544B40',
  stone900: '#2B251F',
  teal50: '#E6F1EF',
  teal500: '#2F7D73',
  teal700: '#1F5C54',
  terracotta50: '#FBEBE3',
  terracotta500: '#C8643B',
  terracotta700: '#9A4826',
  sage50: '#EAF3E6',
  sage700: '#3F6B36',
  amber50: '#FCF3DC',
  amber700: '#8A6312',
  red50: '#FBE9E7',
  red700: '#A3352A',
  white: '#FFFFFF',
} as const;

export const colors = {
  background: palette.cream50,
  surface: palette.white,
  surfaceMuted: palette.cream100,
  border: palette.stone200,
  borderStrong: palette.stone300,
  text: palette.stone900,
  textMuted: palette.stone700,
  textSubtle: palette.stone500,
  textOnPrimary: palette.white,
  primary: palette.teal500,
  primaryPressed: palette.teal700,
  primarySoft: palette.teal50,
  accent: palette.terracotta500,
  accentPressed: palette.terracotta700,
  accentSoft: palette.terracotta50,
  success: palette.sage700,
  successSoft: palette.sage50,
  warning: palette.amber700,
  warningSoft: palette.amber50,
  danger: palette.red700,
  dangerSoft: palette.red50,
  focus: palette.teal700,
  /** Dimmed backdrop behind modals. */
  scrim: 'rgba(43, 37, 31, 0.45)',
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  caption: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
} as const;

export const shadows = {
  card: {
    shadowColor: palette.stone900,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
} as const;

export const touchTarget = 44;

export const theme = { colors, spacing, radii, typography, shadows, touchTarget } as const;
export type Theme = typeof theme;
