/* The page: fetches the data, draws the day, and keeps the sky in step with the time you pick. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id), W = window.WX, H = W.HOUR, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem("clothesline:" + k)); return v === null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem("clothesline:" + k, JSON.stringify(v)); } catch { /* private mode or full: the app works without it */ } } };
  const HOME = { name: "Kovvur", area: "Andhra Pradesh, India", lat: 17.0162, lon: 81.7293 };
  const KIND = o => W.kindOf(o.code);
  let place = null, F = null, t = 0, live = true, day = 0, unit = store.get("unit", "C"), saved = store.get("saved", []), job = 0, playing = 0, band = null;

  /* ---------- small drawings ---------- */
  const cloud = (c, o = 1) => `<path d="M9.500 26a5.500 5.500 0 0 1-.6-10.970A8 8 0 0 1 24.300 13.500 6.300 6.300 0 0 1 25.500 26z" fill="${c}" opacity="${o}"/>`, SUN = "#e9a50c", GREY = "#93a2b5";
  const ray = (cx, cy, r, l) => Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `<path d="M${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}l${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l).toFixed(1)}" stroke="${SUN}" stroke-width="2.400" stroke-linecap="round"/>`; }).join("");
  const drops = (n, c) => Array.from({ length: n }, (_, i) => `<path d="M${11.5 + i * 5.500} 28.500l-1.800 4.500" stroke="${c}" stroke-width="2.600" stroke-linecap="round"/>`).join("");
  const ICON = {
    clear: `<circle cx="17" cy="17" r="6.500" fill="${SUN}"/>${ray(17, 17, 10, 3.2)}`, partly: `<circle cx="21" cy="12" r="5" fill="${SUN}"/>${ray(21, 12, 7.8, 2.4)}<g transform="translate(-3 3)">${cloud(GREY)}</g>`, cloud: `<g transform="translate(4 -4) scale(.9)">${cloud(GREY, .55)}</g>${cloud(GREY)}`,
    rain: `<g transform="translate(0 -3)">${cloud(GREY)}</g>${drops(3, "#2a7fb0")}`, storm: `<g transform="translate(0 -3)">${cloud("#71809a")}</g><path d="M18.500 20.500l-5 7h4l-1.500 6 6-8h-4l2-5z" fill="${SUN}"/>`, snow: `<g transform="translate(0 -3)">${cloud(GREY)}</g>${[11.5, 17, 22.5].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 32 : 28.5}" r="1.900" fill="#7fb7dd"/>`).join("")}`,
    fog: `<g transform="translate(0 -5)">${cloud(GREY)}</g><path d="M6 26h21M9 31h17" stroke="${GREY}" stroke-width="2.600" stroke-linecap="round"/>`
  };
  const icon = k => `<svg class="i" viewBox="0 0 34 34" fill="none" aria-hidden="true">${ICON[k] || ICON.cloud}</svg>`;

  const deg = c => (isFinite(c) ? String(Math.round(unit === "C" ? c : c * 1.8 + 32)).replace("-", "\u2212") + "°" : "–"), gap = c => { const v = Math.abs(unit === "C" ? c : c * 1.8); return v < 1.5 ? "1°" : `${Math.round(v)}°`; };
  const nf = new Intl.NumberFormat("en-IN");

  /* ---------- data ---------- */
  const API = "https://api.open-meteo.com/v1/forecast", MODELS = ["ecmwf_ifs025", "gfs_seamless", "icon_seamless"];
  async function get(url, params, ms = 15000) {
    const c = new AbortController(), k = setTimeout(() => c.abort(), ms);
    try { const r = await fetch(url + "?" + new URLSearchParams(params), { signal: c.signal }); if (!r.ok) throw new Error(r.status === 429 ? "busy" : "http " + r.status); return await r.json(); } finally { clearTimeout(k); }
  }
  const at = p => ({ latitude: p.lat.toFixed(4), longitude: p.lon.toFixed(4) });
  const loadForecast = p => get(API, { ...at(p), timezone: "auto", timeformat: "unixtime", forecast_days: 10, current: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl", hourly: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,visibility,vapour_pressure_deficit,shortwave_radiation", daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum,precipitation_probability_max" });
  const loadAir = p => get("https://air-quality-api.open-meteo.com/v1/air-quality", { ...at(p), timezone: "auto", timeformat: "unixtime", forecast_days: 5, hourly: "us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide" });
  const loadModels = p => get(API, { ...at(p), timezone: "auto", timeformat: "unixtime", forecast_days: 10, models: MODELS.join(","), daily: "temperature_2m_max,precipitation_sum" });
  const key = p => p.lat.toFixed(2) + "," + p.lon.toFixed(2);
  async function loadPast(p) {
    const k = "past2:" + key(p), hit = store.get(k, null); if (hit && Date.now() - hit.at < 40 * 864e5) return hit.v;
    const y = new Date().getUTCFullYear(), r = await get("https://archive-api.open-meteo.com/v1/archive", { ...at(p), timezone: "auto", start_date: `${y - 10}-01-01`, end_date: `${y - 1}-12-31`, daily: "temperature_2m_max,temperature_2m_min,precipitation_sum" }, 60000), v = W.normals(r.daily);
    for (let i = localStorageKeys("past2:").length - 6; i > 0; i--) try { localStorage.removeItem(localStorageKeys("past2:")[0]); } catch { /* fine */ }
    store.set(k, { at: Date.now(), v }); return v;
  }
  const localStorageKeys = s => { try { return Object.keys(localStorage).filter(k => k.startsWith("clothesline:" + s)); } catch { return []; } };
  async function loadRiver(p) {
    const la = [], lo = []; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { la.push((p.lat + i * .05).toFixed(3)); lo.push((p.lon + j * .05).toFixed(3)); }
    const r = await get("https://flood-api.open-meteo.com/v1/flood", { latitude: la.join(), longitude: lo.join(), daily: "river_discharge", past_days: 30, forecast_days: 30 }, 30000);
    const flow = x => x.daily.river_discharge.reduce((a, b) => a + (b || 0), 0); return (Array.isArray(r) ? r : [r]).filter(x => x.daily).sort((a, b) => flow(b) - flow(a))[0] || null;
  }

  function shape(p, fc, air) {
    const d = fc.daily, days = d.time.map((s, i) => ({ start: s, end: d.time[i + 1] || s + 24 * H, sunrise: d.sunrise[i], sunset: d.sunset[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], code: d.weather_code[i], mm: d.precipitation_sum[i] || 0, pop: d.precipitation_probability_max[i] || 0 })).filter(x => x.max !== null);
    const hours = W.mergeHours(fc, air).filter(h => isFinite(h.temp)); for (const x of days) x.code = W.dayCode(hours, x); return { p, off: fc.utc_offset_seconds, days, hours, cur: fc.current, air, got: Date.now() };
  }

  async function open(p, quiet) {
    const me = ++job; place = p; stop(); notice("");
    if (!quiet) { F = null; $("place").textContent = p.name; $("when").textContent = "Checking the sky"; $("temp").innerHTML = "&nbsp;"; $("say").innerHTML = "&nbsp;"; $("save").hidden = true; }
    const cached = store.get("fc:" + key(p), null); let shown = quiet;
    if (cached && !quiet && Date.now() - cached.at < 6 * 36e5) { start(shape(p, cached.fc, cached.air), cached.at); shown = true; }
    try {
      const air = loadAir(p).catch(() => null), fc = await loadForecast(p); const a = await Promise.race([air, new Promise(r => setTimeout(r, 2500, null))]); if (me !== job) return;
      store.set("fc:" + key(p), { at: Date.now(), fc, air: a }); prune(); start(shape(p, fc, a), Date.now(), quiet && !live);
      if (!a) air.then(b => { if (b && me === job) { store.set("fc:" + key(p), { at: Date.now(), fc, air: b }); const keep = t, l = live; F = shape(p, fc, b); F.models = undefined; t = keep; live = l; draw(); extras(p, me); } });
      if (!quiet) { store.set("last", p); link(p); } extras(p, me);
    } catch (e) {
      if (me !== job) return; const off = navigator.onLine === false, busy = e.message === "busy";
      const old = cached || store.get("fc:" + key(p), null); if (!shown && old) { start(shape(p, old.fc, old.air), old.at); shown = true; }
      if (shown && F) notice(`${off ? "You’re offline." : "Couldn’t refresh."} Showing the forecast from ${ago(F.got0 || Date.now())}.`, () => open(p, true));
      else { $("when").textContent = ""; $("place").textContent = p.name; $("say").textContent = off ? "You’re offline. Connect to the internet and try again." : busy ? "The weather service is busy. Try again in a minute." : "The weather service didn’t answer. Check your connection and try again."; notice(off ? "No connection." : "No forecast yet.", () => open(p)); $("sheet").classList.add("empty"); sky(null); }
    }
  }
  const prune = () => { const k = localStorageKeys("fc:"); if (k.length > 8) try { k.slice(0, k.length - 8).forEach(x => localStorage.removeItem(x)); } catch { /* fine */ } };
  const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 2 ? "just now" : m < 90 ? `${m} minutes ago` : `${Math.round(m / 60)} hours ago`; };
  function link(p) { try { history.replaceState(null, "", "?" + new URLSearchParams({ lat: p.lat.toFixed(4), lon: p.lon.toFixed(4), name: p.name, area: p.area || "" })); } catch { /* opened as a file */ } }
  function notice(s, retry) { const n = $("notice"); n.hidden = !s; n.textContent = s; if (s && retry) { const b = document.createElement("button"); b.textContent = "Try again"; b.onclick = retry; n.append(b); } }

  function start(data, got, keep) { F = data; F.got0 = got; $("sheet").classList.remove("empty"); if (!keep) { live = true; day = 0; t = nowIn(); day = dayOf(t); } draw(); }
  const nowIn = () => clamp(Date.now() / 1000, F.hours[0].t, F.hours[F.hours.length - 1].t), dayOf = s => Math.max(0, F.days.findIndex(d => s >= d.start && s < d.end));

  /* ---------- what is true at the chosen moment ---------- */
  function state(s) {
    const o = W.at(F.hours, s), c = F.cur;
    if (live && c && Math.abs(c.time - s) < 2 * H) Object.assign(o, { temp: c.temperature_2m, feels: c.apparent_temperature, rh: c.relative_humidity_2m, code: c.weather_code, cloud: c.cloud_cover, wind: c.wind_speed_10m, dir: c.wind_direction_10m, gust: c.wind_gusts_10m, hpa: c.pressure_msl, mm: c.precipitation * 4 });
    return o;
  }
  function sky(o) {
    const p = place || HOME, s = o ? t : Date.now() / 1000, sun = W.sun(s, p.lat, p.lon), moon = W.moon(s, p.lat, p.lon), k = o ? KIND(o) : "clear", wet = k === "rain" || k === "storm" || k === "snow";
    const v = { sunAlt: sun.alt, sunAz: sun.az, moonAlt: moon.alt, moonAz: moon.az, phase: moon.phase, lat: p.lat, cloud: o ? clamp(k === "clear" ? Math.min(o.cloud, 22) : wet ? Math.max(o.cloud, 78) : o.cloud, 0, 100) / 100 : .1, rain: wet ? Math.max(o.mm, k === "storm" ? 3 : .7) : 0, snow: k === "snow" ? 1 : 0, fog: k === "fog" ? .9 : o && o.vis < 3000 ? .4 : 0, storm: k === "storm" ? 1 : 0, wind: o ? o.wind : 8, dir: o ? o.dir : 120 };
    scene.set(v); const pal = skyPalette(v), c = pal.zen.map((z, i) => z * .72 + pal.hor[i] * .28), L = skyLum(c), dark = (L + .05) / (.0106 + .05) > 1.05 / (L + .05), st = document.documentElement.style;
    st.setProperty("--sky-ink", dark ? "#0d1a33" : "#ffffff"); st.setProperty("--sky-glow", dark ? "#ffffff55" : "#00061488"); if (!scene.ok) { const h = q => `rgb(${q.map(x => Math.round(x * 255)).join()})`; $("sky").style.background = `linear-gradient(${h(pal.zen)},${h(pal.hor)})`; }
    const night = sun.alt < -3; if (document.body.classList.contains("night") !== night) document.body.classList.toggle("night", night); document.querySelector("meta[name=theme-color]").content = "#" + pal.zen.map(x => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
  }

  /* ---------- drawing ---------- */
  const X = s => { const d = F.days[day]; return (s - d.start) / (d.end - d.start); };
  function draw() {
    if (!F) return; const p = F.p; $("place").textContent = p.name; $("save").hidden = false; const on = saved.some(q => key(q) === key(p)); $("save").setAttribute("aria-pressed", on); $("save").setAttribute("aria-label", on ? "Remove from saved places" : "Save this place");
    $("days").innerHTML = F.days.slice(0, 7).map((d, i) => `<button data-i="${i}" aria-pressed="${i === day}" aria-label="${dayLabel(d, i)}, ${W.describe(d.code)}, high ${deg(d.max)}, low ${deg(d.min)}">${icon(W.kindOf(d.code))}<b>${i === 0 ? "Today" : W.dayName(d.start, F.off).slice(0, 3)}</b><span>${deg(d.max)} / ${deg(d.min)}</span></button>`).join("");
    drawDay(); ten(); move(t); air();
  }
  const dayLabel = (d, i) => i === 0 ? "Today" : i === 1 ? "Tomorrow" : W.dayName(d.start, F.off);
  function drawDay() {
    const d = F.days[day], hs = F.hours.filter(h => h.t >= d.start - H && h.t <= d.end), inn = F.hours.filter(h => h.t >= d.start && h.t < d.end), plan = W.planDay(F.hours, d, Date.now() / 1000, F.off), pc = v => (v * 100).toFixed(2) + "%", w = $("cTemp").clientWidth || 600;
    const a = pc(X(d.sunrise)), b = pc(X(d.sunset)); $("grid").style.setProperty("--bands", `linear-gradient(90deg,var(--shade) ${a},#0000 ${a} ${b},var(--shade) ${b})`);
    const st = w < 420 ? 6 : 3; $("axis").innerHTML = Array.from({ length: 24 / st }, (_, i) => `<span style="left:${pc(i * st / 24)}">${W.clock(d.start + i * st * H, F.off).replace("midnight", "12 am").replace("noon", "12 pm")}</span>`).join("");
    // temperature line
    const T = inn.map(h => h.temp), lo = Math.min(...T), hi = Math.max(...T), ht = $("cTemp").clientHeight, y = v => 34 + (1 - (v - lo) / Math.max(3, hi - lo)) * (ht - 62), pts = hs.map(h => [X(h.t) * w, y(h.temp)]);
    let path = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], m = (x0 + x1) / 2; path += `C${m.toFixed(1)} ${y0.toFixed(1)} ${m.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`; }
    const mark = (h, up) => `<circle cx="${(X(h.t) * w).toFixed(1)}" cy="${y(h.temp).toFixed(1)}" r="4.500" fill="var(--red)"/><text x="${clamp(X(h.t) * w, 14, w - 16).toFixed(1)}" y="${(y(h.temp) + (up ? -12 : 23)).toFixed(1)}" text-anchor="middle" style="font-weight:700">${deg(h.temp)}</text>`, hiH = inn.find(h => h.temp === hi), loH = inn.find(h => h.temp === lo);
    $("cTemp").innerHTML = `<svg aria-hidden="true"><defs><clipPath id="cp"><rect x="0" y="-20" width="${w}" height="${ht + 40}"/></clipPath></defs><path clip-path="url(#cp)" d="${path}" fill="none" stroke="var(--red)" stroke-width="3"/>${mark(hiH, 1)}${mark(loH, 0)}</svg>`;
    $("tText").textContent = `${deg(hi)} at ${W.clock(hiH.t, F.off)}, down to ${deg(lo)} at ${W.clock(loH.t, F.off)}.${Math.max(...inn.map(h => h.feels)) - hi >= 3 ? ` Feels like ${deg(Math.max(...inn.map(h => h.feels)))}.` : ""}`;
    // rain bars: height is chance, label is amount
    const rh = $("cRain").clientHeight, bw = w / 24, sum = d.mm, big = inn.reduce((m, h) => h.mm > m.mm ? h : m, inn[0]);
    $("cRain").innerHTML = `<svg aria-hidden="true">${inn.map(h => { const q = h.pop / 100 * (rh - 26); return q < 1 ? "" : `<rect x="${(X(h.t) * w + 1).toFixed(1)}" y="${(rh - q).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${q.toFixed(1)}" fill="var(--rain)" opacity="${W.isWet(h) ? 1 : .45}"/>`; }).join("")}${big.mm >= .2 ? `<text x="${clamp((X(big.t) + .5 / 24) * w, 26, w - 26).toFixed(1)}" y="${(rh - big.pop / 100 * (rh - 26) - 7).toFixed(1)}" text-anchor="middle">${big.pop}%</text>` : inn.every(h => h.pop < 3) ? `<path d="M0 ${rh - 1}H${w}" stroke="var(--rain)" stroke-width="2"/>` : ""}</svg>`;
    $("rText").textContent = plan.rain.text + (sum >= 1 ? ` About ${Math.round(sum)} mm in all.` : "");
    const strip = (s, c) => s.map(r => `<i class="${c}" style="left:${pc(X(r[0]))};width:${pc((r[1] - r[0]) / (d.end - d.start))}"></i>`).join("");
    $("cWash").innerHTML = strip(plan.wash.spans, "w"); $("cOut").innerHTML = strip(plan.out.spans, "o"); $("wText").textContent = plan.wash.text; $("oText").textContent = plan.out.text; $("aText").textContent = plan.air.text;
    const col = ["var(--leaf)", "var(--haldi)", "#e07a1f", "var(--red)", "#8b3a8f", "#6b1d2b"]; $("cAir").innerHTML = inn.filter(h => h.aqi !== null).map(h => `<i class="a" style="left:${pc(X(h.t))};width:${pc(1.02 / 24)};height:${clamp(h.aqi / 300 * 100, 12, 100).toFixed(0)}%;background:${col[W.airLevel(h.aqi).level]}"></i>`).join("");
    for (const b2 of $("days").children) b2.setAttribute("aria-pressed", +b2.dataset.i === day); for (const r of $("tenList").children) r.setAttribute("aria-pressed", +r.dataset.i === day);
  }
  function move(s) {
    t = s; const o = state(s), f = clamp(X(s), 0, 1), sc = $("scrub"), w = band || (band = sc.clientWidth), lab = W.clock(Math.round(s / 900) * 900, F.off).replace(/^(\d+) (am|pm)$/, "$1:00 $2");
    $("head").style.transform = `translateX(${(f * w).toFixed(1)}px)`; $("headT").textContent = live ? "Now" : lab; $("headT").style.setProperty("--nudge", f * w < 46 ? `${-f * w}px` : (1 - f) * w < 46 ? `calc(-100% + ${(1 - f) * w}px)` : "-50%");
    $("when").textContent = live ? `${W.clock(Date.now() / 1000, F.off, true)}, ${W.dayName(s, F.off)}` : `${lab}, ${dayLabel(F.days[day], day).replace(/^To/, "to")}`; $("temp").textContent = deg(o.temp); $("back").hidden = live;
    const feel = Math.abs(o.feels - o.temp) >= 2 ? `, feels like ${deg(o.feels)}` : ""; $("say").textContent = `${W.describe(o.code)}${feel}. ${live ? W.outlook(F.hours, Date.now() / 1000, F.off) : o.mm >= .2 && KIND(o) !== "snow" ? `${o.mm.toFixed(1)} mm of rain this hour.` : `Wind from the ${W.compass(o.dir)} at ${Math.round(o.wind)} km/h.`}`;
    sc.setAttribute("aria-valuenow", (f * 24).toFixed(2)); sc.setAttribute("aria-valuetext", `${lab}, ${deg(o.temp)}, ${W.describe(o.code)}`); sky(o); nums(o);
  }
  function nums(o) {
    const d = F.days[day], m = W.moon(t, F.p.lat, F.p.lon), uv = o.uv < 3 ? "low" : o.uv < 6 ? "moderate" : o.uv < 8 ? "high" : o.uv < 11 ? "very high" : "extreme"; $("numHead").textContent = live ? "Right now" : `At ${$("headT").textContent}`;
    const v = [["Feels like", deg(o.feels)], ["Humidity", Math.round(o.rh) + "%"], ["Wind", `${Math.round(o.wind)} km/h ${W.compass(o.dir)}`], ["Gusts", Math.round(o.gust) + " km/h"], ["Cloud", Math.round(o.cloud) + "%"], ["UV", `${Math.round(o.uv)}, ${uv}`], ["Sunrise", W.clock(d.sunrise, F.off, true)], ["Sunset", W.clock(d.sunset, F.off, true)], ["Moon", `${W.moonName(m.phase)}`], isFinite(o.vis) ? ["You can see", o.vis >= 10000 ? "over 10 km" : (o.vis / 1000).toFixed(1) + " km"] : null, live && o.hpa ? ["Pressure", nf.format(Math.round(o.hpa)) + " hPa"] : null, ["Chance of rain", o.pop + "%"]].filter(Boolean);
    $("nums").innerHTML = v.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("");
  }

  /* ---------- ten days and how much the models agree ---------- */
  function ten() {
    const D = F.days, M = F.models, all = [], hi = i => M ? MODELS.map(m => M.daily["temperature_2m_max_" + m][i]) : [], mm = i => M ? MODELS.map(m => M.daily["precipitation_sum_" + m][i]).filter(v => v !== null) : [];
    D.forEach((d, i) => all.push(d.max, d.min, ...hi(i).filter(v => v !== null))); const lo = Math.floor(Math.min(...all)) - 1, up = Math.ceil(Math.max(...all)) + 1, pc = v => (v - lo) / (up - lo) * 100, trust = D.map((d, i) => W.agree(hi(i), mm(i)));
    $("tenList").innerHTML = D.map((d, i) => { const x = pc(d.min), w = Math.max(3, pc(d.max) - x), rain = d.pop >= 20 || d.mm >= 1 ? `${d.pop}%${d.mm >= 1 ? `, ${Math.round(d.mm)} mm` : ""}` : "Dry"; return `<button class="row" data-i="${i}" aria-pressed="${i === day}"><b>${i === 0 ? "Today" : W.dayName(d.start, F.off).slice(0, 3)} <small>${W.dateName(d.start, F.off).replace(/(\w{3})\w*$/, "$1")}</small></b>${icon(W.kindOf(d.code))}<span class="r">${rain}</span><span class="n">${deg(d.min)}</span><span class="track"><i style="left:${x}%;width:${w}%;--bw:${10000 / w}%;--bx:${w >= 99.9 ? 0 : x / (100 - w) * 100}%"></i>${hi(i).map((v, k) => v === null ? "" : `<u class="m${k + 1}" style="left:${pc(v)}%"></u>`).join("")}</span><span class="n">${deg(d.max)}</span><small class="sure">${trust[i] ? trust[i].word : ""}</small></button>`; }).join("");
    if (M) { const k = trust.findIndex(x => x && x.level > 0), last = D[trust.length - 1]; $("tenText").textContent = k < 0 ? "All three weather models agree closely for the whole stretch, so plan with confidence." : k === 0 ? "The weather models disagree even about today, so check back often." : `The weather models agree until ${k === 1 ? "tomorrow" : W.dayName(D[k].start, F.off)}. After that they drift apart, so treat ${k >= D.length - 2 ? "the last days" : "later days"} as a rough guide.`; } else $("tenText").textContent = F.modelsFailed ? "Highs and lows for each day." : "Comparing three weather models…";
  }

  function air() {
    const A = F.air && F.air.hourly, box = $("airBox"), d = F.days[0]; if (!A) { $("airText").textContent = "Air quality isn’t available for this place right now."; $("pol").innerHTML = ""; return; }
    const pick = k => A.time.map((s, i) => [s, A[k][i]]).filter(([s, v]) => s >= d.start && s < d.end && v !== null).map(x => x[1]), mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, o3 = pick("ozone"), roll = o3.length >= 8 ? Math.max(...o3.slice(7).map((_, i) => mean(o3.slice(i, i + 8)))) : null;
    const L = [["Fine dust, PM2.5", mean(pick("pm2_5")), 15], ["Dust, PM10", mean(pick("pm10")), 45], ["Ozone", roll, 100], ["Nitrogen dioxide", mean(pick("nitrogen_dioxide")), 25]].filter(x => x[1] !== null), worst = L.slice().sort((a, b) => b[1] / b[2] - a[1] / a[2])[0];
    if (!worst) { $("airText").textContent = "No air readings for today."; $("pol").innerHTML = ""; return; } const r = worst[1] / worst[2]; $("airText").textContent = r > 1.05 ? `${worst[0].replace(/, (.+)/, " ($1)")} is the main problem today, at about ${r < 1.95 ? Math.round((r - 1) * 100) + "% over" : Math.round(r) + " times"} the health guideline.` : "Everything is within the health guidelines today.";
    $("pol").innerHTML = L.map(([n, v, g]) => `<div><span>${n}</span><s><i class="${v > g ? "hi" : ""}" style="width:${clamp(v / g * 25, 1, 100).toFixed(1)}%"></i></s><b>${Math.round(v)} <small>µg</small></b></div>`).join("");
  }

  /* ---------- slower extras, fetched after the main forecast ---------- */
  function extras(p, me) {
    loadModels(p).then(m => { if (me === job && F) { F.models = m; ten(); } }).catch(() => { if (me === job && F) { F.modelsFailed = true; ten(); } });
    if (extras.done === key(p)) return; extras.done = key(p); $("river").hidden = true; $("year").innerHTML = ""; $("nHead").textContent = "What’s normal here"; $("nText").innerHTML = '<span class="wait">Reading ten years of past weather. This can take a few seconds the first time.</span>'; $("normal").hidden = false;
    loadPast(p).then(n => { if (me <= job && place === p && F) { F.past = extras.past = n; year(); } }).catch(() => { if (place === p) { extras.done = ""; $("nText").textContent = "Past weather didn’t load. It will try again next time you open this place."; } });
    loadRiver(p).then(r => { if (place === p && r) { extras.flow = r; river(); } }).catch(() => { /* no river model here */ });
  }
  function year() {
    const N = extras.past, d = F.days[0], w = $("year").clientWidth, h = w < 600 ? 220 : 270, u = W.offsetDate(d.start, F.off), doy = W.doy(u.getUTCMonth(), u.getUTCDate()), n = N[doy], diff = d.max - n.hi, mon = W.dateName(d.start, F.off).split(" ")[1], part = u.getUTCDate() <= 10 ? "early" : u.getUTCDate() <= 20 ? "mid" : "late", nm = `${part}${part === "mid" ? "-" : " "}${mon}`;
    $("nHead").textContent = `Normal for ${nm}`; $("nText").textContent = `Today’s high is ${deg(d.max)}${Math.abs(diff) < 1 ? ", about normal" : `, ${gap(diff)} ${diff > 0 ? "warmer" : "cooler"} than normal`}. Over the last ten years, the hottest day around this date reached ${deg(n.top)} and the coldest night fell to ${deg(n.low)}.`;
    const L = 38, R = 6, B = 26, lo = Math.floor(Math.min(...N.map(x => x.lo)) / 5) * 5, hi = Math.ceil(Math.max(...N.map(x => x.hi)) / 5) * 5, x = i => L + i / 365 * (w - L - R), y = v => 10 + (1 - (v - lo) / (hi - lo)) * (h - B - 10), up = N.map((q, i) => `${x(i).toFixed(1)} ${y(q.hi).toFixed(1)}`), dn = N.map((q, i) => `${x(i).toFixed(1)} ${y(q.lo).toFixed(1)}`).reverse(), MO = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), step = (hi - lo) > 30 ? 10 : 5, wet = Math.max(1, ...N.map(q => q.rain)), base = h - B;
    let s = ""; for (let v = lo; v <= hi; v += step) s += `<path d="M${L} ${y(v).toFixed(1)}H${w - R}" stroke="var(--line)"/><text class="t2" x="0" y="${(y(v) + 5).toFixed(1)}">${deg(v)}</text>`;
    MO.forEach((m, i) => { if (w > 560 || i % 2 === 0) s += `<text class="t2" x="${x(W.doy(i, 15)).toFixed(1)}" y="${h - 4}" text-anchor="middle">${m}</text>`; });
    const bars = Array.from({ length: 73 }, (_, i) => { const m = N.slice(i * 5, i * 5 + 5).reduce((a, q) => a + q.rain, 0) / 5, q = m / wet * (h - B) * .38; return `<rect x="${x(i * 5).toFixed(1)}" y="${(base - q).toFixed(1)}" width="${Math.max(1, (w - L - R) / 73 - 1.5).toFixed(1)}" height="${q.toFixed(1)}" fill="var(--rain)" opacity=".75"/>`; }).join("");
    const cx = x(doy), right = cx > w - 130; $("year").innerHTML = `<svg style="height:${h}px" role="img" aria-label="Normal daily highs and lows through the year, with rainfall, and today marked">${s}${bars}<path d="M${up.join("L")}L${dn.join("L")}Z" fill="var(--red)" opacity=".26"/><path d="M${up.join("L")}" fill="none" stroke="var(--red)" stroke-width="2"/><path d="M${dn.slice().reverse().join("L")}" fill="none" stroke="var(--neel)" stroke-width="2"/><path d="M${cx.toFixed(1)} ${y(d.min).toFixed(1)}V${y(d.max).toFixed(1)}" stroke="var(--ink)" stroke-width="7" stroke-linecap="round"/><text x="${(cx + (right ? -12 : 12)).toFixed(1)}" y="${(y(d.max) - 9).toFixed(1)}" text-anchor="${right ? "end" : "start"}" style="font-weight:700">Today</text></svg><p class="key"><span>Red is the normal high, blue the normal low, and the bars show when rain falls.</span></p>`;
  }
  function river() {
    const v = extras.flow.daily.river_discharge, T = extras.flow.daily.time, td = T.length - 30, now = v[td]; if (!(now >= 20)) return; $("river").hidden = false;
    const w = $("flow").clientWidth, h = $("flow").clientHeight, ok = v.map((q, i) => [i, q]).filter(q => q[1] !== null), hi = Math.max(...ok.map(q => q[1])) * 1.12, x = i => i / (T.length - 1) * w, y = q => 12 + (1 - q / hi) * (h - 40), L = a => "M" + a.map(q => `${x(q[0]).toFixed(1)} ${y(q[1]).toFixed(1)}`).join("L"), wk = v[Math.min(td + 7, v.length - 1)], ch = (wk - now) / now, round = q => nf.format(q >= 1000 ? Math.round(q / 100) * 100 : q >= 100 ? Math.round(q / 10) * 10 : Math.round(q));
    $("vText").textContent = `The largest river near ${F.p.name} is carrying about ${round(now)} cubic metres of water a second. It should ${Math.abs(ch) < .06 ? "stay about the same" : `${ch > 0 ? "rise" : "fall"} to about ${round(wk)}`} over the next week.`;
    const a = L(ok.filter(q => q[0] <= td)), b = L(ok.filter(q => q[0] >= td)), dt = i => { const [, m, d] = T[i].split("-"); return `${+d} ${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[m - 1]}`; };
    $("flow").innerHTML = `<svg role="img" aria-label="River flow over the past 30 days and the next 30 days"><path d="${L(ok)}L${w} ${h - 28}L0 ${h - 28}Z" fill="var(--rain)" opacity=".2"/><path d="${a}" fill="none" stroke="var(--rain)" stroke-width="3"/><path d="${b}" fill="none" stroke="var(--rain)" stroke-width="3" stroke-dasharray="7 6"/><path d="M0 ${h - 28}H${w}" stroke="var(--line)"/><circle cx="${x(td)}" cy="${y(now)}" r="6" fill="var(--ink)"/><text x="${x(td)}" y="${h - 7}" text-anchor="middle" style="font-weight:700">Today</text><text class="t2" x="0" y="${h - 7}">${dt(0)}</text><text class="t2" x="${w}" y="${h - 7}" text-anchor="end">${dt(T.length - 1)}</text></svg>`;
  }

  /* ---------- moving through the day ---------- */
  const scene = new window.Terrace($("scene")), sc = $("scrub"); let raf = 0, want = 0; const go = s => { want = s; live = false; if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (F) move(want); }); };
  const fromX = e => { const r = sc.getBoundingClientRect(), d = F.days[day]; go(d.start + clamp((e.clientX - r.left) / r.width, 0, .9999) * (d.end - d.start)); };
  sc.addEventListener("pointerdown", e => { if (!F || e.button) return; stop(); try { sc.setPointerCapture(e.pointerId); } catch { /* fine */ } sc.drag = true; fromX(e); }); sc.addEventListener("pointermove", e => { if (sc.drag) fromX(e); }); for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) sc.addEventListener(n, () => { sc.drag = false; });
  sc.addEventListener("keydown", e => { if (!F) return; const d = F.days[day], k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 3, PageDown: -3 }[e.key]; let s = k ? t + k * H : e.key === "Home" ? d.start : e.key === "End" ? d.end - 60 : null; if (s === null) return; e.preventDefault(); stop(); s = clamp(s, F.days[0].start, F.days[Math.min(6, F.days.length - 1)].end - 60); const n = dayOf(s); if (n !== day) { day = n; drawDay(); } go(s); });
  function choose(i, scroll) { if (!F) return; stop(); const d = F.days[i], h = (t - F.days[day].start) % 86400, today = i === dayOf(nowIn()); day = i; drawDay(); if (today && !scroll) { live = true; move(nowIn()); } else { live = false; move(clamp(d.start + (live ? 12 * H : h), d.start, d.end - 60)); } if (scroll) $("sky").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); }
  $("days").addEventListener("click", e => { const b = e.target.closest("button"); if (b) choose(+b.dataset.i); }); $("tenList").addEventListener("click", e => { const b = e.target.closest("button"); if (b) choose(+b.dataset.i, true); });
  $("back").onclick = () => { stop(); live = true; day = dayOf(nowIn()); drawDay(); move(nowIn()); };
  function stop() { if (playing) cancelAnimationFrame(playing); playing = 0; $("play").querySelector("span").textContent = "Play the day"; $("play").querySelector("path").setAttribute("d", "M7 4.500v15l12-7.500z"); }
  $("play").onclick = () => {
    if (playing) return stop(); if (!F) return; const d = F.days[day]; let s = live || t > d.end - 2 * H ? d.start : t, last = 0; $("play").querySelector("span").textContent = "Pause"; $("play").querySelector("path").setAttribute("d", "M6 5h4v14H6zM14 5h4v14h-4z"); live = false; if (scrollY > 40) $("sky").scrollIntoView({ behavior: "smooth" });
    const tick = ms => { s += last ? Math.min(60, ms - last) * 5.2 : 0; last = ms; if (s >= d.end - 60) { move(d.end - 60); return stop(); } move(s); playing = requestAnimationFrame(tick); }; playing = requestAnimationFrame(tick);
  };

  /* ---------- finding places ---------- */
  const q = $("q"), panel = $("panel"), list = $("list"); let items = [], sel = -1, tm = 0, seq = 0;
  const show = (head, arr) => { items = arr; sel = -1; $("panelHead").textContent = head; $("panelHead").hidden = !head; list.innerHTML = arr.map((p, i) => `<li role="option" id="o${i}" data-i="${i}" aria-selected="false"><b>${esc(p.name)}</b><span>${esc(p.area || "")}</span><em></em></li>`).join(""); panel.hidden = !(head || arr.length); q.setAttribute("aria-expanded", !panel.hidden); q.removeAttribute("aria-activedescendant"); };
  const hide = () => { panel.hidden = true; q.setAttribute("aria-expanded", "false"); };
  async function temps(arr) { const id = ++seq; try { const r = await get(API, { latitude: arr.map(p => p.lat.toFixed(3)).join(), longitude: arr.map(p => p.lon.toFixed(3)).join(), current: "temperature_2m" }); if (id !== seq) return; (Array.isArray(r) ? r : [r]).forEach((x, i) => { const e = list.children[i]; if (e && x.current) e.querySelector("em").textContent = deg(x.current.temperature_2m); }); } catch { /* names alone are fine */ } }
  const idle = () => { if (saved.length) { show("Saved places", saved); temps(saved); } else show("Type a name, like Rajahmundry or Pisa.", []); };
  async function find(s) {
    const id = ++seq; try {
      const r = await get("https://geocoding-api.open-meteo.com/v1/search", { name: s, count: 7, language: "en" }); if (id !== seq) return; const seen = new Set();
      const arr = (r.results || []).map(g => ({ name: W.plain(g.name), area: [...new Set([g.admin2, g.admin1, g.country].filter(Boolean).map(W.plain))].join(", "), lat: g.latitude, lon: g.longitude })).filter(p => { const k = p.name + p.area; return !seen.has(k) && seen.add(k); });
      if (!arr.length) return show(`Nothing found for “${s}”. Check the spelling or try a bigger town nearby.`, []); show("", arr); temps(arr);
    } catch { if (id === seq) show("Search didn’t work. Check your connection.", []); }
  }
  q.addEventListener("input", () => { clearTimeout(tm); const s = q.value.trim(); if (s.length < 2) { seq++; return idle(); } tm = setTimeout(find, 230, s); }); q.addEventListener("focus", () => { if (q.value.trim().length < 2) idle(); else if (items.length) panel.hidden = false; });
  const mark = i => { sel = i; [...list.children].forEach((e, k) => e.setAttribute("aria-selected", k === i)); if (i >= 0) { q.setAttribute("aria-activedescendant", "o" + i); list.children[i].scrollIntoView({ block: "nearest" }); } };
  const pickOne = i => { const p = items[i]; if (!p) return; q.value = ""; hide(); q.blur(); extras.done = ""; open(p); };
  q.addEventListener("keydown", async e => { if (e.key === "ArrowDown" && items.length) { e.preventDefault(); panel.hidden = false; mark((sel + 1) % items.length); } else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); mark((sel - 1 + items.length) % items.length); } else if (e.key === "Escape") { hide(); q.blur(); } else if (e.key === "Enter") { e.preventDefault(); const s = q.value.trim(); if (sel >= 0) return pickOne(sel); if (s.length > 1) { clearTimeout(tm); await find(s); if (items.length && q.value.trim() === s) pickOne(0); } } });
  list.addEventListener("pointerdown", e => e.preventDefault()); list.addEventListener("click", e => { const li = e.target.closest("li"); if (li) pickOne(+li.dataset.i); }); document.addEventListener("pointerdown", e => { if (!$("find").contains(e.target)) hide(); }); $("find").addEventListener("focusout", e => { if (!$("find").contains(e.relatedTarget)) hide(); });
  $("save").onclick = () => { const k = key(F.p), i = saved.findIndex(p => key(p) === k); if (i >= 0) saved.splice(i, 1); else saved.unshift(F.p); saved = saved.slice(0, 12); store.set("saved", saved); draw(); };
  $("unit").onclick = () => { unit = unit === "C" ? "F" : "C"; store.set("unit", unit); label(); if (F) { draw(); if (extras.past) year(); } }; const label = () => { $("unit").textContent = "°" + unit; $("unit").setAttribute("aria-label", unit === "C" ? "Switch to Fahrenheit" : "Switch to Celsius"); }; label();
  $("here").onclick = () => { if (!navigator.geolocation) return notice("This browser can’t share your location. Search for your town instead."); const b = $("here"); b.classList.add("busy"); navigator.geolocation.getCurrentPosition(g => { b.classList.remove("busy"); extras.done = ""; open({ name: "Where you are", area: "", lat: +g.coords.latitude.toFixed(3), lon: +g.coords.longitude.toFixed(3) }); }, e => { b.classList.remove("busy"); notice(e.code === 1 ? "Location is turned off for this page. Allow it in your browser, or search for your town." : "Couldn’t find your location. Search for your town instead."); }, { timeout: 12000, maximumAge: 3e5 }); };

  let rs = 0; new ResizeObserver(() => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => { band = null; if (F) { drawDay(); move(t); if (extras.past) year(); if (extras.flow) river(); } }); }).observe($("grid"));
  setInterval(() => { if (!F || document.hidden) return; if (Date.now() - F.got0 > 15 * 6e4) open(place, true); else if (live && !playing) { const d = dayOf(nowIn()); if (d !== day) { day = d; draw(); } move(nowIn()); } }, 6e4); addEventListener("online", () => place && open(place, !!F)); document.addEventListener("visibilitychange", () => { if (!document.hidden && F && Date.now() - F.got0 > 15 * 6e4) open(place, true); });
  if (document.fonts) document.fonts.ready.then(() => F && drawDay()); if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => { /* works without it */ });

  const u = new URLSearchParams(location.search), lat = parseFloat(u.get("lat")), lon = parseFloat(u.get("lon")); sky(null);
  open(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { name: (u.get("name") || "Shared place").slice(0, 80), area: (u.get("area") || "").slice(0, 120), lat, lon } : store.get("last", HOME)); window.__wx = { move: s => { live = false; move(s); }, get F() { return F; }, scene, choose };
})();
