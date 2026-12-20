import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { fetchCloses, fetchLatest } from './saved'
import { applyTheme, initialTheme } from './theme'

applyTheme(initialTheme())

// index.html starts these two before this script has loaded, so they are normally here already.
// The built page shows its own saved numbers meanwhile; a slow answer isn't worth waiting for.
const late = new Promise<undefined>((resolve) => setTimeout(resolve, 400))
const [latest, closes] = await Promise.all([Promise.race([fetchLatest(), late]), Promise.race([fetchCloses(), late])])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App latest={latest ?? {}} closes={closes} />
  </StrictMode>,
)
