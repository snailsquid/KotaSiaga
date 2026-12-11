import React, { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('@expo/vector-icons', () => {
  const R = require('react');
  const { View } = require('react-native');
  return { MaterialCommunityIcons: (props: any) => R.createElement(View, props) };
});

jest.mock('react-native/Libraries/Components/Pressable/Pressable', () => {
  const R = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: any) => R.createElement(View, props),
  };
});

jest.mock('react-native-paper', () => {
  const R = require('react');
  const { View, Text, Pressable } = require('react-native');
  return {
    MD3LightTheme: { colors: {} },
    useTheme: () => ({
      colors: {
        onSurfaceVariant: '#555',
        surfaceContainer: '#eee',
        surfaceContainerHighest: '#ddd',
        surfaceContainerLowest: '#fff',
        outlineVariant: '#ccc',
        primary: '#006',
        errorContainer: '#fdd',
        onErrorContainer: '#900',
      },
    }),
    Button: (props: any) => R.createElement(Pressable, props, R.createElement(Text, null, props.children)),
    IconButton: (props: any) => R.createElement(Pressable, props),
    Text: (props: any) => R.createElement(Text, props),
  };
});

let mockStoreState: any;
jest.mock('../../state/AppStore', () => ({
  useStore: () => mockStoreState,
  isActive: () => true,
  matchesFilter: () => true,
  canConfirm: () => false,
  placeLabel: () => 'Bandung',
  reportTitle: (r: any) => r.description ?? r.category,
}));

jest.mock('../../api/ApiService', () => ({
  ApiService: {
    describe: () => ({ district: 'Bandung Wetan' }),
    searchPlaces: () => [],
  },
}));

import { HomeSheet } from '../HomeSheet';
import { SearchSheet } from '../SearchSheet';
import { DonorRow, TourismRow, nearest } from '../common';

const LOADED_META = {
  seq: 1,
  updated_at: '2026-12-11T09:00:00Z',
  source: 'mock' as const,
  stale: false,
  total: 0,
};

const MONITOR = [
  { id: 'tour_far', source_id: '4', name: 'Curug Cimahi', category: 'nature', lat: -6.811, lon: 107.556, updated_at: null, cell_id: 'c1', risk_level: 'safe' as const, rain_mm_h: 0 },
  { id: 'tour_near', source_id: '1', name: 'Gedung Sate', category: 'culture_history', lat: -6.9025, lon: 107.6188, updated_at: null, cell_id: 'c2', risk_level: 'caution' as const, rain_mm_h: 12 },
  { id: 'tour_mid', source_id: '2', name: 'Jalan Braga', category: 'culture_history', lat: -6.9175, lon: 107.6093, updated_at: null, cell_id: 'c3', risk_level: 'safe' as const, rain_mm_h: 0 },
  { id: 'tour_mid2', source_id: '3', name: 'Museum Geologi', category: 'culture_history', lat: -6.9008, lon: 107.6215, updated_at: null, cell_id: 'c4', risk_level: 'danger' as const, rain_mm_h: 35 },
];

const DESTINATIONS = [
  { id: 'dnr_far', source_id: 'evt_4', kind: 'donation_event' as const, name: 'RS Al Islam', organizer: 'RS', facility_id: null, address: 'Jl. Soekarno-Hatta', lat: -6.9378, lon: 107.6667, opens_at: null, closes_at: null, slots_total: 40, slots_available: 12, capacity_per_hour: 8, status: 'scheduled', needed_blood_types: [], updated_at: null, cell_id: 'c5', risk_level: 'safe' as const, rain_mm_h: 0 },
  { id: 'dnr_near', source_id: 'evt_1', kind: 'donation_event' as const, name: 'PMI Kota Bandung', organizer: 'PMI', facility_id: null, address: 'Jl. Aceh No. 79', lat: -6.9097, lon: 107.6175, opens_at: null, closes_at: null, slots_total: 50, slots_available: 20, capacity_per_hour: 10, status: 'scheduled', needed_blood_types: ['o_negative'], updated_at: null, cell_id: 'c6', risk_level: 'caution' as const, rain_mm_h: 10 },
  { id: 'dnr_mid1', source_id: 'evt_2', kind: 'donation_event' as const, name: 'RS Hasan Sadikin', organizer: 'RSHS', facility_id: null, address: 'Jl. Pasteur No. 38', lat: -6.8975, lon: 107.5991, opens_at: null, closes_at: null, slots_total: 60, slots_available: 30, capacity_per_hour: 12, status: 'scheduled', needed_blood_types: ['a_positive'], updated_at: null, cell_id: 'c9', risk_level: 'safe' as const, rain_mm_h: 0 },
  { id: 'dnr_mid2', source_id: 'evt_3', kind: 'donation_event' as const, name: 'RS Santo Borromeus', organizer: 'Borromeus', facility_id: null, address: 'Jl. Ir. H. Juanda No. 100', lat: -6.8938, lon: 107.6137, opens_at: null, closes_at: null, slots_total: 35, slots_available: 15, capacity_per_hour: 9, status: 'scheduled', needed_blood_types: ['b_positive'], updated_at: null, cell_id: 'c10', risk_level: 'safe' as const, rain_mm_h: 0 },
];

const DEFAULT_PLACE_REF = {
  kind: 'place' as const,
  name: 'Alun-Alun Bandung',
  lat: -6.9218,
  lon: 107.6071,
};

function makeStore(overrides: Record<string, any> = {}) {
  return {
    nav: { current: { view: 'home', snap: 1 }, stack: [] },
    data: {
      reports: [],
      cells: new Map(),
      disasters: [],
      status: { cell_id: 'c2', risk_level: 'safe', weather: { observed_at: '2026-12-11T09:00:00Z', temperature_c: 28, rain_mm_h: 0, condition: 'clear', forecast_6h: [] }, active_reports: 0, disaster_signals: 0 },
      statusError: false,
      loaded: true,
      needsSignIn: false,
      meta: null,
    },
    points: {
      monitor: MONITOR,
      destination: DESTINATIONS,
      monitorMeta: { ...LOADED_META, total: MONITOR.length },
      destinationMeta: { ...LOADED_META, total: DESTINATIONS.length },
      monitorError: false,
      destinationError: false,
    },
    filters: { cats: [], status: 'all' },
    subscriptions: [],
    recentSearches: [],
    myReports: new Set(),
    myVotes: {},
    dismissed: new Set(),
    me: { lat: -6.902, lon: 107.619 },
    focus: { lat: -6.902, lon: 107.619 },
    busy: false,
    mapApi: { current: { flyTo: jest.fn(), fit: jest.fn(), center: jest.fn() } },
    dispatch: jest.fn(),
    go: jest.fn(),
    home: jest.fn(),
    need: jest.fn(),
    openPlace: jest.fn(),
    openReport: jest.fn(),
    addRecent: jest.fn(),
    removeRecent: jest.fn(),
    ...overrides,
  };
}

function allText(root: Root): string[] {
  return root.container
    .queryAll((n) => typeof n.props.children === 'string')
    .map((n) => n.props.children as string);
}

describe('Nearest partner items in HomeSheet & SearchSheet', () => {
  let root: Root;

  afterEach(() => {
    act(() => root?.unmount());
  });

  it('shows up to 3 nearest JelajahLokal and DonorKita items in HomeSheet half view and opens place on press', () => {
    mockStoreState = makeStore();
    root = createRoot();
    act(() => {
      root.render(<HomeSheet />);
    });

    const texts = allText(root);
    expect(texts).toContain('Destinasi wisata · JelajahLokal');
    expect(texts).toContain('Kegiatan donor · DonorKita');
    expect(texts.indexOf('Gedung Sate')).toBeGreaterThan(-1);
    expect(texts.indexOf('Gedung Sate')).toBeLessThan(texts.indexOf('Museum Geologi'));
    expect(texts.indexOf('Museum Geologi')).toBeLessThan(texts.indexOf('Jalan Braga'));
    expect(texts).not.toContain('Curug Cimahi');
    expect(texts.indexOf('PMI Kota Bandung')).toBeGreaterThan(-1);
    expect(texts.indexOf('PMI Kota Bandung')).toBeLessThan(texts.indexOf('RS Santo Borromeus'));
    expect(texts.indexOf('RS Santo Borromeus')).toBeLessThan(texts.indexOf('RS Hasan Sadikin'));
    expect(texts).not.toContain('RS Al Islam');

    const [tourBtn] = root.container.queryAll(
      (n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Destinasi wisata Gedung Sate'),
    );
    act(() => {
      tourBtn.props.onPress();
    });
    expect(mockStoreState.openPlace).toHaveBeenCalledWith({
      id: 'tour_near',
      kind: 'tourism',
      name: 'Gedung Sate',
      lat: -6.9025,
      lon: 107.6188,
    });

    const [donorBtn] = root.container.queryAll(
      (n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Kegiatan donor darah PMI Kota Bandung'),
    );
    act(() => {
      donorBtn.props.onPress();
    });
    expect(mockStoreState.openPlace).toHaveBeenCalledWith({
      id: 'dnr_near',
      kind: 'donor',
      name: 'PMI Kota Bandung',
      address: 'Jl. Aceh No. 79',
      lat: -6.9097,
      lon: 107.6175,
    });
  });

  it('falls back to map focus coordinates when user location is unavailable', () => {
    mockStoreState = makeStore({
      me: null,
      focus: { lat: -6.9378, lon: 107.6667 },
    });
    root = createRoot();
    act(() => {
      root.render(<HomeSheet />);
    });

    const texts = allText(root);
    expect(texts.indexOf('RS Al Islam')).toBeGreaterThan(-1);
    expect(texts.indexOf('RS Al Islam')).toBeLessThan(texts.indexOf('PMI Kota Bandung'));
  });

  it('shows loading placeholders while partner feeds have not resolved even if data.loaded is true', () => {
    mockStoreState = makeStore({
      points: {
        monitor: [],
        destination: [],
        monitorMeta: null,
        destinationMeta: null,
        monitorError: false,
        destinationError: false,
      },
    });
    root = createRoot();
    act(() => {
      root.render(<HomeSheet />);
    });

    const placeholders = root.container.queryAll((n) => n.props.accessibilityLabel === 'Memuat');
    expect(placeholders).toHaveLength(2);
    const texts = allText(root);
    expect(texts).not.toContain('Belum ada destinasi wisata tercatat.');
    expect(texts).not.toContain('Belum ada kegiatan donor tercatat.');
  });

  it('shows empty-list messages when partner feeds resolved with no items', () => {
    mockStoreState = makeStore({
      points: {
        monitor: [],
        destination: [],
        monitorMeta: LOADED_META,
        destinationMeta: LOADED_META,
        monitorError: false,
        destinationError: false,
      },
    });
    root = createRoot();
    act(() => {
      root.render(<HomeSheet />);
    });

    const texts = allText(root);
    expect(texts).toContain('Belum ada destinasi wisata tercatat.');
    expect(texts).toContain('Belum ada kegiatan donor tercatat.');
  });

  it('shows unavailable fallback text when partner feeds error with no cache', () => {
    mockStoreState = makeStore({
      points: {
        monitor: [],
        destination: [],
        monitorMeta: null,
        destinationMeta: null,
        monitorError: true,
        destinationError: true,
      },
    });
    root = createRoot();
    act(() => {
      root.render(<HomeSheet />);
    });

    const texts = allText(root);
    expect(texts).toContain('Data destinasi wisata belum tersedia.');
    expect(texts).toContain('Data kegiatan donor belum tersedia.');
  });

  it('hides partner sections when HomeSheet is collapsed to peek', () => {
    mockStoreState = makeStore({
      nav: { current: { view: 'home', snap: 0 }, stack: [] },
    });
    root = createRoot();
    act(() => {
      root.render(<HomeSheet />);
    });

    const texts = allText(root);
    expect(texts).not.toContain('Destinasi wisata · JelajahLokal');
    expect(texts).not.toContain('Kegiatan donor · DonorKita');
  });

  it('caps empty SearchSheet partner lists to 3 nearest items and routes when picking a destination', () => {
    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2, pickFor: { field: 'dest', dest: DEFAULT_PLACE_REF, origin: null } }, stack: [] },
    });
    root = createRoot();
    act(() => {
      root.render(<SearchSheet query="" />);
    });

    const texts = allText(root);
    expect(texts).toContain('Destinasi wisata · JelajahLokal');
    expect(texts).toContain('Kegiatan donor · DonorKita');
    expect(texts.indexOf('Gedung Sate')).toBeGreaterThan(-1);
    expect(texts.indexOf('Gedung Sate')).toBeLessThan(texts.indexOf('Museum Geologi'));
    expect(texts.indexOf('Museum Geologi')).toBeLessThan(texts.indexOf('Jalan Braga'));
    expect(texts).not.toContain('Curug Cimahi');
    expect(texts.indexOf('PMI Kota Bandung')).toBeGreaterThan(-1);
    expect(texts.indexOf('PMI Kota Bandung')).toBeLessThan(texts.indexOf('RS Santo Borromeus'));
    expect(texts.indexOf('RS Santo Borromeus')).toBeLessThan(texts.indexOf('RS Hasan Sadikin'));
    expect(texts).not.toContain('RS Al Islam');

    const [donorBtn] = root.container.queryAll(
      (n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Kegiatan donor darah PMI Kota Bandung'),
    );
    act(() => {
      donorBtn.props.onPress();
    });
    expect(mockStoreState.dispatch).toHaveBeenCalledWith({
      type: 'replace',
      to: {
        view: 'route',
        dest: {
          id: 'dnr_near',
          kind: 'donor',
          name: 'PMI Kota Bandung',
          address: 'Jl. Aceh No. 79',
          lat: -6.9097,
          lon: 107.6175,
        },
        origin: null,
      },
    });
  });

  it('sets route origin when picking a partner item with pickFor.field === origin', () => {
    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2, pickFor: { field: 'origin', dest: DEFAULT_PLACE_REF, origin: null } }, stack: [] },
    });
    root = createRoot();
    act(() => {
      root.render(<SearchSheet query="" />);
    });

    const [tourBtn] = root.container.queryAll(
      (n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Destinasi wisata Gedung Sate'),
    );
    act(() => {
      tourBtn.props.onPress();
    });
    expect(mockStoreState.dispatch).toHaveBeenCalledWith({
      type: 'replace',
      to: {
        view: 'route',
        dest: DEFAULT_PLACE_REF,
        origin: {
          id: 'tour_near',
          kind: 'tourism',
          name: 'Gedung Sate',
          lat: -6.9025,
          lon: 107.6188,
        },
      },
    });
  });

  it('opens place, saves recent, and flies map when picking a partner item without pickFor', () => {
    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2 }, stack: [] },
    });
    root = createRoot();
    act(() => {
      root.render(<SearchSheet query="" />);
    });

    const [tourBtn] = root.container.queryAll(
      (n) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Destinasi wisata Gedung Sate'),
    );
    act(() => {
      tourBtn.props.onPress();
    });

    const expected = {
      id: 'tour_near',
      kind: 'tourism',
      name: 'Gedung Sate',
      lat: -6.9025,
      lon: 107.6188,
    };
    expect(mockStoreState.addRecent).toHaveBeenCalledWith(expected);
    expect(mockStoreState.dispatch).toHaveBeenCalledWith({
      type: 'replace',
      to: { view: 'place', place: expected },
    });
    expect(mockStoreState.mapApi.current.flyTo).toHaveBeenCalledWith(expected);
  });

  it('hides partner sections in empty SearchSheet when partner feeds are empty', () => {
    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2 }, stack: [] },
      points: {
        monitor: [],
        destination: [],
        monitorMeta: LOADED_META,
        destinationMeta: LOADED_META,
        monitorError: false,
        destinationError: false,
      },
    });
    root = createRoot();
    act(() => {
      root.render(<SearchSheet query="" />);
    });

    const texts = allText(root);
    expect(texts).not.toContain('Destinasi wisata · JelajahLokal');
    expect(texts).not.toContain('Kegiatan donor · DonorKita');
  });

  it('filters SearchSheet queries by name, category, address, and partner keywords without dumping on short/unrelated substrings', () => {
    const extraMonitor = [
      ...MONITOR,
      { id: 'tour_craft', source_id: '5', name: 'Tugu', category: 'craft', lat: -6.91, lon: 107.62, updated_at: null, cell_id: 'c7', risk_level: 'safe' as const, rain_mm_h: 0 },
    ];
    const extraDestinations = [
      ...DESTINATIONS,
      { id: 'dnr_min', source_id: 'evt_5', kind: 'donation_event' as const, name: 'Pos PMI', organizer: 'PMI', facility_id: null, address: 'Jl. Cisitu', lat: -6.89, lon: 107.61, opens_at: null, closes_at: null, slots_total: 20, slots_available: 5, capacity_per_hour: 5, status: 'scheduled', needed_blood_types: [], updated_at: null, cell_id: 'c8', risk_level: 'safe' as const, rain_mm_h: 0 },
    ];
    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2 }, stack: [] },
      points: {
        monitor: extraMonitor,
        destination: extraDestinations,
        monitorMeta: LOADED_META,
        destinationMeta: LOADED_META,
        monitorError: false,
        destinationError: false,
      },
    });
    root = createRoot();

    const renderQuery = (q: string) => {
      act(() => {
        root.render(<SearchSheet query={q} />);
      });
      return allText(root);
    };

    const byName = renderQuery('Gedung');
    expect(byName).toContain('Gedung Sate');
    expect(byName).not.toContain('Curug Cimahi');
    expect(byName).not.toContain('PMI Kota Bandung');

    const byCategory = renderQuery('Alam');
    expect(byCategory).toContain('Curug Cimahi');
    expect(byCategory).not.toContain('Gedung Sate');

    const byAddress = renderQuery('Aceh');
    expect(byAddress).toContain('PMI Kota Bandung');
    expect(byAddress).not.toContain('RS Al Islam');

    for (const kw of ['wisata', 'jelajahlokal', 'jelajah lokal']) {
      const texts = renderQuery(kw);
      expect(texts).toContain('Gedung Sate');
      expect(texts).toContain('Curug Cimahi');
      expect(texts).not.toContain('PMI Kota Bandung');
    }

    const wisataAlam = renderQuery('wisata alam');
    expect(wisataAlam).toContain('Curug Cimahi');
    expect(wisataAlam).not.toContain('Gedung Sate');

    for (const kw of ['donor', 'donorkita', 'donor kita', 'donor darah']) {
      const texts = renderQuery(kw);
      expect(texts).toContain('PMI Kota Bandung');
      expect(texts).toContain('Pos PMI');
      expect(texts).not.toContain('Gedung Sate');
    }

    const shortA = renderQuery('a');
    expect(shortA).not.toContain('Pos PMI');

    const shortD = renderQuery('d');
    expect(shortD).not.toContain('Pos PMI');
    expect(shortD).not.toContain('Tugu');

    for (const unrelated of ['kita', 'lokal', 'a j', 'h d', 'da', 'ja']) {
      const texts = renderQuery(unrelated);
      expect(texts).not.toContain('Pos PMI');
      expect(texts).not.toContain('Tugu');
    }
    for (const unrelated of ['kita', 'lokal', 'a j', 'h d']) {
      const texts = renderQuery(unrelated);
      expect(texts).not.toContain('Gedung Sate');
      expect(texts).not.toContain('PMI Kota Bandung');
    }
  });

  it('shows not-found message when query has no matches or only matches hidden reports during pickFor', () => {
    const activeReport = {
      id: 'rpt_1',
      category: 'flood' as const,
      status: 'verified' as const,
      lat: -6.905,
      lon: 107.618,
      description: 'Banjir parah Pasteur',
      severity: 2,
      created_at: '2026-12-11T08:00:00Z',
      expires_at: '2026-12-11T12:00:00Z',
    };
    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2 }, stack: [] },
      data: { ...makeStore().data, reports: [activeReport] },
    });
    root = createRoot();

    act(() => {
      root.render(<SearchSheet query="zzzznotfound" />);
    });
    expect(allText(root)).toContain('Tidak ditemukan. Coba kata lain atau tekan lama di peta untuk memilih titik.');

    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2, pickFor: { field: 'dest', dest: DEFAULT_PLACE_REF, origin: null } }, stack: [] },
      data: { ...makeStore().data, reports: [activeReport] },
    });
    act(() => {
      root.render(<SearchSheet query="banjir" />);
    });
    const texts = allText(root);
    expect(texts).not.toContain('Laporan');
    expect(texts).toContain('Tidak ditemukan. Coba kata lain atau tekan lama di peta untuk memilih titik.');
  });

  it('renders TourismRow and DonorRow badge accessibility wrappers, null risk_level, and slot edge cases', () => {
    const from = { lat: -6.902, lon: 107.619 };
    root = createRoot();

    act(() => {
      root.render(
        <>
          <TourismRow p={{ ...MONITOR[0], risk_level: null }} from={from} onPress={jest.fn()} />
          <TourismRow p={MONITOR[1]} from={from} onPress={jest.fn()} />
          <DonorRow p={{ ...DESTINATIONS[0], risk_level: null, slots_available: null }} from={from} onPress={jest.fn()} />
          <DonorRow p={{ ...DESTINATIONS[1], slots_available: 0 }} from={from} onPress={jest.fn()} />
        </>,
      );
    });

    const hiddenWrappers = root.container.queryAll(
      (n) => n.props.importantForAccessibility === 'no-hide-descendants' && n.props.accessibilityElementsHidden === true,
    );
    expect(hiddenWrappers).toHaveLength(2);

    const [nullTour] = root.container.queryAll(
      (n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Destinasi wisata Curug Cimahi'),
    );
    expect(nullTour.props.accessibilityLabel).not.toContain('risiko');

    const [nullDonor] = root.container.queryAll(
      (n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Kegiatan donor darah RS Al Islam'),
    );
    expect(nullDonor.props.accessibilityLabel).not.toContain('risiko');
    expect(nullDonor.props.accessibilityLabel).not.toContain(' · ');

    const texts = allText(root);
    expect(texts.some((t) => t.startsWith('Slot penuh · '))).toBe(true);
    expect(texts.some((t) => /^\d+(,\d+)? (m|km)$/.test(t))).toBe(true);
  });

  it('does not mutate the input array when sorting with nearest', () => {
    const input = [...MONITOR];
    const before = input.map((p) => p.id);
    const sorted = nearest(input, { lat: -6.902, lon: 107.619 }, 3);
    expect(input.map((p) => p.id)).toEqual(before);
    expect(sorted.map((p) => p.id)).toEqual(['tour_near', 'tour_mid2', 'tour_mid']);
  });
});
