import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { ApiResponse, User } from '@peerdeliver/shared';
import { Button } from '../../components/ui';
import { api } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { useLogout } from '../../queries/auth';
import { apiErrorMessage } from '../../utils/apiError';
import { colors, spacing, typography, borderRadius, fonts } from '../../theme';

/**
 * Shown instead of the app when the terms have changed since this account
 * last accepted them (user.termsVersion !== TERMS_VERSION). Accounts created
 * before consent was recorded land here too, so every active account ends up
 * with a record of which terms it accepted, and an explicit yes to decisions
 * taken by rule (Art. 21 DSG).
 */
export function TermsUpdateScreen({ navigation }: any) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useLogout();
  const [agreed, setAgreed] = useState(false);
  const [agreedAuto, setAgreedAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const accept = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const { data } = await api.post<ApiResponse<User>>('/users/terms', {
        acceptTerms: true,
        acceptAutomatedDecisions: true,
      });
      if (data.data) setUser(data.data);
    } catch (err) {
      setError(apiErrorMessage(err) ?? t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const box = (on: boolean, toggle: () => void, label: string, testID: string, links?: boolean) => (
    <View style={styles.row}>
      <TouchableOpacity
        style={[styles.checkbox, on && styles.checkboxOn]}
        onPress={toggle}
        activeOpacity={0.7}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        aria-checked={on}
        accessibilityLabel={label}
        testID={testID}
      >
        {on && <Feather name="check" size={14} color={colors.textInverse} />}
      </TouchableOpacity>
      <Text style={styles.rowText}>
        {label}
        {links ? (
          <>
            {' '}
            <Text style={styles.link} onPress={() => navigation.navigate('LegalDoc', { doc: 'terms' })}>
              {t('settings.terms')}
            </Text>
            {'  ·  '}
            <Text style={styles.link} onPress={() => navigation.navigate('LegalDoc', { doc: 'privacy' })}>
              {t('settings.privacy')}
            </Text>
          </>
        ) : null}
      </Text>
    </View>
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}
    >
      <Text style={styles.title}>{t('termsUpdate.title')}</Text>
      <Text style={styles.body}>{t('termsUpdate.intro')}</Text>

      <View style={styles.rule}>
        <Feather name="shield" size={16} color={colors.signalText} />
        <Text style={styles.ruleText}>{t('termsUpdate.rule')}</Text>
      </View>

      {box(agreed, () => setAgreed((v) => !v), t('legal.agree'), 'terms-update-agree', true)}
      {box(agreedAuto, () => setAgreedAuto((v) => !v), t('legal.agreeAutomated'), 'terms-update-automated')}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button
        title={t('termsUpdate.accept')}
        onPress={accept}
        loading={busy}
        disabled={!agreed || !agreedAuto}
        style={styles.button}
        testID="terms-update-accept"
      />
      <TouchableOpacity onPress={() => logout.mutate()} style={styles.logout}>
        <Text style={styles.logoutText}>{t('termsUpdate.logout')}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg },
  title: { ...typography.h2, color: colors.text },
  body: { ...typography.body, color: colors.textSecondary, marginTop: spacing.sm },
  rule: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: colors.signalSoft,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
  ruleText: { ...typography.body, color: colors.signalText, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: borderRadius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  rowText: { ...typography.bodySmall, color: colors.textSecondary, flex: 1 },
  link: { ...typography.bodySmall, color: colors.primary, fontFamily: fonts.bodySemi },
  error: { ...typography.bodySmall, color: colors.error, marginBottom: spacing.sm },
  button: { marginTop: spacing.md },
  logout: { alignItems: 'center', marginTop: spacing.lg },
  logoutText: { ...typography.bodySmall, color: colors.textSecondary },
});
