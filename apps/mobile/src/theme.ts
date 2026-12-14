/**
 * Participant design tokens.
 * Keep visual decisions here so a future brand palette change does not require
 * editing screen or component styles. Legacy semantic names below remain as
 * aliases while screens migrate to the terminal-oriented vocabulary.
 */
export const palette = {
  canvas: '#F2F5F8',
  surface: '#FFFFFF',
  surfaceRaised: '#F8FAFC',
  ink: '#17283D',
  inkMuted: '#5D6D80',
  inkSubtle: '#78879A',
  line: '#DCE4EC',
  lineStrong: '#C7D2DE',
  accent: '#2867A8',
  accentStrong: '#183955',
  accentSoft: '#E9F0F7',
  accentSoftStrong: '#D8E5F2',
  highlight: '#D1A34D',
  highlightSoft: '#F8F0DE',
  positive: '#287154',
  positiveSoft: '#E8F3ED',
  warning: '#826522',
  warningSoft: '#F8F0DE',
  roleInvestor: '#8B6B2E',
  roleInvestorSoft: '#F5EFDF',
  roleProfessional: '#665B91',
  roleProfessionalSoft: '#F0EEF8',
  negative: '#B44242',
  negativeSoft: '#F9EAEA',
  whiteMuted: 'rgba(255,255,255,0.72)',
  whiteBorder: 'rgba(255,255,255,0.19)',
  scrim: 'rgba(16,31,46,0.4)',
  white: '#FFFFFF',
  transparent: 'transparent',
} as const;

export const typography = {
  caption: 12,
  body: 15,
  bodyLarge: 17,
  title: 21,
  heading: 26,
  display: 32,
} as const;

export const spacing = {
  xsmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  xlarge: 24,
  xxlarge: 32,
} as const;

export const colors = {
  ...palette,
  // Compatibility aliases used by existing screens and business components.
  cream: palette.canvas,
  paper: palette.surface,
  evergreen: palette.accent,
  evergreenDark: palette.accentStrong,
  mint: palette.accentSoft,
  gold: palette.highlight,
  border: palette.line,
  danger: palette.negative,
  dangerSoft: palette.negativeSoft,
  success: palette.positive,
  successSoft: palette.positiveSoft,
} as const;

export const radius = {
  small: 9,
  medium: 14,
  large: 20,
  pill: 999,
} as const;
