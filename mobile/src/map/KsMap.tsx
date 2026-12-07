import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, useWindowDimensions } from 'react-native';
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
import { parseMapEvent, rgba, toInjection, zoomForRegion, type LatLon, type MapCommand, type Mark, type Region, type Scene, type Shape } from './bridge';
import { TILE_BASE_URL, buildMapHtml } from './mapHtml';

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

export function KsMap({ sheetHalfPx }: { sheetHalfPx: number }) {
  const s = useStore();
  const { data, layers, filters, nav } = s;
  const web = useRef<{ injectJavaScript: (js: string) => void; reload: () => void } | null>(null);
  const ready = useRef(false);
  const [region, setRegion] = useState<Region>(BANDUNG);
  const regionRef = useRef(region);
  regionRef.current = region;
  const lastOverlayPress = useRef(0);
  const lastLive = useRef(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const seenReports = useRef<Set<string> | null>(null);
  const handlers = useRef(new Map<string, () => void>());
  const { width, height } = useWindowDimensions();
  const view = nav.current.view;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
  }, []);

  const send = useCallback((cmd: MapCommand) => {
    if (ready.current) web.current?.injectJavaScript(toInjection(cmd));
  }, []);

  const goTo = useCallback(
    (r: Region) => send({ type: 'view', lat: r.latitude, lon: r.longitude, zoom: zoomForRegion(r, width, height), animate: !reduceMotion }),
    [send, width, height, reduceMotion],
  );

  const html = useMemo(() => buildMapHtml({ lat: BANDUNG.latitude, lon: BANDUNG.longitude, zoom: zoomForRegion(BANDUNG, width, height) }), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    s.mapApi.current = {
      flyTo: (p: Point, zoomIn = true) => {
        const r = regionRef.current;
        const delta = zoomIn ? Math.min(r.latitudeDelta, 0.014) : r.latitudeDelta;
        const shift = (sheetHalfPx / height / 2) * delta;
        goTo({ latitude: p.lat - shift, longitude: p.lon, latitudeDelta: delta, longitudeDelta: delta * (r.longitudeDelta / r.latitudeDelta) });
      },
      fit: (points: Point[]) => send({ type: 'fit', pts: points.map(ll), pad: [140, 48, sheetHalfPx + 32, 48], animate: !reduceMotion }),
      center: () => ({ lat: regionRef.current.latitude, lon: regionRef.current.longitude }),
    };
  }, [s.mapApi, sheetHalfPx, height, goTo, send, reduceMotion]);

  const zoomedOut = region.latitudeDelta > CITY_DELTA;
  const streetLevel = region.latitudeDelta <= STREET_DELTA;

  const zones = useMemo(() => riskZones(data.cells), [data.cells]);
  const stretches = useMemo(() => roadStretches(zones), [zones]);
  const labels = useMemo(() => zoneLabels(zones, data.cells, data.reports, data.disasters), [zones, data.cells, data.reports, data.disasters]);
  const visibleReports = useMemo(() => data.reports.filter((r) => isActive(r) && matchesFilter(r, filters)), [data.reports, filters]);

  const newIds = useMemo(() => {
    const prev = seenReports.current;
    const next = new Set(visibleReports.map((r) => r.id));
    const fresh = new Set<string>();
    if (prev) next.forEach((id) => !prev.has(id) && fresh.add(id));
    seenReports.current = next;
    return fresh;
  }, [visibleReports]);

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
  const placeView = view === 'place' ? (nav.current as any).place : routeView ? routeView.dest : null;
  const routeResult = routeView ? s.routes.result : null;
  const selectedRoute = routeView ? (routeView.view === 'route_detail' ? routeView.routeId : routeView.selected ?? routeResult?.recommended_id) : null;
  const addMode = view === 'subscriptions' && (nav.current as any).add;
  const pickMode = view === 'pick_location';

  const scene = useMemo<Scene>(() => {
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
    const openCell = (cellId: string, at: Point) => s.go({ view: 'cell', cellId, at });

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
            s.go({ view: 'disaster', id: d.id });
            s.mapApi.current?.flyTo(d, false);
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
            if (routeView?.view === 'route') s.dispatch({ type: 'patch', patch: { selected: r.id } as any });
          }),
          pts: r.geometry.coordinates.map(([lon, lat]) => [lat, lon] as LatLon),
          color: sel ? theme.colors.primary : '#9CBDE0',
          width: sel ? 7 : 5,
        });
      }
    }
    const pin = (id: string, isNew: boolean, selected: boolean) => {
      const r = data.reports.find((x) => x.id === id);
      if (!r) return;
      const mine = s.myReports.has(r.id);
      const verified = r.status === 'verified';
      const conf = r.confirm_count ?? 0;
      const status = verified ? `dipastikan ${conf} warga` : `perlu dipastikan, ${Math.min(conf, 3)} dari 3`;
      const dist = s.me ? `, ${spokenDistance(distanceM(s.me, r))}` : '';
      marks.push(
        reportPin({
          id: on(`rep:${r.id}`, () => s.openReport(r.id)),
          lat: r.lat,
          lon: r.lon,
          icon: CATEGORIES[r.category].icon,
          variant: mine ? 'mine' : verified ? 'verified' : 'waiting',
          selected,
          isNew,
          label: `Laporan ${CATEGORIES[r.category].label.toLowerCase()}, ${status}${dist}`,
        }),
      );
    };
    if (layers.reports) {
      if (clusters) {
        clusters.forEach((g, i) => {
          if (g.ids.length === 1) return pin(g.ids[0], newIds.has(g.ids[0]), false);
          const id = on(`clu:${i}:${g.ids.length}`, () => {
            const r = regionRef.current;
            goTo({ latitude: g.lat, longitude: g.lon, latitudeDelta: r.latitudeDelta / 3, longitudeDelta: r.longitudeDelta / 3 });
          });
          marks.push(clusterBubble({ id, lat: g.lat, lon: g.lon, count: g.ids.length }));
        });
        if (selectedId) pin(selectedId, false, true);
      } else {
        for (const r of visibleReports) pin(r.id, newIds.has(r.id), r.id === selectedId);
      }
    }
    if (layers.tourism) {
      for (const p of s.points.monitor) {
        marks.push(
          pointMarker({
            id: on(`tour:${p.id}`, () => s.openPlace({ id: p.id, kind: 'tourism', name: p.name, lat: p.lat, lon: p.lon })),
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
      for (const p of s.points.destination) {
        marks.push(
          pointMarker({
            id: on(`don:${p.id}`, () => s.openPlace({ id: p.id, kind: 'donor', name: p.name, address: p.address ?? undefined, lat: p.lat, lon: p.lon })),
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
    if (addMode) shapes.push({ t: 'circle', c: ll(s.liveCenter), r: s.subRadius, fill: 'rgba(0,97,164,0.15)', stroke: theme.colors.primary, sw: 2 });
    if (s.me) marks.push({ kind: 'me', lat: s.me.lat, lon: s.me.lon, z: 45, label: 'Lokasimu' });

    handlers.current = h;
    return { shapes, marks, reduceMotion };
  }, [s, layers, zones, stretches, labels, zoomedOut, streetLevel, data, routeResult, selectedRoute, routeView, clusters, selectedId, newIds, visibleReports, placeView, addMode, reduceMotion, goTo]);

  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  useEffect(() => send({ type: 'scene', scene }), [scene, send]);

  const onMessage = (e: WebViewMessageEvent) => {
    const ev = parseMapEvent(e.nativeEvent.data);
    if (!ev) return;
    switch (ev.type) {
      case 'ready':
        ready.current = true;
        send({ type: 'scene', scene: sceneRef.current });
        break;
      case 'move':
        if (!(addMode || pickMode) || Date.now() - lastLive.current < 120) return;
        lastLive.current = Date.now();
        s.setLiveCenter({ lat: ev.lat, lon: ev.lon });
        break;
      case 'moveend': {
        const r = ev.region;
        setRegion(r);
        s.setMapCenter({ lat: r.latitude, lon: r.longitude });
        s.setLiveCenter({ lat: r.latitude, lon: r.longitude });
        break;
      }
      case 'tap':
        handlers.current.get(ev.id)?.();
        break;
      case 'mapTap':
        if (Date.now() - lastOverlayPress.current < 400 || addMode || pickMode) return;
        if (view !== 'home') s.home();
        else if (nav.current.snap > 0) s.dispatch({ type: 'snap', snap: 0 });
        break;
      case 'longPress': {
        const p = { lat: ev.lat, lon: ev.lon };
        s.openPlace({ kind: 'pin', name: placeLabel(p), address: `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, lat: p.lat, lon: p.lon });
        break;
      }
    }
  };

  return (
    <WebView
      ref={web as React.Ref<any>}
      style={StyleSheet.absoluteFill}
      source={{ html, baseUrl: TILE_BASE_URL }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      onMessage={onMessage}
      onContentProcessDidTerminate={() => web.current?.reload()}
      onRenderProcessGone={() => web.current?.reload()}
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
