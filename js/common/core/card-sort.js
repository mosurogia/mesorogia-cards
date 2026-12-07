/* =========================
 * js/common/core/card-sort.js
 * - カードの並び替え共通処理
 *
 * 【役割】
 * - タイプ → コスト → パワー → 表示順 → cd の基準を1か所に集約
 * - 図鑑 / デッキメーカー / 投稿詳細 / 画像出力 で共通利用
 * - #grid の DOM 並び替え（window.sortCards）もここで管理
 *
 * 【公開API】
 * - window.getTypeOrder(type)
 * - window.getCardSortKeyFromCard(card)
 * - window.compareCardKeys(a, b)
 * - window.compareCards(cardA, cardB)
 * - window.sortCardEntries(entries, cardMap)
 * - window.sortCardCodes(cds, cardMap)
 * - window.sortCards()
 * ========================= */
(function () {
  'use strict';

  // =====================================================
  // 0) 基本ユーティリティ
  // =====================================================

  /**
   * cd を 5桁文字列に正規化
   */
  function normCd5_(cd) {
    if (typeof window.normCd5 === 'function') return window.normCd5(cd);
    const s = String(cd ?? '').trim();
    return s ? s.padStart(5, '0').slice(0, 5) : '';
  }

  /**
   * タイプ順
   * - チャージャー → アタッカー → ブロッカー → その他
   */
  function getTypeOrder(type) {
    if (type === 'チャージャー') return 0;
    if (type === 'アタッカー') return 1;
    if (type === 'ブロッカー') return 2;
    return 3;
  }

  /**
   * カード1枚から比較キーを作る
   * - 基準：タイプ → コスト → パワー → 表示順 → cd
   */
  // 表示順はカード版ごとの値を使い、旧JSONや不正値はcd×10へ戻す。
  function getCardDisplayOrder(card) {
    const raw = card?.display_order;
    const value = !['number', 'string'].includes(typeof raw) || String(raw).trim() === '' ? NaN : Number(raw);
    if (Number.isSafeInteger(value) && value >= 0) return value;
    const cd = Number(normCd5_(card?.cd || card?.id || ''));
    return Number.isFinite(cd) ? cd * 10 : 0;
  }

  function compareCardDisplayOrder(a, b) {
    return getCardDisplayOrder(a) - getCardDisplayOrder(b)
      || normCd5_(a?.cd || a?.id || '').localeCompare(normCd5_(b?.cd || b?.id || ''), 'ja');
  }

  function getCardSortKeyFromCard(card) {
    const cd = normCd5_(card?.cd || card?.id || '');
    return {
      type: getTypeOrder(card?.type),
      cost: Number(card?.cost ?? 0) || 0,
      power: Number(card?.power ?? 0) || 0,
      cd,
      display_order: getCardDisplayOrder(card),
    };
  }

  /**
   * 比較キー同士を比較
   */
  function compareCardKeys(a, b) {
    return (
      (a.type - b.type) ||
      (a.cost - b.cost) ||
      (a.power - b.power) ||
      compareCardDisplayOrder(a, b)
    );
  }

  /**
   * カード同士を直接比較
   */
  function compareCards(cardA, cardB) {
    const keyA = getCardSortKeyFromCard(cardA || {});
    const keyB = getCardSortKeyFromCard(cardB || {});
    return compareCardKeys(keyA, keyB);
  }

  /**
   * entries: [ [cd, count], ... ] を並び替えた新配列で返す
   */
  function sortCardEntries(entries, cardMap = {}) {
    const arr = Array.isArray(entries) ? [...entries] : [];

    arr.sort((a, b) => {
      const cdA = normCd5_(a?.[0]);
      const cdB = normCd5_(b?.[0]);

      const cardA = cardMap?.[cdA] || { cd: cdA, type: '', cost: 0, power: 0 };
      const cardB = cardMap?.[cdB] || { cd: cdB, type: '', cost: 0, power: 0 };

      return compareCards(cardA, cardB);
    });

    return arr;
  }

  /**
   * cds: ['00001', '00002', ...] を並び替えた新配列で返す
   */
  function sortCardCodes(cds, cardMap = {}) {
    const arr = Array.isArray(cds) ? [...cds] : [];

    arr.sort((a, b) => {
      const cdA = normCd5_(a);
      const cdB = normCd5_(b);

      const cardA = cardMap?.[cdA] || { cd: cdA, type: '', cost: 0, power: 0 };
      const cardB = cardMap?.[cdB] || { cd: cdB, type: '', cost: 0, power: 0 };

      return compareCards(cardA, cardB);
    });

    return arr.map(normCd5_);
  }

  // =====================================================
  // 1) 図鑑ページ用：DOMソート
  // =====================================================

  /**
   * sort-select の値を取得
   */
  function getSortValue_() {
    const sortEl = document.getElementById('sort-select');
    return sortEl?.value || 'default';
  }

  /**
   * 昇順・降順ボタンの状態を取得
   */
  function getSortOrder_() {
    const orderEl = document.getElementById('sort-order-toggle');
    return orderEl?.dataset?.order === 'desc' ? 'desc' : 'asc';
  }

  /**
   * 旧形式のソート値を新形式へ寄せる
   */
  function normalizeSortValue_(sortValue) {
    const value = String(sortValue || 'default');
    if (value === 'cost-asc' || value === 'cost-desc') return 'cost';
    if (value === 'power-asc' || value === 'power-desc') return 'power';
    if (value === 'category-order') return 'category';
    if (value === 'rarity-order') return 'rarity';
    if (value === 'pack-order') return 'pack';
    return value;
  }

  /**
   * 旧形式のソート値から向きを補完
   */
  function normalizeSortOrder_(sortValue, sortOrder) {
    const value = String(sortValue || '');
    if (value.endsWith('-desc')) return 'desc';
    if (value.endsWith('-asc')) return 'asc';
    return sortOrder === 'desc' ? 'desc' : 'asc';
  }

  function normalizePackLabel_(value) {
    return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function getPackSortRank_(rawPack) {
    const raw = String(rawPack || '').trim();
    const split = typeof window.splitPackName === 'function'
      ? window.splitPackName(raw)
      : { en: raw, jp: '' };
    const en = String(split?.en || raw).trim();

    const order = Array.isArray(window.PACK_ORDER)
      ? window.PACK_ORDER
      : (Array.isArray(window.__PackCatalog?.order) ? window.__PackCatalog.order : []);
    const target = normalizePackLabel_(en);

    let rank = 0;
    for (const packName of order) {
      if (normalizePackLabel_(packName) === target) return rank;
      rank += 1;
    }

    const first = en.charAt(0).toUpperCase();
    if (first >= 'A' && first <= 'Z') return first.charCodeAt(0) - 65;
    return 1002;
  }

  /**
   * 昇順・降順ボタンの表示を更新
   */
  function updateSortOrderButton_(order) {
    const orderEl = document.getElementById('sort-order-toggle');
    if (!orderEl) return;

    const nextOrder = order === 'desc' ? 'desc' : 'asc';
    orderEl.dataset.order = nextOrder;
    orderEl.textContent = nextOrder === 'desc' ? '降順' : '昇順';
    orderEl.setAttribute('aria-pressed', nextOrder === 'desc' ? 'true' : 'false');
    orderEl.title = nextOrder === 'desc' ? '現在は降順です' : '現在は昇順です';
  }

  /**
   * 昇順・降順ボタンを初期化
   */
  function initSortOrderToggle_() {
    const orderEl = document.getElementById('sort-order-toggle');
    if (!orderEl || orderEl.dataset.boundSortOrderToggle) return;

    orderEl.dataset.boundSortOrderToggle = '1';
    updateSortOrderButton_(getSortOrder_());
    orderEl.addEventListener('click', () => {
      const nextOrder = getSortOrder_() === 'desc' ? 'asc' : 'desc';
      updateSortOrderButton_(nextOrder);
      sortCards();
    });
  }

  /**
   * 昇順・降順を外部から切り替える
   */
  function toggleSortOrder() {
    const nextOrder = getSortOrder_() === 'desc' ? 'asc' : 'desc';
    updateSortOrderButton_(nextOrder);
    sortCards();
  }

  /**
   * .card 要素からソートキーを取得
   */
  function getKeyFromCardEl_(cardEl) {
    const type = getTypeOrder(cardEl?.dataset?.type);
    const cost = parseInt(cardEl?.dataset?.cost, 10) || 0;
    const power = parseInt(cardEl?.dataset?.power, 10) || 0;
    const cd = normCd5_(cardEl?.dataset?.cd || '');

    const cat = (typeof window.getCategoryOrder === 'function')
      ? window.getCategoryOrder(cardEl?.dataset?.category)
      : 9999;

    const rarityOrder = {
      'レジェンド': 0,
      'ゴールド': 1,
      'シルバー': 2,
      'ブロンズ': 3,
    };
    const rarity = rarityOrder[cardEl?.dataset?.rarity] ?? 99;
    const pack = getPackSortRank_(cardEl?.dataset?.pack);

    return { type, cost, power, cd, cat, rarity, pack, display_order: cardEl?.dataset?.displayOrder };
  }

  /**
   * 図鑑の #grid を並び替え
   */
  function sortCards() {
    const grid = document.getElementById('grid');
    if (!grid) return;

    const rawSortValue = getSortValue_();
    const sortValue = normalizeSortValue_(rawSortValue);
    const sortOrder = normalizeSortOrder_(rawSortValue, getSortOrder_());

    // 保存済みの詳細表示でも、行生成前はカード本体を並べ替える。
    const isList = !!grid.querySelector(':scope > .list-row');

    const items = isList
      ? Array.from(grid.querySelectorAll(':scope > .list-row'))
      : Array.from(grid.querySelectorAll(':scope > .card'));

    if (!items.length) return;

    items.sort((A, B) => {
      const aCard = isList ? A.querySelector('.card') : A;
      const bCard = isList ? B.querySelector('.card') : B;
      if (!aCard || !bCard) return 0;

      const a = getKeyFromCardEl_(aCard);
      const b = getKeyFromCardEl_(bCard);

      const dir = sortOrder === 'desc' ? -1 : 1;

      switch (sortValue) {
        case 'cost':
          return (a.cost - b.cost) * dir || a.type - b.type || a.power - b.power || compareCardDisplayOrder(a, b);

        case 'power':
          return (a.power - b.power) * dir || a.type - b.type || a.cost - b.cost || compareCardDisplayOrder(a, b);

        case 'category':
          return (a.cat - b.cat) * dir || a.type - b.type || a.cost - b.cost || a.power - b.power || compareCardDisplayOrder(a, b);

        case 'rarity':
          return (a.rarity - b.rarity) * dir || a.type - b.type || a.cost - b.cost || a.power - b.power || compareCardDisplayOrder(a, b);

        case 'pack':
          return (a.pack - b.pack) * dir || a.type - b.type || a.cost - b.cost || a.power - b.power || compareCardDisplayOrder(a, b);

        default:
          return (a.type - b.type || a.cost - b.cost || a.power - b.power || compareCardDisplayOrder(a, b)) * dir;
      }
    });

    // 編集開始時のみ「選択済みカードを先頭へ」
    try {
      const editingId = window.CardGroups?.getState?.().editingId || '';
      if (editingId && typeof window.CardGroups?.hasCard === 'function') {
        const picked = [];
        const rest = [];

        for (const it of items) {
          const cardEl = isList ? it.querySelector('.card') : it;
          const cd = normCd5_(cardEl?.dataset?.cd || '');
          if (!cd) {
            rest.push(it);
            continue;
          }

          if (window.CardGroups.hasCard(editingId, cd)) picked.push(it);
          else rest.push(it);
        }

        items.length = 0;
        items.push(...picked, ...rest);
      }
    } catch (e) {
      console.warn('[card-sort] group-pick partition failed', e);
    }

    for (const el of items) {
      grid.appendChild(el);
    }
  }

  // =====================================================
  // 2) 公開API
  // =====================================================

  window.getCardDisplayOrder = getCardDisplayOrder;
  window.compareCardDisplayOrder = compareCardDisplayOrder;
  window.getTypeOrder = window.getTypeOrder || getTypeOrder;
  window.getCardSortKeyFromCard = window.getCardSortKeyFromCard || getCardSortKeyFromCard;
  window.compareCardKeys = window.compareCardKeys || compareCardKeys;

  window.compareCards = window.compareCards || compareCards;
  window.sortCardEntries = window.sortCardEntries || sortCardEntries;
  window.sortCardCodes = window.sortCardCodes || sortCardCodes;
  window.sortCards = window.sortCards || sortCards;
  window.toggleSortOrder = window.toggleSortOrder || toggleSortOrder;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSortOrderToggle_, { once: true });
  } else {
    initSortOrderToggle_();
  }
})();
