const fs = require('fs');
const path = require('path');

const dist = path.dirname(require.resolve('leaflet/dist/leaflet.js'));
const version = require('leaflet/package.json').version;
const js = fs.readFileSync(path.join(dist, 'leaflet.js'), 'utf8');
const css = fs.readFileSync(path.join(dist, 'leaflet.css'), 'utf8');
const out = `// SPDX-License-Identifier: BSD-2-Clause (leaflet@${version})
export const LEAFLET_VERSION = ${JSON.stringify(version)};
export const LEAFLET_JS = ${JSON.stringify(js)};
export const LEAFLET_CSS = ${JSON.stringify(css)};
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', 'map', 'leafletAsset.ts'), out);
