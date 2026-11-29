#!/usr/bin/env node
/**
 * Development seed for the event surface.
 *
 * This is **not** a migration and **not** production data: it exists so the
 * discovery, calendar and detail pages can be reviewed against a realistic
 * catalogue before real organizers exist. It refuses to run in production and is
 * idempotent (existing slugs are left untouched).
 *
 * Usage: DATABASE_URL=postgres://… node scripts/seed-dev.mjs
 */
import { randomUUID } from 'node:crypto'
import pg from 'pg'

if (process.env.NODE_ENV === 'production') {
  console.error('refusing to seed demo content in production')
  process.exit(1)
}
const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const ORGANIZER_PHONE = '+989120000001'
const ORGANIZER_NAME = 'دورهمی‌های محله'
const ORGANIZER_SLUG = 'mahalleh'
const COMMUNITY_SLUG = 'mahalleh-community'

const CITIES = {
  tehran: '22222222-0000-4000-8000-000000000001',
  karaj: '22222222-0000-4000-8000-000000000002',
  isfahan: '22222222-0000-4000-8000-000000000003',
  mashhad: '22222222-0000-4000-8000-000000000004',
  shiraz: '22222222-0000-4000-8000-000000000005',
  tabriz: '22222222-0000-4000-8000-000000000006',
}
const CATEGORIES = {
  music: '11111111-0000-4000-8000-000000000001',
  outdoors: '11111111-0000-4000-8000-000000000002',
  learning: '11111111-0000-4000-8000-000000000003',
  food: '11111111-0000-4000-8000-000000000004',
  tech: '11111111-0000-4000-8000-000000000005',
  culture: '11111111-0000-4000-8000-000000000006',
  sport: '11111111-0000-4000-8000-000000000007',
  craft: '11111111-0000-4000-8000-000000000008',
}

const events = [
  {
    slug: 'rooftop-tea',
    title: 'چای و غروب روی بام',
    description:
      'یک غروب آرام روی بام، با چای تازه‌دم و آدم‌هایی که تازه می‌شناسی. بیا و چند نفر تازه به جمع ما اضافه کن.',
    category: 'food',
    city: 'tehran',
    venue: 'بام کافهٔ هفت‌چشمه',
    capacity: 18,
    day: 2,
    hour: 15,
    minute: 30,
    duration: 150,
  },
  {
    slug: 'tiny-concert',
    title: 'کنسرت کوچک حیاط',
    description: 'سه نوازنده، یک حیاط قدیمی و چهل صندلی. موسیقی بی‌بلندگو، فقط همان‌قدر که بشنوی.',
    category: 'music',
    city: 'tehran',
    venue: 'خانهٔ حیاط، خیابان ایرانشهر',
    capacity: 40,
    day: 3,
    hour: 19,
    minute: 0,
    duration: 120,
  },
  {
    slug: 'alborz-hike',
    title: 'پیاده‌روی صبح در البرز',
    description: 'یک مسیر چهارساعته و آرام در دامنه‌های البرز، با راهنمای محلی و استراحت برای صبحانه.',
    category: 'outdoors',
    city: 'karaj',
    venue: 'ابتدای مسیر دربند‌دره',
    capacity: 15,
    day: 5,
    hour: 6,
    minute: 0,
    duration: 240,
  },
  {
    slug: 'book-club',
    title: 'باشگاه کتاب: شب‌های بی‌خوابی',
    description: 'این ماه دربارهٔ «شب‌های بی‌خوابی» حرف می‌زنیم. لازم نیست کتاب را تمام کرده باشی؛ کنجکاوی کافی است.',
    category: 'learning',
    city: 'tehran',
    venue: 'کتاب‌فروشی هفت‌گانه',
    capacity: 20,
    day: 6,
    hour: 18,
    minute: 30,
    duration: 90,
  },
  {
    slug: 'pottery-workshop',
    title: 'کارگاه سفال برای تازه‌کارها',
    description: 'با گل و چرخ سفال آشنا می‌شویم و هر کس یک کاسهٔ کوچک با خودش می‌برد. وسایل همه هست.',
    category: 'craft',
    city: 'isfahan',
    venue: 'کارگاه سفال نقش جهان',
    capacity: 12,
    day: 8,
    hour: 16,
    minute: 0,
    duration: 180,
  },
  {
    slug: 'photo-walk',
    title: 'قدم‌زدن با دوربین در بازار',
    description: 'دو ساعت قدم زدن در بازار و عکاسی از آدم‌ها و نور. با هر دوربینی، حتی موبایل.',
    category: 'culture',
    city: 'tehran',
    venue: 'دروازهٔ بازار، خیابان ۱۵ خرداد',
    capacity: 14,
    day: 9,
    hour: 9,
    minute: 0,
    duration: 120,
  },
  {
    slug: 'street-food-night',
    title: 'شب غذای خیابانی',
    description: 'چند غرفهٔ کوچک از آشپزهای خانگی و یک شب گپ و خنده دور میزهای بلند.',
    category: 'food',
    city: 'shiraz',
    venue: 'حیاط فرهنگسرای نیاوران',
    capacity: 60,
    day: 11,
    hour: 20,
    minute: 0,
    duration: 150,
  },
  {
    slug: 'board-game-cafe',
    title: 'بازی‌های رومیزی، تازه‌کارها',
    description: 'یک عصر بازی با توضیح قواعد از صفر. میزها بر اساس علاقه تقسیم می‌شوند.',
    category: 'tech',
    city: 'tehran',
    venue: 'کافه بازی ده‌گانه',
    capacity: 24,
    day: 12,
    hour: 17,
    minute: 0,
    duration: 180,
  },
  {
    slug: 'online-book-club',
    title: 'باشگاه کتاب آنلاین',
    description: 'از هر شهری که هستی، دربارهٔ یک داستان کوتاه گپ می‌زنیم. پیوند جلسه پس از ثبت‌نام می‌آید.',
    category: 'learning',
    city: null,
    venue: null,
    onlineUrl: 'https://meet.example/dorehami-book-club',
    capacity: 30,
    day: 4,
    hour: 20,
    minute: 0,
    duration: 75,
  },
]

const client = new pg.Client({ connectionString })
await client.connect()

try {
  await client.query('begin')

  const existingUser = await client.query('select id from users where phone = $1', [ORGANIZER_PHONE])
  let userId = existingUser.rows[0]?.id
  if (!userId) {
    const user = await client.query(
      `insert into users (id, phone, status, onboarded_at, created_at, updated_at)
       values ($1, $2, 'active', now(), now(), now())
       returning id`,
      [randomUUID(), ORGANIZER_PHONE],
    )
    userId = user.rows[0].id
  }

  await client.query(
    `insert into user_profiles (user_id, display_name, created_at, updated_at)
     values ($1, $2, now(), now())
     on conflict (user_id) do update set display_name = excluded.display_name, updated_at = now()`,
    [userId, ORGANIZER_NAME],
  )

  await client.query(
    `insert into organizer_profiles
       (user_id, page_slug, display_name, bio, trust_level, verification_status, created_at, updated_at)
     values ($1, $2, $3, $4, 'established', 'verified', now(), now())
     on conflict (user_id) do update set updated_at = now()`,
    [userId, ORGANIZER_SLUG, ORGANIZER_NAME, 'یک گروه محلی که دورهمی‌های کوچک و آرام می‌سازد.'],
  )

  // A couple of stable community profiles make the member/community surfaces
  // readable before real people join. These are sample *records*, not a bypass:
  // they live in the development database and are created only when absent.
  const demoPeople = [
    { phone: '+989120000002', name: 'سارا محمدی' },
    { phone: '+989120000003', name: 'امیر رضایی' },
  ]
  const demoUserIds = []
  for (const person of demoPeople) {
    const found = await client.query('select id from users where phone = $1', [person.phone])
    let demoId = found.rows[0]?.id
    if (!demoId) {
      const inserted = await client.query(
        `insert into users (id, phone, status, onboarded_at, created_at, updated_at)
         values ($1, $2, 'active', now(), now(), now()) returning id`,
        [randomUUID(), person.phone],
      )
      demoId = inserted.rows[0].id
    }
    await client.query(
      `insert into user_profiles (user_id, display_name, created_at, updated_at)
       values ($1, $2, now(), now())
       on conflict (user_id) do update set display_name = excluded.display_name, updated_at = now()`,
      [demoId, person.name],
    )
    demoUserIds.push(demoId)
  }

  for (const event of events) {
    const existing = await client.query('select id from events where slug = $1', [event.slug])
    if (existing.rowCount > 0) continue

    const id = randomUUID()
    const starts = new Date(Date.now() + event.day * 86_400_000)
    const tehranHour = event.hour - 3
    starts.setUTCHours(tehranHour, event.minute - 30, 0, 0)
    const ends = new Date(starts.getTime() + event.duration * 60_000)

    await client.query(
      `insert into events
         (id, organizer_id, title, description, format, city_id, venue_text, online_url,
          capacity_default, publication_status, content_locale, slug, timezone, search_text,
          published_at, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'published', 'fa', $10, 'Asia/Tehran', $11, now(), now(), now())`,
      [
        id,
        userId,
        event.title,
        event.description,
        event.onlineUrl ? 'online' : 'in_person',
        event.city ? CITIES[event.city] : null,
        event.venue,
        event.onlineUrl ?? null,
        event.capacity,
        event.slug,
        `${event.title} ${event.description}`.toLowerCase(),
      ],
    )

    await client.query('insert into event_categories (event_id, category_id) values ($1, $2) on conflict do nothing', [
      id,
      CATEGORIES[event.category],
    ])

    await client.query(
      `insert into event_occurrences
         (id, event_id, starts_at, ends_at, capacity, registered_count, status, revision,
          individually_edited, created_at, updated_at)
       values ($1, $2, $3, $4, $5, 0, 'scheduled', 1, false, now(), now())`,
      [randomUUID(), id, starts, ends, event.capacity],
    )

    console.log(`seeded ${event.slug}`)
  }

  let community = await client.query('select id from communities where slug = $1', [COMMUNITY_SLUG])
  if (community.rowCount === 0) {
    const communityId = randomUUID()
    await client.query(
      `insert into communities
         (id, founder_id, name, description, city_id, join_policy, publication_status, slug,
          search_text, published_at, created_at, updated_at)
       values ($1, $2, $3, $4, $5, 'open', 'published', $6, $7, now(), now(), now())`,
      [
        communityId,
        userId,
        'دورهمی محله',
        'جامعه‌ای برای آدم‌های محله که دور هم جمع می‌شوند، رویداد می‌سازند و دربارهٔ محله حرف می‌زنند.',
        CITIES.tehran,
        COMMUNITY_SLUG,
        'دورهمی محله جامعه‌ای برای آدم‌های محله که دور هم جمع می‌شوند رویداد می‌سازند و دربارهٔ محله حرف می‌زنند',
      ],
    )
    await client.query('insert into community_categories (community_id, category_id) values ($1, $2)', [
      communityId,
      CATEGORIES.culture,
    ])
    await client.query(
      `insert into community_memberships (community_id, user_id, role, status, joined_at, created_at, updated_at)
       values ($1, $2, 'manager', 'active', now(), now(), now())`,
      [communityId, userId],
    )
    await client.query(
      `insert into community_posts (community_id, author_id, body, status, created_at, updated_at)
       values ($1, $2, $3, 'published', now(), now())`,
      [
        communityId,
        userId,
        'به جامعهٔ محله خوش آمدید. اولین رویداد این هفته روی بام برگزار می‌شود؛ اگر دوستی دارید که تازه است، با خودتان بیاورید.',
      ],
    )
    await client.query(`update events set community_id = $1, updated_at = now() where slug = 'rooftop-tea'`, [
      communityId,
    ])
    console.log(`seeded community ${COMMUNITY_SLUG}`)
    community = { rowCount: 1 }
  }

  // A second published community so the discovery grid and member counts have
  // more than one shape to render.
  let secondCommunity = await client.query('select id from communities where slug = $1', ['music-circle'])
  if (secondCommunity.rowCount === 0) {
    const secondId = randomUUID()
    await client.query(
      `insert into communities
         (id, founder_id, name, description, city_id, join_policy, publication_status, slug,
          search_text, published_at, created_at, updated_at)
       values ($1, $2, $3, $4, $5, 'open', 'published', $6, $7, now(), now(), now())`,
      [
        secondId,
        userId,
        'حلقهٔ موسیقی',
        'شنونده‌ها و نوازنده‌های تازه‌کار که هر ماه یک شب خانه‌ای دور هم می‌نوازند و دربارهٔ آهنگ‌ها گپ می‌زنند.',
        CITIES.tehran,
        'music-circle',
        'حلقه موسیقی شنونده‌ها و نوازنده‌های تازه‌کار',
      ],
    )
    await client.query('insert into community_categories (community_id, category_id) values ($1, $2)', [
      secondId,
      CATEGORIES.music,
    ])
    await client.query(
      `insert into community_memberships (community_id, user_id, role, status, joined_at, created_at, updated_at)
       values ($1, $2, 'manager', 'active', now(), now(), now())
       on conflict do nothing`,
      [secondId, userId],
    )
    for (const demoId of demoUserIds) {
      await client.query(
        `insert into community_memberships (community_id, user_id, role, status, joined_at, created_at, updated_at)
         values ($1, $2, 'member', 'active', now(), now(), now())
         on conflict do nothing`,
        [secondId, demoId],
      )
    }
    await client.query(
      `insert into community_posts (community_id, author_id, body, status, created_at, updated_at)
       values ($1, $2, $3, 'published', now(), now())`,
      [secondId, demoUserIds[0], 'این هفته سازها را می‌آوریم؛ اگر تازه‌کاری، فقط خودت و کنجکاوی‌ات کافی است.'],
    )
    console.log('seeded community music-circle')
    secondCommunity = { rowCount: 1 }
  }

  await client.query('commit')
  console.log(`organizer page: /organizers/${ORGANIZER_SLUG}`)
} catch (error) {
  await client.query('rollback').catch(() => undefined)
  console.error(error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
