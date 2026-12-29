import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import { AuthProvider } from './lib/auth'
import { BuildingProvider } from './lib/buildings'
import './styles.css'

// HashRouter: GitHub Pages can't rewrite deep links to index.html.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <AuthProvider>
        <BuildingProvider>
          <App />
        </BuildingProvider>
      </AuthProvider>
    </HashRouter>
  </StrictMode>,
)
