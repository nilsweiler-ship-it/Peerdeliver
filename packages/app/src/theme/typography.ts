import { TextStyle } from 'react-native';

/**
 * Three families, each with one job.
 *
 *  - Bricolage Grotesque: headings only. The brand's voice, where it is big
 *    enough for its quirks to read as character rather than noise.
 *  - IBM Plex Sans: everything people read: body text, labels, buttons,
 *    prices, statuses. A neutral, open face with clear 1/l/I and wide
 *    apertures, so it holds up at small sizes, on cheap phones in sunlight,
 *    and for readers whose first language is not German.
 *  - IBM Plex Mono: only the six-digit handover codes, where every digit
 *    must be unambiguous.
 *
 * Bricolage carried body text for a while; at 12-14pt its personality cost
 * legibility, which the note here predicted. Mono did statuses, ratings and
 * distances; uppercase mono at 10pt was the hardest text in the app to read.
 *
 * Sizes are a notch larger than before (body 17, smallest text 13) because
 * many users are older, and they still scale with the phone's text-size
 * setting.
 */
export const fonts = {
  display: 'BricolageGrotesque_700Bold',
  displaySemi: 'BricolageGrotesque_600SemiBold',
  body: 'IBMPlexSans_400Regular',
  bodyMedium: 'IBMPlexSans_500Medium',
  bodySemi: 'IBMPlexSans_600SemiBold',
  bodyBold: 'IBMPlexSans_700Bold',
  mono: 'IBMPlexMono_500Medium',
  monoBold: 'IBMPlexMono_700Bold',
} as const;

export const typography: Record<string, TextStyle> = {
  // ── Headings · Bricolage ──────────────────────────────
  display:  { fontFamily: fonts.display, fontSize: 34, lineHeight: 39, letterSpacing: -0.5 },
  h1:       { fontFamily: fonts.display, fontSize: 28, lineHeight: 33, letterSpacing: -0.4 },
  h2:       { fontFamily: fonts.display, fontSize: 23, lineHeight: 28, letterSpacing: -0.2 },
  h3:       { fontFamily: fonts.displaySemi, fontSize: 19, lineHeight: 25 },

  // ── Reading text · Plex Sans ───────────────────────────
  body:        { fontFamily: fonts.body, fontSize: 17, lineHeight: 25 },
  bodyStrong:  { fontFamily: fonts.bodySemi, fontSize: 17, lineHeight: 24 },
  bodySmall:   { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  caption:     { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  button:      { fontFamily: fonts.bodySemi, fontSize: 17, lineHeight: 22 },

  // ── Figures · Plex Sans with lining, tabular digits ─────
  figure:     { fontFamily: fonts.bodySemi, fontSize: 20, lineHeight: 25, fontVariant: ['tabular-nums'] },
  figureLg:   { fontFamily: fonts.bodySemi, fontSize: 40, lineHeight: 46, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  // ── Codes · the one place for mono ──────────────────────
  code:       { fontFamily: fonts.monoBold, fontSize: 24, lineHeight: 29, letterSpacing: 4 },
  // Small label above a value or on a status pill. Was 10pt uppercase mono.
  overline:   { fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 17, letterSpacing: 0.2 },
} as const;
