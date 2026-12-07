import React, { act } from 'react';
import { AccessibilityInfo, Linking } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import type { MapCommand } from '../bridge';
import { ORIGIN_WHITELIST, TILE_BASE_URL } from '../mapHtml';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

interface WebInstance {
  id: number;
  props: any;
  injectJavaScript: jest.Mock;
  reload: jest.Mock;
}

const mockWebInstances: WebInstance[] = [];

jest.mock('react-native-webview', () => {
  const R = require('react');
  const { View } = require('react-native');
  const WebView = R.forwardRef((props: any, ref: any) => {
    const inst = R.useRef(null) as { current: WebInstance | null };
    if (!inst.current) {
      inst.current = { id: mockWebInstances.length + 1, props, injectJavaScript: jest.fn(), reload: jest.fn() };
      mockWebInstances.push(inst.current);
    }
    inst.current.props = props;
    R.useImperativeHandle(ref, () => ({ injectJavaScript: inst.current!.injectJavaScript, reload: inst.current!.reload }));
    return R.createElement(View, { testID: 'mock-webview' });
  });
  return { __esModule: true, WebView, default: WebView };
});

let mockStoreState: any;

jest.mock('../../state/AppStore', () => {
  const actual = jest.requireActual('../../state/AppStore');
  return {
    ...actual,
    useStore: () => mockStoreState,
  };
});

import { KsMap } from '../KsMap';

function makeStore(overrides: Partial<any> = {}) {
  return {
    data: {
      reports: [
        {
          id: 'rpt_1',
          category: 'flood',
          status: 'verified',
          lat: -6.9175,
          lon: 107.6191,
          severity: 2,
          confirm_count: 3,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        },
      ],
      cells: new Map(),
      disasters: [],
      status: null,
      statusError: false,
      riskChangedAt: new Map(),
      meta: null,
      loaded: true,
      needsSignIn: false,
    },
    layers: { risk: true, reports: true, disasters: true, tourism: false, donor: false },
    filters: { cats: [], status: 'all' },
    nav: { current: { view: 'home', snap: 0 }, stack: [] },
    routes: { key: '', result: null, loading: false, error: null },
    points: { monitor: [], destination: [], monitorMeta: null, destinationMeta: null, monitorError: false, destinationError: false },
    myReports: new Set<string>(),
    me: null,
    liveCenter: { lat: -6.9175, lon: 107.6191 },
    subRadius: 1000,
    go: jest.fn(),
    dispatch: jest.fn(),
    home: jest.fn(),
    openReport: jest.fn(),
    openPlace: jest.fn(),
    mapApi: { current: null },
    setLiveCenter: jest.fn(),
    setMapCenter: jest.fn(),
    toast: null,
    ...overrides,
  };
}

function decodeInjections(inst: WebInstance): MapCommand[] {
  return inst.injectJavaScript.mock.calls.map(([js]: [string]) => {
    const m = js.match(/^window\.ksRecv && window\.ksRecv\((".*")\);true;$/s);
    if (!m) throw new Error(`Unexpected injection: ${js}`);
    return JSON.parse(JSON.parse(m[1])) as MapCommand;
  });
}

function latestWeb(): WebInstance {
  return mockWebInstances[mockWebInstances.length - 1];
}

function emitMessage(inst: WebInstance, payload: unknown) {
  act(() => {
    inst.props.onMessage({ nativeEvent: { data: JSON.stringify(payload) } });
  });
}

describe('KsMap', () => {
  let root: Root;

  beforeEach(() => {
    mockWebInstances.length = 0;
    mockStoreState = makeStore();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount();
      });
    }
    jest.restoreAllMocks();
  });

  async function mount(sheetHalfPx = 400, sheetPeekPx = 150) {
    root = createRoot();
    await act(async () => {
      root.render(React.createElement(KsMap, { sheetHalfPx, sheetPeekPx }));
    });
  }

  async function rerender(sheetHalfPx = 400, sheetPeekPx = 150) {
    await act(async () => {
      root.render(React.createElement(KsMap, { sheetHalfPx, sheetPeekPx }));
    });
  }

  it('sets restricted WebView props and keeps source reference stable across renders', async () => {
    await mount();
    const w = latestWeb();
    expect(w.props.originWhitelist).toEqual(ORIGIN_WHITELIST);
    expect(w.props.applicationNameForUserAgent).toBe('KotaSiaga/0.1.0');
    expect(w.props.setBuiltInZoomControls).toBe(false);
    expect(w.props.scalesPageToFit).toBe(false);

    const firstSource = w.props.source;
    expect(firstSource.baseUrl).toBe(TILE_BASE_URL);
    expect(firstSource.html).toContain('.leaflet-bottom.leaflet-left{bottom:158px}');

    emitMessage(w, { type: 'ready', s: -6.95, w: 107.58, n: -6.88, e: 107.66 });
    const countAfterReady = w.injectJavaScript.mock.calls.length;

    mockStoreState = { ...mockStoreState, toast: { id: 1, text: 'hi' } };
    await rerender();

    expect(latestWeb().props.source).toBe(firstSource);
    expect(w.injectJavaScript.mock.calls.length).toBe(countAfterReady);
  });

  it('syncs initial bounds on ready and flushes the latest queued camera command', async () => {
    await mount();
    const w = latestWeb();
    expect(w.injectJavaScript).not.toHaveBeenCalled();

    act(() => {
      mockStoreState.mapApi.current.flyTo({ lat: -6.9, lon: 107.6 });
      mockStoreState.mapApi.current.fit([
        { lat: -6.92, lon: 107.61 },
        { lat: -6.9, lon: 107.63 },
      ]);
    });
    expect(w.injectJavaScript).not.toHaveBeenCalled();

    emitMessage(w, { type: 'ready', s: -6.96, w: 107.58, n: -6.88, e: 107.64 });

    expect(mockStoreState.mapApi.current.center()).toEqual({ lat: expect.closeTo(-6.92), lon: expect.closeTo(107.61) });
    const cmds = decodeInjections(w);
    expect(cmds[0].type).toBe('scene');
    const camCmds = cmds.filter((c) => c.type === 'view' || c.type === 'fit');
    expect(camCmds).toHaveLength(1);
    expect(camCmds[0]).toMatchObject({
      type: 'fit',
      pts: [
        [-6.92, 107.61],
        [-6.9, 107.63],
      ],
    });
  });

  it('remounts WebView on renderer crash and restores region, scene, and queued camera command', async () => {
    await mount();
    const w1 = latestWeb();
    emitMessage(w1, { type: 'ready', s: -6.94, w: 107.6, n: -6.9, e: 107.64 });
    emitMessage(w1, { type: 'moveend', s: -6.89, w: 107.61, n: -6.87, e: 107.63 });

    act(() => {
      w1.props.onRenderProcessGone({});
    });
    expect(mockWebInstances).toHaveLength(2);
    const w2 = latestWeb();
    expect(w2.id).toBe(2);

    act(() => {
      mockStoreState.mapApi.current.flyTo({ lat: -6.88, lon: 107.62 }, false);
    });
    expect(w2.injectJavaScript).not.toHaveBeenCalled();

    emitMessage(w2, { type: 'ready', s: -6.93, w: 107.6, n: -6.9, e: 107.63 });
    const cmds = decodeInjections(w2);
    expect(cmds.map((c) => c.type)).toEqual(['scene', 'view', 'view']);
    expect(cmds[1]).toMatchObject({ type: 'view', lat: expect.closeTo(-6.88), lon: expect.closeTo(107.62), animate: false });
    expect(cmds[2]).toMatchObject({ type: 'view', lon: 107.62, animate: true });

    act(() => {
      w2.props.onContentProcessDidTerminate({});
    });
    expect(mockWebInstances).toHaveLength(3);
  });

  it('dispatches tap handlers and suppresses mapTap for 400ms after overlay press', async () => {
    let now = 10_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    mockStoreState = makeStore({ nav: { current: { view: 'report', id: 'rpt_1', snap: 1 }, stack: [] } });
    await mount();
    const w = latestWeb();
    emitMessage(w, { type: 'ready', s: -6.93, w: 107.6, n: -6.9, e: 107.63 });

    emitMessage(w, { type: 'tap', id: 'rep:rpt_1' });
    expect(mockStoreState.openReport).toHaveBeenCalledWith('rpt_1');

    now += 200;
    emitMessage(w, { type: 'mapTap' });
    expect(mockStoreState.home).not.toHaveBeenCalled();

    now += 250;
    emitMessage(w, { type: 'mapTap' });
    expect(mockStoreState.home).toHaveBeenCalledTimes(1);

    mockStoreState = { ...mockStoreState, nav: { current: { view: 'home', snap: 1 }, stack: [] } };
    await rerender();
    now += 500;
    emitMessage(w, { type: 'mapTap' });
    expect(mockStoreState.dispatch).toHaveBeenCalledWith({ type: 'snap', snap: 0 });
  });

  it('handles longPress, move throttle in pick/add modes, and moveend', async () => {
    let now = 20_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    await mount();
    const w = latestWeb();

    emitMessage(w, { type: 'longPress', lat: -6.91234, lon: 107.61234 });
    expect(mockStoreState.openPlace).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'pin', lat: -6.91234, lon: 107.61234, address: '-6.91234, 107.61234' }),
    );

    emitMessage(w, { type: 'move', lat: -6.91, lon: 107.61 });
    expect(mockStoreState.setLiveCenter).not.toHaveBeenCalled();

    mockStoreState = { ...mockStoreState, nav: { current: { view: 'pick_location', snap: 0 }, stack: [] } };
    await rerender();

    emitMessage(w, { type: 'move', lat: -6.91, lon: 107.61 });
    expect(mockStoreState.setLiveCenter).toHaveBeenCalledTimes(1);
    now += 50;
    emitMessage(w, { type: 'move', lat: -6.92, lon: 107.62 });
    expect(mockStoreState.setLiveCenter).toHaveBeenCalledTimes(1);
    now += 100;
    emitMessage(w, { type: 'move', lat: -6.93, lon: 107.63 });
    expect(mockStoreState.setLiveCenter).toHaveBeenCalledTimes(2);

    emitMessage(w, { type: 'moveend', s: -6.95, w: 107.59, n: -6.91, e: 107.65 });
    expect(mockStoreState.setMapCenter).toHaveBeenCalledWith({ lat: expect.closeTo(-6.93), lon: expect.closeTo(107.62) });
    expect(mockStoreState.setLiveCenter).toHaveBeenLastCalledWith({ lat: expect.closeTo(-6.93), lon: expect.closeTo(107.62) });
  });

  it('sends lightweight circle commands in addMode without rebuilding scene', async () => {
    mockStoreState = makeStore({ nav: { current: { view: 'subscriptions', add: { center: { lat: -6.91, lon: 107.61 }, name: 'Dago' }, snap: 1 }, stack: [] } });
    await mount();
    const w = latestWeb();
    emitMessage(w, { type: 'ready', s: -6.93, w: 107.6, n: -6.9, e: 107.63 });
    w.injectJavaScript.mockClear();

    mockStoreState = { ...mockStoreState, liveCenter: { lat: -6.905, lon: 107.615 }, subRadius: 1500 };
    await rerender();

    const cmds = decodeInjections(w);
    expect(cmds).toEqual([
      {
        type: 'circle',
        circle: expect.objectContaining({ c: [-6.905, 107.615], r: 1500 }),
      },
    ]);
  });

  it('sets pop once on newly arriving reports and does not replay on pan', async () => {
    await mount();
    const w = latestWeb();
    emitMessage(w, { type: 'ready', s: -6.93, w: 107.6, n: -6.9, e: 107.63 });
    w.injectJavaScript.mockClear();

    const r2 = {
      id: 'rpt_2',
      category: 'accident',
      status: 'waiting',
      lat: -6.915,
      lon: 107.62,
      severity: 1,
      confirm_count: 1,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    };
    mockStoreState = { ...mockStoreState, data: { ...mockStoreState.data, reports: [...mockStoreState.data.reports, r2] } };
    await rerender();

    const firstCmd = decodeInjections(w)[0];
    expect(firstCmd.type).toBe('scene');
    if (firstCmd.type === 'scene') {
      const m2 = firstCmd.scene.marks.find((m) => m.id === 'rep:rpt_2');
      expect(m2).toMatchObject({ kind: 'report', pop: true });
    }

    w.injectJavaScript.mockClear();
    emitMessage(w, { type: 'moveend', s: -6.96, w: 107.57, n: -6.88, e: 107.67 });
    const afterPan = decodeInjections(w);
    expect(afterPan.length).toBeGreaterThan(0);
    const lastScene = afterPan[afterPan.length - 1];
    if (lastScene.type === 'scene') {
      const m2 = lastScene.scene.marks.find((m) => m.id === 'rep:rpt_2');
      if (m2) expect(m2).toMatchObject({ pop: false });
    }
  });

  it('blocks external navigation and opens only allowed attribution HTTPS URLs via Linking', async () => {
    await mount();
    const { onShouldStartLoadWithRequest } = latestWeb().props;

    expect(onShouldStartLoadWithRequest({ url: TILE_BASE_URL })).toBe(true);
    expect(onShouldStartLoadWithRequest({ url: `${TILE_BASE_URL}/` })).toBe(true);
    expect(onShouldStartLoadWithRequest({ url: 'about:blank' })).toBe(true);
    expect(Linking.openURL).not.toHaveBeenCalled();

    expect(onShouldStartLoadWithRequest({ url: 'https://www.openstreetmap.org/copyright' })).toBe(false);
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.openstreetmap.org/copyright');

    expect(onShouldStartLoadWithRequest({ url: 'https://carto.com/attributions' })).toBe(false);
    expect(Linking.openURL).toHaveBeenCalledWith('https://carto.com/attributions');

    (Linking.openURL as jest.Mock).mockClear();
    expect(onShouldStartLoadWithRequest({ url: 'https://evil.example/phish' })).toBe(false);
    expect(onShouldStartLoadWithRequest({ url: 'http://www.openstreetmap.org/copyright' })).toBe(false);
    expect(onShouldStartLoadWithRequest({ url: 'javascript:alert(1)' })).toBe(false);
    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});
