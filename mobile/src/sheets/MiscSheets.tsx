import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useAuth } from '../auth/AuthProvider';
import { isValid, validateAuthForm, type AuthForm, type AuthFormErrors, type AuthMode } from '../auth/validation';
import { ApiService } from '../api/ApiService';
import { CATEGORIES, CATEGORY_ORDER } from '../domain/categories';
import { distanceM } from '../domain/geo';
import { ago } from '../domain/format';
import { RISK_LABEL, riskWhy } from '../domain/risk';
import { config } from '../config';
import { isActive, matchesFilter, useStore } from '../state/AppStore';
import type { Filters, SheetEntry, StatusFilter } from '../state/types';
import { RiskBadge } from '../components/RiskBadge';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '../components/ui/radio-group';
import { Separator } from '../components/ui/separator';
import { Text } from '../components/ui/text';
import { DISASTER_LABEL } from '../map/KsMap';
import { Muted, ReportRow, SheetHeader, styles, useAppTheme, HIT } from './common';

const TEST_EMAIL = 'warga.uji@example.com';

export function SignInSheet() {
  const s = useStore();
  const auth = useAuth();
  const e = s.nav.current as Extract<SheetEntry, { view: 'signin' }>;
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<AuthMode>('login');
  const [form, setForm] = useState<AuthForm>({ email: ApiService.isMock ? TEST_EMAIL : '', password: '', displayName: '' });
  const [errors, setErrors] = useState<AuthFormErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const t = useAppTheme();

  const done = () => {
    s.dispatch({ type: 'back' });
    s.runPending(e.pending);
  };

  const submit = async () => {
    const errs = validateAuthForm(mode, form);
    setErrors(errs);
    setFailure(null);
    if (!isValid(errs)) return;
    setBusy(true);
    const msg = mode === 'login' ? await auth.signInWithPassword(form.email, form.password) : await auth.register(form.email, form.password, form.displayName);
    setBusy(false);
    if (msg) setFailure(msg);
    else done();
  };

  const input = (key: keyof AuthForm, label: string, extra: object = {}) => (
    <View style={{ gap: 4 }}>
      <BottomSheetTextInput
        value={form[key]}
        onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
        placeholder={label}
        placeholderTextColor={t.colors.onSurfaceVariant}
        accessibilityLabel={label}
        editable={!busy}
        style={{ minHeight: 52, borderWidth: 1, borderColor: errors[key] ? t.colors.error : t.colors.outline, borderRadius: 4, paddingHorizontal: 16, fontSize: 16, color: t.colors.onSurface }}
        {...extra}
      />
      {errors[key] ? <Text style={{ color: t.colors.error }} variant="bodySmall">{errors[key]}</Text> : null}
    </View>
  );

  return (
    <>
      <Text variant="titleLarge" accessibilityRole="header">
        {mode === 'login' ? 'Masuk' : 'Daftar'} untuk {e.reason}
      </Text>
      <Muted>Akun membuat laporanmu lebih dipercaya warga lain. Namamu tidak ditampilkan. Di peta kamu tampil sebagai “Warga”.</Muted>
      {ApiService.isMock && mode === 'login' ? <Muted variant="bodySmall">Mode MOCK: akun demo {TEST_EMAIL}, kata sandi apa saja.</Muted> : null}
      {mode === 'register' ? input('displayName', 'Nama', { maxLength: 60, autoComplete: 'name' }) : null}
      {input('email', 'Email', { keyboardType: 'email-address', autoCapitalize: 'none', autoComplete: 'email', maxLength: 254 })}
      {input('password', 'Kata sandi', { secureTextEntry: true, autoCapitalize: 'none', autoComplete: mode === 'login' ? 'password' : 'new-password' })}
      {failure ? <InlineErrorText message={failure} /> : null}
      <Button hitSlop={HIT} variant="default" loading={busy} disabled={busy} onPress={submit}>
        <Text>{mode === 'login' ? 'Masuk' : 'Daftar dan masuk'}</Text>
      </Button>
      <Button
        hitSlop={HIT}
        variant="ghost"
        disabled={busy}
        onPress={() => {
          setMode(mode === 'login' ? 'register' : 'login');
          setErrors({});
          setFailure(null);
        }}
      >
        <Text>{mode === 'login' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk'}</Text>
      </Button>
      {auth.googleAvailable ? (
        <Button
          hitSlop={HIT}
          variant="outline"
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            const ok = await auth.signIn();
            setBusy(false);
            if (!ok) {
              s.showToast('Gagal masuk. Coba lagi.');
              return;
            }
            done();
          }}
        >
          <MaterialCommunityIcons name="google" size={18} color={t.colors.onSurface} />
          <Text style={{ color: t.colors.onSurface }}>Masuk dengan Google (demo)</Text>
        </Button>
      ) : null}
      <Button hitSlop={HIT} variant="ghost" onPress={() => s.back()} disabled={busy}>
        <Text>Nanti saja</Text>
      </Button>
    </>
  );
}

function InlineErrorText({ message }: { message: string }) {
  const t = useAppTheme();
  return (
    <Text accessibilityLiveRegion="polite" style={{ color: t.colors.error }}>
      {message}
    </Text>
  );
}

const PAGE = 20;
export function ListSheet() {
  const s = useStore();
  const [shown, setShown] = useState(PAGE);
  const from = s.me ?? s.focus;
  const all = s.data.reports.filter((r) => isActive(r));
  const list = all.filter((r) => matchesFilter(r, s.filters)).sort((a, b) => distanceM(from, a) - distanceM(from, b));
  const filtered = s.filters.cats.length > 0 || s.filters.status !== 'all';
  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text variant="titleLarge" accessibilityRole="header">
          Laporan di sekitar
        </Text>
        <Muted variant="bodySmall">{list.length} laporan</Muted>
      </View>
      {list.length === 0 ? (
        filtered ? (
          <>
            <Muted>Tidak ada laporan yang cocok dengan filter.</Muted>
            <Button hitSlop={HIT} variant="outline" className="self-start" onPress={() => s.setFilters({ cats: [], status: 'all' })}>
              <Text>Hapus filter</Text>
            </Button>
          </>
        ) : (
          <Muted>Belum ada laporan di area ini.</Muted>
        )
      ) : (
        <View>
          {list.slice(0, shown).map((r) => (
            <ReportRow key={r.id} r={r} />
          ))}
          {shown < list.length ? (
            <Button hitSlop={HIT} variant="ghost" onPress={() => setShown((n) => n + PAGE)}>
              <Text>Muat lebih banyak</Text>
            </Button>
          ) : null}
        </View>
      )}
    </>
  );
}

const STATUS: [StatusFilter, string][] = [
  ['all', 'Semua'],
  ['verified', 'Sudah dipastikan'],
  ['waiting', 'Perlu dipastikan'],
];

export function FilterSheet() {
  const s = useStore();
  const [draft, setDraft] = useState<Filters>(s.filters);
  const active = s.data.reports.filter((r) => isActive(r));
  const n = active.filter((r) => matchesFilter(r, draft)).length;
  const t = useAppTheme();
  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="titleLarge" accessibilityRole="header">
          Filter laporan
        </Text>
        <Button hitSlop={HIT} variant="ghost" onPress={() => setDraft({ cats: [], status: 'all' })}>
          <Text>Atur ulang</Text>
        </Button>
      </View>
      <View accessibilityRole="list" accessibilityLabel="Jenis kejadian">
        <Text variant="titleSmall" style={{ color: t.colors.onSurfaceVariant, paddingBottom: 4 }}>
          Jenis kejadian
        </Text>
        {CATEGORY_ORDER.map((k) => {
          const on = draft.cats.includes(k);
          const count = active.filter((r) => r.category === k).length;
          const toggle = () => setDraft({ ...draft, cats: on ? draft.cats.filter((x) => x !== k) : [...draft.cats, k] });
          return (
            <Pressable
              key={k}
              onPress={toggle}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${CATEGORIES[k].label}, ${count} laporan`}
              android_ripple={{ color: t.colors.surfaceContainerHighest }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56 }}
            >
              <MaterialCommunityIcons name={CATEGORIES[k].icon as any} size={24} color={t.colors.onSurfaceVariant} />
              <Text variant="bodyLarge" style={{ flex: 1 }}>
                {CATEGORIES[k].label}
              </Text>
              <Muted>{count}</Muted>
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Checkbox checked={on} onCheckedChange={toggle} />
              </View>
            </Pressable>
          );
        })}
      </View>
      <Separator />
      <View>
        <Text variant="titleSmall" style={{ color: t.colors.onSurfaceVariant, paddingBottom: 4 }}>
          Status
        </Text>
        <RadioGroup value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: v as StatusFilter })}>
          {STATUS.map(([v, l]) => {
            const checked = draft.status === v;
            return (
              <Pressable
                key={v}
                onPress={() => setDraft({ ...draft, status: v })}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                android_ripple={{ color: t.colors.surfaceContainerHighest }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 }}
              >
                <Text variant="bodyLarge" style={{ flex: 1 }}>
                  {l}
                </Text>
                <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <RadioGroupItem value={v} />
                </View>
              </Pressable>
            );
          })}
        </RadioGroup>
      </View>
      <Button
        hitSlop={HIT}
        variant="default"
        disabled={n === 0}
        onPress={() => {
          s.setFilters(draft);
          s.home();
        }}
      >
        <Text>{n === 0 ? 'Tidak ada laporan' : `Tampilkan ${n} laporan`}</Text>
      </Button>
    </>
  );
}

export function CellSheet() {
  const s = useStore();
  const t = useAppTheme();
  const e = s.nav.current as Extract<SheetEntry, { view: 'cell' }>;
  const cell = s.data.cells.get(e.cellId) ?? null;
  const changedAt = s.data.riskChangedAt.get(e.cellId);
  const reports = s.data.reports.filter((r) => isActive(r) && distanceM(e.at, r) <= 500).slice(0, 5);
  const d = ApiService.describe(e.at);
  return (
    <>
      <SheetHeader title="Area ini" subtitle={`${d.street ? d.street + ', ' : ''}${d.district}`} onClose={s.home} />
      {cell ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <RiskBadge level={cell.risk_level} />
          {changedAt ? <Muted>Berubah {ago(changedAt)}</Muted> : null}
        </View>
      ) : null}
      <Muted>{cell ? riskWhy(cell) : 'Data risiko belum tersedia.'}</Muted>
      {reports.length ? (
        <View>
          {reports.map((r) => (
            <ReportRow key={r.id} r={r} />
          ))}
          <Button hitSlop={HIT} variant="ghost" size="compact" className="self-start" onPress={() => s.go({ view: 'list' })}>
            <Text>Lihat semua</Text>
          </Button>
        </View>
      ) : null}
      <View style={styles.buttonsRow}>
        <Button hitSlop={HIT} variant="default" onPress={() => s.go({ view: 'route', dest: { kind: 'pin', name: d.street ?? 'Area ini', lat: e.at.lat, lon: e.at.lon }, origin: null })}>
          <MaterialCommunityIcons name="directions" size={18} color={t.colors.onPrimary} />
          <Text>Rute ke sini</Text>
        </Button>
        <Button hitSlop={HIT} variant="outline" onPress={() => s.need({ type: 'watch', center: e.at, name: d.street ?? d.district }, 'memantau area')}>
          <MaterialCommunityIcons name="bell-outline" size={18} color={t.colors.primary} />
          <Text>Pantau area ini</Text>
        </Button>
      </View>
    </>
  );
}

export function DisasterSheet() {
  const s = useStore();
  const t = useAppTheme();
  const e = s.nav.current as Extract<SheetEntry, { view: 'disaster' }>;
  const d = s.data.disasters.find((x) => x.id === e.id);
  if (!d) {
    return (
      <>
        <SheetHeader title="Sinyal bencana" onClose={s.home} />
        <Muted>Sinyal ini sudah selesai.</Muted>
      </>
    );
  }
  return (
    <>
      <SheetHeader title={DISASTER_LABEL[d.type] ?? 'Sinyal bencana'} subtitle={`Sumber: PetaBencana · mulai ${ago(d.reported_at)}`} onClose={s.home} />
      <Text variant="titleMedium">{d.status === 'active' ? 'Aktif' : `Selesai ${d.resolved_at ? ago(d.resolved_at) : ''}`}</Text>
      <Muted>Area yang terdampak ditandai di peta. Rute yang disarankan otomatis menghindari area ini.</Muted>
      <Button hitSlop={HIT} variant="default" className="self-start" onPress={() => s.go({ view: 'search' })}>
        <MaterialCommunityIcons name="directions" size={18} color={t.colors.onPrimary} />
        <Text>Rute menghindari area ini</Text>
      </Button>
    </>
  );
}

export function LocationIntroSheet() {
  const s = useStore();
  return (
    <>
      <MaterialCommunityIcons name="crosshairs-gps" size={32} color={useAppTheme().colors.primary} />
      <Text variant="titleLarge" accessibilityRole="header">
        Lihat risiko di sekitarmu
      </Text>
      <Muted>KotaSiaga memakai lokasimu untuk menunjukkan risiko di sekitarmu.</Muted>
      {ApiService.isMock && !config.useDeviceLocation ? (
        <Muted variant="bodySmall">Mode demo: posisimu ditaruh di Bandung (dekat Jl. Pasteur).</Muted>
      ) : null}
      <Button
        hitSlop={HIT}
        variant="default"
        onPress={async () => {
          const ok = await s.requestLocation();
          s.home();
          if (ok && s.me) s.mapApi.current?.flyTo(s.me);
        }}
      >
        <Text>Izinkan lokasi</Text>
      </Button>
      <Button hitSlop={HIT} variant="ghost" onPress={s.home}>
        <Text>Nanti saja</Text>
      </Button>
    </>
  );
}

export function AboutSheet() {
  const s = useStore();
  return (
    <>
      <SheetHeader title="Tentang aplikasi" onClose={s.back} />
      <Muted>KotaSiaga menunjukkan risiko di jalan dari laporan warga, cuaca, dan sinyal bencana resmi. Warga di sekitar memastikan setiap laporan.</Muted>
      <Muted variant="bodySmall">
        Sumber data: {ApiService.isMock ? 'data demo (MOCK)' : 'KotaSiaga, JelajahLokal (destinasi wisata), DonorKita (kegiatan donor) lewat Layanan Integrasi'} · Laporan dipastikan oleh warga dalam 500 m · Risiko: {RISK_LABEL.safe}, {RISK_LABEL.caution}, {RISK_LABEL.danger}.
      </Muted>
    </>
  );
}
