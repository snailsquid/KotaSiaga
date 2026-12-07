import { LEAFLET_CSS, LEAFLET_JS } from './leafletAsset';
import { inlineScript, inlineStyle } from './bridge';

export const TILE_BASE_URL = 'https://kotasiaga-int.arkk.dev';
export const ORIGIN_WHITELIST = [TILE_BASE_URL, 'about:blank'];

export function isInitialDocumentUrl(url: string): boolean {
  return url === TILE_BASE_URL || url === `${TILE_BASE_URL}/` || url === 'about:blank';
}

export function isAllowedAttributionUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return h === 'openstreetmap.org' || h.endsWith('.openstreetmap.org') || h === 'carto.com' || h.endsWith('.carto.com');
  } catch {
    return false;
  }
}

const MAX_LAT = 85.0511;

function finiteOr(v: number, fallback: number, lo: number, hi: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
}

const CSS = `
html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#E8ECEF}
.leaflet-container{-webkit-tap-highlight-color:transparent;font-family:sans-serif}
.leaflet-bottom.leaflet-left{left:8px}
.leaflet-control-attribution{font-size:10px;border-radius:4px;background:rgba(255,255,255,0.78)}
.ks{display:flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:50%;box-shadow:0 1px 3px rgba(0,0,0,.35)}
.ks-pop{animation:ks-pop .45s cubic-bezier(.3,1.6,.6,1)}
@keyframes ks-pop{from{transform:scale(.4)}to{transform:scale(1)}}
.ks-chip{display:inline-flex;align-items:center;gap:3px;padding:2px 6px 2px 4px;border-radius:8px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.3);transform:translate(-50%,-140%)}
.ks-icon{background:none;border:none}
`;

const SCRIPT = String.raw`
(function () {
  var INIT = window.KS_INIT;
  var post = function (m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  function isNum(x) { return typeof x === 'number' && Number.isFinite(x); }
  var map = L.map('map', { zoomControl: false, attributionControl: false, zoomSnap: 0, zoomDelta: 0.5, tapHold: false, minZoom: 9, maxZoom: 19 })
    .setView([INIT.lat, INIT.lon], INIT.zoom);
  L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
  var ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  var carto = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { subdomains: 'abcd', maxZoom: 19, attribution: ATTR + ' &copy; <a href="https://carto.com/attributions">CARTO</a>' });
  var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: ATTR });
  var activeTile = carto, osmOk = false, consecErr = 0, lastSwitch = 0;
  function useTile(next) {
    if (activeTile === next) return;
    map.removeLayer(activeTile);
    activeTile = next;
    consecErr = 0;
    lastSwitch = Date.now();
    activeTile.addTo(map);
  }
  function onTileLoad(layer) {
    if (layer !== activeTile) return;
    consecErr = 0;
    if (layer === osm) osmOk = true;
  }
  function onTileError(layer) {
    if (layer !== activeTile) return;
    consecErr++;
    if (consecErr >= 4 && Date.now() - lastSwitch >= 10000) {
      useTile(activeTile === carto ? osm : carto);
    }
  }
  carto.on('tileload', function () { onTileLoad(carto); });
  carto.on('tileerror', function () { onTileError(carto); });
  osm.on('tileload', function () { onTileLoad(osm); });
  osm.on('tileerror', function () { onTileError(osm); });
  window.addEventListener('online', function () {
    consecErr = 0;
    if (activeTile === osm && !osmOk) useTile(carto);
    else activeTile.redraw();
  });
  carto.addTo(map);

  var shapes = L.layerGroup().addTo(map);
  var marks = L.layerGroup().addTo(map);
  var liveCircle = null;
  var popped = Object.create(null);
  var overlayAt = 0;
  var tapped = function (id) { overlayAt = Date.now(); if (id) post({ type: 'tap', id: id }); };

  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  function circleEl(size, bg, border, bw, dashed) {
    var e = el('div', 'ks');
    e.style.width = size + 'px'; e.style.height = size + 'px';
    e.style.background = bg; e.style.border = bw + 'px ' + (dashed ? 'dashed ' : 'solid ') + border;
    return e;
  }
  function glyph(e, g, px) { var s = el('span'); s.style.fontSize = px + 'px'; s.style.lineHeight = '1'; s.textContent = g; e.appendChild(s); return e; }

  function markEl(m) {
    var e, size;
    switch (m.kind) {
      case 'report':
        e = glyph(circleEl(m.size, m.bg, m.border, 2, m.dashed), m.glyph, m.selected ? 22 : 18);
        var ring = circleEl(m.size + 8, m.selected ? 'rgba(0,97,164,0.45)' : 'transparent', 'transparent', 0, false);
        ring.style.boxShadow = 'none';
        ring.appendChild(e);
        if (m.pop && !SCENE_RM && !(m.id && popped[m.id])) {
          ring.classList.add('ks-pop');
          if (m.id) popped[m.id] = 1;
        }
        return { e: ring, size: m.size + 8 };
      case 'cluster':
        size = m.count >= 10 ? 48 : 44;
        e = circleEl(size, '#2E3135', '#FFFFFF', 3, false);
        var t = el('span'); t.style.color = '#EFF0F7'; t.style.fontWeight = '600'; t.style.fontSize = '14px'; t.textContent = String(m.count);
        e.appendChild(t);
        return { e: e, size: size };
      case 'point':
        e = glyph(circleEl(28, '#F2DAFF', m.ring || '#FFFFFF', m.ring ? 3 : 2, false), m.glyph, 14);
        return { e: e, size: 28 };
      case 'disaster':
        e = glyph(circleEl(32, '#BA1A1A', '#FFFFFF', 2, false), '⚠', 16);
        e.style.color = '#FFFFFF';
        return { e: e, size: 32 };
      case 'dest':
        e = el('div'); e.style.width = '30px'; e.style.height = '40px';
        e.style.background = 'radial-gradient(circle at 50% 38%, #FFFFFF 0 5px, transparent 6px), #BA1A1A';
        e.style.borderRadius = '50% 50% 50% 50% / 40% 40% 60% 60%';
        e.style.clipPath = 'polygon(0 0,100% 0,100% 65%,50% 100%,0 65%)';
        return { e: e, size: 0, anchor: [15, 40] };
      case 'me':
        e = el('div', 'ks'); e.style.width = '48px'; e.style.height = '48px'; e.style.background = 'rgba(66,133,244,0.18)'; e.style.boxShadow = 'none';
        e.appendChild(circleEl(18, '#4285F4', '#FFFFFF', 3, false));
        return { e: e, size: 48 };
      case 'chip':
        e = el('div', 'ks-chip'); e.style.background = m.bg; e.style.color = m.fg;
        var a = el('span'); a.textContent = '⚠'; e.appendChild(a);
        var tx = el('span'); tx.textContent = m.text; e.appendChild(tx);
        return { e: e, size: 0, anchor: [0, 0] };
    }
    return null;
  }

  var SCENE_RM = false;
  function render(scene) {
    SCENE_RM = !!scene.reduceMotion;
    shapes.clearLayers(); marks.clearLayers();
    (scene.shapes || []).forEach(function (s) {
      var opt = { interactive: !!s.id, bubblingMouseEvents: false };
      var l;
      if (s.t === 'poly') { opt.stroke = false; opt.fillColor = s.fill; opt.fillOpacity = 1; l = L.polygon(s.pts, opt); }
      else if (s.t === 'line') { opt.color = s.color; opt.weight = s.width; opt.opacity = 1; opt.lineCap = 'round'; opt.lineJoin = 'round'; l = L.polyline(s.pts, opt); }
      else if (s.t === 'circle') { opt.fillColor = s.fill; opt.fillOpacity = 1; opt.color = s.stroke; opt.weight = s.sw; l = L.circle(s.c, Object.assign(opt, { radius: s.r })); }
      if (!l) return;
      if (s.id) l.on('click', function (ev) { L.DomEvent.stop(ev); tapped(s.id); });
      shapes.addLayer(l);
    });
    (scene.marks || []).forEach(function (m) {
      var r = markEl(m);
      if (!r) return;
      if (m.label) { r.e.setAttribute('aria-label', m.label); r.e.setAttribute('role', m.id ? 'button' : 'img'); }
      var icon = L.divIcon({ html: r.e, className: 'ks-icon', iconSize: [r.size, r.size], iconAnchor: r.anchor || [r.size / 2, r.size / 2] });
      var mk = L.marker([m.lat, m.lon], { icon: icon, interactive: !!m.id, keyboard: false, zIndexOffset: m.z * 100, bubblingMouseEvents: false });
      if (m.id) mk.on('click', function (ev) { L.DomEvent.stop(ev); tapped(m.id); });
      marks.addLayer(mk);
    });
  }

  function setCircle(c) {
    if (!c) {
      if (liveCircle) { map.removeLayer(liveCircle); liveCircle = null; }
      return;
    }
    if (!Array.isArray(c.c) || !isNum(c.c[0]) || !isNum(c.c[1]) || !isNum(c.r) || c.r <= 0) return;
    if (liveCircle) {
      liveCircle.setLatLng(c.c);
      liveCircle.setRadius(c.r);
    } else {
      liveCircle = L.circle(c.c, { radius: c.r, fillColor: c.fill, fillOpacity: 1, color: c.stroke, weight: c.sw, interactive: false, bubblingMouseEvents: false }).addTo(map);
    }
  }

  function onCmd(c) {
    if (!c || typeof c !== 'object') return;
    if (c.type === 'scene' && c.scene) render(c.scene);
    else if (c.type === 'circle') setCircle(c.circle);
    else if (c.type === 'view' && isNum(c.lat) && isNum(c.lon) && isNum(c.zoom)) {
      var lat = Math.max(-85.0511, Math.min(85.0511, c.lat));
      var lon = Math.max(-180, Math.min(180, c.lon));
      var zoom = Math.max(0, Math.min(19, c.zoom));
      if (c.animate) map.flyTo([lat, lon], zoom, { duration: 0.45 }); else map.setView([lat, lon], zoom, { animate: false });
    } else if (c.type === 'fit' && Array.isArray(c.pts) && c.pts.length) {
      var pts = c.pts.filter(function (pt) { return Array.isArray(pt) && isNum(pt[0]) && isNum(pt[1]); });
      if (!pts.length) return;
      var p = c.pad || [0, 0, 0, 0];
      map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [p[3], p[0]], paddingBottomRight: [p[1], p[2]], animate: !!c.animate });
    }
  }
  window.ksRecv = function (raw) { try { onCmd(JSON.parse(raw)); } catch (e) {} };

  var lastMove = 0;
  map.on('move', function () {
    var now = Date.now();
    if (now - lastMove < 100) return;
    lastMove = now;
    var c = map.getCenter();
    post({ type: 'move', lat: c.lat, lon: c.lng });
  });
  map.on('moveend', function () {
    var b = map.getBounds();
    post({ type: 'moveend', s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() });
  });

  var press = null, longFired = 0;
  var box = map.getContainer();
  function onMarker(t) {
    var e = t && t.closest ? t : t && t.parentElement;
    return !!(e && e.closest && e.closest('.leaflet-marker-icon, .leaflet-control'));
  }
  box.addEventListener('touchstart', function (ev) {
    if (press) { clearTimeout(press.t); press = null; }
    if (ev.touches.length !== 1 || onMarker(ev.target)) return;
    var t = ev.touches[0];
    var start = { x: t.clientX, y: t.clientY };
    press = { start: start, t: setTimeout(function () {
      press = null;
      longFired = Date.now();
      var r = box.getBoundingClientRect();
      var ll = map.containerPointToLatLng([start.x - r.left, start.y - r.top]);
      post({ type: 'longPress', lat: ll.lat, lon: ll.lng });
    }, 500) };
  }, { passive: true });
  box.addEventListener('touchmove', function (ev) {
    if (!press) return;
    var t = ev.touches[0];
    if (ev.touches.length !== 1 || Math.abs(t.clientX - press.start.x) > 10 || Math.abs(t.clientY - press.start.y) > 10) { clearTimeout(press.t); press = null; }
  }, { passive: true });
  var endPress = function () { if (press) { clearTimeout(press.t); press = null; } };
  box.addEventListener('touchend', endPress, { passive: true });
  box.addEventListener('touchcancel', endPress, { passive: true });

  map.on('click', function () {
    var now = Date.now();
    if (now - overlayAt < 400 || now - longFired < 700) return;
    post({ type: 'mapTap' });
  });
  map.on('contextmenu', function (ev) { if (ev.originalEvent && ev.originalEvent.preventDefault) ev.originalEvent.preventDefault(); });

  var b0 = map.getBounds();
  if (b0.getNorth() > b0.getSouth() && b0.getEast() > b0.getWest()) {
    post({ type: 'ready', s: b0.getSouth(), w: b0.getWest(), n: b0.getNorth(), e: b0.getEast() });
  } else {
    post({ type: 'ready' });
  }
})();
`;

export function buildMapHtml(init: { lat: number; lon: number; zoom: number; attrBottom?: number }): string {
  const safe = {
    lat: finiteOr(init.lat, -6.9175, -MAX_LAT, MAX_LAT),
    lon: finiteOr(init.lon, 107.6191, -180, 180),
    zoom: finiteOr(init.zoom, 13, 0, 19),
  };
  const attrBottom = Math.round(finiteOr(init.attrBottom ?? 140, 140, 0, 600));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${inlineStyle(LEAFLET_CSS)}${CSS}.leaflet-bottom.leaflet-left{bottom:${attrBottom}px}</style></head><body><div id="map"></div>
<script>${inlineScript(LEAFLET_JS)}</script>
<script>window.KS_INIT=${JSON.stringify(safe)};</script>
<script>${inlineScript(SCRIPT)}</script></body></html>`;
}
