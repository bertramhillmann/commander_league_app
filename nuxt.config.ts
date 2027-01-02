// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2024-04-03',
  devtools: { enabled: true },
  nitro: {
    experimental: { websocket: true },
    // Gzip and Brotli copies of the static files, made at build time: the card
    // scanner's OCR and OpenCV files shrink from about 25 MB to a third.
    compressPublicAssets: true,
    // The introduction's clips and pictures have no hash in their names: kept for a day, then asked for again.
    routeRules: { '/tour/**': { headers: { 'cache-control': 'public, max-age=86400' } } },
  },

  devServer: {
    port: 3003,
  },

  app: {
    head: {
      title: 'LCL 2027',
      meta: [
        { name: 'theme-color', content: '#060505' },
      ],
      link: [
        { rel: 'icon', type: 'image/png', href: '/favicon.png' },
        // Card images, on almost every page.
        { rel: 'preconnect', href: 'https://cards.scryfall.io' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Barlow:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Jost:wght@400;500;600;700&family=IM+Fell+English+SC&display=swap',
        },
      ],
    },
  },

  css: ['~/assets/styles/main.scss'],

  // The unlocks' own composables live in composables/unlocks (auto-imported like the top level).
  imports: {
    dirs: ['composables/unlocks'],
  },

  hooks: {
    // Nuxt would have every page prefetch all pictures the app's entry refers to (portraits,
    // rank badges), about 1 MB. They load where they are shown instead.
    'build:manifest': (manifest) => {
      for (const file of Object.values(manifest)) {
        if (file.resourceType === 'image') file.prefetch = false
      }
    },
  },

  vite: {
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: '@use "~/assets/styles/variables.scss" as *;',
        },
      },
    },
  },

  runtimeConfig: {
    mongodbUri: process.env.MONGODB_URI,
    playerLogins: process.env.playerLogins,
    admins: process.env.admins ?? '',
    // Origins of the mobile app's bundled pages allowed to call /api with a Bearer token (comma separated).
    appOrigins: process.env.appOrigins ?? '',
    // Firebase service account key for push notifications: its JSON on one line, or as base64 (see server/utils/firebase).
    firebaseServiceAccount: process.env.firebaseServiceAccount ?? '',
    environment: process.env.environment ?? process.env.NODE_ENV ?? 'development',
    public: {
      environment: process.env.environment ?? process.env.NODE_ENV ?? 'development',
    },
  },
})
