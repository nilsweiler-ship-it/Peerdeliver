import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { colors, spacing, typography } from '../../theme';

type Endpoint = string | { label: string; sub?: string };

interface RouteLineProps {
  from: Endpoint;
  to: Endpoint;
  /** vertical = stacked addresses (cards); horizontal = compact inline row. */
  variant?: 'vertical' | 'horizontal';
  /** Render light-on-dark for spruce surfaces. */
  onDark?: boolean;
  style?: ViewStyle;
  /** Pixel height of the vertical dashed connector. */
  gap?: number;
}

const ORIGIN = colors.primaryLight; // moss filled dot
const DEST = colors.destination; // terracotta hollow ring

// A full address ("Zürich HB, Bahnhofplatz, 8001 Zürich") in one truncated
// line ended up as "Zürich HB, Bahnhofpl…" everywhere. Split it instead: the
// place in bold, the rest underneath.
function label(e: Endpoint): string {
  if (typeof e !== 'string') return e.label;
  const i = e.indexOf(',');
  return i > 0 ? e.slice(0, i).trim() : e;
}
function sub(e: Endpoint): string | undefined {
  if (typeof e !== 'string') return e.sub;
  const i = e.indexOf(',');
  return i > 0 ? e.slice(i + 1).trim() : undefined;
}
/** Town of an address: what follows the four-digit postcode. */
function town(e: Endpoint): string | undefined {
  const full = typeof e === 'string' ? e : `${e.label}, ${e.sub ?? ''}`;
  const m = full.match(/\b\d{4}\s+([^,]+)/);
  return m ? m[1].trim() : undefined;
}
/**
 * One-line form for the compact row: the towns ("Zürich → Winterthur"), which
 * fit and are what people scan for; the place names when both are in the
 * same town.
 */
function compact(from: Endpoint, to: Endpoint): [string, string] {
  const a = town(from);
  const b = town(to);
  if (a && b && a !== b) return [a, b];
  return [label(from), label(to)];
}

/** The signature route motif: moss origin dot → dashed line → terracotta destination ring. */
export function RouteLine({
  from,
  to,
  variant = 'vertical',
  onDark = false,
  style,
  gap = 22,
}: RouteLineProps) {
  const dash = onDark ? 'rgba(255,255,255,0.35)' : colors.routeDash;
  const textColor = onDark ? colors.textInverse : colors.text;
  const subColor = onDark ? 'rgba(255,255,255,0.6)' : colors.textSecondary;

  if (variant === 'horizontal') {
    const [fromShort, toShort] = compact(from, to);
    return (
      <View style={[styles.hRow, style]}>
        <View style={[styles.dotFill, { backgroundColor: ORIGIN }]} />
        <View style={styles.hText}>
          <Text style={[styles.hLabel, { color: textColor }]} numberOfLines={1}>
            {fromShort}
          </Text>
        </View>
        <Svg width={28} height={8} style={styles.hDash}>
          <Line x1={0} y1={4} x2={28} y2={4} stroke={dash} strokeWidth={2} strokeDasharray="3 3" strokeLinecap="round" />
        </Svg>
        <View style={styles.hText}>
          <Text style={[styles.hLabel, { color: textColor, textAlign: 'right' }]} numberOfLines={1}>
            {toShort}
          </Text>
        </View>
        <View style={[styles.dotRing, { borderColor: DEST }]} />
      </View>
    );
  }

  return (
    <View style={[styles.vWrap, style]}>
      <View style={styles.vRail}>
        <View style={[styles.dotFill, { backgroundColor: ORIGIN }]} />
        <Svg width={2} height={gap} style={styles.vDash}>
          <Line x1={1} y1={0} x2={1} y2={gap} stroke={dash} strokeWidth={2} strokeDasharray="3 4" strokeLinecap="round" />
        </Svg>
        <View style={[styles.dotRing, { borderColor: DEST }]} />
      </View>
      <View style={styles.vText}>
        <View style={{ height: gap + 12, justifyContent: 'flex-start' }}>
          <Text style={[styles.vLabel, { color: textColor }]} numberOfLines={1}>
            {label(from)}
          </Text>
          {!!sub(from) && <Text style={[styles.vSub, { color: subColor }]} numberOfLines={1}>{sub(from)}</Text>}
        </View>
        <View>
          <Text style={[styles.vLabel, { color: textColor }]} numberOfLines={1}>
            {label(to)}
          </Text>
          {!!sub(to) && <Text style={[styles.vSub, { color: subColor }]} numberOfLines={1}>{sub(to)}</Text>}
        </View>
      </View>
    </View>
  );
}

const dotSize = 11;

const styles = StyleSheet.create({
  dotFill: {
    width: dotSize,
    height: dotSize,
    borderRadius: dotSize / 2,
  },
  dotRing: {
    width: dotSize,
    height: dotSize,
    borderRadius: dotSize / 2,
    borderWidth: 2.5,
    backgroundColor: 'transparent',
  },
  // vertical
  vWrap: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  vRail: {
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  vDash: {
    marginVertical: spacing.xxs,
  },
  vText: {
    flex: 1,
  },
  vLabel: {
    ...typography.bodyStrong,
  } as TextStyle,
  vSub: {
    ...typography.caption,
    marginTop: 1,
  } as TextStyle,
  // horizontal
  hRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hText: {
    flexShrink: 1,
    marginHorizontal: spacing.xs,
  },
  hLabel: {
    ...typography.bodyStrong,
  } as TextStyle,
  hDash: {
    marginHorizontal: spacing.xs,
  },
});
