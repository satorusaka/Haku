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
    browse: () => browse,
    catalog: () => catalog,
    identify: () => identify,
    refresh: () => refresh,
    resolve: () => resolve,
    search: () => search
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
  var text = (maxLength) => ({ type: "string", maxLength });
  var count = { type: "number", minimum: 0, nullable: true };
  var halfYear = {
    type: "array",
    maxItems: 6,
    items: { type: "object", required: ["label", "count", "share"], properties: { label: text(4), count: { type: "number", minimum: 0 }, share: { type: "number", minimum: 0, maximum: 1 } } }
  };
  var library = defineCapability({
    name: "haku.immich.library.v1",
    report: {
      type: "object",
      required: ["needs", "owner", "photos", "videos", "albums", "people", "month", "year", "early", "late", "free", "freeUnit", "usedShare"],
      properties: {
        /** The permission to turn on for the key before Immich counts photos. The counts are null until then. */
        needs: { ...text(40), nullable: true },
        owner: { ...text(80), nullable: true },
        photos: count,
        videos: count,
        albums: count,
        people: count,
        /** Photos taken this month and this year. */
        month: count,
        year: count,
        /** The last twelve months by when the photos were taken, this month last. `share` is against the busiest one. */
        early: halfYear,
        late: halfYear,
        /** The disk Immich keeps its photos on, or null when the key can't see it. */
        free: count,
        freeUnit: { ...text(2), nullable: true },
        usedShare: { type: "number", minimum: 0, maximum: 100, nullable: true }
      }
    },
    actions: {}
  });

  // src/module.ts
  var permissions = ["album.read", "asset.read", "asset.view", "person.read", "memory.read", "tag.read"];
  var pageSize = 200;
  var peopleAtOnce = 100;
  var together = 4;
  var randomPages = 3;
  var chosenAtOnce = 100;
  var chosenBurst = 200;
  var chosenPauseMs = 9e3;
  var readsPerCall = 10;
  var shown = { type: "IMAGE", visibility: "timeline" };
  var server = (ctx) => ctx.settings.address.includes("://") ? ctx.settings.address : `http://${ctx.settings.address}`;
  var list = (names) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  var turnOn = (ctx, names) => ctx.keyRejected(`Turn on ${list(names)} for this key.`);
  async function send(ctx, path, body) {
    return ctx.fetch(new URL(`/api${path}`, server(ctx)), {
      headers: { "x-api-key": ctx.secret("apiKey"), ...body ? { "content-type": "application/json" } : {} },
      ...body ? { method: "POST", body: JSON.stringify(body) } : {}
    });
  }
  async function read(ctx, response) {
    if (response.ok) return response.json();
    if (response.status === 401) throw ctx.keyRejected("Immich doesn\u2019t know this key.");
    if (response.status === 403) {
      const permission = /permission: ([\w.]+)/.exec(await response.text())?.[1];
      if (permission) throw turnOn(ctx, [permission]);
    }
    throw new Error(`Immich answered ${response.status}.`);
  }
  var ask = async (ctx, path, body) => read(ctx, await send(ctx, path, body));
  async function look(ctx, path) {
    const response = await send(ctx, path);
    return response.status === 400 || response.status === 404 ? void 0 : read(ctx, response);
  }
  async function allowed(ctx, path, body) {
    const response = await send(ctx, path, body);
    return response.status === 403 ? void 0 : read(ctx, response);
  }
  var find = async (ctx, filter, page, size = pageSize) => (await ask(ctx, "/search/metadata", { ...filter, ...shown, page, size })).assets;
  async function checkServer(ctx) {
    const response = await ctx.fetch(new URL("/api/server/version", server(ctx)));
    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && location) {
      throw new Error(`This address forwards to another. Use ${new URL(location, server(ctx)).origin} instead.`);
    }
    if (response.status >= 500) throw new Error(`Immich answered ${response.status}.`);
    const version = response.ok ? await response.json().catch(() => void 0) : void 0;
    if (typeof version?.major !== "number") throw new Error("There\u2019s no Immich server at this address.");
    if (version.major < 3) throw new Error(`Haku needs Immich 3 or later. This server has ${version.major}.${version.minor}.${version.patch}.`);
    return `${version.major}.${version.minor}.${version.patch}`;
  }
  var image = (ctx, path) => ({ url: `${new URL(server(ctx)).origin}/api${path}`, headers: { "x-api-key": ctx.secret("apiKey") } });
  var picture = (ctx, id, size) => image(ctx, `/assets/${id}/thumbnail?size=${size}`);
  var showable = (asset) => asset.type === "IMAGE" && asset.visibility === "timeline" && !asset.isTrashed && !asset.isOffline && Boolean(asset.width && asset.height);
  var takenAt = ({ localDateTime }) => localDateTime.replace(/(Z|[+-]\d\d:\d\d)$/, "");
  var thumbnails = (ctx, assets) => assets.filter(showable).map((asset) => ({ id: asset.id, width: asset.width, height: asset.height, takenAt: takenAt(asset), image: picture(ctx, asset.id, "thumbnail") }));
  function photos(ctx, assets, album) {
    return assets.filter(showable).map((asset) => {
      const { id, width, height, exifInfo, people = [] } = asset;
      const place = exifInfo?.city || exifInfo?.state || exifInfo?.country;
      const names = people.flatMap(({ name, isHidden }) => name && !isHidden ? [name.slice(0, 120)] : []).slice(0, 20);
      return {
        id,
        width,
        height,
        image: picture(ctx, id, "preview"),
        takenAt: takenAt(asset),
        ...place ? { place: place.slice(0, 200) } : {},
        ...album ? { album: album.slice(0, 200) } : {},
        ...names.length ? { people: names } : {}
      };
    });
  }
  async function onThisDay(ctx, today) {
    const memories = await ask(ctx, `/memories?for=${today}`);
    return memories.filter(({ type }) => type === "on_this_day").flatMap(({ assets }) => assets);
  }
  async function libraryCollections(ctx, today) {
    const [favourites, memories, all] = await Promise.all([find(ctx, { isFavorite: true }, 1, 1), onThisDay(ctx, today), find(ctx, {}, 1, 1)]);
    const entry = (kind, label, assets) => {
      const cover = assets.find(showable);
      return { group: "Library", kind, label, path: kind, ...cover ? { thumbnail: picture(ctx, cover.id, "thumbnail") } : {} };
    };
    return [entry("favourites", "Favourites", favourites.items), entry("on-this-day", "On this day", memories), entry("all", "All photos", all.items)];
  }
  async function albumCollections(ctx) {
    const albums = await ask(ctx, `/albums${ctx.settings.sharedAlbums ? "" : "?isOwned=true"}`);
    return albums.filter(({ assetCount }) => assetCount > 0).sort((a, b) => (b.endDate ?? "").localeCompare(a.endDate ?? "")).map(({ id, albumName, albumThumbnailAssetId, assetCount }) => ({
      group: "Albums",
      kind: "album",
      id,
      label: albumName.trim().slice(0, 120) || "Untitled album",
      count: assetCount,
      path: `album/${id}`,
      ...albumThumbnailAssetId ? { thumbnail: picture(ctx, albumThumbnailAssetId, "thumbnail") } : {}
    }));
  }
  async function tagCollections(ctx) {
    const tags = await ask(ctx, "/tags");
    return tags.sort((a, b) => a.value.localeCompare(b.value)).map(({ id, value }) => ({ group: "Tags", kind: "tag", id, label: value.slice(0, 120), path: `tag/${id}` }));
  }
  async function top(ctx, cursor, today) {
    const collections = cursor ? [] : await libraryCollections(ctx, today);
    let [section, at] = cursor ? [cursor.split(":")[0], Number(cursor.split(":")[1])] : ["albums", 0];
    while (true) {
      const room = pageSize - collections.length;
      if (section === "people") {
        if (room < peopleAtOnce) return { collections, next: `people:${at}` };
        const { people, hasNextPage } = await ask(ctx, `/people?withHidden=false&size=${peopleAtOnce}&page=${at}`);
        const named = people.filter(({ name }) => name?.trim());
        collections.push(...named.map(({ id, name }) => ({ group: "People", kind: "person", id, label: name.trim().slice(0, 120), path: `person/${id}`, thumbnail: image(ctx, `/people/${id}/thumbnail`) })));
        if (hasNextPage && named.length === people.length) at++;
        else [section, at] = ["tags", 0];
        continue;
      }
      const items = await (section === "albums" ? albumCollections(ctx) : tagCollections(ctx));
      collections.push(...items.slice(at, at + room));
      if (items.length > at + room) return { collections, next: `${section}:${at + room}` };
      if (section === "tags") return { collections, next: null };
      [section, at] = ["people", 1];
    }
  }
  async function namedPeople(ctx) {
    for (let page = 1, total = 0; ; page++) {
      const { people, hasNextPage } = await ask(ctx, `/people?withHidden=false&size=${peopleAtOnce}&page=${page}`);
      const named = people.filter(({ name }) => name?.trim()).length;
      total += named;
      if (!hasNextPage || named < people.length) return total;
    }
  }
  function monthStart(today, back) {
    const [year = 0, month = 0] = today.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10);
  }
  async function takenByMonth(ctx) {
    const today = ctx.time.date(ctx.now());
    const starts = Array.from({ length: 13 }, (_, index) => monthStart(today, 11 - index));
    const months = [];
    for (let index = 0; index < 12; index += together) {
      months.push(...await Promise.all(starts.slice(index, Math.min(index + together, 12)).map(async (start, at) => ({
        start,
        count: (await ask(ctx, "/search/statistics", { ...shown, takenAfter: ctx.time.midnight(start), takenBefore: ctx.time.midnight(starts[index + at + 1]) })).total
      }))));
    }
    return months;
  }
  var terabyte = 1e12;
  async function libraryReport(ctx) {
    const nothing = { photos: null, videos: null, albums: null, people: null, month: null, year: null, early: [], late: [] };
    const [assets, storage, user] = await Promise.all([
      allowed(ctx, "/assets/statistics?visibility=timeline&isTrashed=false"),
      allowed(ctx, "/server/storage"),
      allowed(ctx, "/users/me")
    ]);
    const free = storage?.diskAvailableRaw;
    const rest = {
      owner: user?.name?.trim().slice(0, 80) || null,
      free: free === void 0 ? null : free >= terabyte ? Math.round(free / 1e11) / 10 : Math.round(free / 1e9),
      freeUnit: free === void 0 ? null : free >= terabyte ? "TB" : "GB",
      usedShare: storage?.diskUsagePercentage ?? null
    };
    if (!assets) return { needs: "asset.statistics", ...nothing, ...rest };
    const [albums, people] = await Promise.all([albumCollections(ctx), namedPeople(ctx)]);
    const months = await takenByMonth(ctx);
    const most = Math.max(1, ...months.map(({ count: count2 }) => count2)), year = months[11].start.slice(0, 4);
    const bars = months.map(({ start, count: count2 }) => ({ label: "JFMAMJJASOND"[Number(start.slice(5, 7)) - 1], count: count2, share: count2 / most }));
    return {
      needs: null,
      ...rest,
      photos: assets.images,
      videos: assets.videos,
      albums: albums.length,
      people,
      month: months[11].count,
      year: months.reduce((sum, { start, count: count2 }) => start.startsWith(year) ? sum + count2 : sum, 0),
      early: bars.slice(0, 6),
      late: bars.slice(6)
    };
  }
  var filters = {
    favourites: () => ({ isFavorite: true }),
    all: () => ({}),
    album: (id) => ({ albumIds: [id] }),
    person: (id) => ({ personIds: [id] }),
    tag: (id) => ({ tagIds: [id] })
  };
  var owners = { album: "albums", person: "people", tag: "tags" };
  async function collectionPage(ctx, { kind, id = "" }, page, today) {
    if (kind === "on-this-day") return { photos: photos(ctx, await onThisDay(ctx, today)), more: false };
    if (kind === "all") {
      const assets = await ask(ctx, "/search/random", { ...shown, size: pageSize, withExif: true, withPeople: true });
      return { photos: photos(ctx, assets), more: assets.length === pageSize && page < randomPages };
    }
    let album;
    if (owners[kind]) {
      const owner = await look(ctx, `/${owners[kind]}/${encodeURIComponent(id)}`);
      if (!owner) return void 0;
      album = owner.albumName;
    }
    const { items, nextPage } = await find(ctx, { ...filters[kind](id), withExif: true, withPeople: true }, page);
    return { photos: photos(ctx, items, album), more: nextPage !== null };
  }
  async function chosenPage(ctx, picks, start) {
    if (start >= chosenBurst) await new Promise((resolve2) => setTimeout(resolve2, chosenPauseMs));
    const some = picks.slice(start, start + chosenAtOnce);
    const assets = [];
    for (let index = 0; index < some.length; index += together) {
      assets.push(...await Promise.all(some.slice(index, index + together).map(({ id = "" }) => look(ctx, `/assets/${encodeURIComponent(id)}`))));
    }
    return {
      photos: photos(ctx, assets.filter((asset) => asset !== void 0)),
      missing: some.filter((_, index) => !assets[index] || !showable(assets[index])),
      next: start + chosenAtOnce < picks.length ? String(start + chosenAtOnce) : null
    };
  }
  var { identify, catalog, refresh, browse, search, resolve } = defineRuntimeModule({
    identify: async (ctx) => `Immich ${await checkServer(ctx)}`,
    // Checks the address and the key while the Owner is adding them. Photos need every permission here; the library's counts
    // need more, and its widgets say so, so a key made for photos keeps working.
    async catalog(ctx) {
      await checkServer(ctx);
      const { permissions: given } = await ask(ctx, "/api-keys/me");
      const missing = given.includes("all") ? [] : permissions.filter((name) => !given.includes(name));
      if (missing.length) throw turnOn(ctx, missing);
      return [{ key: "library", label: "Photo library", icon: "photo_library", capabilities: [library.name] }];
    },
    async refresh(ctx, keys) {
      if (!keys.includes("library")) return [];
      return [{ key: "library", capability: library.name, value: await libraryReport(ctx) }];
    },
    async browse(ctx, { path, cursor, today }) {
      if (path === null) return top(ctx, cursor, today);
      if (path === "on-this-day") return { photos: thumbnails(ctx, await onThisDay(ctx, today)), next: null };
      const [kind = "", id = ""] = path.split("/");
      const filter = filters[kind]?.(id);
      if (!filter) throw new Error("This collection isn\u2019t one of Immich\u2019s.");
      const { items, nextPage } = await find(ctx, filter, Number(cursor ?? 1));
      return { photos: thumbnails(ctx, items), next: nextPage };
    },
    async search(ctx, { query, cursor }) {
      const response = await send(ctx, "/search/smart", { query, ...shown, page: Number(cursor ?? 1), size: pageSize });
      if (response.status === 400 && /not enabled/.test(await response.text())) throw new Error("Turn on Smart Search in Immich to search photos.");
      const { assets } = await read(ctx, response);
      return { photos: thumbnails(ctx, assets.items), next: assets.nextPage };
    },
    async resolve(ctx, { picks, cursor, today }) {
      if (picks[0]?.kind === "photo") return chosenPage(ctx, picks, Number(cursor ?? 0));
      const answer = { photos: [], missing: [] };
      let [index = 0, page = 1] = cursor ? cursor.split(":").map(Number) : [];
      for (let reads = 0; reads < readsPerCall && answer.photos.length < pageSize && index < picks.length; reads++) {
        const found = await collectionPage(ctx, picks[index], page, today);
        if (found) answer.photos.push(...found.photos);
        else answer.missing.push(picks[index]);
        if (found?.more) page++;
        else {
          index++;
          page = 1;
        }
      }
      return { ...answer, next: index < picks.length ? `${index}:${page}` : null };
    }
  });
  return __toCommonJS(module_exports);
})();
