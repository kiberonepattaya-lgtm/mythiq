import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { MotionConfig } from 'framer-motion'
import { RouterProvider, useRoute } from './lib/router'
import { PrefsProvider, usePrefs } from './state/prefs'
import { ProgressProvider } from './state/progress'
import { ToastProvider } from './state/toast'
import { AuthProvider } from './state/auth'
import { ProProvider } from './state/pro'
import { ReferralWatcher } from './state/referral'
import { QuestsProvider } from './state/quests'
import { Layout } from './components/Layout'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AprilFoolsSync } from './lib/aprilfools'
import { AprilGags } from './components/AprilGags'
import { EmptyState, LinkButton, Page, PageLoader } from './components/ui'
import Home from './pages/Home'
import { Compass } from 'lucide-react'

const Discover = lazy(() => import('./pages/Discover'))
const Library = lazy(() => import('./pages/Library'))
const FactPage = lazy(() => import('./pages/FactPage'))
const RealFake = lazy(() => import('./pages/RealFake'))
const Trivia = lazy(() => import('./pages/Trivia'))
const Mystery = lazy(() => import('./pages/Mystery'))
const Daily = lazy(() => import('./pages/Daily'))
const Profile = lazy(() => import('./pages/Profile'))
const Cabinet = lazy(() => import('./pages/Cabinet'))
const Flashcards = lazy(() => import('./pages/Flashcards'))
const Login = lazy(() => import('./pages/Login'))
const Pro = lazy(() => import('./pages/Pro'))
const Wallet = lazy(() => import('./pages/Wallet'))
const MyFacts = lazy(() => import('./pages/MyFacts'))
const Vault = lazy(() => import('./pages/Vault'))
const Stats = lazy(() => import('./pages/Stats'))
const Community = lazy(() => import('./pages/Community'))
const Game = lazy(() => import('./pages/Game'))
const Quests = lazy(() => import('./pages/Quests'))
const Secret = lazy(() => import('./pages/Secret'))
const Lab = lazy(() => import('./pages/Lab'))

function Routes() {
  const { parts } = useRoute()
  const [first] = parts
  return (
    <ErrorBoundary resetKey={parts.join('/')}>
      <RouteSwitch first={first} />
    </ErrorBoundary>
  )
}

function RouteSwitch({ first }: { first: string | undefined }) {

  useEffect(() => {
    const titles: Record<string, string> = {
      discover: 'Discover', library: 'Library', fact: 'Discovery', 'real-or-fake': 'Real or Fake',
      trivia: 'Trivia Arena', mystery: 'Mystery Lab', daily: 'Daily Challenge', profile: 'Profile', cabinet: 'Cabinet', flashcards: 'Flashcards', login: 'Log in',
      pro: 'MYTHIQ Pro', wallet: 'Wallet', 'my-facts': 'My facts', vault: 'The Vault', stats: 'Stats', community: 'Community', game: 'Fly & Drive', quests: 'Quests', leaderboard: 'Leaderboard', secret: 'Secret room', lab: 'Research Lab',
    }
    document.title = first && titles[first] ? `${titles[first]} · MYTHIQ` : 'MYTHIQ — Reality is stranger than you think.'
  }, [first])

  switch (first) {
    case undefined: return <Home />
    case 'discover': return <Discover />
    case 'library': return <Library />
    case 'fact': return <FactPage />
    case 'real-or-fake': return <RealFake />
    case 'trivia': return <Trivia />
    case 'mystery': return <Mystery />
    case 'daily': return <Daily />
    case 'profile': return <Profile />
    case 'cabinet': return <Cabinet />
    case 'flashcards': return <Flashcards />
    case 'login': return <Login />
    case 'pro': return <Pro />
    case 'wallet': return <Wallet />
    case 'my-facts': return <MyFacts />
    case 'vault': return <Vault />
    case 'stats': return <Stats />
    case 'community': return <Community />
    case 'game': return <Game />
    case 'quests': return <Quests />
    case 'leaderboard': return <Quests tab="board" />
    case 'secret': return <Secret />
    case 'lab': return <Lab />
    default:
      return (
        <Page>
          <EmptyState icon={<Compass size={26} />} title="Lost in the unknown" text="That page doesn't exist — but there's plenty that does." action={<LinkButton to="/">Back home</LinkButton>} />
        </Page>
      )
  }
}

/** Focus mode forces every framer-motion transform / layout animation off (reduced-motion users get this via "user"). */
function FocusMotion({ children }: { children: ReactNode }) {
  const { prefs } = usePrefs()
  return <MotionConfig reducedMotion={prefs.focus ? 'always' : 'user'}>{children}</MotionConfig>
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <PrefsProvider>
          <FocusMotion>
          <AuthProvider>
            <ProProvider>
              <ProgressProvider>
                <ReferralWatcher />
                <AprilFoolsSync />
                <AprilGags />
                <QuestsProvider>
                  <RouterProvider>
                    <Layout>
                      <Suspense fallback={<PageLoader />}>
                        <Routes />
                      </Suspense>
                    </Layout>
                  </RouterProvider>
                </QuestsProvider>
              </ProgressProvider>
            </ProProvider>
          </AuthProvider>
          </FocusMotion>
        </PrefsProvider>
      </ToastProvider>
    </MotionConfig>
  )
}
