// A copy of the Lab checklist (src/lib/lab.ts in the frontend). test/questions.test.ts fails if the two lists drift apart.
export interface Question { id: string; label: string; hint: string }

const q = (id: string, label: string, hint: string): Question => ({ id, label, hint })

export const QUESTIONS: Question[] = [
  q('purpose', 'What is this site for?', 'Say it in one sentence, as a visitor would explain it.'),
  q('audience', 'Who seems to be the target audience?', 'Age, interests, experience. Note what made you think so.'),
  q('nav-main', 'How is the main navigation organised?', 'Top bar, sidebar, menu button? How many items, what are they called?'),
  q('nav-find', 'How easy was it to find a key page or answer?', 'What did you look for, how many clicks did it take?'),
  q('layout-home', 'How is the home page laid out?', 'Sections from top to bottom, columns, cards, hero area.'),
  q('layout-space', 'How dense or spacious does it feel?', 'Whitespace, size of blocks, how much is on screen at once.'),
  q('layout-cta', 'Where do the main calls to action appear?', 'Buttons or links that ask you to do something. Where and how prominent?'),
  q('type-fonts', 'Which kinds of fonts are used?', 'Serif, sans-serif, rounded, handwritten? One family or several?'),
  q('type-hierarchy', 'How does the text show what matters most?', 'Headline sizes, weights, line length, spacing between lines.'),
  q('colour-palette', 'What is the colour palette?', 'Main colours, background light or dark, accent colour.'),
  q('colour-use', 'How is colour used to guide attention?', 'Which things use the accent colour? Any colour that carries meaning?'),
  q('motion-anim', 'What moves, and how?', 'Page transitions, hover effects, scrolling effects. Fast or slow? Can it be switched off?'),
  q('motion-tone', 'What is the overall personality?', 'Playful, serious, calm, bold? Which details create that feeling?'),
  q('mobile-layout', 'What changes on a phone-sized screen?', 'Resize the window or use a phone. What moves, hides or stacks?'),
  q('mobile-touch', 'Is it comfortable to use by touch?', 'Size of buttons, space between them, anything hard to tap.'),
  q('a11y-keyboard', 'What happens when you use only the keyboard?', 'Press Tab. Can you see where you are? Can you reach everything?'),
  q('a11y-read', 'How readable is it?', 'Contrast, text size, image descriptions, captions on video.'),
  q('feat-core', 'What is the main thing a visitor can do?', 'Buy, read, play, search, book, learn. Describe the steps.'),
  q('feat-account', 'How do sign-up, log-in or contact work?', 'Number of steps, what is asked for, what feedback you get.'),
  q('feat-unique', 'Which feature stood out as useful or unusual?', 'Something you have not seen elsewhere, and why it works or not.'),
  q('perf-load', 'How fast did it feel to load?', 'Only what you noticed yourself: waiting, jumping layout, slow images.'),
  q('perf-feedback', 'What feedback appears while things load or save?', 'Spinners, skeleton screens, messages, or nothing at all.'),
  q('content-voice', 'How does the writing sound?', 'Friendly, formal, funny? Short or long sentences? Any jargon?'),
  q('content-media', 'What kind of images, video or illustration is used?', 'Photos, icons, drawings, 3D? Is the style consistent?'),
]

export const QUESTION_IDS = new Set(QUESTIONS.map((x) => x.id))
export const questionById = (id: string) => QUESTIONS.find((x) => x.id === id)
