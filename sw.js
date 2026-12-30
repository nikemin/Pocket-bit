/* ==========================================================================
 * Pocket-bit — sw.js
 * Offline cache for the app shell (stale-while-revalidate, offline fallback).
 * Bump CACHE_VERSION when shipping breaking asset changes.
 * ========================================================================== */
'use strict';

var CACHE_VERSION = 'pocket-bit-v5';
var APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './audio.js',
  './sequencer.js',
  './app.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(function (cache) { return cache.addAll(APP_SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) {
          return k !== CACHE_VERSION && k.indexOf('pocket-bit-') === 0;
        }).map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      var networkPromise = fetch(req).then(function (resp) {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          var copy = resp.clone();
          caches.open(CACHE_VERSION).then(function (cache) { cache.put(req, copy); });
        }
        return resp;
      }).catch(function () {
        return null;
      });

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      return networkPromise.then(function (resp) {
        if (resp) return resp;
        /* Offline navigation: fall back to the cached shell. */
        if (req.mode === 'navigate') {
          return caches.match('./index.html').then(function (page) {
            return page || new Response('Offline', { status: 503, statusText: 'Offline' });
          });
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
