import type { TFunction } from 'i18next';
import { Alert } from './alert';
import { api } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { ApiResponse, User } from '@peerdeliver/shared';

/**
 * Before a driver takes on their first delivery or publishes their first
 * route, they confirm the payment rule on its own: "no delivery code from the
 * recipient, no payment". It is in the terms too, but a rule that can cost a
 * driver their pay must not live only in the small print (unusual-clause rule).
 *
 * Resolves true when the rule is (now) confirmed, false if they backed out.
 * The server enforces the same thing (CODE_RULE_REQUIRED).
 */
export function ensureCodeRule(t: TFunction): Promise<boolean> {
  const { user, setUser } = useAuthStore.getState();
  if (user?.codeRuleAcceptedAt) return Promise.resolve(true);
  return new Promise((resolve) => {
    Alert.alert(t('codeRule.title'), t('codeRule.body'), [
      { text: t('common.back'), style: 'cancel', onPress: () => resolve(false) },
      {
        text: t('codeRule.confirm'),
        onPress: async () => {
          try {
            const { data } = await api.post<ApiResponse<User>>('/users/code-rule');
            if (data.data) setUser(data.data);
            resolve(true);
          } catch {
            resolve(false);
          }
        },
      },
    ]);
  });
}
