// The weather in Kyoto right now, as measured at the station of the Japan Meteorological Agency in the
// middle of the city (no key needed), as amounts from 0 to 1.
// Source: Japan Meteorological Agency website, https://www.jma.go.jp/bosai/amedas/ (edited: turned into amounts)

const DATA = 'https://www.jma.go.jp/bosai/amedas/data';
const STATION = '61286';

const clamp = (value) => Math.min(Math.max(value, 0), 1);

export const FAIR = { clouds: 0.4, closed: 0, rain: 0, snow: 0, wet: 0, snowed: 0, fog: 0.1, wind: 2, from: 300 };

// For trying them out: ?weather=storm
export const KINDS = {
  clear: { ...FAIR, clouds: 0 },
  fair: FAIR,
  cloudy: { ...FAIR, clouds: 1, closed: 1, fog: 0.25 },
  rain: { ...FAIR, clouds: 1, closed: 1, rain: 0.55, wet: 1, fog: 0.42, wind: 3 },
  storm: { ...FAIR, clouds: 1, closed: 1, rain: 1, wet: 1, fog: 0.55, wind: 9 },
  snow: { ...FAIR, clouds: 1, closed: 1, snow: 0.6, wet: 0.6, snowed: 0.8, fog: 0.45 },
  fog: { ...FAIR, clouds: 1, closed: 0.85, wet: 0.3, fog: 0.85, wind: 1 },
};

const get = async (path, kind) => {
  const response = await fetch(`${DATA}/${path}`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`No weather: ${response.status}`);
  return response[kind]();
};

// byDay: whether the sun is up there, so that no sunshine means clouds
export async function weatherNow({ byDay }) {
  const latest = (await get('latest_time.txt', 'text')).trim();
  const stamp = latest.slice(0, 19).replace(/\D/g, '');
  const station = (await get(`map/${stamp}.json`, 'json'))[STATION];
  if (!station) throw new Error('No weather: the station is missing');
  const read = (name) => station[name]?.[0] ?? undefined;

  const temperature = read('temp') ?? 12;
  const humidity = read('humidity') ?? 60;
  // Millimetres in an hour: the last ten minutes count most
  const falling = Math.max((read('precipitation10m') ?? 0) * 6, (read('precipitation1h') ?? 0) * 0.5);
  const lately = read('precipitation3h') ?? 0;
  const amount = falling > 0 ? clamp(0.25 + Math.log10(1 + falling) * 0.6) : 0;
  const cold = temperature < 1.6;
  // The station has no eye for clouds, but it counts the minutes of sunshine
  const sunshine = read('sun1h');
  const damp = clamp((humidity - 55) / 40);
  const clouds = byDay && sunshine !== undefined ? 1 - 0.85 * clamp(sunshine) : 0.25 + 0.5 * damp;
  const view = read('visibility');
  return {
    clouds: amount ? 1 : clouds,
    closed: amount ? 1 : clamp((clouds - 0.72) / 0.25),
    rain: cold ? 0 : amount,
    snow: cold ? amount : 0,
    wet: amount ? 1 : clamp(lately / 1.5),
    snowed: cold && lately > 0 ? clamp(0.3 + lately / 4) : 0,
    // From 20 km of view down to 200 m; without a number, by the humidity
    fog: view ? clamp(Math.log(20000 / Math.min(Math.max(view, 200), 20000)) / Math.log(100)) : 0.08 + (amount ? 0.3 : 0.12 * damp),
    wind: read('wind') ?? 2,
    from: (read('windDirection') ?? 14) * 22.5,
  };
}
