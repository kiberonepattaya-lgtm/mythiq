import { useEffect, useRef } from 'react'
import { useAuth } from './auth'
import { usePro } from './pro'
import { useToast } from './toast'
import { REF_EVENT, claimInvite, getPending } from '../lib/referral'
import { CHAT_ONLINE, REFERRAL_CENTS, claimReferrals, useSocial } from '../lib/social'

/** Renders nothing. Pays invite rewards: to a visitor who opened a friend's link, and to an inviter whose friend joined. */
export function ReferralWatcher() {
  const { user } = useAuth()
  const pro = usePro()
  const toast = useToast()
  const { referrals } = useSocial()
  const proRef = useRef(pro)
  proRef.current = pro
  const saved = useRef(false)

  const uid = user?.id
  const name = user?.username
  const waiting = uid ? referrals.filter((r) => r.inviter === uid && !r.claimed).length : 0

  // The visitor's side: someone opened a friend's link.
  useEffect(() => {
    const run = async () => {
      if (!getPending()) return
      if (!uid || !name) {
        if (!saved.current) { saved.current = true; toast({ kind: 'info', title: 'Invite saved', text: `Log in or sign up to get ${REFERRAL_CENTS / 100} bucks.` }) }
        return
      }
      const res = await claimInvite({ id: uid, name })
      // Pay even if this effect was already cleaned up: the claim is recorded, so it must not be lost.
      if (res.kind === 'paid') {
        proRef.current.receiveBonus(REFERRAL_CENTS, `Invite bonus: joined with ${res.inviter}'s link`)
        toast({ kind: 'success', title: 'Welcome!', text: `You and ${res.inviter} got ${REFERRAL_CENTS / 100} bucks. (Play-money.)` })
      } else if (res.kind === 'cap') {
        toast({ kind: 'info', title: 'That invite link is used up for today', text: 'Ask your friend to try again tomorrow.' })
      }
    }
    void run()
    window.addEventListener(REF_EVENT, run)
    return () => window.removeEventListener(REF_EVENT, run)
  }, [uid, name]) // eslint-disable-line react-hooks/exhaustive-deps

  // The inviter's side: collect rewards for friends who joined (when you open the site, log in, or come back to the tab).
  useEffect(() => {
    if (!uid) return
    const run = async () => {
      const got = await claimReferrals(uid)
      if (!got.length) return
      const total = got.length * REFERRAL_CENTS
      proRef.current.receiveBonus(total, got.length === 1 ? `Invite reward: ${got[0].invitedName} joined` : `Invite rewards: ${got.length} friends joined`)
      toast({ kind: 'success', title: got.length === 1 ? `Your friend ${got[0].invitedName} joined` : `${got.length} friends joined`, text: `+${total / 100} bucks (play-money)` })
    }
    void run()
    if (!CHAT_ONLINE) return
    const onVisible = () => { if (!document.hidden) void run() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [uid, waiting]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}
