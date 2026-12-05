import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BarChart3, Brain, CalendarCheck, Compass, Crown, Gem, Home, LayoutDashboard, MessageCircle, FlaskConical, Library, LogIn, LogOut, Menu, Microscope, Music, Music2, PenLine, Plane, ScanSearch, Search, Settings, Target, User, Wallet, X } from 'lucide-react'
import { Link, useRoute } from '../lib/router'
import { LogoMark, Wordmark } from './Logo'
import { ThemePanel } from './ThemePanel'
import { Atmosphere } from './Atmosphere'
import { Celebrations } from './Celebrations'
import { CountUp } from './Reveal'
import { useCalm } from '../lib/fx'
import { QuickSearch } from './QuickSearch'
import { useLevel } from '../state/progress'
import { useAuth } from '../state/auth'
import { usePro } from '../state/pro'
import { usePrefs } from '../state/prefs'
import { audio } from '../lib/audio'
import { AdSlot, UpsellPopup } from './Ads'
import { WalletMenu } from './WalletMenu'
import { Assistant } from './Assistant'
import { VoiceButton } from './VoiceNav'
import { UpdateBanner } from './UpdateBanner'
import { Jumpscares } from './Jumpscares'
import { EasterEggs } from './EasterEggs'
import { useSocial } from '../lib/social'
import { Decor } from './Decor'
import { Critters } from './Critters'
import { CursorFx } from './CursorFx'
import { MusicBars } from './MusicBars'
import { activeTheme, shellOf } from '../data/themes'
import { Avatar } from './Perks'

const NAV = [
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/real-or-fake', label: 'Real or Fake', icon: ScanSearch },
  { to: '/trivia', label: 'Trivia Arena', icon: Brain },
  { to: '/mystery', label: 'Mystery Lab', icon: FlaskConical },
  { to: '/daily', label: 'Daily', icon: CalendarCheck },
  { to: '/lab', label: 'Research Lab', icon: Microscope },
]

type NavItem = { to: string; label: string; icon: typeof Compass }
type NavSection = { title: string; items: NavItem[] }

/** The full site map, grouped so the sidebar and the mobile menu stay easy to scan. */
function sections(isPro: boolean): NavSection[] {
  const byTo = (to: string) => NAV.find((n) => n.to === to) as NavItem
  return [
    { title: 'Explore', items: [{ to: '/', label: 'Home', icon: Home }, byTo('/discover'), byTo('/library'), byTo('/daily'), byTo('/lab')] },
    { title: 'Play', items: [byTo('/real-or-fake'), byTo('/trivia'), byTo('/mystery'), { to: '/game', label: 'Fly & Drive', icon: Plane }, { to: '/quests', label: 'Quests', icon: Target }] },
    { title: 'You', items: [{ to: '/cabinet', label: 'Cabinet', icon: LayoutDashboard }, { to: '/profile', label: 'Profile', icon: User }, { to: '/stats', label: 'Stats', icon: BarChart3 }, { to: '/vault', label: 'Vault', icon: Gem }, { to: '/my-facts', label: 'My facts', icon: PenLine }] },
    { title: 'Community & shop', items: [{ to: '/community', label: 'Community', icon: MessageCircle }, { to: '/pro', label: isPro ? 'Pro' : 'Go Pro', icon: Crown }, { to: '/wallet', label: 'Wallet', icon: Wallet }] },
  ]
}

function SideNav({ groups, isActive, onSettings, side = 'left' }: { groups: NavSection[]; isActive: (to: string) => boolean; onSettings: () => void; side?: 'left' | 'right' }) {
  return (
    <aside aria-label="Sidebar" className={`fixed bottom-0 top-0 z-40 hidden w-60 flex-col border-line bg-bg2/80 p-4 pt-5 backdrop-blur-xl lg:flex ${side === 'left' ? 'left-0 border-r' : 'right-0 border-l'}`}>
      <Link to="/" className="mb-7 flex items-center gap-2.5 px-2" aria-label="MYTHIQ home">
        <LogoMark size={34} />
        <Wordmark className="text-lg" />
      </Link>
      <div className="flex-1 overflow-y-auto">
        {groups.map((g) => (
          <div key={g.title} className="mb-5">
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.25em] text-muted">{g.title}</p>
            <ul className="flex flex-col gap-0.5">
              {g.items.map((n) => (
                <li key={n.to}>
                  <Link to={n.to} aria-current={isActive(n.to) ? 'page' : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${isActive(n.to) ? 'bg-accent/20 text-fg ring-1 ring-accent/40' : 'text-muted hover:bg-fg/10 hover:text-fg'}`}>
                    <n.icon size={18} /> {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-2 border-t border-line pt-3">
        <button type="button" onClick={onSettings} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-fg/10 hover:text-fg">
          <Settings size={18} /> Settings
        </button>
      </div>
    </aside>
  )
}

function Dock({ items, isActive, onSettings }: { items: NavItem[]; isActive: (to: string) => boolean; onSettings: () => void }) {
  return (
    <nav aria-label="Dock" className="fixed bottom-4 left-1/2 z-40 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-full border border-line bg-bg2/75 p-2 shadow-2xl backdrop-blur-xl">
      {items.map((n) => (
        <Link key={n.to} to={n.to} title={n.label} aria-label={n.label} aria-current={isActive(n.to) ? 'page' : undefined} className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-all hover:-translate-y-1 hover:scale-110 ${isActive(n.to) ? 'bg-accent text-onaccent glow-sm' : 'text-muted hover:bg-fg/10 hover:text-fg'}`}>
          <n.icon size={21} />
          <span className="pointer-events-none absolute -top-8 whitespace-nowrap rounded-full bg-bg2 px-2.5 py-1 text-xs opacity-0 shadow transition-opacity group-hover:opacity-100">{n.label}</span>
        </Link>
      ))}
      <button type="button" onClick={onSettings} title="Settings" aria-label="Settings" className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-muted transition-all hover:-translate-y-1 hover:scale-110 hover:bg-fg/10 hover:text-fg">
        <Settings size={21} />
        <span className="pointer-events-none absolute -top-8 whitespace-nowrap rounded-full bg-bg2 px-2.5 py-1 text-xs opacity-0 shadow transition-opacity group-hover:opacity-100">Settings</span>
      </button>
    </nav>
  )
}

/** Deep Sea only: a depth gauge that tracks how far down the page you are. */
function DepthGauge() {
  const [pct, setPct] = useState(0)
  useEffect(() => {
    const on = () => { const h = document.documentElement.scrollHeight - window.innerHeight; setPct(h > 0 ? Math.min(1, window.scrollY / h) : 0) }
    on()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on) }
  }, [])
  return (
    <div aria-hidden className="pointer-events-none fixed left-3 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-2 lg:flex">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-cyan">Depth</span>
      <div className="relative h-56 w-1.5 rounded-full bg-cyan/20">
        <div className="absolute inset-x-0 top-0 rounded-full bg-cyan" style={{ height: `${pct * 100}%` }} />
        <div className="absolute -left-1.5 h-4 w-4 rounded-full border-2 border-cyan bg-bg2 shadow-[0_0_12px_var(--cyan)]" style={{ top: `calc(${pct * 100}% - 8px)` }} />
      </div>
      <span className="font-mono text-xs text-cyan">{Math.round(pct * 4000).toLocaleString()} m</span>
    </div>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const route = useRoute()
  const calm = useCalm()
  const [theme, setTheme] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { level } = useLevel()
  const { enabled: authOn, cloud, user, signOut } = useAuth()
  const { isPro } = usePro()
  const { prefs, setMusic, setChristmas, setScene, setFocus } = usePrefs()
  const navRef = useRef<HTMLElement>(null)
  // keep the top bar inside the screen: raise the compact level until nothing overflows (fonts and text size change widths)
  useLayoutEffect(() => {
    const el = navRef.current
    if (!el) return
    const fit = () => {
      let c = 0
      el.dataset.c = '0'
      while (el.scrollWidth > el.clientWidth + 1 && c < 7) { c++; el.dataset.c = String(c) }
    }
    fit()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    ro?.observe(el)
    for (const child of Array.from(el.children)) ro?.observe(child)
    window.addEventListener('resize', fit)
    const fonts = document.fonts
    fonts?.addEventListener?.('loadingdone', fit)
    void fonts?.ready.then(fit)
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit); fonts?.removeEventListener?.('loadingdone', fit) }
  })
  const social = useSocial()
  const pendingGifts = user ? social.gifts.filter((g) => g.toId === user.id && !g.claimed).length : 0
  const shell = shellOf(activeTheme(prefs))

  // Christmas is a Pro theme: switch it off if Pro lapses.
  useEffect(() => { if (prefs.christmas && !isPro) setChristmas(false) }, [prefs.christmas, isPro, setChristmas])
  // Cosmos / Deep Sea / Arcade / Forest are Pro themes: fall back to Classic if Pro lapses.
  useEffect(() => { if (prefs.scene !== 'default' && !isPro) setScene('default') }, [prefs.scene, isPro, setScene])
  // A soft tick on every button / link press.
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest('button, a, [role="button"], [role="switch"], [role="tab"]')
      if (el && !(el as HTMLButtonElement).disabled) audio.sfx('click')
    }
    document.addEventListener('click', on, true)
    return () => document.removeEventListener('click', on, true)
  }, [])
  const closeTheme = useCallback(() => setTheme(false), [])

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  useEffect(() => setMenu(false), [route.path])
  useEffect(() => {
    const open = () => setTheme(true)
    window.addEventListener('mythiq:open-theme', open)
    return () => window.removeEventListener('mythiq:open-theme', open)
  }, [])
  // Quick search: "/" or Ctrl/Cmd+K from anywhere, or the 'mythiq:open-search' event.
  useEffect(() => {
    const open = () => setSearchOpen(true)
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('mythiq:open-search', open)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mythiq:open-search', open); window.removeEventListener('keydown', onKey) }
  }, [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])

  const active = (to: string) => route.path === to || route.path.startsWith(to + '/')

  return (
    <>
      <Atmosphere />
      <Decor />
      <Critters />
      <CursorFx />
      <MusicBars />
      <Celebrations />
      <motion.div key={route.path} aria-hidden initial={{ scaleX: 0, opacity: 1 }} animate={{ scaleX: [0, 0.65, 1], opacity: [1, 1, 0] }} transition={{ duration: 0.7, times: [0, 0.4, 1], ease: 'easeOut' }}
        className="route-bar pointer-events-none fixed inset-x-0 top-0 z-[90] h-0.5 origin-left bg-accent" />
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-onaccent">
        Skip to content
      </a>
      <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${scrolled ? 'border-b border-line bg-bg/75 backdrop-blur-xl' : 'border-b border-transparent'}`}>
        <nav ref={navRef} aria-label="Main" className="hdr mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5" aria-label="MYTHIQ home">
            <LogoMark size={34} />
            <span className="hp-word contents"><Wordmark className="text-lg" /></span>
          </Link>
          <ul className="hp-nav hidden items-center gap-0.5 whitespace-nowrap 2xl:flex">
            {NAV.map((n) => (
              <li key={n.to}>
                <Link to={n.to} aria-current={active(n.to) ? 'page' : undefined} className={`relative isolate whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${active(n.to) ? 'text-fg' : 'text-muted hover:text-fg'}`}>
                  {active(n.to) && <motion.span layoutId="nav-pill" className="absolute inset-0 -z-10 rounded-lg bg-accent/20 ring-1 ring-accent/40" />}
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex shrink-0 items-center gap-1">
            <Link to="/" aria-label="Home: back to the start page" title="Home" aria-current={route.path === '/' ? 'page' : undefined} className={`hp1 hidden items-center gap-2 rounded-lg p-2 text-sm font-medium transition-colors hover:bg-fg/10 hover:text-fg sm:inline-flex 2xl:px-3.5 ${route.path === '/' ? 'text-fg' : 'text-muted'}`}>
              <Home size={19} /> <span className="hidden 2xl:inline">Home</span>
            </Link>
            <button onClick={() => setSearchOpen(true)} aria-label="Search facts (press /)" className="hp5 rounded-lg p-2 text-muted transition-colors hover:bg-fg/10 hover:text-fg">
              <Search size={19} />
            </button>
            <span className="hp1 contents"><VoiceButton /></span>
            <Link to="/community" aria-label={pendingGifts ? `Community, ${pendingGifts} present${pendingGifts > 1 ? 's' : ''} waiting` : 'Community: chat, reviews and gifts'} title="Community" className="hp2 relative rounded-lg p-2 text-muted transition-colors hover:bg-fg/10 hover:text-fg">
              <MessageCircle size={19} />
              {pendingGifts > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-bad ring-2 ring-bg" />}
            </Link>
            <span className="hp4 contents"><WalletMenu /></span>
            <span aria-hidden className="hp3 mx-1 hidden h-6 w-px bg-line sm:block" />
            <button
              role="switch"
              aria-checked={prefs.focus}
              onClick={() => setFocus(!prefs.focus)}
              title={prefs.focus ? 'Focus mode is on: plain background, no effects, no sound' : 'Focus mode: plain background, no effects, no sound'}
              className={`hp3 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition-colors ${prefs.focus ? 'border-accent bg-accent/20 text-fg' : 'border-line text-muted hover:border-fg/30 hover:text-fg'}`}
            >
              <span className="hidden lg:inline">Focus</span>
              <span className={`relative h-4 w-7 rounded-full transition-colors ${prefs.focus ? 'bg-accent' : 'bg-fg/25'}`}>
                <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${prefs.focus ? 'left-[14px]' : 'left-0.5'}`} />
              </span>
            </button>
            <button onClick={() => setMusic(!prefs.music)} aria-label={prefs.music ? 'Turn music off' : 'Turn music on'} aria-pressed={prefs.music} hidden={prefs.focus} className={`hp2 rounded-lg p-2 transition-colors hover:bg-fg/10 ${prefs.music ? 'text-accent2' : 'text-muted hover:text-fg'}`}>
              {prefs.music ? <Music2 size={19} /> : <Music size={19} />}
            </button>
            <button onClick={() => setTheme(true)} aria-label="Settings" title="Settings" className="inline-flex items-center gap-2 rounded-lg p-2 text-sm font-medium text-muted transition-colors hover:bg-fg/10 hover:text-fg 2xl:px-3.5">
              <Settings size={19} /> <span className="hidden 2xl:inline">Settings</span>
            </button>
            <span aria-hidden className="hp3 mx-1 hidden h-6 w-px bg-line sm:block" />
            <Link
              to="/pro"
              aria-label={isPro ? 'MYTHIQ Pro (active)' : 'Go Pro'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-display text-sm font-semibold transition-all ${isPro ? 'border border-accent/50 bg-accent/15 text-fg hover:bg-accent/25' : 'bg-orange text-[#1a0d02] hover:brightness-110'}`}
            >
              <Crown size={15} /> <span className="hidden md:inline">{isPro ? 'Pro' : 'Go Pro'}</span>
            </Link>
            {authOn && !user && (
              <Link to="/login" className="hp3 hidden rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-fg/10 hover:text-fg xl:inline-flex">
                Log in
              </Link>
            )}
            <Link to="/cabinet" aria-label={`Cabinet: your personal dashboard${user ? ` (${user.username})` : ''}${isPro ? ', Pro member' : ''}`} title={user ? `Cabinet · ${user.username}` : 'Cabinet'} aria-current={active('/cabinet') ? 'page' : undefined} className={`flex items-center gap-2 rounded-full border bg-fg/5 py-1 pl-1.5 pr-3.5 text-sm font-medium hover:border-fg/30 ${active('/cabinet') ? 'border-accent' : 'border-line'}`}>
              <Avatar size={26} /> <span className="hidden max-w-[11rem] truncate sm:inline"><span className="hidden 2xl:inline">Cabinet · </span>Lv <CountUp value={level} animateOnMount={false} duration={0.5} /></span>
              {isPro && <Crown size={14} className="text-orange" aria-hidden />}
            </Link>
            <button onClick={() => setMenu(true)} aria-label="Open menu" className="hp-burger rounded-lg p-2 text-muted hover:bg-fg/10 hover:text-fg 2xl:hidden">
              <Menu size={20} />
            </button>
          </div>
        </nav>
      </header>

      <AnimatePresence>
        {menu && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[65] bg-bg/95 backdrop-blur-xl 2xl:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="flex h-16 items-center justify-between px-4">
              <Wordmark className="text-lg" />
              <button onClick={() => setMenu(false)} aria-label="Close menu" className="rounded-full p-2.5 hover:bg-fg/10"><X size={22} /></button>
            </div>
            <div className="h-[calc(100%-4rem)] overflow-y-auto px-5 pb-10">
              {sections(isPro).map((g, gi) => (
                <motion.section key={g.title} aria-label={g.title} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * gi }} className="mb-6">
                  <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.25em] text-muted">{g.title}</h2>
                  <ul className="grid grid-cols-2 gap-2">
                    {g.items.map((n) => (
                      <li key={n.to}>
                        <Link to={n.to} aria-current={(n.to === '/' ? route.path === '/' : active(n.to)) ? 'page' : undefined} className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 font-display text-base font-semibold transition-colors ${(n.to === '/' ? route.path === '/' : active(n.to)) ? 'border-accent bg-accent/20' : 'border-line bg-fg/5 hover:border-fg/30'}`}>
                          <n.icon size={19} className="shrink-0 text-accent2" /> {n.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </motion.section>
              ))}
              <section aria-label="Settings and account" className="mb-6">
                <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.25em] text-muted">Settings &amp; account</h2>
                <ul className="grid grid-cols-2 gap-2">
                  <li>
                    <button onClick={() => { setMenu(false); setTheme(true) }} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-fg/5 px-4 py-3.5 font-display text-base font-semibold hover:border-fg/30">
                      <Settings size={19} className="shrink-0 text-accent2" /> Settings
                    </button>
                  </li>
                  {authOn && (
                    <li>
                      {user ? (
                        <button onClick={() => { signOut(); setMenu(false) }} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-fg/5 px-4 py-3.5 font-display text-base font-semibold hover:border-fg/30">
                          <LogOut size={19} className="shrink-0 text-accent2" /> Log out
                        </button>
                      ) : (
                        <Link to="/login" className="flex items-center gap-3 rounded-2xl border border-line bg-fg/5 px-4 py-3.5 font-display text-base font-semibold hover:border-fg/30">
                          <LogIn size={19} className="shrink-0 text-accent2" /> Log in
                        </Link>
                      )}
                    </li>
                  )}
                </ul>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div id="main" tabIndex={-1} className="outline-none">
        <motion.div key={route.path} initial={calm ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.2, 0.7, 0.2, 1] }}>
          {children}
        </motion.div>
      </div>
      <ThemePanel open={theme} onClose={closeTheme} />
      <QuickSearch open={searchOpen} onClose={closeSearch} />
      <UpsellPopup />
      <Assistant /><UpdateBanner />
      <Jumpscares />
      <EasterEggs />
      {activeTheme(prefs) === 'ocean' && <DepthGauge />}
      {(shell === 'side' || shell === 'dock' || shell === 'crypt') && (() => {
        const groups = sections(isPro)
        const isActive = (to: string) => (to === '/' ? route.path === '/' : active(to))
        return shell === 'side' || shell === 'crypt' ? <SideNav groups={groups} isActive={isActive} onSettings={() => setTheme(true)} side={shell === 'crypt' ? 'right' : 'left'} /> : <Dock items={groups.flatMap((g) => g.items).filter((i) => i.to !== '/my-facts' && i.to !== '/profile')} isActive={isActive} onSettings={() => setTheme(true)} />
      })()}

      {!isPro && !['/pro', '/wallet', '/login'].includes(route.path) && (
        <div className="ad-wrap mx-auto max-w-6xl px-4 pb-10 sm:px-6"><AdSlot slot={route.path.length} /></div>
      )}

      <footer className="border-t border-line px-4 py-12 text-center">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3">
          <LogoMark size={40} />
          <Wordmark className="text-xl" />
          <p className="font-serif italic text-muted">Reality is stranger than you think.</p>
          <p className="text-sm italic text-muted">Credits: Fedor Pesotskiy and his mother</p>
          <p className="max-w-lg text-xs text-muted/80">Every fact lists a source and a confidence label — established, leading theory, still debated, or myth busted. {user && cloud ? 'Your progress is saved to your account.' : 'Your progress is stored only on this device.'}</p>
        </div>
      </footer>
    </>
  )
}
