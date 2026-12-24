/* Weather logic with no page code in it, so it can be tested with: node --test */
(function (root, make) {
  const api = make();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WX = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const HOUR = 3600, RAD = Math.PI / 180;

  // WMO weather codes, as sent by Open-Meteo
  const CODES = {
    0: ["Clear sky", "clear"], 1: ["Mostly clear", "clear"], 2: ["Partly cloudy", "partly"], 3: ["Overcast", "cloud"],
    45: ["Fog", "fog"], 48: ["Freezing fog", "fog"],
    51: ["Light drizzle", "rain"], 53: ["Drizzle", "rain"], 55: ["Heavy drizzle", "rain"], 56: ["Freezing drizzle", "rain"], 57: ["Freezing drizzle", "rain"],
    61: ["Light rain", "rain"], 63: ["Rain", "rain"], 65: ["Heavy rain", "rain"], 66: ["Freezing rain", "rain"], 67: ["Freezing rain", "rain"],
    71: ["Light snow", "snow"], 73: ["Snow", "snow"], 75: ["Heavy snow", "snow"], 77: ["Snow grains", "snow"],
    80: ["Light showers", "rain"], 81: ["Showers", "rain"], 82: ["Violent showers", "rain"], 85: ["Snow showers", "snow"], 86: ["Heavy snow showers", "snow"],
    95: ["Thunderstorm", "storm"], 96: ["Thunderstorm with hail", "storm"], 99: ["Thunderstorm with hail", "storm"]
  };
  const describe = c => (CODES[c] || ["Unknown", "cloud"])[0];
  const kindOf = c => (CODES[c] || ["Unknown", "cloud"])[1];
  const num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);

  /* One object per hour. Open-Meteo gives rain and sunshine for the hour BEFORE each
     time stamp, so those are read one step ahead: "3 pm" then means 3 pm to 4 pm. */
  function mergeHours(fc, air) {
    const h = fc.hourly, n = h.time.length, aq = new Map();
    if (air && air.hourly) air.hourly.time.forEach((t, i) => aq.set(t, [air.hourly.us_aqi[i], air.hourly.pm2_5 && air.hourly.pm2_5[i]]));
    const ahead = (k, i, d) => num(h[k] && h[k][i + 1], num(h[k] && h[k][i], d));
    return h.time.map((t, i) => {
      const a = aq.get(t) || [];
      return {
        t, temp: num(h.temperature_2m[i], NaN), feels: num(h.apparent_temperature[i], NaN), rh: num(h.relative_humidity_2m[i], NaN),
        pop: ahead("precipitation_probability", i, 0), mm: ahead("precipitation", i, 0), code: num(h.weather_code[i], 3),
        cloud: num(h.cloud_cover[i], 0), wind: num(h.wind_speed_10m[i], 0), dir: num(h.wind_direction_10m[i], 0), gust: num(h.wind_gusts_10m[i], 0),
        uv: num(h.uv_index[i], 0), vis: num(h.visibility && h.visibility[i], NaN), vpd: num(h.vapour_pressure_deficit[i], 0),
        sun: ahead("shortwave_radiation", i, 0), aqi: num(a[0], null), pm: num(a[1], null)
      };
    }).slice(0, n);
  }

  const lerp = (a, b, f) => a + (b - a) * f;
  function at(hours, t) {
    if (t <= hours[0].t) return { ...hours[0], t };
    const last = hours[hours.length - 1];
    if (t >= last.t) return { ...last, t };
    let i = Math.min(hours.length - 2, Math.floor((t - hours[0].t) / HOUR));
    while (hours[i].t > t) i--;
    while (hours[i + 1].t <= t) i++;
    const a = hours[i], b = hours[i + 1], f = (t - a.t) / (b.t - a.t), o = { ...a, t };
    for (const k of ["temp", "feels", "rh", "cloud", "wind", "gust", "uv", "vis"]) o[k] = lerp(a[k], b[k], f);
    const d = ((b.dir - a.dir + 540) % 360) - 180; o.dir = (a.dir + d * f + 360) % 360;
    if (f >= 0.5) o.code = b.code;
    return o;
  }

  const isWet = h => h.pop >= 35 || h.mm >= 0.2;

  /* How long a cotton shirt takes on the line. A Penman-style estimate: dry moving air plus
     sunshine carry water off, the shirt holds about 0.7 mm after wringing, and cloth on a
     crowded line dries at roughly a third of the open rate. */
  function dryRate(h) {
    const u = (h.wind / 3.6) * 0.75, air = 2 * 0.26 * (1 + 0.54 * u) * (h.vpd * 10) / 24, sun = 0.5 * h.sun * 3600 / 2.45e6;
    return 0.35 * (air + sun);
  }
  function dryTime(hours, i, need = 0.7, max = 12) {
    let left = need, took = 0;
    for (let k = i; k < hours.length && k < i + max; k++) {
      if (isWet(hours[k])) return { hours: null, why: "rain" };
      const r = dryRate(hours[k]);
      if (r >= left) return { hours: took + left / r, why: null };
      left -= r; took++;
    }
    return { hours: null, why: "damp" };
  }

  /* Turn a list of yes/no hours into ranges of [start, end) */
  function ranges(list, ok) {
    const out = [];
    list.forEach((h, i) => {
      if (!ok(h, i)) return;
      const r = out[out.length - 1];
      if (r && r[1] === h.t) r[1] = h.t + HOUR; else out.push([h.t, h.t + HOUR]);
    });
    return out;
  }

  const offsetDate = (t, off) => new Date((t + off) * 1000);
  function clock(t, off, exact) {
    const d = offsetDate(t, off), h = d.getUTCHours(), m = d.getUTCMinutes(), s = h % 12 || 12, ap = h < 12 ? "am" : "pm";
    if (!exact && m === 0 && h === 0) return "midnight";
    if (!exact && m === 0 && h === 12) return "noon";
    return m || exact ? `${s}:${String(m).padStart(2, "0")} ${ap}` : `${s} ${ap}`;
  }
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dayName = (t, off) => DAYS[offsetDate(t, off).getUTCDay()];
  const dateName = (t, off) => { const d = offsetDate(t, off); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
  const span = (r, off) => `${clock(r[0], off)} to ${clock(r[1], off)}`;
  function sayRanges(rs, off, dayStart, dayEnd) {
    const best = rs.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, 2).sort((a, b) => a[0] - b[0]);
    return best.map(r => r[0] <= dayStart ? `before ${clock(r[1], off)}` : r[1] >= dayEnd ? `after ${clock(r[0], off)}` : span(r, off)).join(" and ");
  }

  const roundHours = h => h < 1 ? "under an hour" : (x => x === 1 ? "about an hour" : `about ${x} hours`)(Math.round(h * 2) / 2);

  /* Clothes, umbrella, outside, air: one answer and the hours to paint for each */
  function planDay(hours, day, now, off) {
    const all = hours.filter(h => h.t >= day.start && h.t < day.end), isToday = now >= day.start && now < day.end;
    const left = isToday ? all.filter(h => h.t + HOUR > now) : all, base = hours.length ? hours.indexOf(all[0]) : 0, from = left.length ? left[0].t : day.start;
    const idx = h => base + all.indexOf(h), plan = {};

    // washing
    const starts = new Map();
    let sawRain = false;
    for (const h of all) {
      const d = dryTime(hours, idx(h));
      if (d.why === "rain") sawRain = true;
      if (d.hours !== null && d.hours <= 5 && h.t >= day.sunrise - HOUR && h.t + d.hours * HOUR <= day.sunset + HOUR) starts.set(h.t, d.hours);
    }
    const dryOk = h => starts.has(h.t), dr = ranges(left, dryOk);
    let text;
    if (dr.length) {
      const r = dr.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0], inside = left.filter(h => h.t >= r[0] && h.t < r[1]).map(h => starts.get(h.t));
      const quick = Math.min(...inside), lastStart = r[1] - HOUR;
      text = (r[0] <= from && isToday ? `Hang them out by ${clock(Math.max(lastStart, from), off)}.` : r[1] - r[0] <= HOUR ? `Hang them out at ${clock(r[0], off)}.` : `Hang them out from ${clock(r[0], off)} to ${clock(lastStart, off)}.`) + ` A shirt dries in ${roundHours(quick)}.`;
    } else if (isToday && ranges(all, dryOk).length) text = "Too late today. Try tomorrow morning.";
    else text = sawRain ? "Dry them inside. Rain is likely before they finish." : "Dry them inside. The air is too damp or cold today.";
    plan.wash = { text, spans: ranges(all, dryOk), good: dr.length > 0 };

    // umbrella
    const wet = ranges(left, isWet), peak = Math.max(0, ...left.map(h => h.pop)), snow = left.some(h => isWet(h) && kindOf(h.code) === "snow");
    plan.rain = {
      good: !wet.length, spans: ranges(all, isWet),
      text: !left.length ? "" : !wet.length ? (peak >= 15 ? `Probably not needed. Chance of rain stays under ${Math.ceil((peak + 1) / 10) * 10}%.` : "Leave the umbrella at home.")
        : `${snow ? "Snow" : "Take an umbrella. Rain"} is likely ${wet[0][0] <= from && isToday ? `until ${clock(wet[0][1], off)}` : wet[0][1] >= day.end ? `after ${clock(wet[0][0], off)}` : span(wet[0], off)}${wet.length > 1 ? ", then on and off" : ""}.`
    };

    // outside
    const nice = h => h.feels >= 14 && h.feels <= 31 && !isWet(h) && h.uv < 6 && h.gust < 50, awake = h => { const k = offsetDate(h.t, off).getUTCHours(); return k >= 5 && k < 22; };
    const ok = h => nice(h) && awake(h), good = ranges(left, ok), wide = [day.start + 5 * HOUR, day.start + 22 * HOUR];
    const hours_ = left.filter(awake), hot = hours_.filter(h => h.feels > 31).length, cold = hours_.filter(h => h.feels < 14).length;
    plan.out = {
      good: good.length > 0, spans: ranges(all, ok),
      text: good.length ? (good.length === 1 && good[0][0] <= Math.max(from, wide[0]) && good[0][1] >= wide[1] ? (isToday ? "Comfortable for the rest of today." : "Comfortable all day.") : `Most comfortable ${sayRanges(good, off, wide[0], wide[1])}.`)
        : !hours_.length ? "It’s late. Tomorrow has a fresh start." : hot > cold ? "Hot all day. Keep water with you." : cold ? "Cold all day. Wear a warm layer." : "Not a great day for being outside."
    };

    // air
    const known = left.filter(h => h.aqi !== null), worst = known.length ? Math.max(...known.map(h => h.aqi)) : null, a = worst === null ? null : airLevel(worst);
    plan.air = { good: a ? a.level < 2 : null, worst, level: a ? a.level : null, text: a ? `${a.name}, up to ${Math.round(worst)} on the US index. ${a.advice}` : "No air quality forecast for this day." };
    return plan;
  }

  function airLevel(v) {
    const L = [[50, "Good", "Enjoy it."], [100, "Moderate", "Fine for most people."], [150, "Unhealthy for some", "Take it easy if you have asthma."], [200, "Unhealthy", "Go easy on hard exercise outside."], [300, "Very unhealthy", "Stay inside if you can."], [1e9, "Hazardous", "Stay inside."]];
    const i = L.findIndex(l => v <= l[0]);
    return { level: i, name: L[i][1], advice: L[i][2] };
  }

  /* The one line under the temperature */
  function outlook(hours, now, off) {
    const next = hours.filter(h => h.t + HOUR > now);
    if (!next.length) return "";
    const wetNow = isWet(next[0]) && next[0].mm >= 0.1, name = h => kindOf(h.code) === "snow" ? "Snow" : "Rain";
    const when = h => {
      const d0 = Math.floor((now + off) / 86400), d1 = Math.floor((h.t + off) / 86400), c = clock(h.t, off);
      return d1 === d0 ? `around ${c}` : d1 === d0 + 1 ? `tomorrow around ${c}` : `on ${dayName(h.t, off)}`;
    };
    if (wetNow) { const dry = next.find(h => !isWet(h)); return dry ? `${name(next[0])} until ${when(dry).replace("around ", "about ").replace("on ", "")}.` : `${name(next[0])} for days.`; }
    const wet = next.find(isWet);
    if (!wet) return "No rain in sight this week.";
    return wet.t - now > 36 * HOUR ? `Dry until ${dayName(wet.t, off)}.` : `Dry for now. ${name(wet)} likely ${when(wet)}.`;
  }

  /* Sun and moon, low precision (well under a degree), after Meeus and Schlyter */
  const J2000 = 946728000;
  function sun(t, lat, lon) {
    const d = (t - J2000) / 86400, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD;
    return horizon(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), Math.asin(Math.sin(e) * Math.sin(L)), d, lat, lon, L);
  }
  function moon(t, lat, lon) {
    const d = (t - J2000) / 86400, L = (218.316 + 13.176396 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.22935 * d) * RAD;
    const l = L + 6.289 * RAD * Math.sin(M), b = 5.128 * RAD * Math.sin(F), e = 23.439 * RAD;
    const o = horizon(Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)), d, lat, lon, l);
    let p = (o.lon - sun(t, lat, lon).lon) / (2 * Math.PI); p -= Math.floor(p);
    o.phase = p; o.lit = (1 - Math.cos(2 * Math.PI * p)) / 2;
    return o;
  }
  function horizon(ra, dec, d, lat, lon, eclLon) {
    const st = (280.46062 + 360.98564737 * d + lon) * RAD, H = st - ra, p = lat * RAD;
    return { alt: Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H)) / RAD,
      az: ((Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(dec) * Math.cos(p)) / RAD) + 180 + 360) % 360, lon: eclLon };
  }
  function moonName(p) { return ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"][Math.round(p * 8) % 8]; }
  const compass = d => ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(d / 45) % 8];
  const plain = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  /* One fair symbol for a day. The service reports the worst hour, which turns a sunny day grey. */
  function dayCode(hours, day) {
    const all = hours.filter(h => h.t >= day.start && h.t < day.end), lit = all.filter(h => h.t >= day.sunrise - HOUR && h.t < day.sunset); if (!lit.length) return day.code;
    const wet = all.filter(h => isWet(h) && CODES[h.code] && ["rain", "snow", "storm"].includes(kindOf(h.code))); if (wet.length) return Math.max(...wet.map(h => h.code));
    if (lit.filter(h => kindOf(h.code) === "fog").length >= 3) return 45;
    const c = lit.reduce((a, h) => a + h.cloud, 0) / lit.length; return c < 15 ? 0 : c < 35 ? 1 : c < 70 ? 2 : 3;
  }

  /* How far apart the three weather models are for one day */
  function agree(highs, rain) {
    const v = (highs || []).filter(x => x !== null && x !== undefined); if (v.length < 2) return null;
    const gap = Math.max(...v) - Math.min(...v), wet = (rain || []).filter(x => x >= 1).length, split = wet > 0 && wet < (rain || []).length;
    const level = gap > 4 ? 2 : gap > 2 || split || v.length < 3 ? 1 : 0;
    return { level, gap, word: ["Models agree", split && gap <= 2 ? "Rain unsure" : "Less sure", "Unsure"][level] };
  }
  /* Day of the year in a leap year, so 29 February has a place: 1 January is 0 */
  const doy = (m, d) => Math.round((Date.UTC(2024, m, d) - Date.UTC(2024, 0, 1)) / 864e5);
  /* Ten years of daily records turned into a normal for each date, using the week either side */
  function normals(daily) {
    const b = Array.from({ length: 366 }, () => []);
    daily.time.forEach((s, i) => { const [, m, d] = s.split("-").map(Number); if (daily.temperature_2m_max[i] !== null) b[doy(m - 1, d)].push([daily.temperature_2m_max[i], daily.temperature_2m_min[i], daily.precipitation_sum[i] || 0]); });
    const r1 = v => Math.round(v * 10) / 10;
    return b.map((_, i) => { const near = []; for (let k = -7; k <= 7; k++) near.push(...b[(i + k + 366) % 366]); const n = near.length || 1, sum = j => near.reduce((a, x) => a + x[j], 0) / n; return { hi: r1(sum(0)), lo: r1(sum(1)), rain: r1(sum(2)), top: Math.max(...near.map(x => x[0])), low: Math.min(...near.map(x => x[1])) }; });
  }

  return { HOUR, CODES, describe, kindOf, mergeHours, at, isWet, dryRate, dryTime, ranges, clock, dayName, dateName, planDay, airLevel, outlook, sun, moon, moonName, compass, plain, offsetDate, agree, normals, doy, dayCode };
});
