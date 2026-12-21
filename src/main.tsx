import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { loadXray } from './loadXray'
import { fetchCloses, fetchExamples, fetchLatest } from './saved'
import { applyTheme, initialTheme } from './theme'

applyTheme(initialTheme())

// The built page shows Fills, which is where the site opens. On it, that page's code and saved trades
// are waited for, so the page that replaces the built one is the same and nothing flashes. Elsewhere its
// code loads once the page is idle, so the first click on it is instant.
const onXray = location.hash.length < 2 || /^#(fills|xray)/.test(location.hash)
const xrayReady = onXray ? Promise.all([loadXray(), fetchExamples()]).then(([, examples]) => examples) : undefined
if (!onXray) {
  // Safari has no requestIdleCallback.
  if ('requestIdleCallback' in window) requestIdleCallback(() => loadXray(), { timeout: 5000 })
  else setTimeout(loadXray, 2000)
}

// index.html starts these before this script has loaded, so they are normally here already.
// The built page shows its own content meanwhile; a slow answer isn't worth waiting for.
const late = new Promise<undefined>((resolve) => setTimeout(resolve, 400))
const [latest, closes, examples] = await Promise.all([
  Promise.race([fetchLatest(), late]),
  Promise.race([fetchCloses(), late]),
  // Fills waits longer: with no examples it would replace the built page with an empty one.
  xrayReady && Promise.race([xrayReady, new Promise<undefined>((resolve) => setTimeout(resolve, 3000))]),
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App latest={latest ?? {}} closes={closes} examples={examples} />
  </StrictMode>,
)
