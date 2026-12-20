import { Platform } from 'react-native';
import * as Location from 'expo-location';
import type { TFunction } from 'i18next';
import { Alert } from './alert';

/**
 * The "prominent disclosure" Google Play requires before an app asks for
 * background location: in the app's own words, before the system prompt,
 * saying what is collected, that it continues when the app is closed or not
 * in use, and why. Apple asks the same in spirit (5.1.1). Shown only when the
 * permission has not been granted yet; declining keeps foreground tracking.
 *
 * Resolves true if the driver agreed (the system prompt may follow), false
 * otherwise.
 */
export async function discloseBackgroundLocation(t: TFunction): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Location.getBackgroundPermissionsAsync();
    if (current.status === 'granted') return true;
    if (!current.canAskAgain) return false;
  } catch {
    return false;
  }
  return new Promise((resolve) => {
    Alert.alert(t('location.disclosureTitle'), t('location.disclosureBody'), [
      { text: t('location.disclosureDecline'), style: 'cancel', onPress: () => resolve(false) },
      { text: t('location.disclosureAccept'), onPress: () => resolve(true) },
    ]);
  });
}
