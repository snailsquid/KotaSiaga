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

const MONITOR = [
  { id: 'tour_far', source_id: '4', name: 'Curug Cimahi', category: 'nature', lat: -6.811, lon: 107.556, updated_at: null, cell_id: 'c1', risk_level: 'safe' as const, rain_mm_h: 0 },
  { id: 'tour_near', source_id: '1', name: 'Gedung Sate', category: 'culture_history', lat: -6.9025, lon: 107.6188, updated_at: null, cell_id: 'c2', risk_level: 'caution' as const, rain_mm_h: 12 },
  { id: 'tour_mid', source_id: '2', name: 'Jalan Braga', category: 'culture_history', lat: -6.9175, lon: 107.6093, updated_at: null, cell_id: 'c3', risk_level: 'safe' as const, rain_mm_h: 0 },
  { id: 'tour_mid2', source_id: '3', name: 'Museum Geologi', category: 'culture_history', lat: -6.9008, lon: 107.6215, updated_at: null, cell_id: 'c4', risk_level: 'danger' as const, rain_mm_h: 35 },
];

const DESTINATIONS = [
  { id: 'dnr_far', source_id: 'evt_4', kind: 'donation_event', name: 'RS Al Islam', organizer: 'RS', facility_id: null, address: 'Jl. Soekarno-Hatta', lat: -6.9378, lon: 107.6667, opens_at: null, closes_at: null, slots_total: 40, slots_available: 12, capacity_per_hour: 8, status: 'scheduled', needed_blood_types: [], updated_at: null, cell_id: 'c5', risk_level: 'safe' as const, rain_mm_h: 0 },
  { id: 'dnr_near', source_id: 'evt_1', kind: 'donation_event', name: 'PMI Kota Bandung', organizer: 'PMI', facility_id: null, address: 'Jl. Aceh No. 79', lat: -6.9097, lon: 107.6175, opens_at: null, closes_at: null, slots_total: 50, slots_available: 20, capacity_per_hour: 10, status: 'scheduled', needed_blood_types: ['o_negative'], updated_at: null, cell_id: 'c6', risk_level: 'caution' as const, rain_mm_h: 10 },
];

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
      monitorMeta: null,
      destinationMeta: null,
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
    expect(texts.indexOf('PMI Kota Bandung')).toBeLessThan(texts.indexOf('RS Al Islam'));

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

  it('lists nearest partner items in empty SearchSheet and routes when picking a destination', () => {
    mockStoreState = makeStore({
      nav: { current: { view: 'search', snap: 2, pickFor: { field: 'dest', dest: null, origin: null } }, stack: [] },
    });
    root = createRoot();
    act(() => {
      root.render(<SearchSheet query="" />);
    });

    const texts = allText(root);
    expect(texts).toContain('Destinasi wisata · JelajahLokal');
    expect(texts).toContain('Kegiatan donor · DonorKita');
    expect(texts).toContain('Gedung Sate');
    expect(texts).toContain('PMI Kota Bandung');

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
});
