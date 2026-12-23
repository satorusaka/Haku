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
    check: () => check,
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

  // ../../packages/sdk/src/extension.ts
  function defineCapability(definition) {
    return definition;
  }

  // src/capability.ts
  var text = (maxLength, more = {}) => ({ type: "string", maxLength, ...more });
  var story = {
    title: text(160),
    source: text(80),
    /** When the feed says it was published, or null when it doesn't. */
    at: text(32, { nullable: true }),
    image: text(500, { nullable: true, format: "picture" })
  };
  var headlines = defineCapability({
    name: "haku.feeds.headlines.v1",
    report: {
      type: "object",
      required: ["name", "title", "source", "at", "image", "summary", "items"],
      properties: {
        name: text(80),
        ...story,
        summary: text(240),
        items: { type: "array", maxItems: 20, items: { type: "object", required: ["title", "source", "at", "image"], properties: story } }
      }
    },
    actions: {}
  });

  // src/feed.ts
  var named = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    rsquo: "\u2019",
    lsquo: "\u2018",
    ldquo: "\u201C",
    rdquo: "\u201D",
    ndash: "\u2013",
    mdash: "\u2014",
    hellip: "\u2026",
    eacute: "\xE9",
    egrave: "\xE8",
    agrave: "\xE0",
    ccedil: "\xE7",
    ouml: "\xF6",
    auml: "\xE4",
    uuml: "\xFC",
    szlig: "\xDF",
    pound: "\xA3",
    euro: "\u20AC",
    copy: "\xA9",
    reg: "\xAE",
    trade: "\u2122",
    middot: "\xB7",
    bull: "\u2022"
  };
  function decode(text2) {
    return text2.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,8});/gi, (whole, name) => {
      if (name[0] !== "#") return named[name] ?? whole;
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 1114111 && !(code >= 55296 && code <= 57343) ? String.fromCodePoint(code) : "";
    });
  }
  function inside(xml, ...names) {
    for (const name of names) {
      const open = new RegExp(`<${name}(?:\\s[^>]*)?>`).exec(xml);
      if (!open || open[0].endsWith("/>")) continue;
      const start = open.index + open[0].length;
      const end = xml.indexOf(`</${name}>`, start);
      if (end < 0) continue;
      const held = xml.slice(start, Math.min(end, start + 12e3));
      const data = /^\s*<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)/.exec(held);
      const text2 = data ? data[1] : decode(held);
      if (text2.trim()) return text2;
    }
    return "";
  }
  function plain(html, most) {
    const text2 = decode(html.slice(0, 6e3).replace(/<(script|style)[\s\S]*?(?:<\/\1>|$)/gi, " ").replace(/<\/?[a-z!][^>]*(?:>|$)/gi, " ")).replace(/[\s\p{Cc}]+/gu, " ").replace(/ ([.,;:!?])/g, "$1").trim();
    if (text2.length <= most) return text2;
    const cut = text2.slice(0, most - 1);
    const word = cut.lastIndexOf(" ");
    return (word > most * 0.6 ? cut.slice(0, word) : cut.replace(/[\ud800-\udbff]$/, "")).replace(/[\s.,;:–—-]+$/, "") + "\u2026";
  }
  var attribute = (element, name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(element)?.slice(1).find((value) => value !== void 0);
  function address(value) {
    const url = decode(value ?? "").trim().replace(/^http:/i, "https:").replace(/^\/\//, "https://");
    return /^https:\/\/[^\s"'<>]+$/i.test(url) && url.length <= 500 && !/\.svg(?:\?|$)/i.test(url) ? url : null;
  }
  function picture(story2, words) {
    let best = null;
    let widest = -1;
    for (const [element] of story2.matchAll(/<(?:media:content|media:thumbnail|enclosure|itunes:image)\s[^>]*>/g)) {
      const type = attribute(element, "type") ?? attribute(element, "medium") ?? "image";
      const width = Number(attribute(element, "width") ?? 0) || 0;
      if (!type.startsWith("image") || width && width < 100 || width <= widest) continue;
      const url = address(attribute(element, "url") ?? attribute(element, "href"));
      if (url) [best, widest] = [url, width];
    }
    if (best) return best;
    const html = words + inside(story2, "content:encoded");
    for (const [element] of html.matchAll(/<img\s[^>]*>/gi)) {
      const [width, height] = ["width", "height"].map((name) => parseInt(attribute(element, name) ?? "", 10));
      const url = address(attribute(element, "src"));
      if (url && !(width < 100) && !(height < 60)) return url;
    }
    return null;
  }
  function published(story2, now) {
    const at = Date.parse(inside(story2, "pubDate", "published", "updated", "dc:date").trim());
    return Number.isNaN(at) ? null : new Date(Math.min(at, now)).toISOString();
  }
  function readFeed(xml, now, most = 20) {
    const start = xml.search(/<(?:rss|feed|rdf:RDF)[\s>]/i);
    if (start < 0 || start > 5e3) return null;
    const kind = /<(item|entry)[\s>]/.exec(xml);
    const open = new RegExp(`<${kind?.[1]}[\\s>]`, "g");
    const close = `</${kind?.[1]}>`;
    const stories = [];
    open.lastIndex = kind?.index ?? 0;
    for (let at = kind && open.exec(xml); at && stories.length < most; at = open.exec(xml)) {
      const end = xml.indexOf(close, at.index);
      if (end < 0) break;
      open.lastIndex = end;
      const story2 = xml.slice(at.index, end);
      const html = inside(story2, "description", "summary", "content:encoded", "content", "media:description");
      const words = plain(html, 240).replace(/\s*The post .{0,200} appeared first on .{0,80}$/, "");
      const title = plain(inside(story2, "title", "media:title"), 160) || plain(html, 160);
      if (!title) continue;
      const repeats = words.length < 20 || title.startsWith(words.slice(0, 60)) || words.startsWith(title);
      stories.push({ title, summary: repeats ? "" : words, at: published(story2, now), image: picture(story2, html) });
    }
    return { name: plain(inside(xml.slice(start, kind?.index ?? start + 5e3), "title"), 80), stories };
  }
  function feedLink(html, host) {
    for (const [element] of html.slice(0, 1e5).matchAll(/<link\s[^>]*>/gi)) {
      if (!/application\/(?:rss|atom)\+xml/i.test(element)) continue;
      const link = decode(attribute(element, "href") ?? "").slice(0, 200);
      if (link) return /^(?:https?:)?\/\//.test(link) ? link.replace(/^(?:https?:)?\/\//, "") : `${host}/${link.replace(/^\//, "")}`;
    }
    return null;
  }

  // src/module.ts
  var capability = headlines.name;
  var minute = 6e4;
  var together = 3;
  var perRefresh = 5;
  var textPerRefresh = 6e5;
  var every = 14 * minute;
  var lasts = 3 * 60 * minute;
  var mostText = 24e4;
  var kept = /* @__PURE__ */ new Map();
  async function read(ctx, id) {
    const before = kept.get(id);
    try {
      const headers = { accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5" };
      if (before?.etag) headers["if-none-match"] = before.etag;
      if (before?.modified) headers["if-modified-since"] = before.modified;
      const answer = await ctx.fetch(ctx.address("feeds", id), { headers });
      const now = ctx.now();
      if (answer.status === 304 && before) {
        kept.set(id, { ...before, readAt: now, triedAt: now, problem: void 0 });
        return;
      }
      if (!answer.ok) throw new Error(`its link answered ${answer.status}.`);
      const text2 = await answer.text();
      const feed = readFeed(text2, now);
      if (!feed) throw new Error("its link isn\u2019t a feed any more.");
      kept.set(id, { stories: feed.stories, size: text2.length, etag: answer.headers.etag, modified: answer.headers["last-modified"], readAt: now, triedAt: now });
    } catch (error) {
      kept.set(id, { stories: [], size: 0, readAt: -Infinity, ...before, triedAt: ctx.now(), problem: error.message });
    }
  }
  async function readDue(ctx, ids, most = Infinity, mostRead = Infinity) {
    const started = ctx.now();
    let size = 0;
    const triedAt = (id) => kept.get(id)?.triedAt ?? -Infinity;
    const due = ids.filter((id) => started - triedAt(id) >= every).sort((a, b) => triedAt(a) - triedAt(b)).slice(0, most);
    await Promise.all(Array.from({ length: together }, async () => {
      for (let id = due.shift(); id !== void 0 && ctx.now() - started < 4e3 && size < mostRead; id = due.shift()) {
        size += kept.get(id)?.size ?? 0;
        await read(ctx, id);
      }
    }));
  }
  var newest = (a, b) => (b.at ?? "").localeCompare(a.at ?? "");
  function report(name, stories, most) {
    const [first] = stories;
    const item = ({ title, source, at, image }) => ({ title, source, at, image });
    return {
      name,
      summary: first?.summary ?? "",
      ...first ? item(first) : { title: "No stories yet", source: name, at: null, image: null },
      items: stories.slice(0, most).map(item)
    };
  }
  var { catalog, refresh, check } = defineRuntimeModule({
    async catalog(ctx) {
      const feeds = ctx.settings.feeds ?? [];
      for (const id of kept.keys()) if (!feeds.some((feed) => feed.id === id)) kept.delete(id);
      await readDue(ctx, feeds.map(({ id }) => id));
      if (!feeds.length) return [];
      return [{ key: "all", label: "All feeds" }, ...feeds.map(({ id, label }) => ({ key: id, label }))].map((resource, order) => ({ ...resource, order, icon: "rss_feed", capabilities: [capability] }));
    },
    async refresh(ctx, keys) {
      const feeds = ctx.settings.feeds ?? [];
      const wanted = keys.includes("all") ? feeds : feeds.filter(({ id }) => keys.includes(id));
      await readDue(ctx, wanted.map(({ id }) => id), perRefresh, textPerRefresh);
      const have = /* @__PURE__ */ new Map();
      const problems = [];
      for (const { id, label } of wanted) {
        const feed = kept.get(id);
        if (!feed) continue;
        if (feed.problem) problems.push(`${label}: ${feed.problem}`);
        if (ctx.now() - feed.readAt < lasts) have.set(id, feed.stories.map((story2) => ({ ...story2, source: label })).sort(newest));
      }
      if (!have.size && problems[0]) throw new Error(problems[0]);
      for (const problem of problems) ctx.log("warn", problem);
      const seen = /* @__PURE__ */ new Set();
      const all = [...have.values()].flat().sort(newest).filter(({ title }) => !seen.has(title) && seen.add(title));
      for (let most = 20; ; most -= 5) {
        const reports = keys.flatMap((key) => {
          const stories = key === "all" ? have.size ? all : void 0 : have.get(key);
          return stories ? [{ key, capability, value: report(key === "all" ? "All feeds" : stories[0]?.source ?? feeds.find(({ id }) => id === key).label, stories, most) }] : [];
        });
        if (most === 5 || JSON.stringify(reports).length < mostText) return reports;
      }
    },
    async check(ctx, { id }) {
      let text2;
      try {
        const answer = await ctx.fetch(ctx.address("feeds", id));
        if (!answer.ok) throw new Error(`This link doesn\u2019t work. It answered ${answer.status}.`);
        text2 = await answer.text();
      } catch (error) {
        throw /over \d+ bytes/.test(error.message) ? new Error("This feed is too large. Haku reads up to 2 MB.") : error;
      }
      const feed = readFeed(text2, ctx.now());
      if (!feed) {
        const link = feedLink(text2, ctx.settings.feeds?.find((feed2) => feed2.id === id)?.host ?? "");
        throw new Error(link ? `This is a web page. Its feed is at ${link}` : "This isn\u2019t a feed. Look for a link called RSS on the site.");
      }
      const count = text2.match(/<(?:item|entry)[\s>]/g)?.length ?? 0;
      return { label: feed.name || null, detail: count ? `${count} ${count === 1 ? "story" : "stories"}` : "no stories yet" };
    }
  });
  return __toCommonJS(module_exports);
})();
