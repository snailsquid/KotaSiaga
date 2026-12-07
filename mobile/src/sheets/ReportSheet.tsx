import React from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CATEGORIES, CONFIRM_RADIUS_M, CONFIRM_TARGET, SEVERITY_LABEL } from '../domain/categories';
import { distanceM } from '../domain/geo';
import { ago, expiresIn, formatDistance } from '../domain/format';
import { isActive, placeLabel, reportTitle, useStore } from '../state/AppStore';
import type { SheetEntry } from '../state/types';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Progress } from '../components/ui/progress';
import { Text } from '../components/ui/text';
import { InlineError, Muted, SheetHeader, styles, useAppTheme, HIT } from './common';

export function ReportSheet() {
  const s = useStore();
  const t = useAppTheme();
  const id = (s.nav.current as Extract<SheetEntry, { view: 'report' }>).id;
  const r = s.data.reports.find((x) => x.id === id);

  if (!r) {
    return (
      <>
        <SheetHeader title="Laporan tidak ditemukan" onClose={s.home} />
        <Muted>Laporan ini sudah kedaluwarsa atau dihapus.</Muted>
      </>
    );
  }

  const cat = CATEGORIES[r.category];
  const place = placeLabel(r);
  const distM = s.me ? distanceM(s.me, r) : null;
  const dist = distM !== null ? formatDistance(distM) : null;
  const mine = s.myReports.has(r.id);
  const vote = s.myVotes[r.id];
  const expired = !isActive(r);
  const verified = r.status === 'verified';
  const conf = r.confirm_count ?? 0;
  const near = distM !== null && distM <= CONFIRM_RADIUS_M;
  const canVote = !expired && !mine && !vote && near;
  const send = (v: 'confirm' | 'dispute') => s.need({ type: 'vote', id: r.id, vote: v }, 'ikut memastikan laporan');

  return (
    <View style={{ gap: 16, opacity: expired ? 0.6 : 1 }}>
      <SheetHeader title={reportTitle(r)} subtitle={[cat.label, place, dist].filter(Boolean).join(' · ')} onClose={s.home} />
      <View style={styles.buttonsRow}>
        <Badge variant="outline">
          <Text>Keparahan: {SEVERITY_LABEL[r.severity]}</Text>
        </Badge>
        <Badge variant="outline">
          <Text>Dilaporkan {ago(r.created_at)}</Text>
        </Badge>
      </View>
      <Muted>
        Oleh {mine ? 'kamu' : 'Warga'} · {expired ? 'sudah berakhir' : `otomatis hilang ${expiresIn(r.expires_at)}`}
      </Muted>

      <Card variant="filled">
        {expired ? (
          <Text variant="titleMedium" accessibilityLiveRegion="polite">
            Laporan ini sudah kedaluwarsa
          </Text>
        ) : verified ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLiveRegion="polite">
            <MaterialCommunityIcons name="check-decagram" size={20} color={t.colors.primary} />
            <Text variant="bodyMedium">
              <Text style={{ fontWeight: '500' }}>Dipastikan {conf} warga</Text>
              {r.verified_at ? ` · ${ago(r.verified_at)}` : ''}
            </Text>
          </View>
        ) : (
          <View style={{ gap: 6 }} accessibilityLiveRegion="polite">
            <Text variant="titleMedium">
              Dipastikan {Math.min(conf, CONFIRM_TARGET)} dari {CONFIRM_TARGET} warga
            </Text>
            <Progress value={Math.min(100, (conf / CONFIRM_TARGET) * 100)} accessibilityLabel="Kemajuan konfirmasi" />
            <Muted>Laporan ini tampil sebagai belum pasti sampai {CONFIRM_TARGET} warga di sekitar lokasi membenarkannya.</Muted>
          </View>
        )}

        {canVote ? (
          <>
            <Text variant="titleMedium">{cat.ask(place)}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button hitSlop={HIT} variant="default" className="flex-1" onPress={() => send('confirm')} disabled={s.busy}>
                <Text>{cat.yes}</Text>
              </Button>
              <Button hitSlop={HIT} variant="outline" className="flex-1" onPress={() => send('dispute')} disabled={s.busy}>
                <Text>{cat.no}</Text>
              </Button>
            </View>
          </>
        ) : null}
        {s.actionError && canVote ? <InlineError message={s.actionError} onRetry={s.clearActionError} /> : null}
        {!expired && !mine && !vote && !near ? (
          <Muted>
            Hanya warga dalam 500 m dari lokasi yang bisa ikut memastikan.{dist ? ` Kamu ${dist} dari sini.` : ' Izinkan lokasi untuk ikut memastikan.'}
          </Muted>
        ) : null}
        {vote ? (
          <Text variant="bodyMedium">
            <Text style={{ fontWeight: '500' }}>Kamu menjawab: {vote === 'confirm' ? cat.yes : cat.no}</Text> · Terima kasih, jawabanmu membantu warga lain.
          </Text>
        ) : null}
        {mine && !expired ? <Muted>Ini laporanmu. Warga di sekitar sedang diminta memastikan, kami kabari kalau sudah dipastikan.</Muted> : null}
      </Card>

      <Button
        hitSlop={HIT}
        variant="outline"
        className="self-start"
        onPress={() => s.share(`${cat.label}: ${reportTitle(r)} di ${place} (KotaSiaga)\nhttps://www.google.com/maps/search/?api=1&query=${r.lat},${r.lon}`)}
      >
        <MaterialCommunityIcons name="share-variant" size={18} color={t.colors.primary} />
        <Text>Bagikan</Text>
      </Button>
    </View>
  );
}
