import { escapeHtml, glyphFor, inlineScript, lonDeltaForZoom, parseMapEvent, regionFromBounds, toInjection, zoomForRegion, type MapCommand } from '../bridge';
import { buildMapHtml } from '../mapHtml';
import { reportPin } from '../PinView';
import { LEAFLET_JS } from '../leafletAsset';

describe('zoom / delta conversion', () => {
  it('round-trips longitude delta through zoom', () => {
    const r = { latitude: -6.9, longitude: 107.6, latitudeDelta: 0.03, longitudeDelta: 0.03 };
    const z = zoomForRegion(r, 400, 2000);
    expect(lonDeltaForZoom(z, 400)).toBeCloseTo(0.03, 6);
  });
  it('fits the tighter axis and clamps', () => {
    const r = { latitude: -6.9, longitude: 107.6, latitudeDelta: 0.09, longitudeDelta: 0.01 };
    expect(zoomForRegion(r, 400, 800)).toBeLessThan(zoomForRegion({ ...r, latitudeDelta: 0.01 }, 400, 800) + 1e-9);
    expect(zoomForRegion({ ...r, latitudeDelta: 1e-9, longitudeDelta: 1e-9 }, 400, 800)).toBe(19);
  });
  it('builds a region from bounds', () => {
    expect(regionFromBounds(-7, 107.5, -6.8, 107.7)).toEqual({ latitude: -6.9, longitude: 107.6, latitudeDelta: expect.closeTo(0.2), longitudeDelta: expect.closeTo(0.2) });
  });
});

describe('parseMapEvent', () => {
  it('accepts valid events', () => {
    expect(parseMapEvent('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMapEvent('{"type":"tap","id":"rep:1"}')).toEqual({ type: 'tap', id: 'rep:1' });
    expect(parseMapEvent('{"type":"longPress","lat":-6.9,"lon":107.6}')).toEqual({ type: 'longPress', lat: -6.9, lon: 107.6 });
    expect(parseMapEvent('{"type":"moveend","s":-7,"w":107.5,"n":-6.8,"e":107.7}')).toMatchObject({ type: 'moveend', region: { latitude: -6.9 } });
  });
  it('rejects junk', () => {
    for (const raw of [null, 42, 'not json', '[]', '{"type":"eval"}', '{"type":"move","lat":"1","lon":2}', '{"type":"move","lat":95,"lon":2}', '{"type":"tap","id":""}', '{"type":"moveend","s":1,"w":0,"n":0,"e":1}', 'x'.repeat(5000)]) {
      expect(parseMapEvent(raw)).toBeNull();
    }
  });
});

describe('bridge serialization and escaping', () => {
  const evil = '</script><img src=x onerror=alert(1)>"\'`${x}\u2028';
  it('injection carries hostile text only as a JSON string literal', () => {
    const cmd: MapCommand = { type: 'scene', scene: { shapes: [], marks: [{ kind: 'chip', id: 'c', lat: 0, lon: 0, z: 1, text: evil, bg: '#fff', fg: '#000', label: evil }], reduceMotion: false } };
    const js = toInjection(cmd);
    const m = js.match(/^window\.ksRecv && window\.ksRecv\((".*")\);true;$/s);
    expect(m).not.toBeNull();
    expect(JSON.parse(JSON.parse(m![1]))).toEqual(cmd);
  });
  it('escapes html', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
  it('neutralizes script terminators when inlining', () => {
    expect(inlineScript('a("</SCRIPT>")<!--')).not.toMatch(/<\/script|<!--/i);
  });
  it('page has inlined leaflet, numeric init only, and no innerHTML', () => {
    const html = buildMapHtml({ lat: -6.9, lon: 107.6, zoom: 14 });
    expect(html).toContain('window.KS_INIT={"lat":-6.9,"lon":107.6,"zoom":14}');
    expect(html).toContain('L.map(');
    expect(html.replace(inlineScript(LEAFLET_JS), '')).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write|unpkg|cdnjs|jsdelivr/);
    expect(html).toContain('basemaps.cartocdn.com/rastertiles/voyager');
    expect(html).toContain('OpenStreetMap');
    expect((html.match(/<\/script>/g) ?? []).length).toBe(3);
  });
  it('maps report variants and icons', () => {
    const p = reportPin({ id: 'rep:1', lat: 0, lon: 0, icon: 'home-flood', variant: 'mine', selected: true, label: 'x', isNew: true });
    expect(p).toMatchObject({ kind: 'report', size: 48, dashed: true, selected: true, pop: true, z: 30, glyph: glyphFor('home-flood') });
    expect(glyphFor('unknown')).toBe('•');
  });
});
