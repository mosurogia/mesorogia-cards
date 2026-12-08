/**
 * js/pages/deckmaker/deckmaker-filter.js
 *
 * 【役割】
 * デッキメーカー画面専用の軽量フィルター。
 *
 * - キーワード検索（スペース区切りAND）
 * - タイプ即時フィルター（type-icon-btn：単一選択）
 * - 種族の選択と、デッキの使用種族に連動する表示
 * - 所持枚数バッジ同期（OwnedUI に委譲）
 *
 * 【設計方針】
 * - カードマスタ/ソートは common/card-core.js に委譲
 * - 所持データの描画は common/owned.js（OwnedUI）に委譲
 * - このファイルは deckmaker 固有の UI 制御のみ担当
 */
(function () {
  'use strict';

  // =====================================================
  // 0) ready（loader後読み込みでも確実に初期化）
  // =====================================================
  function onReady_(fn) {
    if (typeof window.onDeckmakerReady === 'function') {
      window.onDeckmakerReady(fn);
      return;
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  // =====================================================
  // 1) 種族とカテゴリの選択
  // =====================================================
  let raceSelection = 'all';

  function getDeckRaces() {
    return window.getMainRacesInDeck?.() || [];
  }

  function matchesRaceSelection(card) {
    const mainRaces = window.MAIN_RACES || [];
    if (!mainRaces.includes(raceSelection)) return true;
    // 共通で採用できるカードも残す。
    return card.race === raceSelection || card.race === 'イノセント' || card.race === '旧神';
  }

  function applyHideInvalidRaceView() {
    if (raceSelection === 'deck' && !getDeckRaces().length) raceSelection = 'all';
    syncRacePickerButton();
    document.querySelectorAll('#grid .card').forEach(card => {
      const isGrayscale = card.classList.contains('grayscale') || card.classList.contains('grayscale-race');
      card.classList.toggle('hidden-by-grayscale', raceSelection === 'deck' && isGrayscale);
    });
  }

  function syncRacePickerButton() {
    const btn = document.getElementById('toggle-invalid-race');
    const current = document.getElementById('dm-race-current');
    if (!btn || !current) return;
    const deckRaces = getDeckRaces();
    const active = raceSelection !== 'all';
    const directToggle = deckRaces.length > 0;
    const selectedRace = raceSelection === 'deck' ? deckRaces[0] : active ? raceSelection : '';
    const label = raceSelection === 'deck' && deckRaces.length > 1
      ? 'デッキの種族' : selectedRace || '使用種族を選択';
    current.textContent = label;
    btn.dataset.selectedRace = selectedRace || '';
    btn.classList.toggle('active', active);
    btn.querySelector('.dm-race-picker-indicator').hidden = active || directToggle;
    if (active || directToggle) {
      btn.removeAttribute('aria-haspopup');
      btn.removeAttribute('aria-controls');
      btn.setAttribute('aria-pressed', String(active));
      btn.setAttribute('aria-label', active
        ? '使用種族：' + label + '、絞り込みを解除'
        : '使用種族を選択：' + deckRaces.join('・'));
    } else {
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-controls', 'dm-race-picker');
      btn.removeAttribute('aria-pressed');
      btn.setAttribute('aria-label', label);
    }
  }

  function applyRaceSelection(next) {
    raceSelection = next;
    syncRacePickerButton();
    (window.applyFilters || applyFilters)();
  }

  function bindRacePicker() {
    const trigger = document.getElementById('toggle-invalid-race');
    const modal = document.getElementById('dm-race-picker');
    const options = document.getElementById('dm-race-options');
    if (!trigger || !modal || !options) return;

    const mainRaces = window.MAIN_RACES || [];
    const allRaces = options.querySelector('[data-race-mode="all"]');
    for (const race of mainRaces) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'race-' + race;
      btn.dataset.raceMode = race;
      btn.textContent = race;
      options.insertBefore(btn, allRaces);
    }

    trigger.addEventListener('click', () => {
      if (raceSelection !== 'all') {
        applyRaceSelection('all');
        return;
      }
      if (getDeckRaces().length) {
        applyRaceSelection('deck');
        return;
      }
      if (modal.open) return;
      options.querySelectorAll('[data-race-mode]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.raceMode === raceSelection));
      });
      modal.showModal();
      document.documentElement.classList.add('dm-race-picker-open');
      modal.querySelector('[aria-pressed="true"]')?.focus();
    });
    modal.addEventListener('click', (event) => {
      if (event.target === modal) {
        modal.close('cancel');
        return;
      }
      const button = event.target.closest('[data-race-mode]');
      if (!button) return;
      modal.close();
      applyRaceSelection(button.dataset.raceMode);
    });
    modal.addEventListener('close', () => {
      document.documentElement.classList.remove('dm-race-picker-open');
      trigger.focus({ preventScroll: true });
    });
    syncRacePickerButton();
  }

  // デッキの編集時には、従来どおり使用不可種族を再判定する。
  window.applyGrayscaleFilter ??= applyHideInvalidRaceView;

  // =====================================================
  // 2) フィルター（keyword + type quick）
  // =====================================================
  function getSelectedQuickType_() {
    let selectedType = '';
    document.querySelectorAll('.type-icon-btn').forEach(btn => {
      if (btn.classList.contains('is-active')) selectedType = btn.dataset.type || '';
    });
    return String(selectedType || '');
  }

  function getCvTokens_() {
    const input = document.getElementById('cv-filter');
    if (typeof window.getKeywordTokens === 'function') return window.getKeywordTokens(input);
    return String(input?.value || '').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
  }

  function buildCvHaystack_(cardEl) {
    const ds = cardEl?.dataset || {};
    const raw = [ds.cv, ds.cvKana].filter(Boolean).join(' ');
    if (typeof window.normalizeJapaneseKeyword === 'function') return window.normalizeJapaneseKeyword(raw);
    return raw.normalize('NFKC').toLowerCase().trim();
  }

  function applyFilters() {
    const tokens = window.getKeywordTokens?.('keyword') || [];
    const cvTokens = getCvTokens_();
    const selectedType = getSelectedQuickType_();

    document.querySelectorAll('.card').forEach(cardEl => {
      const type = cardEl.dataset.type || '';
      const haystack = window.buildKeywordHaystack?.(cardEl) || '';
      const cvHaystack = buildCvHaystack_(cardEl);

      let visible = matchesRaceSelection(cardEl.dataset);

      if (!(window.matchesKeywordTokens?.(haystack, tokens) ?? true)) visible = false;
      if (visible && !(window.matchesKeywordTokens?.(cvHaystack, cvTokens) ?? true)) visible = false;
      if (visible && selectedType && selectedType !== type) visible = false;

      cardEl.style.display = visible ? '' : 'none';
    });

    // ✅ 非表示反映（grayscale を前提に hidden-by-grayscale を付ける）
    applyHideInvalidRaceView();

    // 所持バッジ同期（deckmakerはsummary不要）
    try {
      window.OwnedUI?.sync?.('#grid', { skipSummary: true, skipOwnedTotal: true });
    } catch {}
  }

  // =====================================================
  // 3) イベント結線
  // =====================================================
  onReady_(() => {
    bindRacePicker();

    document.getElementById('keyword')?.addEventListener('input', applyFilters);

    document.querySelectorAll('.type-icon-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.type-icon-btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        applyFilters();
      });
    });

    document.getElementById('sort-select')?.addEventListener('change', () => {
      try { window.sortCards?.(); } catch {}
      try { window.OwnedUI?.sync?.('#grid', { skipSummary: true, skipOwnedTotal: true }); } catch {}
    });

    // 所持UI bind（OwnedStore変更に追従）
    try { window.OwnedUI?.bind?.('#grid', { skipSummary: true, skipOwnedTotal: true }); } catch {}

    applyFilters();
  });

  // =====================================================
  // 4) 公開API
  // =====================================================
  window.DeckmakerFilter = window.DeckmakerFilter || {};
  window.DeckmakerFilter.applyFilters = applyFilters;
  window.DeckmakerFilter.matchesRaceSelection = matchesRaceSelection;
  window.DeckmakerFilter.applyHideInvalidRaceView = applyHideInvalidRaceView;

  // ✅ 互換：旧 page2.js が applyFilters 前提でも動くように --- IGNORE ---
  window.applyFilters ??= applyFilters;

  window.readOwnedMapForDeckmaker ??= function readOwnedMapForDeckmakerCompat() {
    // 1) OwnedStore があるなら最優先
    try {
      if (window.OwnedStore?.getAll) {
        const all = window.OwnedStore.getAll() || {};
        const out = {};
        for (const cd in all) {
          const k = window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5, '0').slice(0, 5);
          const v = all[cd];
          out[k] = {
            normal:  typeof v === 'number'
              ? (v | 0)
              : (v?.normal | 0),
          };
        }
        return out;
      }
    } catch {}

    // 2) localStorage フォールバック
    try {
      const raw = JSON.parse(localStorage.getItem('ownedCards') || '{}') || {};
      const out = {};
      for (const cd in raw) {
        const k = window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5, '0').slice(0, 5);
        const v = raw[cd];
        out[k] = (v && typeof v === 'object')
          ? { normal: (v.normal | 0) }
          : { normal: (v | 0) };
      }
      return out;
    } catch {}

    return {};
  };

  // ✅ 互換（page2 の呼び出し残り対策）
  // - 旧: refreshOwnedOverlay() / toggleOwned()
  // - 新: common/owned.js の OwnedUI に委譲
  window.refreshOwnedOverlay ??= function refreshOwnedOverlayCompat() {
    try {
      window.OwnedUI?.sync?.('#grid', { skipSummary: true, skipOwnedTotal: true });
    } catch {}
  };

  window.toggleOwned ??= function toggleOwnedCompat() {
    // deckmaker は「常時表示」運用なので、再同期だけでOK
    try {
      window.OwnedUI?.sync?.('#grid', { skipSummary: true, skipOwnedTotal: true });
    } catch {}
    // deck-info 未読込なら no-op（deckmaker-entry.js 側のスタブで落ちない）
    try { window.updateExchangeSummary?.(); } catch {}
  };

})();
