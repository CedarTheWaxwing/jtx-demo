import { renderToString } from 'react-dom/server'
import App from './App.tsx'
import { loadXray } from './loadXray'
import type { Closes, Latest } from './saved'
import type { Example } from './xray'

/**
 * The page the site opens on, Fills with the first saved trade, as HTML. Called by the build
 * (vite.config.ts). Its code is loaded first, so it renders whole rather than as a placeholder.
 */
export async function render(latest: Latest, closes: Closes | undefined, examples: Example[] | undefined): Promise<string> {
  await loadXray()
  return renderToString(<App latest={latest} closes={closes} examples={examples ?? null} />)
}
