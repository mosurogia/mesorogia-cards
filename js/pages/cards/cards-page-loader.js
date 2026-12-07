/**
 * js/pages/cards/cards-page-loader.js
 * - cardページ専用ローダー：js/pages/cards 配下を「依存順」で順番読み込み
 * - HTML は「共通（common/ui/features）」＋「このローダー1本」だけ置けばOK
 *
 * 読み込み順ルール:
 * 1) 一覧（card-list）→ 2) 表示切替（view mode）
 * 3) checker（owned ops → page wiring → render）
 * 読み込み完了後に window イベント 'card-page:ready' を dispatch する
 */

/**
 * js/pages/cards/cards-page-loader.js
 * - 初回：カード一覧に必要なものだけ
 * - checker は「#checker で開いた」or「タブ切替」時に遅延ロード（1回だけ）
 */
(function () {
  'use strict';

  const BASE = 'js/pages/cards/';
  const ASSET_VERSION = '2026-12-07-cards-release-001';

  const BASE_FILES = [
    'cards-list.js',
    'cards-view-mode.js',
    'cards-groups-ui.js',
    'cards-groups-drawer-sp.js',
  ];

  const CHECKER_FILES = [
    'cards-checker-owned-ops.js',
    'cards-checker-page.js',
    'cards-checker-render.js',
  ];

  function initCardsSummaryPanelToggle_(){
    const panel = document.getElementById('cards-summary-panel');
    const button = document.getElementById('cards-summary-panel-toggle');
    if (!panel || !button || button.dataset.bound === '1') return;

    button.dataset.bound = '1';

    const pcButton = document.getElementById('cards-group-toggle');
    const topBar = document.querySelector('#cards .top-bar');
    const originalParent = topBar?.parentNode;
    const originalNext = topBar?.nextSibling;
    const groupBlock = document.getElementById('cards-groups-block');
    const mobileControls = document.createElement('div');
    mobileControls.className = 'cards-mobile-controls';
    const viewToggle = document.getElementById('viewToggle');
    const exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.className = 'cards-result-export';
    exportButton.id = 'cards-result-export';
    exportButton.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 17H3V2h11v2"/><rect x="6" y="5" width="14" height="17" rx="1.3"/><circle cx="15.5" cy="9.5" r="1" fill="currentColor" stroke="none"/><path d="m7 18 4-5 3 3 2-2 3 4"/></svg><span class="export-label-full">画像にまとめる</span><span class="export-label-compact" aria-hidden="true">画像保存</span>';
    let isExportingResults = false;
    const syncExportButton = () => {
      const count = new Set(window.__visibleCardCds || []).size;
      const description = count === 0
        ? '画像にまとめるカードがありません。検索条件やフィルターを変更してください。'
        : count > 70
          ? `現在${count}枚。70枚以下に絞り込むと画像にまとめることができます。`
          : `現在${count}枚の絞り込み結果全体を画像にまとめる（70枚まで）。`;
      const isUnavailable = count === 0 || count > 70;
      // 対象外でも押して理由を確認できるようにし、生成中だけクリックを止める。
      exportButton.disabled = isExportingResults;
      exportButton.classList.toggle('is-unavailable', isUnavailable);
      exportButton.title = isExportingResults ? '画像にまとめる処理中です。' : description;
      exportButton.setAttribute('aria-label', isExportingResults ? '画像にまとめる処理中です。' : description);
    };
    window.addEventListener('cards-filter:updated', syncExportButton);
    syncExportButton();
    exportButton.addEventListener('click', async () => {
      if (exportButton.disabled) return;
      isExportingResults = true;
      syncExportButton();
      exportButton.setAttribute('aria-busy', 'true');
      try {
        // 全カードのDOMを対象とする既存フィルター結果を使う。画像の遅延読み込みや画面位置には依存しない。
        if (typeof window.applyFilters !== 'function' || typeof window.exportGroupImage !== 'function') {
          return alert('画像生成機能が読み込まれていません。ページを再読み込みしてください。');
        }
        window.applyFilters();
        const cards = Array.from(new Set(window.__visibleCardCds || []));
        if (!cards.length) return alert('保存するカードがありません。検索条件やフィルターを変更してください。');
        if (cards.length > 70) return alert(`画像化は70枚以下に対応しています。\n（現在：${cards.length}枚）\n70枚以下に絞り込んでください。`);
        const imageHeader = window.getCardsImageFilterSummary?.();
        await window.exportGroupImage({ groupName: 'カード検索結果', cards, imageHeader });
      } catch (error) {
        console.error('[cards] 検索結果の画像生成に失敗しました', error);
        alert('画像生成に失敗しました。もう一度お試しください。');
      } finally {
        isExportingResults = false;
        syncExportButton();
        exportButton.removeAttribute('aria-busy');
      }
    });
    let mobileOpen = false;
    const pcMedia = window.matchMedia('(min-width: 901px)');
    const PC_GROUP_COLLAPSED_KEY = 'cards_pc_group_collapsed';
    // スマホの開閉とは分け、PC用の最後の状態だけを復元する。
    try {
      const savedCollapsed = localStorage.getItem(PC_GROUP_COLLAPSED_KEY);
      if (savedCollapsed === 'true' || savedCollapsed === 'false') {
        panel.classList.toggle('is-collapsed', savedCollapsed === 'true');
      }
    } catch (_) {}
    const syncGroupButton = () => {
      const open = pcMedia.matches ? !panel.classList.contains('is-collapsed') : mobileOpen;
      pcButton.textContent = pcMedia.matches
        ? '📁 ' + (window.matchMedia('(max-width: 1130px)').matches ? (open ? 'グループを非表示' : 'グループを表示') : (open ? 'カードグループを非表示' : 'カードグループを表示'))
        : '🗂️ カードグループ' + (open ? '▲' : '▼');
      pcButton.setAttribute('aria-expanded', String(open));
      pcButton.setAttribute('aria-label', open ? 'カードグループを閉じる' : 'カードグループを開く');
      pcButton.setAttribute('aria-controls', pcMedia.matches ? 'cards-summary-panel' : 'cards-groups-block');
    };
    // 操作DOMとグループDOMを流用し、PCのサイド欄とスマホの横一覧へ配置する。
    const updateTopBarLayout = () => {
      if (!topBar || !originalParent) return;
      if (pcMedia.matches) {
        document.getElementById('cards').prepend(topBar);
        topBar.prepend(pcButton, viewToggle, exportButton);
        panel.appendChild(groupBlock);
        groupBlock.hidden = false;
      } else {
        if (originalNext?.parentNode === originalParent) originalParent.insertBefore(topBar, originalNext);
        else originalParent.prepend(topBar);
        topBar.querySelector('.search-bar').after(mobileControls);
        mobileControls.append(pcButton, viewToggle, exportButton);
        mobileControls.after(groupBlock);
        groupBlock.hidden = !mobileOpen;
      }
      syncGroupButton();
      const emptyState = document.getElementById('cards-empty-state');
      if (emptyState) {
        document.getElementById('grid')?.before(emptyState);
      }
      window.dispatchEvent(new Event('cards-group-layout:changed'));
      document.getElementById('cards').style.setProperty('--cards-toolbar-height', `${topBar.offsetHeight}px`);
    };
    pcMedia.addEventListener('change', updateTopBarLayout);
    new ResizeObserver(() => {
      document.getElementById('cards').style.setProperty('--cards-toolbar-height', `${topBar.offsetHeight}px`);
    }).observe(topBar);
    updateTopBarLayout();

    let positionRaf = 0;

    const updateTogglePosition = () => {
      positionRaf = 0;
      const rect = panel.getBoundingClientRect();
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
      const buttonHeight = button.offsetHeight || 48;
      const visibleTop = Math.max(0, rect.top);
      const visibleBottom = Math.min(viewportHeight, rect.bottom);
      const visibleHeight = Math.max(buttonHeight, visibleBottom - visibleTop);
      const top = Math.max(0, Math.round(visibleTop + ((visibleHeight - buttonHeight) / 2)));
      button.style.setProperty('--summary-toggle-top', `${top}px`);
    };

    const scheduleTogglePosition = () => {
      if (positionRaf) return;
      positionRaf = requestAnimationFrame(updateTogglePosition);
    };

    const setCollapsed = (collapsed, persist = false) => {
      const label = collapsed ? 'カードグループを表示' : 'カードグループを非表示';
      panel.classList.toggle('is-collapsed', collapsed);
      button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      button.setAttribute('aria-label', label);
      button.dataset.tooltip = label;
      button.innerHTML = collapsed ? '&#9654;' : '&#9664;';
      if (persist && pcMedia.matches) {
        try { localStorage.setItem(PC_GROUP_COLLAPSED_KEY, String(collapsed)); } catch (_) {}
      }
      syncGroupButton();
      scheduleTogglePosition();
    };

    setCollapsed(panel.classList.contains('is-collapsed'));
    button.addEventListener('click', () => {
      if (pcMedia.matches) setCollapsed(!panel.classList.contains('is-collapsed'), true);
    });
    pcButton?.addEventListener('click', () => {
      if (pcMedia.matches) setCollapsed(!panel.classList.contains('is-collapsed'), true);
      else { mobileOpen = !mobileOpen; groupBlock.hidden = !mobileOpen; syncGroupButton(); }
    });
    window.addEventListener('scroll', scheduleTogglePosition, { passive: true });
    window.addEventListener('resize', () => { syncGroupButton(); scheduleTogglePosition(); });
    panel.addEventListener('scroll', scheduleTogglePosition, { passive: true });
    scheduleTogglePosition();
  }

  function loadSeq(files, i, done, fail){
    if (i >= files.length) return done && done();
    const s = document.createElement('script');
    s.src = BASE + files[i] + '?v=' + ASSET_VERSION;
    s.async = false;
    s.onload = () => loadSeq(files, i + 1, done, fail);
    s.onerror = () => {
      console.error('[card-page-loader] failed:', s.src);
      if (typeof fail === 'function') fail(new Error('failed: ' + s.src));
    };
    document.head.appendChild(s);
  }

    // ---- 外部/追加CSS 遅延ロード（1回だけ）----
  let __chartLoaded = false;
  let __page3CssLoaded = false;

  function loadScript_(src){
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = () => reject(new Error('failed: ' + src));
      document.head.appendChild(s);
    });
  }

  async function ensureChartJs_(){
    if (__chartLoaded) return;
    __chartLoaded = true;
    await loadScript_('https://cdn.jsdelivr.net/npm/chart.js');
    await loadScript_('https://cdn.jsdelivr.net/npm/chartjs-plugin-datalabels');
  }


  // ---- checker 遅延ロード（1回だけ）----
  let checkerLoaded = false;
  let checkerLoadingPromise = null;
  window.__ensureCheckerLoaded = function __ensureCheckerLoaded(){
    if (checkerLoaded) return Promise.resolve();
    if (checkerLoadingPromise) return checkerLoadingPromise;
    checkerLoadingPromise = new Promise((resolve, reject) => {
      loadSeq(CHECKER_FILES, 0, () => {
        // checker 側 init は各ファイルの DOMContentLoaded / card-page:ready で走る想定
        // 必要ならここでイベントを投げてもOK
        checkerLoaded = true;
        checkerLoadingPromise = null;
        window.dispatchEvent(new Event('card-checker:loaded'));
        resolve();
      }, (err) => {
        checkerLoaded = false;
        checkerLoadingPromise = null;
        reject(err);
      });
    });
    checkerLoadingPromise.catch(console.error);
    return checkerLoadingPromise;
  };

  // 1) まずベースだけ
  loadSeq(BASE_FILES, 0, () => {
    fireReady_();

    // 2) hash が checker 系なら、すぐ checker も読み込む
    const h = location.hash || '';
    const needChecker =
      h === '#checker' ||
      h.startsWith('#pack-') ||
      h.startsWith('#race-') ||
      h === '#packs-root';

    if (needChecker) window.__ensureCheckerLoaded();
  });

  // 3) switchTab をフックして checker タブで遅延ロード
  const hook = () => {
    const orig = window.switchTab;
    if (typeof orig !== 'function') return;

    window.switchTab = function(tabId, el){
      // ✅ checkerタブに入る時：遅延ロード
      if (tabId === 'checker') {
        ensureChartJs_().catch(console.error);
        window.__ensureCheckerLoaded();
      }

      // まず本来のタブ切替を実行
      const ret = orig(tabId, el);

      // ✅ cards/checker タブ切替後：上に戻す（あなたの afterTabSwitched の該当部分をここへ移管）
      if (tabId === 'cards' || tabId === 'checker') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      return ret;
    };
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      hook();
      initCardsSummaryPanelToggle_();
    }, { once: true });
  } else {
    hook();
    initCardsSummaryPanelToggle_();
  }

  document.addEventListener('tab:switched', (e) => {
    if (e?.detail?.targetId !== 'checker') return;
    ensureChartJs_().catch(console.error);
    window.__ensureCheckerLoaded();
  });

})();


function fireReady_(){
  // DOMがまだなら待つ
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fireReady_, { once: true });
    return;
  }
  // ✅ “後から読み込まれたJS”でも拾える合図
  window.dispatchEvent(new Event('card-page:ready'));
}

/* =====================================================
 * hash(#checker / #pack-xxx) に応じてタブを自動切替
 * - cards.html#checker
 * - cards.html#pack-awakening-the-oracle 等
 * ===================================================== */
(function () {
  'use strict';

  function handleHashJump_() {
    const hash = location.hash || '';
    if (!hash) return;

    const needChecker =
      hash === '#checker' ||
      hash.startsWith('#pack-') ||
      hash.startsWith('#race-') ||
      hash === '#packs-root';

    if (!needChecker) return;

    const tab2 = document.getElementById('tab2');

    // checkerタブへ切替
    if (typeof window.switchTab === 'function' && tab2) {
      window.switchTab('checker', tab2);
    } else {
      // フォールバック（最低限）
      document.getElementById('cards')?.classList.remove('active');
      document.getElementById('checker')?.classList.add('active');
      tab2?.classList.add('active');
      document.getElementById('tab1')?.classList.remove('active');
    }

    // 描画反映後にスクロール
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const target =
          document.getElementById(hash.slice(1)) ||
          document.querySelector(hash);
        if (target) {
          target.scrollIntoView({ block: 'start' });
        }
      });
    });
  }

  // 初回ロード：card-page が全部準備できてから
  window.addEventListener('card-page:ready', handleHashJump_);

  // hash変更（Xリンクを踏んだ直後など）
  window.addEventListener('hashchange', handleHashJump_);
})();
