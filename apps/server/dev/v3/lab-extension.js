// The lab's stand-in integration (HAK-264): a runtime module run in the real sandbox. It owns the two media players and
// raises `media.playing` with ctx.events when one starts, resolving it when it pauses. Reports stay with the lab's
// simulated provider; this module only shows how an integration raises events.
globalThis.__module = {
  catalog: async () => [
    { key: 'media', label: 'Media playing', capabilities: ['media.playback.v1'] },
    { key: 'media-art', label: 'Media artwork', capabilities: ['media.playback.v1'] },
  ],
  refresh: async () => [],
  invoke: async (ctx, { key, action }) => {
    const live = (await ctx.store.get('live')) ?? {}
    if (action === 'play') live[key] = await ctx.events.raise('media.playing', { key })
    else if (action === 'pause' && live[key]) {
      await ctx.events.resolve(live[key])
      delete live[key]
    }
    await ctx.store.set('live', live)
    return 'accepted'
  },
}
