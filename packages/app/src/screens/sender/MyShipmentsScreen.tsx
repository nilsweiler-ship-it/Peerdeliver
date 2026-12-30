import React, { useState, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { Alert } from '../../utils/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  useMyDeliveries,
  useConfirmDelivery,
  useRejectDriver,
  useDriverInfo,
  useWithdrawOffer, useDiscardDelivery, useUpdateDeliveryStatus,
  useMyRating,
} from '../../queries/delivery';
import { DeliveryCard } from '../../components/delivery/DeliveryCard';
import { EmptyState, LoadingSpinner, Modal, Button } from '../../components/ui';
import { Avatar } from '../../components/ui/Avatar';
import { LiveMap, RouteLine, StatusBadge, Pill, SegmentedControl } from '../../components/brand';
import { useSocket } from '../../providers/SocketProvider';
import { openChat } from '../../utils/openChat';
import { colors, spacing, typography, borderRadius, shadow } from '../../theme';
import type { DeliveryRequest, DeliveryStatus } from '@peerdeliver/shared';
import { SOCKET_EVENTS } from '@peerdeliver/shared';

type FilterTab = 'active' | 'completed' | 'all';

// Before pickup the sender can still call it off and get the money back. The
// server enforces the same list (CANCELLABLE_BEFORE_PICKUP in delivery.ts).
const CANCELLABLE_PAID: DeliveryStatus[] = ['pending', 'requested', 'offered', 'matched', 'accepted'];
const ACTIVE_STATUSES: DeliveryStatus[] = ['pending', 'requested', 'offered', 'matched', 'accepted', 'picked_up', 'in_transit', 'disputed'];
const COMPLETED_STATUSES: DeliveryStatus[] = ['delivered', 'cancelled', 'expired'];

// 3-step mini progress nodes shown in the Track view.
const PROGRESS_STEPS: { label: string; reaches: DeliveryStatus[] }[] = [
  { label: 'ui.progressPickedUp', reaches: ['picked_up', 'in_transit', 'delivered', 'disputed'] },
  { label: 'ui.progressInTransit', reaches: ['in_transit', 'delivered', 'disputed'] },
  { label: 'ui.progressDelivered', reaches: ['delivered'] },
];

/**
 * What the sender can do once the parcel has left their hands: report a
 * problem while it's on the way or shortly after, see that a report is being
 * handled, and rate the driver once it has arrived. None of this existed —
 * the detail sheet simply ran out of buttons after pickup.
 */
function AfterHandover({ delivery, onReport, onRate }: {
  delivery: DeliveryRequest;
  onReport: () => void;
  onRate: () => void;
}) {
  const { t } = useTranslation();
  const disputeOpen = delivery.status === 'disputed' || (!!delivery.disputeOpenedAt && !delivery.disputeResolvedAt);
  // Opened by a person ("damaged", "never arrived") or automatically because
  // the handover was never confirmed with the code. The rules differ.
  const reported = !!delivery.disputeOpenedById;
  // One report per delivery, and for a delivered parcel within 14 days —
  // the same rules the server applies, so the button never leads to a "no".
  const deliveredDaysAgo = delivery.deliveredAt ? (Date.now() - Date.parse(delivery.deliveredAt)) / 86_400_000 : 0;
  const canReport =
    !delivery.disputeOpenedAt &&
    (['picked_up', 'in_transit'].includes(delivery.status) || (delivery.status === 'delivered' && deliveredDaysAgo <= 14));
  const { data: myRating, isLoading: ratingLoading } = useMyRating(delivery.id, delivery.status === 'delivered');
  const canRate = delivery.status === 'delivered' && !ratingLoading && !myRating;

  if (!disputeOpen && !canReport && !canRate) return null;
  return (
    <View style={styles.afterCard}>
      {disputeOpen && (
        <View style={styles.afterReview}>
          <View style={styles.findHead}>
            <Feather name="life-buoy" size={14} color={colors.signalText} />
            <Text style={styles.waitTitle}>
              {reported ? t('dispute.underReviewTitle') : t('dispute.unconfirmedTitle')}
            </Text>
          </View>
          <Text style={styles.waitHint}>{reported ? t('dispute.underReviewBody') : t('dispute.unconfirmedBody')}</Text>
        </View>
      )}
      {canRate && <Button title={t('rating.rateDriver')} onPress={onRate} style={styles.afterButton} />}
      {canReport && (
        <Button title={t('dispute.report')} variant="outline" onPress={onReport} style={styles.afterButton} />
      )}
    </View>
  );
}

function DriverRatingCard({ deliveryId, onConfirm, onReject, confirming, rejecting }: {
  deliveryId: string;
  onConfirm: () => void;
  onReject: () => void;
  confirming: boolean;
  rejecting: boolean;
}) {
  const { t } = useTranslation();
  const { data: driver, isLoading } = useDriverInfo(deliveryId);

  if (isLoading) return <Text style={styles.loadingText}>{t('common.loading')}</Text>;
  if (!driver) return null;

  const stars = driver.averageRating ? driver.averageRating.toFixed(1) : 'N/A';

  return (
    <View style={styles.requestCard}>
      <View style={styles.requestHeader}>
        <View style={styles.requestBadge}>
          <Text style={styles.requestBadgeText}>{t('sender.driverRequest')}</Text>
        </View>
      </View>

      <View style={styles.requestDriverRow}>
        <Avatar firstName={driver.firstName} lastName={driver.lastName} uri={driver.avatarUrl} size={44} />
        <View style={styles.flex}>
          <Text style={styles.requestDriverName}>
            {driver.firstName} {driver.lastName}
          </Text>
          <Text style={styles.requestDriverMeta}>
            {driver.averageRating ? <><Text style={styles.mono}>★ {stars}</Text> ({driver.totalRatings} {t('sender.ratings')})</> : t('profile.noRatingYet')}
          </Text>
          <Text style={styles.requestDriverSub}>
            <Text style={styles.mono}>{driver.totalDeliveries}</Text> {t('sender.completedDeliveries')}
            {driver.carModel ? ` · ${driver.carModel}` : ''}
            {driver.maxLoadKg ? ` · max ${driver.maxLoadKg}kg` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.driverActions}>
        <Button
          title={t('sender.rejectDriver')}
          onPress={onReject}
          variant="outline"
          loading={rejecting}
          style={styles.rejectButton}
        />
        <Button
          title={t('sender.confirmDriver')}
          onPress={onConfirm}
          loading={confirming}
          style={styles.confirmButton}
        />
      </View>
    </View>
  );
}

function DriverTracker({
  deliveryId,
  onLocation,
}: {
  deliveryId: string;
  onLocation?: (loc: { lat: number; lng: number; timestamp: string }) => void;
}) {
  const { t } = useTranslation();
  const socket = useSocket();
  const { data: driver } = useDriverInfo(deliveryId);
  const [location, setLocation] = useState<{ lat: number; lng: number; timestamp: string } | null>(null);

  useEffect(() => {
    if (!socket || !driver?.shareLocation) return;

    socket.emit(SOCKET_EVENTS.TRACKING_START, deliveryId);

    const handler = (data: { lat: number; lng: number; timestamp: string }) => {
      setLocation(data);
      onLocation?.(data);
    };
    socket.on(SOCKET_EVENTS.TRACKING_LOCATION_NEW, handler);

    return () => {
      socket.emit(SOCKET_EVENTS.TRACKING_STOP, deliveryId);
      socket.off(SOCKET_EVENTS.TRACKING_LOCATION_NEW, handler);
    };
  }, [socket, deliveryId, driver?.shareLocation]);

  if (!driver?.shareLocation) return null;

  return (
    <View style={styles.trackerCard}>
      <View style={styles.trackerHeader}>
        <Feather name="navigation" size={13} color={colors.primaryLight} />
        <Text style={styles.trackerTitle}>{t('sender.driverLocation')}</Text>
      </View>
      {location ? (
        <View>
          <Text style={styles.trackerCoords}>
            {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
          </Text>
          <Text style={styles.trackerTime}>
            {t('sender.lastUpdated')}: {new Date(location.timestamp).toLocaleTimeString()}
          </Text>
        </View>
      ) : (
        <Text style={styles.trackerWaiting}>{t('sender.waitingLocation')}</Text>
      )}
    </View>
  );
}

export function MyShipmentsScreen({ navigation }: any) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { data: deliveries, isLoading, refetch, isRefetching } = useMyDeliveries();
  const [filter, setFilter] = useState<FilterTab>('active');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Live driver position for the map marker (fed by the DriverTracker below).
  const [driverLoc, setDriverLoc] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    setDriverLoc(null);
  }, [selectedId]);
  // Re-derive the open delivery from the latest list so the Track modal's
  // status, progress and live tracker stay current as the driver advances it.
  const selectedDelivery = deliveries?.find((d) => d.id === selectedId) ?? null;
  const confirmDelivery = useConfirmDelivery();
  const rejectDriver = useRejectDriver();
  const withdrawOffer = useWithdrawOffer();
  const discardDelivery = useDiscardDelivery();
  const updateStatus = useUpdateDeliveryStatus();

  // A paid delivery that nobody has picked up yet. The server already allowed
  // the sender to cancel it with a full refund, but the app had no button for
  // it, so a sender who changed their mind was stuck.
  const handleCancelPaid = (id: string, withDriver: boolean) => {
    Alert.alert(
      t('sender.cancelPaidConfirmTitle'),
      withDriver ? t('sender.cancelPaidConfirmBodyDriver') : t('sender.cancelPaidConfirmBody'),
      [
        { text: t('common.back'), style: 'cancel' },
        {
          text: t('sender.cancelPaid'),
          style: 'destructive',
          onPress: async () => {
            try {
              await updateStatus.mutateAsync({ id, status: 'cancelled', cancelReason: 'sender_cancelled' });
              setSelectedId(null);
              Alert.alert(t('sender.cancelPaidDoneTitle'), t('sender.cancelPaidDoneBody'));
            } catch (err: any) {
              Alert.alert(t('common.error'), err?.response?.data?.error ?? undefined);
            }
          },
        },
      ],
    );
  };

  // Ask first: deleting cannot be undone, and the button sits where a sender
  // might tap it while looking for "pay again".
  const handleDiscard = (id: string) => {
    Alert.alert(t('sender.deleteUnpaidConfirmTitle'), t('sender.deleteUnpaidConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('sender.deleteUnpaid'),
        style: 'destructive',
        onPress: async () => {
          try {
            await discardDelivery.mutateAsync(id);
            setSelectedId(null);
          } catch (err: any) {
            Alert.alert(t('common.error'), err?.response?.data?.error ?? undefined);
          }
        },
      },
    ]);
  };

  const handleWithdraw = async (id: string) => {
    try {
      await withdrawOffer.mutateAsync(id);
      Alert.alert(t('sender.offerWithdrawn'));
      setSelectedId(null);
    } catch (err: any) {
      Alert.alert(t('common.error'), err?.response?.data?.error ?? undefined);
    }
  };

  const filtered = deliveries?.filter((d) => {
    if (filter === 'active') return ACTIVE_STATUSES.includes(d.status);
    if (filter === 'completed') return COMPLETED_STATUSES.includes(d.status);
    return true;
  });

  const activeCount = deliveries?.filter((d) => ACTIVE_STATUSES.includes(d.status)).length ?? 0;
  const completedCount = deliveries?.filter((d) => COMPLETED_STATUSES.includes(d.status)).length ?? 0;
  const allCount = deliveries?.length ?? 0;

  // Map the existing active/completed/all filter state onto SegmentedControl segments.
  const segments = [
    { key: 'active', label: t('common.active'), count: activeCount },
    { key: 'completed', label: t('common.completed'), count: completedCount },
    { key: 'all', label: t('common.all'), count: allCount },
  ];

  const handleConfirm = async (id: string) => {
    try {
      await confirmDelivery.mutateAsync(id);
      Alert.alert(t('sender.driverConfirmed'));
      setSelectedId(null);
    } catch {
      Alert.alert(t('common.error'));
    }
  };

  const handleReject = async (id: string) => {
    try {
      await rejectDriver.mutateAsync(id);
      Alert.alert(t('sender.driverRejected'));
      setSelectedId(null);
    } catch {
      Alert.alert(t('common.error'));
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: DeliveryRequest }) => (
      <DeliveryCard delivery={item} onPress={() => setSelectedId(item.id)} />
    ),
    [],
  );

  if (isLoading) return <LoadingSpinner />;

  const sel = selectedDelivery;
  const trackingId = sel ? `#PD-${sel.id.slice(-6).toUpperCase()}` : '';
  const currentIdx = sel
    ? PROGRESS_STEPS.reduce((acc, step, i) => (step.reaches.includes(sel.status) ? i : acc), -1)
    : -1;
  // The sender hands the pickup code to the driver at pickup, so it must be
  // visible from 'matched' until pickup is verified (matched → accepted).
  const showCodeReminder =
    !!sel && (sel.status === 'matched' || sel.status === 'accepted') && !!sel.pickupCode;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <Text style={styles.title}>{t('ui.myShipments')}</Text>
        <SegmentedControl
          segments={segments}
          value={filter}
          onChange={(k) => setFilter(k as FilterTab)}
          style={styles.segmented}
        />
      </View>

      <FlatList
        data={filtered}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}
        ListEmptyComponent={
          <EmptyState
            icon="📦"
            title={t('sender.noShipments')}
            message={t('sender.noShipmentsMessage')}
            actionLabel={t('sender.createFirst')}
            onAction={() => navigation.navigate('CreateRequest')}
          />
        }
      />

      {/* Detail / Track modal */}
      <Modal
        visible={!!selectedDelivery}
        onClose={() => setSelectedId(null)}
        title={selectedDelivery?.packageDescription || t('sender.delivery')}
      >
        {sel && (
          <View style={styles.detail}>
            {/* Map hero */}
            <View style={styles.mapWrap}>
              <LiveMap
                height={248}
                from={sel.pickupAddress.point}
                to={sel.deliveryAddress.point}
                driver={driverLoc}
              >
                <View style={styles.mapOverlay}>
                  <Pill label={trackingId} mono tone="paper" style={styles.trackPill} />
                  <StatusBadge status={sel.status} />
                </View>
              </LiveMap>
            </View>

            {/* Driver card overlapping the map */}
            {sel.driver && sel.status !== 'requested' && sel.status !== 'offered' && (
              <View style={styles.driverCardOverlap}>
                <View style={styles.driverTopRow}>
                  <Avatar
                    firstName={sel.driver.firstName}
                    lastName={sel.driver.lastName}
                    uri={(sel.driver as any).avatarUrl}
                    size={48}
                  />
                  <View style={styles.flex}>
                    <Text style={styles.driverCardName}>
                      {sel.driver.firstName} {sel.driver.lastName}
                    </Text>
                    <Text style={styles.driverCardMeta}>
                      {(sel.driver as any).averageRating != null && (
                        <Text>★ {(sel.driver as any).averageRating.toFixed(1)} · </Text>
                      )}
                      {(sel.driver as any).carModel || t('sender.searchDrivers')}
                      {(sel.driver as any).licensePlate ? ` · ${(sel.driver as any).licensePlate}` : ''}
                    </Text>
                  </View>
                  {/* Phone numbers are not shared between users; the chat is
                      the one channel. The call button that sat here did nothing. */}
                  <View style={styles.contactRow}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      style={styles.chatBtn}
                      accessibilityLabel={t('chat.messageTo', { name: sel.driver.firstName })}
                      testID="open-chat"
                      onPress={() => {
                        const d = sel;
                        setSelectedId(null);
                        openChat(navigation, d.id, `${d.driver!.firstName} ${d.driver!.lastName}`);
                      }}
                    >
                      <Feather name="message-circle" size={17} color={colors.textInverse} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.divider} />

                {/* 3-step mini progress */}
                <View style={styles.progressRow}>
                  {PROGRESS_STEPS.map((step, i) => {
                    const done = i <= currentIdx;
                    const isCurrent = i === currentIdx;
                    return (
                      <React.Fragment key={step.label}>
                        <View style={styles.progressStep}>
                          <View
                            style={[
                              styles.progressDot,
                              done && styles.progressDotDone,
                              isCurrent && styles.progressDotCurrent,
                            ]}
                          />
                          <Text style={[styles.progressLabel, done && styles.progressLabelDone]}>
                            {t(step.label)}
                          </Text>
                        </View>
                        {i < PROGRESS_STEPS.length - 1 && (
                          <View style={[styles.progressBar, i < currentIdx && styles.progressBarDone]} />
                        )}
                      </React.Fragment>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Route */}
            <View style={styles.routeCard}>
              <RouteLine
                from={{ label: sel.pickupAddress.label, sub: t('sender.pickup') }}
                to={{ label: sel.deliveryAddress.label, sub: t('sender.delivery') }}
              />
              <View style={styles.budgetRow}>
                <Text style={styles.budgetLabel}>{t('sender.budget')}</Text>
                <Text style={styles.budgetValue}>CHF {sel.budgetCHF.toFixed(0)}</Text>
              </View>
            </View>

            {/* Nobody has taken this yet — let the sender go looking.
                This is the entry point to driver search. The screen existed and
                was registered in the navigator, but nothing ever navigated to
                it, so it was unreachable from the app. */}
            {/* The payment never went through: no driver can see this
                delivery, and it cannot be paid again from here. Before this
                card it sat in "active" for good with nothing to do about it. */}
            {sel.status === 'pending' && sel.paymentStatus !== 'authorised' && (
              <View style={styles.waitCard}>
                <View style={styles.findHead}>
                  <Feather name="alert-circle" size={14} color={colors.signalText} />
                  <Text style={styles.waitTitle}>{t('sender.unpaidTitle')}</Text>
                </View>
                <Text style={styles.waitHint}>{t('sender.unpaidHint')}</Text>
                <Button
                  title={t('sender.deleteUnpaid')}
                  variant="outline"
                  loading={discardDelivery.isPending}
                  onPress={() => handleDiscard(sel.id)}
                  style={styles.withdrawButton}
                  testID="delete-unpaid"
                />
              </View>
            )}

            {sel.status === 'pending' && sel.paymentStatus === 'authorised' && (
              <View style={styles.findCard}>
                <View style={styles.findHead}>
                  <Feather name="search" size={14} color={colors.primary} />
                  <Text style={styles.findTitle}>{t('sender.findDriversTitle')}</Text>
                </View>
                <Text style={styles.findHint}>{t('sender.findDriversHint')}</Text>
                <Button
                  title={t('sender.findDrivers')}
                  onPress={() => {
                    setSelectedId(null);
                    navigation.navigate('SearchDrivers', { delivery: sel });
                  }}
                  style={styles.findButton}
                />
              </View>
            )}

            {/* Waiting on a driver the sender picked.
                The withdraw button is not a nicety: while offered, the delivery
                is hidden from every other driver and the payment hold is live.
                A driver who simply never answers would otherwise strand it,
                since nothing expires an offer. */}
            {sel.status === 'offered' && (
              <View style={styles.waitCard}>
                <View style={styles.findHead}>
                  <Feather name="clock" size={14} color={colors.signalText} />
                  <Text style={styles.waitTitle}>{t('sender.offerPendingTitle')}</Text>
                </View>
                <Text style={styles.waitHint}>{t('sender.offerPendingHint')}</Text>
                <Button
                  title={t('sender.withdrawOffer')}
                  variant="outline"
                  loading={withdrawOffer.isPending}
                  onPress={() => handleWithdraw(sel.id)}
                  style={styles.withdrawButton}
                />
              </View>
            )}

            {/* Driver confirmation when status is 'requested' */}
            {sel.status === 'requested' && (
              <DriverRatingCard
                deliveryId={sel.id}
                onConfirm={() => handleConfirm(sel.id)}
                onReject={() => handleReject(sel.id)}
                confirming={confirmDelivery.isPending}
                rejecting={rejectDriver.isPending}
              />
            )}

            {/* Live driver tracking */}
            {(sel.status === 'accepted' || sel.status === 'in_transit') && (
              <DriverTracker deliveryId={sel.id} onLocation={setDriverLoc} />
            )}

            {/* Senders see the pickup code; the recipient holds the delivery code. */}
            {showCodeReminder && (
              <View style={styles.codeReminder}>
                <View style={styles.codeReminderHead}>
                  <Feather name="key" size={14} color={colors.signalText} />
                  <Text style={styles.codeReminderTitle}>{t('sender.pickupCodeTitle')}</Text>
                </View>
                <Text style={styles.codeReminderValue}>{sel.pickupCode}</Text>
                <Text style={styles.codeReminderHint}>
                  {sel.handoverName
                    ? t('sender.pickupCodeSentTo', { name: sel.handoverName })
                    : t('sender.pickupCodeHint')}
                </Text>
              </View>
            )}

            {CANCELLABLE_PAID.includes(sel.status) && sel.paymentStatus === 'authorised' && (
              <Button
                title={t('sender.cancelPaid')}
                variant="outline"
                loading={updateStatus.isPending}
                onPress={() => handleCancelPaid(sel.id, sel.status === 'matched' || sel.status === 'accepted')}
                style={styles.withdrawButton}
                testID="cancel-paid"
              />
            )}

            <AfterHandover
              delivery={sel}
              onReport={() => {
                setSelectedId(null);
                navigation.navigate('ReportProblem', { deliveryId: sel.id });
              }}
              onRate={() => {
                setSelectedId(null);
                navigation.navigate('Ratings', {
                  deliveryId: sel.id,
                  contents: sel.packageDescription || undefined,
                  city: sel.deliveryAddress.label,
                  co2SavedKg: sel.co2SavedKg,
                });
              }}
            />
          </View>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  afterCard: { marginTop: spacing.md, gap: spacing.sm },
  afterReview: {
    backgroundColor: colors.signalSoft,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  afterButton: { alignSelf: 'stretch' },
  flex: { flex: 1 },
  mono: { fontFamily: typography.figure.fontFamily },
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  title: {
    ...typography.h2,
    color: colors.text,
  },
  segmented: {
    marginTop: spacing.md,
  },
  list: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    flexGrow: 1,
  },
  detail: {
    paddingTop: spacing.xs,
  },

  // ── Map hero ──
  // No negative margin: the sheet clips its sides, which cut the map's left
  // edge and the tracking pill on it in half.
  mapWrap: {
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
  },
  // Both labels in one row at the top: at the bottom the status sat under the
  // driver card that overlaps the map.
  mapOverlay: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    padding: spacing.md,
    alignItems: 'center',
  },
  trackPill: {
    alignSelf: 'flex-start',
  },

  // ── Driver card overlapping the map ──
  driverCardOverlap: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: -26,
    ...shadow.sheet,
  },
  driverTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  driverCardName: {
    ...typography.bodyStrong,
    fontSize: 16,
    color: colors.text,
  },
  driverCardMeta: {
    ...typography.caption,
    fontFamily: typography.figure.fontFamily,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xxs,
  },
  contactRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.xl,
    backgroundColor: '#E7EDE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatBtn: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.xl,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: spacing.md,
  },

  // ── 3-step mini progress ──
  progressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  progressStep: {
    alignItems: 'center',
    width: 78,
  },
  progressDot: {
    width: 12,
    height: 12,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  progressDotDone: {
    backgroundColor: colors.primary,
  },
  progressDotCurrent: {
    backgroundColor: colors.signal,
    width: 14,
    height: 14,
    borderRadius: borderRadius.sm,
  },
  progressLabel: {
    ...typography.caption,
    color: colors.textLight,
    textAlign: 'center',
  },
  progressLabelDone: {
    color: colors.text,
    fontFamily: typography.bodyStrong.fontFamily,
  },
  progressBar: {
    flex: 1,
    height: 2,
    backgroundColor: colors.border,
    marginTop: spacing.xs,
    marginHorizontal: -28,
  },
  progressBarDone: {
    backgroundColor: colors.primary,
  },

  // ── Route card ──
  routeCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.md,
    ...shadow.card,
  },
  budgetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: spacing.sm,
  },
  budgetLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
  },
  budgetValue: {
    ...typography.figure,
    color: colors.text,
  },

  // ── Loading ──
  loadingText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center',
    padding: spacing.md,
  },

  // ── Driver request card (status === requested) ──
  requestCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1.5,
    borderColor: colors.signal,
    padding: spacing.md,
    marginTop: spacing.md,
    shadowColor: colors.signal,
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  requestHeader: {
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  requestBadge: {
    backgroundColor: colors.signalSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  requestBadgeText: {
    ...typography.overline,
    color: colors.signalText,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  requestDriverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  requestDriverName: {
    ...typography.bodyStrong,
    fontSize: 16,
    color: colors.text,
  },
  requestDriverMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xxs,
  },
  requestDriverSub: {
    ...typography.caption,
    color: colors.textLight,
    marginTop: 1,
  },
  driverActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  rejectButton: {
    flex: 1,
  },
  confirmButton: {
    flex: 2,
  },

  // ── Find drivers (status === pending) ──
  findCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.md,
    ...shadow.card,
  },
  findHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  findTitle: {
    ...typography.overline,
    color: colors.primary,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  findHint: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  findButton: {
    marginTop: 0,
  },

  // ── Waiting on an offered driver (status === offered) ──
  waitCard: {
    backgroundColor: colors.signalSoft,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: '#F0D9A8',
    padding: spacing.md,
    marginTop: spacing.md,
  },
  waitTitle: {
    ...typography.overline,
    color: colors.signalText,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  waitHint: {
    ...typography.bodySmall,
    color: colors.signalText,
    opacity: 0.85,
  },
  withdrawButton: {
    marginTop: spacing.md,
  },

  // ── Live tracker ──
  trackerCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.md,
    alignItems: 'center',
  },
  trackerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  trackerTitle: {
    ...typography.overline,
    color: colors.primaryLight,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  trackerCoords: {
    ...typography.figure,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
  trackerTime: {
    ...typography.caption,
    fontFamily: typography.figure.fontFamily,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xxs,
  },
  trackerWaiting: {
    ...typography.caption,
    color: colors.textLight,
  },

  // ── Pickup code reminder (marigold) ──
  codeReminder: {
    backgroundColor: colors.signalSoft,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: '#F0D9A8',
    padding: spacing.lg,
    marginTop: spacing.md,
    alignItems: 'center',
  },
  codeReminderHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  codeReminderTitle: {
    ...typography.overline,
    color: colors.signalText,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  codeReminderValue: {
    ...typography.code,
    fontSize: 30,
    color: colors.signalText,
    letterSpacing: 8,
    // Same trailing-gap correction as the recipient's code.
    marginRight: -8,
    marginBottom: spacing.xs,
  },
  codeReminderHint: {
    ...typography.caption,
    color: colors.signalText,
    opacity: 0.8,
    textAlign: 'center',
  },
});
