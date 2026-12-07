import React, { useRef } from 'react';
import { Linking, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useStore } from '../state/AppStore';
import { elevation3, riskColors, theme } from '../theme/theme';
import type { Layers } from '../state/types';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Separator } from './ui/separator';
import { Text } from './ui/text';

const c = theme.colors;

export function MapControls({ sheetTop, visible, showLapor, layersOpen, onToggleLayers }: { sheetTop: SharedValue<number>; visible: boolean; showLapor: boolean; layersOpen: boolean; onToggleLayers: () => void }) {
  const s = useStore();
  const { height } = useWindowDimensions();
  const follow = useRef(false);
  const style = useAnimatedStyle(() => ({ bottom: Math.max(0, height - sheetTop.value) + 16 }));

  if (!visible) return null;

  const locate = () => {
    if (s.location === 'denied') {
      s.showToast('Izinkan lokasi di Pengaturan', { label: 'Buka Pengaturan', onPress: () => Linking.openSettings() });
      return;
    }
    if (s.location === 'unknown') {
      s.go({ view: 'location_intro' });
      return;
    }
    if (!s.me) return;
    s.mapApi.current?.flyTo(s.me, true);
    if (follow.current) s.showToast('Mengikuti lokasimu');
    follow.current = !follow.current;
  };

  return (
    <Animated.View style={[styles.wrap, style]} pointerEvents="box-none">
      <Button
        variant="surface"
        size="fabSm"
        onPress={onToggleLayers}
        accessibilityLabel="Lapisan peta"
        accessibilityState={{ expanded: layersOpen }}
        style={[styles.small, elevation3]}
      >
        <MaterialCommunityIcons name="layers" size={22} color={c.onSurfaceVariant} />
      </Button>
      <Button
        variant="surface"
        size="fab"
        onPress={locate}
        accessibilityLabel="Lokasi saya"
        style={elevation3}
      >
        <MaterialCommunityIcons name="crosshairs-gps" size={24} color={c.primary} />
      </Button>
      {showLapor ? (
        <Button
          variant="tonal"
          size="fabExtended"
          onPress={() => s.go({ view: 'quick' })}
          accessibilityLabel="Lapor kejadian"
          style={elevation3}
        >
          <MaterialCommunityIcons name="map-marker-plus-outline" size={22} color={c.onPrimaryContainer} />
          <Text variant="labelLarge" style={{ color: c.onPrimaryContainer }}>
            Lapor
          </Text>
        </Button>
      ) : null}
    </Animated.View>
  );
}

const LAYER_ROWS: { key: keyof Layers; label: string; unavailable?: boolean }[] = [
  { key: 'risk', label: 'Area risiko' },
  { key: 'reports', label: 'Laporan warga' },
  { key: 'disasters', label: 'Sinyal bencana' },
  { key: 'tourism', label: 'Destinasi wisata (JelajahLokal)' },
  { key: 'donor', label: 'Kegiatan donor darah (DonorKita)' },
];

export function LayersMenu({ sheetTop, onClose }: { sheetTop: SharedValue<number>; onClose: () => void }) {
  const s = useStore();
  const { height } = useWindowDimensions();
  const style = useAnimatedStyle(() => ({ bottom: Math.max(0, height - sheetTop.value) + 16 + 60 }));
  return (
    <>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Tutup lapisan peta" />
      <Animated.View style={[styles.layers, style]} accessibilityViewIsModal>
        {LAYER_ROWS.map((row) => {
          const unavailable = row.unavailable || (row.key === 'tourism' && s.points.monitorError) || (row.key === 'donor' && s.points.destinationError);
          const checked = s.layers[row.key] && !unavailable;
          const toggle = () => {
            if (!unavailable) s.setLayers({ ...s.layers, [row.key]: !s.layers[row.key] });
          };
          return (
            <Pressable
              key={row.key}
              onPress={toggle}
              disabled={unavailable}
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: unavailable }}
              android_ripple={{ color: c.surfaceContainerHighest }}
              style={[styles.layerRow, unavailable && { opacity: 0.5 }]}
            >
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Checkbox checked={checked} disabled={unavailable} onCheckedChange={toggle} />
              </View>
              <Text variant="labelLarge" className="flex-1 text-left">
                {unavailable ? `${row.label} · Data belum tersedia` : row.label}
              </Text>
            </Pressable>
          );
        })}
        <Separator className="my-2" />
        <View style={styles.legend} accessible accessibilityLabel="Keterangan: lingkaran terisi berarti sudah dipastikan warga. Lingkaran putus-putus berarti perlu dipastikan. Oranye berarti Waspada. Merah berarti Bahaya.">
          <LegendRow swatch={<View style={[styles.dot, { backgroundColor: c.inverseSurface, borderColor: '#FFF', borderStyle: 'solid' }]} />} text="Sudah dipastikan warga" />
          <LegendRow swatch={<View style={[styles.dot, { backgroundColor: '#FFF', borderColor: c.onSurfaceVariant, borderStyle: 'dashed' }]} />} text="Perlu dipastikan" />
          <LegendRow swatch={<View style={[styles.dot, { backgroundColor: c.primaryContainer, borderColor: c.primary, borderStyle: 'dashed' }]} />} text="Laporanmu" />
          <LegendRow swatch={<View style={[styles.line, { backgroundColor: riskColors.caution.line }]} />} text="Waspada (jalan atau area)" />
          <LegendRow swatch={<View style={[styles.line, { backgroundColor: riskColors.danger.line }]} />} text="Bahaya (jalan atau area)" />
        </View>
      </Animated.View>
    </>
  );
}

function LegendRow({ swatch, text }: { swatch: React.ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 22, alignItems: 'center' }}>{swatch}</View>
      <Text variant="bodySmall" style={{ color: c.onSurfaceVariant }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 16, alignItems: 'flex-end', gap: 16 },
  small: { marginRight: 8 },
  layers: {
    position: 'absolute',
    right: 72,
    width: 248,
    backgroundColor: c.surfaceContainer,
    borderRadius: 12,
    paddingVertical: 8,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  layerRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12 },
  legend: { gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  line: { width: 22, height: 5, borderRadius: 3 },
});
