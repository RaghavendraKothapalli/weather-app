# Clothesline

Weather you can hang washing by. You see a terrace under your town’s real sky, with clothes on the line that move with the real wind. Drag through the day and the sun, clouds, rain and moon follow the forecast.

![Clothesline showing clear weather over Kovvur](screenshots/day.jpg)

## What it does

- **Answers, not just numbers.** When to hang clothes and how long a shirt takes to dry, whether you need an umbrella, and when it’s comfortable outside.
- **A live scene.** The sun and moon sit where they really are for that place and time. Cloth moves with the forecast wind, gets wet in rain, and dims at night.
- **Shows how sure it is.** Compares the European, American and German weather models for ten days and says when they stop agreeing.
- **Knows what’s normal.** Compares today with ten years of records for the same date.
- **Air and river.** Fine dust, ozone and other pollutants against World Health Organization guidelines, and the flow of the largest nearby river.
- **Works anywhere.** Search any town, save places, use your location, switch °C and °F, install it on a phone, and open the last forecast offline.

| Storm | Night |
| --- | --- |
| ![Rain and wind](screenshots/storm.jpg) | ![Clear night with a full moon](screenshots/night.jpg) |

## Run it

There is no build step, no API key and nothing to install. Download the folder and open `index.html`, or serve it:

```
python -m http.server
```

A small terminal version is included too:

```
python weather_app.py Kovvur
```

## Tests

The weather logic lives in `logic.js`, apart from the page. The tests cover sun and moon positions, drying time, advice, model agreement and yearly normals. With Node 18 or newer:

```
node --test
```

## Files

| File | What’s in it |
| --- | --- |
| `logic.js` | Sun, moon, drying time, advice and normals |
| `scene.js` | The sky, cloth and rain, in plain WebGL |
| `app.js` | Fetching, charts, search and controls |
| `sw.js` | Offline support |
| `weather_app.py` | Terminal version, Python standard library only |

## Good to know

- Drying time is an estimate from air dryness, wind and sunshine. It hasn’t been measured against real clothes yet.
- River flow comes from a global model with a grid of about 5 km, so small rivers won’t show.
- Don’t use this app for safety decisions in storms, floods or heatwaves. Follow your local weather office.

Weather, air quality, river and past data: [Open-Meteo](https://open-meteo.com/), CC BY 4.0.

Made by [Raghavendra Kothapalli](https://raghavendrakothapalli.in).
