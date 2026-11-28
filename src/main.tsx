import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './anim.css'
import './perks.css'
import './cabinet.css'
import './game.css'
import './quests.css'
import App from './App'
import { registerServiceWorker } from './lib/pwa'

registerServiceWorker()

// Easter egg for people who open the developer console.
console.log('%cMYTHIQ', 'font: 700 32px "Space Grotesk", system-ui, sans-serif; letter-spacing: .2em; color: #9461ff')
console.log(
  '%cReality is stranger than you think. So is this console.\n\nCurious how deep it goes? Add  #/secret  to the address.\nOr try: ↑ ↑ ↓ ↓ ← → ← → B A',
  'font: 14px system-ui, sans-serif; color: #55ddf5; line-height: 1.5',
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
