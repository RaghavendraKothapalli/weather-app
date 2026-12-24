"""Weather in the terminal. No API key and nothing to install.

    python weather_app.py                 ask for a city
    python weather_app.py Kovvur          show one city and exit
"""
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

SEARCH = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"
CONDITIONS = {
    0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Light showers", 81: "Showers", 82: "Violent showers", 85: "Snow showers", 86: "Heavy snow showers",
    95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
}


def fetch(url, params):
    with urllib.request.urlopen(f"{url}?{urllib.parse.urlencode(params)}", timeout=15) as reply:
        return json.load(reply)


def find_city(name):
    """The best match for a name, or None."""
    return (fetch(SEARCH, {"name": name, "count": 1, "language": "en"}).get("results") or [None])[0]


def get_weather(city):
    return fetch(FORECAST, {
        "latitude": city["latitude"], "longitude": city["longitude"], "timezone": "auto", "forecast_days": 4,
        "current": "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    })


def report(city, data):
    now, days = data["current"], data["daily"]
    lines = [
        "", ", ".join(p for p in (city["name"], city.get("admin1"), city.get("country")) if p),
        f"{now['temperature_2m']:.0f}°C, {CONDITIONS.get(now['weather_code'], 'Unknown').lower()}. Feels like {now['apparent_temperature']:.0f}°C.",
        f"Humidity {now['relative_humidity_2m']}%, wind {now['wind_speed_10m']:.0f} km/h.", "",
    ]
    for i, date in enumerate(days["time"]):
        lines.append(f"{'Today' if i == 0 else date:<12}{days['temperature_2m_min'][i]:>4.0f}° to {days['temperature_2m_max'][i]:.0f}°   "
                     f"rain {days['precipitation_probability_max'][i] or 0:>3}%   {CONDITIONS.get(days['weather_code'][i], 'Unknown')}")
    return "\n".join(lines)


def show(name):
    try:
        city = find_city(name)
        print(report(city, get_weather(city)) if city else f"No city called “{name}”. Check the spelling.")
        return city is not None
    except (urllib.error.URLError, TimeoutError) as error:
        print(f"Couldn’t reach the weather service: {getattr(error, 'reason', error)}")
        return False


def main():
    if len(sys.argv) > 1:
        sys.exit(0 if show(" ".join(sys.argv[1:])) else 1)
    while True:
        try:
            name = input("\nCity (or quit): ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if name.lower() in ("quit", "exit", "q"):
            break
        if name:
            show(name)


if __name__ == "__main__":
    main()
