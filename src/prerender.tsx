import { renderToString } from 'react-dom/server'
import App from './App.tsx'
import type { Closes, Latest } from './saved'

/** The first token's page as HTML, with the last saved numbers. Called by the build (vite.config.ts). */
export const render = (latest: Latest, closes: Closes | undefined): string => renderToString(<App latest={latest} closes={closes} />)
