import React, { useState, useMemo } from 'react';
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
import Slider from '@react-native-community/slider';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useStripe } from '../../lib/stripe';
import { Button, Input, Card, AddressAutocomplete } from '../../components/ui';
import type { AddressSelection } from '../../components/ui';
import { Stepper, BackChip, Pill, RouteLine } from '../../components/brand';
import { useCreateDelivery } from '../../queries/delivery';
import { colors, spacing, typography, borderRadius } from '../../theme';
import type { PackageSize, Packaging, CreateDeliveryInput, DeliverySpeedChoice } from '@peerdeliver/shared';
import {
  estimateSize,
  estimatePriceCHF,
  priceComparison,
  windowFor,
  sameDayStillPossible,
  DELIVERY_SPEEDS,
  PACKAGE_SIZES,
  MAX_DECLARED_VALUE_CHF,
} from '@peerdeliver/shared';
import { parseLocaleNumber } from '../../utils/number';
import { useAuthStore } from '../../stores/authStore';
import { SegmentedControl } from '../../components/brand';

/** Straight-line km. Good enough to anchor a price; no routing call needed. */
function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(rad(a.lat)) * Math.cos(rad(b.lat));
  return 2 * R * Math.asin(Math.sqrt(h));
}

const SIZES: { key: PackageSize; labelKey: string }[] = [
  { key: 'S', labelKey: 'sender.sizeSmall' },
  { key: 'M', labelKey: 'sender.sizeMedium' },
  { key: 'L', labelKey: 'sender.sizeLarge' },
  // The class that matters: past Post's 30 kg / 200 cm ceiling there is no
  // postal option at all, and a peer with an estate car becomes the cheapest
  // route rather than merely the most convenient one.
  { key: 'XL', labelKey: 'sender.sizeXL' },
];


const PACKAGING_OPTIONS: {
  key: Packaging;
  labelKey: string;
  fallback: string;
  hint?: string;
}[] = [
  { key: 'none', labelKey: 'sender.packagingNone', fallback: 'Keine', hint: 'sender.packagingNoneHint' },
  { key: 'reused', labelKey: 'sender.packagingReused', fallback: 'Wiederverwendet' },
  { key: 'cardboard', labelKey: 'sender.packagingCardboard', fallback: 'Neuer Karton' },
  { key: 'other', labelKey: 'sender.packagingOther', fallback: 'Anderes' },
];

export function CreateRequestScreen({ navigation }: any) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const createDelivery = useCreateDelivery();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [step, setStep] = useState(0);
  // The payment rule, confirmed on its own before paying (not only in the terms).
  const [codeRuleOk, setCodeRuleOk] = useState(false);

  // Step 0: Package details
  const [packageSize, setPackageSize] = useState<PackageSize>('S');
  // Default to no packaging: it is the common case for a hand-to-hand handover
  // and the greener one, so it should not require an extra tap.
  const [packaging, setPackaging] = useState<Packaging>('none');
  const [description, setDescription] = useState('');
  const [weight, setWeight] = useState('');
  const [declaredValue, setDeclaredValue] = useState('');
  const [listingText, setListingText] = useState('');
  // Marketplace import and the optional details start folded away: most
  // people need neither, and every visible field is one more thing to read.
  const [showListing, setShowListing] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [autoFill, setAutoFill] = useState<ReturnType<typeof estimateSize> | null>(null);

  // Step 1: Addresses
  const [pickupAddress, setPickupAddress] = useState<AddressSelection | null>(null);
  const [deliveryAddress, setDeliveryAddress] = useState<AddressSelection | null>(null);
  const [recipientEmail, setRecipientEmail] = useState('');
  const me = useAuthStore((s) => s.user);
  // Who hands the parcel to the driver, and who takes it at the other end.
  // "Someone else hands over, I receive" is the buyer of a second-hand item:
  // they order and pay, the seller only needs the pickup code.
  const [handoverBy, setHandoverBy] = useState<'me' | 'other'>('me');
  const [receivedBy, setReceivedBy] = useState<'me' | 'other'>('other');
  const [handoverName, setHandoverName] = useState('');
  const [handoverEmail, setHandoverEmail] = useState('');
  const [handoverPhone, setHandoverPhone] = useState('');
  // When the sender needs it. Previously not asked at all: every delivery was
  // stamped tomorrow-to-the-day-after, so a driver could not tell an urgent
  // parcel from a relaxed one and "same-day" was a claim with no field behind
  // it. Defaults to this_week, which is both the likeliest answer and the one
  // most likely to find a driver.
  const [speed, setSpeed] = useState<DeliverySpeedChoice>('this_week');
  const [onDate, setOnDate] = useState<Date>(new Date(Date.now() + 2 * 86400000));
  const [recipientPhone, setRecipientPhone] = useState('');

  // Step 2: Budget & Schedule
  const [budget, setBudget] = useState(15);
  const [instructions, setInstructions] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});

  /**
   * Suggested price plus the cheapest real alternative for this corridor.
   *
   * Needs both addresses, so it appears on the budget step once the route is
   * known. Straight-line distance is close enough for an anchor and avoids a
   * routing call the moment a slider moves.
   */
  const priceHint = useMemo(() => {
    if (!pickupAddress || !deliveryAddress) return null;
    const km = haversineKm(pickupAddress.point, deliveryAddress.point);
    const suggested = estimatePriceCHF(km, packageSize);
    // No same-day claim here: this screen has no coverage data, and whether a
    // driver is on this corridor today is the only thing that would make it
    // true. Leaving it false means the sender is never promised speed we
    // cannot supply — the server's quote, which does know, may say more.
    const cmp = priceComparison(budget, km, packageSize);
    const alt = cmp.alternatives.find((a) => a.priceCHF === cmp.cheapestAlternativeCHF);
    return {
      suggested,
      alt: cmp.cheapestAlternativeCHF,
      label: alt?.label ?? '',
      verdict: cmp.verdict,
    };
  }, [pickupAddress, deliveryAddress, packageSize, budget]);

  const validateStep = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (step === 0) {
      if (!description.trim()) newErrors.description = t('common.error');
    } else if (step === 1) {
      if (!pickupAddress) newErrors.pickupAddress = t('common.error');
      if (!deliveryAddress) newErrors.deliveryAddress = t('common.error');
      // Mandatory: the recipient's address is what creates their account and
      // brings them into the product.
      const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
      if (receivedBy === 'other') {
        if (!recipientEmail.trim()) {
          newErrors.recipientEmail = t('sender.recipientEmailRequired', 'E-Mail der empfangenden Person ist erforderlich');
        } else if (!emailOk(recipientEmail)) {
          newErrors.recipientEmail = t('sender.recipientEmailInvalid', 'Diese E-Mail-Adresse sieht nicht gültig aus');
        }
        if (recipientPhone.trim() && recipientPhone.replace(/\D/g, '').length < 9) {
          newErrors.recipientPhone = t('sender.recipientPhoneInvalid', 'Diese Nummer sieht nicht gültig aus');
        }
      }
      if (handoverBy === 'other') {
        if (!handoverName.trim()) newErrors.handoverName = t('sender.handoverNameRequired');
        if (!handoverEmail.trim() && !handoverPhone.trim()) newErrors.handoverEmail = t('sender.handoverContactRequired');
        else if (handoverEmail.trim() && !emailOk(handoverEmail)) newErrors.handoverEmail = t('sender.recipientEmailInvalid', 'Diese E-Mail-Adresse sieht nicht gültig aus');
        if (handoverPhone.trim() && handoverPhone.replace(/\D/g, '').length < 9) newErrors.handoverPhone = t('sender.recipientPhoneInvalid', 'Diese Nummer sieht nicht gültig aus');
      }
    } else if (step === 2) {
      if (budget <= 0) newErrors.budget = t('common.error');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleAutoFill = () => {
    const est = estimateSize(listingText);
    setPackageSize(est.size);
    setWeight(String(est.weightKg));
    if (!description.trim()) setDescription(listingText.trim());
    setAutoFill(est);
    // An item from a listing is almost always a purchase: the seller hands it
    // over and the person ordering receives it. Preset that; both stay
    // changeable on the next step.
    setHandoverBy('other');
    setReceivedBy('me');
  };

  const handleNext = () => {
    if (!validateStep()) return;
    if (step < 2) setStep(step + 1);
    else handleSubmit();
  };

  const handleBack = () => {
    if (step > 0) setStep(step - 1);
  };

  const handleSubmit = async () => {
    if (!pickupAddress || !deliveryAddress) return;

    const windowRange = windowFor(speed, new Date(), onDate);

    // Check the free-text numbers here, in the sender's language, before the
    // server has to: "2,5" is 2.5 kg, not 2; "abc" is a question, not null.
    const weightKg = parseLocaleNumber(weight);
    if (weightKg !== undefined && (!Number.isFinite(weightKg) || weightKg <= 0)) {
      Alert.alert(t('sender.weightInvalidTitle'), t('sender.weightInvalid'));
      return;
    }
    const maxKg = PACKAGE_SIZES[packageSize].maxKg;
    if (weightKg !== undefined && weightKg > maxKg) {
      Alert.alert(
        t('sender.weightInvalidTitle'),
        packageSize === 'XL' ? t('sender.weightTooHeavyXL', { max: maxKg }) : t('sender.weightTooHeavy', { size: packageSize, max: maxKg }),
      );
      return;
    }
    const valueChf = parseLocaleNumber(declaredValue);
    if (valueChf !== undefined && (!Number.isFinite(valueChf) || valueChf < 0)) {
      Alert.alert(t('sender.valueInvalidTitle'), t('sender.valueInvalid'));
      return;
    }
    if (valueChf !== undefined && valueChf > MAX_DECLARED_VALUE_CHF) {
      Alert.alert(t('sender.valueInvalidTitle'), t('sender.valueTooHigh', { max: MAX_DECLARED_VALUE_CHF }));
      return;
    }

    const input: CreateDeliveryInput = {
      pickupAddress,
      deliveryAddress,
      packageSize,
      packaging,
      packageDescription: description,
      packageWeight: weightKg,
      declaredValue: valueChf,
      budgetCHF: budget,
      deliveryWindowStart: windowRange.start.toISOString(),
      deliveryWindowEnd: windowRange.end.toISOString(),
      recipientEmail: receivedBy === 'me' ? (me?.email ?? recipientEmail).trim() : recipientEmail.trim(),
      ...(receivedBy === 'other' && recipientPhone.trim() && { recipientPhone: recipientPhone.trim() }),
      ...(receivedBy === 'me' && me?.phone && { recipientPhone: me.phone }),
      ...(handoverBy === 'other' && {
        handoverName: handoverName.trim(),
        ...(handoverEmail.trim() && { handoverEmail: handoverEmail.trim() }),
        ...(handoverPhone.trim() && { handoverPhone: handoverPhone.trim() }),
      }),
    };

    try {
      const delivery = await createDelivery.mutateAsync(input);
      const clientSecret = (delivery as any)?.clientSecret as string | null | undefined;

      // Which of the two payment paths a delivery takes is decided here, and
      // until now it was decided silently. A sender who is never asked to pay
      // cannot tell whether the server is in simulated mode, the key is
      // missing, or the sheet failed to open — and neither could anyone
      // debugging it. Say which branch was taken, once, in the dev log.
      if (__DEV__) {
        console.log(
          `[payment] delivery ${delivery?.id} → ${
            clientSecret ? 'REAL (Stripe sheet)' : 'SIMULATED (no clientSecret from server)'
          }`,
        );
      }

      if (clientSecret) {
        // REAL mode: confirm the Stripe TWINT PaymentIntent via the Payment Sheet
        // (TWINT app-switch). The webhook marks the delivery authorised.
        const init = await initPaymentSheet({
          paymentIntentClientSecret: clientSecret,
          merchantDisplayName: 'Shlep',
          allowsDelayedPaymentMethods: false,
          // TWINT leaves the app entirely — the payment is approved in the
          // TWINT app and control has to come back here. Without a returnURL
          // the sheet hands off and never resolves: the money moves and the
          // app sits waiting, which reads to the sender as a failed payment
          // they are inclined to make again.
          returnURL: 'shlep://stripe-redirect',
        });
        if (init.error) {
          if (__DEV__) console.log('[payment] initPaymentSheet failed:', JSON.stringify(init.error));
          Alert.alert('Zahlung konnte nicht geöffnet werden', String(init.error.message));
          navigation.navigate('MyShipments');
          return;
        }
        const sheet = await presentPaymentSheet();
        if (sheet.error) {
          if (__DEV__) console.log('[payment] presentPaymentSheet:', JSON.stringify(sheet.error));
          // Cancelled/failed — delivery exists but unpaid; they can retry later.
          Alert.alert(t('common.error'), sheet.error.message);
          navigation.navigate('MyShipments');
          return;
        }
        Alert.alert(t('sender.createSuccess'));
        navigation.navigate('MyShipments');
      } else {
        // SIM mode: confirm on the simulated TWINT screen.
        navigation.navigate('TwintPayment', {
          deliveryId: delivery.id,
          amountCHF: budget,
          summary: description.trim() || t('sender.delivery'),
        });
      }
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || t('common.error');
      Alert.alert(t('common.error'), msg);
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
          <BackChip onPress={() => (step > 0 ? handleBack() : navigation.goBack())} />
          <Text style={styles.title}>{t('sender.createRequest')}</Text>
          <Pill label={`${step + 1} / 3`} mono tone="sunken" />
        </View>

        {/* Stepper */}
        <Stepper steps={[t('createRequest.stepPackage'), t('createRequest.stepAddress'), t('createRequest.stepPrice')]} current={step + 1} />

        {/* Step 0: Package Details */}
        {step === 0 && (
          <Card style={styles.stepCard}>
            <Text style={styles.sectionTitle}>{t('sender.packageSize')}</Text>
            {/* Two by two, so each size has room for its plain-language
                description instead of four squeezed columns. */}
            <View style={styles.sizeGrid}>
              {SIZES.map((s) => {
                const selected = packageSize === s.key;
                return (
                  <TouchableOpacity
                    key={s.key}
                    activeOpacity={0.85}
                    style={[styles.sizeOption, selected && styles.sizeSelected]}
                    onPress={() => setPackageSize(s.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <View style={styles.sizeHead}>
                      <Feather name="package" size={20} color={selected ? colors.primary : colors.textSecondary} />
                      <Text style={[styles.sizeLabel, selected && styles.sizeLabelSelected]}>{s.key}</Text>
                    </View>
                    <Text style={[styles.sizeDesc, selected && styles.sizeDescSelected]}>{t(s.labelKey)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Input
              label={t('sender.description')}
              value={description}
              onChangeText={setDescription}
              placeholder={t('sender.descriptionPlaceholder')}
              multiline
              error={errors.description}
              testID="create-description"
            />

            {/* Bought something on Ricardo, Tutti, Anibis? Paste the ad. */}
            <TouchableOpacity style={styles.foldRow} onPress={() => setShowListing((v) => !v)} activeOpacity={0.8}>
              <Feather name="link" size={18} color={colors.primary} />
              <Text style={styles.foldText}>{t('ui.marketplaceQuestion')}</Text>
              <Feather name={showListing ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textSecondary} />
            </TouchableOpacity>
            {showListing && (
              <View style={styles.autoFillCard}>
                <Input value={listingText} onChangeText={setListingText} placeholder={t('ui.marketplacePlaceholder')} />
                <Button title={t('ui.autoFill')} onPress={handleAutoFill} variant="outline" style={styles.autoFillButton} />
                {autoFill && (
                  <Text style={styles.autoFillResult}>
                    {t('sender.autoFillResult', { size: autoFill.size, kg: autoFill.weightKg })}
                  </Text>
                )}
              </View>
            )}

            <TouchableOpacity style={styles.foldRow} onPress={() => setShowMore((v) => !v)} activeOpacity={0.8}>
              <Feather name="sliders" size={18} color={colors.primary} />
              <Text style={styles.foldText}>{t('sender.moreDetails')}</Text>
              <Feather name={showMore ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textSecondary} />
            </TouchableOpacity>
            {showMore && (
              <View style={styles.moreBox}>
                {/* Packaging feeds the CO2 figure. Defaults to none. */}
                <Text style={styles.subTitle}>{t('sender.packaging', 'Verpackung')}</Text>
                <View style={styles.packagingRow}>
                  {PACKAGING_OPTIONS.map((o) => {
                    const selected = packaging === o.key;
                    return (
                      <TouchableOpacity
                        key={o.key}
                        activeOpacity={0.85}
                        style={[styles.packagingOption, selected && styles.packagingSelected]}
                        onPress={() => setPackaging(o.key)}
                      >
                        <Text style={[styles.packagingLabel, selected && styles.packagingLabelSelected]}>
                          {t(o.labelKey, o.fallback)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.fieldRow}>
                  <View style={styles.fieldHalf}>
                    <Input label={t('sender.weightEstimate')} value={weight} onChangeText={setWeight} keyboardType="numeric" placeholder="0" />
                  </View>
                  <View style={styles.fieldHalf}>
                    <Input label={t('sender.declaredValue')} value={declaredValue} onChangeText={setDeclaredValue} keyboardType="numeric" placeholder="0" />
                  </View>
                </View>
              </View>
            )}
          </Card>
        )}

        {/* Step 1: Addresses */}
        {step === 1 && (
          <Card style={styles.stepCard}>
            <AddressAutocomplete
              label={t('sender.pickupAddress')}
              onSelect={setPickupAddress}
              placeholder={t('sender.fromLocation')}
              error={errors.pickupAddress}
              testID="create-pickup"
            />

            <AddressAutocomplete
              label={t('sender.deliveryAddress')}
              onSelect={setDeliveryAddress}
              placeholder={t('sender.toLocation')}
              error={errors.deliveryAddress}
              testID="create-dropoff"
            />

            {/* Who hands it over? "Someone else" is the seller when you
                bought something: they get the pickup code by e-mail or SMS
                and need no app. */}
            <Text style={styles.subTitle}>{t('sender.whoHandsOver')}</Text>
            <SegmentedControl
              segments={[
                { key: 'me', label: t('sender.me') },
                { key: 'other', label: t('sender.someoneElse') },
              ]}
              value={handoverBy}
              onChange={(k) => setHandoverBy(k as 'me' | 'other')}
            />
            {handoverBy === 'other' && (
              <View style={styles.personBox}>
                <Text style={styles.fieldHint}>{t('sender.handoverHint')}</Text>
                <Input label={t('sender.handoverName')} value={handoverName} onChangeText={setHandoverName} error={errors.handoverName} testID="create-handover-name" />
                <Input
                  label={t('sender.handoverEmail')}
                  value={handoverEmail}
                  onChangeText={setHandoverEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  error={errors.handoverEmail}
                  testID="create-handover-email"
                />
                <Input
                  label={t('sender.handoverPhone')}
                  value={handoverPhone}
                  onChangeText={setHandoverPhone}
                  keyboardType="phone-pad"
                  placeholder="079 123 45 67"
                  error={errors.handoverPhone}
                />
              </View>
            )}

            <Text style={styles.subTitle}>{t('sender.whoReceives')}</Text>
            <SegmentedControl
              segments={[
                { key: 'me', label: t('sender.me') },
                { key: 'other', label: t('sender.someoneElse') },
              ]}
              value={receivedBy}
              onChange={(k) => setReceivedBy(k as 'me' | 'other')}
            />
            {receivedBy === 'me' ? (
              <Text style={styles.fieldHint}>{t('sender.receiveMeHint', { email: me?.email ?? '' })}</Text>
            ) : (
              <View style={styles.personBox}>
                <Input
                  label={t('sender.recipientEmail')}
                  value={recipientEmail}
                  onChangeText={setRecipientEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="emailAddress"
                  placeholder={t('sender.recipientEmailPlaceholder')}
                  error={errors.recipientEmail}
                  testID="create-recipient-email"
                />
                <Input
                  label={`${t('sender.recipientPhone', 'Telefon der empfangenden Person')} (${t('common.optional', 'optional')})`}
                  value={recipientPhone}
                  onChangeText={setRecipientPhone}
                  keyboardType="phone-pad"
                  autoCorrect={false}
                  textContentType="telephoneNumber"
                  placeholder="079 123 45 67"
                  error={errors.recipientPhone}
                />
                <Text style={styles.fieldHint}>{t('sender.recipientOtherHint')}</Text>
              </View>
            )}

            {pickupAddress && deliveryAddress && (
              <View style={styles.routePreview}>
                <RouteLine from={pickupAddress.label} to={deliveryAddress.label} />
              </View>
            )}
          </Card>
        )}

        {/* Step 2: Budget & Schedule */}
        {step === 2 && (
          <Card style={styles.stepCard}>
            {/* Timing sits above the budget deliberately: how soon it is
                needed is what the price is really responding to. */}
            <Text style={styles.sectionTitle}>{t('timing.title')}</Text>
            <View style={styles.speedRow}>
              {DELIVERY_SPEEDS.map((key) => {
                const selected = speed === key;
                // Offering same-day at 21:00 sets a driver up to fail and a
                // sender up to be disappointed.
                const disabled = key === 'today' && !sameDayStillPossible();
                return (
                  <TouchableOpacity
                    key={key}
                    activeOpacity={0.85}
                    disabled={disabled}
                    testID={`timing-${key}`}
                    style={[
                      styles.speedOption,
                      selected && styles.speedSelected,
                      disabled && styles.speedDisabled,
                    ]}
                    onPress={() => {
                      setSpeed(key);
                      // The day strip appears when 'on_date' is chosen; no
                      // separate open/close state to keep in sync.
                    }}
                  >
                    <Text style={[styles.speedLabel, selected && styles.speedLabelSelected]}>
                      {key === 'on_date' && speed === 'on_date'
                        ? onDate.toLocaleDateString()
                        : t(`timing.${key}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {!sameDayStillPossible() && (
              <Text style={styles.fieldHint}>{t('timing.todayClosed')}</Text>
            )}
            {/* A strip of the next fortnight rather than a native date
                picker. @react-native-community/datetimepicker is a native
                module, so adding it would force a new build on everyone — a
                high price for choosing a day. Nobody schedules a parcel
                months out, and tapping a day is faster than operating a
                picker anyway. */}
            {speed === 'on_date' && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.dayStrip}
              >
                {Array.from({ length: 14 }, (_, i) => {
                  const d = new Date(Date.now() + (i + 1) * 86400000);
                  const chosen = d.toDateString() === onDate.toDateString();
                  return (
                    <TouchableOpacity
                      key={d.toISOString()}
                      activeOpacity={0.85}
                      onPress={() => setOnDate(d)}
                      style={[styles.day, chosen && styles.daySelected]}
                      testID={`timing-day-${i}`}
                    >
                      <Text style={[styles.dayWeekday, chosen && styles.dayTextSelected]}>
                        {d.toLocaleDateString(undefined, { weekday: 'short' })}
                      </Text>
                      <Text style={[styles.dayNumber, chosen && styles.dayTextSelected]}>
                        {d.getDate()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <View>
              <Text style={styles.sliderLabel}>{t('sender.budget')}</Text>
              <Text style={styles.sliderValue}>CHF {budget.toFixed(0)}</Text>
              <Slider
                style={styles.slider}
                minimumValue={5}
                maximumValue={200}
                step={5}
                value={budget}
                onValueChange={setBudget}
                minimumTrackTintColor={colors.primary}
                maximumTrackTintColor={colors.border}
                thumbTintColor={colors.primary}
              />
              <View style={styles.sliderRange}>
                <Text style={styles.sliderRangeText}>CHF 5</Text>
                <Text style={styles.sliderRangeText}>CHF 200</Text>
              </View>
              {errors.budget && <Text style={styles.sliderError}>{errors.budget}</Text>}

              {/* What this would otherwise cost.
                  Senders have no idea what a fair price is — the one real data
                  point we have is a couch table offered at CHF 15, well below
                  what a driver would accept for the detour. An anchor helps
                  them, and showing it even when the post is cheaper is the only
                  version of this worth having. */}
              {priceHint && (
                <View style={styles.compareBox}>
                  <Text style={styles.compareLead}>
                    {t('sender.suggestedPrice', { price: priceHint.suggested })}
                  </Text>
                  <Text
                    style={[
                      styles.compareLine,
                      priceHint.verdict === 'no_advantage' && styles.compareLineWarn,
                    ]}
                  >
                    {priceHint.verdict === 'only_option'
                      ? t('sender.onlyOption')
                      : priceHint.verdict === 'no_advantage'
                        ? t('sender.cheaperElsewhere', {
                            label: priceHint.label,
                            price: priceHint.alt,
                          })
                        : t('sender.cheaperThan', {
                            label: priceHint.label,
                            price: priceHint.alt,
                          })}
                  </Text>
                </View>
              )}

              <View style={styles.breakdown}>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>{t('createRequestExtra.platformFee')}</Text>
                  <Text style={styles.breakdownValue}>CHF {Math.max(budget * 0.09, 1.5).toFixed(2)}</Text>
                </View>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>{t('createRequestExtra.driverReceives')}</Text>
                  <Text style={[styles.breakdownValue, styles.breakdownValueHighlight]}>
                    CHF {(budget - Math.max(budget * 0.09, 1.5)).toFixed(2)}
                  </Text>
                </View>
              </View>
            </View>

            <Input
              label={t('sender.specialInstructions')}
              value={instructions}
              onChangeText={setInstructions}
              placeholder={t('sender.specialInstructions')}
              multiline
            />

            <TouchableOpacity
              style={styles.ruleBox}
              onPress={() => setCodeRuleOk((v) => !v)}
              activeOpacity={0.8}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: codeRuleOk }}
              aria-checked={codeRuleOk}
              testID="code-rule-sender"
            >
              <View style={[styles.ruleCheck, codeRuleOk && styles.ruleCheckOn]}>
                {codeRuleOk && <Feather name="check" size={14} color={colors.textInverse} />}
              </View>
              <View style={styles.flex}>
                <Text style={styles.ruleTitle}>{t('codeRule.senderTitle')}</Text>
                <Text style={styles.ruleText}>{t('codeRule.senderBody')}</Text>
              </View>
            </TouchableOpacity>
          </Card>
        )}

        {/* Navigation buttons */}
        <View style={styles.buttons}>
          {step > 0 && (
            <Button title={t('common.back')} onPress={handleBack} variant="outline" style={styles.backButton} />
          )}
          <Button
            title={step === 2 ? t('sender.createRequest') : `${t('common.next')}  →`}
            onPress={handleNext}
            loading={createDelivery.isPending}
            disabled={step === 2 && !codeRuleOk}
            style={styles.nextButton}
            testID={step === 2 ? 'create-submit' : 'create-next'}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  ruleBox: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: colors.signalSoft,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  ruleCheck: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.signalText,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  ruleCheckOn: { backgroundColor: colors.signalText, borderColor: colors.signalText },
  ruleTitle: { ...typography.body, fontWeight: '600', color: colors.signalText },
  ruleText: { ...typography.body, color: colors.signalText, marginTop: 2 },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    ...typography.h2,
    color: colors.text,
    flex: 1,
    marginLeft: spacing.sm,
  },
  stepCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.text,
  },
  autoFillCard: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSunken,
    gap: spacing.sm,
  },
  autoFillLabel: {
    ...typography.bodySmall,
    fontFamily: typography.bodyStrong.fontFamily,
    color: colors.textSecondary,
  },
  autoFillButton: {
    alignSelf: 'flex-start',
  },
  autoFillResult: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  autoFillMono: {
    fontFamily: typography.figure.fontFamily,
    color: colors.primary,
  },
  fieldHint: {
    ...typography.caption,
    color: colors.textLight,
    marginTop: -spacing.xs,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-end',
  },
  fieldHalf: {
    flex: 1,
  },
  monoInput: {
    fontFamily: typography.figure.fontFamily,
  },
  contactToggle: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  contactTab: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  contactTabOn: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceSelected,
  },
  contactTabText: {
    ...typography.bodyStrong,
    color: colors.textSecondary,
  },
  contactTabTextOn: {
    color: colors.primary,
  },
  packagingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  packagingOption: {
    // Two per row, whatever the labels say. Content-sized chips gave four
    // different widths and a ragged grid; this holds in DE, FR and IT alike.
    width: '48%',
    minHeight: 56,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  packagingSelected: {
    borderColor: colors.primary,
    // Was primaryLight with primary text: 1.33 contrast, effectively invisible.
    // Now the same selected treatment as the size tiles above — 5.69.
    backgroundColor: colors.surfaceSelected,
  },
  packagingLabel: {
    ...typography.bodySmall,
    fontFamily: typography.bodyStrong.fontFamily,
    color: colors.text,
  },
  packagingLabelSelected: {
    color: colors.primary,
  },
  packagingHint: {
    ...typography.caption,
    color: colors.impactText,
    marginTop: spacing.xxs,
  },
  speedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  speedOption: {
    width: '48%',
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  speedSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceSelected,
  },
  speedDisabled: {
    opacity: 0.4,
  },
  dayStrip: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  day: {
    minWidth: 54,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  daySelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceSelected,
  },
  dayWeekday: {
    ...typography.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  dayNumber: {
    ...typography.figure,
    fontSize: 17,
    color: colors.text,
  },
  dayTextSelected: {
    color: colors.primary,
  },
  speedLabel: {
    ...typography.bodyStrong,
    color: colors.text,
    textAlign: 'center',
  },
  speedLabelSelected: {
    color: colors.primary,
  },
  packagingHintSelected: {
    color: colors.impactText,
  },
  sizeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  sizeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  foldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  foldText: {
    ...typography.bodyStrong,
    color: colors.text,
    flex: 1,
  },
  moreBox: {
    gap: spacing.md,
  },
  personBox: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  subTitle: {
    ...typography.bodyStrong,
    color: colors.text,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sizeOption: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
    minHeight: 92,
  },
  sizeSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceSelected,
  },
  sizeLabel: {
    ...typography.h3,
    color: colors.textSecondary,
  },
  sizeLabelSelected: {
    color: colors.primary,
  },
  sizeDesc: {
    ...typography.bodySmall,
    color: colors.textSecondary,
  },
  sizeDescSelected: {
    color: colors.primaryDark,
  },
  routePreview: {
    marginTop: spacing.xs,
    padding: spacing.md,
    backgroundColor: colors.surfaceSunken,
    borderRadius: borderRadius.lg,
  },
  sliderLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontFamily: typography.bodyStrong.fontFamily,
    marginBottom: spacing.xs,
  },
  sliderValue: {
    ...typography.figureLg,
    color: colors.primary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  slider: {
    width: '100%',
    height: 40,
  },
  sliderRange: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sliderRangeText: {
    ...typography.caption,
    fontFamily: typography.figure.fontFamily,
    color: colors.textLight,
  },
  sliderError: {
    ...typography.bodySmall,
    color: colors.error,
    marginTop: spacing.xs,
  },
  compareBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSunken,
    borderRadius: borderRadius.lg,
    gap: spacing.xs,
  },
  compareLead: {
    ...typography.bodySmall,
    color: colors.text,
    fontFamily: typography.bodyStrong.fontFamily,
  },
  compareLine: {
    ...typography.caption,
    color: colors.impact,
  },
  compareLineWarn: {
    color: colors.textSecondary,
  },
  breakdown: {
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSunken,
    borderRadius: borderRadius.lg,
    gap: spacing.xs,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.md,
  },
  breakdownLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    // Take the slack, so the amount is never pushed into the label.
    flex: 1,
  },
  breakdownValue: {
    ...typography.figure,
    fontSize: 15,
    color: colors.text,
    flexShrink: 0,
  },
  breakdownValueHighlight: {
    color: colors.primary,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  backButton: {
    flex: 1,
  },
  nextButton: {
    flex: 2,
  },
});
