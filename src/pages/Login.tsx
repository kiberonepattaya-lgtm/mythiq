import { useState } from 'react'
import { Eye, EyeOff, LogIn, LogOut, UserPlus } from 'lucide-react'
import { Button, EmptyState, LinkButton, Page } from '../components/ui'
import { useNavigate } from '../lib/router'
import { useAuth } from '../state/auth'
import { useToast } from '../state/toast'

const FIELD = 'surface w-full rounded-full px-5 py-3 outline-none placeholder:text-muted focus:border-accent'

export default function Login() {
  const { cloud, user, signIn, signUp, signOut } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)

  if (user) {
    return (
      <Page className="!max-w-xl">
        <EmptyState
          icon={<LogIn size={26} />}
          title={`Signed in as ${user.username}`}
          text={cloud ? 'Your progress and favorites are saved to your account.' : 'Your progress and favorites are saved under your account on this device.'}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <LinkButton to="/">Keep exploring</LinkButton>
              <Button variant="outline" icon={<LogOut size={16} />} onClick={signOut}>Log out</Button>
            </div>
          }
        />
      </Page>
    )
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await (mode === 'in' ? signIn : signUp)(username, password)
      toast({ kind: 'success', title: mode === 'in' ? 'Welcome back' : 'Account created', text: cloud ? 'Your progress is now saved to your account.' : 'Your progress is now saved under your account.' })
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
      setBusy(false)
    }
  }

  const nameOk = /^[a-z0-9_]{3,20}$/.test(username.trim().toLowerCase())
  const passOk = password.length >= 6
  const switchMode = (m: 'in' | 'up') => { setMode(m); setError('') }

  return (
    <Page className="!max-w-md">
      <div className="mb-6 text-center">
        <h1 className="display-l">{mode === 'in' ? 'Welcome back' : <>Sign up &amp; <span className="text-gradient">play</span></>}</h1>
        <p className="mt-2 text-sm text-muted">{mode === 'in' ? 'Log in with your username and password.' : 'Pick a username and a password. That’s it — no email needed.'}</p>
      </div>

      <div className="surface mb-4 grid grid-cols-2 gap-1 rounded-full p-1" role="tablist" aria-label="Log in or sign up">
        {([['in', 'Log In'], ['up', 'Sign Up']] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)}
            className={`rounded-full py-2.5 font-display font-semibold transition-colors ${mode === m ? 'bg-accent text-onaccent glow-sm' : 'text-muted hover:text-fg'}`}>
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="surface flex flex-col gap-4 rounded-3xl p-6" noValidate>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} placeholder="Username" className={FIELD} />
          {mode === 'up' && username && <span className={`px-2 text-xs ${nameOk ? 'text-good' : 'text-muted'}`}>{nameOk ? '✓ Looks good' : '3–20 characters: letters, numbers or _'}</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Password
          <span className="relative block">
            <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} placeholder="Password" className={`${FIELD} pr-14`} />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted hover:text-fg">
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
          {mode === 'up' && password && <span className={`px-2 text-xs ${passOk ? 'text-good' : 'text-muted'}`}>{passOk ? '✓ Good to go' : 'At least 6 characters'}</span>}
        </label>
        {error && <p role="alert" className="rounded-xl bg-bad/10 px-4 py-2.5 text-sm text-bad">{error}</p>}
        <Button type="submit" size="lg" loading={busy} disabled={!username || !password} icon={mode === 'in' ? <LogIn size={18} /> : <UserPlus size={18} />}>
          {busy ? 'Please wait…' : mode === 'in' ? 'Log In' : 'Sign Up'}
        </Button>
        <p className="text-center text-sm text-muted">
          {mode === 'in' ? 'New here? ' : 'Already have an account? '}
          <button type="button" onClick={() => switchMode(mode === 'in' ? 'up' : 'in')} className="font-medium text-accent2 hover:underline">{mode === 'in' ? 'Create an account' : 'Log in'}</button>
        </p>
        {mode === 'up' && <p className="text-xs text-muted">Anything you’ve already done as a guest on this device is carried into your new account.</p>}
        {!cloud && <p className="text-xs text-muted">Accounts are stored in this browser only. Open the site from the same address each time (localhost and an IP address count as different places).</p>}
      </form>
      <p className="mt-5 text-center"><LinkButton to="/" variant="ghost" size="sm">Continue as guest</LinkButton></p>
    </Page>
  )
}
