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
    calendar: () => calendar2,
    catalog: () => catalog,
    follow: () => follow,
    history: () => history,
    identify: () => identify,
    invoke: () => invoke,
    message: () => message,
    options: () => options2,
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

  // src/state.ts
  var domainOf = (entity) => entity.slice(0, entity.indexOf("."));
  function reportText(value, maximum) {
    if (typeof value !== "string") return null;
    let text = "";
    for (const character of value.replace(/[\p{Cc}\p{Cs}]/gu, " ").trim()) {
      if (text.length + character.length > maximum) break;
      text += character;
    }
    return text || null;
  }
  var temperature = (value) => typeof value === "number" && Number.isFinite(value) && value >= -100 && value <= 200 ? value : null;
  var percent = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null;
  var dateOnly = /^\d{4}-\d{2}-\d{2}$/;

  // src/calendar.ts
  var dayMs = 24 * 60 * 60 * 1e3;
  function calendarReport(listed2, label, zone, now, days) {
    const events = [];
    for (const item of listed2) {
      const allDay = dateOnly.test(item.start) && dateOnly.test(item.end);
      const start = allDay ? zone.midnight(item.start) : Date.parse(item.start);
      const end = allDay ? zone.midnight(item.end) : Date.parse(item.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= now || end < start || start >= now + days * dayMs) continue;
      events.push({ title: reportText(item.summary, 200) ?? "Busy", start, end, allDay });
    }
    events.sort((left, right) => left.start - right.start || left.end - right.end);
    return {
      events: events.slice(0, 40).map((event) => ({
        ...event,
        start: new Date(event.start).toISOString(),
        end: new Date(event.end).toISOString(),
        calendar: reportText(label, 120)
      }))
    };
  }

  // src/climate.ts
  var hvacModes = ["off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only"];
  var hvacActions = ["off", "heating", "cooling", "drying", "idle", "fan", "preheating", "defrosting"];
  var names = (value, allowed) => Array.isArray(value) ? [...new Set(value.map((item) => reportText(item, 32)).filter((item) => item !== null && (!allowed || allowed.includes(item))))].slice(0, 12) : [];
  function climateReport(value, unit = "\xB0C") {
    const { attributes } = value;
    const mode = hvacModes.includes(value.state) ? value.state : null;
    const action = typeof attributes.hvac_action === "string" && hvacActions.includes(attributes.hvac_action) ? attributes.hvac_action : null;
    const min = temperature(attributes.min_temp) ?? 7;
    const max = Math.max(temperature(attributes.max_temp) ?? 35, min);
    const step = typeof attributes.target_temp_step === "number" && attributes.target_temp_step >= 0.01 && attributes.target_temp_step <= 10 ? attributes.target_temp_step : unit === "\xB0F" ? 1 : 0.5;
    return {
      isOn: mode !== null && mode !== "off",
      mode,
      modes: names(attributes.hvac_modes, hvacModes).slice(0, 8),
      action,
      current: temperature(attributes.current_temperature),
      target: temperature(attributes.temperature),
      unit,
      min,
      max,
      step,
      fanMode: reportText(attributes.fan_mode, 32),
      fanModes: names(attributes.fan_modes),
      swing: reportText(attributes.swing_mode, 32),
      swingModes: names(attributes.swing_modes),
      swingHorizontal: reportText(attributes.swing_horizontal_mode, 32),
      swingHorizontalModes: names(attributes.swing_horizontal_modes)
    };
  }
  function climatePower(isOn, current, lastMode) {
    const modes2 = names(current.attributes.hvac_modes, hvacModes);
    if (!modes2.includes("off")) return { domain: "climate", service: isOn ? "turn_on" : "turn_off" };
    if (!isOn) return { domain: "climate", service: "set_hvac_mode", service_data: { hvac_mode: "off" } };
    const on = modes2.filter((mode2) => mode2 !== "off");
    const mode = current.state !== "off" && on.includes(current.state) ? current.state : lastMode && on.includes(lastMode) ? lastMode : on.includes("cool") ? "cool" : on[0];
    return mode ? { domain: "climate", service: "set_hvac_mode", service_data: { hvac_mode: mode } } : { domain: "climate", service: "turn_on" };
  }
  function climateService(action, args, current, unit, lastMode) {
    const keys = Object.keys(args);
    if (keys.length !== 1) return void 0;
    const value = args[keys[0]];
    const { attributes } = current;
    if (action === "setPower" && typeof value === "boolean") return climatePower(value, current, lastMode);
    if (action === "setTarget" && typeof value === "number" && Number.isFinite(value)) {
      const report = climateReport(current, unit);
      return value >= report.min && value <= report.max ? { domain: "climate", service: "set_temperature", service_data: { temperature: value } } : void 0;
    }
    const choices = {
      setMode: ["set_hvac_mode", "hvac_mode", attributes.hvac_modes],
      setFanMode: ["set_fan_mode", "fan_mode", attributes.fan_modes],
      setSwing: ["set_swing_mode", "swing_mode", attributes.swing_modes],
      setSwingHorizontal: ["set_swing_horizontal_mode", "swing_horizontal_mode", attributes.swing_horizontal_modes]
    };
    if (!Object.hasOwn(choices, action) || typeof value !== "string") return void 0;
    const [service, field, offered] = choices[action];
    return Array.isArray(offered) && offered.includes(value) ? { domain: "climate", service, service_data: { [field]: value } } : void 0;
  }

  // src/controls.ts
  var controlPower = "control.power.v1";
  var controlLevel = "control.level.v1";
  var controlNumber = "control.number.v1";
  var controlPress = "control.press.v1";
  var controlMode = "control.mode.v1";
  var controlDomains = /* @__PURE__ */ new Set([
    "switch",
    "input_boolean",
    "fan",
    "cover",
    "input_number",
    "number",
    "button",
    "input_button",
    "scene",
    "script",
    "select",
    "input_select",
    // Old-style groups (ADR-033 amendment, groups): switched with homeassistant.turn_on and turn_off.
    "group"
  ]);
  var powerDomains = /* @__PURE__ */ new Set(["light", "switch", "input_boolean", "fan"]);
  var pressDomains = /* @__PURE__ */ new Set(["button", "input_button", "scene", "script"]);
  var domainOf2 = (value) => value.entity_id.slice(0, value.entity_id.indexOf("."));
  var features = (value) => {
    const bits = value.attributes.supported_features;
    return typeof bits === "number" && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0;
  };
  var finite = (value) => {
    const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof number === "number" && Number.isFinite(number) ? number : void 0;
  };
  var percent2 = (value) => {
    const number = finite(value);
    return number === void 0 ? void 0 : Math.max(0, Math.min(100, Math.round(number)));
  };
  var only = (args, key) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : void 0;
  function lightDims(value) {
    const modes2 = value.attributes.supported_color_modes;
    if (Array.isArray(modes2) && modes2.length) return modes2.some((mode) => mode !== "onoff" && mode !== "unknown");
    return typeof value.attributes.brightness === "number";
  }
  var fanSpeed = 1;
  var coverOpen = 1;
  var coverClose = 2;
  var coverPosition = 4;
  var groupDomains = /* @__PURE__ */ new Set(["light", "switch", "fan", "group"]);
  var maximumGroupMembers = 1e3;
  function groupMembers(value) {
    const listed2 = value.attributes.entity_id;
    if (!groupDomains.has(domainOf2(value)) || !Array.isArray(listed2)) return void 0;
    const members = [...new Set(listed2.filter((item) => typeof item === "string" && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(item) && item !== value.entity_id))];
    return members.length ? members.slice(0, maximumGroupMembers) : void 0;
  }
  function controlCapabilities(value) {
    const domain = domainOf2(value);
    if (domain === "group") return groupMembers(value) && (value.state === "on" || value.state === "off") ? [controlPower] : [];
    if (domain === "light") return lightDims(value) ? [controlPower, controlLevel] : [controlPower];
    if (domain === "fan") return features(value) & fanSpeed ? [controlPower, controlLevel] : [controlPower];
    if (powerDomains.has(domain)) return [controlPower];
    if (domain === "cover") return features(value) & coverPosition ? [controlLevel] : features(value) & (coverOpen | coverClose) ? [controlPower] : [];
    if (domain === "input_number" || domain === "number") return [controlNumber];
    if (pressDomains.has(domain)) return [controlPress];
    if (domain === "select" || domain === "input_select") return [controlMode];
    return [];
  }
  function controlAvailable(value) {
    if (value.state === "unavailable") return false;
    return pressDomains.has(domainOf2(value)) || value.state !== "unknown";
  }
  function controlReport(capability, value) {
    const domain = domainOf2(value);
    const { attributes } = value;
    const coverIsOpen = value.state === "open" || value.state === "opening";
    const isOn = domain === "cover" ? coverIsOpen : value.state === "on";
    if (capability === controlPower) return { isOn };
    if (capability === controlLevel) {
      if (domain === "cover") {
        const level2 = percent2(attributes.current_position);
        return { level: level2 ?? (coverIsOpen ? 100 : 0), isOn: (level2 ?? (coverIsOpen ? 100 : 0)) > 0 };
      }
      const raw = domain === "light" ? finite(attributes.brightness) : finite(attributes.percentage);
      const level = !isOn || raw === void 0 ? 0 : domain === "light" ? percent2(raw / 255 * 100) : percent2(raw);
      return { level, isOn };
    }
    if (capability === controlNumber) {
      const number = finite(value.state);
      const min = finite(attributes.min);
      const max = finite(attributes.max);
      const step = finite(attributes.step);
      if (number === void 0 || min === void 0 || max === void 0 || min > max) return null;
      const unit = typeof attributes.unit_of_measurement === "string" ? attributes.unit_of_measurement.slice(0, 32) : null;
      return { value: number, min, max, step: step && step > 0 ? step : 1, unit };
    }
    if (capability === controlPress) return {};
    if (capability === controlMode) {
      const modes2 = Array.isArray(attributes.options) ? attributes.options.filter((item) => typeof item === "string" && item.length <= 64).slice(0, 16) : [];
      return { mode: modes2.includes(value.state) ? value.state : null, modes: modes2 };
    }
    return null;
  }
  function controlService(capability, action, args, value) {
    if (!controlCapabilities(value).includes(capability)) return void 0;
    const domain = domainOf2(value);
    if (action === "setPower" && (capability === controlPower || capability === controlLevel)) {
      const isOn = only(args, "isOn");
      if (typeof isOn !== "boolean") return void 0;
      if (domain === "group") return { domain: "homeassistant", service: isOn ? "turn_on" : "turn_off" };
      if (domain === "cover") {
        const bit = isOn ? coverOpen : coverClose;
        return features(value) & bit ? { domain, service: isOn ? "open_cover" : "close_cover" } : void 0;
      }
      return { domain, service: isOn ? "turn_on" : "turn_off" };
    }
    if (action === "setLevel" && capability === controlLevel) {
      const level = only(args, "level");
      if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 100) return void 0;
      if (domain === "cover") return { domain, service: "set_cover_position", service_data: { position: level } };
      if (level === 0) return { domain, service: "turn_off" };
      return domain === "light" ? { domain, service: "turn_on", service_data: { brightness_pct: level } } : { domain, service: "set_percentage", service_data: { percentage: level } };
    }
    if (action === "setValue" && capability === controlNumber) {
      const number = only(args, "value");
      const report = controlReport(controlNumber, value);
      return typeof number === "number" && Number.isFinite(number) && report && number >= report.min && number <= report.max ? { domain, service: "set_value", service_data: { value: number } } : void 0;
    }
    if (action === "press" && capability === controlPress && Object.keys(args).length === 0) {
      return { domain, service: domain === "scene" || domain === "script" ? "turn_on" : "press" };
    }
    if (action === "setMode" && capability === controlMode) {
      const mode = only(args, "mode");
      const report = controlReport(controlMode, value);
      return typeof mode === "string" && report && report.modes.includes(mode) ? { domain, service: "select_option", service_data: { option: mode } } : void 0;
    }
    return void 0;
  }
  var coverIcons = {
    garage: "garage_home",
    door: "door_front",
    gate: "door_front",
    curtain: "curtains",
    awning: "blinds",
    blind: "blinds",
    shade: "blinds",
    shutter: "blinds",
    window: "blinds",
    damper: "blinds"
  };
  var mediaIcons = { tv: "tv", speaker: "speaker", receiver: "speaker" };
  var domainIcons = {
    light: "lightbulb",
    switch: "power_settings_new",
    input_boolean: "power_settings_new",
    fan: "mode_fan",
    cover: "blinds",
    input_number: "tune",
    number: "tune",
    button: "bolt",
    input_button: "bolt",
    scene: "home",
    script: "play_arrow",
    select: "settings",
    input_select: "settings",
    group: "home",
    climate: "device_thermostat",
    media_player: "music_note",
    calendar: "calendar_today",
    todo: "checklist",
    weather: "partly_cloudy_day"
  };
  function controlIcon(value) {
    const domain = domainOf2(value);
    const deviceClass = typeof value.attributes.device_class === "string" ? value.attributes.device_class : "";
    if (domain === "switch" && deviceClass === "outlet") return "power";
    if (domain === "cover" && Object.hasOwn(coverIcons, deviceClass)) return coverIcons[deviceClass];
    if (domain === "media_player" && Object.hasOwn(mediaIcons, deviceClass)) return mediaIcons[deviceClass];
    return Object.hasOwn(domainIcons, domain) ? domainIcons[domain] : void 0;
  }

  // ../../packages/contracts/src/mdi-icons.generated.ts
  var mdiIconTable = {
    "account": "person",
    "account-alert": "person_alert",
    "account-alert-outline": "person_alert",
    "account-box": "account_box",
    "account-box-multiple": "switch_account",
    "account-box-multiple-outline": "switch_account",
    "account-box-outline": "account_box",
    "account-cancel": "person_cancel",
    "account-cancel-outline": "person_cancel",
    "account-check": "person_check",
    "account-check-outline": "person_check",
    "account-child": "account_child",
    "account-child-outline": "account_child",
    "account-circle": "account_circle",
    "account-circle-outline": "account_circle",
    "account-edit": "person_edit",
    "account-edit-outline": "person_edit",
    "account-hard-hat": "construction",
    "account-hard-hat-outline": "construction",
    "account-heart": "person_heart",
    "account-heart-outline": "person_heart",
    "account-multiple": "group",
    "account-multiple-outline": "group",
    "account-multiple-plus": "group_add",
    "account-multiple-plus-outline": "group_add",
    "account-music": "artist",
    "account-music-outline": "artist",
    "account-off": "person_off",
    "account-off-outline": "person_off",
    "account-outline": "person",
    "account-plus": "person_add",
    "account-plus-outline": "person_add",
    "account-remove": "person_remove",
    "account-remove-outline": "person_remove",
    "account-search": "person_search",
    "account-search-outline": "person_search",
    "account-voice": "record_voice_over",
    "adjust": "adjust",
    "air-conditioner": "ac_unit",
    "air-filter": "filter",
    "air-purifier": "air_purifier",
    "airplane": "flight",
    "airplane-landing": "flight_land",
    "airplane-off": "airplanemode_inactive",
    "airplane-takeoff": "flight_takeoff",
    "alarm": "alarm",
    "alarm-check": "alarm_on",
    "alarm-off": "alarm_off",
    "alarm-plus": "alarm_add",
    "album": "album",
    "alert": "warning",
    "alert-circle": "error",
    "alert-circle-outline": "error",
    "alert-octagon": "report",
    "alert-octagon-outline": "report",
    "alert-outline": "warning",
    "align-horizontal-center": "align_horizontal_center",
    "align-horizontal-left": "align_horizontal_left",
    "align-horizontal-right": "align_horizontal_right",
    "align-vertical-bottom": "align_vertical_bottom",
    "align-vertical-center": "align_vertical_center",
    "align-vertical-top": "align_vertical_top",
    "all-inclusive": "all_inclusive",
    "allergy": "allergy",
    "alpha-p": "park",
    "alphabetical": "abc",
    "alphabetical-variant": "abc",
    "ambulance": "ambulance",
    "anchor": "anchor",
    "animation": "animation",
    "animation-outline": "animation",
    "api": "api",
    "application": "iframe",
    "application-outline": "web_asset",
    "apps": "apps",
    "archive": "archive",
    "archive-edit": "box_edit",
    "archive-edit-outline": "box_edit",
    "archive-outline": "archive",
    "archive-plus": "box_add",
    "archive-plus-outline": "box_add",
    "arrow-collapse-vertical": "compress",
    "arrow-down": "arrow_downward",
    "arrow-down-drop-circle": "arrow_drop_down_circle",
    "arrow-down-drop-circle-outline": "arrow_drop_down_circle",
    "arrow-left": "arrow_left",
    "arrow-left-top": "turn_left",
    "arrow-right": "arrow_right",
    "arrow-right-top": "turn_right",
    "arrow-split-horizontal": "resize",
    "arrow-split-vertical": "resize",
    "arrow-top-left": "arrow_top_left",
    "arrow-top-right": "arrow_top_right",
    "arrow-u-down-left": "u_turn_left",
    "arrow-u-down-right": "u_turn_right",
    "arrow-u-left-bottom": "undo",
    "arrow-u-left-bottom-bold": "undo",
    "arrow-u-left-top": "undo",
    "arrow-u-left-top-bold": "undo",
    "arrow-u-right-bottom": "redo",
    "arrow-u-right-bottom-bold": "redo",
    "arrow-u-right-top": "redo",
    "arrow-u-right-top-bold": "redo",
    "arrow-up": "arrow_upward",
    "aspect-ratio": "aspect_ratio",
    "assistant": "assistant",
    "asterisk": "asterisk",
    "at": "alternate_email",
    "atm": "atm",
    "atom-variant": "orbit",
    "attachment": "attachment",
    "atv": "two_wheeler",
    "auto-mode": "auto_mode",
    "autorenew": "autorenew",
    "av-timer": "av_timer",
    "baby-buggy": "stroller",
    "baby-carriage": "child_friendly",
    "backspace": "backspace",
    "backspace-outline": "backspace",
    "backup-restore": "settings_backup_restore",
    "badminton": "badminton",
    "bag-checked": "luggage",
    "bag-personal": "backpack",
    "bag-personal-outline": "backpack",
    "balcony": "balcony",
    "ballot": "ballot",
    "ballot-outline": "ballot",
    "bank": "account_balance",
    "bank-outline": "account_balance",
    "barcode": "barcode",
    "barcode-scan": "barcode_scanner",
    "barley": "grain",
    "barrel": "oil_barrel",
    "barrel-outline": "oil_barrel",
    "basket": "shopping_basket",
    "basket-outline": "shopping_basket",
    "bathtub": "bathtub",
    "bathtub-outline": "bathtub",
    "battery": "battery_full",
    "battery-20": "battery_20",
    "battery-alert": "battery_alert",
    "battery-alert-variant": "battery_alert",
    "battery-alert-variant-outline": "battery_alert",
    "battery-charging": "battery_charging_full",
    "battery-charging-20": "battery_charging_20",
    "battery-charging-30": "battery_charging_30",
    "battery-charging-50": "battery_charging_50",
    "battery-charging-60": "battery_charging_60",
    "battery-charging-80": "battery_charging_80",
    "battery-charging-90": "battery_charging_90",
    "battery-charging-outline": "battery_charging_full",
    "battery-low": "battery_low",
    "battery-outline": "battery_full",
    "battery-plus": "battery_plus",
    "battery-plus-outline": "battery_plus",
    "battery-plus-variant": "battery_saver",
    "battery-sync": "battery_saver",
    "battery-sync-outline": "battery_saver",
    "battery-unknown": "battery_unknown",
    "bed": "bed",
    "bed-outline": "bed",
    "bee-flower": "nature",
    "bell": "notifications",
    "bell-cog": "notification_settings",
    "bell-cog-outline": "notification_settings",
    "bell-off": "notifications_off",
    "bell-off-outline": "notifications_off",
    "bell-outline": "notifications",
    "bell-plus": "add_alert",
    "bell-plus-outline": "add_alert",
    "bell-ring": "notifications_active",
    "bell-ring-outline": "notifications_active",
    "bell-sleep": "notifications_paused",
    "bell-sleep-outline": "notifications_paused",
    "bike": "directions_bike",
    "billiards": "pool",
    "blender": "blender",
    "blender-outline": "blender",
    "blinds": "blinds",
    "blinds-horizontal": "window_open",
    "blinds-horizontal-closed": "window_closed",
    "blinds-open": "window_open",
    "blinds-vertical": "window",
    "blinds-vertical-closed": "window_closed",
    "bluetooth": "bluetooth",
    "bluetooth-audio": "bluetooth_searching",
    "bluetooth-connect": "bluetooth_connected",
    "bluetooth-off": "bluetooth_disabled",
    "bluetooth-settings": "settings_bluetooth",
    "blur": "blur_on",
    "blur-linear": "blur_linear",
    "blur-off": "blur_off",
    "blur-radial": "blur_circular",
    "bolt": "bolt",
    "bomb": "bomb",
    "book": "book",
    "book-alphabet": "dictionary",
    "book-open": "chrome_reader_mode",
    "book-open-blank-variant": "import_contacts",
    "book-open-outline": "chrome_reader_mode",
    "book-open-page-variant": "auto_stories",
    "book-open-variant": "chrome_reader_mode",
    "book-open-variant-outline": "chrome_reader_mode",
    "book-outline": "book",
    "book-variant": "book",
    "bookmark": "bookmark",
    "bookmark-box-multiple": "collections_bookmark",
    "bookmark-box-multiple-outline": "collections_bookmark",
    "bookmark-check": "bookmark_check",
    "bookmark-check-outline": "bookmark_check",
    "bookmark-outline": "bookmark",
    "bookmark-plus": "bookmark_add",
    "bookmark-plus-outline": "bookmark_add",
    "bookmark-remove": "bookmark_remove",
    "bookmark-remove-outline": "bookmark_remove",
    "border-all": "border_all",
    "border-all-variant": "border_all",
    "border-bottom": "border_bottom",
    "border-bottom-variant": "border_bottom",
    "border-color": "border_color",
    "border-horizontal": "border_horizontal",
    "border-left": "border_left",
    "border-left-variant": "border_left",
    "border-none": "border_clear",
    "border-none-variant": "border_clear",
    "border-outside": "border_outer",
    "border-right": "border_right",
    "border-right-variant": "border_right",
    "border-style": "border_style",
    "border-top": "border_top",
    "border-top-variant": "border_top",
    "border-vertical": "border_vertical",
    "briefcase": "work",
    "briefcase-outline": "work",
    "briefcase-variant": "work",
    "briefcase-variant-outline": "work",
    "brightness-1": "brightness_1",
    "brightness-2": "brightness_2",
    "brightness-3": "brightness_3",
    "brightness-4": "brightness_4",
    "brightness-5": "brightness_5",
    "brightness-6": "brightness_6",
    "brightness-7": "brightness_7",
    "brightness-auto": "brightness_auto",
    "brush": "brush",
    "brush-outline": "brush",
    "brush-variant": "brush",
    "bug": "bug_report",
    "bug-outline": "bug_report",
    "bullseye": "target",
    "bus": "directions_bus",
    "bus-alert": "bus_alert",
    "bus-clock": "departure_board",
    "cached": "cached",
    "cake": "cake",
    "cake-variant": "cake",
    "cake-variant-outline": "cake",
    "calendar": "event",
    "calendar-blank": "calendar_today",
    "calendar-blank-outline": "calendar_today",
    "calendar-check": "calendar_check",
    "calendar-check-outline": "calendar_check",
    "calendar-clock": "calendar_clock",
    "calendar-clock-outline": "calendar_clock",
    "calendar-lock": "calendar_lock",
    "calendar-lock-outline": "calendar_lock",
    "calendar-month": "calendar_month",
    "calendar-month-outline": "calendar_month",
    "calendar-outline": "event",
    "calendar-range": "date_range",
    "calendar-range-outline": "date_range",
    "calendar-remove": "event_busy",
    "calendar-remove-outline": "event_busy",
    "calendar-text": "event_note",
    "calendar-text-outline": "event_note",
    "calendar-today": "calendar_today",
    "calendar-today-outline": "calendar_today",
    "call-made": "call_made",
    "call-merge": "call_merge",
    "call-missed": "call_missed",
    "call-received": "call_received",
    "call-split": "call_split",
    "camera": "camera",
    "camera-burst": "burst_mode",
    "camera-enhance": "camera_enhance",
    "camera-enhance-outline": "camera_enhance",
    "camera-front": "camera_front",
    "camera-front-variant": "camera_front",
    "camera-outline": "camera",
    "camera-rear": "camera_rear",
    "camera-rear-variant": "camera_rear",
    "camera-switch": "switch_camera",
    "camera-switch-outline": "switch_camera",
    "cancel": "cancel",
    "candelabra": "candle",
    "candle": "candle",
    "cannabis": "cannabis",
    "car": "directions_car",
    "car-key": "car_rental",
    "car-outline": "directions_car",
    "car-wash": "local_car_wash",
    "car-wrench": "car_repair",
    "caravan": "camping",
    "card-account-details": "id_card",
    "card-account-details-outline": "id_card",
    "card-account-mail": "contact_mail",
    "card-account-mail-outline": "contact_mail",
    "card-account-phone": "contact_phone",
    "card-account-phone-outline": "contact_phone",
    "card-search": "pageview",
    "card-search-outline": "pageview",
    "cards": "cards",
    "cards-outline": "cards",
    "cards-variant": "cards",
    "cart": "trolley",
    "cart-off": "remove_shopping_cart",
    "cart-outline": "trolley",
    "cart-plus": "add_shopping_cart",
    "cart-variant": "trolley",
    "cash": "money",
    "cash-multiple": "money",
    "cast": "cast",
    "cast-connected": "cast_connected",
    "cast-variant": "airplay",
    "castle": "castle",
    "cellphone": "stay_primary_portrait",
    "cellphone-cog": "phonelink_setup",
    "cellphone-link": "devices",
    "cellphone-link-off": "phonelink_off",
    "cellphone-lock": "phonelink_lock",
    "cellphone-off": "mobile_off",
    "cellphone-remove": "phonelink_erase",
    "cellphone-settings": "settings_cell",
    "cellphone-sound": "phonelink_ring",
    "chair-school": "desk",
    "chart-bubble": "bubble_chart",
    "chart-donut": "data_usage",
    "chart-donut-variant": "data_usage",
    "chart-gantt": "timeline",
    "chart-line-variant": "show_chart",
    "chat": "chat",
    "chat-outline": "chat",
    "check": "check",
    "check-all": "done_all",
    "check-circle": "check_circle",
    "check-circle-outline": "check_circle",
    "check-decagram": "verified",
    "check-decagram-outline": "approval",
    "check-outline": "check",
    "checkbook": "checkbook",
    "checkbox-blank-outline": "check_box_outline_blank",
    "checkbox-marked": "check_box",
    "checkbox-marked-outline": "check_box",
    "chef-hat": "chef_hat",
    "chess-bishop": "chess_bishop",
    "chess-king": "chess_king",
    "chess-knight": "chess_knight",
    "chess-pawn": "chess_pawn",
    "chess-queen": "chess_queen",
    "chess-rook": "chess_rook",
    "chevron-down": "expand_more",
    "chevron-left": "chevron_left",
    "chevron-right": "chevron_right",
    "chevron-up": "expand_less",
    "church": "church",
    "church-outline": "church",
    "circle": "circle",
    "circle-multiple-outline": "toll",
    "circle-outline": "circle",
    "city": "location_city",
    "city-variant": "location_city",
    "city-variant-outline": "location_city",
    "clipboard-account": "assignment_ind",
    "clipboard-account-outline": "assignment_ind",
    "clipboard-alert": "assignment_late",
    "clipboard-alert-outline": "assignment_late",
    "clipboard-arrow-down": "assignment_returned",
    "clipboard-arrow-down-outline": "assignment_returned",
    "clipboard-arrow-left": "assignment_return",
    "clipboard-arrow-left-outline": "assignment_return",
    "clipboard-check": "assignment_turned_in",
    "clipboard-check-outline": "assignment_turned_in",
    "clipboard-text": "assignment",
    "clipboard-text-outline": "assignment",
    "clock-outline": "schedule",
    "close": "close",
    "close-octagon": "dangerous",
    "close-octagon-outline": "dangerous",
    "close-outline": "close",
    "closed-caption": "closed_caption",
    "closed-caption-outline": "closed_caption",
    "cloud": "cloud",
    "cloud-alert": "cloud_alert",
    "cloud-alert-outline": "cloud_alert",
    "cloud-check-variant": "cloud_done",
    "cloud-circle": "cloud_circle",
    "cloud-circle-outline": "cloud_circle",
    "cloud-download": "cloud_download",
    "cloud-download-outline": "cloud_download",
    "cloud-lock": "cloud_lock",
    "cloud-lock-outline": "cloud_lock",
    "cloud-off": "cloud_off",
    "cloud-off-outline": "cloud_off",
    "cloud-outline": "cloud",
    "cloud-sync": "cloud_sync",
    "cloud-sync-outline": "cloud_sync",
    "cloud-upload": "cloud_upload",
    "cloud-upload-outline": "cloud_upload",
    "coat-rack": "hallway",
    "coffee": "coffee",
    "coffee-maker": "coffee_maker",
    "coffee-maker-outline": "coffee_maker",
    "coffee-outline": "coffee",
    "cog": "settings",
    "cog-box": "settings_applications",
    "cog-outline": "settings",
    "cogs": "settings",
    "collage": "auto_awesome_mosaic",
    "collapse-all": "collapse_all",
    "collapse-all-outline": "collapse_all",
    "comment": "comment",
    "comment-outline": "comment",
    "comment-quote": "feedback",
    "comment-quote-outline": "feedback",
    "compare": "compare",
    "compass": "explore",
    "compass-outline": "explore",
    "compost": "compost",
    "console": "terminal",
    "contacts": "contacts",
    "contacts-outline": "contacts",
    "content-copy": "content_copy",
    "content-cut": "content_cut",
    "content-paste": "content_paste",
    "contrast": "contrast",
    "contrast-circle": "contrast_circle",
    "controller": "gamepad",
    "cookie": "cookie",
    "cookie-off": "cookie_off",
    "cookie-off-outline": "cookie_off",
    "cookie-outline": "cookie",
    "copyright": "copyright",
    "counter": "score",
    "cradle": "crib",
    "cradle-outline": "crib",
    "creation": "auto_awesome",
    "creation-outline": "auto_awesome",
    "credit-card": "credit_card",
    "credit-card-clock": "credit_card_clock",
    "credit-card-clock-outline": "credit_card_clock",
    "credit-card-off": "credit_card_off",
    "credit-card-off-outline": "credit_card_off",
    "credit-card-outline": "credit_card",
    "crop": "crop",
    "crop-free": "crop_free",
    "crop-landscape": "crop_landscape",
    "crop-portrait": "crop_portrait",
    "crop-rotate": "crop_rotate",
    "crop-square": "crop_square",
    "crosshairs": "location_searching",
    "crosshairs-gps": "my_location",
    "crowd": "crowdsource",
    "crown": "crown",
    "crown-outline": "crown",
    "cube-scan": "view_in_ar",
    "cup-water": "local_drink",
    "currency-eur": "euro",
    "currency-rupee": "currency_rupee",
    "currency-usd": "attach_money",
    "currency-usd-off": "money_off",
    "curtains": "curtains",
    "curtains-closed": "curtains_closed",
    "database": "database",
    "database-off": "database_off",
    "database-off-outline": "database_off",
    "database-outline": "database",
    "database-search": "database_search",
    "database-search-outline": "database_search",
    "decimal-decrease": "decimal_decrease",
    "decimal-increase": "decimal_increase",
    "delete": "delete",
    "delete-forever": "delete_forever",
    "delete-forever-outline": "delete_forever",
    "delete-outline": "delete",
    "delete-restore": "restore_from_trash",
    "delete-sweep": "delete_sweep",
    "delete-sweep-outline": "delete_sweep",
    "delete-variant": "delete",
    "delta": "change_history",
    "desk": "desk",
    "deskphone": "deskphone",
    "details": "details",
    "developer-board": "developer_board",
    "devices": "devices",
    "dialpad": "dialpad",
    "diamond": "diamond",
    "diamond-outline": "diamond",
    "directions": "directions",
    "disc-alert": "disc_full",
    "dishwasher": "dishwasher",
    "dns": "dns",
    "dns-outline": "dns",
    "dolly": "trolley",
    "domain": "domain",
    "domino-mask": "domino_mask",
    "door-open": "door_open",
    "door-sliding": "door_sliding",
    "doorbell": "doorbell",
    "dots-horizontal": "more",
    "dots-horizontal-circle": "menu",
    "dots-horizontal-circle-outline": "menu",
    "dots-vertical": "more_vert",
    "dots-vertical-circle": "menu",
    "dots-vertical-circle-outline": "menu",
    "download": "download",
    "download-outline": "download",
    "draw": "draw",
    "draw-pen": "signature",
    "dresser": "dresser",
    "dresser-outline": "dresser",
    "drone": "drone",
    "dumbbell": "fitness_center",
    "earbuds": "earbuds",
    "earbuds-outline": "earbuds",
    "earth": "globe",
    "egg": "egg",
    "egg-outline": "egg",
    "eject": "eject",
    "eject-outline": "eject",
    "elevator": "elevator",
    "email": "local_post_office",
    "email-open": "drafts",
    "email-open-outline": "drafts",
    "email-outline": "local_post_office",
    "email-variant": "local_post_office",
    "emoticon": "emoticon",
    "emoticon-outline": "mood",
    "equal": "equal",
    "equalizer": "equalizer",
    "equalizer-outline": "equalizer",
    "escalator": "escalator",
    "ev-station": "ev_station",
    "exclamation": "exclamation",
    "exit-to-app": "exit_to_app",
    "expand-all": "expand_all",
    "expand-all-outline": "expand_all",
    "exponent": "power",
    "export": "output",
    "export-variant": "ios_share",
    "eye": "visibility",
    "eye-off": "hide",
    "eye-off-outline": "hide",
    "eye-outline": "visibility",
    "eyedropper-variant": "colorize",
    "face-agent": "support",
    "face-man-shimmer": "face_retouching_natural",
    "face-man-shimmer-outline": "face_retouching_natural",
    "face-recognition": "scan",
    "factory": "factory",
    "fast-forward": "fast_forward",
    "fast-forward-outline": "fast_forward",
    "faucet": "faucet",
    "faucet-variant": "faucet",
    "fax": "fax",
    "feature-search": "feature_search",
    "feature-search-outline": "box",
    "fence": "fence",
    "ferry": "directions_boat",
    "file": "draft",
    "file-account": "resume",
    "file-account-outline": "resume",
    "file-document-edit": "contract",
    "file-document-edit-outline": "contract",
    "file-export": "file_export",
    "file-export-outline": "file_export",
    "file-find": "find_in_page",
    "file-find-outline": "find_in_page",
    "file-multiple": "files",
    "file-multiple-outline": "files",
    "file-outline": "draft",
    "file-plus": "note_add",
    "file-plus-outline": "note_add",
    "file-restore": "restore_page",
    "file-restore-outline": "restore_page",
    "film": "camera_roll",
    "filmstrip": "theaters",
    "filter": "filter",
    "filter-outline": "filter",
    "filter-plus": "filter_plus",
    "filter-plus-outline": "filter_plus",
    "filter-variant": "filter_list",
    "finance": "finance",
    "find-replace": "find_replace",
    "fingerprint": "fingerprint",
    "fingerprint-off": "fingerprint_off",
    "fire": "whatshot",
    "fire-extinguisher": "fire_extinguisher",
    "fire-hydrant": "fire_hydrant",
    "fire-truck": "fire_truck",
    "fireplace": "fireplace",
    "flag": "flag",
    "flag-outline": "flag",
    "flag-variant": "flag",
    "flag-variant-outline": "flag",
    "flare": "flare",
    "flash": "flash_on",
    "flash-auto": "flash_auto",
    "flash-off": "flash_off",
    "flash-off-outline": "flash_off",
    "flash-outline": "flash_on",
    "flashlight-off": "flashlight_off",
    "flip-to-back": "flip_to_back",
    "flip-to-front": "flip_to_front",
    "floor-lamp": "floor_lamp",
    "floor-lamp-outline": "floor_lamp",
    "flower": "local_florist",
    "flower-outline": "local_florist",
    "flower-pollen": "allergy",
    "flower-pollen-outline": "allergy",
    "folder": "folder",
    "folder-account": "folder_shared",
    "folder-account-outline": "folder_shared",
    "folder-check": "folder_check",
    "folder-check-outline": "folder_check",
    "folder-eye": "folder_eye",
    "folder-eye-outline": "folder_eye",
    "folder-multiple-image": "perm_media",
    "folder-off": "folder_off",
    "folder-off-outline": "folder_off",
    "folder-open": "folder_open",
    "folder-open-outline": "folder_open",
    "folder-outline": "folder_open",
    "folder-plus": "create_new_folder",
    "folder-plus-outline": "create_new_folder",
    "folder-star": "folder_special",
    "folder-star-outline": "folder_special",
    "folder-zip": "folder_zip",
    "folder-zip-outline": "folder_zip",
    "forest": "forest",
    "forest-outline": "forest",
    "forklift": "forklift",
    "format-align-center": "format_align_center",
    "format-align-justify": "format_align_justify",
    "format-align-left": "format_align_left",
    "format-align-right": "format_align_right",
    "format-bold": "format_bold",
    "format-clear": "format_clear",
    "format-color-fill": "format_color_fill",
    "format-color-text": "format_color_text",
    "format-indent-decrease": "format_indent_decrease",
    "format-indent-increase": "format_indent_increase",
    "format-italic": "format_italic",
    "format-letter-spacing": "format_letter_spacing",
    "format-letter-spacing-variant": "format_letter_spacing",
    "format-line-spacing": "format_line_spacing",
    "format-list-bulleted": "format_list_bulleted",
    "format-list-numbered": "format_list_numbered",
    "format-list-numbered-rtl": "format_list_numbered_rtl",
    "format-overline": "format_overline",
    "format-paint": "format_paint",
    "format-paragraph": "format_paragraph",
    "format-pilcrow-arrow-left": "format_textdirection_r_to_l",
    "format-pilcrow-arrow-right": "format_textdirection_l_to_r",
    "format-rotate-90": "rotate_90_degrees_ccw",
    "format-size": "format_size",
    "format-strikethrough": "format_strikethrough",
    "format-strikethrough-variant": "strikethrough_s",
    "format-underline": "format_underlined",
    "forum": "forum",
    "forum-outline": "forum",
    "forward": "forward",
    "french-fries": "chips",
    "fridge": "kitchen",
    "fridge-outline": "kitchen",
    "fridge-variant": "kitchen",
    "fridge-variant-outline": "kitchen",
    "fullscreen": "fullscreen",
    "fullscreen-exit": "fullscreen_exit",
    "function": "function",
    "function-variant": "function",
    "gamepad": "gamepad",
    "gamepad-circle-down": "gamepad_circle_down",
    "gamepad-circle-left": "gamepad_circle_left",
    "gamepad-circle-right": "gamepad_circle_right",
    "gamepad-circle-up": "gamepad_circle_up",
    "gamepad-down": "gamepad_down",
    "gamepad-left": "gamepad_left",
    "gamepad-outline": "gamepad",
    "gamepad-right": "gamepad_right",
    "gamepad-up": "gamepad_up",
    "gamepad-variant": "gamepad",
    "gamepad-variant-outline": "gamepad",
    "garage": "garage",
    "garage-variant": "garage",
    "gas-burner": "energy",
    "gas-station": "local_gas_station",
    "gas-station-outline": "local_gas_station",
    "gate": "gate",
    "gauge": "swap_driving_apps_wheel",
    "gavel": "gavel",
    "gesture": "gesture",
    "gesture-tap-button": "call_to_action",
    "gift": "package",
    "gift-outline": "package",
    "glass-cocktail": "local_bar",
    "glass-mug": "local_bar",
    "glass-mug-variant": "local_bar",
    "golf": "golf_course",
    "gondola": "cable_car",
    "grain": "grain",
    "grass": "grass",
    "grid": "grid_on",
    "grid-off": "grid_off",
    "group": "group",
    "hail": "hail",
    "handshake": "handshake",
    "handshake-outline": "handshake",
    "hdr-off": "hdr_off",
    "head-cog": "psychology",
    "head-cog-outline": "psychology",
    "headphones": "headphones",
    "headset": "headset_mic",
    "headset-off": "headset_off",
    "heart": "favorite",
    "heart-broken": "heart_broken",
    "heart-broken-outline": "heart_broken",
    "heart-minus": "heart_minus",
    "heart-minus-outline": "heart_minus",
    "heart-outline": "favorite",
    "heart-plus": "heart_plus",
    "heart-plus-outline": "heart_plus",
    "heat-pump": "heat_pump",
    "heat-pump-outline": "heat_pump",
    "helicopter": "helicopter",
    "help": "help",
    "help-box-multiple": "quiz",
    "help-box-multiple-outline": "quiz",
    "hexagon": "hexagon",
    "hexagon-outline": "hexagon",
    "hexagram": "star",
    "hexagram-outline": "star",
    "high-definition": "hd",
    "high-definition-box": "hd",
    "hiking": "hiking",
    "history": "history",
    "home": "home",
    "home-outline": "home",
    "home-variant": "home",
    "home-variant-outline": "home",
    "hospital-box": "local_hospital",
    "hospital-box-outline": "local_hospital",
    "hot-tub": "hot_tub",
    "hub": "hub",
    "hub-outline": "hub",
    "human": "accessibility",
    "human-cane": "elderly",
    "human-female": "woman",
    "human-greeting-proximity": "connect_without_contact",
    "human-male": "man",
    "human-male-female": "wc",
    "human-pregnant": "pregnant_woman",
    "hvac": "hvac",
    "id-card": "id_card",
    "identifier": "key",
    "image": "image",
    "image-album": "photo_album",
    "image-broken-variant": "broken_image",
    "image-filter-black-white": "filter_b_and_w",
    "image-filter-hdr": "landscape",
    "image-filter-hdr-outline": "landscape",
    "image-frame": "hallway",
    "image-multiple": "photo_library",
    "image-multiple-outline": "photo_library",
    "image-outline": "image",
    "image-search": "image_search",
    "image-search-outline": "image_search",
    "import": "input",
    "inbox": "inbox",
    "inbox-arrow-down": "move_to_inbox",
    "inbox-arrow-down-outline": "move_to_inbox",
    "inbox-outline": "inbox",
    "information": "info",
    "information-outline": "info",
    "information-variant": "info",
    "invert-colors": "invert_colors",
    "invert-colors-off": "invert_colors_off",
    "iron": "iron",
    "iron-outline": "iron",
    "kayaking": "kayaking",
    "kettle": "kettle",
    "kettle-outline": "kettle",
    "key": "key",
    "key-outline": "key",
    "key-variant": "key",
    "keyboard": "keyboard",
    "keyboard-backspace": "keyboard_backspace",
    "keyboard-caps": "keyboard_capslock",
    "keyboard-close": "keyboard_hide",
    "keyboard-close-outline": "keyboard_hide",
    "keyboard-off": "keyboard_off",
    "keyboard-off-outline": "keyboard_off",
    "keyboard-outline": "keyboard",
    "keyboard-return": "keyboard_return",
    "keyboard-tab": "keyboard_tab",
    "keyboard-variant": "keyboard",
    "kitesurfing": "kitesurfing",
    "knob": "switch",
    "label": "label",
    "label-off": "label_off",
    "label-off-outline": "label_off",
    "label-outline": "label",
    "label-variant": "label",
    "label-variant-outline": "label",
    "lan": "lan",
    "landslide": "landslide",
    "landslide-outline": "landslide",
    "laptop": "computer",
    "laptop-account": "video_chat",
    "layers": "layers",
    "layers-off": "layers_clear",
    "layers-off-outline": "layers_clear",
    "layers-outline": "layers",
    "lectern": "podium",
    "library": "local_library",
    "library-outline": "local_library",
    "license": "license",
    "lifebuoy": "support",
    "lightbulb": "lightbulb",
    "lightbulb-outline": "lightbulb",
    "lightbulb-variant": "lightbulb",
    "lightbulb-variant-outline": "lightbulb",
    "lightning-bolt": "storm",
    "lightning-bolt-circle": "offline_bolt",
    "lightning-bolt-outline": "storm",
    "link": "link",
    "link-off": "link_off",
    "link-variant": "link",
    "liquid-spot": "water",
    "liquor": "liquor",
    "lock": "lock",
    "lock-clock": "lock_clock",
    "lock-open": "lock_open",
    "lock-open-outline": "lock_open",
    "lock-open-variant": "lock_open",
    "lock-open-variant-outline": "lock_open",
    "lock-outline": "lock",
    "lock-plus": "enhanced_encryption",
    "lock-plus-outline": "enhanced_encryption",
    "lock-reset": "lock_reset",
    "login": "login",
    "login-variant": "login",
    "logout": "logout",
    "logout-variant": "logout",
    "looks": "looks",
    "loupe": "loupe",
    "magnify": "search",
    "magnify-minus": "zoom_out",
    "magnify-minus-outline": "zoom_out",
    "magnify-plus": "zoom_in",
    "magnify-plus-outline": "zoom_in",
    "mail": "mail",
    "map": "map",
    "map-marker": "location_on",
    "map-marker-check": "where_to_vote",
    "map-marker-check-outline": "where_to_vote",
    "map-marker-circle": "explore_nearby",
    "map-marker-off": "location_off",
    "map-marker-off-outline": "location_off",
    "map-marker-outline": "location_on",
    "map-outline": "map",
    "map-search": "map_search",
    "map-search-outline": "map_search",
    "margin": "margin",
    "marker-check": "beenhere",
    "medication": "medication",
    "medication-outline": "medication",
    "memory": "memory",
    "menorah": "candle",
    "menu": "menu",
    "menu-down": "arrow_drop_down",
    "menu-down-outline": "arrow_drop_down",
    "menu-left": "arrow_left",
    "menu-left-outline": "arrow_left",
    "menu-open": "menu_open",
    "menu-right": "arrow_right",
    "menu-right-outline": "arrow_right",
    "menu-up": "arrow_drop_up",
    "menu-up-outline": "arrow_drop_up",
    "merge": "merge",
    "message": "chat_bubble",
    "message-alert": "feedback",
    "message-alert-outline": "feedback",
    "message-bulleted": "speaker_notes",
    "message-bulleted-off": "speaker_notes_off",
    "message-draw": "rate_review",
    "message-image": "mms",
    "message-image-outline": "mms",
    "message-outline": "chat_bubble",
    "message-processing": "sms",
    "message-processing-outline": "sms",
    "message-reply": "mode_comment",
    "message-reply-outline": "mode_comment",
    "message-reply-text": "comment",
    "message-reply-text-outline": "comment",
    "message-text": "chat",
    "message-text-outline": "chat",
    "message-video": "voice_chat",
    "microphone-message": "text_to_speech",
    "microphone-off": "mic_off",
    "microphone-settings": "settings_voice",
    "microwave": "microwave",
    "minus": "remove",
    "minus-box": "indeterminate_check_box",
    "minus-box-outline": "indeterminate_check_box",
    "minus-circle": "do_not_disturb_on",
    "minus-circle-off": "do_not_disturb_off",
    "minus-circle-off-outline": "do_not_disturb_off",
    "minus-circle-outline": "do_not_disturb_on",
    "monitor": "monitor",
    "monitor-account": "video_chat",
    "monitor-cellphone-star": "important_devices",
    "moped": "moped",
    "moped-outline": "moped",
    "more": "more",
    "mortar-pestle-plus": "local_pharmacy",
    "mosque": "mosque",
    "mosque-outline": "mosque",
    "motion-play": "motion_play",
    "motion-play-outline": "motion_play",
    "motorbike": "motorcycle",
    "mouse": "mouse",
    "mouse-outline": "mouse",
    "mouse-variant": "mouse",
    "movie": "movie",
    "movie-edit": "movie_edit",
    "movie-edit-outline": "movie_edit",
    "movie-off": "movie_off",
    "movie-off-outline": "movie_off",
    "movie-outline": "movie",
    "multimedia": "image",
    "music-box-multiple": "library_music",
    "music-box-multiple-outline": "library_music",
    "music-note": "music_note",
    "music-note-outline": "music_note",
    "music-note-plus": "music_note_add",
    "music-off": "music_off",
    "nature": "nature",
    "nature-outline": "nature",
    "nature-people": "nature_people",
    "nature-people-outline": "nature_people",
    "navigation": "navigation",
    "navigation-outline": "navigation",
    "navigation-variant": "navigation",
    "navigation-variant-outline": "navigation",
    "near-me": "near_me",
    "needle": "syringe",
    "new-box": "fiber_new",
    "newspaper": "newspaper",
    "newspaper-variant": "newspaper",
    "newspaper-variant-outline": "newspaper",
    "nfc-variant": "nfc",
    "note": "note",
    "note-multiple": "notes",
    "note-multiple-outline": "notes",
    "note-outline": "note",
    "note-plus": "note_add",
    "note-plus-outline": "note_add",
    "numeric": "numbers",
    "numeric-1-box": "looks_one",
    "numeric-1-box-multiple-outline": "filter_1",
    "numeric-1-box-outline": "looks_one",
    "numeric-2-box": "looks_two",
    "numeric-2-box-multiple-outline": "filter_2",
    "numeric-2-box-outline": "looks_two",
    "numeric-3-box": "looks_3",
    "numeric-3-box-multiple-outline": "filter_3",
    "numeric-3-box-outline": "looks_3",
    "numeric-4-box": "looks_4",
    "numeric-4-box-multiple-outline": "filter_4",
    "numeric-4-box-outline": "looks_4",
    "numeric-5-box": "looks_5",
    "numeric-5-box-multiple-outline": "filter_5",
    "numeric-5-box-outline": "looks_5",
    "numeric-6-box": "looks_6",
    "numeric-6-box-multiple-outline": "filter_6",
    "numeric-6-box-outline": "looks_6",
    "numeric-7-box-multiple-outline": "filter_7",
    "numeric-8-box-multiple-outline": "filter_8",
    "numeric-9-box-multiple-outline": "filter_9",
    "numeric-9-plus-box-multiple-outline": "filter_9_plus",
    "nutrition": "nutrition",
    "octagon": "stop",
    "octagon-outline": "stop",
    "opacity": "opacity",
    "open-in-app": "open_in_browser",
    "open-in-new": "open_in_new",
    "orbit": "orbit",
    "orbit-variant": "orbit",
    "overscan": "fullscreen",
    "owl": "owl",
    "package": "package",
    "package-down": "archive",
    "package-up": "unarchive",
    "package-variant": "package",
    "page-first": "first_page",
    "page-last": "last_page",
    "page-next": "read_more",
    "page-next-outline": "read_more",
    "palette": "palette",
    "palette-outline": "palette",
    "palette-swatch": "style",
    "palette-swatch-outline": "style",
    "palette-swatch-variant": "style",
    "panorama": "panorama",
    "panorama-horizontal": "panorama_horizontal",
    "panorama-horizontal-outline": "panorama_horizontal",
    "panorama-outline": "panorama",
    "panorama-variant": "panorama",
    "panorama-variant-outline": "panorama",
    "panorama-vertical": "panorama_vertical",
    "panorama-vertical-outline": "panorama_vertical",
    "panorama-wide-angle": "panorama_wide_angle",
    "panorama-wide-angle-outline": "panorama_wide_angle",
    "paperclip": "attach_file",
    "paragliding": "paragliding",
    "parking": "local_parking",
    "party-popper": "celebration",
    "passport": "passport",
    "pause": "pause",
    "pause-circle": "pause_circle",
    "pause-circle-outline": "pause_circle",
    "paw": "pets",
    "paw-outline": "pets",
    "pencil": "edit",
    "pencil-off": "edit_off",
    "pencil-off-outline": "edit_off",
    "pencil-outline": "edit",
    "pentagon": "pentagon",
    "pentagon-outline": "pentagon",
    "percent": "percent",
    "percent-outline": "percent",
    "phone": "call",
    "phone-bluetooth": "phone_bluetooth_speaker",
    "phone-bluetooth-outline": "phone_bluetooth_speaker",
    "phone-cancel": "phone_cancel",
    "phone-cancel-outline": "phone_cancel",
    "phone-forward": "phone_forwarded",
    "phone-forward-outline": "phone_forwarded",
    "phone-hangup": "call_end",
    "phone-hangup-outline": "call_end",
    "phone-in-talk": "phone_in_talk",
    "phone-in-talk-outline": "phone_in_talk",
    "phone-lock": "phone_locked",
    "phone-lock-outline": "phone_locked",
    "phone-missed": "phone_missed",
    "phone-missed-outline": "phone_missed",
    "phone-outline": "call",
    "phone-paused": "phone_paused",
    "phone-paused-outline": "phone_paused",
    "phone-plus": "add_call",
    "phone-plus-outline": "add_call",
    "phone-settings": "settings_phone",
    "phone-settings-outline": "settings_phone",
    "piano": "piano",
    "piano-off": "piano_off",
    "pill": "pill",
    "pill-multiple": "medication",
    "pill-off": "pill_off",
    "pin": "pin",
    "pin-off": "keep_off",
    "pin-off-outline": "keep_off",
    "pin-outline": "pin",
    "pine-tree": "forest",
    "pine-tree-variant": "forest",
    "pine-tree-variant-outline": "forest",
    "pinwheel": "toys",
    "pinwheel-outline": "toys",
    "pizza": "local_pizza",
    "plane-car": "airport_shuttle",
    "plane-train": "airport_shuttle",
    "play": "play_arrow",
    "play-box-outline": "slideshow",
    "play-circle": "play_circle",
    "play-circle-outline": "play_circle",
    "play-outline": "play_arrow",
    "play-pause": "play_pause",
    "playlist-check": "subscriptions",
    "playlist-music": "queue_music",
    "playlist-music-outline": "queue_music",
    "playlist-play": "playlist_play",
    "playlist-plus": "playlist_add",
    "playlist-remove": "playlist_remove",
    "plus": "add",
    "plus-box": "add_box",
    "plus-box-multiple": "library_add",
    "plus-box-multiple-outline": "library_add",
    "plus-box-outline": "add_box",
    "plus-circle": "add_circle",
    "plus-circle-multiple-outline": "control_point_duplicate",
    "plus-circle-outline": "add_circle",
    "plus-outline": "add",
    "podium": "podium",
    "point-of-sale": "point_of_sale",
    "poker-chip": "poker_chip",
    "poll": "bar_chart",
    "pool": "pool",
    "post": "post",
    "post-outline": "post",
    "power": "power",
    "power-off": "power_off",
    "power-plug": "power_plug",
    "power-plug-off": "power_plug_off",
    "power-plug-off-outline": "power_plug_off",
    "power-plug-outline": "power_plug",
    "power-settings": "settings_power",
    "priority-high": "priority_high",
    "priority-low": "low_priority",
    "propane-tank": "propane_tank",
    "propane-tank-outline": "propane_tank",
    "publish": "publish",
    "pulse": "vitals",
    "puzzle": "extension",
    "puzzle-outline": "extension",
    "quadcopter": "drone",
    "quality-high": "high_quality",
    "rabbit-variant": "cruelty_free",
    "radar": "radar",
    "radio": "radio",
    "radiobox-blank": "radio_button_unchecked",
    "radiobox-marked": "radio_button_checked",
    "raw-off": "raw_off",
    "receipt": "receipt",
    "receipt-outline": "receipt",
    "record": "fiber_manual_record",
    "rectangle": "rectangle",
    "rectangle-outline": "rectangle",
    "redo": "redo",
    "redo-variant": "redo",
    "refresh": "refresh",
    "regex": "regular_expression",
    "relative-scale": "image_aspect_ratio",
    "reminder": "reminder",
    "remote": "settings_remote",
    "repeat": "repeat",
    "repeat-once": "repeat_one",
    "repeat-variant": "repeat",
    "replay": "replay",
    "reply": "reply",
    "reply-all": "reply_all",
    "reply-all-outline": "reply_all",
    "reply-outline": "reply",
    "resize": "resize",
    "rewind": "fast_rewind",
    "rewind-outline": "fast_rewind",
    "rhombus": "diamond",
    "rhombus-outline": "diamond",
    "road": "road",
    "road-variant": "road",
    "robot": "robot",
    "robot-outline": "robot",
    "rocket": "rocket",
    "rocket-launch": "rocket_launch",
    "rocket-launch-outline": "rocket_launch",
    "rocket-outline": "rocket",
    "rodent": "mouse",
    "roller-shade": "window_open",
    "roller-shade-closed": "blinds_closed",
    "room-service": "room_service",
    "room-service-outline": "room_service",
    "rotate-3d-variant": "3d_rotation",
    "rotate-left": "rotate_left",
    "rotate-left-variant": "rotate_left",
    "rotate-right": "rotate_right",
    "rotate-right-variant": "rotate_right",
    "rounded-corner": "rounded_corner",
    "router": "router",
    "rowing": "rowing",
    "rss": "rss_feed",
    "ruler-square": "square",
    "run": "directions_run",
    "sail-boat": "sailing",
    "satellite": "satellite",
    "satellite-variant": "satellite",
    "scale": "scale",
    "scanner": "scanner",
    "scatter-plot": "scatter_plot",
    "scatter-plot-outline": "scatter_plot",
    "scent": "fragrance",
    "school": "school",
    "school-outline": "school",
    "scooter": "scooter",
    "scoreboard": "scoreboard",
    "scoreboard-outline": "scoreboard",
    "screen-rotation": "screen_rotation",
    "screen-rotation-lock": "screen_lock_rotation",
    "script": "script",
    "script-outline": "script",
    "sd": "sd",
    "seat": "event_seat",
    "seat-flat": "airline_seat_flat",
    "seat-flat-angled": "airline_seat_flat_angled",
    "seat-individual-suite": "airline_seat_individual_suite",
    "seat-legroom-extra": "airline_seat_legroom_extra",
    "seat-legroom-normal": "airline_seat_legroom_normal",
    "seat-legroom-reduced": "airline_seat_legroom_reduced",
    "seat-outline": "event_seat",
    "seat-recline-extra": "airline_seat_recline_extra",
    "seat-recline-normal": "airline_seat_recline_normal",
    "security": "security",
    "segment": "segment",
    "select": "select",
    "select-all": "select_all",
    "send": "send",
    "send-outline": "send",
    "send-variant": "send",
    "send-variant-outline": "send",
    "server": "storage",
    "server-outline": "storage",
    "shape": "category",
    "shape-outline": "category",
    "share": "share",
    "share-off": "share_off",
    "share-off-outline": "share_off",
    "share-outline": "share",
    "share-variant": "share",
    "share-variant-outline": "share",
    "shield": "shield",
    "shield-account": "shield_person",
    "shield-account-outline": "shield_person",
    "shield-account-variant": "shield_person",
    "shield-account-variant-outline": "shield_person",
    "shield-check": "verified_user",
    "shield-check-outline": "verified_user",
    "shield-lock": "shield_lock",
    "shield-lock-outline": "shield_lock",
    "shield-moon": "shield_moon",
    "shield-moon-outline": "shield_moon",
    "shield-outline": "shield",
    "shield-star": "badge",
    "shield-star-outline": "badge",
    "shopping": "local_mall",
    "shopping-outline": "local_mall",
    "shower": "shower",
    "shower-head": "bathroom",
    "shuffle": "shuffle",
    "shuffle-variant": "shuffle",
    "sign-language": "sign_language",
    "sign-language-outline": "sign_language",
    "signature": "signature",
    "silverware": "local_dining",
    "silverware-fork-knife": "restaurant",
    "silverware-variant": "local_dining",
    "sim": "sim_card",
    "sim-outline": "sim_card",
    "sitemap": "flowchart",
    "sitemap-outline": "flowchart",
    "skateboarding": "skateboarding",
    "ski-cross-country": "nordic_walking",
    "skip-next": "skip_next",
    "skip-next-outline": "skip_next",
    "skip-previous": "skip_previous",
    "skip-previous-outline": "skip_previous",
    "skull": "skull",
    "skull-outline": "skull",
    "skull-scan": "radiology",
    "skull-scan-outline": "radiology",
    "sledding": "sledding",
    "sleep": "sleep",
    "slot-machine": "casino",
    "slot-machine-outline": "casino",
    "smart-card-reader": "smart_card_reader",
    "smart-card-reader-outline": "smart_card_reader",
    "smoke-detector": "nest_protect",
    "smoke-detector-outline": "nest_protect",
    "smoke-detector-variant": "nest_protect",
    "smoking": "smoking_rooms",
    "smoking-off": "smoke_free",
    "snail": "snail",
    "snowflake": "snowflake",
    "snowflake-variant": "snowflake",
    "snowmobile": "snowmobile",
    "snowshoeing": "snowshoeing",
    "solar-power": "solar_power",
    "solar-power-variant": "solar_power",
    "solar-power-variant-outline": "solar_power",
    "sort": "sort",
    "sort-alphabetical-variant": "sort_by_alpha",
    "sort-variant": "sort",
    "soundbar": "soundbar",
    "spa": "spa",
    "spa-outline": "spa",
    "speaker": "speaker",
    "speaker-message": "text_to_speech",
    "spellcheck": "spellcheck",
    "spray-bottle": "cleaning",
    "sprinkler": "sprinkler",
    "sprinkler-variant": "sprinkler",
    "square": "square",
    "square-circle": "square_circle",
    "square-circle-outline": "square_circle",
    "square-outline": "square",
    "stadium": "stadium",
    "stadium-outline": "stadium",
    "stadium-variant": "stadium",
    "stairs": "stairs",
    "star": "star",
    "star-circle": "stars",
    "star-circle-outline": "stars",
    "star-half": "star_half",
    "star-outline": "star",
    "steering": "search_hands_free",
    "stethoscope": "stethoscope",
    "sticker": "sticker",
    "sticker-outline": "sticker",
    "stop": "stop",
    "stop-circle": "stop_circle",
    "stop-circle-outline": "stop_circle",
    "storage-tank": "propane_tank",
    "storage-tank-outline": "propane_tank",
    "store": "store",
    "store-24-hour": "local_convenience_store",
    "store-outline": "store",
    "storefront": "storefront",
    "storefront-outline": "storefront",
    "stove": "oven",
    "strategy": "strategy",
    "subdirectory-arrow-left": "subdirectory_arrow_left",
    "subdirectory-arrow-right": "subdirectory_arrow_right",
    "subtitles": "subtitles",
    "subtitles-outline": "subtitles",
    "subway": "subway",
    "subway-variant": "directions_subway",
    "surfing": "surfing",
    "surround-sound": "surround_sound",
    "swap-horizontal": "switch",
    "swap-horizontal-circle": "swap_horizontal_circle",
    "swap-horizontal-circle-outline": "swap_horizontal_circle",
    "swap-horizontal-variant": "switch",
    "swap-vertical-circle": "swap_vertical_circle",
    "swap-vertical-circle-outline": "swap_vertical_circle",
    "swap-vertical-variant": "swap_calls",
    "switch": "switch",
    "synagogue": "synagogue",
    "synagogue-outline": "synagogue",
    "sync": "sync",
    "sync-alert": "sync_problem",
    "sync-off": "sync_disabled",
    "tab": "tab",
    "tab-search": "tab_search",
    "tab-unselected": "tab_unselected",
    "table": "table",
    "table-chair": "restaurant",
    "table-edit": "table_edit",
    "table-eye": "table_eye",
    "table-furniture": "kitchen",
    "table-large": "table_large",
    "table-of-contents": "toc",
    "tablet": "tablet",
    "tag": "tag",
    "tag-heart": "loyalty",
    "tag-heart-outline": "loyalty",
    "tag-outline": "tag",
    "tape-measure": "measuring_tape",
    "target": "target",
    "target-variant": "target",
    "taxi": "local_taxi",
    "television": "tv",
    "television-box": "tv_guide",
    "television-off": "tv_off",
    "temple-buddhist": "temple_buddhist",
    "temple-buddhist-outline": "temple_buddhist",
    "temple-hindu": "temple_hindu",
    "temple-hindu-outline": "temple_hindu",
    "tent": "camping",
    "text": "notes",
    "texture": "texture",
    "thermometer": "thermometer",
    "thermometer-alert": "thermometer_alert",
    "thermometer-minus": "thermometer_minus",
    "thermometer-plus": "thermometer_add",
    "thermometer-water": "dew_point",
    "thermostat": "thermostat",
    "thermostat-auto": "thermostat_auto",
    "thought-bubble": "comic_bubble",
    "thought-bubble-outline": "comic_bubble",
    "thumb-down": "thumb_down",
    "thumb-down-outline": "thumb_down",
    "thumb-up": "thumb_up",
    "thumb-up-outline": "thumb_up",
    "thumbs-up-down": "thumbs_up_down",
    "thumbs-up-down-outline": "thumbs_up_down",
    "ticket": "local_activity",
    "ticket-confirmation": "confirmation_number",
    "ticket-confirmation-outline": "confirmation_number",
    "ticket-outline": "local_activity",
    "timelapse": "timelapse",
    "timeline": "timeline",
    "timeline-outline": "timeline",
    "timer": "timer",
    "timer-10": "timer_10",
    "timer-3": "timer_3",
    "timer-off": "timer_off",
    "timer-off-outline": "timer_off",
    "timer-outline": "timer",
    "timer-pause": "timer_pause",
    "timer-pause-outline": "timer_pause",
    "timer-play": "timer_play",
    "timer-play-outline": "timer_play",
    "timer-sand": "hourglass",
    "timer-sand-empty": "hourglass_empty",
    "timer-sand-full": "hourglass_full",
    "toilet": "bathroom",
    "toolbox-outline": "service_toolbox",
    "tooltip": "tooltip",
    "tooltip-outline": "tooltip",
    "tow-truck": "auto_towing",
    "town-hall": "school",
    "toy-brick": "extension",
    "toy-brick-marker": "extension",
    "toy-brick-marker-outline": "extension",
    "toy-brick-minus": "extension",
    "toy-brick-minus-outline": "extension",
    "toy-brick-outline": "extension",
    "toy-brick-plus": "extension",
    "toy-brick-plus-outline": "extension",
    "toy-brick-remove": "extension",
    "toy-brick-remove-outline": "extension",
    "toy-brick-search": "extension",
    "toy-brick-search-outline": "extension",
    "tractor-variant": "agriculture",
    "train": "train",
    "train-car": "commute",
    "train-variant": "train",
    "tram": "tram",
    "transcribe": "transcribe",
    "transit-transfer": "transfer_within_a_station",
    "transition": "animation",
    "transition-masked": "masked_transitions",
    "translate": "translate",
    "translate-variant": "translate",
    "transmission-tower": "energy",
    "transmission-tower-off": "grid_off",
    "trash-can": "delete",
    "trash-can-outline": "delete",
    "tray": "inbox",
    "tray-alert": "inbox",
    "tray-full": "inbox",
    "tray-minus": "inbox",
    "tray-plus": "inbox",
    "tray-remove": "inbox",
    "trending-down": "trending_down",
    "trending-neutral": "trending_flat",
    "trending-up": "trending_up",
    "trophy": "trophy",
    "trophy-outline": "trophy",
    "trophy-variant": "trophy",
    "trophy-variant-outline": "trophy",
    "truck": "local_shipping",
    "truck-outline": "local_shipping",
    "tsunami": "tsunami",
    "tune": "tune",
    "tune-variant": "settings",
    "tune-vertical": "instant_mix",
    "tune-vertical-variant": "instant_mix",
    "umbrella": "umbrella",
    "umbrella-outline": "umbrella",
    "undo": "undo",
    "undo-variant": "undo",
    "ungroup": "ungroup",
    "update": "update",
    "upload": "upload",
    "upload-outline": "upload",
    "usb": "usb",
    "vacuum": "vacuum",
    "vacuum-outline": "vacuum",
    "valve": "valve",
    "vibrate": "vibration",
    "video": "videocam",
    "video-4k-box": "4k",
    "video-input-antenna": "settings_input_antenna",
    "video-input-component": "settings_input_component",
    "video-input-hdmi": "settings_input_hdmi",
    "video-input-svideo": "settings_input_svideo",
    "video-off": "videocam_off",
    "video-off-outline": "videocam_off",
    "video-outline": "videocam",
    "video-plus": "video_call",
    "video-plus-outline": "video_call",
    "video-switch": "switch_video",
    "video-switch-outline": "switch_video",
    "view-agenda": "view_agenda",
    "view-agenda-outline": "view_agenda",
    "view-array": "view_array",
    "view-array-outline": "view_array",
    "view-carousel": "view_carousel",
    "view-carousel-outline": "view_carousel",
    "view-column": "view_column",
    "view-column-outline": "view_column",
    "view-comfy": "view_comfy",
    "view-comfy-outline": "view_comfy",
    "view-compact": "view_compact",
    "view-compact-outline": "view_compact",
    "view-day": "view_day",
    "view-day-outline": "view_day",
    "view-headline": "view_headline",
    "view-list": "view_list",
    "view-list-outline": "view_list",
    "view-module": "view_module",
    "view-module-outline": "view_module",
    "view-quilt": "view_quilt",
    "view-quilt-outline": "view_quilt",
    "view-stream": "view_stream",
    "view-stream-outline": "view_stream",
    "view-week": "view_week",
    "view-week-outline": "view_week",
    "voicemail": "voicemail",
    "volcano": "volcano",
    "volcano-outline": "volcano",
    "volume-high": "speaker",
    "volume-low": "speaker",
    "volume-medium": "speaker",
    "volume-mute": "volume_mute",
    "volume-off": "volume_off",
    "vote": "how_to_vote",
    "vote-outline": "how_to_vote",
    "walk": "directions_walk",
    "wallet": "wallet",
    "wallet-giftcard": "redeem",
    "wallet-membership": "card_membership",
    "wallet-outline": "wallet",
    "wallet-travel": "card_travel",
    "wallpaper": "wallpaper",
    "warehouse": "warehouse",
    "washing-machine": "local_laundry_service",
    "watch": "watch",
    "watch-variant": "watch",
    "water": "water",
    "water-boiler": "water_heater",
    "water-off": "format_color_reset",
    "water-off-outline": "format_color_reset",
    "water-outline": "water",
    "water-pump": "water_pump",
    "water-thermometer": "dew_point",
    "water-thermometer-outline": "dew_point",
    "watermark": "branding_watermark",
    "wave": "water",
    "waves": "waves",
    "weather-hail": "weather_hail",
    "weather-hurricane": "cyclone",
    "weather-hurricane-outline": "cyclone",
    "weather-snowy": "weather_snowy",
    "web": "web",
    "webhook": "webhook",
    "weight": "weight",
    "weight-lifter": "fitness_center",
    "wheelchair": "accessible",
    "wheelchair-accessibility": "accessible",
    "white-balance-auto": "wb_auto",
    "white-balance-incandescent": "wb_incandescent",
    "white-balance-iridescent": "wb_iridescent",
    "white-balance-sunny": "wb_sunny",
    "widgets": "widgets",
    "widgets-outline": "widgets",
    "wifi": "wifi",
    "wifi-lock": "wifi_lock",
    "wifi-off": "wifi_off",
    "wind-power": "wind_power",
    "wind-power-outline": "wind_power",
    "wind-turbine": "wind_power",
    "window-close": "cancel",
    "window-closed": "window_closed",
    "window-closed-variant": "window_closed",
    "window-open": "window_open",
    "window-open-variant": "window_open",
    "wrench": "build",
    "wrench-outline": "build",
    "xml": "code"
  };

  // ../../packages/contracts/src/mdi-icons.ts
  var mdiCuratedIcons = {
    // Same name, different drawing: Material's `power` is a plug, its `camera` an aperture.
    "power": "power_settings_new",
    "power-standby": "power_settings_new",
    "power-socket": "outlet",
    "power-socket-au": "outlet",
    "power-socket-de": "outlet",
    "power-socket-eu": "outlet",
    "power-socket-fr": "outlet",
    "power-socket-it": "outlet",
    "power-socket-uk": "outlet",
    "power-socket-us": "outlet",
    "camera": "photo_camera",
    "gauge": "speed",
    "volume-high": "volume_up",
    "volume-medium": "volume_down",
    "volume-low": "volume_mute",
    "volume-off": "volume_off",
    "gesture-tap-button": "touch_app",
    // Climate and air.
    "fan": "mode_fan",
    "fan-auto": "mode_fan",
    "fan-off": "mode_fan_off",
    "fan-speed-1": "mode_fan",
    "fan-speed-2": "mode_fan",
    "fan-speed-3": "mode_fan",
    "leaf": "eco",
    "water-percent": "humidity_percentage",
    "humidifier": "humidity_high",
    "dehumidifier": "humidity_low",
    "radiator": "heat",
    "heat-wave": "heat",
    "sun-thermometer": "device_thermostat",
    "home-thermometer": "device_thermostat",
    "home-thermometer-outline": "device_thermostat",
    "thermometer-lines": "device_thermostat",
    "molecule-co2": "co2",
    "water-heater": "water_heater",
    // Lights and switches.
    "ceiling-light": "light",
    "ceiling-light-outline": "light",
    "chandelier": "light",
    "track-light": "light",
    "outdoor-lamp": "light",
    "lamp": "table_lamp",
    "desk-lamp": "table_lamp",
    "wall-sconce": "wall_lamp",
    "lightbulb-group": "light_group",
    "lightbulb-group-outline": "light_group",
    "string-lights": "light_group",
    "led-strip": "wb_iridescent",
    "led-strip-variant": "wb_iridescent",
    "spotlight-beam": "highlight",
    "light-switch": "switch",
    "toggle-switch": "toggle_on",
    "toggle-switch-outline": "toggle_on",
    "toggle-switch-variant": "toggle_on",
    "toggle-switch-off": "toggle_off",
    "toggle-switch-off-outline": "toggle_off",
    "toggle-switch-variant-off": "toggle_off",
    // Covers, doors and security. MDI's `blinds` is closed; Material's `blinds` is open.
    "blinds": "blinds_closed",
    "blinds-open": "blinds",
    "roller-shade": "roller_shades",
    "roller-shade-closed": "roller_shades_closed",
    "window-shutter": "roller_shades_closed",
    "window-shutter-open": "roller_shades",
    "door": "door_front",
    "door-closed": "door_front",
    "garage-open": "garage_door",
    "motion-sensor": "motion_sensor_active",
    "motion-sensor-off": "motion_sensor_idle",
    "shield-home": "security",
    "shield-home-outline": "security",
    "alarm-light": "e911_emergency",
    "alarm-light-outline": "e911_emergency",
    "cctv": "videocam",
    // Weather and sun.
    "weather-sunny": "sunny",
    "weather-night": "bedtime",
    "weather-cloudy": "cloud",
    "weather-partly-cloudy": "partly_cloudy_day",
    "weather-night-partly-cloudy": "partly_cloudy_night",
    "weather-rainy": "rainy",
    "weather-pouring": "rainy_heavy",
    "weather-snowy": "weather_snowy",
    "weather-lightning": "thunderstorm",
    "weather-lightning-rainy": "thunderstorm",
    "weather-fog": "foggy",
    "weather-windy": "air",
    "weather-hail": "weather_hail",
    "weather-sunset": "wb_twilight",
    "weather-sunset-down": "wb_twilight",
    "weather-sunset-up": "wb_twilight_2",
    "sun": "sunny",
    // Around the house.
    "sofa": "weekend",
    "sofa-outline": "weekend",
    "clock": "schedule",
    "clock-outline": "schedule",
    "robot-vacuum": "vacuum",
    "robot-vacuum-variant": "vacuum",
    "car-electric": "electric_car",
    "printer": "print",
    "router-wireless": "router",
    "desktop-classic": "computer",
    "music": "music_note",
    "pot-steam": "cooking",
    "toaster-oven": "oven",
    "tumble-dryer": "local_laundry_service",
    "power-sleep": "bedtime",
    "home-assistant": "home",
    "home-account": "home",
    "script-text": "description",
    "script-text-outline": "description",
    "tree": "park",
    "dog": "pets",
    "cat": "pets",
    "scale-bathroom": "monitor_weight",
    "tune-vertical": "tune",
    "lightning-bolt": "bolt"
  };
  function materialForMdi(icon) {
    if (typeof icon !== "string" || icon.length > 128) return void 0;
    const name = icon.startsWith("mdi:") ? icon.slice(4) : icon.includes(":") ? void 0 : icon;
    if (!name) return void 0;
    return Object.hasOwn(mdiCuratedIcons, name) ? mdiCuratedIcons[name] : Object.hasOwn(mdiIconTable, name) ? mdiIconTable[name] : void 0;
  }

  // src/covers.ts
  var coverPosition2 = "cover.position.v1";
  var featureOpen = 1;
  var featureClose = 2;
  var featurePosition = 4;
  var featureStop = 8;
  var coverDeviceClasses = /* @__PURE__ */ new Set(["awning", "blind", "curtain", "damper", "door", "garage", "gate", "shade", "shutter", "window"]);
  var states = /* @__PURE__ */ new Set(["open", "closed", "opening", "closing"]);
  var features2 = (value) => {
    const bits = value.attributes.supported_features;
    return typeof bits === "number" && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0;
  };
  function coverSupports(value) {
    const bits = features2(value);
    return { open: !!(bits & featureOpen), close: !!(bits & featureClose), stop: !!(bits & featureStop), position: !!(bits & featurePosition) };
  }
  function coverActs(value) {
    return Object.values(coverSupports(value)).some(Boolean);
  }
  function position(value) {
    const raw = value.attributes.current_position;
    const number = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
    return typeof number === "number" && Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : null;
  }
  function coverReport(value) {
    if (!states.has(value.state)) return null;
    const deviceClass = typeof value.attributes.device_class === "string" && coverDeviceClasses.has(value.attributes.device_class) ? value.attributes.device_class : null;
    const changed2 = value.last_changed ? Date.parse(value.last_changed) : NaN;
    return {
      state: value.state,
      position: position(value),
      since: Number.isFinite(changed2) ? new Date(changed2).toISOString() : null,
      deviceClass,
      supports: coverSupports(value)
    };
  }
  function coverService(action, args, value) {
    const supports = coverSupports(value);
    const keys = Object.keys(args);
    if (action === "setPosition") {
      const target = keys.length === 1 ? args.position : void 0;
      return supports.position && typeof target === "number" && Number.isInteger(target) && target >= 0 && target <= 100 ? { domain: "cover", service: "set_cover_position", service_data: { position: target } } : void 0;
    }
    if (keys.length !== 0) return void 0;
    if (action === "open" && supports.open) return { domain: "cover", service: "open_cover" };
    if (action === "close" && supports.close) return { domain: "cover", service: "close_cover" };
    if (action === "stop" && supports.stop) return { domain: "cover", service: "stop_cover" };
    return void 0;
  }

  // src/fans.ts
  var fanControl = "fan.control.v1";
  var fanFeatures = { speed: 1, oscillate: 2, direction: 4, preset: 8 };
  var maximumFanPresets = 16;
  var directions = ["forward", "reverse"];
  var features3 = (value) => {
    const bits = value.attributes.supported_features;
    return typeof bits === "number" && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0;
  };
  var has = (value, feature) => (features3(value) & fanFeatures[feature]) !== 0;
  function fanPresets(value) {
    const listed2 = Array.isArray(value.attributes.preset_modes) ? value.attributes.preset_modes : [];
    const presets = [];
    for (const item of listed2) {
      if (typeof item !== "string" || !item.trim() || item.length > 64 || /[\p{Cc}\p{Cs}]/u.test(item) || presets.includes(item)) continue;
      presets.push(item);
      if (presets.length === maximumFanPresets) break;
    }
    return presets;
  }
  function fanSpeedStep(value) {
    const step = value.attributes.percentage_step;
    return typeof step === "number" && Number.isFinite(step) && step >= 1 && step <= 100 ? Math.round(step * 100) / 100 : 1;
  }
  var speedStep = fanSpeedStep;
  function fanSupports(value) {
    return {
      speed: has(value, "speed"),
      preset: has(value, "preset") && fanPresets(value).length > 0,
      oscillate: has(value, "oscillate"),
      direction: has(value, "direction")
    };
  }
  function fanControlReport(value) {
    if (value.state !== "on" && value.state !== "off") return null;
    const isOn = value.state === "on";
    const supports = fanSupports(value);
    const { attributes } = value;
    const percentage = typeof attributes.percentage === "number" && Number.isFinite(attributes.percentage) ? Math.max(0, Math.min(100, Math.round(attributes.percentage))) : null;
    const presets = supports.preset ? fanPresets(value) : [];
    const preset = typeof attributes.preset_mode === "string" && presets.includes(attributes.preset_mode) ? attributes.preset_mode : null;
    return {
      isOn,
      speed: !isOn ? 0 : !supports.speed ? 100 : percentage,
      speedStep: speedStep(value),
      preset: isOn ? preset : null,
      presets,
      oscillating: supports.oscillate && typeof attributes.oscillating === "boolean" ? attributes.oscillating : null,
      direction: supports.direction && directions.includes(attributes.direction) ? attributes.direction : null,
      directions: supports.direction ? [...directions] : [],
      supports
    };
  }
  var only2 = (args, key) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : void 0;
  function fanControlService(action, args, value) {
    const supports = fanSupports(value);
    if (action === "setPower") {
      const isOn = only2(args, "isOn");
      return typeof isOn === "boolean" ? { domain: "fan", service: isOn ? "turn_on" : "turn_off" } : void 0;
    }
    if (action === "setSpeed") {
      const speed = only2(args, "speed");
      if (typeof speed !== "number" || !Number.isInteger(speed) || speed < 0 || speed > 100) return void 0;
      if (speed === 0) return { domain: "fan", service: "turn_off" };
      return supports.speed ? { domain: "fan", service: "set_percentage", service_data: { percentage: speed } } : { domain: "fan", service: "turn_on" };
    }
    if (action === "setPreset") {
      const preset = only2(args, "preset");
      return supports.preset && typeof preset === "string" && fanPresets(value).includes(preset) ? { domain: "fan", service: "set_preset_mode", service_data: { preset_mode: preset } } : void 0;
    }
    if (action === "setOscillating") {
      const oscillating = only2(args, "oscillating");
      return supports.oscillate && typeof oscillating === "boolean" ? { domain: "fan", service: "oscillate", service_data: { oscillating } } : void 0;
    }
    if (action === "setDirection") {
      const direction = only2(args, "direction");
      return supports.direction && directions.includes(direction) ? { domain: "fan", service: "set_direction", service_data: { direction } } : void 0;
    }
    return void 0;
  }

  // src/history.ts
  var historySample = "history.sample.v1";
  var historyEnvelope = "history.envelope.v1";
  var historyDelta = "history.delta.v1";
  var historyState = "history.state.v1";
  var kindOf = { [historySample]: "sample", [historyEnvelope]: "envelope", [historyDelta]: "delta", [historyState]: "state" };
  var onOffDomains = ["cover", "switch", "light", "fan", "input_boolean"];
  var numeric = (state) => state.trim() !== "" && Number.isFinite(Number(state));
  function historyCapabilitiesOf(entity, own) {
    if (entity.entity_id.startsWith("binary_sensor.")) return [historyState];
    if (own.length && onOffDomains.some((domain) => entity.entity_id.startsWith(domain + "."))) return [historyState];
    if (!own.includes("sensor.number.v1")) return [];
    const meter = entity.attributes.state_class === "total" || entity.attributes.state_class === "total_increasing";
    return [historySample, historyEnvelope, ...meter ? [historyDelta] : []];
  }
  var minuteMs = 6e4;
  var resolutionMs = { raw: 0, minute: 5 * minuteMs, hour: 60 * minuteMs, day: 24 * 60 * minuteMs };
  var iso = (time2) => new Date(time2).toISOString().replace(".000Z", "Z");
  var historyRow = (row, windowStart) => ({ at: Math.max(windowStart, Math.round((row.lu ?? row.lc ?? 0) * 1e3)), state: row.s });
  function samplesFrom(rows, window, observed, maxItems) {
    const inside = rows.filter((row) => row.at >= window.start && row.at < window.end && row.at <= observed).map((row) => ({ at: row.at, value: numeric(row.state) ? Number(row.state) : null }));
    if (inside.length <= maxItems) return inside.map((item) => ({ at: iso(item.at), value: item.value }));
    const slot = (window.end - window.start) / maxItems;
    const kept2 = /* @__PURE__ */ new Map();
    for (const item of inside) kept2.set(Math.min(maxItems - 1, Math.floor((item.at - window.start) / slot)), item);
    return [...kept2.values()].map((item) => ({ at: iso(item.at), value: item.value }));
  }
  function envelopeFrom(rows, window, observed, bucketMs) {
    const buckets = /* @__PURE__ */ new Map();
    for (const row of rows) {
      if (row.at < window.start || row.at >= window.end || row.at > observed || !numeric(row.state)) continue;
      const index = Math.floor((row.at - window.start) / bucketMs);
      const point = { at: iso(row.at), value: Number(row.state) };
      const bucket = buckets.get(index);
      if (!bucket) {
        const start = window.start + index * bucketMs;
        buckets.set(index, { start: iso(start), end: iso(Math.min(start + bucketMs, window.end)), first: point, last: point, min: point, max: point, count: 1 });
        continue;
      }
      bucket.last = point;
      if (point.value < bucket.min.value) bucket.min = point;
      if (point.value > bucket.max.value) bucket.max = point;
      bucket.count++;
    }
    return [...buckets.entries()].sort(([left], [right]) => left - right).map(([, bucket]) => bucket);
  }
  function intervalsFrom(rows, window, observed) {
    const stateOf = (value) => value === "on" || value === "open" || value === "opening" || value === "closing" ? "open" : value === "off" || value === "closed" ? "closed" : "unknown";
    const changes = [];
    for (const row of rows.filter((item) => item.at < Math.min(window.end, observed)).sort((a, b) => a.at - b.at)) {
      const state = stateOf(row.state);
      if (changes.at(-1)?.state !== state) changes.push({ at: row.at, state });
    }
    return changes.map((change, index) => ({
      start: iso(change.at),
      end: index + 1 < changes.length ? iso(changes[index + 1].at) : null,
      state: change.state,
      carryIn: index === 0 && change.at <= window.start
    }));
  }
  function deltasFrom(rows, window, observed) {
    const toMs = (value) => value < 1e11 ? value * 1e3 : value;
    return rows.map((row) => ({ start: toMs(row.start), end: Math.min(toMs(row.end), window.end), delta: row.change ?? null })).filter((row) => row.start >= window.start && row.start < observed && row.end > row.start).map((row, index, all) => ({ start: iso(row.start), end: iso(row.end), delta: row.delta, partial: index === all.length - 1 && row.end > observed, reset: false }));
  }
  function bucketWidth(window, resolution, maxItems) {
    const least = resolutionMs[resolution];
    return Math.max(least, Math.ceil((window.end - window.start) / maxItems / least) * least);
  }

  // src/lights.ts
  var lightControl = "light.control.v1";
  var lightWarmth = "light.warmth.v1";
  var maximumEffects = 16;
  var kelvinFloor = 1e3;
  var kelvinCeiling = 12e3;
  var featureEffect = 4;
  var finite2 = (value) => {
    const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    return typeof number === "number" && Number.isFinite(number) ? number : void 0;
  };
  var kelvin = (value) => {
    const number = finite2(value);
    return number === void 0 ? void 0 : Math.max(kelvinFloor, Math.min(kelvinCeiling, Math.round(number)));
  };
  var modes = (value) => Array.isArray(value.attributes.supported_color_modes) ? value.attributes.supported_color_modes.filter((mode) => typeof mode === "string") : [];
  var features4 = (value) => {
    const bits = value.attributes.supported_features;
    return typeof bits === "number" && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0;
  };
  function lightWarms(value) {
    return modes(value).includes("color_temp");
  }
  function lightEffects(value) {
    const listed2 = Array.isArray(value.attributes.effect_list) ? value.attributes.effect_list : [];
    const effects = [];
    for (const item of listed2) {
      if (typeof item !== "string" || !item.trim() || item.length > 64 || /[\p{Cc}\p{Cs}]/u.test(item) || effects.includes(item)) continue;
      effects.push(item);
      if (effects.length === maximumEffects) break;
    }
    return effects;
  }
  var takesEffects = (value) => (features4(value) & featureEffect) !== 0 && lightEffects(value).length > 0;
  function warmthRange(value) {
    if (!lightWarms(value)) return null;
    const min = kelvin(value.attributes.min_color_temp_kelvin) ?? 2e3;
    const max = kelvin(value.attributes.max_color_temp_kelvin) ?? 6535;
    return min < max ? { min, max } : null;
  }
  function lightControlReport(value) {
    if (value.state !== "on" && value.state !== "off") return null;
    const isOn = value.state === "on";
    const dims = lightDims(value);
    const brightness = finite2(value.attributes.brightness);
    const level = !isOn ? 0 : !dims ? 100 : brightness === void 0 ? 100 : Math.max(1, Math.min(100, Math.round(brightness / 255 * 100)));
    const range = warmthRange(value);
    const inWarmth = value.attributes.color_mode === "color_temp";
    const current = isOn && inWarmth ? kelvin(value.attributes.color_temp_kelvin) : void 0;
    const effects = takesEffects(value) ? lightEffects(value) : [];
    const effect = isOn && typeof value.attributes.effect === "string" && effects.includes(value.attributes.effect) ? value.attributes.effect : null;
    return {
      isOn,
      level,
      warmth: range ? { kelvin: current === void 0 ? null : Math.max(range.min, Math.min(range.max, current)), ...range } : null,
      effect,
      effects,
      supports: { level: dims, warmth: range !== null, effect: effects.length > 0 }
    };
  }
  function lightWarmthReport(value) {
    const report = lightControlReport(value);
    return report?.warmth ? { isOn: report.isOn, ...report.warmth } : null;
  }
  var only3 = (args, key) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : void 0;
  function lightControlService(action, args, value) {
    if (action === "setPower") {
      const isOn = only3(args, "isOn");
      return typeof isOn === "boolean" ? { domain: "light", service: isOn ? "turn_on" : "turn_off" } : void 0;
    }
    if (action === "setLevel") {
      const level = only3(args, "level");
      if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 100) return void 0;
      if (level === 0) return { domain: "light", service: "turn_off" };
      return lightDims(value) ? { domain: "light", service: "turn_on", service_data: { brightness_pct: level } } : { domain: "light", service: "turn_on" };
    }
    if (action === "setWarmth") {
      const asked = only3(args, "kelvin");
      const range = warmthRange(value);
      if (!range || typeof asked !== "number" || !Number.isInteger(asked) || asked < kelvinFloor || asked > kelvinCeiling) return void 0;
      return { domain: "light", service: "turn_on", service_data: { color_temp_kelvin: Math.max(range.min, Math.min(range.max, asked)) } };
    }
    if (action === "setEffect") {
      const effect = only3(args, "effect");
      return typeof effect === "string" && takesEffects(value) && lightEffects(value).includes(effect) ? { domain: "light", service: "turn_on", service_data: { effect } } : void 0;
    }
    return void 0;
  }

  // src/media.ts
  var seconds = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 604800 ? value : null;
  var isoTime = (value) => typeof value === "string" && value.length <= 64 && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
  var mediaFeatures = { pause: 1, seek: 2, setVolume: 4, previous: 16, next: 32, play: 16384 };
  var mediaPowerBits = 128 | 256;
  var mediaSourceBit = 2048;
  var mediaShuffleBit = 32768;
  var mediaRepeatBit = 262144;
  var repeatModes = ["off", "all", "one"];
  var maximumMediaSources = 16;
  function mediaFeatureSet(value) {
    const features6 = value.attributes.supported_features;
    const bits = typeof features6 === "number" && Number.isSafeInteger(features6) && features6 >= 0 ? features6 : 0;
    return {
      ...Object.fromEntries(Object.entries(mediaFeatures).map(([action, bit]) => [action, (bits & bit) !== 0])),
      setPower: (bits & mediaPowerBits) === mediaPowerBits,
      shuffle: (bits & mediaShuffleBit) !== 0,
      repeat: (bits & mediaRepeatBit) !== 0,
      source: (bits & mediaSourceBit) !== 0 && mediaSources(value).length > 0
    };
  }
  function mediaSources(value) {
    const listed2 = Array.isArray(value.attributes.source_list) ? value.attributes.source_list : [];
    const sources = [];
    for (const item of listed2) {
      if (typeof item !== "string" || !item.trim() || item.length > 120 || /[\p{Cc}\p{Cs}]/u.test(item) || sources.includes(item)) continue;
      sources.push(item);
      if (sources.length === maximumMediaSources) break;
    }
    return sources;
  }
  function mediaOptionService(action, args, value) {
    const keys = Object.keys(args);
    const supports = mediaFeatureSet(value);
    if (action === "setShuffle") {
      return supports.shuffle && keys.length === 1 && typeof args.shuffle === "boolean" ? { domain: "media_player", service: "shuffle_set", service_data: { shuffle: args.shuffle } } : void 0;
    }
    if (action === "setRepeat") {
      return supports.repeat && keys.length === 1 && repeatModes.includes(args.repeat) ? { domain: "media_player", service: "repeat_set", service_data: { repeat: args.repeat } } : void 0;
    }
    if (action === "setSource") {
      return supports.source && keys.length === 1 && typeof args.source === "string" && mediaSources(value).includes(args.source) ? { domain: "media_player", service: "select_source", service_data: { source: args.source } } : void 0;
    }
    return void 0;
  }
  function mediaState(value) {
    return value.state === "playing" || value.state === "buffering" ? "playing" : value.state === "paused" ? "paused" : "idle";
  }
  function mediaReport(value, picture2 = () => null) {
    const { attributes } = value;
    const state = mediaState(value);
    const volume = attributes.volume_level;
    const track = state !== "idle";
    const positionAt = track ? isoTime(attributes.media_position_updated_at) : null;
    const position2 = positionAt ? seconds(attributes.media_position) : null;
    return {
      state,
      isOn: value.state !== "off" && value.state !== "standby",
      title: track ? reportText(attributes.media_title, 256) : null,
      artist: track ? reportText(attributes.media_artist, 256) : null,
      album: track ? reportText(attributes.media_album_name, 256) : null,
      source: reportText(attributes.source, 120),
      sources: mediaSources(value),
      app: reportText(attributes.app_name, 120),
      shuffle: typeof attributes.shuffle === "boolean" ? attributes.shuffle : null,
      repeat: repeatModes.includes(attributes.repeat) ? attributes.repeat : null,
      repeatModes: mediaFeatureSet(value).repeat ? [...repeatModes] : [],
      artwork: track ? picture2(value) : null,
      duration: track ? seconds(attributes.media_duration) : null,
      position: position2,
      positionAt: position2 === null ? null : positionAt,
      volume: typeof volume === "number" && volume >= 0 && volume <= 1 ? Math.round(volume * 100) : null,
      supports: mediaFeatureSet(value)
    };
  }
  function mediaService(action, args, value) {
    const single = Object.keys(args).length === 1;
    if (action === "setPower") {
      return mediaFeatureSet(value).setPower && typeof args.isOn === "boolean" && single ? { domain: "media_player", service: args.isOn ? "turn_on" : "turn_off" } : void 0;
    }
    if (action === "setShuffle" || action === "setRepeat" || action === "setSource") return mediaOptionService(action, args, value);
    if (!Object.hasOwn(mediaFeatures, action) || !mediaFeatureSet(value)[action]) return void 0;
    if (action === "setVolume") {
      const { volume } = args;
      return typeof volume === "number" && Number.isInteger(volume) && volume >= 0 && volume <= 100 && single ? { domain: "media_player", service: "volume_set", service_data: { volume_level: volume / 100 } } : void 0;
    }
    if (action === "seek") {
      const { position: position2 } = args;
      return typeof position2 === "number" && Number.isFinite(position2) && position2 >= 0 && position2 <= 604800 && single ? { domain: "media_player", service: "media_seek", service_data: { seek_position: position2 } } : void 0;
    }
    const services = { play: "media_play", pause: "media_pause", next: "media_next_track", previous: "media_previous_track" };
    return Object.keys(args).length === 0 ? { domain: "media_player", service: services[action] } : void 0;
  }

  // src/sensors.ts
  var sensorNumber = "sensor.number.v1";
  var sensorState = "sensor.state.v1";
  function isSensor(entity) {
    return entity.startsWith("sensor.") || entity.startsWith("binary_sensor.");
  }
  function isSensorCapability(capability) {
    return capability === sensorNumber || capability === sensorState;
  }
  function numericReading(state) {
    const decimal = /^[+-]?(?:\d+(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(state.trim());
    const value = Number(state);
    if (!decimal || !Number.isFinite(value)) return null;
    const fraction = decimal[1] ?? decimal[2] ?? "";
    return { value, digits: Math.max(0, Math.min(6, fraction.length - Number(decimal[3] ?? 0))) };
  }
  function sensorCapabilities(sensor, previous) {
    if (!isSensor(sensor.entity_id)) return [];
    if (sensor.entity_id.startsWith("binary_sensor.")) return [sensorState];
    const { device_class, state_class, unit_of_measurement } = sensor.attributes;
    if (device_class === "timestamp" || device_class === "date") return [];
    if (device_class === "enum") return [sensorState];
    if (previous === sensorNumber || state_class || unit_of_measurement || numericReading(sensor.state)) return [sensorNumber];
    return [sensorState];
  }
  var opened = ["Open", "Closed"];
  var detected = ["Detected", "Clear"];
  var onOff = ["On", "Off"];
  var binaryLabels = {
    door: opened,
    garage_door: opened,
    window: opened,
    opening: opened,
    motion: detected,
    occupancy: detected,
    sound: detected,
    vibration: detected,
    gas: detected,
    smoke: detected,
    carbon_monoxide: detected,
    tamper: ["Tampering detected", "Clear"],
    glass_break: ["Glass break detected", "Clear"],
    moisture: ["Wet", "Dry"],
    presence: ["Home", "Away"],
    problem: ["Problem", "OK"],
    safety: ["Unsafe", "Safe"],
    battery: ["Low", "Normal"],
    battery_charging: ["Charging", "Not charging"],
    connectivity: ["Connected", "Disconnected"],
    lock: ["Unlocked", "Locked"],
    plug: ["Plugged in", "Unplugged"],
    power: onOff,
    running: ["Running", "Not running"],
    moving: ["Moving", "Not moving"],
    light: ["Light detected", "No light"],
    cold: ["Cold", "Normal"],
    heat: ["Hot", "Normal"],
    update: ["Update available", "Up-to-date"]
  };
  function boundedText(text, limit) {
    return text.slice(0, limit).replace(/[\p{Cc}\p{Cs}]/gu, " ");
  }
  function sensorReport(capability, sensor, precision) {
    const { state, attributes } = sensor;
    if (state === "unavailable" || state === "unknown") return null;
    const deviceClass = typeof attributes.device_class === "string" && attributes.device_class ? boundedText(attributes.device_class, 32) : void 0;
    const device = deviceClass ? { deviceClass } : {};
    if (capability === sensorNumber) {
      const number = numericReading(state);
      if (!number) return null;
      const unit = typeof attributes.unit_of_measurement === "string" ? boundedText(attributes.unit_of_measurement, 32).trim() : "";
      const digits = precision !== void 0 && Number.isInteger(precision) && precision >= 0 ? Math.min(precision, 6) : number.digits;
      return { value: number.value, digits, ...device, ...unit ? { unit } : {} };
    }
    if (sensor.entity_id.startsWith("binary_sensor.")) {
      if (state !== "on" && state !== "off") return null;
      const labels = deviceClass && Object.hasOwn(binaryLabels, deviceClass) ? binaryLabels[deviceClass] : onOff;
      return { state, label: labels[state === "on" ? 0 : 1], active: state === "on", ...device };
    }
    const raw = state.slice(0, 255).replace(/(?![\t\n])[\p{Cc}\p{Cs}]/gu, " ");
    const words = raw.replaceAll("_", " ").replace(/\s+/g, " ").trim();
    const first = String.fromCodePoint(words.codePointAt(0) ?? 32);
    const label = boundedText(first.toUpperCase() + words.slice(first.length), 64).trimEnd();
    return { state: raw, label, active: null, ...device };
  }
  var numberIcons = {
    temperature: "device_thermostat",
    humidity: "humidity_percentage",
    moisture: "water_drop",
    power: "bolt",
    energy: "bolt",
    current: "bolt",
    voltage: "bolt",
    battery: "battery_full",
    illuminance: "sunny",
    co2: "air",
    pm25: "air",
    aqi: "air",
    pressure: "speed",
    speed: "speed",
    wind_speed: "speed",
    signal_strength: "wifi"
  };
  var binaryIcons = {
    door: "door_front",
    garage_door: "door_front",
    window: "blinds",
    opening: "blinds",
    motion: "sensor_occupied",
    occupancy: "sensor_occupied",
    presence: "sensor_occupied",
    moisture: "water_drop",
    smoke: "warning",
    gas: "warning",
    carbon_monoxide: "warning",
    safety: "warning",
    problem: "warning",
    glass_break: "warning",
    tamper: "warning",
    lock: "lock",
    connectivity: "wifi",
    plug: "power",
    power: "power",
    battery: "battery_low"
  };
  function sensorIcon(sensor, capability) {
    const deviceClass = typeof sensor.attributes.device_class === "string" ? sensor.attributes.device_class : "";
    if (capability === sensorNumber) {
      const reading = deviceClass === "battery" ? numericReading(sensor.state) : null;
      if (reading && reading.value < 20) return "battery_low";
      return Object.hasOwn(numberIcons, deviceClass) ? numberIcons[deviceClass] : "speed";
    }
    return sensor.entity_id.startsWith("binary_sensor.") && Object.hasOwn(binaryIcons, deviceClass) ? binaryIcons[deviceClass] : "monitoring";
  }

  // src/entity.ts
  var light = "light.power.v1";
  var media = "media.playback.v1";
  var calendar = "calendar.events.v1";
  var calendarRange = "calendar.range.v1";
  var climate = "climate.control.v1";
  var weather = "weather.forecast.v1";
  var tasks = "tasks.list.v1";
  var domains = { light, media_player: media, calendar, climate, weather, cover: coverPosition2, todo: tasks };
  var fetched = /* @__PURE__ */ new Set([calendar, weather, tasks]);
  function capabilityOf(id) {
    const domain = id.slice(0, id.indexOf("."));
    return Object.hasOwn(domains, domain) ? domains[domain] : void 0;
  }
  function mapped(id) {
    return isSensor(id) || capabilityOf(id) !== void 0 || controlDomains.has(id.slice(0, id.indexOf(".")));
  }
  function capabilitiesOf(value, previous) {
    const own = ownCapabilitiesOf(value, previous);
    return [...own, ...historyCapabilitiesOf(value, own)];
  }
  function ownCapabilitiesOf(value, previous) {
    if (isSensor(value.entity_id)) return sensorCapabilities(value, previous);
    const own = capabilityOf(value.entity_id);
    if (own === light) return [lightControl, light, ...lightWarms(value) ? [lightWarmth] : [], ...controlCapabilities(value)];
    if (value.entity_id.startsWith("fan.")) return [fanControl, ...controlCapabilities(value)];
    if (own === coverPosition2) return coverActs(value) ? [coverPosition2, ...controlCapabilities(value)] : [];
    if (own === calendar) return [calendar, calendarRange];
    return own ? [own] : controlCapabilities(value);
  }
  function reportsPower(value) {
    return value?.state === "on" || value?.state === "off";
  }
  function available(value) {
    if (!value) return false;
    if (capabilityOf(value.entity_id) === light) return reportsPower(value);
    if (!capabilityOf(value.entity_id)) return controlAvailable(value);
    return value.state !== "unavailable" && value.state !== "unknown";
  }
  function lightReport(value) {
    const isOn = value.state === "on";
    const brightness = value.attributes.brightness;
    if (isOn && typeof brightness === "number" && Number.isFinite(brightness) && brightness >= 0 && brightness <= 255) {
      return { isOn, level: Math.round(brightness / 255 * 100) };
    }
    return !isOn && lightDims(value) ? { isOn, level: 0 } : { isOn };
  }
  var memberCapabilities = /* @__PURE__ */ new Set([controlPower, controlLevel, lightControl, fanControl]);
  function entityReport(capability, value, { unit, precision, members, picture: picture2 } = {}) {
    if (isSensorCapability(capability)) return sensorReport(capability, value, precision);
    if (!available(value)) return null;
    const report = capability.startsWith("control.") ? controlReport(capability, value) : capability === lightWarmth ? lightWarmthReport(value) : capability === fanControl ? fanControlReport(value) : capability === lightControl ? lightControlReport(value) : capability === coverPosition2 ? coverReport(value) : capability === light ? lightReport(value) : capability === climate ? climateReport(value, unit) : mediaReport(value, picture2);
    return report && members && memberCapabilities.has(capability) ? { ...report, members } : report ?? null;
  }
  function entityLabel(item, area) {
    const given = item.attributes.friendly_name;
    const name = typeof given === "string" && given.length >= 1 && given.length <= 120 && !/[\p{Cc}\p{Cs}]/u.test(given) ? given : item.entity_id.slice(0, 120);
    if (!area || name.toLowerCase().startsWith(area.toLowerCase())) return name;
    return [...`${area} \xB7 ${name}`].slice(0, 120).join("").trimEnd();
  }
  function describe(key, item, capabilities, area) {
    const capability = capabilities[0];
    const requested = item.attributes.icon;
    const translated = materialForMdi(requested);
    const icon = translated ?? (isSensorCapability(capability) ? sensorIcon(item, capability) : controlIcon(item));
    const deviceClass = item.attributes.device_class;
    return {
      key,
      label: entityLabel(item, area),
      capabilities,
      ...icon ? { icon } : {},
      ...!translated && typeof requested === "string" && requested.length <= 128 && /^[a-z0-9]+:[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(requested) ? { requestedIcon: requested } : {},
      ...typeof deviceClass === "string" && /^[a-z0-9_]{1,32}$/.test(deviceClass) ? { deviceClass } : {}
    };
  }
  function describePart(device, part) {
    const suffix = " \xB7 " + part.label;
    const name = [...device.label].slice(0, 120 - suffix.length).join("").trimEnd();
    return {
      key: device.key + "#" + part.name,
      label: name + suffix,
      capabilities: [part.capability],
      partOf: device.key,
      ...device.icon ? { icon: device.icon } : {}
    };
  }
  function climateTarget(value, unit) {
    if (!value.entity_id.startsWith("climate.")) return void 0;
    const report = climateReport(value, unit);
    return { value: report.target, min: report.min, max: report.max, step: report.step, unit: report.unit };
  }
  function serviceFor({ capability, action, args }, state, unit, lastMode) {
    if (capability.startsWith("control.")) return controlService(capability, action, args, state);
    if (capability === coverPosition2) return coverService(action, args, state);
    if (capability === fanControl) return fanControlService(action, args, state);
    if (capability === lightControl) return lightControlService(action, args, state);
    if (capability === lightWarmth) return action === "setWarmth" ? lightControlService(action, args, state) : void 0;
    if (capability === light) {
      if (action === "setLevel") {
        const { level } = args;
        if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 100 || Object.keys(args).length !== 1) return void 0;
        return level === 0 ? { domain: "light", service: "turn_off" } : { domain: "light", service: "turn_on", service_data: { brightness_pct: level } };
      }
      return action === "setPower" && typeof args.isOn === "boolean" && Object.keys(args).length === 1 ? { domain: "light", service: args.isOn ? "turn_on" : "turn_off" } : void 0;
    }
    if (capability === climate) return climateService(action, args, state, unit, lastMode);
    return capability === media ? mediaService(action, args, state) : void 0;
  }

  // src/home.ts
  var socket = "home";
  var answerBytes = 32 * 1024 * 1024;
  var HomeAssistantError = class extends Error {
    code;
    constructor(code, message2) {
      super(message2);
      this.code = code;
    }
  };
  var baseOf = ({ url }) => (url.includes("://") ? url : `http://${url}`).replace(/\/+$/, "");
  var credential = (ctx) => ctx.oauth?.signedIn ? "oauth" : ctx.hasSecret("token") ? "token" : void 0;
  var canSignIn = (ctx) => credential(ctx) !== void 0;
  async function refused(ctx) {
    if (credential(ctx) !== "oauth") throw ctx.keyRejected("Home Assistant doesn\u2019t accept this token.");
    await ctx.oauth.renew();
  }
  var authenticate = (ctx) => ctx.connections.send(socket, JSON.stringify({ type: "auth", access_token: ctx.secret(credential(ctx)) }));
  async function whatAnswers(ctx) {
    const answer = await ctx.fetch(`${baseOf(ctx.settings)}/manifest.json`);
    return answer.ok && (await answer.json())?.short_name === "Home Assistant" ? "Home Assistant" : null;
  }
  async function connect(ctx) {
    const check = () => ctx.fetch(`${baseOf(ctx.settings)}/api/`, { headers: { authorization: `Bearer ${ctx.secret(credential(ctx))}` } });
    let answer = await check();
    if (answer.status === 401) {
      await refused(ctx);
      answer = await check();
    }
    if (!answer.ok) throw new Error(`Home Assistant answered ${answer.status}.`);
    await ctx.connections.open(socket, `${baseOf(ctx.settings).replace(/^http/, "ws")}/api/websocket`, { answerBytes, skipLarge: true });
    await authenticate(ctx);
  }
  async function ask(ctx, message2, options3) {
    const got = await ctx.connections.request(socket, message2, options3);
    const { success, error } = got.answer;
    if (!success) throw new HomeAssistantError(String(error?.code ?? "unknown"), String(error?.message ?? "Home Assistant refused the request."));
    return got;
  }
  async function listed(ctx, message2, list2, fields, timeoutMs) {
    const items = [];
    for await (const page of (await ask(ctx, message2, { list: list2, fields, timeoutMs })).pages()) items.push(...page);
    return items;
  }

  // src/feed.ts
  var most = { entities: 300, characters: 8e4 };
  var spare = 8;
  var kept = /* @__PURE__ */ new Set([
    "friendly_name",
    "icon",
    "device_class",
    "state_class",
    "unit_of_measurement",
    "supported_features",
    "options",
    "entity_id",
    "brightness",
    "color_mode",
    "supported_color_modes",
    "color_temp_kelvin",
    "min_color_temp_kelvin",
    "max_color_temp_kelvin",
    "effect",
    "effect_list",
    "media_title",
    "media_artist",
    "media_album_name",
    "media_duration",
    "media_position",
    "media_position_updated_at",
    "source",
    "source_list",
    "app_name",
    "entity_picture",
    "entity_picture_local",
    "volume_level",
    "is_volume_muted",
    "shuffle",
    "repeat",
    "percentage",
    "percentage_step",
    "oscillating",
    "direction",
    "current_position",
    "min",
    "max",
    "step",
    "hvac_modes",
    "hvac_action",
    "current_temperature",
    "temperature",
    "min_temp",
    "max_temp",
    "target_temp_step",
    "fan_mode",
    "fan_modes",
    "preset_mode",
    "preset_modes",
    "swing_mode",
    "swing_modes",
    "swing_horizontal_mode",
    "swing_horizontal_modes",
    "temperature_unit",
    "humidity",
    "apparent_temperature",
    "wind_speed",
    "wind_speed_unit",
    "wind_bearing",
    "uv_index"
  ]);
  var keep = (attributes) => Object.fromEntries(Object.entries(attributes).filter(([name]) => kept.has(name)));
  var trimmed = (state) => ({ ...state, attributes: keep(state.attributes) });
  var time = (seconds2) => new Date(seconds2 * 1e3).toISOString();
  function changed(before, { "+": added = {}, "-": removed }) {
    const attributes = keep(added.a ?? {});
    const gone = (removed?.a ?? []).filter((name) => name in before.attributes);
    const at = added.lc ?? added.lu;
    if (added.s === void 0 && added.lc === void 0 && !Object.keys(attributes).length && !gone.length) return void 0;
    const after = {
      ...before,
      state: added.s ?? before.state,
      attributes: { ...before.attributes, ...attributes },
      ...at === void 0 ? {} : { last_updated: time(at) },
      ...added.lc === void 0 ? {} : { last_changed: time(added.lc) }
    };
    for (const name of gone) delete after.attributes[name];
    return after;
  }
  function createFeed() {
    const states2 = /* @__PURE__ */ new Map();
    const subscriptions = /* @__PURE__ */ new Map();
    const early = /* @__PURE__ */ new Set();
    const ended = /* @__PURE__ */ new Set();
    const covered = () => new Set([...subscriptions.values()].flatMap(({ entities }) => [...entities]));
    async function subscribe(ctx, entities, sizeOf) {
      while (entities.length) {
        const chunk = [];
        let characters = 0;
        while (entities.length && chunk.length < most.entities && (!chunk.length || characters + sizeOf(entities[0]) <= most.characters)) {
          characters += sizeOf(entities[0]);
          chunk.push(entities.shift());
        }
        const { id } = await ask(ctx, { type: "subscribe_entities", entity_ids: chunk });
        subscriptions.set(id, { entities: new Set(chunk), heard: early.delete(id) });
      }
    }
    async function unsubscribe(ctx, id) {
      subscriptions.delete(id);
      ended.add(id);
      await ask(ctx, { type: "unsubscribe_events", subscription: id }).catch((error) => {
        if (!(error instanceof HomeAssistantError)) throw error;
      });
    }
    return {
      states: states2,
      /** Follows exactly these entities from now on. `sizeOf` says how many characters an entity's state takes. */
      async follow(ctx, wanted, sizeOf) {
        for (const [id, { entities }] of [...subscriptions]) if (![...entities].some((entity) => wanted.has(entity))) await unsubscribe(ctx, id);
        const before = covered();
        const missing = [...wanted].filter((entity) => !before.has(entity));
        if (missing.length && subscriptions.size > wanted.size / most.entities + spare) {
          const old = [...subscriptions.keys()];
          await subscribe(ctx, [...wanted], sizeOf);
          for (const id of old) await unsubscribe(ctx, id);
        } else await subscribe(ctx, missing, sizeOf);
        const now = covered();
        for (const entity of states2.keys()) if (!now.has(entity)) states2.delete(entity);
      },
      /** Keeps a state from Home Assistant's list, unless the feed says it already. */
      offer(state) {
        if (![...subscriptions.values()].some(({ entities }) => entities.has(state.entity_id))) states2.set(state.entity_id, trimmed(state));
      },
      /** Whether Home Assistant said it has no state for an entity that is followed. */
      missing: (entity) => !states2.has(entity) && [...subscriptions.values()].some(({ entities, heard }) => heard && entities.has(entity)),
      /** Takes a message of the feed. Hears each entity whose state is new, or gone. */
      take(id, { a = {}, c = {}, r = [] }, hear2) {
        if (ended.has(id)) return;
        const subscription = subscriptions.get(id);
        if (!subscription) early.add(id);
        const first = !subscription?.heard;
        if (subscription) subscription.heard = true;
        for (const [entity, { s = "unknown", a: attributes = {}, lc = 0, lu = lc }] of Object.entries(a)) {
          const state = { entity_id: entity, state: s, attributes: keep(attributes), last_updated: time(lu), last_changed: time(lc) };
          const before = states2.get(entity);
          states2.set(entity, state);
          if (!before || Date.parse(before.last_updated) !== Date.parse(state.last_updated) || before.state !== state.state) hear2(entity, state);
        }
        for (const [entity, change] of Object.entries(c)) {
          const before = states2.get(entity);
          const after = before && changed(before, change);
          if (!after) continue;
          states2.set(entity, after);
          hear2(entity, after);
        }
        for (const entity of r) {
          states2.delete(entity);
          hear2(entity, void 0);
        }
        if (first && subscription) {
          for (const entity of subscription.entities) if (!states2.has(entity)) hear2(entity, void 0);
        }
      },
      /** The connection dropped, or messages were lost: nothing said so far holds. */
      forget() {
        states2.clear();
        subscriptions.clear();
        early.clear();
        ended.clear();
      }
    };
  }

  // ../../packages/contracts/src/climate-option-icons.ts
  var climateOptionIcons = {
    hvacMode: { off: "power_settings_new", heat: "local_fire_department", cool: "ac_unit", heat_cool: "swap_vert", auto: "thermostat_auto", dry: "water_drop", fan_only: "mode_fan" },
    fanMode: {
      auto: "mode_fan",
      on: "mode_fan",
      off: "power_settings_new",
      quiet: "volume_down",
      low: "speed_2",
      medium: "speed_3",
      high: "speed_4",
      middle: "speed_3",
      top: "speed_4",
      focus: "fan_focus",
      diffuse: "fan_indirect"
    },
    swingMode: {
      off: "power_settings_new",
      on: "swap_vertical_circle",
      both: "3d_rotation",
      vertical: "swap_vertical_circle",
      horizontal: "swap_horizontal_circle",
      up_down_auto: "swap_vertical_circle",
      highest: "vertical_align_top",
      middle: "vertical_align_center",
      lowest: "vertical_align_bottom",
      "3d_auto": "3d_rotation"
    },
    swingHorizontalMode: {
      off: "power_settings_new",
      on: "swap_horizontal_circle",
      left_right_auto: "swap_horizontal_circle",
      left_left: "arrow_back",
      left_center: "south_west",
      center_center: "arrow_downward",
      center_right: "south_east",
      right_right: "arrow_forward",
      left_right: "arrows_outward",
      right_left: "horizontal_align_center",
      "3d_auto": "3d_rotation"
    }
  };

  // src/parts.ts
  function modeIcons(result) {
    const record = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : void 0;
    const domains2 = {};
    for (const [domain, component] of Object.entries(record(record(result)?.resources) ?? {})) {
      if (!Object.hasOwn(modesByDomain, domain)) continue;
      const base = record(record(component)?._);
      const attributes = { ...record(base?.state_attributes), "": { state: base?.state } };
      for (const [attribute, entry] of Object.entries(attributes)) {
        for (const [option, icon] of Object.entries(record(record(entry)?.state) ?? {})) {
          const name = materialForMdi(icon);
          if (name) ((domains2[domain] ??= {})[attribute] ??= {})[option] = name;
        }
      }
    }
    return domains2;
  }
  var hvacModes2 = ["off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only"];
  var climateTarget2 = 1;
  var volumeSet = 4;
  var volumeMute = 8;
  var fanOscillate = 2;
  var fanDirection = 4;
  var domainOf3 = (value) => value.entity_id.slice(0, value.entity_id.indexOf("."));
  var features5 = (value) => {
    const bits = value.attributes.supported_features;
    return typeof bits === "number" && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0;
  };
  var only4 = (args, key) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : void 0;
  function options(value, allowed) {
    if (!Array.isArray(value)) return [];
    const kept2 = value.filter((item) => typeof item === "string" && item.length >= 1 && item.length <= 64 && !/[\p{Cc}\p{Cs}]/u.test(item) && (!allowed || allowed.includes(item)));
    return [...new Set(kept2)].slice(0, 16);
  }
  var onOff2 = { off: "Off", on: "On" };
  var climateModes = {
    hvac_mode: {
      label: "Mode",
      list: "hvac_modes",
      service: "set_hvac_mode",
      field: "hvac_mode",
      allowed: hvacModes2,
      icons: climateOptionIcons.hvacMode,
      labels: { off: "Off", heat: "Heat", cool: "Cool", heat_cool: "Heat/Cool", auto: "Auto", dry: "Dry", fan_only: "Fan only" }
    },
    // Presets: Home Assistant's own (eco, away, boost, comfort, home, sleep, activity, none) and any the integration adds (HAK-155).
    preset_mode: {
      label: "Preset",
      list: "preset_modes",
      current: "preset_mode",
      service: "set_preset_mode",
      field: "preset_mode",
      icons: { none: "remove", eco: "eco", away: "directions_walk", boost: "bolt", comfort: "weekend", home: "home", sleep: "bed", activity: "sensor_occupied" },
      labels: { none: "None", eco: "Eco", away: "Away", boost: "Boost", comfort: "Comfort", home: "Home", sleep: "Sleep", activity: "Activity" }
    },
    fan_mode: {
      label: "Fan mode",
      list: "fan_modes",
      current: "fan_mode",
      service: "set_fan_mode",
      field: "fan_mode",
      icons: climateOptionIcons.fanMode,
      labels: {
        ...onOff2,
        auto: "Auto",
        quiet: "Quiet",
        low: "Low",
        medium: "Medium",
        high: "High",
        middle: "Middle",
        top: "Top",
        focus: "Focus",
        diffuse: "Diffuse"
      }
    },
    swing_mode: {
      label: "Swing",
      list: "swing_modes",
      current: "swing_mode",
      service: "set_swing_mode",
      field: "swing_mode",
      icons: climateOptionIcons.swingMode,
      labels: {
        ...onOff2,
        both: "Both",
        vertical: "Vertical",
        horizontal: "Horizontal",
        up_down_auto: "Up/down auto",
        highest: "Highest",
        middle: "Middle",
        normal: "Normal",
        lowest: "Lowest",
        "3d_auto": "3D Auto"
      }
    },
    swing_horizontal_mode: {
      label: "Horizontal swing",
      list: "swing_horizontal_modes",
      current: "swing_horizontal_mode",
      service: "set_swing_horizontal_mode",
      field: "swing_horizontal_mode",
      icons: climateOptionIcons.swingHorizontalMode,
      labels: {
        ...onOff2,
        left_right_auto: "Auto swing",
        left_left: "Left\u2013Left",
        left_center: "Left\u2013Center",
        center_center: "Center\u2013Center",
        center_right: "Center\u2013Right",
        right_right: "Right\u2013Right",
        left_right: "Wide",
        right_left: "Spot",
        "3d_auto": "3D Auto"
      }
    }
  };
  var fanModes = {
    preset_mode: {
      label: "Preset",
      list: "preset_modes",
      current: "preset_mode",
      service: "set_preset_mode",
      field: "preset_mode",
      icons: { auto: "mode_fan", sleep: "bedtime", nature: "eco", breeze: "air", eco: "eco", boost: "bolt", quiet: "volume_down" },
      labels: { auto: "Auto", sleep: "Sleep", nature: "Nature", breeze: "Breeze", eco: "Eco", boost: "Boost", quiet: "Quiet" }
    }
  };
  var fanDirections = ["forward", "reverse"];
  var modesByDomain = { climate: climateModes, fan: fanModes };
  function modePart(value, name) {
    const modes2 = modesByDomain[domainOf3(value)];
    return modes2 && Object.hasOwn(modes2, name) ? modes2[name] : void 0;
  }
  function deviceParts(value) {
    const domain = domainOf3(value);
    const parts = [];
    for (const [name, mode] of Object.entries(modesByDomain[domain] ?? {})) {
      if (options(value.attributes[mode.list], mode.allowed).length) parts.push({ name, label: mode.label, capability: "control.mode.v1" });
    }
    if (domain === "fan" && features5(value) & fanOscillate) parts.push({ name: "oscillating", label: "Oscillate", capability: "control.power.v1" });
    if (domain === "fan" && features5(value) & fanDirection) parts.push({ name: "direction", label: "Direction", capability: "control.mode.v1" });
    if (domain === "climate" && features5(value) & climateTarget2) parts.push({ name: "temperature", label: "Target temperature", capability: "control.number.v1" });
    if (domain === "media_player" && features5(value) & volumeSet) parts.push({ name: "volume", label: "Volume", capability: "control.level.v1" });
    return parts;
  }
  function partReport(name, value, target, haIcons) {
    const { attributes } = value;
    const mode = modePart(value, name);
    if (mode) {
      const modes2 = options(attributes[mode.list], mode.allowed);
      const current = mode.current ? attributes[mode.current] : value.state;
      const named = (table) => {
        const known2 = modes2.filter((option) => table && Object.hasOwn(table, option)).map((option) => [option, table[option]]);
        return known2.length ? Object.fromEntries(known2) : void 0;
      };
      const attribute = mode.current ?? "";
      const fromHa = haIcons?.[domainOf3(value)]?.[attribute];
      const icons2 = named(fromHa ? { ...fromHa, ...mode.icons } : mode.icons);
      const labels = named(mode.labels);
      return { mode: typeof current === "string" && modes2.includes(current) ? current : null, modes: modes2, ...icons2 ? { icons: icons2 } : {}, ...labels ? { labels } : {} };
    }
    if (name === "oscillating" && domainOf3(value) === "fan") {
      return typeof attributes.oscillating === "boolean" ? { isOn: attributes.oscillating } : null;
    }
    if (name === "direction" && domainOf3(value) === "fan") {
      const direction = attributes.direction;
      return {
        mode: fanDirections.includes(direction) ? direction : null,
        modes: [...fanDirections],
        icons: { forward: "arrow_forward", reverse: "arrow_back" },
        labels: { forward: "Forward", reverse: "Reverse" }
      };
    }
    if (name === "temperature" && target) {
      return target.value === null ? null : { value: target.value, min: target.min, max: target.max, step: target.step, unit: target.unit };
    }
    if (name === "volume") {
      const volume = attributes.volume_level;
      if (typeof volume !== "number" || !Number.isFinite(volume) || volume < 0 || volume > 1) return null;
      return { level: Math.round(volume * 100), isOn: attributes.is_volume_muted !== true };
    }
    return null;
  }
  function partService(name, action, args, value, target) {
    if (!deviceParts(value).some((part) => part.name === name)) return void 0;
    const mode = modePart(value, name);
    if (mode) {
      const chosen = action === "setMode" ? only4(args, "mode") : void 0;
      return typeof chosen === "string" && options(value.attributes[mode.list], mode.allowed).includes(chosen) ? { domain: domainOf3(value), service: mode.service, service_data: { [mode.field]: chosen } } : void 0;
    }
    if (name === "oscillating") {
      const isOn = action === "setPower" ? only4(args, "isOn") : void 0;
      return typeof isOn === "boolean" ? { domain: "fan", service: "oscillate", service_data: { oscillating: isOn } } : void 0;
    }
    if (name === "direction") {
      const chosen = action === "setMode" ? only4(args, "mode") : void 0;
      return fanDirections.includes(chosen) ? { domain: "fan", service: "set_direction", service_data: { direction: chosen } } : void 0;
    }
    if (name === "temperature") {
      const chosen = action === "setValue" ? only4(args, "value") : void 0;
      return typeof chosen === "number" && Number.isFinite(chosen) && target && chosen >= target.min && chosen <= target.max ? { domain: "climate", service: "set_temperature", service_data: { temperature: chosen } } : void 0;
    }
    if (name === "volume") {
      if (action === "setLevel") {
        const level = only4(args, "level");
        return typeof level === "number" && Number.isInteger(level) && level >= 0 && level <= 100 ? { domain: "media_player", service: "volume_set", service_data: { volume_level: level / 100 } } : void 0;
      }
      const isOn = action === "setPower" ? only4(args, "isOn") : void 0;
      return typeof isOn === "boolean" && features5(value) & volumeMute ? { domain: "media_player", service: "volume_mute", service_data: { is_volume_muted: !isOn } } : void 0;
    }
    return void 0;
  }

  // src/settings.ts
  var kinds = {
    kindLights: ["light"],
    kindSwitches: ["switch", "input_boolean", "group", "button", "input_button", "scene", "script", "number", "input_number", "select", "input_select"],
    kindFans: ["fan"],
    kindClimate: ["climate"],
    kindCovers: ["cover"],
    kindMedia: ["media_player"],
    kindSensors: ["sensor", "binary_sensor"],
    kindCalendars: ["calendar"],
    kindTasks: ["todo"],
    kindWeather: ["weather"]
  };
  var kindOf2 = (entity) => Object.keys(kinds).find((kind) => kinds[kind].includes(domainOf(entity)));
  var picked = (choices) => new Set((choices ?? []).map(({ value }) => value));
  var calendarDays = (settings) => Number(settings.calendarDays) || 7;

  // src/tasks.ts
  var canUpdate = 4;
  var most2 = { tasks: 80, done: 20 };
  var doneForMs = 7 * 24 * 60 * 60 * 1e3;
  var when = (value) => typeof value === "string" && value.length <= 32 && Number.isFinite(Date.parse(value)) ? value : null;
  function idOf(uid) {
    if (uid.length <= 48 && !/[\p{Cc}\p{Cs}]/u.test(uid)) return uid;
    let a = 3735928559, b = 1103547991;
    for (let index = 0; index < uid.length; index++) {
      const code = uid.charCodeAt(index);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    return `long-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${uid.length}`;
  }
  function taskReport(items, now) {
    const found = /* @__PURE__ */ new Map();
    for (const { uid, summary, status, due, completed } of items) {
      const title = reportText(summary, 120);
      const name = typeof uid === "string" && uid ? uid : typeof summary === "string" ? summary : "";
      if (!title || !name || found.has(idOf(name))) continue;
      const done = status === "completed";
      found.set(idOf(name), { uid: name, title, done, due: when(due), doneAt: done ? when(completed) : null });
    }
    const all = [...found];
    const open = all.filter(([, { done }]) => !done);
    const time2 = (value, missing) => value === null ? missing : Date.parse(value);
    const finished = all.filter(([, { done, doneAt }]) => done && time2(doneAt, now) > now - doneForMs).sort(([, a], [, b]) => time2(b.doneAt, 0) - time2(a.doneAt, 0)).slice(0, most2.done);
    const first = [...open].sort(([, a], [, b]) => time2(a.due, Infinity) === time2(b.due, Infinity) ? 0 : time2(a.due, Infinity) - time2(b.due, Infinity));
    const shown = new Set([...first.slice(0, most2.tasks - finished.length), ...finished].map(([id]) => id));
    const kept2 = all.filter(([id]) => shown.has(id));
    return {
      uids: new Map(kept2.map(([id, { uid }]) => [id, uid])),
      report: {
        items: kept2.map(([id, { title, done, due, doneAt }]) => ({
          id,
          title,
          done,
          due,
          timed: due !== null && !dateOnly.test(due),
          ...doneAt === null ? {} : { doneAt }
        })),
        open: Math.min(1e4, open.length)
      }
    };
  }
  function createTaskLists() {
    const followed = /* @__PURE__ */ new Map();
    const reported = /* @__PURE__ */ new Map();
    return {
      /** Follows exactly these lists from now on. */
      async follow(ctx, wanted) {
        const refused2 = (error) => {
          if (!(error instanceof HomeAssistantError)) throw error;
        };
        for (const [entity, id] of [...followed]) if (!wanted.has(entity)) {
          followed.delete(entity);
          await ask(ctx, { type: "unsubscribe_events", subscription: id }).catch(refused2);
        }
        for (const entity of wanted) if (!followed.has(entity)) {
          await ask(ctx, { type: "todo/item/subscribe", entity_id: entity }).then(({ id }) => followed.set(entity, id), refused2);
        }
      },
      /** The list a message is about. */
      changed: (id) => [...followed].find(([, subscription]) => subscription === id)?.[0],
      async read(ctx, entity) {
        const items = await listed(ctx, { type: "todo/item/list", entity_id: entity }, "result.items", ["uid", "summary", "status", "due", "completed"], 3e3);
        const { uids, report } = taskReport(items, ctx.now());
        reported.set(entity, uids);
        return report;
      },
      /** Marks a task done or not done. Undefined for one that isn't in the list any more, or a list that only reads. */
      service({ entity_id: entity, attributes }, action, { item, done, ...rest }) {
        const uid = reported.get(entity)?.get(String(item));
        if (!(Number(attributes.supported_features) & canUpdate) || action !== "setDone" || uid === void 0 || typeof done !== "boolean" || Object.keys(rest).length) return void 0;
        return { domain: "todo", service: "update_item", service_data: { item: uid, status: done ? "completed" : "needs_action" } };
      },
      /** The connection dropped: nothing is followed any more. */
      forget: () => followed.clear()
    };
  }

  // src/weather.ts
  var same = [
    "sunny",
    "clear-night",
    "cloudy",
    "fog",
    "rainy",
    "pouring",
    "lightning",
    "lightning-rainy",
    "snowy",
    "snowy-rainy",
    "hail",
    "windy",
    "exceptional"
  ];
  var haConditions = {
    ...Object.fromEntries(same.map((condition) => [condition, condition])),
    "partly-cloudy": "partly-cloudy",
    partlycloudy: "partly-cloudy",
    "windy-variant": "windy"
  };
  var weatherCondition = (value) => typeof value === "string" && Object.hasOwn(haConditions, value) ? haConditions[value] : null;
  var windUnits = ["km/h", "m/s", "mph", "kn"];
  var compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  var ranged = (value, min, max) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? Math.round(value * 10) / 10 : null;
  function wind(attributes) {
    const unit = attributes.wind_speed_unit === "kt" ? "kn" : attributes.wind_speed_unit;
    const word = typeof attributes.wind_bearing === "string" ? attributes.wind_bearing.toUpperCase() : void 0;
    const named = word ? ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"].indexOf(word) : -1;
    const bearing = named >= 0 ? named * 22.5 : ranged(attributes.wind_bearing, 0, 360);
    return {
      windSpeed: ranged(attributes.wind_speed, 0, 500),
      windUnit: windUnits.includes(unit) ? unit : null,
      windBearing: bearing,
      windDirection: bearing === null ? null : compass[Math.round(bearing / 45) % 8]
    };
  }
  var wetConditions = /* @__PURE__ */ new Set(["rainy", "pouring", "lightning-rainy", "snowy-rainy"]);
  function weatherReport(value, hourlyListed, dailyListed, unit, zone, now = Date.now(), location = null) {
    const today = zone.date(now);
    const days = dailyListed.filter((entry) => Number.isFinite(Date.parse(entry.datetime)));
    const day = days.find((entry) => zone.date(Date.parse(entry.datetime)) === today);
    const seen = /* @__PURE__ */ new Set();
    const daily = days.map((entry) => ({ ...entry, on: zone.date(Date.parse(entry.datetime)) })).filter((entry) => entry.on >= today && !seen.has(entry.on) && seen.add(entry.on)).sort((left, right) => left.on.localeCompare(right.on)).slice(0, 10).map((entry) => ({
      time: new Date(zone.midnight(entry.on) + 12 * 60 * 60 * 1e3).toISOString(),
      condition: weatherCondition(entry.condition),
      high: temperature(entry.temperature),
      low: temperature(entry.templow),
      precipitation: percent(entry.precipitation_probability)
    }));
    const hourly = hourlyListed.map((entry) => ({ ...entry, at: Date.parse(entry.datetime) })).filter((entry) => Number.isFinite(entry.at) && entry.at + 60 * 60 * 1e3 > now).sort((left, right) => left.at - right.at).slice(0, 12).map((entry) => ({
      time: new Date(entry.at).toISOString(),
      condition: weatherCondition(entry.condition),
      temperature: temperature(entry.temperature),
      precipitation: percent(entry.precipitation_probability)
    }));
    const own = value.attributes.temperature_unit;
    const condition = weatherCondition(value.state);
    const wet = (hour) => wetConditions.has(hour.condition ?? "") || (hour.precipitation ?? 0) >= 50;
    const rain = wet({ condition }) ? void 0 : hourly.find((hour) => Date.parse(hour.time) >= now && wet(hour));
    return {
      location,
      condition,
      temperature: temperature(value.attributes.temperature),
      unit: own === "\xB0C" || own === "\xB0F" ? own : unit,
      high: day ? temperature(day.temperature) : null,
      low: day ? temperature(day.templow) : null,
      humidity: percent(value.attributes.humidity),
      feelsLike: temperature(value.attributes.apparent_temperature),
      ...wind(value.attributes),
      uvIndex: ranged(value.attributes.uv_index, 0, 30),
      hourly,
      daily,
      rainAt: rain?.time ?? null
    };
  }

  // src/module.ts
  var mostResources = 1e4;
  var smallHome = 2e3;
  var notDone = /* @__PURE__ */ new Set(["unauthorized", "not_found", "invalid_format"]);
  var listFields = ["entity_id", "disabled_by", "hidden_by", "entity_category", "device_class", "area_id", "device_id", "labels", "name", "icon", "options"];
  var dayMs2 = 24 * 60 * 60 * 1e3;
  var feed = createFeed();
  var lists = createTaskLists();
  var known = /* @__PURE__ */ new Map();
  var byKey = /* @__PURE__ */ new Map();
  var used = /* @__PURE__ */ new Set();
  var groups = /* @__PURE__ */ new Map();
  var precisions = /* @__PURE__ */ new Map();
  var icons = {};
  var directory = { areas: [], labels: [], entities: [] };
  var place = { timeZone: "UTC", unit: "\xB0C", name: null };
  var connected = false;
  var total = 0;
  var registryEvents;
  var lastModes = /* @__PURE__ */ new Map();
  var busy = /* @__PURE__ */ new Set();
  var zoneOf = (ctx, zone) => ({ date: (at) => ctx.time.date(at, zone), midnight: (date) => Date.parse(ctx.time.midnight(date, zone)) });
  var partKey = (item, part) => `${item.resource.key}#${part.name}`;
  var resourcesOf = (item) => [item.resource, ...item.parts.map((part) => describePart(item.resource, part))];
  function picture(ctx, { attributes }) {
    const path = [attributes.entity_picture, attributes.entity_picture_local].find((value) => typeof value === "string" && value.startsWith("/api/media_player_proxy/"));
    const address = path === void 0 ? "" : baseOf(ctx.settings) + path;
    return address && address.length <= 1024 ? address : null;
  }
  function noted(state) {
    if (state.entity_id.startsWith("climate.") && state.state !== "off" && hvacModes.includes(state.state)) lastModes.set(state.entity_id, state.state);
  }
  function membersOf(item) {
    if (!item.members) return void 0;
    const items = [];
    let on = 0;
    for (const entity of item.members) {
      const member = known.get(entity);
      const state = feed.states.get(entity);
      if (!member?.resource.capabilities.includes(controlPower) || !state || !available(state)) continue;
      const isOn = controlReport(controlPower, state)?.isOn === true;
      if (isOn) on++;
      if (items.length < 32) items.push({ key: member.resource.key, label: member.resource.label, isOn });
    }
    return { total: Math.min(1e4, item.members.length), on, items };
  }
  async function calendarNow(ctx, item) {
    const now = ctx.now();
    const days = calendarDays(ctx.settings);
    const events = await eventsBetween(ctx, item.entity, new Date(now).toISOString(), new Date(now + days * dayMs2).toISOString());
    return calendarReport(events, item.resource.label, zoneOf(ctx, place.timeZone), now, days);
  }
  var eventsBetween = (ctx, entity, start, end) => listed(ctx, {
    type: "call_service",
    domain: "calendar",
    service: "get_events",
    target: { entity_id: entity },
    service_data: { start_date_time: start, end_date_time: end },
    return_response: true
  }, `result.response.${entity}.events`, ["start", "end", "summary", "uid", "recurrence_id", "location"], 3e3);
  async function weatherNow(ctx, state) {
    const forecast = (type) => listed(ctx, {
      type: "call_service",
      domain: "weather",
      service: "get_forecasts",
      target: { entity_id: state.entity_id },
      service_data: { type },
      return_response: true
    }, `result.response.${state.entity_id}.forecast`, ["datetime", "condition", "temperature", "templow", "precipitation_probability"], 3e3).catch(() => []);
    const [hourly, daily] = await Promise.all([forecast("hourly"), forecast("daily")]);
    return weatherReport(state, hourly, daily, place.unit, zoneOf(ctx, place.timeZone), ctx.now(), place.name);
  }
  async function reportsOf(ctx, item, keys) {
    const state = feed.states.get(item.entity);
    if (!state && !feed.missing(item.entity)) return [];
    const { key } = item.resource;
    const capability = item.resource.capabilities[0];
    if (fetched.has(capability)) {
      const value = !keys.has(key) || !state || !available(state) ? null : await (capability === weather ? weatherNow(ctx, state) : capability === tasks ? lists.read(ctx, item.entity) : calendarNow(ctx, item)).catch(() => null);
      return keys.has(key) ? [{ key, capability, value }] : [];
    }
    const members = membersOf(item);
    const own = keys.has(key) ? item.resource.capabilities.filter((name) => !Object.hasOwn(kindOf, name)) : [];
    const target = state && climateTarget(state, place.unit);
    return [
      ...own.map((name) => ({
        key,
        capability: name,
        value: state ? entityReport(name, state, { unit: place.unit, precision: precisions.get(item.entity), members, picture: (value) => picture(ctx, value) }) : null
      })),
      ...item.parts.filter((part) => keys.has(partKey(item, part))).map((part) => ({
        key: partKey(item, part),
        capability: part.capability,
        value: state && available(state) ? partReport(part.name, state, target, icons) : null
      }))
    ];
  }
  async function reports(ctx, items, keys) {
    const all = [...items];
    const found = [];
    while (all.length) found.push(...(await Promise.all(all.splice(0, 6).map((item) => reportsOf(ctx, item, keys)))).flat());
    return found;
  }
  async function followInUse(ctx) {
    const items = new Set([...used].flatMap((key) => byKey.get(key.split("#")[0]) ?? []));
    const wanted = new Set([...items].map(({ entity }) => entity));
    groups = /* @__PURE__ */ new Map();
    for (const item of items) for (const member of item.members ?? []) {
      if (!known.has(member)) continue;
      wanted.add(member);
      groups.set(member, (groups.get(member) ?? /* @__PURE__ */ new Set()).add(item));
    }
    await feed.follow(ctx, wanted, (entity) => known.get(entity)?.size ?? 0);
    await followLists(ctx);
  }
  var followLists = (ctx) => lists.follow(ctx, new Set(listsInUse().filter(({ entity }) => {
    const state = feed.states.get(entity);
    return state && available(state);
  }).map(({ entity }) => entity)));
  var listsInUse = () => [...used].flatMap((key) => byKey.get(key) ?? []).filter(({ resource }) => resource.capabilities[0] === tasks);
  function chooser(settings, areaOf) {
    const [areas, labels, include, exclude] = [settings.areas, settings.labels, settings.include, settings.exclude].map(picked);
    return (entry, state, capability) => {
      if (exclude.has(entry.id)) return false;
      if (include.has(entry.id)) return true;
      const kind = kindOf2(entry.entity_id);
      if (kind && settings[kind] === false) return false;
      if (settings.bringIn === "areas" && !areas.has(areaOf(entry) ?? "")) return false;
      if (settings.bringIn === "labels" && !entry.labels?.some((label) => labels.has(label))) return false;
      if (!isSensorCapability(capability)) return true;
      if (entry.hidden_by != null && !settings.hidden) return false;
      return entry.entity_category == null || settings.diagnostic === true || entry.entity_category === "diagnostic" && state.attributes.device_class === "battery";
    };
  }
  async function relabel(ctx, item, state) {
    const capabilities = capabilitiesOf(state, item.resource.capabilities[0]);
    if (!capabilities.length && isSensor(item.entity)) {
      await ctx.resources.reload();
      return;
    }
    const before = new Map(resourcesOf(item).map((resource) => [resource.key, JSON.stringify(resource)]));
    const count = before.size;
    item.resource = { ...describe(item.resource.key, state, capabilities.length ? capabilities : item.resource.capabilities, item.area), ...item.resource.timed ? { timed: true } : {} };
    if (!isSensor(item.entity) && available(state)) {
      item.parts = deviceParts(state);
      const members = groupMembers(state);
      if (members?.join() !== item.members?.join()) {
        item.members = members;
        await followInUse(ctx);
      }
    }
    const changed2 = resourcesOf(item).filter((resource) => before.get(resource.key) !== JSON.stringify(resource));
    for (const { key } of resourcesOf(item)) before.delete(key);
    total += resourcesOf(item).length - count;
    if (total > mostResources) return ctx.resources.reload();
    if (changed2.length) await ctx.resources.upsert(changed2);
    if (before.size) await ctx.resources.retire([...before.keys()]);
  }
  async function call(ctx, item, service) {
    const entry = await ask(ctx, { type: "config/entity_registry/get", entity_id: item.entity }, { timeoutMs: 2e3 }).then(({ answer }) => answer.result, () => void 0);
    if (entry?.id !== item.resource.key || entry.entity_id !== item.entity || entry.disabled_by !== null) return "declined";
    try {
      await ask(ctx, { type: "call_service", ...service, target: { entity_id: item.entity } }, { timeoutMs: 4e3 });
      return "accepted";
    } catch (error) {
      if (error instanceof HomeAssistantError && notDone.has(error.code)) return "declined";
      throw error;
    }
  }
  async function list(ctx) {
    const { settings } = ctx;
    if (!connected) {
      await connect(ctx);
      connected = true;
    }
    const config = (await ask(ctx, { type: "get_config" })).answer.result;
    if (config.state !== void 0 && config.state !== "RUNNING") throw new Error("Home Assistant is still starting.");
    registryEvents ??= (await ask(ctx, { type: "subscribe_events", event_type: "entity_registry_updated" })).id;
    const optional = (answer2) => answer2.catch((error) => {
      if (error instanceof HomeAssistantError) return [];
      throw error;
    });
    const [entries, areas, labels, devices, shown, drawn] = await Promise.all([
      listed(ctx, { type: "config/entity_registry/list" }, "result", ["id", "entity_id", "disabled_by", "entity_category", "hidden_by", "area_id", "device_id", "labels"]),
      optional(listed(ctx, { type: "config/area_registry/list" }, "result", ["area_id", "name"])),
      optional(listed(ctx, { type: "config/label_registry/list" }, "result", ["label_id", "name"])),
      optional(listed(ctx, { type: "config/device_registry/list" }, "result", ["id", "area_id", "parent_device_id"])),
      optional(listed(ctx, { type: "config/entity_registry/list_for_display" }, "result.entities", ["ei", "dp"])),
      // Home Assistant's own icons for mode options (HAK-301).
      ask(ctx, { type: "frontend/get_icons", category: "entity_component", integration: ["climate", "fan"] }).then(({ answer: answer2 }) => answer2.result, () => void 0)
    ]);
    icons = modeIcons(drawn);
    precisions = new Map(shown.flatMap(({ ei, dp }) => dp === void 0 ? [] : [[ei, dp]]));
    let timeZone = String(config.time_zone);
    try {
      ctx.time.date(0, timeZone);
    } catch {
      timeZone = "UTC";
    }
    const name = typeof config.location_name === "string" ? config.location_name.trim().slice(0, 80) : "";
    place = { timeZone, unit: config.unit_system?.temperature === "\xB0F" ? "\xB0F" : "\xB0C", name: name || null };
    const registered = new Map(entries.map((entry) => [entry.entity_id, entry]));
    const areaNames = new Map(areas.map((area) => [area.area_id, area.name.trim()]));
    const deviceAreas = new Map(devices.map((device) => [device.id, device.area_id]));
    for (const { id, area_id, parent_device_id } of devices) if (area_id == null && parent_device_id) deviceAreas.set(id, deviceAreas.get(parent_device_id) ?? null);
    const areaOf = (entry) => entry.area_id ?? deviceAreas.get(entry.device_id ?? "") ?? void 0;
    const chosen = chooser(settings, areaOf);
    const devicesFound = [];
    const sensors = [];
    const entities = [];
    const add = (item) => (isSensor(item.entity) ? sensors : devicesFound).push(item);
    const small = entries.length <= smallHome;
    const seen = /* @__PURE__ */ new Set();
    const answer = await ask(ctx, { type: "get_states" }, { list: "result", fields: ["entity_id", "state", "attributes", "last_changed", "last_updated"] });
    for await (const page2 of answer.pages()) for (const state of page2) {
      const entry = registered.get(state.entity_id);
      if (!entry || entry.disabled_by || !mapped(state.entity_id)) continue;
      seen.add(state.entity_id);
      const before = known.get(state.entity_id);
      const capabilities = capabilitiesOf(state, before?.resource.capabilities[0]);
      const capability = capabilities[0];
      if (!capability) continue;
      entities.push({ id: entry.id, entity: state.entity_id, name: entityLabel(state) });
      if (!chosen(entry, state, capability)) continue;
      const area = settings.names === "area" ? areaNames.get(areaOf(entry) ?? "") : void 0;
      noted(state);
      if (small) feed.offer(state);
      add({
        entity: state.entity_id,
        area,
        size: JSON.stringify(state.attributes).length + 100,
        members: groupMembers(state),
        parts: before && before.resource.key === entry.id && !available(state) ? before.parts : deviceParts(state),
        resource: { ...describe(entry.id, state, capabilities, area), ...fetched.has(capability) ? { timed: true } : {} }
      });
    }
    for (const item of known.values()) {
      const entry = registered.get(item.entity);
      if (!seen.has(item.entity) && entry?.id === item.resource.key && !entry.disabled_by) add(item);
    }
    sensors.sort((a, b) => a.entity < b.entity ? -1 : 1);
    const all = /* @__PURE__ */ new Map();
    let page = [];
    let count = 0;
    let left = 0;
    for (const item of [...devicesFound, ...sensors]) {
      const resources = resourcesOf(item);
      if (count + resources.length > mostResources) {
        left++;
        continue;
      }
      count += resources.length;
      all.set(item.entity, item);
      page.push(...resources);
      if (page.length < 500) continue;
      await ctx.resources.upsert(page);
      page = [];
    }
    if (left) ctx.log("warn", `Haku lists ${mostResources} resources, so ${left} entities were left out. Choose what to bring in under Settings.`);
    known = all;
    total = count;
    byKey = new Map([...all.values()].map((item) => [item.resource.key, item]));
    directory = {
      areas: areas.map((area) => ({ id: area.area_id, name: area.name })),
      labels: labels.map((label) => ({ id: label.label_id, name: label.name })),
      entities
    };
    return page;
  }
  async function hear(ctx, event, changed2, pulses) {
    if (event.type === "open") {
      await authenticate(ctx);
      await ctx.resources.reload();
    }
    if (event.type === "closed" || event.type === "dropped") {
      feed.forget();
      lists.forget();
      changed2.clear();
      pulses.length = 0;
      if (event.type === "closed") registryEvents = void 0;
    }
    if (event.type === "skipped") for (const item of listsInUse()) changed2.add(item);
    if (event.type !== "message" || typeof event.data !== "string") return;
    const said = JSON.parse(event.data);
    if (said.type === "auth_invalid") await refused(ctx);
    if (said.type !== "event" || !said.event) return;
    if (said.event.event_type) {
      const { action, entity_id: entity, changes = {} } = said.event.data;
      if (mapped(entity) && (action !== "update" || Object.keys(changes).some((field) => listFields.includes(field)))) await ctx.resources.reload();
      return;
    }
    if (said.event.items) {
      const item = known.get(lists.changed(said.id) ?? "");
      if (item) changed2.add(item);
      return;
    }
    const heard = [];
    feed.take(said.id, said.event, (entity, state) => {
      const item = known.get(entity);
      if (item) heard.push([item, state]);
    });
    for (const [item, state] of heard) {
      if (state) {
        noted(state);
        await relabel(ctx, item, state);
      }
      changed2.add(item);
      for (const group of groups.get(item.entity) ?? []) changed2.add(group);
      if (item.resource.capabilities[0] === sensorState) pulses.push(...await reportsOf(ctx, item, used));
    }
  }
  var { identify, catalog, refresh, follow, message, invoke, history, calendar: calendar2, options: options2 } = defineRuntimeModule({
    identify: whatAnswers,
    // Empty until the Owner signs in. The connection saves without it.
    catalog: async (ctx) => canSignIn(ctx) ? list(ctx) : [],
    async refresh(ctx, keys) {
      return reports(ctx, new Set(keys.flatMap((key) => byKey.get(key.split("#")[0]) ?? [])), new Set(keys));
    },
    async follow(ctx, keys) {
      used = new Set(keys);
      if (connected) await followInUse(ctx);
    },
    async message(ctx, events) {
      const changed2 = /* @__PURE__ */ new Set();
      const pulses = [];
      for (const event of events) await hear(ctx, event, changed2, pulses);
      if (listsInUse().some((item) => changed2.has(item))) await followLists(ctx);
      return [...pulses, ...await reports(ctx, [...changed2].filter((item) => item.resource.capabilities[0] !== sensorState), used)];
    },
    async invoke(ctx, { key, capability, action, args }) {
      const turn = capability === tasks ? `${key}#${args.item}` : key;
      if (busy.has(turn)) return "declined";
      const [id, partName] = key.split("#");
      const item = byKey.get(id);
      const state = item && feed.states.get(item.entity);
      if (!item || !state || !available(state)) return "declined";
      let target = item;
      let service;
      if (partName !== void 0) {
        const part = item.parts.find(({ name, capability: own }) => name === partName && own === capability);
        service = part && partService(part.name, action, args, state, climateTarget(state, place.unit));
      } else if (!item.resource.capabilities.includes(capability)) return "declined";
      else if (action === "setMemberPower") {
        const { member, isOn } = args;
        const found = memberCapabilities.has(capability) && Object.keys(args).length === 2 && typeof isOn === "boolean" ? item.members?.map((entity) => known.get(entity)).find((other) => other?.resource.key === member) : void 0;
        const memberState = found && feed.states.get(found.entity);
        if (!found?.resource.capabilities.includes(controlPower) || !memberState || !available(memberState)) return "declined";
        target = found;
        service = controlService(controlPower, "setPower", { isOn }, memberState);
      } else if (capability === tasks) service = lists.service(state, action, args);
      else service = serviceFor({ capability, action, args }, state, place.unit, lastModes.get(item.entity));
      if (!service) return "declined";
      busy.add(turn);
      try {
        return await call(ctx, target, service);
      } finally {
        busy.delete(turn);
      }
    },
    async history(ctx, { key, kind, window: span, resolution, maxItems }) {
      const item = byKey.get(key);
      if (!item?.resource.capabilities.some((name) => Object.hasOwn(kindOf, name) && kindOf[name] === kind)) return null;
      const window = { start: Date.parse(span.start), end: Date.parse(span.end) };
      const observed = Math.min(ctx.now(), window.end);
      const range = { start_time: new Date(window.start).toISOString(), end_time: new Date(observed).toISOString() };
      const unitOf = feed.states.get(item.entity)?.attributes.unit_of_measurement;
      const unit = typeof unitOf === "string" ? unitOf.trim().slice(0, 16) : "";
      const known2 = { coverage: observed > window.start ? [{ start: span.start, end: iso(observed) }] : [], asOf: iso(observed) };
      if (kind === "delta") {
        const period = resolution === "day" || resolution === "hour" ? resolution : "5minute";
        const rows2 = await listed(
          ctx,
          { type: "recorder/statistics_during_period", ...range, statistic_ids: [item.entity], period, types: ["change"] },
          `result.${item.entity}`,
          ["start", "end", "change"]
        );
        return { unit, buckets: deltasFrom(rows2, window, observed).slice(-maxItems), ...known2 };
      }
      const rows = (await listed(ctx, {
        type: "history/history_during_period",
        ...range,
        entity_ids: [item.entity],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
        include_start_time_state: true
      }, `result.${item.entity}`, ["s", "lu", "lc"])).map((row) => historyRow(row, window.start));
      if (kind === "state") return { unit: "", intervals: intervalsFrom(rows, window, observed).slice(-maxItems), ...known2 };
      if (kind === "sample") return { unit, samples: samplesFrom(rows, window, observed, maxItems), ...known2 };
      return { unit, buckets: envelopeFrom(rows, window, observed, bucketWidth(window, resolution, maxItems)), ...known2 };
    },
    async calendar(ctx, { key, start, end, zone }) {
      const item = byKey.get(key);
      if (!item) return null;
      const at = (time2) => /^\d{4}-\d{2}-\d{2}$/.test(time2) ? ctx.time.midnight(time2, zone) : time2;
      const events = await eventsBetween(ctx, item.entity, at(start), at(end));
      return {
        // One entry without real times would have Haku refuse them all.
        events: events.filter((event) => Date.parse(event.end) >= Date.parse(event.start)).map((event) => {
          const allDay = event.start.length === 10 && event.end.length === 10;
          return {
            id: typeof event.uid === "string" ? [event.uid, event.recurrence_id ?? "", event.start].join("/") : [event.summary, event.start, event.end].join("/"),
            title: typeof event.summary === "string" ? event.summary : "",
            start: at(event.start),
            end: at(event.end),
            allDay,
            ...allDay ? { startDate: event.start, endDate: event.end } : {},
            location: typeof event.location === "string" ? event.location : null
          };
        })
      };
    },
    /** Areas and labels by name, and entities by name or id. An empty search lists every area or label, and no entities. */
    options(_ctx, key, { query }) {
      const text = query.trim().toLowerCase();
      const found = (items, also = () => false) => items.filter((item) => item.name.toLowerCase().includes(text) || also(item)).sort((a, b) => Number(!a.name.toLowerCase().startsWith(text)) - Number(!b.name.toLowerCase().startsWith(text)) || (a.name < b.name ? -1 : 1)).slice(0, 50);
      if (key === "areas" || key === "labels") return found(directory[key]).map(({ id, name }) => ({ value: id, label: name }));
      if (!text) return [];
      return found(directory.entities, ({ entity }) => entity.includes(text)).map(({ id, name, entity }) => ({ value: id, label: name.slice(0, 120), detail: entity.slice(0, 120) }));
    }
  });
  return __toCommonJS(module_exports);
})();
