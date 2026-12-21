import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { loadXray } from './loadXray'
import { fetchCloses, fetchLatest } from './saved'
import { applyTheme, initialTheme } from './theme'

applyTheme(initialTheme())

// The X-ray page's code: straight away when the link is to it, so it shows without a blank moment,
// and otherwise once the page is idle, so the first click on it is instant.
if (location.hash.startsWith('#xray')) loadXray()
// Safari has no requestIdleCallback.
else if ('requestIdleCallback' in window) requestIdleCallback(() => loadXray(), { timeout: 5000 })
else setTimeout(loadXray, 2000)

// index.html starts these two before this script has loaded, so they are normally here already.
// The built page shows its own saved numbers meanwhile; a slow answer isn't worth waiting for.
const late = new Promise<undefined>((resolve) => setTimeout(resolve, 400))
const [latest, closes] = await Promise.all([Promise.race([fetchLatest(), late]), Promise.race([fetchCloses(), late])])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App latest={latest ?? {}} closes={closes} />
  </StrictMode>,
)
