import React from 'react';
import { Keyboard, View } from 'react-native';
import { IconButton } from 'react-native-paper';
import { ApiService, type PlaceEntry } from '../api/ApiService';
import { CATEGORIES } from '../domain/categories';
import { distanceM } from '../domain/geo';
import { formatDistance } from '../domain/format';
import { tourismCategory } from '../domain/partners';
import { isActive, placeLabel, reportTitle, useStore } from '../state/AppStore';
import type { PlaceRef, SheetEntry } from '../state/types';
import { DonorRow, Muted, Row, SectionLabel, TourismRow, nearest, statusShort } from './common';

const KIND_ICON: Record<string, string> = { place: 'map-marker-outline', tourism: 'camera-outline', donor: 'water', pin: 'map-marker', me: 'crosshairs-gps', subscription: 'bell-outline' };
const TOURISM_KEYWORDS = ['wisata', 'jelajahlokal', 'jelajah'] as const;
const DONOR_KEYWORDS = ['donor', 'darah', 'donorkita'] as const;

function matchesKeyword(tok: string, keywords: readonly string[]): boolean {
  return tok.length >= 3 && keywords.some((kw) => kw.startsWith(tok));
}

function matchesPartnerItem(q: string, fields: string[], keywords: readonly string[]): boolean {
  const parts = fields.map((f) => f.toLowerCase());
  if (parts.some((p) => p.includes(q))) return true;
  const compact = q.replace(/\s+/g, '');
  if (matchesKeyword(compact, keywords)) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1 || !tokens.some((tok) => matchesKeyword(tok, keywords))) return false;
  return tokens.every((tok) => matchesKeyword(tok, keywords) || parts.some((p) => p.includes(tok)));
}

/** Search lives in the sheet at full height (spec §5.1). Routes start here (spec §12b.3). */
export function SearchSheet({ query }: { query: string }) {
  const s = useStore();
  const entry = s.nav.current as Extract<SheetEntry, { view: 'search' }>;
  const from = s.me ?? s.focus;
  const q = query.trim().toLowerCase();

  const pickPlace = (p: PlaceRef) => {
    Keyboard.dismiss();
    if (p.kind !== 'me') s.addRecent(p);
    if (entry.pickFor) {
      const { field, dest, origin } = entry.pickFor;
      const next = field === 'dest' ? { dest: p, origin } : { dest, origin: p.kind === 'me' ? null : p };
      s.dispatch({ type: 'replace', to: { view: 'route', ...next } });
      return;
    }
    if (p.kind === 'me') {
      if (s.me) s.mapApi.current?.flyTo(s.me);
      s.home();
      return;
    }
    // Picking a result closes search and opens that item (spec §5.1).
    s.dispatch({ type: 'replace', to: { view: 'place', place: p } });
    s.mapApi.current?.flyTo(p);
  };

  const pickReport = (id: string) => {
    Keyboard.dismiss();
    s.dispatch({ type: 'replace', to: { view: 'report', id } });
    const r = s.data.reports.find((x) => x.id === id);
    if (r) s.mapApi.current?.flyTo(r);
  };

  const toRef = (p: PlaceEntry): PlaceRef => ({ ...p, kind: p.kind });
  const dist = (p: { lat: number; lon: number }) => formatDistance(distanceM(from, p));
  const tourRef = (p: (typeof s.points.monitor)[number]): PlaceRef => ({ id: p.id, kind: 'tourism', name: p.name, lat: p.lat, lon: p.lon });
  const donorRef = (p: (typeof s.points.destination)[number]): PlaceRef => ({ id: p.id, kind: 'donor', name: p.name, address: p.address ?? undefined, lat: p.lat, lon: p.lon });

  const reports = s.data.reports
    .filter((r) => isActive(r))
    .filter((r) => !q || reportTitle(r).toLowerCase().includes(q) || CATEGORIES[r.category].label.toLowerCase().includes(q) || placeLabel(r).toLowerCase().includes(q))
    .sort((a, b) => distanceM(from, a) - distanceM(from, b))
    .slice(0, q ? 5 : 2);

  if (!q) {
    const recent = s.recentSearches;
    const nearTourism = nearest(s.points.monitor, from, 3);
    const nearDonor = nearest(s.points.destination, from, 3);
    return (
      <>
        <View>
          <Row icon="crosshairs-gps" title="Lokasi saya" subtitle={s.me ? placeLabel(s.me) : 'Lokasi belum diizinkan'} onPress={() => pickPlace({ kind: 'me', name: 'Lokasi saya', lat: from.lat, lon: from.lon })} />
          {recent.length ? (
            <>
              <SectionLabel>Terakhir dicari</SectionLabel>
              {recent.map((p) => (
                <Row
                  key={(p.id ?? '') + p.lat + p.lon}
                  icon="history"
                  title={p.name}
                  subtitle={[p.address, dist(p)].filter(Boolean).join(' · ')}
                  onPress={() => pickPlace(p)}
                  trailing={<IconButton icon="close" size={20} accessibilityLabel={`Hapus ${p.name} dari riwayat`} onPress={() => s.removeRecent(p)} />}
                />
              ))}
            </>
          ) : null}
          {s.subscriptions.length ? (
            <>
              <SectionLabel>Area pantauan</SectionLabel>
              {s.subscriptions.map((sub) => (
                <Row key={sub.id} icon="bell-outline" title={sub.name} subtitle={dist(sub)} onPress={() => pickPlace({ id: sub.id, kind: 'subscription', name: sub.name, address: 'Area pantauan', lat: sub.lat, lon: sub.lon })} />
              ))}
            </>
          ) : null}
          {nearTourism.length ? (
            <>
              <SectionLabel>Destinasi wisata · JelajahLokal</SectionLabel>
              {nearTourism.map((p) => (
                <TourismRow key={p.id} p={p} from={from} onPress={() => pickPlace(tourRef(p))} />
              ))}
            </>
          ) : null}
          {nearDonor.length ? (
            <>
              <SectionLabel>Kegiatan donor · DonorKita</SectionLabel>
              {nearDonor.map((p) => (
                <DonorRow key={p.id} p={p} from={from} onPress={() => pickPlace(donorRef(p))} />
              ))}
            </>
          ) : null}
          {!recent.length ? (
            <>
              <SectionLabel>Tempat</SectionLabel>
              {ApiService.searchPlaces('', from)
                .filter((p) => p.kind === 'place')
                .slice(0, 4)
                .map((p) => (
                  <Row key={p.id} icon={KIND_ICON.place} title={p.name} subtitle={`${p.address} · ${dist(p)}`} onPress={() => pickPlace(toRef(p))} />
                ))}
            </>
          ) : null}
        </View>
        {reports.length && !entry.pickFor ? (
          <View>
            <SectionLabel>Laporan</SectionLabel>
            {reports.map((r) => (
              <Row key={r.id} icon={CATEGORIES[r.category].icon} title={reportTitle(r)} subtitle={`${placeLabel(r)} · ${statusShort(r)}`} onPress={() => pickReport(r.id)} />
            ))}
          </View>
        ) : null}
      </>
    );
  }

  const places = ApiService.searchPlaces(q, from);
  const tours = nearest(
    s.points.monitor.filter((p) => matchesPartnerItem(q, [p.name, tourismCategory(p.category)], TOURISM_KEYWORDS)),
    from,
  );
  const events = nearest(
    s.points.destination.filter((p) => matchesPartnerItem(q, [p.name, p.address ?? ''], DONOR_KEYWORDS)),
    from,
  );
  const showReports = !entry.pickFor && reports.length > 0;
  const nothing = !showReports && tours.length === 0 && events.length === 0 && places.length === 0;

  return (
    <>
      {nothing ? <Muted>Tidak ditemukan. Coba kata lain atau tekan lama di peta untuk memilih titik.</Muted> : null}
      {showReports ? (
        <View>
          <SectionLabel>Laporan</SectionLabel>
          {reports.map((r) => (
            <Row key={r.id} icon={CATEGORIES[r.category].icon} title={reportTitle(r)} subtitle={`${placeLabel(r)} · ${statusShort(r)}`} onPress={() => pickReport(r.id)} />
          ))}
        </View>
      ) : null}
      {tours.length ? (
        <View>
          <SectionLabel>Destinasi wisata · JelajahLokal</SectionLabel>
          {tours.map((p) => (
            <TourismRow key={p.id} p={p} from={from} onPress={() => pickPlace(tourRef(p))} />
          ))}
        </View>
      ) : null}
      {events.length ? (
        <View>
          <SectionLabel>Kegiatan donor · DonorKita</SectionLabel>
          {events.map((p) => (
            <DonorRow key={p.id} p={p} from={from} onPress={() => pickPlace(donorRef(p))} />
          ))}
        </View>
      ) : null}
      {places.length ? (
        <View>
          <SectionLabel>Tempat</SectionLabel>
          {places.map((p) => (
            <Row key={p.id} icon={KIND_ICON.place} title={p.name} subtitle={`${p.address} · ${dist(p)}`} onPress={() => pickPlace(toRef(p))} />
          ))}
        </View>
      ) : null}
    </>
  );
}
