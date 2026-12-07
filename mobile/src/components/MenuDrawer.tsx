import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiService } from '../api/ApiService';
import type { MockScenario } from '../api/types';
import { useStore } from '../state/AppStore';
import { theme } from '../theme/theme';
import { Separator } from './ui/separator';
import { Text } from './ui/text';

const SCENARIOS: { key: string; name: MockScenario | 'offline'; label: string; upstream?: 'tourism' | 'health' }[] = [
  { key: 'rain_storm', name: 'rain_storm', label: 'Hujan badai di dekatku' },
  { key: 'flood_verified', name: 'flood_verified', label: 'Banjir terverifikasi' },
  { key: 'road_closure', name: 'road_closure', label: 'Jalan ditutup' },
  { key: 'event_crowd', name: 'event_crowd', label: 'Keramaian' },
  { key: 'disaster_signal', name: 'disaster_signal', label: 'Sinyal bencana' },
  { key: 'upstream_down', name: 'upstream_down', label: 'Sumber data mati (stale)' },
  { key: 'tourism_down', name: 'upstream_down', upstream: 'tourism', label: 'JelajahLokal mati (stale)' },
  { key: 'health_down', name: 'upstream_down', upstream: 'health', label: 'DonorKita mati (stale)' },
  { key: 'offline', name: 'offline', label: 'Tidak ada koneksi (aktif/nonaktif)' },
  { key: 'recover', name: 'recover', label: 'Pulihkan' },
  { key: 'reset', name: 'reset', label: 'Reset data demo' },
];

function DrawerRow({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      android_ripple={{ color: theme.colors.surfaceContainerHighest }}
      className="min-h-[48px] flex-row items-center gap-3 rounded-full px-4 py-3 active:bg-surface-highest"
    >
      <MaterialCommunityIcons name={icon as any} size={22} color={theme.colors.onSurfaceVariant} />
      <Text variant="labelLarge" className="flex-1 text-foreground">
        {label}
      </Text>
    </Pressable>
  );
}

export function MenuDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const w = Math.min(320, width - 56);
  const x = useRef(new Animated.Value(-w)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      Animated.timing(x, { toValue: open ? 0 : -w, duration: reduce ? 0 : 220, useNativeDriver: true }).start();
    });
  }, [open, w, x]);

  if (!open) return null;

  const pick = (fn: () => void) => () => {
    onClose();
    fn();
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.backdrop }]} onPress={onClose} accessibilityLabel="Tutup menu" />
      <Animated.View style={[styles.drawer, { width: w, paddingTop: insets.top + 12, transform: [{ translateX: x }] }]} accessibilityViewIsModal>
        <ScrollView>
          <Text variant="titleSmall" style={styles.title}>
            KotaSiaga
          </Text>
          <DrawerRow icon="bell-outline" label="Notifikasi" onPress={pick(() => s.need({ type: 'alerts' }, 'melihat notifikasi'))} />
          <DrawerRow icon="map-marker-radius-outline" label="Area pantauan" onPress={pick(() => s.need({ type: 'subscriptions' }, 'memantau area'))} />
          <DrawerRow icon="format-list-bulleted" label="Laporan di sekitar" onPress={pick(() => s.go({ view: 'list' }))} />
          <DrawerRow icon="information-outline" label="Tentang aplikasi" onPress={pick(() => s.go({ view: 'about' }))} />
          {ApiService.isMock ? (
            <>
              <Separator className="my-2" />
              <Text variant="titleSmall" style={styles.title}>
                Mode demo (MOCK)
              </Text>
              {SCENARIOS.map((sc) => (
                <DrawerRow
                  key={sc.key}
                  icon="play-circle-outline"
                  label={sc.label}
                  onPress={pick(() => {
                    ApiService.mockScenario(sc.name, s.me ?? undefined, sc.upstream)
                      .then(() => {
                        s.showToast(`Skenario: ${sc.label}`);
                        s.refreshAll();
                      })
                      .catch(() => s.showToast('Skenario gagal dijalankan'));
                  })}
                />
              ))}
            </>
          ) : null}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: theme.colors.surfaceContainerLow,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    paddingHorizontal: 12,
  },
  title: { paddingHorizontal: 16, paddingVertical: 16, color: theme.colors.onSurfaceVariant },
});
