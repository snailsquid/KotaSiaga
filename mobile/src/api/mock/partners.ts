type Dest = [id: string, name: string, category: string, lat: number, lon: number];

export const MOCK_DESTINATIONS: Dest[] = [
  ['1', 'Kampung Adat Cireundeu', 'culture_history', -6.9497, 107.5375],
  ['3', 'Curug Cimahi', 'nature', -6.811, 107.556],
  ['4', 'Gedung Sate', 'culture_history', -6.9025, 107.6188],
  ['5', 'Museum Konferensi Asia Afrika', 'culture_history', -6.9211, 107.6098],
  ['6', 'Alun-Alun Bandung dan Masjid Raya', 'culture_history', -6.9218, 107.6071],
  ['7', 'Jalan Braga', 'local_culinary', -6.9175, 107.6091],
  ['8', 'Museum Geologi Bandung', 'culture_history', -6.9005, 107.6215],
  ['9', 'Taman Vanda dan Taman Balai Kota', 'nature', -6.9094, 107.6091],
  ['10', 'Saung Angklung Udjo', 'craft', -6.8975, 107.6556],
  ['11', 'Kampung Kreatif Dago Pojok', 'tourism_village', -6.8775, 107.623],
  ['12', 'Sentra Kaos Suci', 'craft', -6.899, 107.637],
  ['13', 'Kampung Wisata Cibunut', 'tourism_village', -6.9135, 107.6155],
];

type Site = [
  name: string,
  organizer: string,
  facility: number | null,
  address: string,
  lat: number,
  lon: number,
  hours: number,
  cap: number,
];

export const MOCK_SITES: Site[] = [
  ['Donor Darah UDD PMI Kota Bandung', 'UDD PMI Kota Bandung', 1, 'Jl. Aceh No. 79, Bandung', -6.9097, 107.6175, 5, 10],
  ['Donor Darah RSUP Dr. Hasan Sadikin', 'RSUP Dr. Hasan Sadikin', 2, 'Jl. Pasteur No. 38, Bandung', -6.8945, 107.5985, 4, 8],
  ['Donor Darah Kampus Ganesha', 'Unit Donor Kampus', 1, 'Jl. Ganesha No. 10, Bandung', -6.8915, 107.6107, 5, 10],
  ['Mobil Unit Alun-Alun Bandung', 'UDD PMI Kota Bandung', 1, 'Alun-Alun Bandung', -6.9218, 107.6071, 3, 4],
  ['Donor Darah RS Al Islam', 'RS Al Islam Bandung', 4, 'Jl. Soekarno-Hatta No. 644, Bandung', -6.9378, 107.6667, 4, 8],
  ['Donor Darah Komunitas Cimahi', 'Komunitas Donor Cimahi', null, 'Alun-Alun Cimahi', -6.8722, 107.5425, 3, 4],
];

const GROUPS = ['o_positive', 'o_negative', 'a_negative', 'b_negative', 'ab_negative'];
const ROTATABLE = MOCK_DESTINATIONS.map((_, i) => i).filter(
  (i) => MOCK_DESTINATIONS.filter((d) => d[2] === MOCK_DESTINATIONS[i][2]).length > 1,
);
const iso = (ms: number) => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');

export function mockMonitorPoints(now: number) {
  const window = Math.floor(now / 30000);
  const pos = ((window % ROTATABLE.length) + ROTATABLE.length) % ROTATABLE.length;
  const hidden = ROTATABLE[pos];
  const back = ROTATABLE[(pos + ROTATABLE.length - 1) % ROTATABLE.length];
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  const windowStart = window * 30000;
  return MOCK_DESTINATIONS.map(([id, name, category, lat, lon], i) => ({ i, id, name, category, lat, lon }))
    .filter((d) => d.i !== hidden)
    .map((d) => ({
      id: `tour_${d.id}`,
      source_id: d.id,
      name: d.name,
      category: d.category,
      lat: d.lat,
      lon: d.lon,
      updated_at: iso(d.i === back ? windowStart : day.getTime()),
    }));
}

export function mockDestinationPoints(now: number) {
  const minute = Math.floor(now / 60000);
  const anchor = Math.floor(now / 3600000) * 3600000;
  return MOCK_SITES.map(([name, organizer, fac, address, lat, lon, hours, cap], i) => {
    const opens = anchor + Math.floor(i / 2) * 3600000;
    const total = hours * cap;
    const taken = (Math.floor(((minute % 10) * total) / 10) + i * 3) % total;
    const needed =
      cap <= 4 && (Math.floor(minute / 5) + Math.floor(i / 2)) % 2 === 0
        ? []
        : GROUPS.filter((_, k) => (Math.floor(minute / 5) + i + k) % 3 === 0);
    return {
      id: `dnr_evt_${i + 1}`,
      source_id: `evt_${i + 1}`,
      name,
      kind: 'donation_event' as const,
      organizer,
      facility_id: fac === null ? null : `fac_${fac}`,
      address,
      lat,
      lon,
      opens_at: iso(opens),
      closes_at: iso(opens + hours * 3600000),
      slots_total: total,
      slots_available: total - taken,
      capacity_per_hour: cap,
      status: 'scheduled',
      needed_blood_types: needed,
      updated_at: iso(minute * 60000),
    };
  });
}
