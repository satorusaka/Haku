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
    calendar: () => calendar,
    catalog: () => catalog,
    check: () => check,
    invoke: () => invoke,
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
  var day = 24 * 60 * 60 * 1e3;
  var most = 500;
  var read = (ctx, id, days, maxItems) => {
    const now = ctx.now();
    return ctx.readCalendar(ctx.address("calendars", id), { start: new Date(now).toISOString(), end: new Date(now + days * day).toISOString(), maxItems });
  };
  async function upcoming(ctx, id) {
    const { ok, status, events: events2 } = await read(ctx, id, 7, 40);
    if (!ok) throw new Error(status === 401 ? "its password no longer works." : `its link answered ${status}.`);
    return { events: events2.map(({ title, start, end, allDay }) => ({ title: title.slice(0, 200), start, end, allDay })) };
  }
  var readUpcoming = /* @__PURE__ */ new Map();
  var eventsMs = 15 * 60 * 1e3;
  async function events(ctx, id) {
    const kept = readUpcoming.get(id);
    if (kept && ctx.now() - kept.at < eventsMs) return kept.value;
    const value = await upcoming(ctx, id);
    readUpcoming.set(id, { at: ctx.now(), value });
    return value;
  }
  async function toDo(ctx, id) {
    const { ok, status, items, open } = await ctx.readTasks(ctx.address("calendars", id));
    if (!ok) throw new Error(status === 401 ? "its password no longer works." : `its server answered ${status}.`);
    return { items, open };
  }
  var list = "tasks.list.v1";
  var isList = (ctx, key) => ctx.settings.calendars?.some(({ id, tasks }) => id === key && tasks) ?? false;
  var { catalog, refresh, calendar, invoke, check } = defineRuntimeModule({
    catalog: (ctx) => (ctx.settings.calendars ?? []).map(({ id, label, color, tasks }, order) => ({
      key: id,
      label,
      order,
      ...tasks ? { icon: "checklist", capabilities: [list] } : { ...color ? { color } : {}, icon: "calendar_month", capabilities: ["calendar.events.v1"] }
    })),
    async refresh(ctx, keys) {
      const reports = [];
      const problems = [];
      const names = new Map(ctx.settings.calendars?.map(({ id, label }) => [id, label]));
      for (let start = 0; start < keys.length; start += together) {
        const some = keys.slice(start, start + together);
        const answers = await Promise.allSettled(some.map((key) => isList(ctx, key) ? toDo(ctx, key) : events(ctx, key)));
        answers.forEach((answer, index) => {
          const key = some[index];
          if (answer.status === "fulfilled") reports.push({ key, capability: isList(ctx, key) ? list : "calendar.events.v1", value: answer.value });
          else problems.push(`${names.get(key) ?? "A calendar"}: ${answer.reason.message}`);
        });
      }
      if (!reports.length && problems[0]) throw new Error(problems[0]);
      for (const problem of problems) ctx.log("warn", problem);
      return reports;
    },
    async invoke(ctx, { key, capability, action, args }) {
      if (capability !== list || action !== "setDone" || !isList(ctx, key)) return "declined";
      const { ok, status } = await ctx.setTaskDone(ctx.address("calendars", key), String(args.item), args.done === true);
      if (!ok) ctx.log("warn", `${ctx.settings.calendars?.find(({ id }) => id === key)?.label}: ${status === 403 ? "you may only read this list." : status === 404 ? "the task is gone." : `its server answered ${status}.`}`);
      await ctx.resources.reload().catch(() => {
      });
      return ok ? "accepted" : "declined";
    },
    calendar: (ctx, { key, start, end, zone, maxItems }) => ctx.readCalendar(ctx.address("calendars", key), { start, end, zone, maxItems }),
    async check(ctx, { id }) {
      let found;
      try {
        found = await read(ctx, id, 365, most);
      } catch (error) {
        throw /didn't answer with a calendar/.test(error.message) ? new Error("This isn\u2019t a calendar link.") : error;
      }
      if (!found.ok) throw new Error("This link doesn\u2019t work. Copy it again.");
      const count = found.events.length;
      return { label: found.name, detail: found.truncated ? `more than ${most} events` : count ? `${count} event${count === 1 ? "" : "s"}` : "no events yet" };
    }
  });
  return __toCommonJS(module_exports);
})();
