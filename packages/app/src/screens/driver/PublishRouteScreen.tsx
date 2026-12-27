import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../../utils/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Button, Input, Card, AddressAutocomplete } from '../../components/ui';
import type { AddressSelection } from '../../components/ui';
import { BackChip, RouteLine, SegmentedControl, DayPicker } from '../../components/brand';
import { useCreateRoute, useUpdateRoute } from '../../queries/route';
import { colors, spacing, typography, borderRadius } from '../../theme';
import type { PackageSize, RouteType, DayOfWeek, CreateRouteInput, DriverRoute } from '@peerdeliver/shared';
import { showApiError } from '../../utils/apiError';
import { ensureCodeRule } from '../../utils/codeRule';

const SIZES: { key: PackageSize; label: string }[] = [
  // Translation keys (they showed "Small"/"Medium" in every language).
  { key: 'S', label: 'ui.sizeS' },
  { key: 'M', label: 'ui.sizeM' },
  { key: 'L', label: 'ui.sizeL' },
  // Declaring XL is what makes a driver eligible for the best-paid jobs: the
  // items Post refuses, where the sender's alternative costs CHF 100+.
  { key: 'XL', label: 'ui.sizeXL' },
];

// DayPicker uses lowercase keys; the API/state stays uppercase DayOfWeek.
const DAY_ORDER: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const toLower = (days: DayOfWeek[]) => days.map((d) => d.toLowerCase());
const toUpper = (days: string[]) =>
  DAY_ORDER.filter((d) => days.includes(d.toLowerCase()));

// A one-off trip can be up to four weeks ahead (it used to be always tomorrow).
const DAYS_AHEAD = 28;

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

const HOURS = Array.from({ length: 24 }, (_, i) => {
  const h = i.toString().padStart(2, '0');
  return { value: i, label: `${h}:00` };
});


export function PublishRouteScreen({ navigation, route: navRoute }: any) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const createRoute = useCreateRoute();
  const updateRoute = useUpdateRoute();

  // Opened from "Bearbeiten" on one of the driver's routes: the same form,
  // filled in, saving over that route instead of publishing a new one.
  const editing: DriverRoute | undefined = navRoute?.params?.route;

  const [origin, setOrigin] = useState<AddressSelection | null>(
    editing ? { label: editing.originAddress, point: editing.originPoint } : null,
  );
  const [destination, setDestination] = useState<AddressSelection | null>(
    editing ? { label: editing.destinationAddress, point: editing.destinationPoint } : null,
  );
  const [routeType, setRouteType] = useState<RouteType>(editing?.routeType ?? 'one_time');
  const [recurringDays, setRecurringDays] = useState<DayOfWeek[]>(
    (editing?.recurringDays as DayOfWeek[] | undefined) ?? [],
  );
  const today = startOfDay(new Date());
  const [departureDay, setDepartureDay] = useState<Date>(() => {
    if (editing && editing.routeType === 'one_time') {
      const d = startOfDay(new Date(editing.departureTime));
      if (d.getTime() >= today.getTime()) return d;
    }
    return addDays(today, 1);
  });
  const dayOptions = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
  const dayLabel = (d: Date, i: number) =>
    i === 0
      ? t('driver.today')
      : i === 1
        ? t('driver.tomorrow')
        : d.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'numeric' });
  const isToday = departureDay.getTime() === today.getTime();
  const nowHour = new Date().getHours();
  const [departureHour, setDepartureHour] = useState(
    editing ? new Date(editing.departureTime).getHours() : 8,
  );
  const [availableSize, setAvailableSize] = useState<PackageSize>(editing?.availableSize ?? 'M');
  const [maxDetour, setMaxDetour] = useState(String(editing?.maxDetourMinutes ?? 15));
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const hourScroll = useRef<ScrollView>(null);
  const hourScrolled = useRef(false);
  const dayScroll = useRef<ScrollView>(null);
  const dayScrolled = useRef(false);

  const handleSubmit = async () => {
    const newErrors: Record<string, string> = {};
    if (!origin) newErrors.origin = t('common.error');
    if (!destination) newErrors.destination = t('common.error');
    if (routeType === 'recurring' && recurringDays.length === 0) newErrors.days = t('common.error');

    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    // Build departure time: tomorrow at selected hour for one_time,
    // or next occurrence of first selected day for recurring
    const now = new Date();
    const departure = new Date(now);
    if (routeType === 'one_time') {
      // The chosen day at the chosen hour.
      departure.setTime(departureDay.getTime());
      departure.setHours(departureHour, 0, 0, 0);
      if (departure.getTime() <= now.getTime()) {
        setErrors({ time: t('driver.timePassed') });
        return;
      }
    } else {
      // Recurring: the weekdays carry the meaning; the date is a starting
      // point. An edit keeps it, a new route starts tomorrow.
      departure.setDate(departure.getDate() + 1);
      departure.setHours(departureHour, 0, 0, 0);
      if (editing) {
        const kept = new Date(editing.departureTime);
        kept.setHours(departureHour, 0, 0, 0);
        departure.setTime(kept.getTime());
      }
    }

    const input: CreateRouteInput = {
      originAddress: origin!.label,
      originPoint: origin!.point,
      destinationAddress: destination!.label,
      destinationPoint: destination!.point,
      routeType,
      departureTime: departure.toISOString(),
      recurringDays: routeType === 'recurring' ? recurringDays : undefined,
      availableSize,
      maxDetourMinutes: parseInt(maxDetour) || 15,
    };

    if (!(await ensureCodeRule(t))) return;
    try {
      if (editing) {
        await updateRoute.mutateAsync({ id: editing.id, input });
        Alert.alert(t('driver.routeSaved'));
      } else {
        await createRoute.mutateAsync(input);
        Alert.alert(t('driver.publishSuccess'));
      }
      navigation.navigate('MyRoutes');
    } catch (err: any) {
      showApiError(err, t, navigation);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Header */}
        <View style={styles.header}>
          <BackChip onPress={() => navigation.goBack()} />
          <Text style={styles.title}>{editing ? t('driver.editRoute') : t('driver.publishRoute')}</Text>
        </View>

        {/* Addresses — RouteLine motif framing the two autocomplete fields */}
        <Card style={styles.section}>
          <AddressAutocomplete
            label={t('driver.originAddress')}
            onSelect={setOrigin}
            initialLabel={editing?.originAddress}
            placeholder={t('sender.fromLocation')}
            error={errors.origin}
          />
          <AddressAutocomplete
            label={t('driver.destinationAddress')}
            onSelect={setDestination}
            initialLabel={editing?.destinationAddress}
            placeholder={t('sender.toLocation')}
            error={errors.destination}
          />

          {origin && destination && (
            <View style={styles.routePreview}>
              <RouteLine from={origin.label} to={destination.label} />
            </View>
          )}
        </Card>

        {/* Route type */}
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>{t('driver.routeType')}</Text>
          <SegmentedControl
            segments={[
              { key: 'one_time', label: t('driver.oneTime') },
              { key: 'recurring', label: t('driver.recurring') },
            ]}
            value={routeType}
            onChange={(key) => setRouteType(key as RouteType)}
          />

          {routeType === 'recurring' && (
            <View>
              <Text style={styles.label}>{t('driver.recurringDays')}</Text>
              <DayPicker
                value={toLower(recurringDays)}
                onChange={(days) => setRecurringDays(toUpper(days))}
              />
              {errors.days && <Text style={styles.errorText}>{errors.days}</Text>}
            </View>
          )}
        </Card>

        {/* Departure time */}
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>{t('driver.departureTime')}</Text>
          {routeType === 'one_time' && (
            <ScrollView ref={dayScroll} horizontal showsHorizontalScrollIndicator={false} style={styles.timeScroll}>
              {dayOptions.map((d, i) => {
                const selected = d.getTime() === departureDay.getTime();
                return (
                  <TouchableOpacity
                    key={d.toISOString()}
                    activeOpacity={0.85}
                    testID={`route-day-${i}`}
                    style={[styles.timeChip, selected && styles.timeChipSelected]}
                    onLayout={
                      selected && !dayScrolled.current
                        ? (e) => {
                            dayScrolled.current = true;
                            dayScroll.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 40), animated: false });
                          }
                        : undefined
                    }
                    onPress={() => {
                      setDepartureDay(d);
                      if (errors.time) setErrors((e) => ({ ...e, time: '' }));
                    }}
                  >
                    <Text style={[styles.timeChipText, selected && styles.timeChipTextSelected]}>{dayLabel(d, i)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
          <ScrollView
            ref={hourScroll}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.timeScroll}
          >
            {HOURS.map((h) => {
              const selected = departureHour === h.value;
              return (
                <TouchableOpacity
                  key={h.value}
                  // Bring the chosen hour into view (an edited 18:00 route
                  // otherwise opens on 00:00-04:00 with nothing selected).
                  onLayout={
                    selected && !hourScrolled.current
                      ? (e) => {
                          hourScrolled.current = true;
                          hourScroll.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 40), animated: false });
                        }
                      : undefined
                  }
                  activeOpacity={0.85}
                  style={[
                    styles.timeChip,
                    selected && styles.timeChipSelected,
                    routeType === 'one_time' && isToday && h.value <= nowHour && styles.timeChipPast,
                  ]}
                  disabled={routeType === 'one_time' && isToday && h.value <= nowHour}
                  onPress={() => {
                    setDepartureHour(h.value);
                    if (errors.time) setErrors((e) => ({ ...e, time: '' }));
                  }}
                >
                  <Text style={[styles.timeChipText, selected && styles.timeChipTextSelected]}>
                    {h.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {!!errors.time && <Text style={styles.timeError}>{errors.time}</Text>}
        </Card>

        {/* Capacity & Detour */}
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>{t('driver.availableSpace')}</Text>
          <View style={styles.sizeRow}>
            {SIZES.map((s) => {
              const selected = availableSize === s.key;
              return (
                <TouchableOpacity
                  key={s.key}
                  activeOpacity={0.85}
                  style={[styles.sizeOption, selected && styles.sizeSelected]}
                  onPress={() => setAvailableSize(s.key)}
                >
                  <Text style={[styles.sizeLabel, selected && styles.sizeLabelSelected]}>
                    {s.key}
                  </Text>
                  <Text style={[styles.sizeDesc, selected && styles.sizeDescSelected]}>
                    {t(s.label)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Input
            label={t('driver.maxDetour')}
            value={maxDetour}
            onChangeText={setMaxDetour}
            keyboardType="numeric"
            placeholder="15"
            style={styles.monoInput}
          />

          <Input
            label={t('driver.notes')}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('driver.notes')}
            multiline
          />
        </Card>

        <Button
          title={editing ? t('driver.saveChanges') : `${t('driver.publishRoute')}  →`}
          onPress={handleSubmit}
          loading={createRoute.isPending || updateRoute.isPending}
          style={styles.submitButton}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  title: {
    ...typography.h2,
    color: colors.text,
    marginLeft: spacing.sm,
  },
  section: { padding: spacing.lg, gap: spacing.md },
  sectionTitle: { ...typography.h3, color: colors.text },
  label: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.sm },
  routePreview: {
    marginTop: spacing.xs,
    padding: spacing.md,
    backgroundColor: colors.surfaceSunken,
    borderRadius: borderRadius.lg,
  },
  monoInput: {
    fontFamily: typography.figure.fontFamily,
  },
  timeScroll: {
    marginHorizontal: -spacing.sm,
  },
  timeChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: spacing.xs,
  },
  timeChipPast: { opacity: 0.35 },
  timeError: { ...typography.caption, color: colors.error, marginTop: spacing.sm },
  timeChipSelected: {
    backgroundColor: colors.surfaceSelected,
    borderColor: colors.primary,
  },
  timeChipText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
  },
  timeChipTextSelected: {
    ...typography.figure,
    fontSize: 14,
    color: colors.primary,
  },
  sizeRow: { flexDirection: 'row', gap: spacing.sm },
  sizeOption: {
    flex: 1,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  sizeSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceSelected,
  },
  sizeLabel: { ...typography.h3, color: colors.textSecondary },
  sizeLabelSelected: { color: colors.primary },
  sizeDesc: { ...typography.caption, color: colors.textLight, marginTop: spacing.xs },
  sizeDescSelected: { color: colors.primaryDark },
  errorText: { ...typography.caption, color: colors.error, marginTop: spacing.xs },
  submitButton: { marginTop: spacing.xs },
});
