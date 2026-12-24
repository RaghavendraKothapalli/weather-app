const test = require("node:test"), assert = require("node:assert"), W = require("./logic.js");
const OFF = 19800, START = 1798050600; // midnight on 24 December 2026 in India
const day = { start: START, end: START + 86400, sunrise: 1798073954, sunset: 1798113966 };
const hour = (i, o = {}) => ({ t: START + i * 3600, temp: 27, feels: 27, rh: 50, pop: 0, mm: 0, code: 0, cloud: 5, wind: 10, dir: 90, gust: 20, uv: 3, vis: 20000, vpd: i > 7 && i < 18 ? 1.7 : 0.3, sun: i > 6 && i < 18 ? 500 : 0, aqi: 60, pm: 20, ...o });
const dayOf = f => Array.from({ length: 48 }, (_, i) => hour(i, f && f(i)));

test("sun matches the published sunrise, sunset and noon for Kovvur", () => {
  assert.ok(Math.abs(W.sun(day.sunrise, 17.016, 81.729).alt + 0.83) < 0.4);
  assert.ok(Math.abs(W.sun(day.sunset, 17.016, 81.729).alt + 0.83) < 0.4);
  const noon = W.sun((day.sunrise + day.sunset) / 2, 17.016, 81.729);
  assert.ok(Math.abs(noon.alt - (90 - 17.016 - 23.4)) < 0.5 && Math.abs(noon.az - 180) < 2);
});
test("moon phase matches known dates", () => {
  assert.equal(W.moonName(W.moon(Date.UTC(2026, 11, 24, 1, 28) / 1000, 17, 81).phase), "Full moon");
  assert.equal(W.moonName(W.moon(Date.UTC(2024, 3, 8, 18, 21) / 1000, 17, 81).phase), "New moon");
});
test("clothes dry on a sunny day and not on a damp night", () => {
  const h = dayOf(), noon = W.dryTime(h, 11);
  assert.ok(noon.hours > 0.7 && noon.hours < 3, `took ${noon.hours}`);
  assert.equal(W.dryTime(h, 20).why, "damp");
});
test("rain stops the washing and brings out the umbrella", () => {
  const p = W.planDay(dayOf(i => (i >= 9 && i < 19 ? { pop: 80, mm: 2, code: 63 } : {})), day, START - 9, OFF);
  assert.equal(p.wash.good, false); assert.match(p.wash.text, /Rain is likely/);
  assert.equal(p.rain.text, "Take an umbrella. Rain is likely 9 am to 7 pm.");
});
test("a clear day tells you when to hang clothes", () => {
  const p = W.planDay(dayOf(), day, START - 9, OFF);
  assert.match(p.wash.text, /^Hang them out from \d+ am to \d+ pm\. A shirt dries in about/);
  assert.equal(p.rain.text, "Leave the umbrella at home."); assert.equal(p.out.text, "Comfortable all day.");
});
test("late in the day it stops giving advice that has passed", () => {
  assert.match(W.planDay(dayOf(), day, START + 20.5 * 3600, OFF).wash.text, /Too late today/);
});
test("outlook names the next rain", () => {
  assert.equal(W.outlook(dayOf(), START, OFF), "No rain in sight this week.");
  assert.equal(W.outlook(dayOf(i => (i === 16 ? { pop: 70, mm: 1, code: 61 } : {})), START + 36000, OFF), "Dry for now. Rain likely around 4 pm.");
});
test("rain and sunshine are read for the hour ahead", () => {
  const k = v => [v, v, v], fc = { hourly: { time: [0, 3600, 7200], temperature_2m: k(1), apparent_temperature: k(1), relative_humidity_2m: k(1), precipitation_probability: [0, 90, 0], precipitation: [0, 3, 0], weather_code: k(0), cloud_cover: k(0), wind_speed_10m: k(0), wind_direction_10m: k(0), wind_gusts_10m: k(0), uv_index: k(0), vapour_pressure_deficit: k(0), shortwave_radiation: [0, 200, 0] } };
  const h = W.mergeHours(fc, null); assert.deepEqual([h[0].mm, h[0].pop, h[0].sun, h[1].mm, h[0].aqi], [3, 90, 200, 0, null]);
});
test("wind direction blends the short way round", () => {
  const h = [hour(0, { dir: 350 }), hour(1, { dir: 10 })]; assert.ok(Math.abs(((W.at(h, START + 1800).dir + 180) % 360) - 180) < 1e-6);
});
test("clock reads naturally", () => { assert.deepEqual([W.clock(START, OFF), W.clock(START + 43200, OFF), W.clock(START + 54000, OFF), W.clock(START + 55800, OFF)], ["midnight", "noon", "3 pm", "3:30 pm"]); });
test("far-off rain is named by day", () => { assert.equal(W.outlook(dayOf(i => (i === 44 ? { pop: 70, mm: 1, code: 61 } : {})), START, OFF), "Dry until Friday."); });
test("model agreement is graded", () => {
  assert.equal(W.agree([29, 29.4, 30], [0, 0, 0]).word, "Models agree"); assert.equal(W.agree([29, 29.4, 30], [0, 5, 0]).word, "Rain unsure");
  assert.equal(W.agree([29, 34], []).word, "Unsure"); assert.equal(W.agree([29, null, null], []), null);
});
test("normals use the days around each date, across new year too", () => {
  const time = [], hi = []; for (let y = 2016; y < 2026; y++) for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += 864e5) { const d = new Date(t); time.push(d.toISOString().slice(0, 10)); hi.push(d.getUTCMonth() === 11 || d.getUTCMonth() === 0 ? 20 : 30); }
  const n = W.normals({ time, temperature_2m_max: hi, temperature_2m_min: hi.map(x => x - 8), precipitation_sum: hi.map(() => 1) });
  assert.equal(n.length, 366); assert.equal(n[0].hi, 20); assert.equal(n[W.doy(6, 1)].hi, 30); assert.equal(n[W.doy(6, 1)].lo, 22); assert.ok(n[W.doy(1, 29)].hi === 30);
});
test("one cloudy hour does not make a grey day", () => {
  const d = { ...day, code: 3 }; assert.equal(W.kindOf(W.dayCode(dayOf(i => (i === 16 ? { cloud: 100, code: 3 } : {})), d)), "clear");
  assert.equal(W.dayCode(dayOf(() => ({ cloud: 90, code: 3 })), d), 3); assert.equal(W.dayCode(dayOf(i => (i === 15 ? { pop: 60, mm: 2, code: 63 } : {})), d), 63);
});
