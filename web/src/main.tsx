import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

import { startSync } from './lib/sync'
import { loadSite } from './lib/site'
import { installDragScroll } from './lib/dragScroll'
import { installPwa } from './lib/pwa'

startSync()
void loadSite()
installDragScroll()
installPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
