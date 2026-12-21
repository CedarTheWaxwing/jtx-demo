import type * as XrayModule from './XrayPage'

let loaded: typeof XrayModule | undefined

/** The Fills page's code, which loads apart from the rest. Fetched once, however often this is called. */
export const loadXray = (): Promise<typeof XrayModule> =>
  import('./XrayPage').then((m) => {
    loaded = m
    return m
  })

/** The page itself once its code is here, so it can be drawn straight away rather than after a pause. */
export const loadedXray = () => loaded?.default
