/** What the processes and threads Haku starts from its own files end in: compiled in the image and in the `haku-sdk` package, the source otherwise. */
export const sourceExtension = import.meta.url.endsWith('.ts') ? 'ts' : 'js'
