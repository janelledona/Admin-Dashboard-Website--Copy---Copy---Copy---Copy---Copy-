import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { reloadOnceForChunkError } from './lib/lazyWithReload'
import './index.css'

window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForChunkError()) {
    event.preventDefault()
  }
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
