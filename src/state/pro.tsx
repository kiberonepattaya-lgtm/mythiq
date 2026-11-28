import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { load, save } from '../lib/storage'
import { useAuth } from './auth'
import { setStreakFreeze } from '../lib/daily'
import type { CategoryId } from '../data/types'
import {
  DAY_MS, PLAN_BY_ID, money, TEST_CARDS, TRIAL_DAYS, brandOf, cardNumberError, expiryError,
  type Brand, type PlanId,
} from '../data/pro'

// Everything here is SIMULATED. No real payment provider is contacted, and a full card number or CVC
// is never stored — only brand + last four digits.

export interface Card { brand: Brand; last4: string; holder: string; expiry: string; declines: boolean }
export interface Tx { id: string; ts: number; kind: 'topup' | 'withdraw' | 'purchase' | 'renew' | 'trial' | 'gift' | 'bonus'; label: string; amount: number }
export interface CustomFact { id: string; ts: number; cat: CategoryId; title: string; body: string; source: string }

interface ProState {
  wallet: number
  card: Card | null
  plan: PlanId | null
  planEnds: number | null
  autoRenew: boolean
  trialEnds: number | null
  history: Tx[]
  customFacts: CustomFact[]
  /** spaced repetition: Leitner box + next due time per fact id */
  srs: Record<string, { box: number; due: number }>
}

const SRS_DAYS = [0, 1, 3, 7, 14, 30]
const EMPTY: ProState = { wallet: 0, card: null, plan: null, planEnds: null, autoRenew: true, trialEnds: null, history: [], customFacts: [], srs: {} }
export const MAX_WALLET = 1_000_000 // $10,000
export const MAX_TOPUP = 500_000 // $5,000 per top-up

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2))
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const tx = (kind: Tx['kind'], label: string, amount: number): Tx => ({ id: uid(), ts: Date.now(), kind, label, amount })

/** Applies expiry / auto-renew rules. Pure: returns the same object when nothing changed. */
function settle(s: ProState, now: number): ProState {
  if (!s.plan || s.plan === 'lifetime' || s.planEnds === null || s.planEnds > now) return s
  const plan = PLAN_BY_ID[s.plan]
  if (s.autoRenew && s.wallet >= plan.price) {
    return {
      ...s,
      wallet: s.wallet - plan.price,
      planEnds: s.planEnds + (plan.days ?? 0) * DAY_MS,
      history: [tx('renew', `${plan.name} plan renewed`, -plan.price), ...s.history].slice(0, 100),
    }
  }
  return { ...s, plan: null, planEnds: null }
}

export interface ProApi {
  ready: boolean
  isPro: boolean
  /** why the user has Pro right now */
  source: 'plan' | 'lifetime' | 'trial' | null
  wallet: number
  card: Card | null
  plan: PlanId | null
  planEnds: number | null
  autoRenew: boolean
  trialEnds: number | null
  trialAvailable: boolean
  trialUsed: boolean
  history: Tx[]
  customFacts: CustomFact[]
  srs: ProState['srs']
  gradeCard: (id: string, ok: boolean) => void
  addCard: (input: { number: string; holder: string; expiry: string; cvc: string }) => Promise<void>
  removeCard: () => void
  topUp: (cents: number) => Promise<void>
  withdraw: (cents: number) => Promise<void>
  sendGift: (cents: number, to: string) => void
  receiveGift: (cents: number, from: string) => void
  /** play-money bonus (e.g. the invite reward). Never goes past the wallet limit. */
  receiveBonus: (cents: number, label: string) => void
  subscribe: (id: PlanId) => Promise<void>
  setAutoRenew: (on: boolean) => void
  startTrial: () => void
  addFact: (f: Omit<CustomFact, 'id' | 'ts'>) => void
  updateFact: (id: string, f: Omit<CustomFact, 'id' | 'ts'>) => void
  deleteFact: (id: string) => void
  resetDemo: () => void
}

const Ctx = createContext<ProApi | null>(null)

export function ProProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return <ProInner key={user?.id ?? 'guest'} storageKey={`mythiq:pro:${user?.id ?? 'guest'}`}>{children}</ProInner>
}

function ProInner({ storageKey, children }: { storageKey: string; children: ReactNode }) {
  const [state, setState] = useState<ProState>(() => settle(load<ProState>(storageKey, EMPTY), Date.now()))
  const ref = useRef(state)
  const [now, setNow] = useState(() => Date.now())

  const commit = useCallback((fn: (s: ProState) => ProState) => {
    const next = fn(ref.current)
    ref.current = next
    setState(next)
  }, [])

  useEffect(() => { save(storageKey, state) }, [state, storageKey])

  // Re-evaluate expiry / renewal while the tab is open.
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      commit((s) => settle(s, t))
    }, 15000)
    return () => window.clearInterval(id)
  }, [commit])

  const planActive = state.plan === 'lifetime' || (!!state.plan && !!state.planEnds && state.planEnds > now)
  const trialActive = !!state.trialEnds && state.trialEnds > now
  const isPro = planActive || trialActive
  const source: ProApi['source'] = state.plan === 'lifetime' && planActive ? 'lifetime' : planActive ? 'plan' : trialActive ? 'trial' : null
  const trialUsed = state.trialEnds !== null
  setStreakFreeze(isPro) // Pro perk: one missed day a week doesn't break the Daily streak

  const addCard = useCallback<ProApi['addCard']>(async ({ number, holder, expiry, cvc }) => {
    const digits = number.replace(/\D/g, '')
    const nErr = cardNumberError(digits)
    if (nErr) throw new Error(nErr)
    if (holder.trim().length < 2) throw new Error('Enter the name on the card.')
    const eErr = expiryError(expiry)
    if (eErr) throw new Error(eErr)
    if (!/^\d{3,4}$/.test(cvc)) throw new Error('CVC must be 3 or 4 digits.')
    await sleep(700)
    const card: Card = { brand: brandOf(digits), last4: digits.slice(-4), holder: holder.trim().slice(0, 40), expiry: expiry.replace(/\s/g, ''), declines: digits === TEST_CARDS.decline }
    commit((s) => ({ ...s, card }))
  }, [commit])

  const removeCard = useCallback(() => commit((s) => ({ ...s, card: null })), [commit])

  const topUp = useCallback<ProApi['topUp']>(async (cents) => {
    const s = ref.current
    if (!s.card) throw new Error('Add a card first.')
    if (!Number.isInteger(cents) || cents < 100) throw new Error('The minimum top-up is $1.00.')
    if (cents > MAX_TOPUP) throw new Error(`The maximum single top-up is ${money(MAX_TOPUP)}.`)
    if (s.wallet + cents > MAX_WALLET) throw new Error(`Your wallet can hold at most ${money(MAX_WALLET)}.`)
    await sleep(1100)
    if (ref.current.card?.declines) throw new Error('Card declined (simulated). Try a different test card.')
    commit((x) => ({ ...x, wallet: x.wallet + cents, history: [tx('topup', `Added from ${x.card?.brand} •••• ${x.card?.last4}`, cents), ...x.history].slice(0, 100) }))
  }, [commit])

  const withdraw = useCallback<ProApi['withdraw']>(async (cents) => {
    const s = ref.current
    if (!s.card) throw new Error('Add a card first.')
    if (!Number.isInteger(cents) || cents < 100) throw new Error('The minimum withdrawal is $1.00.')
    if (cents > s.wallet) throw new Error('Not enough balance.')
    await sleep(1000)
    commit((x) => ({ ...x, wallet: x.wallet - cents, history: [tx('withdraw', `Sent to ${x.card?.brand} •••• ${x.card?.last4}`, -cents), ...x.history].slice(0, 100) }))
  }, [commit])

  const sendGift = useCallback((cents: number, to: string) => {
    if (cents > ref.current.wallet) throw new Error('Not enough balance.')
    commit((x) => ({ ...x, wallet: x.wallet - cents, history: [tx('gift', `Gift to ${to} 🎁`, -cents), ...x.history].slice(0, 100) }))
  }, [commit])
  const receiveGift = useCallback((cents: number, from: string) => {
    commit((x) => ({ ...x, wallet: x.wallet + cents, history: [tx('gift', `Gift from ${from} 🎁`, cents), ...x.history].slice(0, 100) }))
  }, [commit])

  const receiveBonus = useCallback((cents: number, label: string) => {
    commit((x) => {
      const add = Math.min(cents, Math.max(0, MAX_WALLET - x.wallet))
      return { ...x, wallet: x.wallet + add, history: [tx('bonus', label, add), ...x.history].slice(0, 100) }
    })
  }, [commit])

  const subscribe = useCallback<ProApi['subscribe']>(async (id) => {
    const plan = PLAN_BY_ID[id]
    const s = ref.current
    if (s.plan === 'lifetime') throw new Error('You already own Lifetime — nothing more to buy.')
    if (s.wallet < plan.price) throw new Error('Not enough balance — add funds first.')
    await sleep(900)
    commit((x) => {
      const t = Date.now()
      const base = x.plan === id && x.planEnds && x.planEnds > t ? x.planEnds : t
      return {
        ...x,
        wallet: x.wallet - plan.price,
        plan: id,
        planEnds: plan.days === null ? null : base + plan.days * DAY_MS,
        autoRenew: plan.days === null ? false : true,
        history: [tx('purchase', `${plan.name} plan`, -plan.price), ...x.history].slice(0, 100),
      }
    })
  }, [commit])

  const setAutoRenew = useCallback((on: boolean) => commit((s) => ({ ...s, autoRenew: on })), [commit])

  const startTrial = useCallback(() => {
    commit((s) => {
      if (s.trialEnds !== null) return s
      return { ...s, trialEnds: Date.now() + TRIAL_DAYS * DAY_MS, history: [tx('trial', `${TRIAL_DAYS}-day free trial started`, 0), ...s.history].slice(0, 100) }
    })
  }, [commit])

  const addFact = useCallback<ProApi['addFact']>((f) => commit((s) => ({ ...s, customFacts: [{ ...f, id: uid(), ts: Date.now() }, ...s.customFacts] })), [commit])
  const updateFact = useCallback<ProApi['updateFact']>((id, f) => commit((s) => ({ ...s, customFacts: s.customFacts.map((x) => (x.id === id ? { ...x, ...f } : x)) })), [commit])
  const deleteFact = useCallback((id: string) => commit((s) => ({ ...s, customFacts: s.customFacts.filter((x) => x.id !== id) })), [commit])
  const resetDemo = useCallback(() => commit((s) => ({ ...EMPTY, customFacts: s.customFacts, srs: s.srs })), [commit])
  const gradeCard = useCallback((id: string, ok: boolean) => commit((s) => {
    const box = ok ? Math.min(SRS_DAYS.length - 1, (s.srs[id]?.box ?? 0) + 1) : 0
    return { ...s, srs: { ...s.srs, [id]: { box, due: Date.now() + SRS_DAYS[box] * DAY_MS } } }
  }), [commit])

  const api = useMemo<ProApi>(
    () => ({
      ready: true, isPro, source, wallet: state.wallet, card: state.card, plan: state.plan, planEnds: state.planEnds, autoRenew: state.autoRenew,
      trialEnds: state.trialEnds, trialAvailable: !trialUsed && !isPro, trialUsed, history: state.history, customFacts: state.customFacts, srs: state.srs, gradeCard,
      addCard, removeCard, topUp, withdraw, sendGift, receiveGift, receiveBonus, subscribe, setAutoRenew, startTrial, addFact, updateFact, deleteFact, resetDemo,
    }),
    [state, isPro, source, trialUsed, addCard, removeCard, topUp, withdraw, sendGift, receiveGift, receiveBonus, subscribe, setAutoRenew, startTrial, addFact, updateFact, deleteFact, resetDemo],
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function usePro() {
  const c = useContext(Ctx)
  if (!c) throw new Error('usePro outside provider')
  return c
}
