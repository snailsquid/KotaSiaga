import React, { useEffect } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { RiskLevel } from '../api/types';
import { distanceM } from '../domain/geo';
import { formatDistance } from '../domain/format';
import { RISK_LABEL } from '../domain/risk';
import { useStore } from '../state/AppStore';
import type { PlaceRef, SheetEntry } from '../state/types';
import { RiskBadge } from '../components/RiskBadge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Text } from '../components/ui/text';
import { bloodType, eventWindow, slotsLabel, tourismCategory } from '../domain/partners';
import { Muted, Placeholder, SheetHeader, styles, useAppTheme, HIT } from './common';

export function PlaceSheet() {
  const s = useStore();
  const t = useAppTheme();
  const p = (s.nav.current as Extract<SheetEntry, { view: 'place' }>).place;
  const from = s.me ?? s.focus;
  const dist = formatDistance(distanceM(from, p));

  const live = s.pointById(p.id);
  const tour = live && 'category' in live ? live : null;
  const event = live && 'kind' in live ? live : null;
  const partnerMeta = p.kind === 'donor' ? s.points.destinationMeta : p.kind === 'tourism' ? s.points.monitorMeta : null;

  useEffect(() => {
    s.loadRoutes(from, p);
  }, [p.id, p.lat, p.lon]);

  const rr = s.routes.result;
  const rec = rr?.routes.find((r) => r.id === rr.recommended_id);
  const fastest = rr ? [...rr.routes].sort((a, b) => a.duration_s - b.duration_s)[0] : undefined;
  const condition: { level: RiskLevel; note: string } | null = rec
    ? fastest && fastest.id !== rec.id && fastest.max_risk_level !== 'safe'
      ? { level: fastest.max_risk_level, note: `Jalan tercepat melewati area ${RISK_LABEL[fastest.max_risk_level]}. ${rec.reasons[0] ?? 'Rute yang disarankan lebih aman.'}` }
      : { level: rec.max_risk_level, note: rec.reasons[0] ?? 'Tidak melewati area Waspada atau Bahaya.' }
    : null;

  const subtitle = [p.address ?? event?.address, p.kind === 'me' ? null : dist].filter(Boolean).join(' · ');
  const slots = event ? slotsLabel(event) : null;
  const when = event ? eventWindow(event.opens_at, event.closes_at) : null;

  return (
    <>
      <SheetHeader title={p.name} subtitle={subtitle} onClose={s.home} />
      {p.kind === 'tourism' || p.kind === 'donor' ? (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {live?.risk_level ? <RiskBadge level={live.risk_level} small /> : null}
            <Muted>
              {p.kind === 'tourism' ? `Destinasi wisata${tour ? ' · ' + tourismCategory(tour.category) : ''}` : 'Kegiatan donor darah'}
              {live && !live.risk_level ? ' · Data risiko belum tersedia' : ''}
            </Muted>
          </View>
          {event ? (
            <>
              {when ? <Muted>{when}</Muted> : null}
              {slots || event.needed_blood_types.length ? (
                <Muted>{[slots, event.needed_blood_types.length ? `Dibutuhkan: ${event.needed_blood_types.map(bloodType).join(', ')}` : null].filter(Boolean).join(' · ')}</Muted>
              ) : null}
              {event.organizer ? <Muted variant="bodySmall">Penyelenggara: {event.organizer}</Muted> : null}
            </>
          ) : null}
          {!live ? <Muted variant="bodySmall">Data mitra untuk titik ini belum tersedia.</Muted> : null}
          <Muted variant="bodySmall">
            Sumber: {p.kind === 'donor' ? 'DonorKita' : 'JelajahLokal'} lewat Layanan Integrasi KotaSiaga
            {partnerMeta?.stale ? ' · mungkin tidak terbaru' : ''}
          </Muted>
        </View>
      ) : null}
      <View style={styles.buttonsRow}>
        <Button hitSlop={HIT} variant="default" onPress={() => s.go({ view: 'route', dest: p, origin: null })}>
          <MaterialCommunityIcons name="directions" size={18} color={t.colors.onPrimary} />
          <Text>Rute</Text>
        </Button>
        <Button hitSlop={HIT} variant="outline" onPress={() => s.need({ type: 'watch', center: p, name: p.kind === 'pin' ? undefined : p.name }, 'memantau area')}>
          <MaterialCommunityIcons name="bell-outline" size={18} color={t.colors.primary} />
          <Text>Pantau</Text>
        </Button>
        <Button hitSlop={HIT} variant="outline" onPress={() => s.share(shareText(p))}>
          <MaterialCommunityIcons name="share-variant" size={18} color={t.colors.primary} />
          <Text>Bagikan</Text>
        </Button>
      </View>
      <Card variant="filled" className="gap-2">
        {condition ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <RiskBadge level={condition.level} />
              <Text variant="titleMedium">Kondisi menuju ke sana</Text>
            </View>
            <Muted>{condition.note}</Muted>
          </>
        ) : s.routes.error ? (
          <>
            <Text variant="titleMedium">Kondisi menuju ke sana</Text>
            <Muted>Data risiko belum tersedia.</Muted>
          </>
        ) : (
          <Placeholder rows={1} />
        )}
      </Card>
      <Button hitSlop={HIT} variant="ghost" className="self-start" onPress={() => s.go({ view: 'quick', at: p })}>
        <MaterialCommunityIcons name="map-marker-plus-outline" size={18} color={t.colors.primary} />
        <Text>Laporkan di sini</Text>
      </Button>
    </>
  );
}

function shareText(p: PlaceRef) {
  return `${p.name}${p.address ? ', ' + p.address : ''}\nhttps://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
}
