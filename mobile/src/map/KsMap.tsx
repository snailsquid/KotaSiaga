import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, useWindowDimensions } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { Point } from '../api/types';
import { CATEGORIES } from '../domain/categories';
import { RISK_LABEL } from '../domain/risk';
import { circlePolygon, distanceM } from '../domain/geo';
import { spokenDistance } from '../domain/format';
import { isActive, matchesFilter, placeLabel, useStore } from '../state/AppStore';
import { riskColors, theme } from '../theme/theme';
import { clusterBubble, pointMarker, reportPin } from './PinView';
import { riskZones, roadStretches, zoneLabels } from './riskShapes';
import { MOCK_ME } from '../api/mock/MockBackend';
import {
  parseMapEvent,
  rgba,
  toInjection,
  zoomForRegion,
  type LatLon,
  type LiveCircle,
  type MapCommand,
  type Mark,
  type Region,
  type Scene,
  type Shape,
} from './bridge';
import { ORIGIN_WHITELIST, TILE_BASE_URL, buildMapHtml, isAllowedAttributionUrl, isInitialDocumentUrl } from './mapHtml';

const BANDUNG: Region = { latitude: MOCK_ME.lat, longitude: MOCK_ME.lon, latitudeDelta: 0.03, longitudeDelta: 0.03 };
const CITY_DELTA = 0.09;
const STREET_DELTA = 0.035;
const FEATHER = [
  { r: 470, a: 0.1 },
  { r: 370, a: 0.1 },
  { r: 270, a: 0.12 },
];

const DISASTER_LABEL: Record<string, string> = {
  flood: 'Banjir',
  earthquake: 'Gempa',
  fire: 'Kebakaran',
  haze: 'Kabut asap',
  wind: 'Angin kencang',
  volcano: 'Gunung api',
};
export { DISASTER_LABEL };

const ll = (p: Point): LatLon => [p.lat, p.lon];

export function KsMap({ sheetHalfPx, sheetPeekPx = 132, containerHeight }: { sheetHalfPx: number; sheetPeekPx?: number; containerHeight?: number }) {
  const {
    data,
    layers,
    filters,
    nav,
    routes,
    points,
    myReports,
    me,
    liveCenter,
    subRadius,
    go,
    dispatch,
    home,
    openReport,
    openPlace,
    mapApi,
    setLiveCenter,
    setMapCenter,
  } = useStore();
  const web = useRef<{ injectJavaScript: (js: string) => void; reload: () => void } | null>(null);
  const ready = useRef(false);
  const restoringRef = useRef(false);
  const pendingCam = useRef<Extract<MapCommand, { type: 'view' | 'fit' }> | null>(null);
  const [webKey, setWebKey] = useState(0);
  const [region, setRegion] = useState<Region>(BANDUNG);
  const regionRef = useRef(region);
  useEffect(() => {
    regionRef.current = region;
  }, [region]);
  const lastOverlayPress = useRef(0);
  const lastLive = useRef(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const seenReports = useRef<Set<string> | null>(null);
  const handlers = useRef(new Map<string, () => void>());
  const { width, height: windowHeight } = useWindowDimensions();
  const height = containerHeight ?? windowHeight;
  const view = nav.current.view;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  const send = useCallback((cmd: MapCommand) => {
    if (ready.current) {
      web.current?.injectJavaScript(toInjection(cmd));
    } else if (cmd.type === 'view' || cmd.type === 'fit') {
      pendingCam.current = cmd;
    }
  }, []);

  const goTo = useCallback(
    (r: Region) => send({ type: 'view', lat: r.latitude, lon: r.longitude, zoom: zoomForRegion(r, width, height), animate: !reduceMotion }),
    [send, width, height, reduceMotion],
  );

  const [html] = useState(() =>
    buildMapHtml({ lat: BANDUNG.latitude, lon: BANDUNG.longitude, zoom: zoomForRegion(BANDUNG, width, height), attrBottom: sheetPeekPx + 8 }),
  );
  const source = useMemo(() => ({ html, baseUrl: TILE_BASE_URL }), [html]);

  const remountWebView = useCallback(() => {
    ready.current = false;
    restoringRef.current = true;
    setWebKey((k) => k + 1);
  }, []);

  const onShouldStartLoadWithRequest = useCallback((req: { url: string }) => {
    if (isInitialDocumentUrl(req.url)) return true;
    if (isAllowedAttributionUrl(req.url)) {
      Linking.openURL(req.url).catch(() => undefined);
    }
    return false;
  }, []);

  useEffect(() => {
    mapApi.current = {
      flyTo: (p: Point, zoomIn = true) => {
        const r = regionRef.current;
        const latDelta = r.latitudeDelta > 0 ? r.latitudeDelta : BANDUNG.latitudeDelta;
        const lonDelta = r.longitudeDelta > 0 ? r.longitudeDelta : BANDUNG.longitudeDelta;
        const delta = zoomIn ? Math.min(latDelta, 0.014) : latDelta;
        const shift = height > 0 ? (sheetHalfPx / height / 2) * delta : 0;
        goTo({ latitude: p.lat - shift, longitude: p.lon, latitudeDelta: delta, longitudeDelta: delta * (lonDelta / latDelta) });
      },
      fit: (pts: Point[]) => send({ type: 'fit', pts: pts.map(ll), pad: [140, 48, sheetHalfPx + 32, 48], animate: !reduceMotion }),
      center: () => ({ lat: regionRef.current.latitude, lon: regionRef.current.longitude }),
    };
  }, [mapApi, sheetHalfPx, height, goTo, send, reduceMotion]);

  const zoomedOut = region.latitudeDelta > CITY_DELTA;
  const streetLevel = region.latitudeDelta <= STREET_DELTA;

  const zones = useMemo(() => riskZones(data.cells), [data.cells]);
  const stretches = useMemo(() => roadStretches(zones), [zones]);
  const labels = useMemo(() => zoneLabels(zones, data.cells, data.reports, data.disasters), [zones, data.cells, data.reports, data.disasters]);
  const visibleReports = useMemo(() => data.reports.filter((r) => isActive(r) && matchesFilter(r, filters)), [data.reports, filters]);

  const selectedId: string | null = view === 'report' ? (nav.current as any).id : view === 'dup' ? (nav.current as any).dupId : null;

  const clusters = useMemo(() => {
    if (region.latitudeDelta <= STREET_DELTA) return null;
    const cell = region.latitudeDelta / (zoomedOut ? 6 : 10);
    const groups = new Map<string, { lat: number; lon: number; ids: string[] }>();
    for (const r of visibleReports) {
      if (r.id === selectedId) continue;
      const k = `${Math.floor(r.lat / cell)}_${Math.floor(r.lon / cell)}`;
      const g = groups.get(k) ?? { lat: 0, lon: 0, ids: [] };
      g.lat += r.lat;
      g.lon += r.lon;
      g.ids.push(r.id);
      groups.set(k, g);
    }
    return [...groups.values()].map((g) => ({ lat: g.lat / g.ids.length, lon: g.lon / g.ids.length, ids: g.ids }));
  }, [visibleReports, region.latitudeDelta, zoomedOut, selectedId]);

  const routeView = view === 'route' || view === 'route_detail' ? (nav.current as any) : null;
  const routeViewKind: string | null = routeView?.view ?? null;
  const placeView = view === 'place' ? (nav.current as any).place : routeView ? routeView.dest : null;
  const routeResult = routeView ? routes.result : null;
  const selectedRoute = routeView ? (routeView.view === 'route_detail' ? routeView.routeId : routeView.selected ?? routeResult?.recommended_id) : null;
  const addMode = view === 'subscriptions' && !!(nav.current as any).add;
  const pickMode = view === 'pick_location';

  const sceneBundle = useMemo<{ payload: Scene; handlers: Map<string, () => void> }>(() => {
    const h = new Map<string, () => void>();
    const shapes: Shape[] = [];
    const marks: Mark[] = [];
    const on = (id: string, fn: () => void) => {
      h.set(id, () => {
        lastOverlayPress.current = Date.now();
        fn();
      });
      return id;
    };
    const openCell = (cellId: string, at: Point) => go({ view: 'cell', cellId, at });
    const isNew = (id: string) => seenReports.current !== null && !seenReports.current.has(id);

    if (layers.risk && !zoomedOut) {
      for (const z of zones) {
        FEATHER.forEach((f, k) =>
          shapes.push({
            t: 'poly',
            id: k === 0 ? on(`cell:${z.cellId}`, () => openCell(z.cellId, z.center)) : undefined,
            pts: circlePolygon(z.center, f.r, 24).map((p) => [p.latitude, p.longitude]),
            fill: rgba(riskColors[z.level].line, f.a),
          }),
        );
      }
    }
    if (layers.disasters) {
      for (const d of data.disasters) {
        if (d.status !== 'active') continue;
        shapes.push({ t: 'circle', c: ll(d), r: 700, fill: 'rgba(186,26,26,0.12)', stroke: 'rgba(186,26,26,0.5)', sw: 1 });
        marks.push({
          kind: 'disaster',
          id: on(`dis:${d.id}`, () => {
            go({ view: 'disaster', id: d.id });
            mapApi.current?.flyTo(d, false);
          }),
          lat: d.lat,
          lon: d.lon,
          z: 18,
          label: `Sinyal bencana ${DISASTER_LABEL[d.type] ?? d.type}, aktif`,
        });
      }
    }
    if (layers.risk && !zoomedOut) {
      for (const st of stretches) shapes.push({ t: 'line', pts: st.coords.map((p) => [p.latitude, p.longitude]), color: riskColors[st.level].line, width: 6 });
    }
    if (layers.risk && streetLevel) {
      for (const l of labels) {
        const c = riskColors[l.level];
        marks.push({ kind: 'chip', id: on(`chip:${l.key}`, () => openCell(l.cellId, l.at)), lat: l.at.lat, lon: l.at.lon, z: 12, text: l.text, bg: c.container, fg: c.onContainer, label: `Area ${l.text}` });
      }
    }
    if (routeResult) {
      for (const r of [...routeResult.routes].sort((a) => (a.id === selectedRoute ? 1 : -1))) {
        const sel = r.id === selectedRoute;
        shapes.push({
          t: 'line',
          id: on(`route:${r.id}`, () => {
            if (routeViewKind === 'route') dispatch({ type: 'patch', patch: { selected: r.id } as any });
          }),
          pts: r.geometry.coordinates.map(([lon, lat]) => [lat, lon] as LatLon),
          color: sel ? theme.colors.primary : '#9CBDE0',
          width: sel ? 7 : 5,
        });
      }
    }
    const pin = (id: string, pop: boolean, selected: boolean) => {
      const r = data.reports.find((x) => x.id === id);
      if (!r) return;
      const mine = myReports.has(r.id);
      const verified = r.status === 'verified';
      const conf = r.confirm_count ?? 0;
      const status = verified ? `dipastikan ${conf} warga` : `perlu dipastikan, ${Math.min(conf, 3)} dari 3`;
      const dist = me ? `, ${spokenDistance(distanceM(me, r))}` : '';
      marks.push(
        reportPin({
          id: on(`rep:${r.id}`, () => openReport(r.id)),
          lat: r.lat,
          lon: r.lon,
          icon: CATEGORIES[r.category].icon,
          variant: mine ? 'mine' : verified ? 'verified' : 'waiting',
          selected,
          isNew: pop,
          label: `Laporan ${CATEGORIES[r.category].label.toLowerCase()}, ${status}${dist}`,
        }),
      );
    };
    if (layers.reports) {
      if (clusters) {
        clusters.forEach((g, i) => {
          if (g.ids.length === 1) return pin(g.ids[0], isNew(g.ids[0]), false);
          const id = on(`clu:${i}:${g.ids.length}`, () => {
            const r = regionRef.current;
            const latDelta = r.latitudeDelta > 0 ? r.latitudeDelta : BANDUNG.latitudeDelta;
            const lonDelta = r.longitudeDelta > 0 ? r.longitudeDelta : BANDUNG.longitudeDelta;
            goTo({ latitude: g.lat, longitude: g.lon, latitudeDelta: latDelta / 3, longitudeDelta: lonDelta / 3 });
          });
          marks.push(clusterBubble({ id, lat: g.lat, lon: g.lon, count: g.ids.length }));
        });
        if (selectedId) pin(selectedId, false, true);
      } else {
        for (const r of visibleReports) pin(r.id, isNew(r.id), r.id === selectedId);
      }
    }
    if (layers.tourism) {
      for (const p of points.monitor) {
        marks.push(
          pointMarker({
            id: on(`tour:${p.id}`, () => openPlace({ id: p.id, kind: 'tourism', name: p.name, lat: p.lat, lon: p.lon })),
            lat: p.lat,
            lon: p.lon,
            icon: 'camera-outline',
            risk: p.risk_level,
            label: `Destinasi wisata ${p.name}${p.risk_level ? `, risiko ${RISK_LABEL[p.risk_level]}` : ''}`,
          }),
        );
      }
    }
    if (layers.donor) {
      for (const p of points.destination) {
        marks.push(
          pointMarker({
            id: on(`don:${p.id}`, () => openPlace({ id: p.id, kind: 'donor', name: p.name, address: p.address ?? undefined, lat: p.lat, lon: p.lon })),
            lat: p.lat,
            lon: p.lon,
            icon: 'water',
            risk: p.risk_level,
            label: `Kegiatan donor darah ${p.name}${p.risk_level ? `, risiko ${RISK_LABEL[p.risk_level]}` : ''}`,
          }),
        );
      }
    }
    if (placeView) marks.push({ kind: 'dest', lat: placeView.lat, lon: placeView.lon, z: 40, label: `Tujuan ${placeView.name}` });
    if (me) marks.push({ kind: 'me', lat: me.lat, lon: me.lon, z: 45, label: 'Lokasimu' });

    return { payload: { shapes, marks, reduceMotion }, handlers: h };
  }, [
    layers,
    zones,
    stretches,
    labels,
    zoomedOut,
    streetLevel,
    data.disasters,
    data.reports,
    routeResult,
    selectedRoute,
    routeViewKind,
    clusters,
    selectedId,
    visibleReports,
    myReports,
    me,
    points.monitor,
    points.destination,
    placeView,
    reduceMotion,
    goTo,
    go,
    dispatch,
    mapApi,
    openReport,
    openPlace,
  ]);

  useEffect(() => {
    if (!seenReports.current) {
      if (visibleReports.length > 0 || data.loaded) {
        seenReports.current = new Set(visibleReports.map((r) => r.id));
      }
      return;
    }
    for (const r of visibleReports) seenReports.current.add(r.id);
  }, [visibleReports, data.loaded]);

  const sceneRef = useRef(sceneBundle.payload);
  useEffect(() => {
    handlers.current = sceneBundle.handlers;
    sceneRef.current = sceneBundle.payload;
    send({ type: 'scene', scene: sceneBundle.payload });
  }, [sceneBundle, send]);

  const liveCircle = useMemo<LiveCircle | null>(
    () => (addMode ? { c: ll(liveCenter), r: subRadius, fill: 'rgba(0,97,164,0.15)', stroke: theme.colors.primary, sw: 2 } : null),
    [addMode, liveCenter, subRadius],
  );
  const circleRef = useRef(liveCircle);
  const hadCircle = useRef(false);
  useEffect(() => {
    circleRef.current = liveCircle;
    if (!liveCircle && !hadCircle.current) return;
    hadCircle.current = !!liveCircle;
    send({ type: 'circle', circle: liveCircle });
  }, [liveCircle, send]);

  const onMessage = (e: WebViewMessageEvent) => {
    const ev = parseMapEvent(e.nativeEvent.data);
    if (!ev) return;
    switch (ev.type) {
      case 'ready': {
        ready.current = true;
        const restoring = restoringRef.current;
        restoringRef.current = false;
        if (!restoring && ev.region) {
          regionRef.current = ev.region;
          setRegion(ev.region);
        }
        send({ type: 'scene', scene: sceneRef.current });
        if (circleRef.current) send({ type: 'circle', circle: circleRef.current });
        if (restoring) {
          const r = regionRef.current;
          send({ type: 'view', lat: r.latitude, lon: r.longitude, zoom: zoomForRegion(r, width, height), animate: false });
        }
        if (pendingCam.current) {
          const cam = pendingCam.current;
          pendingCam.current = null;
          send(cam);
        }
        break;
      }
      case 'move':
        if (!(addMode || pickMode) || Date.now() - lastLive.current < 120) return;
        lastLive.current = Date.now();
        setLiveCenter({ lat: ev.lat, lon: ev.lon });
        break;
      case 'moveend': {
        const r = ev.region;
        regionRef.current = r;
        setRegion(r);
        setMapCenter({ lat: r.latitude, lon: r.longitude });
        setLiveCenter({ lat: r.latitude, lon: r.longitude });
        break;
      }
      case 'tap':
        handlers.current.get(ev.id)?.();
        break;
      case 'mapTap':
        if (Date.now() - lastOverlayPress.current < 400 || addMode || pickMode) return;
        if (view !== 'home') home();
        else if (nav.current.snap > 0) dispatch({ type: 'snap', snap: 0 });
        break;
      case 'longPress': {
        const p = { lat: ev.lat, lon: ev.lon };
        openPlace({ kind: 'pin', name: placeLabel(p), address: `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, lat: p.lat, lon: p.lon });
        break;
      }
    }
  };

  return (
    <WebView
      key={webKey}
      ref={web as React.Ref<any>}
      style={StyleSheet.absoluteFill}
      source={source}
      originWhitelist={ORIGIN_WHITELIST}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
      applicationNameForUserAgent="KotaSiaga/0.1.0"
      setBuiltInZoomControls={false}
      scalesPageToFit={false}
      javaScriptEnabled
      domStorageEnabled
      onMessage={onMessage}
      onContentProcessDidTerminate={remountWebView}
      onRenderProcessGone={remountWebView}
      onLoadStart={() => {
        ready.current = false;
      }}
      setSupportMultipleWindows={false}
      allowFileAccess={false}
      overScrollMode="never"
      scrollEnabled={false}
      bounces={false}
      accessibilityLabel="Peta"
    />
  );
}
