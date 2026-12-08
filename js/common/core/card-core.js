/**
 * js/common/core/card-core.js
 * - cards_latest / packs / 検索index など「カードデータ基盤」
 *
 * 役割（このファイルに置くもの）
 * - JSON取得の共通ヘルパ（固定URL想定）
 * - cards_latest の取得（latest抽出）＋ cardMap 構築
 * - packs カタログ読み込み（packs.json → フォールバック）
 * - pack 名分解 / slug 生成 / 略称キー判定
 */
(function () {
  'use strict';

  // =====================================================
  // 0) グローバル基盤（互換のため window に保持）
  // =====================================================

  // カードマスタ全体（cd → card オブジェクト）※現状未使用でも互換維持
  window.allCardsMap = window.allCardsMap || {};

  // デッキ情報 / カード情報を保持するオブジェクト（互換維持）
  window.deck = window.deck || {};
  window.cardMap = window.cardMap || {};

  // ---- 参照URL（固定）
  // ※ もう候補を出さない前提ならここで確定させる
  window.CARDS_JSON_URL = window.CARDS_JSON_URL || './public/cards_latest.json';
  window.PACKS_JSON_URL = window.PACKS_JSON_URL || './public/packs.json';
  const DATA_CACHE_VERSION = '2026-06-03-001';

  function normalizeCd5ForCore_(cd) {
    if (typeof window.normCd5 === 'function') return window.normCd5(cd);
    const s = String(cd ?? '').trim();
    return s ? s.padStart(5, '0').slice(0, 5) : '';
  }

  function isLatestCardsUrl_(url) {
    return /cards_latest\.json(?:[?#].*)?$/.test(String(url || ''));
  }

  function withDataCacheVersion_(url) {
    const s = String(url || '').trim();
    if (!s || /[?&]v=/.test(s)) return s;
    return `${s}${s.includes('?') ? '&' : '?'}v=${encodeURIComponent(DATA_CACHE_VERSION)}`;
  }


  // =====================================================
  // 0.5) pack_name 文字列の分解（EN/JP抽出）＆ slug
  //  - 例: "Awakening The Oracle「目覚めし神託」" -> {en:"Awakening The Oracle", jp:"目覚めし神託"}
  //  - 例: "Beyond the Sanctuary／聖域の先へ"   -> {en:"Beyond the Sanctuary", jp:"聖域の先へ"}
  //  - 例: "Drawn Sword" -> {en:"Drawn Sword", jp:""}
  // =====================================================

  // 既にどこかで定義済みなら尊重（互換維持）
  window.splitPackName = window.splitPackName || function splitPackName(raw) {
    const s = String(raw || '').trim();
    if (!s) return { en: '', jp: '' };

    // 1) EN「JP」
    {
      const m = s.match(/^([^「]+)(?:「([^」]*)」)?/);
      const en = (m?.[1] || '').trim();
      const jp = (m?.[2] || '').trim();
      if (en || jp) return { en, jp };
    }

    // 2) EN／JP
    {
      const slash = s.indexOf('／');
      if (slash >= 0) {
        return {
          en: s.slice(0, slash).trim(),
          jp: s.slice(slash + 1).trim(),
        };
      }
    }

    // 3) EN単体（または雑多な文字列）
    return { en: s, jp: '' };
  };

  // page2互換：EN名だけ欲しい（空なら fallback を返す）
  window.getPackEnName = window.getPackEnName || function getPackEnName(raw, fallback = 'その他カード') {
    const { en } = window.splitPackName(raw);
    return en || String(fallback ?? '');
  };

  // packs.json の slug 生成（未定義ならここで提供）
  window.makePackSlug = window.makePackSlug || function makePackSlug(en) {
    const s = String(en || '').trim().toLowerCase();
    if (!s) return '';
    // 英数とスペース中心を想定：スペース→-、それ以外は除去寄り
    return s
      .replace(/&/g, 'and')
      .replace(/['"]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  };

  // =====================================================
  // 1) JSON取得：固定URLのJSONを取る（404/HTML混入も弾く）
  //  - 重要: Promiseキャッシュの前提として「ここはキャッシュ許可」で取る
  // =====================================================

  async function fetchJsonStrict_(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`fetch failed: ${res.status} ${res.statusText}`);

    // content-type がJSONっぽいなら json() 優先（速い）
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      return await res.json();
    }

    // 怪しい場合だけ text → 判定 → parse
    const text = await res.text();
    if (/^\s*</.test(text)) throw new Error('HTML mixed in response');
    return JSON.parse(text);
  }

  // =====================================================
  // 2) cards_latest.json：latest抽出（Promiseキャッシュ）
  // =====================================================

  let __latestCardsPromise = null;

  function setCardsJsonUrl(url) {
    const next = String(url || './public/cards_latest.json').trim() || './public/cards_latest.json';
    if (window.CARDS_JSON_URL === next && !__latestCardsPromise) return;
    window.CARDS_JSON_URL = next;
    __latestCardsPromise = null;
    window.cardMap = {};
    window.allCardsMap = {};
  }

  async function fetchLatestCards() {
    if (__latestCardsPromise) return __latestCardsPromise;

    __latestCardsPromise = (async () => {
      const [allCards] = await Promise.all([
        fetchJsonStrict_(withDataCacheVersion_(window.CARDS_JSON_URL)),
        loadCardImageVersions(),
      ]);
      if (!Array.isArray(allCards)) return [];
      // latest 以外のスナップショットは、その時点で有効なカードをそのまま使う
      if (!isLatestCardsUrl_(window.CARDS_JSON_URL)) return allCards.filter(Boolean);
      return allCards.filter(card => card && card.is_latest === true);
    })();

    return __latestCardsPromise;
  }

  // グローバル公開
  window.fetchLatestCards = window.fetchLatestCards || fetchLatestCards;
  window.setCardsJsonUrl = window.setCardsJsonUrl || setCardsJsonUrl;

  // =====================================================
  // 2.5) カード画像パス解決
  // =====================================================

  let cardImageVersions = null;
  let cardImageVersionsPromise = null;
  const cardImageRequests = new WeakMap();

  function loadCardImageVersions() {
    if (!cardImageVersionsPromise) {
      cardImageVersionsPromise = fetchJsonStrict_('./public/card_image_versions.json')
        .then(data => { cardImageVersions = data.cards || {}; })
        .catch(() => { cardImageVersions = {}; });
    }
    return cardImageVersionsPromise;
  }

  function cardImageStats(card) {
    if (!card || card.cost == null || card.power == null || card.cost === '' || card.power === '') return null;
    const cost = Number(card.cost);
    const power = Number(card.power);
    return Number.isInteger(cost) && Number.isInteger(power) ? { cost, power } : null;
  }

  function sameCardImageStats(left, right) {
    return left && right && left.cost === right.cost && left.power === right.power;
  }

  function versionedCardImage(path, info) {
    return { src: info?.sha256 ? `${path}?v=${info.sha256.slice(0, 16)}` : path, info };
  }

  function resolveCardImage(cardOrCd, options = {}) {
    const card = (cardOrCd && typeof cardOrCd === 'object') ? cardOrCd : null;
    const cd = normalizeCd5ForCore_(card ? (card.cd ?? card.id) : cardOrCd);
    const fallback = String(options.fallbackSrc || 'img/00000.webp');
    if (!cd) return { primary: { src: fallback }, normal: { src: fallback } };

    const normalPath = `img/${cd}.webp`;
    const entry = cardImageVersions?.[cd];
    const normal = versionedCardImage(normalPath, entry?.current);
    const explicit = card?.image_path || card?.imagePath || card?.img || card?.image;
    const variant = String(card?.image_variant || card?.imageVariant || '').trim();
    const preferPreAdjustment =
      options.preferPreAdjustment === true ||
      variant === 'pre_adjustment' ||
      variant === 'before_adjustment' ||
      card?.has_pre_adjustment_image === true ||
      card?.hasPreAdjustmentImage === true ||
      card?.is_latest === false;
    const legacyPath = `img/調整前/${cd}.webp`;
    const path = explicit ? String(explicit) : preferPreAdjustment ? legacyPath : normalPath;
    const key = path.replace(/^\.\//, '');
    const expected = cardImageStats(card);
    if (key !== normalPath && key !== legacyPath) return { primary: { src: path }, normal };
    if (key === normalPath && sameCardImageStats(expected, entry?.current)) return { primary: normal, normal };

    // 過去環境の数値と一致する保存画像を優先し、既存の調整前フォルダも引き続き使う。
    const archive = expected && Object.keys(entry?.history || {}).sort().reverse().find(date =>
      /^\d{4}-\d{2}-\d{2}$/.test(date) && sameCardImageStats(expected, entry.history[date]));
    const primary = archive ? versionedCardImage(`img/調整前/${archive}/${cd}.webp`, entry.history[archive])
      : key === normalPath ? normal : { src: path };
    return { primary, normal };
  }

  function getCardImageSrc(cardOrCd, options = {}) {
    return resolveCardImage(cardOrCd, options).primary.src;
  }

  function setCardImageSrc(img, cardOrCd, options = {}) {
    if (!img) return;
    const fallback = String(options.fallbackSrc || 'img/00000.webp');
    const request = {};
    cardImageRequests.set(img, request);
    const expected = cardImageStats(cardOrCd);
    let removeBadge = () => {};

    function renderImage(candidate, next) {
      removeBadge();
      img.onerror = next;
      if (img.getAttribute('src') !== candidate.src) img.src = candidate.src;
      function renderBadge() {
        if (cardImageRequests.get(img) !== request || img.getAttribute('src') !== candidate.src ||
            !candidate.info || !expected || sameCardImageStats(candidate.info, expected)) return;
        const host = img.parentElement;
        if (!host?.matches('.card, .deck-card, .deck-entry-image, .tier-post-card, .post-decklist .deck-entry, .deckpeek-card, .carddetail-thumb, .card-detail-modal-figure, .card-zoom, #card-preview-pop')) return;
        removeBadge();
        const badge = document.createElement('span');
        badge.className = 'card-image-update-badge';
        const label = document.createElement('span');
        label.textContent = '画像未更新';
        const values = document.createElement('span');
        values.textContent = `コスト ${expected.cost} / パワー ${expected.power}`;
        badge.append(label, values);
        host.appendChild(badge);
        removeBadge = () => badge.remove();
        }
      img.onload = renderBadge;
      if (img.complete && img.naturalWidth > 0) queueMicrotask(renderBadge);
    }

    function apply() {
      if (cardImageRequests.get(img) !== request) return;
      const { primary, normal } = resolveCardImage(cardOrCd, options);
      function useFallback() { renderImage({ src: fallback }, null); }
      renderImage(primary, primary.src === fallback ? null : () => {
        if (primary.src !== normal.src && normal.src !== fallback) renderImage(normal, useFallback);
        else useFallback();
      });
    }

    img.parentElement?.querySelector(':scope > .card-image-update-badge')?.remove();
    if (cardImageVersions) apply();
    else loadCardImageVersions().then(apply);
  }

  window.getCardImageSrc = window.getCardImageSrc || getCardImageSrc;
  window.setCardImageSrc = window.setCardImageSrc || setCardImageSrc;

  // =====================================================
  // 3) cardMap 構築 & ensureCardMapLoaded（互換）
  // =====================================================

  // cards -> window.cardMap を構築
  function buildCardMapFromCards(cards) {
    if (!Array.isArray(cards)) return;

    for (const card of cards) {
      const cdRaw = card.cd ?? card.id ?? '';
      const cd5 = window.normCd5 ? window.normCd5(cdRaw) : String(cdRaw || '').trim().padStart(5, '0').slice(0, 5);
      if (!cd5) continue;

      window.cardMap[cd5] = {
        cd: cd5,
        display_order: window.getCardDisplayOrder?.(card) ?? card.display_order,
        name: card.name || '',
        race: card.race || '',
        type: card.type || '',
        cost: Number(card.cost ?? 0) || 0,
        power: Number(card.power ?? 0) || 0,
        rarity: card.rarity || '',
        packName: card.packName ?? card.pack_name ?? '',
        pack_name: card.pack_name ?? '', // 互換（古い側が見ることがある）
        category: card.category || '',
        CV: card.CV ?? '',
        cv_kana: card.cv_kana ?? '',
        effect_name1: card.effect_name1 || '',
        effect_text1: card.effect_text1 || '',
        effect_name2: card.effect_name2 || '',
        effect_text2: card.effect_text2 || '',
        field: card.field ?? '',
        lethal: card.lethal ?? null,
        lethal_burn: card.lethal_burn ?? null,
        image_path: card.image_path ?? card.imagePath ?? '',
        image_variant: card.image_variant ?? card.imageVariant ?? '',
        has_pre_adjustment_image: !!(card.has_pre_adjustment_image ?? card.hasPreAdjustmentImage),
        // ability: card.ability ?? '', --- IGNORE ---
        special_ability: (() => {
          const raw = (card.special_ability ?? '').trim();
          if (raw) return raw;

          const ab = [];
          if (card.ability_burn) ab.push('燃焼');
          if (card.ability_bind) ab.push('拘束');
          if (card.ability_silence) ab.push('沈黙');

          return ab.length ? ab.join(' ') : '';
        })(),

        // --- flags（bool想定。JSONが0/1でもJS側は truthy/falseyで吸える） ---
        BP_flag: !!card.BP_flag,
        draw: !!card.draw,
        graveyard_recovery: !!card.graveyard_recovery,
        cardsearch: !!card.cardsearch,
        power_up: !!card.power_up,
        power_down: !!card.power_down,
        link: !!card.link,
        link_cd: card.link_cd ?? '',

        // --- 新列（enum/ability） ---
        destroy_target: (card.destroy_target ?? '').trim(),
        life_effect: (card.life_effect ?? '').trim(),
        power_effect: (card.power_effect ?? '').trim(),
        mana_effect: (card.mana_effect ?? '').trim(),
        cost_effect: (card.cost_effect ?? '').trim(),

        ability_burn: !!card.ability_burn,
        ability_bind: !!card.ability_bind,
        ability_silence: !!card.ability_silence,

        heal2: !!card.heal2,

        // --- 旧互換（既存フィルターや表示が壊れないように推定） ---
        // destroy_target: OPPONENT / SELF / ALL / ''（想定）
        destroy_opponent:
          !!card.destroy_opponent ||
          ['OPPONENT', 'ALL'].includes(String(card.destroy_target || '').trim()),
        destroy_self:
          !!card.destroy_self ||
          ['SELF', 'ALL'].includes(String(card.destroy_target || '').trim()),

        // life_effect: HEAL / OPPO_DAMAGE / SELF_DAMAGE / BOTH_DAMAGE / ''（想定）
        heal:
          !!card.heal ||
          !!card.heal2 ||
          String(card.life_effect || '').trim() === 'HEAL',
      };
    }
  }

  // 一度だけカードマスタを読み込んで cardMap を埋める（互換API）
  async function ensureCardMapLoaded() {
    if (window.cardMap && Object.keys(window.cardMap).length > 0) {
      return window.cardMap;
    }

    try {
      const cards = await window.fetchLatestCards(); // card-core の関数を使う
      buildCardMapFromCards(cards);
    } catch (e) {
      console.error('[card-core] ensureCardMapLoaded: カードマスタ読み込み失敗', e);
      throw e;
    }
    return window.cardMap;
  }

  // グローバル公開（重要）
  window.ensureCardMapLoaded = window.ensureCardMapLoaded || ensureCardMapLoaded;
  window.buildCardMapFromCards = window.buildCardMapFromCards || buildCardMapFromCards;

  // =====================================================
  // 4) packs.json：カタログ（Promiseキャッシュ）
  // =====================================================

  let __packCatalogPromise = null;

  async function loadPackCatalog() {
    if (window.__PackCatalog) return window.__PackCatalog;
    if (__packCatalogPromise) return __packCatalogPromise;

    __packCatalogPromise = (async () => {
      try {
        const raw = await fetchJsonStrict_(withDataCacheVersion_(window.PACKS_JSON_URL));

        const arr = Array.isArray(raw?.packs) ? raw.packs
          : Array.isArray(raw?.list) ? raw.list
            : [];

        const order = Array.isArray(raw?.order) ? raw.order : null;

        const list = arr.map(p => {
          const enRaw = String(p?.en ?? '').trim();
          const jpRaw = String(p?.jp ?? '').trim();

          const en = enRaw || (jpRaw ? jpRaw.replace(/[「」]/g, '') : '');
          const jp = jpRaw || '';

          const slug = p?.slug || makePackSlug(en);
          const key = p?.key || slug;

          return {
            key,
            en,
            jp,
            slug,
            labelTwoLine: `${en}${jp ? `\n${jp}` : ''}`,
          };
        });

        const byEn = new Map(list.map(x => [x.en, x]));
        const ord = (order && order.length) ? order : list.map(x => x.en);

        window.__PackCatalog = { list, byEn, order: ord };
        return window.__PackCatalog;

      } catch (e) {
        console.warn('[card-core] packs.json 読み込み失敗 → cards_latest.json から検出にフォールバック', e);

        const cards = await window.fetchLatestCards();
        const byEn = new Map();

        cards.forEach(c => {
          const { en, jp } = splitPackName(c.pack_name || '');
          if (en && !byEn.has(en)) byEn.set(en, { en, jp, slug: makePackSlug(en) });
        });

        const list = [...byEn.values()].sort((a, b) => a.en.localeCompare(b.en, 'ja'));
        list.forEach(x => {
          x.key = x.slug;
          x.labelTwoLine = `${x.en}${x.jp ? `\n${x.jp}` : ''}`;
        });

        window.__PackCatalog = {
          list,
          byEn: new Map(list.map(x => [x.en, x])),
          order: list.map(x => x.en),
        };
        return window.__PackCatalog;
      }
    })();

    return __packCatalogPromise;
  }

  window.loadPackCatalog = window.loadPackCatalog || loadPackCatalog;

  // =====================================================
  // 5) パック略称キー（A〜Z / SPECIAL / COLLAB / ''）
  // =====================================================

  window.packKeyFromAbbr = window.packKeyFromAbbr || function packKeyFromAbbr(abbr) {
    // 「」や空白を除去してから判定
    const s = String(abbr || '').replace(/[「」\s]/g, '');

    if (/^([A-Z])パック/.test(s)) return s[0]; // A〜Z
    if (s.includes('コラボ')) return 'COLLAB';
    if (s.includes('特殊')) return 'SPECIAL';
    return '';
  };

  // =====================================================
  // 6) カードソート
  // - 並び替え本体は js/common/core/card-sort.js へ分離
  // =====================================================

  // =====================================================
  // 7) packs.json フォールバック用（ここで使う前提の関数）
  // ※ splitPackName / makePackSlug が別ファイルなら、そのままでOK
  // =====================================================
  // このファイル内で未定義のままでも、既存コードと同様に
  // グローバルに存在する前提で動かす設計（互換維持）
  // - splitPackName(pack_name) -> {en,jp}
  // - makePackSlug(en) -> slug
})();

// 所持率チェッカーとプロフィール画像で同じ種類数・枚数の計算を使う。
window.calculateOwnedSummary = function(entries, getCount) {
  let owned = 0, ownedTypes = 0, total = 0;
  for (const entry of entries) {
    const count = getCount(entry.cd) | 0;
    owned += count;
    if (count > 0) ownedTypes++;
    total += entry.race === '旧神' ? 1 : 3;
  }
  const totalTypes = entries.length;
  const percent = Math.round((total ? owned / total * 100 : 0) * 10) / 10;
  const typePercent = Math.round((totalTypes ? ownedTypes / totalTypes * 100 : 0) * 10) / 10;
  return { owned, ownedTypes, total, totalTypes, percent, typePercent, percentText: percent.toFixed(1), typePercentText: typePercent.toFixed(1) };
};
