import React, { forwardRef } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthProvider';
import { useStore } from '../state/AppStore';
import { elevation3, theme } from '../theme/theme';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { Text } from './ui/text';

export const SEARCH_BAR_HEIGHT = 56;

export const SearchBar = forwardRef<TextInputInstance, { query: string; onQuery: (q: string) => void; onMenu: () => void }>(function SearchBar(
  { query, onQuery, onMenu },
  inputRef,
) {
  const s = useStore();
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const view = s.nav.current.view;
  const isHome = view === 'home';
  const placeName =
    view === 'place' ? (s.nav.current as any).place.name : view === 'route' || view === 'route_detail' ? (s.nav.current as any).dest.name : null;
  const c = theme.colors;

  return (
    <View style={[styles.bar, { top: insets.top + 8 }]}>
      {isHome ? (
        <Button variant="ghost" size="iconLg" onPress={onMenu} accessibilityLabel="Menu">
          <MaterialCommunityIcons name="menu" size={24} color={c.onSurfaceVariant} />
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="iconLg"
          onPress={() => {
            if (inputRef && typeof inputRef !== 'function') inputRef.current?.blur();
            if (view === 'search') onQuery('');
            s.back();
          }}
          accessibilityLabel="Kembali"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={c.onSurfaceVariant} />
        </Button>
      )}
      <TextInput
        ref={inputRef}
        value={view === 'search' ? query : ''}
        onChangeText={onQuery}
        placeholder={placeName ?? 'Cari tempat atau laporan'}
        placeholderTextColor={c.onSurfaceVariant}
        accessibilityLabel="Cari tempat atau laporan"
        onFocus={() => {
          if (view !== 'search') s.go({ view: 'search' });
        }}
        returnKeyType="search"
        style={styles.input}
      />
      <Pressable
        onPress={() => {
          s.need({ type: 'alerts' }, 'melihat notifikasi');
        }}
        accessibilityRole="button"
        accessibilityLabel={auth.signedIn ? `Notifikasi dan akun, ${s.unread} belum dibaca` : 'Masuk'}
        android_ripple={{ color: c.surfaceContainerHighest, borderless: true }}
        style={styles.avatarBtn}
      >
        <View>
          {auth.signedIn ? (
            <Avatar alt={auth.user?.name ?? 'Akun'} className="h-[30px] w-[30px]">
              <AvatarFallback>
                <Text variant="labelMedium" className="text-primary-foreground">
                  {(auth.user?.name ?? 'W').slice(0, 1).toUpperCase()}
                </Text>
              </AvatarFallback>
            </Avatar>
          ) : (
            <MaterialCommunityIcons name="account-circle" size={34} color={c.onSurfaceVariant} />
          )}
          {auth.signedIn && s.unread > 0 ? (
            <View style={styles.badge}>
              <Text variant="labelSmall" style={{ color: c.onError, fontSize: 10, lineHeight: 14 }}>
                {s.unread}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: SEARCH_BAR_HEIGHT,
    borderRadius: 28,
    backgroundColor: theme.colors.surfaceContainerHigh,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    gap: 4,
    ...elevation3,
  },
  input: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 24, letterSpacing: 0.5, color: theme.colors.onSurface, paddingVertical: 0 },
  avatarBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -6, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: theme.colors.error, alignItems: 'center', justifyContent: 'center' },
});
