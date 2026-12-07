import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../auth/AuthProvider';
import { ApiService } from '../api/ApiService';
import type { Subscription } from '../api/types';
import { agoShort, formatDistance } from '../domain/format';
import { RISK_LABEL } from '../domain/risk';
import { useStore } from '../state/AppStore';
import type { SheetEntry } from '../state/types';
import { RiskBadge } from '../components/RiskBadge';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { Text } from '../components/ui/text';
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group';
import { InlineError, Muted, Row, SectionLabel, SheetHeader, styles, useAppTheme, HIT, CHIP_HIT } from './common';

function subRisk(s: ReturnType<typeof useStore>, sub: Subscription) {
  return s.data.cells.get(ApiService.cellAt(sub))?.risk_level ?? null;
}

export function AlertsSheet() {
  const s = useStore();
  const t = useAppTheme();
  const subName = (id: string) => s.subscriptions.find((x) => x.id === id)?.name ?? 'Area pantauan';
  const mineCount = s.myReports.size;
  const votes = Object.keys(s.myVotes).length;
  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="titleLarge" accessibilityRole="header">
          Notifikasi
        </Text>
        <Button hitSlop={HIT} variant="ghost" onPress={() => s.go({ view: 'account' })}>
          <MaterialCommunityIcons name="account-circle" size={18} color={t.colors.primary} />
          <Text>Akun</Text>
        </Button>
      </View>
      <Card variant="filled" className="flex-row items-center">
        <MaterialCommunityIcons name="trophy-award" size={32} color={t.colors.primary} />
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium">{mineCount >= 5 ? 'Pelapor Aktif' : 'Warga Baru'}</Text>
          <Muted>
            Minggu ini: {mineCount} laporan, {votes} kali memastikan.
          </Muted>
        </View>
      </Card>
      <View style={{ gap: 8 }}>
        <SectionLabel>Area pantauan</SectionLabel>
        <View style={styles.buttonsRow}>
          {s.subscriptions.map((sub) => {
            const lvl = subRisk(s, sub);
            return (
              <Pressable key={sub.id} onPress={() => s.go({ view: 'subscriptions' })} accessibilityRole="button">
                <Badge variant="outline" className="min-h-[32px] px-3">
                  <MaterialCommunityIcons name="bell-outline" size={16} color={t.colors.onSurfaceVariant} />
                  <Text>
                    {sub.name}
                    {lvl ? ` · ${RISK_LABEL[lvl]}` : ''}
                  </Text>
                </Badge>
              </Pressable>
            );
          })}
          <Pressable hitSlop={CHIP_HIT} onPress={() => s.runPending({ type: 'watch', center: s.focus })} accessibilityRole="button">
            <Badge variant="outline" className="min-h-[32px] px-3">
              <MaterialCommunityIcons name="plus" size={16} color={t.colors.primary} />
              <Text style={{ color: t.colors.primary }}>Tambah</Text>
            </Badge>
          </Pressable>
        </View>
      </View>
      {s.alerts.length === 0 ? (
        <>
          <Muted>Belum ada notifikasi. Pantau area untuk menerima peringatan.</Muted>
          <Button hitSlop={HIT} variant="outline" className="self-start" onPress={() => s.runPending({ type: 'watch', center: s.focus })}>
            <Text>Pantau area</Text>
          </Button>
        </>
      ) : (
        <View>
          {s.alerts.map((a) => {
            return (
              <Row
                key={a.id}
                icon={a.risk_level === 'danger' ? 'alert-octagon' : 'alert'}
                title={`Risiko ${RISK_LABEL[a.risk_level]} di ${subName(a.subscription_id)}`}
                subtitle={`${a.message} · ${agoShort(a.at)}`}
                bold={!s.isAlertRead(a.id)}
                onPress={() => {
                  s.markAlertRead(a.id);
                  const at = ApiService.cellCenter(a.cell_id);
                  if (at) {
                    s.go({ view: 'cell', cellId: a.cell_id, at });
                    s.mapApi.current?.flyTo(at);
                  }
                }}
              />
            );
          })}
        </View>
      )}
    </>
  );
}

export function AccountSheet() {
  const s = useStore();
  const auth = useAuth();
  const [confirm, setConfirm] = useState(false);
  const t = useAppTheme();
  if (!auth.user) {
    return (
      <>
        <SheetHeader title="Akun" onClose={s.back} />
        <Button hitSlop={HIT} variant="default" onPress={() => s.need({ type: 'alerts' }, 'melihat notifikasi')}>
          <Text>Masuk</Text>
        </Button>
      </>
    );
  }
  return (
    <>
      <SheetHeader title="Akun" onClose={s.back} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Avatar alt={auth.user.name} className="h-12 w-12">
          {auth.user.photoUrl ? <AvatarImage source={{ uri: auth.user.photoUrl }} /> : null}
          <AvatarFallback>
            <Text variant="titleMedium" className="text-primary-foreground">
              {auth.user.name.slice(0, 1).toUpperCase()}
            </Text>
          </AvatarFallback>
        </Avatar>
        <View style={{ flex: 1 }}>
          <Text variant="titleMedium">{auth.user.name}</Text>
          <Muted>{auth.user.email}</Muted>
        </View>
      </View>
      <Muted>
        Level: {s.myReports.size >= 5 ? 'Pelapor Aktif' : 'Warga Baru'} · {s.myReports.size} laporan
      </Muted>
      <View>
        <Row icon="map-marker-radius-outline" title="Area pantauan" onPress={() => s.go({ view: 'subscriptions' })} />
        <Row icon="bell-outline" title="Notifikasi" onPress={() => s.go({ view: 'alerts' })} />
        <Row icon="information-outline" title="Tentang aplikasi" onPress={() => s.go({ view: 'about' })} />
      </View>
      <Button hitSlop={HIT} variant="outline" className="self-start" onPress={() => setConfirm(true)}>
        <MaterialCommunityIcons name="logout" size={18} color={t.colors.primary} />
        <Text>Keluar</Text>
      </Button>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Keluar dari akun?</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button hitSlop={HIT} variant="ghost" onPress={() => setConfirm(false)}>
              <Text>Batal</Text>
            </Button>
            <Button
              hitSlop={HIT}
              variant="ghost"
              onPress={async () => {
                setConfirm(false);
                await auth.signOut();
                s.home();
              }}
            >
              <Text>Keluar</Text>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const RADII = [
  { value: '500', label: '500 m' },
  { value: '1000', label: '1 km' },
  { value: '2000', label: '2 km' },
];

export function SubscriptionsSheet() {
  const s = useStore();
  const t = useAppTheme();
  const e = s.nav.current as Extract<SheetEntry, { view: 'subscriptions' }>;
  const [name, setName] = useState(e.add?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (e.add) {
      s.mapApi.current?.flyTo(e.add.center, false);
      setName(e.add.name ?? '');
    }
  }, [e.add?.center.lat, e.add?.center.lon]);

  const remove = async (sub: Subscription) => {
    try {
      await ApiService.deleteSubscription(sub.id);
      s.refreshAccountData();
      s.showToast('Area dihapus', {
        label: 'Urungkan',
        onPress: () => {
          ApiService.createSubscription({ name: sub.name, lat: sub.lat, lon: sub.lon, radius_m: sub.radius_m })
            .then(() => s.refreshAccountData())
            .catch(() => s.showToast('Gagal mengembalikan area'));
        },
      });
    } catch {
      s.showToast('Gagal menghapus. Coba lagi.');
    }
  };

  if (e.add) {
    return (
      <>
        <SheetHeader title="Tambah area pantauan" onClose={s.back} />
        <Muted>Geser peta untuk menaruh lingkaran di area yang ingin kamu pantau.</Muted>
        <ToggleGroup
          type="single"
          value={String(s.subRadius)}
          onValueChange={(v) => {
            if (v) s.setSubRadius(Number(v));
          }}
        >
          {RADII.map((r, idx) => (
            <ToggleGroupItem
              key={r.value}
              value={r.value}
              className={idx > 0 ? 'border-l border-input' : undefined}
            >
              {String(s.subRadius) === r.value ? <MaterialCommunityIcons name="check" size={16} color={t.colors.onSecondaryContainer} /> : null}
              <Text>{r.label}</Text>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <BottomSheetTextInput
          value={name}
          onChangeText={setName}
          placeholder="Nama area, misalnya Rumah"
          placeholderTextColor={t.colors.onSurfaceVariant}
          maxLength={60}
          accessibilityLabel="Nama area"
          style={{ minHeight: 56, borderWidth: 1, borderColor: t.colors.outline, borderRadius: 4, paddingHorizontal: 16, fontSize: 16, color: t.colors.onSurface }}
        />
        {error ? <InlineError message={error} /> : null}
        <Button
          hitSlop={HIT}
          variant="default"
          loading={saving}
          disabled={!name.trim() || saving}
          onPress={async () => {
            setSaving(true);
            setError(null);
            try {
              await ApiService.createSubscription({ name: name.trim(), lat: s.liveCenter.lat, lon: s.liveCenter.lon, radius_m: s.subRadius });
              await s.refreshAccountData();
              s.showToast('Area ini sekarang kamu pantau');
              s.dispatch({ type: 'replace', to: { view: 'subscriptions' } });
            } catch {
              setError('Gagal menyimpan. Masukanmu tetap ada, coba lagi.');
            } finally {
              setSaving(false);
            }
          }}
        >
          <Text>Simpan</Text>
        </Button>
      </>
    );
  }

  return (
    <>
      <SheetHeader title="Area pantauan" onClose={s.back} />
      {s.subscriptions.length === 0 ? <Muted>Belum ada area. Tambahkan rumah, kantor, atau sekolah untuk menerima peringatan.</Muted> : null}
      <View>
        {s.subscriptions.map((sub) => {
          const lvl = subRisk(s, sub);
          return (
            <Row
              key={sub.id}
              icon="bell-outline"
              title={sub.name}
              subtitle={`Radius ${formatDistance(sub.radius_m)}`}
              onPress={() => s.mapApi.current?.flyTo(sub, false)}
              trailing={
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {lvl ? <RiskBadge level={lvl} small /> : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" accessibilityLabel={`Pilihan untuk ${sub.name}`}>
                        <MaterialCommunityIcons name="dots-vertical" size={22} color={t.colors.onSurfaceVariant} />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onPress={() => remove(sub)}>
                        <MaterialCommunityIcons name="delete-outline" size={20} color={t.colors.onSurfaceVariant} />
                        <Text>Hapus</Text>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </View>
              }
            />
          );
        })}
      </View>
      <Button hitSlop={HIT} variant="default" className="self-start" onPress={() => s.dispatch({ type: 'replace', to: { view: 'subscriptions', add: { center: s.focus } }, snap: 1 })}>
        <MaterialCommunityIcons name="plus" size={18} color={t.colors.onPrimary} />
        <Text>Tambah area</Text>
      </Button>
    </>
  );
}
