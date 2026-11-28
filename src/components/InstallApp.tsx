import { Download, Smartphone } from 'lucide-react'
import { Button } from './ui'
import { promptInstall, usePwa } from '../lib/pwa'

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** "Install app" + "Offline ready" rows for Cabinet > Settings & account. */
export function InstallRow() {
  const pwa = usePwa()
  const ios = isIos()

  let status: string
  if (!pwa.hosted) status = 'Offline cache: not available - the page was opened from a file. It still works, but nothing is cached.'
  else if (pwa.offlineReady) status = 'Offline ready - the app is cached and opens without internet.'
  else status = 'Offline cache: preparing... (works after the first full load).'

  let hint: string
  if (pwa.installed) hint = 'Installed - you are running MYTHIQ as an app.'
  else if (!pwa.hosted) hint = 'Installing needs the site to be hosted over https or localhost, not opened from a file.'
  else if (pwa.canInstall) hint = 'Add MYTHIQ to your device and open it like a normal app.'
  else if (ios) hint = 'On iPhone/iPad: tap Share, then "Add to Home Screen".'
  else hint = 'Use your browser menu: "Install app" or "Add to Home Screen". Needs https or localhost.'

  return (
    <>
      <div className="cab-setting">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium"><Smartphone size={15} aria-hidden /> Install app</p>
          <p className="text-xs text-muted">{hint}</p>
        </div>
        {pwa.canInstall && !pwa.installed && (
          <Button size="sm" icon={<Download size={15} />} onClick={() => { void promptInstall() }}>Install</Button>
        )}
      </div>
      <p className="py-2 text-xs text-muted" role="status" data-offline={pwa.offlineReady}>{status}</p>
    </>
  )
}
