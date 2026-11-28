// In-app mock of what the Layanan Integrasi serves from the partner feeds (AGENTS.md §7
// "Consumed feeds"). Same places as services/partner-contracts mock_feed / mock_events, already
// mapped to the Layanan Integrasi contract (services/integration-service/openapi.yaml):
// MonitorPoint (`tour_<id>`) and DestinationPoint (`dnr_<id>`, slots_free -> slots_available).
// Test data only.

type Dest = [name: string, category: string, lat: number, lon: number];

export const MOCK_DESTINATIONS: Dest[] = [
  ['Gedung Sate', 'culture_history', -6.9025, 107.6188],
  ['Jalan Braga', 'culture_history', -6.9175, 107.6093],
  ['Museum Geologi', 'culture_history', -6.9008, 107.6215],
  ['Taman Hutan Raya Djuanda', 'nature', -6.8566, 107.6326],
  ['Saung Angklung Udjo', 'craft', -6.8975, 107.6556],
  ['Kampung Adat Cireundeu', 'culture_history', -6.9497, 107.5375],
  ['Curug Cimahi', 'nature', -6.811, 107.556],
  ['Punclut', 'local_culinary', -6.853, 107.615],
  ['Kampung Kreatif Dago Pojok', 'tourism_village', -6.8775, 107.623],
  ['Sentra Kaos Suci', 'craft', -6.899, 107.637],
  ['Kampung Wisata Cibunut', 'tourism_village', -6.9135, 107.6155],
  ['Kawasan Kuliner Cibadak', 'local_culinary', -6.92, 107.601],
];

type Site = [name: string, organizer: string, facility: number | null, address: string, lat: number, lon: number];

export const MOCK_SITES: Site[] = [
  ['Donor Darah UDD PMI Kota Bandung', 'UDD PMI Kota Bandung', 1, 'Jl. Aceh No. 79, Bandung', -6.9097, 107.6175],
  ['Donor Darah RSUP Dr. Hasan Sadikin', 'RSUP Dr. Hasan Sadikin', 2, 'Jl. Pasteur No. 38, Bandung', -6.8945, 107.5985],
  ['Donor Darah Kampus Ganesha', 'Unit Donor Kampus', 1, 'Jl. Ganesha No. 10, Bandung', -6.8915, 107.6107],
  ['Mobil Unit Alun-Alun Bandung', 'UDD PMI Kota Bandung', 1, 'Alun-Alun Bandung', -6.9218, 107.6071],
  ['Donor Darah RS Al Islam', 'RS Al Islam Bandung', 4, 'Jl. Soekarno-Hatta No. 644, Bandung', -6.9378, 107.6667],
  ['Donor Darah Komunitas Cimahi', 'Komunitas Donor Cimahi', null, 'Alun-Alun Cimahi', -6.8722, 107.5425],
];

const GROUPS = ['o_positive', 'o_negative', 'a_negative', 'b_negative', 'ab_negative'];
const iso = (ms: number) => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');

/** One destination is unpublished per 30 s window, as JelajahLokal's feed does. */
export function mockMonitorPoints(now: number) {
  const window = Math.floor(now / 30000);
  const hidden = window % MOCK_DESTINATIONS.length;
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  return MOCK_DESTINATIONS.map(([name, category, lat, lon], i) => ({ i, name, category, lat, lon }))
    .filter((d) => d.i !== hidden)
    .map((d) => ({
      id: `tour_${d.i + 1}`,
      source_id: String(d.i + 1),
      name: d.name,
      category: d.category,
      lat: d.lat,
      lon: d.lon,
      updated_at: iso(day.getTime()),
    }));
}

/** Donation events whose free slots fall and refill every 10 minutes. */
export function mockDestinationPoints(now: number) {
  const minute = Math.floor(now / 60000);
  const base = new Date(now);
  base.setUTCHours(1, 0, 0, 0);
  return MOCK_SITES.map(([name, organizer, fac, address, lat, lon], i) => {
    const hours = i % 2 === 0 ? 5 : 4;
    const cap = 8 + i;
    let opens = base.getTime() + 30 * i * 60000;
    while (opens + hours * 3600000 < now) opens += 86400000;
    const total = hours * cap;
    const taken = (Math.floor(((minute % 10) * total) / 10) + i * 3) % total;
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
      needed_blood_types: GROUPS.filter((_, k) => (Math.floor(minute / 5) + i + k) % 3 === 0),
      updated_at: iso(minute * 60000),
    };
  });
}
