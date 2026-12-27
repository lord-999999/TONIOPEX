/* The Commons service worker: fresh when online, still opens offline */
const CACHE_NAME = 'TONIOPEX-v1';
const FIREBASE_BASE = 'https://www.gstatic.com/firebasejs/11.8.1/';
const APP_SHELL = new URL('./index.html', self.location.href).href;

const apps = './apps/';
const games = './games/';
const multiplayer = 'multiplayer/';
const singleplayer = 'singleplayer/';
const learn = 'learn/';
const tools = 'tools/';
const messaging = 'messaging/';
const ai_chat = 'ai-chat/';
const music = 'music/';
const assets = 'assets/';

const FILES_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
      
      games + 'games.html',

          games + multiplayer + 'ZORVANE-RIFT.html',
          games + multiplayer + 'Gloo-Strike-Multiplayer.html',// multiplayer games category

          games + singleplayer + 'Gloo-strike-op-max-v2.2.0.html',
          games + singleplayer + 'ZORVANE-RIFT.html',
          games + singleplayer + 'jet-squad.html',
          games + singleplayer + 'loyalty.html',
          games + singleplayer + 'chessy.html',
          games + singleplayer + 'QuizBlitz.html',
          games + singleplayer + 'Gun%20Runner.html',
          games + singleplayer + 'Swift_Swing.html',
          games + singleplayer + 'Endless_Quiz.html',
          games + singleplayer + 'Gods_Arena.html',
          games + singleplayer + 'Rubiks%20cube.html',
          games + singleplayer + 'fire.html',
          games + singleplayer + 'Lord%20Nitro.html',
          games + singleplayer + 'rubix.html',
          games + singleplayer + 'StarCatcher.html',
          games + singleplayer + 'Gamer-t20%20minecraft.html',
          games + singleplayer + 'Drop%20Four.html',
          games + singleplayer + 'Foot5.html',
          games + singleplayer + '2d-Soccer.html',
          games + singleplayer + 'swarm-arena.html',
          games + singleplayer + 'BrickLab%203D.html',
          games + singleplayer + 'VORTEX%20rpg.html',
          games + singleplayer + 'GTA_6.html',
          games + singleplayer + 'Html5_tictactoe.html',
          games + singleplayer + 'Spooky%20Scary%20Halloween%20Game',
          games + singleplayer + 'Stick_Fiesta.html',
          games + singleplayer + 'three.min.js',
      // offline games category

     apps + learn + 'Learn_HTML5.html',
     apps + learn + 'code-quest.html',
     apps + learn + 'prepforge_ng_v3.html',
     apps + learn + 'chess_academy_tutor2.html',
     apps + learn + 'Offline-study-pal.html',

     apps + tools + 'calc.html',
     apps + tools + 'markdown.html',
     apps + tools + 'html5_Editor.html',
     apps + tools + 'logo-forge-encoder.html',
     apps + tools + 'logo-forge.html',
     apps + tools + 'gloo-strike-character-customize.html',
     apps + tools + 'height.html',
     apps + tools + 'company_name_v2.html',
     apps + tools + 'name_maker.html',
     apps + tools + 'company_name.html',
     apps + tools + 'Tip.html',
     apps + tools + 'devterm-pro-v2%20(1).html',
     apps + tools + 'Tip.html',
     apps + tools + 'three.min.js',
     apps + tools + assets + 'console.js',

     apps + messaging + 'The-Commons-Official.html',
     apps + messaging + 'board.html',
     apps + messaging + 'palsider.js',

     apps + ai_chat + 'prompts.html',
     apps + ai_chat + 'PALRHEA_AI.html',
     apps + ai_chat + assets + 'notice.html',
     apps + ai_chat + assets + 'code.png',
     apps + ai_chat + assets + 'zip.png',
     apps + ai_chat + assets + 'save.png',
     apps + ai_chat + assets + 'save-zip.png',
     apps + ai_chat + assets + 'alop-home.png',
     apps + ai_chat + assets + 'desktop.png',

     apps + music + 'music.html',
     apps + music + 'Repeat%20Toggle%20music%20player.html',
     apps + music + 'crate—offline%20music%20player.html',

      
  `${FIREBASE_BASE}firebase-app.js`,
  `${FIREBASE_BASE}firebase-auth.js`,
  `${FIREBASE_BASE}firebase-firestore.js`,
  `${FIREBASE_BASE}firebase-ai.js`,
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Cache files individually so one missing/failed asset doesn't abort install.
    await Promise.allSettled(
      FILES_TO_CACHE.map(async file => {
        const request = new Request(file, { cache: 'reload' });
        const response = await fetch(request);

        if (response.ok) {
          await cache.put(request, response);
        }
      })
    );

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();

    await Promise.all(
      cacheNames
        .filter(name => name.startsWith('TONIOPEX-') && name !== CACHE_NAME)
        .map(name => caches.delete(name))
    );

    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isFirebaseAsset =
    url.origin === 'https://www.gstatic.com' &&
    url.pathname.startsWith('/firebasejs/11.8.1/');

  if (!isSameOrigin && !isFirebaseAsset) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);

      // Cache successful responses only. Avoid opaque or failed responses.
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }

      return response;
    } catch {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;

      if (request.mode === 'navigate') {
        return (await caches.match(APP_SHELL)) || Response.error();
      }

      return Response.error();
    }
  })());
});

