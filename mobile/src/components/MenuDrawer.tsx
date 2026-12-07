import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Divider, Drawer, Switch, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiService } from '../api/ApiService';
import type { MockScenario } from '../api/types';
import { useStore } from '../state/AppStore';
import type { SheetEntry } from '../state/types';
import { theme } from '../theme/theme';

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

/** Side drawer from ≡ (spec §3.4). Overlays the map, closes on tap outside. */
export function MenuDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore();
  const [osrm, setOsrm] = useState(ApiService.mockOsrm);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const w = Math.min(320, width - 56);
  const x = useRef(new Animated.Value(-w)).current;

  useEffect(() => {
    if (open) setOsrm(ApiService.mockOsrm);
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      Animated.timing(x, { toValue: open ? 0 : -w, duration: reduce ? 0 : 220, useNativeDriver: true }).start();
    });
  }, [open, w, x]);

  if (!open) return null;

  const pick = (fn: () => void) => () => {
    onClose();
    fn();
  };

  const toggleOsrm = (next: boolean) => {
    ApiService.setMockOsrm(next);
    setOsrm(next);
    const cur = s.nav.current;
    if (cur.view === 'route' || cur.view === 'route_detail') {
      if (cur.view === 'route') s.dispatch({ type: 'patch', patch: { selected: undefined } as Partial<SheetEntry> });
      const origin = cur.origin ?? s.me ?? s.focus;
      s.loadRoutes(origin, cur.dest);
    }
    s.showToast(next ? 'Rute jalan asli (OSRM) aktif' : 'Rute jalan asli (OSRM) nonaktif');
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.backdrop }]} onPress={onClose} accessibilityLabel="Tutup menu" />
      <Animated.View style={[styles.drawer, { width: w, paddingTop: insets.top + 12, transform: [{ translateX: x }] }]} accessibilityViewIsModal>
        <ScrollView>
          <Text variant="titleSmall" style={styles.title}>
            KotaSiaga
          </Text>
          <Drawer.Item icon="bell-outline" label="Notifikasi" onPress={pick(() => s.need({ type: 'alerts' }, 'melihat notifikasi'))} />
          <Drawer.Item icon="map-marker-radius-outline" label="Area pantauan" onPress={pick(() => s.need({ type: 'subscriptions' }, 'memantau area'))} />
          <Drawer.Item icon="format-list-bulleted" label="Laporan di sekitar" onPress={pick(() => s.go({ view: 'list' }))} />
          <Drawer.Item icon="information-outline" label="Tentang aplikasi" onPress={pick(() => s.go({ view: 'about' }))} />
          {ApiService.isMock ? (
            <>
              <Divider style={{ marginVertical: 8 }} />
              <Text variant="titleSmall" style={styles.title}>
                Mode demo (MOCK)
              </Text>
              <Pressable
                style={styles.switchRow}
                onPress={() => toggleOsrm(!osrm)}
                accessibilityRole="switch"
                accessibilityState={{ checked: osrm }}
                accessibilityLabel="Rute ikuti jalan asli (OSRM)"
              >
                <View style={{ flex: 1 }}>
                  <Text variant="bodyMedium">Rute ikuti jalan asli (OSRM)</Text>
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {osrm ? 'Pakai jalan asli, risiko tetap mock' : 'Garis rute simulasi (offline)'}
                  </Text>
                </View>
                <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Switch value={osrm} onValueChange={toggleOsrm} />
                </View>
              </Pressable>
              {SCENARIOS.map((sc) => (
                <Drawer.Item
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
});
