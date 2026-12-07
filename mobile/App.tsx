import './global.css';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { AuthProvider } from './src/auth/AuthProvider';
import { AppStoreProvider } from './src/state/AppStore';
import { MapScreen } from './src/MapScreen';

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <AppStoreProvider>
            <MapScreen />
          </AppStoreProvider>
        </AuthProvider>
        <PortalHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
