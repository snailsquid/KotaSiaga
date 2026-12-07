import { LEAFLET_CSS, LEAFLET_JS } from './leafletAsset';
import { inlineScript, inlineStyle } from './bridge';

export const TILE_BASE_URL = 'https://kotasiaga-int.arkk.dev';

const CSS = `
html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#E8ECEF}
.leaflet-container{-webkit-tap-highlight-color:transparent;font-family:sans-serif}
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
  var map = L.map('map', { zoomControl: false, attributionControl: true, zoomSnap: 0, zoomDelta: 0.5, tap: false, minZoom: 9, maxZoom: 19 })
    .setView([INIT.lat, INIT.lon], INIT.zoom);
  map.attributionControl.setPrefix(false);
  var ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  var carto = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { subdomains: 'abcd', maxZoom: 19, attribution: ATTR + ' &copy; <a href="https://carto.com/attributions">CARTO</a>' });
  var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: ATTR });
  var tileErrors = 0, tileOk = 0, fellBack = false;
  carto.on('tileload', function () { tileOk++; });
  carto.on('tileerror', function () {
    tileErrors++;
    if (!fellBack && tileErrors >= 4 && tileErrors > tileOk) { fellBack = true; map.removeLayer(carto); osm.addTo(map); }
  });
  carto.addTo(map);

  var shapes = L.layerGroup().addTo(map);
  var marks = L.layerGroup().addTo(map);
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
        if (m.pop && !SCENE_RM) ring.classList.add('ks-pop');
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

  function onCmd(c) {
    if (!c || typeof c !== 'object') return;
    if (c.type === 'scene' && c.scene) render(c.scene);
    else if (c.type === 'view' && isFinite(c.lat) && isFinite(c.lon) && isFinite(c.zoom)) {
      if (c.animate) map.flyTo([c.lat, c.lon], c.zoom, { duration: 0.45 }); else map.setView([c.lat, c.lon], c.zoom, { animate: false });
    } else if (c.type === 'fit' && Array.isArray(c.pts) && c.pts.length) {
      var p = c.pad || [0, 0, 0, 0];
      map.fitBounds(L.latLngBounds(c.pts), { paddingTopLeft: [p[3], p[0]], paddingBottomRight: [p[1], p[2]], animate: !!c.animate });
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
  function onMarker(t) { return t && t.closest && t.closest('.leaflet-marker-icon, .leaflet-interactive'); }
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

  post({ type: 'ready' });
})();
`;

export function buildMapHtml(init: { lat: number; lon: number; zoom: number }): string {
  const safe = { lat: Number(init.lat), lon: Number(init.lon), zoom: Number(init.zoom) };
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${inlineStyle(LEAFLET_CSS)}${CSS}</style></head><body><div id="map"></div>
<script>${inlineScript(LEAFLET_JS)}</script>
<script>window.KS_INIT=${JSON.stringify(safe)};</script>
<script>${inlineScript(SCRIPT)}</script></body></html>`;
}
