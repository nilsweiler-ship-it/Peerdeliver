import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  Modal,
  Pressable,
} from 'react-native';
import { Alert } from '../../utils/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useNearbyDeliveries, useAssignDelivery } from '../../queries/delivery';
import { useConnectStatus } from '../../queries/payment';
import { useMyRoutes } from '../../queries/route';
import { DeliveryCard } from '../../components/delivery/DeliveryCard';
import { EmptyState, LoadingSpinner, Button } from '../../components/ui';
import { Pill, BackChip } from '../../components/brand';
import { colors, spacing, typography, borderRadius, shadow } from '../../theme';
import type { DeliveryRequest } from '@peerdeliver/shared';
import { showApiError } from '../../utils/apiError';
import { ensureCodeRule } from '../../utils/codeRule';

/**
 * Where to look, when the driver has published no route.
 *
 * Zürich, because it is the densest corridor in the country and a brand-new
 * driver has told us nothing else. This used to be the ONLY search point —
 * every driver in Switzerland was shown deliveries around Zürich regardless
 * of where they live, and a driver in Lausanne saw an empty list with no
 * explanation. It is a fallback now, not the rule.
 */
const FALLBACK = { lat: 47.3769, lng: 8.5417, radius: 100, label: 'Zürich' };

export function AvailableDeliveriesScreen({ navigation }: any) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // Real-payment mode only: nudge drivers to finish payout setup. In simulated
  // mode the status is always onboarded, so the banner stays hidden.
  const { data: connect } = useConnectStatus();
  const needsPayoutSetup = !!connect && !(connect.onboarded && connect.payoutsEnabled);
  /**
   * Search from the driver's own route, not from a fixed point.
   *
   * The whole premise is a parcel riding along on a trip someone is already
   * making — so the trips they have published are the only sensible centre.
   * The most recent active route wins; a driver who has published none gets
   * the fallback, and is told that is what happened.
   */
  const { data: myRoutes } = useMyRoutes();
  const origin = useMemo(() => {
    const active = (myRoutes ?? []).filter((r) => r.isActive);
    const latest = active[0];
    if (!latest?.originPoint) return null;
    return {
      lat: latest.originPoint.lat,
      lng: latest.originPoint.lng,
      label: latest.originAddress,
    };
  }, [myRoutes]);

  const searchingFrom = origin ?? FALLBACK;
  const { data: deliveries, isLoading, refetch, isRefetching } = useNearbyDeliveries({
    lat: searchingFrom.lat,
    lng: searchingFrom.lng,
    radius: FALLBACK.radius,
  });
  const assignDelivery = useAssignDelivery();
  const [selectedDelivery, setSelectedDelivery] = useState<DeliveryRequest | null>(null);

  const handleAccept = async (delivery: DeliveryRequest) => {
    if (!(await ensureCodeRule(t))) return;
    try {
      await assignDelivery.mutateAsync(delivery.id);
      Alert.alert(t('driver.requestSuccess'));
      setSelectedDelivery(null);
    } catch (err: any) {
      // The server says why — not paid yet, already taken, too heavy, or
      // the driver still needs to verify — so show that, not "Error".
      // Close the sheet first: "Verify now" navigates away, and the open
      // sheet would otherwise stay on top of the Verification screen.
      setSelectedDelivery(null);
      showApiError(err, t, navigation);
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: DeliveryRequest }) => {
      const distanceKm = (item as any).distanceKm as number | undefined;
      return (
        <View>
          {distanceKm != null && (
            <View style={styles.distanceRow}>
              <Pill
                label={t('ui.kmAway', { km: distanceKm.toFixed(1) })}
                icon="navigation"
                iconColor={colors.destination}
                mono
                tone="sunken"
              />
            </View>
          )}
          <DeliveryCard delivery={item} onPress={() => setSelectedDelivery(item)} />
        </View>
      );
    },
    [],
  );

  if (isLoading) return <LoadingSpinner />;

  const senderRating =
    selectedDelivery && (selectedDelivery as any).sender?.averageRating
      ? `★ ${((selectedDelivery as any).sender.averageRating as number).toFixed(1)} (${(selectedDelivery as any).sender.totalRatings})`
      : null;
  const detailDistance =
    selectedDelivery && (selectedDelivery as any).distanceKm != null
      ? `${((selectedDelivery as any).distanceKm as number).toFixed(1)} km`
      : null;

  return (
    <View style={styles.container}>
      <FlatList
        data={deliveries}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, { paddingTop: insets.top + spacing.md }]}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={styles.headerRow}>
              <BackChip onPress={() => navigation.goBack()} />
              <Text style={styles.title}>{t('ui.availableNearby')}</Text>
            </View>
            {/* Say where this list is looking. An empty list is otherwise
                indistinguishable from "nobody needs anything near me", which
                is exactly the wrong conclusion for a driver outside the
                fallback radius. */}
            <Pill
              label={`${searchingFrom.label} · ${FALLBACK.radius} km`}
              icon="map-pin"
              iconColor={colors.destination}
              style={styles.locationPill}
            />
            {!origin && (
              <Text style={styles.searchHint}>{t('driver.searchingFromFallback')}</Text>
            )}
            {needsPayoutSetup && (
              <TouchableOpacity
                activeOpacity={0.85}
                style={styles.onboardingBanner}
                onPress={() => navigation.navigate('PayoutOnboarding')}
              >
                <View style={styles.bannerIcon}>
                  <Feather name="alert-circle" size={18} color={colors.signalText} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.bannerTitle}>{t('payoutSetup.bannerTitle')}</Text>
                  <Text style={styles.bannerBody}>{t('payoutSetup.bannerBody')}</Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.signalText} />
              </TouchableOpacity>
            )}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="📍"
            title={t('driver.noDeliveries')}
            message={t('driver.noDeliveriesMessage')}
          />
        }
      />

      {/* Delivery detail — bottom sheet */}
      <Modal
        visible={!!selectedDelivery}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedDelivery(null)}
      >
        <Pressable style={styles.scrim} onPress={() => setSelectedDelivery(null)} />
        {selectedDelivery && (
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
            <View style={styles.grabber} />

            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} numberOfLines={2}>
                {(selectedDelivery.packageDescription || t('driver.availableDeliveries'))} ·{' '}
                {t(`ui.size${selectedDelivery.packageSize}`)}
              </Text>
              <Text style={styles.sheetPrice}>CHF {selectedDelivery.budgetCHF.toFixed(0)}</Text>
            </View>

            <View style={styles.detail}>
              <DetailRow label={t('sender.pickup')} value={selectedDelivery.pickupAddress.label} />
              <DetailRow label={t('sender.delivery')} value={selectedDelivery.deliveryAddress.label} />
              {detailDistance && <DetailRow label={t('ui.distance')} value={detailDistance} mono />}
              {senderRating && <DetailRow label={t('driver.senderRating')} value={senderRating} mono />}
            </View>

            {/* Said before the commitment, not discovered after it. A driver
                who learns at the door that a broken-off trip pays nothing has
                been misled by omission. */}
            <Text style={styles.payoutTerms}>
              {t('payout.condition')} {t('payout.partialNone')}
            </Text>

            <Button
              title={`${t('driver.requestDelivery')}  →`}
              onPress={() => handleAccept(selectedDelivery)}
              loading={assignDelivery.isPending}
              style={styles.cta}
            />
          </View>
        )}
      </Modal>
    </View>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, mono && styles.detailValueMono]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl, flexGrow: 1 },
  headerBlock: {
    marginBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    ...typography.h2,
    color: colors.text,
    marginLeft: spacing.sm,
  },
  searchHint: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  locationPill: {
    marginTop: spacing.sm,
  },
  distanceRow: {
    marginBottom: spacing.xs,
  },
  // onboarding banner
  onboardingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.signalSoft,
    borderWidth: 1,
    borderColor: colors.signal,
    borderRadius: borderRadius.xl,
  },
  bannerIcon: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: {
    ...typography.bodySmall,
    color: colors.signalText,
    fontFamily: typography.bodyStrong.fontFamily,
    marginBottom: spacing.xxs,
  },
  bannerBody: {
    ...typography.caption,
    color: colors.signalText,
  },
  // bottom sheet
  scrim: {
    flex: 1,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    ...shadow.sheet,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.border,
    marginBottom: spacing.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  sheetTitle: {
    ...typography.h3,
    color: colors.text,
    flex: 1,
  },
  sheetPrice: {
    ...typography.figure,
    color: colors.text,
  },
  detail: { gap: spacing.xs },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  detailLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
  },
  detailValue: {
    ...typography.bodySmall,
    color: colors.text,
    fontFamily: typography.bodyStrong.fontFamily,
    flex: 1,
    textAlign: 'right',
  },
  detailValueMono: {
    fontFamily: typography.figure.fontFamily,
  },
  payoutTerms: {
    marginTop: spacing.lg,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  cta: {
    marginTop: spacing.md,
  },
});
