import { glyphFor, inlineScript, inlineStyle, parseMapEvent, regionFromBounds, rgba, toInjection, zoomForRegion, type MapCommand } from '../bridge';
import { ORIGIN_WHITELIST, TILE_BASE_URL, buildMapHtml, isAllowedAttributionUrl, isInitialDocumentUrl } from '../mapHtml';
import { clusterBubble, pointMarker, reportPin } from '../PinView';
import { LEAFLET_JS, LEAFLET_VERSION } from '../leafletAsset';
import { riskColors } from '../../theme/theme';

const lonDelta = (zoom: number, widthPx: number) => (360 * widthPx) / (256 * 2 ** zoom);

describe('zoom / delta conversion', () => {
  it('round-trips longitude delta through zoom', () => {
    const r = { latitude: -6.9, longitude: 107.6, latitudeDelta: 0.03, longitudeDelta: 0.03 };
    const z = zoomForRegion(r, 400, 2000);
    expect(lonDelta(z, 400)).toBeCloseTo(0.03, 6);
  });
  it('fits the tighter axis and clamps', () => {
    const r = { latitude: -6.9, longitude: 107.6, latitudeDelta: 0.09, longitudeDelta: 0.01 };
    expect(zoomForRegion(r, 400, 800)).toBeLessThan(zoomForRegion({ ...r, latitudeDelta: 0.01 }, 400, 800) + 1e-9);
    expect(zoomForRegion({ ...r, latitudeDelta: 1e-9, longitudeDelta: 1e-9 }, 400, 800)).toBe(19);
  });
  it('guards degenerate deltas, dimensions, non-finite inputs, and polar latitudes', () => {
    const base = { latitude: -6.9, longitude: 107.6, latitudeDelta: 0.03, longitudeDelta: 0.03 };
    const bad = [
      zoomForRegion({ ...base, latitudeDelta: 0 }, 400, 800),
      zoomForRegion({ ...base, latitudeDelta: -0.01 }, 400, 800),
      zoomForRegion({ ...base, longitudeDelta: 0 }, 400, 800),
      zoomForRegion({ ...base, longitudeDelta: -0.01 }, 400, 800),
      zoomForRegion(base, 0, 800),
      zoomForRegion(base, 400, 0),
      zoomForRegion(base, -100, 800),
      zoomForRegion({ ...base, latitude: Number.NaN }, 400, 800),
      zoomForRegion({ ...base, longitudeDelta: Number.POSITIVE_INFINITY }, 400, 800),
      zoomForRegion({ ...base, latitude: 90, latitudeDelta: 20 }, 400, 800),
      zoomForRegion({ ...base, latitude: -90, latitudeDelta: 0.1 }, 400, 800),
      zoomForRegion({ ...base, latitude: 89, latitudeDelta: 0.01 }, 400, 800),
    ];
    for (const z of bad) {
      expect(Number.isFinite(z)).toBe(true);
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThanOrEqual(19);
    }
  });
  it('builds a region from bounds', () => {
    expect(regionFromBounds(-7, 107.5, -6.8, 107.7)).toEqual({ latitude: -6.9, longitude: 107.6, latitudeDelta: expect.closeTo(0.2), longitudeDelta: expect.closeTo(0.2) });
  });
});

describe('parseMapEvent', () => {
  it('accepts valid events including ready with bounds', () => {
    expect(parseMapEvent('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMapEvent('{"type":"ready","s":-7,"w":107.5,"n":-6.8,"e":107.7}')).toEqual({
      type: 'ready',
      region: { latitude: -6.9, longitude: 107.6, latitudeDelta: expect.closeTo(0.2), longitudeDelta: expect.closeTo(0.2) },
    });
    expect(parseMapEvent('{"type":"tap","id":"rep:1"}')).toEqual({ type: 'tap', id: 'rep:1' });
    expect(parseMapEvent('{"type":"longPress","lat":-6.9,"lon":107.6}')).toEqual({ type: 'longPress', lat: -6.9, lon: 107.6 });
    expect(parseMapEvent('{"type":"moveend","s":-7,"w":107.5,"n":-6.8,"e":107.7}')).toMatchObject({ type: 'moveend', region: { latitude: -6.9 } });
    expect(parseMapEvent('{"type":"mapTap"}')).toEqual({ type: 'mapTap' });
  });
  it('rejects junk and degenerate bounds', () => {
    for (const raw of [
      null,
      42,
      'not json',
      '[]',
      '{"type":"eval"}',
      '{"type":"move","lat":"1","lon":2}',
      '{"type":"move","lat":95,"lon":2}',
      '{"type":"tap","id":""}',
      '{"type":"tap","id":"' + 'a'.repeat(257) + '"}',
      '{"type":"moveend","s":1,"w":0,"n":0,"e":1}',
      '{"type":"moveend","s":-6.9,"w":107.5,"n":-6.9,"e":107.7}',
      '{"type":"moveend","s":-7,"w":107.6,"n":-6.8,"e":107.6}',
      '{"type":"moveend","s":-7,"w":107.7,"n":-6.8,"e":107.5}',
      '{"type":"ready","s":-6.9,"w":107.5,"n":-6.9,"e":107.7}',
      '{"type":"ready","s":-7,"w":107.7,"n":-6.8,"e":107.5}',
      '{"type":"ready","s":-7}',
      'x'.repeat(5000),
    ]) {
      expect(parseMapEvent(raw)).toBeNull();
    }
  });
});

describe('bridge serialization, escaping, and helpers', () => {
  const evil = '</script><img src=x onerror=alert(1)>"\'`${x}\u2028\u2029';
  it('injection carries hostile text as a JSON string literal and escapes line separators', () => {
    const cmd: MapCommand = { type: 'scene', scene: { shapes: [], marks: [{ kind: 'chip', id: 'c', lat: 0, lon: 0, z: 1, text: evil, bg: '#fff', fg: '#000', label: evil }], reduceMotion: false } };
    const js = toInjection(cmd);
    expect(js).not.toMatch(/[\u2028\u2029]/);
    const m = js.match(/^window\.ksRecv && window\.ksRecv\((".*")\);true;$/s);
    expect(m).not.toBeNull();
    expect(JSON.parse(JSON.parse(m![1]))).toEqual(cmd);
  });
  it('neutralizes script and style terminators when inlining', () => {
    expect(inlineScript('a("</SCRIPT>")<!--')).not.toMatch(/<\/script|<!--/i);
    expect(inlineStyle('body{}</STYLE><script>alert(1)</script>')).not.toMatch(/<\/style/i);
  });
  it('converts hex colors to rgba', () => {
    expect(rgba('#0061A4', 0.15)).toBe('rgba(0,97,164,0.15)');
    expect(rgba('#BA1A1A', 0.1)).toBe('rgba(186,26,26,0.1)');
  });
  it('validates initial document and attribution URLs', () => {
    expect(ORIGIN_WHITELIST).toEqual(['*']);
    expect(isInitialDocumentUrl(TILE_BASE_URL)).toBe(true);
    expect(isInitialDocumentUrl(`${TILE_BASE_URL}/`)).toBe(true);
    expect(isInitialDocumentUrl('about:blank')).toBe(true);
    expect(isInitialDocumentUrl(`${TILE_BASE_URL}/other`)).toBe(false);
    expect(isInitialDocumentUrl(`${TILE_BASE_URL}.evil.com`)).toBe(false);
    expect(isInitialDocumentUrl('https://evil.example')).toBe(false);
    expect(isAllowedAttributionUrl('https://www.openstreetmap.org/copyright')).toBe(true);
    expect(isAllowedAttributionUrl('https://openstreetmap.org/copyright')).toBe(true);
    expect(isAllowedAttributionUrl('http://www.openstreetmap.org/copyright')).toBe(false);
    expect(isAllowedAttributionUrl('https://evil-openstreetmap.org')).toBe(false);
    expect(isAllowedAttributionUrl('https://openstreetmap.org.evil.com')).toBe(false);
    expect(isAllowedAttributionUrl('https://carto.com/attributions')).toBe(false);
    expect(isAllowedAttributionUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedAttributionUrl('not a url')).toBe(false);
  });
  it('page has inlined leaflet, numeric init only, valid inline script, and no innerHTML', () => {
    const html = buildMapHtml({ lat: -6.9, lon: 107.6, zoom: 14, attrBottom: 156 });
    expect(html).toContain('window.KS_INIT={"lat":-6.9,"lon":107.6,"zoom":14}');
    expect(html).toContain('.leaflet-bottom.leaflet-left{bottom:156px}');
    expect(html).toContain('L.map(');
    expect(html).toContain('tapHold: false');
    expect(html).not.toContain('tap: false');
    expect(html).toContain('.leaflet-marker-icon, .leaflet-control');
    expect(html.replace(inlineScript(LEAFLET_JS), '')).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write|unpkg|cdnjs|jsdelivr/);
    expect(html).toContain('tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(html).not.toMatch(/carto/i);
    expect(html).toContain('OpenStreetMap');
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts).toHaveLength(3);
    expect(() => new Function(scripts[2])).not.toThrow();
  });
  it('registers OSM tile layer, backs off tileerror retries, and redraws on online', () => {
    jest.useFakeTimers();
    try {
      const html = buildMapHtml({ lat: -6.9, lon: 107.6, zoom: 14 });
      const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      const tileHandlers: Record<string, () => void> = {};
      const winHandlers: Record<string, () => void> = {};
      const osmLayer = {
        addTo: jest.fn(),
        on: jest.fn((ev: string, fn: () => void) => {
          tileHandlers[ev] = fn;
        }),
        redraw: jest.fn(),
      };
      osmLayer.addTo.mockReturnValue(osmLayer);
      const mapStub = {
        setView: jest.fn(),
        on: jest.fn(),
        getContainer: () => ({ addEventListener: jest.fn() }),
        getBounds: () => ({ getSouth: () => -7, getWest: () => 107.5, getNorth: () => -6.8, getEast: () => 107.7 }),
      };
      mapStub.setView.mockReturnValue(mapStub);
      const layerGroup = { addTo: jest.fn() };
      layerGroup.addTo.mockReturnValue(layerGroup);
      const LStub = {
        map: jest.fn(() => mapStub),
        control: { attribution: jest.fn(() => ({ addTo: jest.fn() })) },
        tileLayer: jest.fn(() => osmLayer),
        layerGroup: jest.fn(() => layerGroup),
      };
      const winStub = {
        KS_INIT: { lat: -6.9, lon: 107.6, zoom: 14 },
        ReactNativeWebView: { postMessage: jest.fn() },
        addEventListener: jest.fn((ev: string, fn: () => void) => {
          winHandlers[ev] = fn;
        }),
      };

      new Function('window', 'L', scripts[2])(winStub, LStub);

      expect(LStub.tileLayer).toHaveBeenCalledWith(
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        expect.objectContaining({ maxZoom: 19 }),
      );
      expect(osmLayer.addTo).toHaveBeenCalledWith(mapStub);

      // Coalesce burst of tileerrors and back off 3s -> 6s -> 12s, then stop at 3 attempts
      tileHandlers.tileerror();
      tileHandlers.tileerror();
      jest.advanceTimersByTime(2999);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(0);
      jest.advanceTimersByTime(1);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(1);

      tileHandlers.tileerror();
      jest.advanceTimersByTime(5999);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(1);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(2);

      tileHandlers.tileerror();
      jest.advanceTimersByTime(11999);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(1);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(3);

      // 4th error is capped until tileload or online
      tileHandlers.tileerror();
      jest.advanceTimersByTime(60000);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(3);

      // tileload resets retry counter
      tileHandlers.tileload();
      tileHandlers.tileerror();
      jest.advanceTimersByTime(3000);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(4);

      // online cancels pending retry timer and redraws immediately
      tileHandlers.tileerror();
      winHandlers.online();
      expect(osmLayer.redraw).toHaveBeenCalledTimes(5);
      jest.advanceTimersByTime(60000);
      expect(osmLayer.redraw).toHaveBeenCalledTimes(5);
    } finally {
      jest.useRealTimers();
    }
  });
  it('clamps and guards degenerate buildMapHtml inputs', () => {
    const html = buildMapHtml({ lat: Number.NaN, lon: Number.POSITIVE_INFINITY, zoom: -5, attrBottom: Number.NaN });
    const match = html.match(/window\.KS_INIT=(\{[^}]+\});/);
    expect(match).not.toBeNull();
    const init = JSON.parse(match![1]);
    expect(Number.isFinite(init.lat)).toBe(true);
    expect(Number.isFinite(init.lon)).toBe(true);
    expect(init.zoom).toBe(0);
    expect(html).toContain('.leaflet-bottom.leaflet-left{bottom:140px}');

    const polar = buildMapHtml({ lat: 95, lon: -220, zoom: 42, attrBottom: 9999 });
    expect(polar).toContain('window.KS_INIT={"lat":85.0511,"lon":-180,"zoom":19}');
    expect(polar).toContain('.leaflet-bottom.leaflet-left{bottom:600px}');
  });
  it('maps report pins, cluster bubbles, and partner point markers', () => {
    const p = reportPin({ id: 'rep:1', lat: 0, lon: 0, icon: 'home-flood', variant: 'mine', selected: true, label: 'x', isNew: true });
    expect(p).toMatchObject({ kind: 'report', size: 48, dashed: true, selected: true, pop: true, z: 30, glyph: glyphFor('home-flood') });
    expect(glyphFor('unknown')).toBe('•');

    const cl = clusterBubble({ id: 'clu:0:4', lat: -6.9, lon: 107.6, count: 4 });
    expect(cl).toEqual({
      kind: 'cluster',
      id: 'clu:0:4',
      lat: -6.9,
      lon: 107.6,
      count: 4,
      z: 25,
      label: '4 laporan di sini. Ketuk untuk memperbesar.',
    });

    const safePt = pointMarker({ id: 'tour:1', lat: -6.9, lon: 107.6, icon: 'camera-outline', label: 'A', risk: 'safe' });
    expect(safePt).toMatchObject({ kind: 'point', id: 'tour:1', glyph: glyphFor('camera-outline'), ring: null, z: 15 });

    const dangerPt = pointMarker({ id: 'don:1', lat: -6.9, lon: 107.6, icon: 'water', label: 'B', risk: 'danger' });
    expect(dangerPt).toMatchObject({ kind: 'point', id: 'don:1', glyph: glyphFor('water'), ring: riskColors.danger.line, z: 15 });
  });
  it('keeps LEAFLET_VERSION in sync with leaflet/package.json', () => {
    const pkg = require('leaflet/package.json');
    expect(LEAFLET_VERSION).toBe(pkg.version);
  });
});
