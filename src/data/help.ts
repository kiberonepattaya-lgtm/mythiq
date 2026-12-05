// Content for the built-in guide. Plain rules + keywords — it is a help guide, not an AI model.

export interface HelpTopic {
  id: string
  title: string
  /** words people might type */
  kw: string[]
  steps: string[]
  link?: { to: string; label: string }
  /** route (first path part) where this topic is the "tip for this page" */
  page?: string
}

export const HELP: HelpTopic[] = [
  {
    id: 'start', title: 'Where do I start?', kw: ['start', 'begin', 'new', 'how', 'use', 'what is', 'help', 'tour', 'guide'],
    steps: ['MYTHIQ is a library of true, surprising facts plus games to test what you learned.', '1. Open Discover or Library and read a few facts.', '2. Tap the heart to save the ones you like.', '3. Test yourself in Trivia, Real or Fake or the Daily challenge.', '4. Earn XP, level up and unlock achievements.'],
    link: { to: '/discover', label: 'Open Discover' }, page: '',
  },
  {
    id: 'facts', title: 'Reading facts', kw: ['fact', 'facts', 'read', 'discover', 'library', 'source', 'myth', 'certain'],
    steps: ['Every fact shows a source and a label: Established, Leading theory, Still debated or Myth busted.', 'Discover shows random facts; Library lets you browse and filter by topic.', 'Open a fact for the full story. Pro members also get a Deep dive with extra context.'],
    link: { to: '/library', label: 'Open Library' }, page: 'library',
  },
  {
    id: 'trivia', title: 'Trivia Arena', kw: ['trivia', 'quiz', 'question', 'blitz', 'timed', 'marathon', 'expert', 'boss', 'mode'],
    steps: ['Pick a mode: Classic (no clock), Timed (15 s per question) or Blitz (60 s total).', 'Choose a topic and difficulty, then press Start.', 'Pro adds Marathon (25 questions), Expert (hard, 10 s) and Boss round (15 brutal questions).', 'Right answers give XP; beat your personal best to earn a star.'],
    link: { to: '/trivia', label: 'Play Trivia' }, page: 'trivia',
  },
  {
    id: 'realfake', title: 'Real or Fake', kw: ['real', 'fake', 'true', 'false', 'statement', 'streak'],
    steps: ['You see a surprising statement. Decide: is it Real or Fake?', 'After each answer you get the explanation and the source.', 'Build a streak of correct answers for bonus XP.'],
    link: { to: '/real-or-fake', label: 'Play Real or Fake' }, page: 'real-or-fake',
  },
  {
    id: 'mystery', title: 'Mystery Lab', kw: ['mystery', 'lab', 'solve', 'case', 'clue', 'detective'],
    steps: ['Each mystery is a puzzle with clues. Read them, then choose the best explanation.', 'Solved mysteries are saved to your profile and give XP.'],
    link: { to: '/mystery', label: 'Open Mystery Lab' }, page: 'mystery',
  },
  {
    id: 'daily', title: 'Daily challenge', kw: ['daily', 'today', 'streak', 'day', 'challenge'],
    steps: ['A new set of questions every day — the same for everyone.', 'Play it every day to grow your streak; Pro has a streak freeze that forgives one missed day a week. Practice mode lets you train without affecting it.', 'Pro shows three facts of the day plus a 7-day archive.'],
    link: { to: '/daily', label: 'Open Daily' }, page: 'daily',
  },
  {
    id: 'cards', title: 'Flashcards & saving', kw: ['flashcard', 'cards', 'study', 'save', 'favorite', 'favourite', 'heart', 'collection', 'learn', 'repeat'],
    steps: ['Tap the heart on a fact to save it. Free accounts can save 10; Pro is unlimited.', 'Flashcards turn your favorites, a collection, a topic or everything into a study deck. Tap a card to flip it, then press “Got it” or “Again”.', 'Pro has Smart review: cards you miss come back sooner, cards you know come back later.'],
    link: { to: '/flashcards', label: 'Open Flashcards' }, page: 'flashcards',
  },
  {
    id: 'search', title: 'Searching', kw: ['search', 'find', 'look', 'shortcut', 'keyboard', 'key'],
    steps: ['Press / (or Ctrl+K) anywhere, or tap the magnifier in the top bar, to search every fact.'],
  },
  {
    id: 'pro', title: 'What is Pro?', kw: ['pro', 'premium', 'plan', 'subscribe', 'subscription', 'trial', 'free', 'ads', 'upgrade', 'price', 'cost', 'vault'],
    steps: ['Pro removes ads and popups and unlocks Deep dives, the Vault of exclusive facts, 3 facts a day, your own facts, advanced trivia, Smart review, Stats, scenes, Christmas mode, avatars and frames.', 'Playful extras: a streak freeze (one missed day a week is forgiven), a stronger Luck Surge (60 s at ×5) and a double daily creature XP cap (60).', 'New here? You get a one-time 7-day free trial, no card needed. Plans (play-money): Weekly $1.99, Monthly $4.99, Yearly $39.99 or Lifetime $99.99 — paid from your wallet.'],
    link: { to: '/pro', label: 'See Pro plans' }, page: 'pro',
  },
  {
    id: 'wallet', title: 'Card, wallet & money', kw: ['card', 'wallet', 'money', 'pay', 'payment', 'balance', 'add', 'top', 'topup', 'withdraw', 'buy', 'test'],
    steps: ['All money here is play-money — nothing real is charged.', '1. Open Wallet (or tap the balance in the top bar) and add a test card. Use “Quick fill” for a ready-made test card, e.g. 4242 4242 4242 4242. Never enter a real card.', '2. Add money: pick an amount or type your own. You can add up to $5,000 at a time and hold up to $10,000.', '3. Pay for a plan from the balance. You can also withdraw money back to the card.', 'Tap the card to flip it and see the back.'],
    link: { to: '/wallet', label: 'Open Wallet' }, page: 'wallet',
  },
  {
    id: 'themes', title: 'Themes & scenes', kw: ['theme', 'themes', 'scene', 'color', 'colour', 'dark', 'light', 'halloween', 'christmas', 'space', 'ocean', 'arcade', 'forest', 'layout', 'look'],
    steps: ['Tap the gear (Settings) in the top bar. The Look tab has dark or light, accent colors and Scenes; the Seasonal tab has Halloween mode (free) and Christmas mode (Pro).', 'Pro adds Scenes — Cosmos, Deep Sea, Arcade and Forest — Christmas mode and 16 premium palettes. Each scene changes colors, shapes, layout, background and music.'],
  },
  {
    id: 'sound', title: 'Music & sounds', kw: ['music', 'sound', 'sounds', 'volume', 'mute', 'audio', 'loud', 'quiet', 'noise'],
    steps: ['Tap the music-note icon in the top bar to turn background music on or off.', 'Settings (gear) > Sound has sound effects, volume and the playlist player (Previous / Play / Next). The music changes with your theme.', 'Browsers only allow sound after you click something, so click once if you hear nothing.'],
  },
  {
    id: 'fun', title: 'Creatures & effects', kw: ['creature', 'creatures', 'ghost', 'fish', 'click', 'pop', 'effect', 'effects', 'trail', 'animation', 'decor', 'xp', 'playlist', 'next', 'track', 'song'],
    steps: ['Each theme has little creatures roaming the screen — ghosts in Halloween, fish in Deep Sea, butterflies in Forest. Click one to pop it for +1 XP (up to 30 XP a day, 60 for Pro). Some run from your cursor, some follow it.', 'Move the mouse to get a sparkle trail and background depth. Cards lift and glow under the cursor.', 'Settings (gear) > Effects lets you turn off creatures, scenery, the backdrop, the trail, card effects and the music visualizer one by one.'],
  },
  {
    id: 'luck', title: 'Luck Surge (clover)', kw: ['luck', 'lucky', 'clover', 'surge', 'luck surge', 'bonus', 'multiplier', 'x3', 'x5'],
    steps: ['Every so often a lucky clover 🍀 drifts across the screen. Click it to start a Luck Surge.', 'During a surge every creature you pop is worth ×3 XP for 30 seconds.', 'Pro makes it stronger: 60 seconds at ×5, and the clover shows up more often.', 'Surge XP still counts toward your daily creature XP cap (30 XP, Pro 60). Focus mode and the Effects switches hide the creatures and the clover.'],
  },
  {
    id: 'focus', title: 'Focus mode', kw: ['focus', 'distract', 'distraction', 'calm', 'quiet', 'minimal', 'plain', 'reading', 'motion', 'animations', 'lag', 'laggy'],
    steps: ['Flip the Focus switch in the top bar (or Settings > Effects) for a plain background with no effects, no creatures and no sound.', 'Your own settings come back as soon as you switch Focus off.'],
  },
  {
    id: 'settings', title: 'Settings panel', kw: ['settings', 'setting', 'gear', 'preferences', 'options', 'reset'],
    steps: ['The gear in the top bar opens Settings with four tabs: Look (mode, scenes, accent colors), Seasonal (Halloween, Christmas, jumpscares), Sound (music, effects, volume) and Effects (Focus, creatures, scenery, trail).', 'Reset theme is at the bottom. Everything is saved on this device.'],
  },
  {
    id: 'cabinet', title: 'Your Cabinet', kw: ['cabinet', 'dashboard', 'my stuff', 'avatar', 'avatars', 'frame', 'frames', 'title', 'profile', 'achievements', 'badge'],
    steps: ['Your Cabinet (the “Cabinet · Lv” button in the top bar, or /cabinet) is your personal dashboard.', 'It brings your progress, daily streak, achievements, saved facts and collections, wallet, subscription and settings together in one place.', 'Pro avatars, frames and your custom profile title are picked under Settings & account there.'],
    link: { to: '/cabinet', label: 'Open your Cabinet' }, page: 'cabinet',
  },
  {
    id: 'community', title: 'Chat, reviews & gifts', kw: ['chat', 'message', 'friend', 'review', 'reviews', 'rate', 'rating', 'stars', 'gift', 'gifts', 'present', 'send', 'community', 'jumpscare', 'jumpscares', 'scare'],
    steps: ['Community (speech-bubble icon in the top bar) has Chat, Reviews and Gifts. You need to be logged in to post. The “Host a game” button in a chat room posts a Fly & Drive invite; links in chat messages are clickable.','Chat has rooms and is for real players only: no bots. Without an online server it connects players who use this same device and browser; when the site is online it connects players on any device. Use “Copy invite link” to ask friends (log in first so your link carries your reward): you and your friend each get 50 bucks of play-money (not real money) when they join with your link. Each friend counts once, you can’t invite yourself, and there is a limit of 20 rewards per day. Without an online server you only get your reward if your friend joins on this same browser and device. Don’t share personal info, links or phone numbers — those are blocked. Use Report or Block on any message.', 'Reviews: give 1–5 stars to the site, each game mode, each theme and every fact (open a fact and scroll down).', 'Gifts: turn on Christmas mode (Pro) to send play-money presents to other real players (accounts on this device) and open the ones sent to you.', 'Halloween jumpscares are off by default. In Settings (gear) > Seasonal you can choose Mild, Strong or Extreme (Extreme asks you to confirm: about 1 in 10 clicks, very loud) and turn them off again. They only appear on their own while Halloween mode is on.'],
    link: { to: '/community', label: 'Open Community' }, page: 'community',
  },
  {
    id: 'game', title: 'Fly & Drive (plane and car game)', kw: ['game', 'fly', 'drive', 'plane', 'airplane', 'aeroplane', 'car', 'race', 'ring', 'rings', 'two player', '2 player', 'multiplayer', 'host', 'hosting', 'wasd', 'arrow', 'controls', 'boost', 'keyboard', 'play together'],
    steps: ['Fly & Drive (Play > Fly & Drive) is a simple top-down game: fly a plane or drive a car around islands, roads and a little town. Nothing crashes: vehicles just bump each other.', 'Lobby: choose 1 or 2 players, a vehicle for each (Plane or Car) and a mode. Free roam is just exploring; Ring race means collecting 10 glowing rings in order (1 to 3 laps) against the clock. Your best time is saved on this device.', 'Controls. Player 1: W A S D (W/S = faster/slower or gas/brake, A/D = steer), Space or Left Shift = boost. Player 2: arrow keys, Enter or Right Shift = boost. With one player either set works. Esc or P pauses. Touch screens get on-screen buttons for Player 1.', 'Two players share one keyboard and one screen (split-screen). Online play is not available in this build.', 'Host in chat: in Community > Chat press “Host a game”. It posts a link in the room that opens the lobby with a 2-player race already chosen. It does not connect two computers: your friend plays next to you.', 'Finishing a race gives +10 XP, once per day. Sound is a quiet engine hum; it follows your sound and Focus settings and has its own mute button. In Focus mode the game still works but without confetti or decoration.'],
    link: { to: '/game', label: 'Open Fly & Drive' }, page: 'game',
  },
  {
    id: 'quests', title: 'Daily & weekly quests', kw: ['quest', 'quests', 'mission', 'missions', 'task', 'tasks', 'chest', 'bonus', 'reward', 'rewards', 'collect', 'claim', 'reroll', 'swap', 'goal', 'goals', 'weekly'],
    steps: ['Quests (Play > Quests, or the “Today’s quests” card on Home and in your Cabinet) are little goals you finish while you play as usual: answer trivia questions, read or save facts, finish the Daily Challenge, pop creatures, finish a Fly & Drive race, build a Real or Fake streak, solve a Mystery Lab case.', 'Every day brings 3 new quests and every Monday 2 weekly ones. They depend only on the date, so everyone gets the same quests. Progress is counted from what you really do, nothing else.', 'When a quest is done, press Collect once for XP and a little play-money (not real money). Each reward can be collected once. Finish all 3 daily quests to open the bonus chest. Doing that day after day builds your quest streak.', 'Pro gives +50% on every reward and one free Swap a day: Swap replaces a daily quest you have not started yet.', 'The creature quest needs creatures on: it cannot be played in Focus mode or when creatures are switched off in Settings > Effects, so Swap it (Pro) or just do the other two.', 'Quests are saved per account, so each person on this device has their own.'],
    link: { to: '/quests', label: 'Open Quests' }, page: 'quests',
  },
  {
    id: 'leaderboard', title: 'Leaderboards', kw: ['leaderboard', 'leaderboards', 'rank', 'ranking', 'top', 'scores', 'score', 'best', 'weekly xp', 'total xp', 'longest streak', 'race time', 'compete', 'competition', 'friends'],
    steps: ['The Leaderboards tab in Quests (or /leaderboard) ranks players by Weekly XP (since Monday), Total XP, Longest streak (days in a row on the Daily Challenge) and Best race time (1-lap, 1-player ring race in Fly & Drive).', 'Only real players are listed: no bots and no made-up scores. You are highlighted so you can find yourself.', 'Without an online server it is a local leaderboard: it ranks the accounts on this device, so log in to take part. When the site is online it shows the top 20 players from any device; your own numbers are uploaded for you and nothing else about you is shared.', 'On your own? Use “Copy invite link” on the board to ask a friend: you each get 50 bucks of play-money when they join.'],
    link: { to: '/leaderboard', label: 'Open Leaderboards' }, page: 'leaderboard',
  },
  {
    id: 'login', title: 'Log in & accounts', kw: ['login', 'log', 'sign', 'signup', 'account', 'password', 'username', 'guest', 'register'],
    steps: ['Open Log in. Choose Sign Up to make an account (just a username and a password of 6+ characters) or Log In if you have one.', 'You can also continue as a guest. Guest progress is carried into your account when you sign up.', 'Accounts are stored in this browser, so use the same address each time (localhost and an IP address count as different places).'],
    link: { to: '/login', label: 'Open Log in' }, page: 'login',
  },
  {
    id: 'extras', title: 'My facts, Vault & Stats (Pro)', kw: ['my facts', 'own', 'create', 'write', 'vault', 'stats', 'statistics', 'export', 'download', 'chart', 'milestone'],
    steps: ['My facts: write and keep your own facts, and export them as Markdown or JSON.', 'Vault: over 100 rare facts with full stories and deep dives.', 'Stats: charts, accuracy per game, topic coverage and milestones. You can also export your progress.'],
    link: { to: '/vault', label: 'Open the Vault' }, page: 'vault',
  },
]

export const TOUR: { text: string; to: string }[] = [
  { text: 'Welcome! This is the home page. Let’s do a 5-step tour.', to: '/' },
  { text: 'Discover is where you read random surprising facts. Tap the heart to save one.', to: '/discover' },
  { text: 'Trivia Arena tests what you know. Try Classic mode first.', to: '/trivia' },
  { text: 'The Daily challenge changes every day — keep your streak alive.', to: '/daily' },
  { text: 'The gear (Settings) in the top bar changes theme, music, volume and effects, and Focus mode calms everything down. Pro unlocks more.', to: '/pro' },
]
