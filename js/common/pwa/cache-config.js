(function () {
  'use strict';

  var config = {
    version: '2026-12-08-sidebar-tools-001',
    staticCacheName: 'mesorogia-static-2026-12-08-sidebar-tools-001',
    runtimeCacheName: 'mesorogia-runtime-2026-12-08-sidebar-tools-001',
    navigationNetworkTimeoutMs: 4000,
    assetNetworkTimeoutMs: 4000,
    appShell: [
      './img/mosurogia_favicon.ico',
      './manifest.webmanifest',
      './cards.html',
      './deckmaker.html',
      './deck-post.html',
      './match-results.html',
      './tier.html',
      './info.html',
      './glossary.html',
      './profile-card.html',
      './img/profile-emblem.svg',
      './img/header_icon_6.webp',
      './img/header_icon_7.webp',
      './img/appicon_1024.webp',
      './img/appicon_192.webp',
      './img/appicon_512.webp',
      './public/cards_latest.json',
      './public/cards_latest.meta.json',
      './public/cards_versions.json',
      './public/card_adjustments.json',
      './public/card_image_versions.json',
      './public/cv.json',
      './public/environments.json',
      './public/home-data.json',
      './public/glossary.json',
      './public/packs.json'
    ],
    offlineFallbackPage: './deckmaker.html',
    cacheFirstExtensions: [
      '.png',
      '.jpg',
      '.jpeg',
      '.webp',
      '.svg',
      '.ico',
      '.woff',
      '.woff2'
    ],
    networkFirstExtensions: [
      '.json'
    ]
  };

  self.MESOROGIA_PWA_CACHE_CONFIG = config;
}());
