import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { useAuthStore } from '../stores/authStore';
import { AuthStack } from './AuthStack';
import { MainTabs } from './MainTabs';
import { LoadingSpinner } from '../components/ui';
import { registerForPush } from '../services/pushNotifications';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { TERMS_VERSION } from '@peerdeliver/shared';
import { TermsUpdateScreen } from '../screens/auth/TermsUpdateScreen';
import { LegalDocScreen } from '../screens/legal/LegalDocScreen';

const TermsStack = createNativeStackNavigator();

/** The app is closed until the current terms are accepted. */
function TermsGate() {
  return (
    <TermsStack.Navigator screenOptions={{ headerShown: false }}>
      <TermsStack.Screen name="TermsUpdate" component={TermsUpdateScreen} />
      <TermsStack.Screen name="LegalDoc" component={LegalDocScreen} options={{ presentation: 'modal' }} />
    </TermsStack.Navigator>
  );
}

export function RootNavigator() {
  const { isAuthenticated, isLoading, loadTokens, user } = useAuthStore();
  // Terms changed since this account last accepted them (or it never did).
  const needsTerms = isAuthenticated && !!user && user.termsVersion !== TERMS_VERSION;

  useEffect(() => {
    loadTokens();
  }, []);

  // Register for push only once signed in. Prompting before there is an account
  // asks permission for something the user cannot receive yet — and iOS allows
  // the prompt only once, so a decline at that point would be permanent.
  useEffect(() => {
    if (!isAuthenticated) return;
    void registerForPush();
  }, [isAuthenticated]);

  if (isLoading) {
    return <LoadingSpinner />;
  }

  return (
    <NavigationContainer>
      {!isAuthenticated ? <AuthStack /> : needsTerms ? <TermsGate /> : <MainTabs />}
    </NavigationContainer>
  );
}
