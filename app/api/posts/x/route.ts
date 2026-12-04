import { NextResponse } from 'next/server'
import type { ViralPost } from '@/lib/types'

function rawScore(m: ViralPost['metrics']) {
  return m.views * 0.0001 + m.likes * 0.5 + m.comments * 1 + m.shares * 2
}

// Nitter instances to try in order when no Bearer Token is configured.
// Nitter is an open-source Twitter frontend that exposes search RSS feeds
// without requiring any API key.
const NITTER_INSTANCES = [
  'https://nitter.poast.org',
  'https://nitter.cz',
  'https://nitter.privacydev.net',
]

const NITTER_QUERIES = [
  'AI video Hindi India language film',
  'Hindi Tamil Telugu AI generated video India',
  'GENESIS AI film production India regional',
  'Indian language AI video generation',
]

function nitterToXUrl(nitterUrl: string, instance: string): string {
  return nitterUrl.replace(instance, 'https://x.com')
}

async function fetchNitterRSS(query: string, instance: string): Promise<ViralPost[]> {
  const url = `${instance}/search/rss?q=${encodeURIComponent(query)}&f=tweets`
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RSS reader)' },
    signal: AbortSignal.timeout(5000),
    next: { revalidate: 300 },
  })
  if (!res.ok) return []

  const xml = await res.text()
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
  const posts: ViralPost[] = []

  for (let i = 0; i < items.length; i++) {
    const item = items[i][1]
    // CDATA title format: "Username: tweet text"
    const rawTitle =
      item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/)?.[1] ??
      item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ??
      ''
    const link =
      item.match(/<link>([\s\S]*?)<\/link>/)?.[1]?.trim() ??
      item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/)?.[1]?.trim() ??
      ''
    const pubDate = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? ''

    if (!link.includes('/status/')) continue

    const username = link.match(/\/([^/]+)\/status\//)?.[1] ?? 'unknown'
    const colonIdx = rawTitle.indexOf(': ')
    const content = colonIdx > -1 ? rawTitle.slice(colonIdx + 2) : rawTitle

    posts.push({
      id: `nitter-${username}-${i}`,
      platform: 'x',
      author: username,
      handle: `@${username}`,
      content: content.trim(),
      url: nitterToXUrl(link, instance),
      postedAt: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
      metrics: { views: 0, likes: 0, comments: 0, shares: 0 },
      viralityScore: 50,
      hitViralTarget: false,
    })
  }
  return posts
}

async function tryAllNitter(): Promise<ViralPost[]> {
  for (const instance of NITTER_INSTANCES) {
    try {
      const results = await Promise.all(
        NITTER_QUERIES.map(q => fetchNitterRSS(q, instance))
      )
      const seen = new Set<string>()
      const merged: ViralPost[] = []
      for (const batch of results) {
        for (const p of batch) {
          if (!seen.has(p.url)) {
            seen.add(p.url)
            merged.push(p)
          }
        }
      }
      if (merged.length > 0) return merged
    } catch {
      // try next instance
    }
  }
  return []
}

export async function GET() {
  const token = process.env.X_BEARER_TOKEN

  // ── Official X API (requires Bearer Token) ───────────────────────────────
  if (token) {
    const query =
      '(AI video OR Hindi film OR "regional language" OR GENESIS AI) India -is:retweet lang:en'
    const url = new URL('https://api.twitter.com/2/tweets/search/recent')
    url.searchParams.set('query', query)
    url.searchParams.set('tweet.fields', 'public_metrics,created_at,author_id')
    url.searchParams.set('expansions', 'author_id')
    url.searchParams.set('user.fields', 'username,name')
    url.searchParams.set('max_results', '25')

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 300 },
    })

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      return NextResponse.json({
        posts: [],
        error: `X API error ${res.status} — ${body.slice(0, 200)}`,
      })
    }

    const { data = [], includes = {} } = await res.json()
    const userMap = new Map<string, { name: string; username: string }>(
      (includes.users ?? []).map((u: { id: string; name: string; username: string }) => [u.id, u])
    )

    const rawPosts: Omit<ViralPost, 'viralityScore' | 'hitViralTarget'>[] = data.map((t: {
      id: string; text: string; created_at: string; author_id: string
      public_metrics: { impression_count: number; like_count: number; reply_count: number; retweet_count: number; quote_count: number }
    }) => {
      const user = userMap.get(t.author_id) ?? { name: 'Unknown', username: 'unknown' }
      const m = t.public_metrics ?? {}
      return {
        id: `x-${t.id}`,
        platform: 'x' as const,
        author: user.name,
        handle: `@${user.username}`,
        content: t.text,
        url: `https://x.com/${user.username}/status/${t.id}`,
        postedAt: t.created_at,
        metrics: {
          views: m.impression_count ?? 0,
          likes: m.like_count ?? 0,
          comments: m.reply_count ?? 0,
          shares: (m.retweet_count ?? 0) + (m.quote_count ?? 0),
        },
      }
    })

    if (rawPosts.length === 0) {
      return NextResponse.json({ posts: [], message: 'No recent tweets matched the search.' })
    }

    rawPosts.sort((a, b) => rawScore(b.metrics) - rawScore(a.metrics))
    const maxS = Math.max(...rawPosts.map(p => rawScore(p.metrics)), 1)

    const posts: ViralPost[] = rawPosts.map(p => ({
      ...p,
      viralityScore: Math.round((rawScore(p.metrics) / maxS) * 100),
      hitViralTarget:
        p.metrics.likes >= 1000 || p.metrics.shares >= 500 || p.metrics.views >= 100000,
    }))

    return NextResponse.json({ posts })
  }

  // ── Nitter fallback (no token needed) ────────────────────────────────────
  const nitterPosts = await tryAllNitter()
  if (nitterPosts.length > 0) {
    return NextResponse.json({
      posts: nitterPosts,
      source: 'nitter',
      message: `Loaded ${nitterPosts.length} posts via Nitter (public mirror). Add X_BEARER_TOKEN for official metrics.`,
    })
  }

  // ── Neither worked — show setup instructions ──────────────────────────────
  return NextResponse.json({
    posts: [],
    needsSetup: true,
    platform: 'x',
    steps: [
      'Go to developer.twitter.com and sign up for a free account.',
      'Create a new project + app (Free tier gives 1 app).',
      'Copy the "Bearer Token" from the Keys & Tokens tab.',
      'Create .env.local in the project root and add: X_BEARER_TOKEN=your_token_here',
      'Restart the dev server (or add it to Vercel environment variables), then click Refresh.',
    ],
  })
}
