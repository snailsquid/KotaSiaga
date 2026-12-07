import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CATEGORIES, CATEGORY_ORDER } from '../domain/categories';
import { clock } from '../domain/format';
import { filterCount, isActive, matchesFilter, useStore } from '../state/AppStore';
import { elevation1, riskColors, theme } from '../theme/theme';
import { Badge } from './ui/badge';
import { Text } from './ui/text';

const c = theme.colors;

export function FilterRow() {
  const s = useStore();
  const n = filterCount(s.filters);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="toolbar"
      accessibilityLabel="Filter laporan"
      keyboardShouldPersistTaps="handled"
    >
      <View>
        <Pressable
          hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
          onPress={() => s.go({ view: 'filter' })}
          accessibilityRole="button"
          accessibilityState={{ selected: n > 0 }}
          accessibilityLabel={n > 0 ? `Filter, ${n} aktif` : 'Filter'}
          android_ripple={{ color: c.surfaceContainerHighest }}
          style={[styles.chip, elevation1, { backgroundColor: n > 0 ? c.secondaryContainer : c.surfaceContainerLow }]}
        >
          <MaterialCommunityIcons name="tune" size={18} color={n > 0 ? c.onSecondaryContainer : c.onSurfaceVariant} />
          <Text variant="labelLarge" style={{ color: n > 0 ? c.onSecondaryContainer : c.onSurface }}>
            Filter
          </Text>
        </Pressable>
        {n > 0 ? (
          <View style={styles.count} accessibilityElementsHidden importantForAccessibility="no">
            <Text variant="labelSmall" style={{ color: c.onPrimary }}>
              {n}
            </Text>
          </View>
        ) : null}
      </View>
      {CATEGORY_ORDER.map((k) => {
        const on = s.filters.cats.includes(k);
        return (
          <Pressable
            key={k}
            hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
            onPress={() => s.setFilters({ ...s.filters, cats: on ? s.filters.cats.filter((x) => x !== k) : [...s.filters.cats, k] })}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            android_ripple={{ color: c.surfaceContainerHighest }}
            style={[styles.chip, elevation1, { backgroundColor: on ? c.secondaryContainer : c.surfaceContainerLow }]}
          >
            {on ? <MaterialCommunityIcons name="check" size={16} color={c.onSecondaryContainer} /> : null}
            <Text variant="labelLarge" style={{ color: on ? c.onSecondaryContainer : c.onSurface }}>
              {CATEGORIES[k].label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function StatusStrip() {
  const s = useStore();
  const m = s.data.meta;
  const active = s.data.reports.filter((r) => isActive(r));
  const shown = active.filter((r) => matchesFilter(r, s.filters));
  const filtered = filterCount(s.filters) > 0;

  let text: string | null = m ? `Diperbarui ${clock(m.updated_at)}` : null;
  let bg: string = c.surfaceContainer;
  let fg: string = c.onSurface;
  let a11yAlert = false;
  if (!s.online) {
    text = `Tidak ada koneksi. Menampilkan data terakhir${m ? ' ' + clock(m.updated_at).slice(0, 5) : ''}.`;
    bg = c.inverseSurface;
    fg = c.inverseOnSurface;
    a11yAlert = true;
  } else if (m?.stale) {
    text = 'Sebagian data mungkin tidak terbaru';
    bg = riskColors.caution.container;
    fg = riskColors.caution.onContainer;
    a11yAlert = true;
  }

  return (
    <View style={styles.strip}>
      {filtered ? (
        <View style={[styles.pill, { backgroundColor: c.surfaceContainer, flexDirection: 'row', alignItems: 'center', paddingRight: 0 }]}>
          <Text variant="labelMedium">
            Menampilkan {shown.length} dari {active.length} laporan
          </Text>
          <Pressable
            onPress={() => s.setFilters({ cats: [], status: 'all' })}
            accessibilityRole="button"
            accessibilityLabel="Hapus filter"
            android_ripple={{ color: c.surfaceContainerHighest }}
            style={styles.clear}
          >
            <Text variant="labelMedium" style={{ color: c.primary }}>
              Hapus
            </Text>
          </Pressable>
        </View>
      ) : null}
      {text && (!filtered || a11yAlert) ? (
        <View style={[styles.pill, { backgroundColor: bg }]} accessibilityLiveRegion={a11yAlert ? 'polite' : 'none'} accessibilityRole={a11yAlert ? 'alert' : 'text'}>
          <Text variant="labelMedium" style={{ color: fg }}>
            {text}
          </Text>
        </View>
      ) : null}
      {m?.source === 'mock' && !filtered ? (
        <Badge variant="inverse" accessibilityLabel="Data demo, bukan data asli" className="px-2 py-0.5">
          <Text variant="labelSmall" className="text-inverse-foreground">
            MOCK
          </Text>
        </Badge>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, gap: 8, paddingVertical: 4, alignItems: 'center' },
  chip: { height: 32, borderRadius: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  count: { position: 'absolute', right: -4, top: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, flexWrap: 'wrap' },
  pill: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, ...elevation1 },
  clear: { minHeight: 32, minWidth: 48, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center', borderRadius: 16 },
});
