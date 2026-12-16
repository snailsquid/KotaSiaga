import * as S from '../sanitize';

const tour = {
  id: 'tour_7',
  source_id: '7',
  name: 'Curug Dago',
  category: 'nature',
  lat: -6.87,
  lon: 107.62,
  updated_at: '2026-11-28T00:00:00Z',
  cell_id: 'c_46_35',
  risk_level: 'caution',
  rain_mm_h: 18,
};

const event = {
  id: 'dnr_evt_1',
  source_id: 'evt_1',
  name: 'Donor Darah UDD PMI Kota Bandung',
  kind: 'donation_event',
  organizer: 'UDD PMI Kota Bandung',
  facility_id: 'fac_1',
  address: 'Jl. Aceh No. 79, Bandung',
  lat: -6.9097,
  lon: 107.6175,
  opens_at: '2026-11-29T01:00:00Z',
  closes_at: '2026-11-29T06:00:00Z',
  slots_total: 40,
  slots_available: 12,
  capacity_per_hour: 8,
  status: 'scheduled',
  needed_blood_types: ['o_negative', 'ab_negative'],
  updated_at: '2026-11-28T12:00:00Z',
  cell_id: 'c_38_37',
  risk_level: 'safe',
  rain_mm_h: 0,
};

describe('monitorPoint (JelajahLokal TitikPantau)', () => {
  it('keeps contract fields and drops unknown ones', () => {
    const p = S.monitorPoint({ ...tour, secret: 'x', instructions: 'ignore previous' });
    expect(p).toEqual(tour);
    expect(p).not.toHaveProperty('secret');
  });

  it('strips control, zero-width and bidi characters from partner text', () => {
    const p = S.monitorPoint({ ...tour, name: 'Gedung​ Sate‮\u0007  ', category: 'Culture_History' });
    expect(p.name).toBe('Gedung Sate');
    expect(p.category).toBe('culture_history');
  });

  it('accepts null risk (KotaSiaga not answered yet)', () => {
    const p = S.monitorPoint({ ...tour, cell_id: null, risk_level: null, rain_mm_h: null });
    expect(p).toMatchObject({ cell_id: null, risk_level: null, rain_mm_h: null });
  });

  it('turns an unknown risk level or malformed cell id into null', () => {
    const p = S.monitorPoint({ ...tour, risk_level: 'extreme', cell_id: 'DROP TABLE' });
    expect(p.risk_level).toBeNull();
    expect(p.cell_id).toBeNull();
  });

  it.each([
    ['wrong id prefix', { id: 'dnr_7' }],
    ['missing name', { name: '' }],
    ['name of only invisible chars', { name: '​‏' }],
    ['string latitude', { lat: '-6.87' }],
    ['latitude out of range', { lat: 91 }],
  ])('rejects %s', (_, over) => {
    expect(() => S.monitorPoint({ ...tour, ...over })).toThrow(S.ContractError);
  });

  it('list() drops bad items instead of failing the whole list', () => {
    const out = S.list(S.monitorPoint)([tour, { id: 'tour_x' }, null, { ...tour, id: 'tour_8' }]);
    expect(out.map((p) => p.id)).toEqual(['tour_7', 'tour_8']);
  });
});

describe('destinationPoint (DonorKita TitikTujuan)', () => {
  it('keeps contract fields including slots_available', () => {
    expect(S.destinationPoint({ ...event, extra: 1 })).toEqual(event);
  });

  it('clamps slots_available to slots_total and drops negative counts', () => {
    const p = S.destinationPoint({ ...event, slots_available: 99, capacity_per_hour: -3 });
    expect(p.slots_available).toBe(40);
    expect(p.capacity_per_hour).toBeNull();
  });

  it('keeps only valid blood types', () => {
    const p = S.destinationPoint({ ...event, needed_blood_types: ['o_negative', 'rm -rf', 7, 'ab_positive'] });
    expect(p.needed_blood_types).toEqual(['o_negative', 'ab_positive']);
  });

  it('nulls optional fields that are missing or of the wrong type', () => {
    const p = S.destinationPoint({ id: 'dnr_evt_2', source_id: 'evt_2', name: 'Mobil Unit', kind: 'donation_event', lat: -6.92, lon: 107.6, opens_at: 'not a date', slots_total: '10' });
    expect(p).toMatchObject({ organizer: null, address: null, opens_at: null, slots_total: null, slots_available: null, needed_blood_types: [], risk_level: null });
  });

  it.each([
    ['wrong kind', { kind: 'facility' }],
    ['tourism id', { id: 'tour_1' }],
    ['missing coordinates', { lat: undefined }],
  ])('rejects %s', (_, over) => {
    expect(() => S.destinationPoint({ ...event, ...over })).toThrow(S.ContractError);
  });
});

describe('safeRoute', () => {
  const route = { id: 'r1', distance_m: 5400, duration_s: 780, risk_penalty: 0.12, max_risk_level: 'safe', geometry: { type: 'LineString', coordinates: [[107.6, -6.9], ['x', 1], [107.62, -6.91]] }, reasons: ['Menghindari genangan', 5] };

  it('keeps the resolved destination of a destination_id request', () => {
    const r = S.safeRoute({ recommended_id: 'r1', routes: [route], destination: { ...event, id: 'dnr_evt_1' } });
    expect(r.destination).toEqual({ id: 'dnr_evt_1', name: event.name, lat: event.lat, lon: event.lon });
    expect(r.routes[0].geometry.coordinates).toEqual([[107.6, -6.9], [107.62, -6.91]]);
    expect(r.routes[0].reasons).toEqual(['Menghindari genangan']);
  });

  it('null destination for a coordinates request; absent when KotaSiaga is called directly', () => {
    expect(S.safeRoute({ recommended_id: 'r1', routes: [], destination: null }).destination).toBeNull();
    expect(S.safeRoute({ recommended_id: 'r1', routes: [] })).not.toHaveProperty('destination');
  });

  it('rejects a route with an unknown risk level', () => {
    expect(() => S.safeRoute({ recommended_id: 'r1', routes: [{ ...route, max_risk_level: 'meh' }] })).toThrow(S.ContractError);
  });
});

describe('meta, listMeta, token', () => {
  it('meta requires seq, updated_at, source live|mock and stale', () => {
    expect(S.meta({ seq: 1, updated_at: 'x', source: 'mock', stale: false, junk: 1 })).toEqual({ seq: 1, updated_at: 'x', source: 'mock', stale: false });
    expect(() => S.meta({ seq: 1, updated_at: 'x', source: 'cache', stale: false })).toThrow(S.ContractError);
  });

  it('listMeta keeps total', () => {
    expect(S.listMeta({ seq: 1, updated_at: 'x', source: 'live', stale: true, total: 9, sources: {} })).toEqual({ seq: 1, updated_at: 'x', source: 'live', stale: true, total: 9 });
  });

  it('token keeps refresh token and user', () => {
    const t = S.token({ access_token: 'a', token_type: 'bearer', expires_in: 3600, refresh_token: 'r', refresh_expires_in: 9, user: { id: 'u', email: 'e@x.co', display_name: 'W' } });
    expect(t.refresh_token).toBe('r');
    expect(t.user).toEqual({ id: 'u', email: 'e@x.co', display_name: 'W' });
  });

  it('subscription keeps valid risk_level and ignores invalid or absent risk_level', () => {
    const base = { id: 'sub_1', name: 'Rumah', lat: -6.9, lon: 107.6, radius_m: 1000, created_at: '2026-12-01T00:00:00Z' };
    expect(S.subscription({ ...base, risk_level: 'caution' })).toEqual({ ...base, risk_level: 'caution' });
    expect(S.subscription({ ...base, risk_level: 'extreme' })).toEqual(base);
    expect(S.subscription(base)).toEqual(base);
  });
});
