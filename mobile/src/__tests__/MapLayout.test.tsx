import React, { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const mockWindowHeight = 840;

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 412, height: mockWindowHeight, scale: 2, fontScale: 1 }),
}));

jest.mock('react-native-reanimated', () => {
  const R = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (initial: number) => {
      const ref = R.useRef({ value: initial });
      return ref.current;
    },
    useAnimatedStyle: (fn: () => any) => fn(),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 28, bottom: 24, left: 0, right: 0 }),
}));

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));

jest.mock('@expo/vector-icons', () => {
  const R = require('react');
  const { View } = require('react-native');
  return { MaterialCommunityIcons: (props: any) => R.createElement(View, props) };
});

jest.mock('react-native-paper', () => {
  const R = require('react');
  const { View, Text } = require('react-native');
  const Checkbox: any = (props: any) => R.createElement(View, props);
  Checkbox.Item = (props: any) => R.createElement(View, props);
  return {
    MD3LightTheme: { colors: {} },
    Checkbox,
    Divider: (props: any) => R.createElement(View, props),
    FAB: (props: any) => R.createElement(View, { testID: `fab-${props.accessibilityLabel}`, ...props }),
    Snackbar: (props: any) => R.createElement(View, { testID: 'snackbar', ...props }),
    Text: (props: any) => R.createElement(Text, props),
  };
});

let mockStoreState: any;
jest.mock('../state/AppStore', () => ({
  useStore: () => mockStoreState,
}));

let lastKsMapProps: any = null;
jest.mock('../map/KsMap', () => ({
  KsMap: (props: any) => {
    lastKsMapProps = props;
    return null;
  },
}));

let lastSheetHostProps: any = null;
jest.mock('../sheets/SheetHost', () => ({
  SheetHost: (props: any) => {
    lastSheetHostProps = props;
    return null;
  },
}));

jest.mock('../sheets/HomeSheet', () => ({
  useVerifyTarget: () => null,
}));

jest.mock('../components/SearchBar', () => {
  const R = require('react');
  return {
    SEARCH_BAR_HEIGHT: 56,
    SearchBar: R.forwardRef(() => null),
  };
});

jest.mock('../components/FilterRow', () => ({
  FilterRow: () => null,
  StatusStrip: () => null,
}));

jest.mock('../components/MenuDrawer', () => ({
  MenuDrawer: () => null,
}));

import { LayersMenu, MapControls } from '../components/MapControls';
import { MapScreen } from '../MapScreen';

function makeStore(view = 'home', snap = 0) {
  return {
    nav: { current: { view, snap }, stack: [] },
    layers: { risk: true, reports: true, disasters: true, tourism: true, donor: true },
    points: { monitorError: false, destinationError: false },
    location: 'granted',
    me: { lat: -6.9, lon: 107.6 },
    mapApi: { current: { flyTo: jest.fn() } },
    toast: null,
    go: jest.fn(),
    back: jest.fn(() => false),
    setLayers: jest.fn(),
    showToast: jest.fn(),
    hideToast: jest.fn(),
  };
}

describe('MapControls & LayersMenu positioning', () => {
  let root: Root;

  beforeEach(() => {
    mockStoreState = makeStore();
  });

  afterEach(() => {
    act(() => root?.unmount());
  });

  it('positions MapControls above the peek sheet using containerHeight rather than windowHeight', () => {
    // Android edge-to-edge: containerHeight (915) > windowHeight (840); sheet at peek (156px) -> sheetTop = 759
    const sheetTop = { value: 915 - 156 } as any;
    root = createRoot();
    act(() => {
      root.render(
        <MapControls sheetTop={sheetTop} containerHeight={915} visible showLapor layersOpen={false} onToggleLayers={jest.fn()} />,
      );
    });

    const [wrap] = root.container.queryAll((n) => n.props.pointerEvents === 'box-none');
    expect(StyleSheet.flatten(wrap.props.style).bottom).toBe(156 + 16);
    expect(root.container.queryAll((n) => n.props.testID === 'fab-Lapor kejadian')).toHaveLength(1);
    expect(root.container.queryAll((n) => n.props.testID === 'fab-Lokasi saya')).toHaveLength(1);
    expect(root.container.queryAll((n) => n.props.testID === 'fab-Lapisan peta')).toHaveLength(1);
  });

  it('positions LayersMenu above the peek sheet using containerHeight', () => {
    const sheetTop = { value: 915 - 156 } as any;
    root = createRoot();
    act(() => {
      root.render(<LayersMenu sheetTop={sheetTop} containerHeight={915} onClose={jest.fn()} />);
    });

    const [card] = root.container.queryAll((n) => n.props.accessibilityViewIsModal === true);
    expect(StyleSheet.flatten(card.props.style).bottom).toBe(156 + 16 + 60);
  });
});

describe('MapScreen containerHeight measurement', () => {
  let root: Root;

  beforeEach(() => {
    mockStoreState = makeStore('home', 0);
    lastKsMapProps = null;
    lastSheetHostProps = null;
  });

  afterEach(() => {
    act(() => root?.unmount());
  });

  it('falls back to windowHeight before onLayout, updates on h > 0, and ignores h <= 0', () => {
    root = createRoot();
    act(() => {
      root.render(<MapScreen />);
    });

    // Before onLayout: uses windowHeight (840). top = 28 + 8 + 56 + 8 = 100, peek = 132 + 24 = 156
    expect(lastSheetHostProps.snapPoints).toEqual([156, 420, 740]);
    expect(lastKsMapProps.containerHeight).toBe(840);
    expect(lastSheetHostProps.sheetTop.value).toBe(840);

    // Simulate root View onLayout reporting full edge-to-edge height (915) and BottomSheet snapping to peek (915 - 156 = 759)
    const [rootView] = root.container.queryAll((n) => typeof n.props.onLayout === 'function');
    act(() => {
      lastSheetHostProps.sheetTop.value = 915 - 156;
      rootView.props.onLayout({ nativeEvent: { layout: { width: 412, height: 915, x: 0, y: 0 } } });
    });

    expect(lastSheetHostProps.snapPoints).toEqual([156, 458, 815]);
    expect(lastKsMapProps.containerHeight).toBe(915);

    // Lapor FAB wrapper should now be at 156 + 16 = 172 (not 840 - 759 + 16 = 97)
    const [controlsWrap] = root.container.queryAll(
      (n) => n.props.pointerEvents === 'box-none' && StyleSheet.flatten(n.props.style)?.right === 16,
    );
    expect(StyleSheet.flatten(controlsWrap.props.style).bottom).toBe(172);

    // Toast wrapper should be at 156 + 8 = 164
    const [toastWrap] = root.container.queryAll(
      (n) => n.props.pointerEvents === 'box-none' && StyleSheet.flatten(n.props.style)?.left === 0 && StyleSheet.flatten(n.props.style)?.bottom !== undefined,
    );
    expect(StyleSheet.flatten(toastWrap.props.style).bottom).toBe(164);

    // Ignore h <= 0
    act(() => {
      rootView.props.onLayout({ nativeEvent: { layout: { width: 412, height: 0, x: 0, y: 0 } } });
      rootView.props.onLayout({ nativeEvent: { layout: { width: 412, height: -10, x: 0, y: 0 } } });
    });
    expect(lastSheetHostProps.snapPoints).toEqual([156, 458, 815]);
    expect(lastKsMapProps.containerHeight).toBe(915);
  });
});
