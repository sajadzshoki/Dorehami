// Demo content for the discovery experience.
//
// IMPORTANT (read before touching this file):
//   * This is *presentational* demo data, not a data model. It exists so the
//     redesigned interface can be designed and reviewed against realistic
//     content while the product phases that own events are still ahead.
//   * Nothing here is fetched, persisted, or sent to the API. It is a typed,
//     replaceable seed: when the events API lands, these arrays are replaced by
//     composables/`useFetch` calls with the same shapes.
//   * Names, organisers and communities are invented; they do not represent real
//     people or organisations.
//
// Multi-language copy is authored per locale (BRAND §3), never machine-mapped:
// an event has a Persian title/description and an English one, because the
// product stores authored content in the author's language (I18N-AND-DATE §1).
import type { MediaCrop, MediaName } from '~/data/media.generated'

export type CategoryId = 'music' | 'outdoors' | 'learning' | 'food' | 'tech' | 'culture' | 'sport' | 'craft'

export interface LocalizedText {
  fa: string
  en: string
}

export interface DemoEvent {
  id: string
  title: LocalizedText
  summary: LocalizedText
  category: CategoryId
  /** Start of the occurrence, ISO-8601 in UTC. */
  startsAt: string
  /** IANA zone the event is scheduled in; display uses it (ADR-0009). */
  timeZone?: string
  /** Duration in minutes. */
  durationMinutes: number
  city: LocalizedText
  /** Stable identifier for filtering; `city` is only what the visitor reads. */
  cityId: 'tehran' | 'isfahan' | 'shiraz' | 'tabriz'
  venue: LocalizedText
  format: 'in-person' | 'online'
  price: 'free' | 'paid'
  priceLabel: LocalizedText
  capacity: number
  registered: number
  hostName: LocalizedText
  hostInitials: string
  communityId?: string
  image: { name: MediaName; crop: MediaCrop; position?: string; alt: LocalizedText }
  /** Editorial flags used by the layout, not by any API. */
  featured?: boolean
}

export interface DemoCommunity {
  id: string
  name: LocalizedText
  tagline: LocalizedText
  city: LocalizedText
  members: number
  eventsCount: number
  /** Optional photo; when absent the mark is a monogram in the category hue. */
  image?: { name: MediaName; crop: MediaCrop; alt: LocalizedText }
  /** Monogram used when there is no photo. */
  initials: LocalizedText
  categories: CategoryId[]
}

const CITY = {
  tehran: { fa: 'تهران', en: 'Tehran' },
  isfahan: { fa: 'اصفهان', en: 'Isfahan' },
  shiraz: { fa: 'شیراز', en: 'Shiraz' },
  tabriz: { fa: 'تبریز', en: 'Tabriz' },
} as const

/** Fixed reference date so the demo stays coherent (no drifting "next week"). */
const BASE = '2026-11-28T00:00:00.000Z'
const at = (days: number, hour: number, minute = 0) => {
  const date = new Date(BASE)
  date.setUTCDate(date.getUTCDate() + days)
  date.setUTCHours(hour, minute, 0, 0)
  return date.toISOString()
}

export const demoEvents: DemoEvent[] = [
  {
    id: 'rooftop-tea',
    title: { fa: 'دورهمی چای و غروب روی بام', en: 'Sunset tea on the rooftop' },
    summary: {
      fa: 'یک غروب آرام روی بام، با چای تازه‌دم و آدم‌هایی که تازه می‌شناسی. بیا و چند نفر تازه به جمع ما اضافه کن.',
      en: 'A slow rooftop sunset with fresh tea and people you have not met yet. Come add a few new faces to the group.',
    },
    category: 'food',
    startsAt: at(2, 15, 30),
    durationMinutes: 150,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'بام کافه‌ی هفت‌چشمه', en: 'Haft Cheshmeh rooftop cafe' },
    format: 'in-person',
    price: 'free',
    priceLabel: { fa: 'رایگان', en: 'Free' },
    capacity: 30,
    registered: 22,
    hostName: { fa: 'نگار شفیعی', en: 'Negar Shafiei' },
    hostInitials: 'نش',
    communityId: 'rooftop-sundays',
    image: {
      name: 'rooftop',
      crop: 'wide',
      alt: { fa: 'گروهی از آدم‌ها در غروب روی بام', en: 'A group of people on a rooftop at dusk' },
    },
    featured: true,
  },
  {
    id: 'tiny-concert',
    title: { fa: 'کنسرت کوچک: سه‌تار و صدا', en: 'A tiny concert: setar and voice' },
    summary: {
      fa: 'سی نفر، یک اتاق، یک ساز. اجرای بی‌میکروفون در خانه‌ی موسیقی؛ بعدش هم گفت‌وگو با نوازنده.',
      en: 'Thirty people, one room, one instrument. A microphone-free set at the House of Music, followed by a talk with the player.',
    },
    category: 'music',
    startsAt: at(4, 16, 0),
    durationMinutes: 90,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'خانه‌ی موسیقی، سالن کوچک', en: 'House of Music, small hall' },
    format: 'in-person',
    price: 'paid',
    priceLabel: { fa: '۲۵۰٬۰۰۰ تومان', en: '250,000 Toman' },
    capacity: 30,
    registered: 29,
    hostName: { fa: 'آرش محمدی', en: 'Arash Mohammadi' },
    hostInitials: 'آم',
    communityId: 'tiny-stages',
    image: {
      name: 'music',
      crop: 'wide',
      alt: { fa: 'نوازنده‌ای با گیتار در حال اجرا در کافه‌ای کوچک', en: 'A musician playing guitar in a small cafe' },
    },
    featured: true,
  },
  {
    id: 'alborz-hike',
    title: { fa: 'پیاده‌روی صبحگاهی در دربند', en: 'Morning hike in Darband' },
    summary: {
      fa: 'مسیر سبک برای شروع روز؛ دو ساعت راه‌پیمایی، صبحانه‌ی کوهستان و برگشت تا ظهر.',
      en: 'An easy trail to start the day: two hours of walking, a mountain breakfast, and back by noon.',
    },
    category: 'outdoors',
    startsAt: at(6, 3, 30),
    durationMinutes: 240,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'دربند، ابتدای مسیر کوهستان', en: 'Darband, trailhead' },
    format: 'in-person',
    price: 'free',
    priceLabel: { fa: 'رایگان', en: 'Free' },
    capacity: 24,
    registered: 17,
    hostName: { fa: 'سمیرا کاظمی', en: 'Samira Kazemi' },
    hostInitials: 'سک',
    communityId: 'alborz-mornings',
    image: {
      name: 'hiking',
      crop: 'tall',
      alt: { fa: 'گروهی در حال پیاده‌روی در کوهستان البرز', en: 'A group hiking in the Alborz mountains' },
    },
  },
  {
    id: 'board-game-night',
    title: { fa: 'شب بازی‌های رومیزی', en: 'Board game night' },
    summary: {
      fa: 'میزی هست، بازی هم هست. فقط خودت را برسان؛ قوانین را همان‌جا یاد می‌دهیم.',
      en: 'There is a table and there are games. Just show up; we teach the rules on the spot.',
    },
    category: 'learning',
    startsAt: at(3, 14, 30),
    durationMinutes: 180,
    city: CITY.isfahan,
    cityId: 'isfahan',
    venue: { fa: 'کافه‌ی بازی مهر', en: 'Mehr game cafe' },
    format: 'in-person',
    price: 'paid',
    priceLabel: { fa: '۱۲۰٬۰۰۰ تومان', en: '120,000 Toman' },
    capacity: 16,
    registered: 11,
    hostName: { fa: 'بابک رستمی', en: 'Babak Rostami' },
    hostInitials: 'بر',
    communityId: 'isfahan-tables',
    image: {
      name: 'boardgames',
      crop: 'card',
      alt: { fa: 'چهار نفر دور میز بازی رومیزی', en: 'Four people around a board game table' },
    },
  },
  {
    id: 'pottery-workshop',
    title: { fa: 'کارگاه سفال برای تازه‌کارها', en: 'Pottery workshop for beginners' },
    summary: {
      fa: 'با دست‌های گلی برگرد خانه. همه‌ی وسایل هست؛ فقط لباس راحتی بپوش.',
      en: 'Come home with clay under your nails. Tools provided; just wear something comfortable.',
    },
    category: 'craft',
    startsAt: at(5, 9, 0),
    durationMinutes: 150,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'کارگاه سفال خاک و آتش', en: 'Khak o Atash ceramics studio' },
    format: 'in-person',
    price: 'paid',
    priceLabel: { fa: '۴۵۰٬۰۰۰ تومان', en: '450,000 Toman' },
    capacity: 12,
    registered: 12,
    hostName: { fa: 'مریم اکبری', en: 'Maryam Akbari' },
    hostInitials: 'ما',
    image: {
      name: 'pottery',
      crop: 'card',
      alt: { fa: 'دست‌هایی که روی چرخ سفال کاسه می‌سازند', en: 'Hands shaping a bowl on a pottery wheel' },
    },
  },
  {
    id: 'book-club',
    title: { fa: 'دورهمی کتاب: همین یک فصل', en: 'Book club: just this one chapter' },
    summary: {
      fa: 'لازم نیست کتاب را تمام کرده باشی. یک فصل بخوان و بیا درباره‌اش حرف بزنیم.',
      en: 'You do not need to finish the book. Read one chapter and come talk about it.',
    },
    category: 'culture',
    startsAt: at(8, 13, 0),
    durationMinutes: 120,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'کتاب‌فروشی خانه‌ی دوم', en: 'Second Home bookshop' },
    format: 'in-person',
    price: 'free',
    priceLabel: { fa: 'رایگان', en: 'Free' },
    capacity: 18,
    registered: 9,
    hostName: { fa: 'سارا احمدی', en: 'Sara Ahmadi' },
    hostInitials: 'سا',
    communityId: 'book-nights',
    image: {
      name: 'bookclub',
      crop: 'tall',
      alt: { fa: 'گروهی در حال گفت‌وگو درباره‌ی کتاب در اتاقی روشن', en: 'A group discussing a book in a sunlit room' },
    },
  },
  {
    id: 'sunrise-ride',
    title: { fa: 'رکاب زدن در سپیده‌دم', en: 'Sunrise city ride' },
    summary: {
      fa: 'مسیر آرام شهری، پیش از ترافیک. با دوچرخه‌ی خودت یا دوچرخه‌ی اشتراکی.',
      en: 'A calm city loop before traffic starts. Bring your own bike or take a share bike.',
    },
    category: 'sport',
    startsAt: at(7, 4, 0),
    durationMinutes: 90,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'پارک لاله، در ورودی شمالی', en: 'Laleh Park, north entrance' },
    format: 'in-person',
    price: 'free',
    priceLabel: { fa: 'رایگان', en: 'Free' },
    capacity: 20,
    registered: 14,
    hostName: { fa: 'رامین قاسمی', en: 'Ramin Ghasemi' },
    hostInitials: 'رق',
    communityId: 'sunrise-riders',
    image: {
      name: 'cycling',
      crop: 'tall',
      alt: { fa: 'گروه دوچرخه‌سوار در سپیده‌دم کنار درختان پارک', en: 'A cycling group at sunrise beside park trees' },
    },
  },
  {
    id: 'night-food-walk',
    title: { fa: 'قدم‌زدن و خوردن در شب', en: 'Night food walk' },
    summary: {
      fa: 'چهار ایستگاه، چهار طعم. با هم راه می‌رویم و هر جا خوردنی‌اش را می‌خوریم.',
      en: 'Four stops, four flavours. We walk together and eat whatever the stop is known for.',
    },
    category: 'food',
    startsAt: at(9, 15, 0),
    durationMinutes: 150,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'بازار تجریش، سر در اصلی', en: 'Tajrish bazaar, main gate' },
    format: 'in-person',
    price: 'paid',
    priceLabel: { fa: '۳۸۰٬۰۰۰ تومان', en: '380,000 Toman' },
    capacity: 14,
    registered: 8,
    hostName: { fa: 'هومن صادقی', en: 'Hooman Sadeghi' },
    hostInitials: 'هص',
    image: {
      name: 'streetfood',
      crop: 'wide',
      alt: { fa: 'دو نفر کنار بساط غذای شبانه زیر چراغ‌ها', en: 'Two people at a night food stall under warm lights' },
    },
  },
  {
    id: 'photo-walk',
    title: { fa: 'عکاسی در بازار قدیم', en: 'Photography walk in the old bazaar' },
    summary: {
      fa: 'با دوربین یا گوشی؛ نگاه‌کردن مهم‌تر از ابزار است. آخر مسیر عکس‌ها را با هم می‌بینیم.',
      en: 'Camera or phone, it does not matter; looking matters. We review the photos together at the end.',
    },
    category: 'culture',
    startsAt: at(10, 7, 30),
    durationMinutes: 180,
    city: CITY.isfahan,
    cityId: 'isfahan',
    venue: { fa: 'بازار قیصریه، ورودی اصلی', en: 'Qeysarieh bazaar, main entrance' },
    format: 'in-person',
    price: 'free',
    priceLabel: { fa: 'رایگان', en: 'Free' },
    capacity: 15,
    registered: 6,
    hostName: { fa: 'لیلا موسوی', en: 'Leila Mousavi' },
    hostInitials: 'لم',
    communityId: 'frame-by-frame',
    image: {
      name: 'photowalk',
      crop: 'tall',
      alt: {
        fa: 'عکاسی در راهروی بازار قدیمی با نور طبیعی',
        en: 'Photographing a historic bazaar alley in natural light',
      },
    },
  },
  {
    id: 'online-illustration',
    title: { fa: 'تصویرسازی دیجیتال، جلسه‌ی آنلاین', en: 'Digital illustration, online session' },
    summary: {
      fa: 'یک ساعت و نیم، از خط تا رنگ. لینک جلسه بعد از ثبت‌نام برایت ارسال می‌شود.',
      en: 'Ninety minutes from line to colour. The session link is sent after you register.',
    },
    category: 'learning',
    startsAt: at(11, 14, 30),
    durationMinutes: 90,
    city: CITY.tehran,
    cityId: 'tehran',
    venue: { fa: 'آنلاین، لینک پس از ثبت‌نام', en: 'Online, link after registration' },
    format: 'online',
    price: 'paid',
    priceLabel: { fa: '۱۸۰٬۰۰۰ تومان', en: '180,000 Toman' },
    capacity: 40,
    registered: 23,
    hostName: { fa: 'پریسا نوری', en: 'Parisa Nouri' },
    hostInitials: 'پن',
    communityId: 'drawn-together',
    image: {
      name: 'community-mark',
      crop: 'card',
      alt: {
        fa: 'تصویرسازی انتزاعی از چند آدم و حباب گفت‌وگو',
        en: 'An abstract illustration of people and speech bubbles',
      },
    },
  },
]

export const demoCommunities: DemoCommunity[] = [
  {
    id: 'rooftop-sundays',
    name: { fa: 'غروب‌های بام', en: 'Rooftop Sundays' },
    tagline: {
      fa: 'هر چند وقت یک‌بار، یک بام و چند نفر تازه.',
      en: 'Every few weeks: one rooftop, a few new people.',
    },
    city: CITY.tehran,
    members: 1840,
    eventsCount: 12,
    categories: ['food', 'music'],
    initials: { fa: 'غب', en: 'RS' },
  },
  {
    id: 'tiny-stages',
    name: { fa: 'صحنه‌های کوچک', en: 'Tiny Stages' },
    tagline: {
      fa: 'اجراهای کوچک، شنیدن از نزدیک.',
      en: 'Small sets, heard up close.',
    },
    city: CITY.tehran,
    members: 2360,
    eventsCount: 18,
    categories: ['music'],
    initials: { fa: 'صک', en: 'TS' },
  },
  {
    id: 'alborz-mornings',
    name: { fa: 'صبح‌های البرز', en: 'Alborz Mornings' },
    tagline: {
      fa: 'قبل از شهر بیدار شو.',
      en: 'Wake up before the city does.',
    },
    city: CITY.tehran,
    members: 980,
    eventsCount: 9,
    categories: ['outdoors', 'sport'],
    initials: { fa: 'صا', en: 'AM' },
  },
  {
    id: 'isfahan-tables',
    name: { fa: 'میزهای اصفهان', en: 'Isfahan Tables' },
    tagline: {
      fa: 'بازی، چای و آدم‌های تازه.',
      en: 'Games, tea, and new people.',
    },
    city: CITY.isfahan,
    members: 640,
    eventsCount: 7,
    categories: ['learning', 'food'],
    initials: { fa: 'ما', en: 'IT' },
  },
  {
    id: 'book-nights',
    name: { fa: 'شب‌های کتاب', en: 'Book Nights' },
    tagline: {
      fa: 'یک فصل بخوان، بقیه را با هم حرف بزنیم.',
      en: 'Read one chapter; talk the rest through together.',
    },
    city: CITY.tehran,
    members: 1210,
    eventsCount: 24,
    categories: ['culture', 'learning'],
    initials: { fa: 'شک', en: 'BN' },
  },
  {
    id: 'sunrise-riders',
    name: { fa: 'سپیده‌دم‌سواران', en: 'Sunrise Riders' },
    tagline: {
      fa: 'پیش از ترافیک، شهر مال ماست.',
      en: 'Before the traffic, the city is ours.',
    },
    city: CITY.tehran,
    members: 720,
    eventsCount: 6,
    categories: ['sport'],
    initials: { fa: 'سس', en: 'SR' },
  },
  {
    id: 'frame-by-frame',
    name: { fa: 'قاب به قاب', en: 'Frame by Frame' },
    tagline: {
      fa: 'شهر را با چشم دوربین ببین.',
      en: 'See the city through a camera.',
    },
    city: CITY.isfahan,
    members: 530,
    eventsCount: 11,
    categories: ['culture', 'craft'],
    initials: { fa: 'قب', en: 'FF' },
  },
  {
    id: 'tabriz-devs',
    name: { fa: 'گفت‌وگوی تبریز', en: 'Tabriz Talks' },
    tagline: {
      fa: 'هر ماه یک گفت‌وگوی فنی، بدون تشریفات.',
      en: 'One technical conversation a month, no ceremony.',
    },
    city: CITY.tabriz,
    members: 390,
    eventsCount: 5,
    categories: ['tech'],
    initials: { fa: 'گت', en: 'TT' },
  },
]

export const eventsAt = (eventId: string) => demoEvents.find((event) => event.id === eventId)
export const communityById = (id: string) => demoCommunities.find((community) => community.id === id)
export const eventsForCommunity = (id: string) => demoEvents.filter((event) => event.communityId === id)
export const eventsForCategory = (category: CategoryId) => demoEvents.filter((event) => event.category === category)
