import type { Platform, ViralPost, Experiment, Lead, SavedIdea, TeardownRatings } from './types'

export function generateRatings(post: Omit<ViralPost, 'viralityScore' | 'hitViralTarget'> | ViralPost): TeardownRatings {
  const { metrics, content, platform } = post
  const totalEng = metrics.likes + metrics.comments + metrics.shares
  const engRate = metrics.views > 0 ? totalEng / metrics.views : 0

  const hookWords = ['hot take', 'we just', 'i made', 'watch this', 'honest', 'real talk', 'nobody is', 'can you tell', 'quiz', 'spoiler']
  const hookScore = Math.min(10, 5 + hookWords.filter(w => content.toLowerCase().includes(w)).length * 1.5 + (content.length < 160 ? 1 : 0))

  const isDemo = /demo|watch|made|generated|created|built/.test(content.toLowerCase())
  const isThread = /🧵|thread|here's|step/.test(content.toLowerCase())
  const isList = /\d\s+(ways|things|reasons|steps)/.test(content.toLowerCase())
  const isComparison = /vs|compare|versus|difference/.test(content.toLowerCase())
  const formatType = isThread ? 'Thread' : isDemo ? 'Demo' : isList ? 'List' : isComparison ? 'Comparison' : 'Post'
  const formatScore = isThread ? 8 : isDemo ? 9 : isList ? 7 : isComparison ? 8 : 5

  const hasPrice = /₹|cost|free|budget/.test(content)
  const hasClaim = /first|only|never|no one|nobody/.test(content.toLowerCase())
  const triggerScore = Math.min(10, 5 + (hasPrice ? 2 : 0) + (hasClaim ? 2 : 0) + (isDemo ? 1 : 0))
  const triggerLabel = hasPrice ? 'Surprise (cost)' : hasClaim ? 'Disbelief (bold claim)' : isDemo ? 'Excitement' : 'Curiosity'

  const distribScore = platform === 'linkedin' ? 7 : platform === 'reddit' ? 6 : metrics.shares > 10000 ? 9 : metrics.shares > 5000 ? 8 : 6

  const mechScore = isThread ? 9 : platform === 'reddit' ? 8 : metrics.comments > 5000 ? 9 : metrics.shares > 10000 ? 9 : 7
  const mechLabel = isThread ? 'Thread reshares' : platform === 'reddit' ? 'Community upvotes + cross-posts' : 'Organic retweets + communities'

  const engScore = Math.min(10, Math.round(engRate * 500 + 3))

  const hasGenesis = /genesis/.test(content.toLowerCase())
  const hasSignup = /beta|sign.?up|access|link/.test(content.toLowerCase())
  const convScore = hasGenesis && hasSignup ? 10 : hasGenesis ? 8 : hasSignup ? 7 : 5

  return {
    openingHook: { score: Math.round(hookScore), note: `${Math.round(hookScore) >= 8 ? 'Strong' : 'Moderate'} hook`, detail: 'What made someone stop scrolling?' },
    contentFormat: { score: formatScore, note: formatType, detail: 'Demo, controversy, humour, tutorial, experiment?' },
    emotionalTrigger: { score: Math.round(triggerScore), note: triggerLabel, detail: 'Surprise, curiosity, excitement, disbelief?' },
    firstDistributor: { score: distribScore, note: platform === 'linkedin' ? 'Professional network' : platform === 'reddit' ? 'Community post' : 'Creator account', detail: 'Who initially amplified it?' },
    distributionMechanism: { score: mechScore, note: mechLabel, detail: 'Reposts, comments, communities, influencers?' },
    engagement: { score: Math.min(10, engScore), note: `${(engRate * 100).toFixed(1)}% eng rate`, detail: 'Views, likes, comments, shares, upvotes' },
    conversionPotential: { score: convScore, note: convScore >= 8 ? 'High — direct CTA to GENESIS' : convScore >= 6 ? 'Medium — implied product' : 'Low — topic awareness only', detail: 'Would someone actually try the tool?' },
  }
}

function computeScores(
  posts: Omit<ViralPost, 'viralityScore' | 'hitViralTarget'>[],
  platform: Platform
): ViralPost[] {
  const raw = posts.map(
    p =>
      p.metrics.views * 0.0001 +
      p.metrics.likes * 0.5 +
      p.metrics.comments * 1 +
      p.metrics.shares * 2
  )
  const max = Math.max(...raw) || 1
  const hitTarget: Record<Platform, (m: ViralPost['metrics']) => boolean> = {
    x: m => m.likes >= 1000 || m.shares >= 500 || m.views >= 100000,
    reddit: m => m.likes >= 5000,
    linkedin: m => m.views >= 50000 || m.likes >= 1000,
  }
  return posts.map((p, i) => ({
    ...p,
    viralityScore: Math.round((raw[i] / max) * 100),
    hitViralTarget: hitTarget[platform](p.metrics),
    teardownRatings: p.teardownRatings ?? (p.teardown ? generateRatings(p) : undefined),
  }))
}

// Start empty — click "Refresh posts" on each platform page to load real posts
// with real URLs (Reddit: exact thread link, X: exact tweet URL).
const rawXPosts: Omit<ViralPost, 'viralityScore' | 'hitViralTarget'>[] = []
const rawRedditPosts: Omit<ViralPost, 'viralityScore' | 'hitViralTarget'>[] = []
const rawLinkedInPosts: Omit<ViralPost, 'viralityScore' | 'hitViralTarget'>[] = []

export const defaultXPosts = computeScores(rawXPosts, 'x')
export const defaultRedditPosts = computeScores(rawRedditPosts, 'reddit')
export const defaultLinkedInPosts = computeScores(rawLinkedInPosts, 'linkedin')

export const defaultExperiments: Experiment[] = [
  {
    id: 'exp1',
    platform: 'x',
    content:
      'We turned a customer testimonial into a full Hindi film scene with GENESIS. Here\'s the prompt we used. 🧵',
    postedAt: '2026-11-11T10:00:00Z',
    impressions: 42000,
    engagements: 1800,
    clicks: 340,
    signups: 28,
    status: 'done',
    notes: 'Strong opening day, tapered after 48h. Try posting at 8am next time.',
  },
  {
    id: 'exp2',
    platform: 'linkedin',
    content:
      'The economics of AI film production — why ₹5,000 beats ₹5,00,000 for regional language content.',
    postedAt: '2026-11-12T09:00:00Z',
    impressions: 18000,
    engagements: 920,
    clicks: 180,
    signups: 12,
    status: 'live',
    notes: 'Still gaining traction. Check in 48h.',
  },
]

// Start empty — click "Scrape fresh leads" to load real Freelancer/Upwork jobs.
export const defaultLeads: Lead[] = []

export const defaultSavedIdeas: SavedIdea[] = [
  {
    id: 'idea1',
    platform: 'x',
    content:
      'We turned a customer testimonial into a full Hindi film scene with GENESIS. Here\'s the exact prompt. 🧵',
    angle: 'Case study + prompt reveal',
    createdAt: '2026-11-10T10:00:00Z',
  },
  {
    id: 'idea2',
    platform: 'reddit',
    content:
      'Detailed breakdown: why AI dialogue sounds natural in regional languages (and when it doesn\'t). Every failure I hit building GENESIS and what fixed it.',
    angle: 'Technical honesty post',
    createdAt: '2026-11-09T14:00:00Z',
  },
  {
    id: 'idea3',
    platform: 'linkedin',
    content:
      'The 3 biggest myths about AI-generated content in Indian cinema — and what the data actually shows.',
    angle: 'Myth-busting',
    createdAt: '2026-11-08T09:00:00Z',
  },
]

export const IDEA_TEMPLATES: Array<{ content: string; angle: string; platform: Platform }> = [
  {
    platform: 'x',
    content: 'Hot take: the first AI-generated Bollywood blockbuster will come from a 2-person team, not a studio. Here\'s why the economics make this inevitable. 🧵',
    angle: 'Contrarian prediction + economics',
  },
  {
    platform: 'x',
    content: 'I generated the same scene 10 times with different prompts. The difference in output quality was 10x based on this one prompt change. Here\'s what it was:',
    angle: 'Prompt engineering reveal',
  },
  {
    platform: 'reddit',
    content: 'What I wish I knew before using AI to make content in my regional language — a list of things the marketing doesn\'t tell you.',
    angle: 'Honest limitations post',
  },
  {
    platform: 'reddit',
    content: 'I ran a poll: 500 viewers watched an AI-generated Tamil film without knowing it was AI. Here are their reactions.',
    angle: 'Social experiment + data',
  },
  {
    platform: 'linkedin',
    content: 'If you\'re a brand spending money on traditional Hindi ad production in 2026, I need you to see this cost comparison. The gap is bigger than you think.',
    angle: 'B2B cost argument',
  },
  {
    platform: 'linkedin',
    content: '6 months building GENESIS. Here are the 6 things that worked, the 3 things that failed, and the 1 insight that changed everything.',
    angle: 'Founder reflection',
  },
  {
    platform: 'x',
    content: 'Quiz: which of these 3 clips was shot on a real camera and which are AI? Most filmmakers got it wrong in our test. Drop your guesses 👇',
    angle: 'Interactive quiz',
  },
  {
    platform: 'linkedin',
    content: 'Regional Indian language content gets 60% more engagement per follower than English-language content on the same topics. Here\'s the data and why it matters for your brand.',
    angle: 'Data-driven content argument',
  },
]
