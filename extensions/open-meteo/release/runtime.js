var __module = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/module.ts
  var module_exports = {};
  __export(module_exports, {
    catalog: () => catalog,
    options: () => options,
    refresh: () => refresh
  });

  // ../../packages/sdk/src/runtime-module.ts
  var sandboxUnavailableModules = [
    "assert",
    "async_hooks",
    "buffer",
    "child_process",
    "cluster",
    "crypto",
    "dgram",
    "diagnostics_channel",
    "dns",
    "domain",
    "events",
    "fs",
    "fs/promises",
    "http",
    "http2",
    "https",
    "inspector",
    "module",
    "net",
    "os",
    "path",
    "perf_hooks",
    "process",
    "querystring",
    "readline",
    "repl",
    "stream",
    "string_decoder",
    "sys",
    "timers",
    "tls",
    "trace_events",
    "tty",
    "url",
    "util",
    "v8",
    "vm",
    "wasi",
    "worker_threads",
    "zlib"
  ];
  var builtins = new RegExp(`^(node:.*|${sandboxUnavailableModules.map((name) => name.replace("/", "\\/")).join("|")})(\\/.*)?$`);
  function defineRuntimeModule(module) {
    return module;
  }

  // src/module.ts
  var together = 3;
  var hour = 60 * 60 * 1e3;
  var compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  var conditions = {
    0: "sunny",
    1: "sunny",
    2: "partly-cloudy",
    3: "cloudy",
    45: "fog",
    48: "fog",
    51: "rainy",
    53: "rainy",
    55: "rainy",
    56: "snowy-rainy",
    57: "snowy-rainy",
    61: "rainy",
    63: "rainy",
    65: "pouring",
    66: "snowy-rainy",
    67: "snowy-rainy",
    71: "snowy",
    73: "snowy",
    75: "snowy",
    77: "snowy",
    80: "rainy",
    81: "rainy",
    82: "pouring",
    85: "snowy",
    86: "snowy",
    95: "lightning-rainy",
    96: "hail",
    97: "lightning-rainy",
    99: "hail"
  };
  var wet = /* @__PURE__ */ new Set(["rainy", "pouring", "lightning-rainy", "snowy-rainy", "hail"]);
  function condition(code, isDay = 1) {
    const name = code == null ? void 0 : conditions[code];
    return name === "sunny" && isDay === 0 ? "clear-night" : name ?? null;
  }
  var tenths = (value) => value == null ? null : Math.round(value * 10) / 10;
  var whole = (value) => value == null ? null : Math.round(value);
  function spotFor(ctx, key) {
    if (key === "home") {
      if (!ctx.household) throw new Error("Weather needs the household location.");
      const { latitude: latitude2, longitude: longitude2, timeZone } = ctx.household;
      return { name: "Home", latitude: String(latitude2), longitude: String(longitude2), timeZone };
    }
    const place = ctx.settings.places?.find(({ value }) => value === key);
    if (!place) throw new Error("This place is no longer in the list.");
    const [latitude = "", longitude = ""] = key.split(",");
    return { name: place.label.slice(0, 80), latitude, longitude };
  }
  async function forecast(ctx, spot) {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: spot.latitude,
      longitude: spot.longitude,
      timezone: spot.timeZone ?? "auto",
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,uv_index",
      hourly: "temperature_2m,weather_code,is_day,precipitation_probability",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      forecast_days: "10"
    }).toString();
    const response = await ctx.fetch(url);
    if (!response.ok) throw new Error(`${spot.name}: Open-Meteo answered ${response.status}.`);
    const { utc_offset_seconds: offset, timezone, current, hourly: hours, daily: days } = await response.json();
    const at = (local) => Date.parse(`${local}:00Z`) - offset * 1e3;
    const now = ctx.now();
    const listed = hours.time.map((time, index) => ({
      time: new Date(at(time)).toISOString(),
      condition: condition(hours.weather_code[index], hours.is_day[index]),
      temperature: tenths(hours.temperature_2m[index]),
      precipitation: whole(hours.precipitation_probability[index])
    }));
    const hourly = listed.filter((entry) => Date.parse(entry.time) + hour > now).slice(0, 12);
    const [first, next] = days.time;
    const today = listed.filter((_, index) => hours.time[index].startsWith(`${first}T`) || hours.time[index] === `${next}T00:00`);
    const daily = days.time.slice(0, 10).map((day, index) => ({
      time: new Date(at(`${day}T12:00`)).toISOString(),
      condition: condition(days.weather_code[index]),
      high: tenths(days.temperature_2m_max[index]),
      low: tenths(days.temperature_2m_min[index]),
      precipitation: whole(days.precipitation_probability_max[index])
    }));
    const currently = condition(current.weather_code, current.is_day);
    const rain = wet.has(currently ?? "") ? void 0 : hourly.find((entry) => Date.parse(entry.time) >= now && (wet.has(entry.condition ?? "") || (entry.precipitation ?? 0) >= 50));
    const bearing = tenths(current.wind_direction_10m);
    return {
      location: spot.name,
      ...spot.timeZone ? {} : { timeZone: timezone },
      credit: "Open-Meteo",
      condition: currently,
      temperature: tenths(current.temperature_2m),
      unit: "\xB0C",
      high: daily[0]?.high ?? null,
      low: daily[0]?.low ?? null,
      humidity: whole(current.relative_humidity_2m),
      feelsLike: tenths(current.apparent_temperature),
      windSpeed: tenths(current.wind_speed_10m),
      windUnit: "km/h",
      windBearing: bearing,
      windDirection: bearing === null ? null : compass[Math.round(bearing / 45) % 8],
      uvIndex: tenths(current.uv_index),
      hourly,
      today,
      daily,
      rainAt: rain?.time ?? null
    };
  }
  var { catalog, refresh, options } = defineRuntimeModule({
    catalog: (ctx) => [{ value: "home", label: "Home" }, ...ctx.settings.places ?? []].map(({ value, label }, order) => ({ key: value, label, order, icon: "partly_cloudy_day", capabilities: ["weather.forecast.v1"] })),
    async refresh(ctx, keys) {
      const reports = [];
      const problems = [];
      for (let start = 0; start < keys.length; start += together) {
        const some = keys.slice(start, start + together);
        const answers = await Promise.allSettled(some.map(async (key) => await forecast(ctx, spotFor(ctx, key))));
        answers.forEach((answer, index) => {
          if (answer.status === "fulfilled") reports.push({ key: some[index], capability: "weather.forecast.v1", value: answer.value });
          else problems.push(answer.reason);
        });
      }
      if (!reports.length && problems[0]) throw problems[0];
      for (const { message } of problems) ctx.log("warn", message);
      return reports;
    },
    async options(ctx, _key, { query }) {
      const name = query.trim();
      if (name.length < 2) return [];
      const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
      url.search = new URLSearchParams({ name, count: "10", language: "en", format: "json" }).toString();
      const response = await ctx.fetch(url);
      if (!response.ok) throw new Error(`The city search answered ${response.status}.`);
      const { results = [] } = await response.json();
      const found = /* @__PURE__ */ new Map();
      for (const city of results) {
        const value = `${city.latitude.toFixed(2)},${city.longitude.toFixed(2)}`;
        if (found.has(value)) continue;
        const detail = [.../* @__PURE__ */ new Set([city.admin1, city.country])].filter((part) => part && part !== city.name).join(", ");
        found.set(value, { value, label: city.name, ...detail ? { detail } : {} });
      }
      return [...found.values()];
    }
  });
  return __toCommonJS(module_exports);
})();
