import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { Point, ReportCategory } from '../api/types';
import { CATEGORIES, CATEGORY_ORDER, DUPLICATE_RADIUS_M } from '../domain/categories';
import { distanceM } from '../domain/geo';
import { ago, formatDistance } from '../domain/format';
import { isActive, placeLabel, reportTitle, useStore } from '../state/AppStore';
import { ApiService } from '../api/ApiService';
import type { SheetEntry } from '../state/types';
import { Button } from '../components/ui/button';
import { Separator } from '../components/ui/separator';
import { Text } from '../components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';
import { InlineError, Muted, SheetHeader, statusShort, useAppTheme, HIT } from './common';

export function QuickReportSheet() {
  const s = useStore();
  const t = useAppTheme();
  const e = s.nav.current as Extract<SheetEntry, { view: 'quick' }>;
  const at: Point | null = e.at ?? s.me;

  const pick = (cat: ReportCategory) => {
    if (!at) {
      s.go({ view: 'pick_location', at: s.focus });
      return;
    }
    const dup = s.data.reports
      .filter((r) => r.category === cat && isActive(r) && !s.myReports.has(r.id) && distanceM(at, r) <= DUPLICATE_RADIUS_M)
      .sort((a, b) => distanceM(at, a) - distanceM(at, b))[0];
    if (dup) s.go({ view: 'dup', dupId: dup.id, cat, at });
    else s.need({ type: 'submit', cat, at }, 'mengirim laporan');
  };

  const d = at ? ApiService.describe(at) : null;

  return (
    <>
      <SheetHeader title="Apa yang kamu lihat?" onClose={s.home} closeLabel="Batal" />
      <View style={q.loc}>
        <MaterialCommunityIcons name="map-marker-outline" size={24} color={t.colors.onSurfaceVariant} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyLarge">{d ? `${d.street ?? 'Titik di peta'}, ${d.district}` : 'Lokasi belum diketahui'}</Text>
          <Muted>{e.at ? 'Titik yang kamu pilih' : at ? 'Lokasimu sekarang' : 'Pilih titik di peta'}</Muted>
        </View>
        <Button hitSlop={HIT} variant="ghost" size="compact" onPress={() => s.go({ view: 'pick_location', at: at ?? s.focus })} accessibilityLabel="Ubah lokasi laporan">
          <Text>Ubah</Text>
        </Button>
      </View>
      {s.actionError ? <InlineError message={s.actionError} onRetry={s.clearActionError} /> : null}
      <View style={q.grid}>
        {CATEGORY_ORDER.map((k) => {
          const c = CATEGORIES[k];
          return (
            <Pressable
              key={k}
              onPress={() => pick(k)}
              disabled={s.busy}
              accessibilityRole="button"
              accessibilityLabel={`${c.label}. ${c.hint}. Ketuk untuk langsung mengirim laporan.`}
              android_ripple={{ color: t.colors.surfaceContainerHighest }}
              style={[q.tile, { borderColor: t.colors.outlineVariant, backgroundColor: t.colors.surfaceContainerLowest }]}
            >
              <MaterialCommunityIcons name={c.icon as any} size={28} color={t.colors.primary} />
              <Text variant="titleMedium">{c.label}</Text>
              <Muted variant="bodySmall">{c.hint}</Muted>
            </Pressable>
          );
        })}
      </View>
      <Muted variant="bodySmall">Satu ketukan langsung mengirim laporan. Detail bisa ditambah setelahnya.</Muted>
    </>
  );
}

export function PickLocationSheet() {
  const s = useStore();
  const d = ApiService.describe(s.liveCenter);
  return (
    <>
      <Text variant="titleMedium">Geser peta untuk memilih titik</Text>
      <Muted>
        {d.street ?? 'Titik di peta'}, {d.district}
      </Muted>
      <Button
        hitSlop={HIT}
        variant="default"
        onPress={() => {
          s.dispatch({ type: 'back' });
          s.dispatch({ type: 'replace', to: { view: 'quick', at: s.liveCenter } });
        }}
      >
        <Text>Pakai titik ini</Text>
      </Button>
    </>
  );
}

export function DuplicateSheet() {
  const s = useStore();
  const t = useAppTheme();
  const e = s.nav.current as Extract<SheetEntry, { view: 'dup' }>;
  const r = s.data.reports.find((x) => x.id === e.dupId);
  if (!r) {
    return (
      <Button hitSlop={HIT} variant="default" onPress={() => s.need({ type: 'submit', cat: e.cat, at: e.at }, 'mengirim laporan')}>
        <Text>Kirim laporan baru</Text>
      </Button>
    );
  }
  const c = CATEGORIES[r.category];
  const dist = formatDistance(distanceM(e.at, r));
  return (
    <>
      <Text variant="titleLarge" accessibilityRole="header">
        Sudah ada yang melaporkan
      </Text>
      <Muted>
        Ada laporan {c.label.toLowerCase()} {dist} dari kamu. Kalau ini kejadian yang sama, cukup pastikan saja. Laporan jadi lebih cepat dipercaya.
      </Muted>
      <View style={[q.dup, { borderColor: t.colors.outlineVariant }]}>
        <MaterialCommunityIcons name={c.icon as any} size={24} color={t.colors.onSurfaceVariant} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyLarge">{reportTitle(r)}</Text>
          <Muted>
            {placeLabel(r)} · {ago(r.created_at)} · {statusShort(r)}
          </Muted>
        </View>
      </View>
      {s.actionError ? <InlineError message={s.actionError} onRetry={s.clearActionError} /> : null}
      <Button hitSlop={HIT} variant="default" loading={s.busy} disabled={s.busy} onPress={() => s.need({ type: 'vote', id: r.id, vote: 'confirm', then: 'report' }, 'ikut memastikan laporan')}>
        <Text>Ya, sama. Pastikan laporan ini</Text>
      </Button>
      <Button hitSlop={HIT} variant="outline" disabled={s.busy} onPress={() => s.need({ type: 'submit', cat: e.cat, at: e.at }, 'mengirim laporan')}>
        <Text>Bukan, kirim laporan baru</Text>
      </Button>
    </>
  );
}

const SEVERITY_OPTIONS = [
  { value: '1', label: 'Ringan' },
  { value: '2', label: 'Sedang' },
  { value: '3', label: 'Berat' },
];

export function SentSheet() {
  const s = useStore();
  const t = useAppTheme();
  const e = s.nav.current as Extract<SheetEntry, { view: 'sent' }>;
  const [sev, setSev] = useState('');
  return (
    <>
      <View style={{ alignItems: 'center', gap: 8 }} accessibilityLiveRegion="polite">
        <MaterialCommunityIcons name="check-circle" size={48} color={t.colors.primary} />
        <Text variant="titleLarge" style={{ textAlign: 'center' }} accessibilityRole="header">
          Laporan {CATEGORIES[e.cat].label.toLowerCase()} terkirim
        </Text>
        <Muted style={{ textAlign: 'center' }}>Warga di sekitar akan diminta memastikan. Kami kabari kalau sudah dipastikan.</Muted>
      </View>
      <Separator />
      <Text variant="titleSmall">
        Tambah detail <Text style={{ fontWeight: '400', color: t.colors.onSurfaceVariant }}>(opsional, bikin lebih cepat dipercaya)</Text>
      </Text>
      <ToggleGroup type="single" value={sev} onValueChange={(v) => setSev(v ?? '')}>
        {SEVERITY_OPTIONS.map((opt, idx) => (
          <ToggleGroupItem
            key={opt.value}
            value={opt.value}
            className={idx > 0 ? 'border-l border-input' : undefined}
          >
            {sev === opt.value ? <MaterialCommunityIcons name="check" size={16} color={t.colors.onSecondaryContainer} /> : null}
            <Text>{opt.label}</Text>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button hitSlop={HIT} variant="outline" onPress={() => s.showToast('Kirim foto belum tersedia di versi ini')}>
        <MaterialCommunityIcons name="camera-outline" size={18} color={t.colors.primary} />
        <Text>Tambah foto</Text>
      </Button>
      <Button
        hitSlop={HIT}
        variant="default"
        onPress={() => {
          s.home();
          const r = s.data.reports.find((x) => x.id === e.id);
          if (r) s.mapApi.current?.flyTo(r, false);
        }}
      >
        <Text>Selesai</Text>
      </Button>
    </>
  );
}

const q = StyleSheet.create({
  loc: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexBasis: '47%', flexGrow: 1, minHeight: 96, borderWidth: 1, borderRadius: 12, padding: 16, gap: 4 },
  dup: { flexDirection: 'row', alignItems: 'center', gap: 16, borderWidth: 1, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16 },
});
