import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import './sfg-theme.css'   // CCSFG: SFG C.I. 토큰 + webCC 색 덮어쓰기 (docs/ccsfg-spec.md §6)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
