// Identidad visual de ParkeaYa, tomada de Huamanga:
//  - Añil de los balcones coloniales (superficies oscuras y texto de marca)
//  - Carmín de la cochinilla ayacuchana (acciones principales)
//  - Amarillo de la flor de retama (resaltados y el punto del logo)
//  - Blanco de la piedra de Huamanga (fondo)
export const C = {
  anil: '#1C2470',
  anilDeep: '#141A55',
  anilSoft: '#E7E9F6',
  carmin: '#C8235F',
  carminPressed: '#A81B4F',
  carminSoft: '#FBE8EF',
  retama: '#F4B400',
  retamaSoft: '#FFF3CC',
  piedra: '#F1F2F6',
  surface: '#FFFFFF',
  ink: '#161A33',
  muted: '#5E6378',
  faint: '#9096A8',
  line: '#E2E4EC',
  libre: '#128A5C',
  libreSoft: '#E1F3EA',
  lleno: '#8D93A5',
  danger: '#B42318',
  dangerSoft: '#FDECEC',
  overlay: 'rgba(22,26,51,0.45)',
} as const;

export const F = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  displayMedium: 'BricolageGrotesque_600SemiBold',
  body: 'Figtree_400Regular',
  bodyMedium: 'Figtree_500Medium',
  bodySemi: 'Figtree_600SemiBold',
  bodyBold: 'Figtree_700Bold',
} as const;

/** Escala tipográfica (aprox. 1.2) */
export const T = {
  hero: { fontFamily: F.displayHeavy, fontSize: 32, lineHeight: 36, letterSpacing: -0.8, color: C.ink },
  h1: { fontFamily: F.display, fontSize: 26, lineHeight: 31, letterSpacing: -0.5, color: C.ink },
  h2: { fontFamily: F.display, fontSize: 21, lineHeight: 26, letterSpacing: -0.3, color: C.ink },
  h3: { fontFamily: F.displayMedium, fontSize: 17, lineHeight: 22, letterSpacing: -0.1, color: C.ink },
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink },
  bodyStrong: { fontFamily: F.bodySemi, fontSize: 15, lineHeight: 22, color: C.ink },
  small: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted },
  smallStrong: { fontFamily: F.bodySemi, fontSize: 13, lineHeight: 18, color: C.ink },
  caption: { fontFamily: F.bodyMedium, fontSize: 12, lineHeight: 16, color: C.muted },
} as const;

export const R = { tile: 12, control: 14, card: 18, sheet: 24, pill: 999 } as const;
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
