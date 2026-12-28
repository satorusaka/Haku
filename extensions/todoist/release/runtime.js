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

  // src/account.ts
  var doneForMs = 7 * 24 * 60 * 60 * 1e3;
  var idOf = ({ id, due }) => due?.is_recurring ? `${id}@${due.date.replace(/[-:]|\.\d+/g, "")}` : id;
  function createAccount() {
    let user;
    const projects = /* @__PURE__ */ new Map();
    const sections = /* @__PURE__ */ new Map();
    const open = /* @__PURE__ */ new Map();
    const finished = /* @__PURE__ */ new Map();
    const byOrder = (items) => items.sort((a, b) => a.child_order - b.child_order);
    function inTree(items, top = byOrder) {
      const ids = new Set(items.map(({ id }) => id));
      const children = /* @__PURE__ */ new Map();
      const roots = [];
      for (const item of items) {
        if (!item.parent_id || !ids.has(item.parent_id)) roots.push(item);
        else children.set(item.parent_id, [...children.get(item.parent_id) ?? [], item]);
      }
      const walk = (item) => [item, ...byOrder(children.get(item.id) ?? []).flatMap(walk)];
      return top(roots).flatMap(walk);
    }
    return {
      /** Takes in an answer of the sync endpoint. */
      apply(changes, now) {
        if (changes.full_sync) for (const kept of [projects, sections, open]) kept.clear();
        user = changes.user?.id ?? user;
        const gone = (item) => item.is_deleted || item.is_archived === true;
        for (const project of changes.projects ?? []) gone(project) ? projects.delete(project.id) : projects.set(project.id, project);
        for (const section of changes.sections ?? []) gone(section) ? sections.delete(section.id) : sections.set(section.id, section);
        for (const task of changes.items ?? []) {
          open.delete(task.id);
          if (task.is_deleted) for (const [id, done] of finished) {
            if (done.task.id === task.id) finished.delete(id);
          }
          else if (task.checked) finished.set(idOf(task), { task, at: Date.parse(task.completed_at ?? "") || now, moved: false });
          else {
            open.set(task.id, task);
            finished.delete(idOf(task));
          }
        }
        for (const [id, { at }] of finished) if (at < now - doneForMs) finished.delete(id);
      },
      /** Tasks finished before Haku connected. Earlier dates of a repeating task are left out: they can't be unticked. */
      remember(tasks) {
        for (const task of tasks) {
          const at = Date.parse(task.completed_at ?? "");
          if (at && !open.has(task.id) && !finished.has(idOf(task))) finished.set(idOf(task), { task, at, moved: false });
        }
      },
      openTask(id) {
        const task = open.get(id.split("@")[0]);
        return task && idOf(task) === id ? task : void 0;
      },
      finishedTask: (id) => finished.get(id),
      /** Shows a change Todoist accepted. Its own answer comes after, and wins. */
      finish(task, at) {
        open.delete(task.id);
        finished.set(idOf(task), { task, at, moved: task.due?.is_recurring === true });
      },
      reopen(task) {
        finished.delete(idOf(task));
        open.set(task.id, { ...task, checked: false });
      },
      /** The Inbox first, then your own projects and those of each team, in Todoist's order. */
      projects() {
        const place = ({ inbox_project, workspace_id }) => inbox_project ? 0 : workspace_id ? 2 : 1;
        return inTree([...projects.values()], (roots) => roots.sort((a, b) => place(a) - place(b) || Number(a.workspace_id ?? 0) - Number(b.workspace_id ?? 0) || a.child_order - b.child_order));
      },
      /** The tasks of these projects as Todoist lists them: without a section first, then section by section. */
      tasks(wanted) {
        const lists2 = new Map(wanted.map((id) => [id, []]));
        for (const task of open.values()) lists2.get(task.project_id)?.push(task);
        const section = ({ section_id }) => section_id === null ? -Infinity : sections.get(section_id)?.section_order ?? -Infinity;
        return {
          open: [...lists2.values()].flatMap((tasks) => inTree(tasks, (roots) => roots.sort((a, b) => (section(a) === section(b) ? 0 : section(a) - section(b)) || a.child_order - b.child_order))),
          finished: [...finished].filter(([, { task }]) => lists2.has(task.project_id)).map(([id, { task, at }]) => ({ id, task, at }))
        };
      },
      /** Whether someone else has to do it, in a shared project. */
      isOthers: ({ responsible_uid }) => Boolean(responsible_uid) && responsible_uid !== user
    };
  }

  // src/report.ts
  var most = { tasks: 80, done: 20 };
  var hour = 60 * 60 * 1e3;
  function plain(content) {
    const text = content.replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1").replace(/(\*\*|__|~~|`)(?=\S)(.+?)(?<=\S)\1/g, "$2").replace(/(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])/g, "$1").replace(/(?<![\w_])_(?=\S)([^_]+?)(?<=\S)_(?![\w_])/g, "$1").replace(/[\p{Cc}\p{Cs}]/gu, (found) => found.length > 1 ? found : " ").trim();
    if (text.length <= 120) return text;
    return text.slice(0, 120).replace(/[\ud800-\udbff]$/, "").trimEnd();
  }
  function dueDates(zone) {
    const days = /* @__PURE__ */ new Map();
    function day(date) {
      let found = days.get(date);
      if (!found) {
        const wall = Date.parse(`${date}T00:00:00Z`);
        const next = new Date(wall + 24 * hour).toISOString().slice(0, 10);
        const start = Date.parse(zone.midnight(date));
        days.set(date, found = { start, early: wall - start, late: wall + 24 * hour - Date.parse(zone.midnight(next)) });
      }
      return found;
    }
    function at(time, offset) {
      const minutes = Math.abs(offset) / 6e4;
      const two = (value) => String(Math.floor(value)).padStart(2, "0");
      return `${new Date(time + offset).toISOString().slice(0, 19)}${offset < 0 ? "-" : "+"}${two(minutes / 60)}:${two(minutes % 60)}`;
    }
    return (due) => {
      const [, date, clock, utc] = /^(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d:\d\d)(?:\.\d+)?(Z)?)?$/.exec(due?.date ?? "") ?? [];
      if (!date || !Number.isFinite(Date.parse(date))) return { due: null, timed: false };
      if (!clock) return { due: date, timed: false };
      const written = Date.parse(`${date}T${clock}Z`);
      if (!Number.isFinite(written)) return { due: null, timed: false };
      if (utc) {
        const { start, early: early2, late: late2 } = day(zone.date(written));
        return { due: at(written, written - start < 3 * hour ? early2 : late2), timed: true };
      }
      const { early, late } = day(date);
      const offset = clock < "03" ? early : late;
      return { due: at(written - offset, offset), timed: true };
    };
  }
  function report(account2, projects, dates, wanted = () => true) {
    const { open, finished } = account2.tasks(projects);
    const shown = (task) => !task.content.startsWith("* ") && wanted(task);
    const done = finished.filter(({ task }) => shown(task)).sort((a, b) => b.at - a.at).slice(0, most.done);
    const left = open.filter(shown);
    let kept = left.map((task) => ({ task, ...dates(task.due) }));
    if (kept.length > most.tasks - done.length) {
      const time = (due) => due === null ? Infinity : Date.parse(due);
      const first = new Set(kept.map((item, index) => ({ item, index, time: time(item.due) })).sort((a, b) => a.time === b.time ? a.index - b.index : a.time - b.time).slice(0, most.tasks - done.length).map(({ item }) => item));
      kept = kept.filter((item) => first.has(item));
    }
    const title = (task) => plain(task.content) || "Untitled";
    return {
      items: [
        ...kept.map(({ task, due, timed }) => ({ id: idOf(task), title: title(task), done: false, due, timed })),
        ...done.map(({ id, task, at }) => ({ id, title: title(task), done: true, ...dates(task.due), doneAt: new Date(at).toISOString() }))
      ],
      open: Math.min(1e4, left.length)
    };
  }

  // src/module.ts
  var capability = "tasks.list.v1";
  var everything = "all";
  var api = "https://api.todoist.com/api/v1";
  var resources = ["user", "projects", "sections", "items"];
  var recentMs = 3e3;
  var account = createAccount();
  var token = "*";
  var readAt = -Infinity;
  var waitUntil = -Infinity;
  var historyRead = false;
  var listed = "";
  var asked = 0;
  var taken = 0;
  async function read(ctx, response) {
    if (response.ok) return response.json();
    if (response.status === 401 || response.status === 403) throw ctx.keyRejected("Todoist doesn\u2019t accept this API token.");
    if (response.status === 429) {
      waitUntil = ctx.now() + Math.min(900, Math.max(15, Number(response.headers["retry-after"]) || 60)) * 1e3;
      throw new Error("Todoist is getting too many requests. Haku tries again in a while.");
    }
    throw new Error(`Todoist answered ${response.status}.`);
  }
  async function sync(ctx, command) {
    if (ctx.now() < waitUntil) throw new Error("Todoist is getting too many requests. Haku tries again in a while.");
    const order = ++asked;
    const uuid = crypto.randomUUID();
    const response = await ctx.fetch(`${api}/sync`, {
      method: "POST",
      headers: { authorization: `Bearer ${ctx.secret("token")}`, "content-type": "application/json" },
      body: JSON.stringify({ sync_token: token, resource_types: resources, ...command ? { commands: [{ ...command, uuid }] } : {} })
    });
    if (response.status === 400) token = "*";
    const changes = await read(ctx, response);
    const status = changes.sync_status?.[uuid];
    const refused = command && status !== "ok" ? (typeof status === "object" ? status.error : void 0) ?? "no reason given" : void 0;
    return {
      refused,
      take() {
        if (order < taken) return;
        taken = order;
        token = changes.sync_token;
        readAt = ctx.now();
        account.apply(changes, readAt);
      }
    };
  }
  async function update(ctx) {
    if (ctx.now() - readAt >= recentMs) (await sync(ctx)).take();
  }
  async function readHistory(ctx) {
    const url = new URL(`${api}/tasks/completed/by_completion_date`);
    const until = ctx.now();
    url.search = new URLSearchParams({ since: new Date(until - doneForMs).toISOString(), until: new Date(until).toISOString(), limit: "200" }).toString();
    try {
      const { items } = await read(ctx, await ctx.fetch(url, { headers: { authorization: `Bearer ${ctx.secret("token")}` } }));
      account.remember(items);
    } catch (error) {
      ctx.log("warn", `Tasks finished before now don\u2019t show: ${error.message}`);
    }
  }
  var lists = () => [
    { key: everything, label: "All tasks" },
    ...account.projects().map(({ id, name }) => ({ key: id, label: name.trim().slice(0, 120) || "Untitled" }))
  ].map((list, order) => ({ ...list, order, icon: "checklist", capabilities: [capability] }));
  function change(id, done, now) {
    if (done) {
      const task2 = account.openTask(id);
      return task2 && { command: { type: "item_close", args: { id: task2.id } }, show: () => account.finish(task2, now) };
    }
    const found = account.finishedTask(id);
    if (!found) return void 0;
    const { task, moved } = found;
    return {
      command: moved ? { type: "item_update_date_complete", args: { id: task.id, due: task.due, is_forward: 0 } } : { type: "item_uncomplete", args: { id: task.id } },
      show: () => account.reopen(task)
    };
  }
  var { catalog, refresh, invoke } = defineRuntimeModule({
    async catalog(ctx) {
      await update(ctx);
      if (!historyRead) {
        historyRead = true;
        await readHistory(ctx);
      }
      const found = lists();
      listed = JSON.stringify(found);
      return found;
    },
    async refresh(ctx, keys) {
      await update(ctx);
      if (JSON.stringify(lists()) !== listed) await ctx.resources.reload().catch(() => {
      });
      const dates = dueDates(ctx.time);
      const projects = account.projects().map(({ id }) => id);
      return keys.map((key) => ({
        key,
        capability,
        value: key === everything ? report(account, projects, dates, (task) => !account.isOthers(task)) : projects.includes(key) ? report(account, [key], dates) : null
      }));
    },
    async invoke(ctx, { action, args }) {
      const { item, done } = args;
      if (action !== "setDone" || typeof item !== "string" || typeof done !== "boolean") return "declined";
      const wanted = change(item, done, ctx.now());
      if (!wanted) return (done ? account.finishedTask(item) : account.openTask(item)) ? "accepted" : "declined";
      const answer = await sync(ctx, wanted.command);
      if (answer.refused === void 0) wanted.show();
      else ctx.log("warn", `Todoist didn\u2019t change the task: ${answer.refused}`);
      answer.take();
      await ctx.resources.reload().catch(() => {
      });
      return answer.refused === void 0 ? "accepted" : "declined";
    }
  });
  return __toCommonJS(module_exports);
})();
