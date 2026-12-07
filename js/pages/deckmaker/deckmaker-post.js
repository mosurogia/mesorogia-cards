// js/pages/deckmaker/deckmaker-post.js
/**
 * DeckMaker / Post (page-only)
 *
 * 【役割】
 * - 投稿フォーム制御（submit / validation）
 * - 投稿タグ（選択タグ・ユーザータグ・自動カテゴリタグ）
 * - payload生成（ビルダー群：buildDeckPostPayload / buildDeckFeaturesForPost）
 * - 成功/失敗UI（toast, success-check, success-modal）
 *
 * 【やらないこと】
 * - キャンペーンの可否判定・確認モーダル（deckmaker-campaign.js に集約）
 */
(function(){
  'use strict';

  const GAS_POST_ENDPOINT = window.DECKPOST_API_BASE || window.GAS_API_BASE;
  let isPostingDeck = false;
  let postFlowTransaction_ = null;

  // 編集部品だけを inert にし、ページや投稿パネルのスクロールを維持する。
  function beginPostFlow_(){
    if (postFlowTransaction_) return null;
    const btn = document.getElementById('post-submit');
    const spinner = document.getElementById('post-loading');
    const form = document.getElementById('deck-post-form');
    const transaction = {
      btn, spinner, form,
      disabled: btn?.disabled, text: btn?.textContent,
      buttonLabel: btn?.getAttribute('aria-label'), buttonBusyClass: btn?.classList.contains('is-posting'),
      spinnerDisplay: spinner?.style.display, spinnerParent: spinner?.parentNode, spinnerNext: spinner?.nextSibling,
      ariaBusy: form?.getAttribute('aria-busy'), controls: new Map(), focus: document.activeElement,
    };
    postFlowTransaction_ = transaction;
    const confirmationSelector = '#sameDeckUpdateModal, .campaign-confirm-modal';
    const controlSelector = 'input, textarea, select, button, a, [contenteditable], [role="button"], [onclick], .chip, .tab, [draggable="true"]';
    const lockControl = control => {
      if (control.closest(confirmationSelector) || control.id === 'scrollTopFixed' || transaction.controls.has(control)) return;
      transaction.controls.set(control, control.inert);
      control.inert = true;
    };
    const lockTree = root => {
      if (!(root instanceof HTMLElement)) return;
      if (root.matches(controlSelector)) lockControl(root);
      root.querySelectorAll(controlSelector).forEach(lockControl);
    };
    lockTree(document.body);
    // 動的な編集部品も止める。背景のクリック・キーイベントは編集処理へ渡さない。
    transaction.blockEdit = e => {
      if (e.target?.closest?.(confirmationSelector) || e.target?.closest?.('#scrollTopFixed')) return;
      e.stopImmediatePropagation();
      if (e.type !== 'keydown') e.preventDefault();
    };
    ['click', 'dblclick', 'dragstart', 'keydown'].forEach(type => document.addEventListener(type, transaction.blockEdit, true));
    transaction.observer = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(lockTree));
    });
    transaction.observer.observe(document.body, { childList: true, subtree: true });
    // ボタン内に重ね、通常時と同じ文言幅を保つ。読み上げには進行状態を伝える。
    if (btn){
      btn.disabled = true;
      btn.classList.add('is-posting');
      btn.setAttribute('aria-label', '確認中…');
      if (spinner) btn.appendChild(spinner);
    }
    if (spinner) spinner.style.display = 'block';
    form?.setAttribute('aria-busy', 'true');
    // キーボードのスクロール先を、投稿ボタンを含むスクロール領域へ移す。
    let scroller = btn?.parentElement;
    while (scroller && scroller !== document.body){
      if (scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY)) break;
      scroller = scroller.parentElement;
    }
    if (scroller){
      transaction.scroller = scroller;
      transaction.scrollTabindex = scroller.getAttribute('tabindex');
      if (transaction.scrollTabindex === null) scroller.setAttribute('tabindex', '-1');
      scroller.focus({ preventScroll: true });
    }
    return transaction;
  }

  function endPostFlow_(transaction){
    if (!transaction || transaction !== postFlowTransaction_) return;
    transaction.observer.disconnect();
    ['click', 'dblclick', 'dragstart', 'keydown'].forEach(type => document.removeEventListener(type, transaction.blockEdit, true));
    transaction.controls.forEach((inert, control) => { control.inert = inert; });
    if (transaction.spinner){
      transaction.spinner.style.display = transaction.spinnerDisplay;
      transaction.spinnerParent?.insertBefore(transaction.spinner,
        transaction.spinnerNext?.parentNode === transaction.spinnerParent ? transaction.spinnerNext : null);
    }
    if (transaction.btn){
      transaction.btn.disabled = transaction.disabled || !document.getElementById('post-agree')?.checked;
      transaction.btn.textContent = transaction.text;
      transaction.btn.classList.toggle('is-posting', transaction.buttonBusyClass);
      if (transaction.buttonLabel === null) transaction.btn.removeAttribute('aria-label');
      else transaction.btn.setAttribute('aria-label', transaction.buttonLabel);
    }
    if (transaction.form){
      if (transaction.ariaBusy === null) transaction.form.removeAttribute('aria-busy');
      else transaction.form.setAttribute('aria-busy', transaction.ariaBusy);
    }
    if (transaction.scroller){
      if (document.activeElement === transaction.scroller) transaction.focus?.focus?.({ preventScroll: true });
      if (transaction.scrollTabindex === null) transaction.scroller.removeAttribute('tabindex');
    }
    postFlowTransaction_ = null;
    isPostingDeck = false;
  }

  // =====================================================
  // 0) 小物：バリデーション / X正規化 / ヘルプ / サブタブ
  // =====================================================

  // 投稿者名の検証は共通認証処理の validatePosterNameOrThrow_ を使用する。

  // --- X handle normalize ---
  function normalizeHandle(v=''){
    let s = String(v || '').trim();
    if (!s) return '';
    try { s = s.normalize('NFKC'); } catch(_) {}
    s = s.replace(/\s+/g, '');
    s = s.replace(/^https?:\/\/(www\.)?(x\.com|twitter\.com)\//i, '');
    s = s.split(/[/?#]/)[0];
    s = s.replace(/[＠@]/g, '');
    if (!s) return '';
    return '@' + s;
  }

  function isValidXHandle(norm){
    const user = String(norm || '').replace(/^@/, '');
    return /^[A-Za-z0-9_]{1,15}$/.test(user);
  }

  function normalizeXInput_(){
    const xEl = document.getElementById('auth-x');
    if (!xEl) return '';
    const norm = normalizeHandle(xEl.value || '');
    if (norm) xEl.value = norm;
    return norm;
  }

  function normalizeGameUserId_(value){
    return String(value || '')
      .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/\D/g, '')
      .slice(0, 16);
  }

  // --- Post flow help modal ---
  function openPostFlowHelp(){
    const modal = document.getElementById('postFlowHelpModal');
    if (modal) modal.style.display = 'flex';
  }
  function closePostFlowHelp(){
    const modal = document.getElementById('postFlowHelpModal');
    if (modal) modal.style.display = 'none';
  }

  // 互換公開（すでにやってるのはOK。まとめてここに置くと散らばらない）
  window.openPostFlowHelp = window.openPostFlowHelp || openPostFlowHelp;

  function setupPostFlowHelpModal_(){
    const btnTop   = document.getElementById('post-flow-help-btn-top');
    const btnForm  = document.getElementById('post-flow-help-btn-form');
    const btnClose = document.getElementById('post-flow-help-close');
    const modal    = document.getElementById('postFlowHelpModal');

    btnTop?.addEventListener('click', openPostFlowHelp);
    btnForm?.addEventListener('click', openPostFlowHelp);
    btnClose?.addEventListener('click', closePostFlowHelp);

    modal?.addEventListener('click', (e) => {
      if (e.target === modal) closePostFlowHelp();
    });
  }

  // --- Exclusive subtabs ---
  function setupExclusiveSubtabs_(){
    const tabRoot = document.getElementById('post-tab') || document;

    tabRoot.querySelectorAll('[data-subtab-target]').forEach(btn => {
      if (btn.__exclusiveBound) return;
      btn.__exclusiveBound = true;

      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-subtab-target');
        if (!targetId) return;

        tabRoot.querySelectorAll('[data-subtab-target]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        tabRoot.querySelectorAll('.tab-content').forEach(p => p.classList.remove('active'));
        const panel = tabRoot.querySelector(`#${CSS.escape(targetId)}`);
        if (panel) panel.classList.add('active');
      });
    });
  }


  // =====================================================
  // 1) read/write payload用のタグ・ノート読み書き
  // =====================================================
  function readPostNote(){
    return document.getElementById('post-note')?.value || '';
  }
  function writePostNote(v){
    const el = document.getElementById('post-note');
    if (el) el.value = v || '';
    const full = document.getElementById('note-full-text');
    if (full) full.value = v || '';
  }

  // =====================================================
  // 1.5) デッキ解説プリセット（共通定義を参照）
  // =====================================================

  const NOTE_PRESETS = window.DeckNotePresets?.templates || {};
  const POST_DECK_NOTE_MAX_LENGTH = Number(window.POST_DECK_NOTE_MAX_LENGTH || 5000);
  const POST_CARD_NOTE_MAX_LENGTH = Number(window.POST_CARD_NOTE_MAX_LENGTH || 300);

  function getTextLength_(value){
    return Array.from(String(value || '')).length;
  }

  function ensureLimitStatus_(el, className){
    if (!el) return null;
    if (className === 'post-card-note-char-limit') {
      const cardNoteStatus = el
        .closest('.post-card-note')
        ?.querySelector(`.card-note-editor-toolbar .${className}`);
      if (cardNoteStatus) return cardNoteStatus;
    }
    const next = el.nextElementSibling;
    if (next?.classList?.contains('post-note-actions')) return next.querySelector(`.${className}`);
    if (next?.classList?.contains(className)) return next;

    const status = document.createElement('div');
    status.className = `post-char-limit ${className}`;
    status.setAttribute('aria-live', 'polite');
    el.insertAdjacentElement('afterend', status);
    return status;
  }

  function updateLimitStatus_(el, max, label, className){
    if (!el || !max) return false;

    const value = String(el.value || '');
    const chars = Array.from(value);
    const count = chars.length;
    const over = Math.max(0, count - max);
    const status = ensureLimitStatus_(el, className);

    el.classList.toggle('is-char-limit-over', over > 0);
    el.setAttribute('aria-invalid', over > 0 ? 'true' : 'false');
    el.setCustomValidity?.(over > 0 ? `${label}は${max}字以内で入力してください` : '');

    if (status) {
      status.classList.toggle('is-over', over > 0);
      if (over > 0) {
        const overflow = chars.slice(max).join('');
        status.innerHTML = `
          <span>${label}: ${count}/${max}字（${over}字超過）</span>
          <span class="post-char-limit-overflow">${escapeToastHtml_(overflow)}</span>
        `;
      } else {
        status.textContent = `${label}: ${count}/${max}字`;
      }
    }

    return over > 0;
  }

  function bindLimitStatus_(el, max, label, className){
    if (!el || el.__charLimitBound) return;
    el.__charLimitBound = true;
    const update = () => updateLimitStatus_(el, max, label, className);
    el.addEventListener('input', update);
    update();
  }

  function hasDeckNoteLimitIssue_(){
    return updateLimitStatus_(
      document.getElementById('post-note'),
      POST_DECK_NOTE_MAX_LENGTH,
      'デッキ解説',
      'post-note-char-limit'
    );
  }

  function getOverLimitCardNoteTextarea_(){
    const root = document.getElementById('post-card-notes');
    const list = Array.from(root?.querySelectorAll('textarea.note') || []);
    let firstOver = null;
    list.forEach((ta) => {
      const isOver = updateLimitStatus_(
        ta,
        POST_CARD_NOTE_MAX_LENGTH,
        'カード解説',
        'post-card-note-char-limit'
      );
      if (isOver && !firstOver) firstOver = ta;
    });
    return firstOver;
  }

  // =====================================================
  // D) デッキ解説：全画面モーダル（noteFullModal）
  // =====================================================
  function openNoteFull_(){
    const modal = document.getElementById('noteFullModal');
    const src = document.getElementById('post-note');
    const dst = document.getElementById('note-full-text');
    if (!modal || !src || !dst) return;

    dst.value = src.value || '';
    bindLimitStatus_(dst, POST_DECK_NOTE_MAX_LENGTH, 'デッキ解説', 'post-note-full-char-limit');

    // 右ペイン：デッキ一覧を軽量レンダリング
    const side = document.getElementById('note-side-list');
    if (side){
      side.innerHTML = '';
      const entries = Object.entries(window.deck || {});
      entries.sort(([a],[b]) => window.compareCards?.(window.cardMap?.[a] || { cd: a }, window.cardMap?.[b] || { cd: b }) ?? String(a).localeCompare(String(b)));

      for (const [cd, n] of entries){
        const row = document.createElement('div');
        row.className = 'note-card-row';
        row.dataset.cardId = cd;
        row.style.display = 'grid';
        row.style.gridTemplateColumns = '56px 1fr auto';
        row.style.alignItems = 'center';
        row.style.gap = '8px';
        row.style.margin = '4px 0';

        const img = document.createElement('img');
        const cd5 = window.normCd5 ? window.normCd5(cd) : String(cd ?? '').trim().padStart(5,'0').slice(0,5);
        img.alt = '';
        img.loading = 'lazy';
        img.src = `img/${cd5}.webp`;
        img.onerror = () => { img.src = 'img/00000.webp'; };
        img.style.width = '56px';
        img.style.borderRadius = '6px';

        const name = document.createElement('div');
        name.textContent = (window.cardMap?.[cd]?.name) || cd;
        name.style.fontSize = '.95rem';

        const qty = document.createElement('div');
        qty.textContent = '×' + n;
        qty.style.opacity = '.8';

        row.addEventListener('click', () => {
          const rect = row.getBoundingClientRect();
          if (typeof window.openCardDetailModal === 'function') {
            window.openCardDetailModal(cd, { anchorRect: rect });
          } else {
            document.dispatchEvent(new CustomEvent('open-card-detail', { detail: { cardId: cd, anchorRect: rect } }));
          }
        });

        row.appendChild(img);
        row.appendChild(name);
        row.appendChild(qty);
        side.appendChild(row);
      }
    }

    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }

  function closeNoteFull_(){
    const modal = document.getElementById('noteFullModal');
    const src = document.getElementById('post-note');
    const dst = document.getElementById('note-full-text');
    if (!modal || !src || !dst) return;

    src.value = dst.value || '';
    updateLimitStatus_(src, POST_DECK_NOTE_MAX_LENGTH, 'デッキ解説', 'post-note-char-limit');
    src.dispatchEvent(new Event('input', { bubbles:true })); // autosave連動

    modal.style.display = 'none';
    document.body.style.overflow = '';
  }

  // デッキ名と note-side-title の双方向同期
  function bindDeckNameSyncInNote_(){
    const infoDeckName  = document.getElementById('info-deck-name');
    const postDeckName  = document.getElementById('post-deck-name');
    const noteSideTitle = document.getElementById('note-side-title');

    function setAll(name){
      const v = String(name || '');
      if (infoDeckName && infoDeckName.value !== v) infoDeckName.value = v;
      if (postDeckName && postDeckName.value !== v) postDeckName.value = v;
      if (noteSideTitle && noteSideTitle.textContent !== v) noteSideTitle.textContent = v || 'デッキリスト';
    }

    infoDeckName?.addEventListener('input', ()=> setAll(infoDeckName.value));
    postDeckName?.addEventListener('input', ()=> setAll(postDeckName.value));

    if (noteSideTitle){
      noteSideTitle.addEventListener('click', ()=>{
        noteSideTitle.setAttribute('contenteditable', 'true');
        const range = document.createRange();
        range.selectNodeContents(noteSideTitle);
        const sel = window.getSelection();
        sel.removeAllRanges(); sel.addRange(range);
        noteSideTitle.focus();
      });
      noteSideTitle.addEventListener('keydown', (e)=>{
        if (e.key === 'Enter'){ e.preventDefault(); noteSideTitle.blur(); }
      });
      noteSideTitle.addEventListener('blur', ()=>{
        noteSideTitle.setAttribute('contenteditable', 'false');
        setAll(noteSideTitle.textContent.trim());
      });
    }

    setAll(postDeckName?.value || infoDeckName?.value || '');
  }

  function bindNoteFullModal_(){
    document.getElementById('note-full-text')?.addEventListener('input', (event) => {
      const note = document.getElementById('post-note');
      if (!note) return;
      note.value = event.target.value;
      note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    document.getElementById('note-fullscreen-btn')?.addEventListener('click', openNoteFull_);
    document.getElementById('note-full-close')?.addEventListener('click', closeNoteFull_);
    document.addEventListener('keydown', (e)=>{
      if (e.key === 'Escape' && document.getElementById('noteFullModal')?.style.display === 'flex') closeNoteFull_();
    });

    bindDeckNameSyncInNote_();
  }

  function insertPresetToRange_(el, text, range){
    if (window.DeckNotePresets?.insertText) {
      window.DeckNotePresets.insertText(el, text, range);
    }
  }

  function getNotePresetTarget_(){
    const modalEl = document.getElementById('noteFullModal');
    const isFullOpen = !!modalEl && getComputedStyle(modalEl).display !== 'none';
    return isFullOpen
      ? document.getElementById('note-full-text')
      : document.getElementById('post-note');
  }

  function openNoteCardRefPicker_(button){
    // カード解説のボタンは行ごとの処理に任せ、挿入先の上書きを防ぐ。
    if (button?.classList.contains('card-note-card-ref-btn')) return;
    const target = getNotePresetTarget_();
    if (!target) return;

    const range = {
      start: target.selectionStart ?? target.value.length,
      end: target.selectionEnd ?? target.value.length,
      scrollTop: target.scrollTop ?? 0,
      scrollLeft: target.scrollLeft ?? 0,
      pageX: window.scrollX ?? window.pageXOffset ?? 0,
      pageY: window.scrollY ?? window.pageYOffset ?? 0
    };

    if (typeof window.openCardPickModal !== 'function') {
      alert('カード選択モーダルを読み込めませんでした');
      return;
    }

    window.openCardPickModal({
      onPicked: (picked) => {
        const name = String(picked?.name || '').trim();
        if (!name) return;
        insertPresetToRange_(target, `[[${name}]]`, range);
      }
    });
  }

  function openCardNoteTextRefPicker_(target){
    if (!target) return;

    const range = {
      start: target.selectionStart ?? target.value.length,
      end: target.selectionEnd ?? target.value.length,
      scrollTop: target.scrollTop ?? 0,
      scrollLeft: target.scrollLeft ?? 0,
      pageX: window.scrollX ?? window.pageXOffset ?? 0,
      pageY: window.scrollY ?? window.pageYOffset ?? 0
    };

    if (typeof window.openCardPickModal !== 'function') {
      alert('カード選択モーダルを読み込めませんでした');
      return;
    }

    window.openCardPickModal({
      onPicked: (picked) => {
        const name = String(picked?.name || '').trim();
        if (!name) return;
        insertPresetToRange_(target, `[[${name}]]`, range);
      }
    });
  }

  window.DeckNotePresets?.bindPresetUi?.({
    key: 'deckmakerPost',
    getTarget: getNotePresetTarget_,
    openCardRefPicker: openNoteCardRefPicker_
  });

    // =====================================================
  // 1.6) カード解説（post-card-notes）モジュール（page2から移植）
  // - 重要：DOMが無い状態で初期化しないため、init() を用意して initPost() から呼ぶ
  // - 保存：#post-card-notes-hidden に JSON を常にミラー
  // - 操作：追加/削除/上下移動/カード選択（モーダル）
  // =====================================================

  const CardNotes = (() => {
    const MAX = 20;

    /** @type {{cd:string, text:string}[]} */
    let cardNotes = [];
    let pickingIndex = -1;
    let _bound = false;

    // --- 要素取得ヘルパ ---
    const elWrap       = () => document.getElementById('post-card-notes');
    const elHidden     = () => document.getElementById('post-card-notes-hidden');
    const elModal      = () => document.getElementById('cardNoteSelectModal'); // 既存の候補モーダル
    const elCandidates = () => document.getElementById('cardNoteCandidates');  // ↑内のグリッド

    const cdToImg = (cd) => {
      const cd5 = window.normCd5 ? window.normCd5(cd) : String(cd ?? '').trim().padStart(5,'0').slice(0,5);
      return `img/${cd5 || '00000'}.webp`;
    };
    const cdToName = (cd) => (window.cardMap?.[cd]?.name) || '';

    // --- deck からユニークcd一覧（候補用） ---
    function currentDeckUniqueCds() {
      const d = window.deck || {};
      const list = Object.entries(d)
        .filter(([, n]) => (n | 0) > 0)
        .map(([cd]) => window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5, '0').slice(0, 5));
      // unique
      return Array.from(new Set(list));
    }

    // --- 並び（タイプ→コスト→パワー→表示順→cd）っぽい感じに寄せる（軽量） ---
    function sortByRule(list) {
      const map = window.cardMap || window.allCardsMap || {};
      const typeOrder = { 'チャージャー': 0, 'アタッカー': 1, 'ブロッカー': 2 };
      return list.sort((a, b) => {
        const A = map[a] || {};
        const B = map[b] || {};
        const ta = typeOrder[A.type] ?? 9;
        const tb = typeOrder[B.type] ?? 9;
        if (ta !== tb) return ta - tb;
        const ca = Number(A.cost) || 0, cb = Number(B.cost) || 0;
        if (ca !== cb) return ca - cb;
        const pa = Number(A.power) || 0, pb = Number(B.power) || 0;
        if (pa !== pb) return pa - pb;
        return window.compareCardDisplayOrder?.(A, B) ?? String(a).localeCompare(String(b));
      });
    }

    function ensureImg(imgEl, cd) {
      imgEl.alt = '';
      imgEl.loading = 'lazy';
      imgEl.src = cdToImg(cd);
      imgEl.onerror = () => { imgEl.src = 'img/00000.webp'; };
    }

    function syncFromDomToState() {
      const root = elWrap();
      if (!root) return;

      root.querySelectorAll('.post-card-note').forEach(item => {
        const i = Number(item.dataset.index);
        if (!Number.isInteger(i) || i < 0) return;

        const row = cardNotes[i] || { cd: '', text: '' };
        row.cd = String(item.dataset.cd || row.cd || '');
        row.text = String(item.querySelector('textarea.note')?.value || '');
        cardNotes[i] = row;
      });
    }

    function syncHidden() {
      const hid = elHidden();
      if (!hid) return;

      syncFromDomToState();

      // 空行は UI としては残してよいが、保存は「cdかtextがある行」だけに寄せる
      const cleaned = (cardNotes || [])
        .map(r => ({ cd: String(r.cd || ''), text: String(r.text || '') }))
        .filter(r => r.cd || r.text);

      try { hid.value = JSON.stringify(cleaned); } catch (_) { hid.value = '[]'; }
      window.scheduleAutosave?.();
    }

    // --- 外部へ渡すAPI ---
    function replace(arr) {
      cardNotes = Array.isArray(arr)
        ? arr.map(r => ({ cd: String(r.cd || ''), text: String(r.text || '') }))
        : [];
      renderRows();
    }
    function get() {
      syncFromDomToState();
      return cardNotes.map(r => ({ cd: String(r.cd || ''), text: String(r.text || '') }));
    } // 互換
    function getList() { return get(); }         // 互換

    // --- 行操作 ---
    function addRow() {
      if ((cardNotes?.length || 0) >= MAX) {
        alert(`カード解説は最大${MAX}行までです`);
        return;
      }
      cardNotes.push({ cd: '', text: '' });
      renderRows();
    }

    function removeRow(i) {
      cardNotes.splice(i, 1);
      renderRows();
    }

    function moveRow(i, dir) {
      const j = i + dir;
      if (j < 0 || j >= cardNotes.length) return;
      const tmp = cardNotes[i];
      cardNotes[i] = cardNotes[j];
      cardNotes[j] = tmp;
      renderRows();
    }

    // --- 描画 ---
    function renderRows() {
      const root = elWrap();
      if (!root) return;

      root.innerHTML = '';

      cardNotes.forEach((row, i) => {
        const cd = String(row.cd || '');
        const item = document.createElement('div');
        item.className = 'post-card-note';
        item.dataset.index = String(i);
        item.dataset.cd = cd;

        const cardName = cdToName(cd) || 'カードを選択';

        item.innerHTML = `
          <div class="left">
            <div class="thumb">
              <img alt="" src="${cdToImg(cd)}" onerror="this.src='img/00000.webp'">
            </div>
            <div class="actions">
              <button type="button" class="note-move" data-dir="-1" title="上へ">↑</button>
              <button type="button" class="note-move" data-dir="1"  title="下へ">↓</button>
              <button type="button" class="note-remove" title="削除">削除</button>
            </div>
          </div>

          <div class="right">
            <div class="title-row">
              <button type="button" class="pick-btn">${cardName}</button>
            </div>
            <div class="card-note-editor-toolbar">
              <button type="button" class="note-card-ref-btn card-note-card-ref-btn">文中にカードを追加</button>
              <div class="post-char-limit post-card-note-char-limit" aria-live="polite"></div>
            </div>
            <textarea class="note" rows="2" placeholder="このカードの採用理由・使い方など"></textarea>
          </div>
        `;

        // テキスト反映 & 入力で保存
        const ta = item.querySelector('textarea.note');
        ta.value = row.text || '';
        bindLimitStatus_(ta, POST_CARD_NOTE_MAX_LENGTH, 'カード解説', 'post-card-note-char-limit');
        ta.addEventListener('input', () => {
          if (cardNotes[i]) cardNotes[i].text = ta.value;
          updateLimitStatus_(ta, POST_CARD_NOTE_MAX_LENGTH, 'カード解説', 'post-card-note-char-limit');
          syncHidden();
        });
        item.querySelector('.card-note-card-ref-btn')?.addEventListener('click', () => {
          openCardNoteTextRefPicker_(ta);
        });

        // 画像クリックでもピッカー
        item.querySelector('.thumb img')?.addEventListener('click', () => openPickerFor(i));

        root.appendChild(item);
      });

      syncHidden();
    }

    // --- カード選択（候補モーダル） ---
    function showPickerModal(open) {
      const m = elModal();
      if (m) m.style.display = open ? 'block' : 'none';
    }

    function pickCard(cd) {
      if (pickingIndex < 0) return;
      cardNotes[pickingIndex].cd = String(cd);
      renderRows();
      showPickerModal(false);
      pickingIndex = -1;
    }

    function openPickerFor(index) {
      syncHidden();
      pickingIndex = index | 0;

      const list = currentDeckUniqueCds();
      if (!list.length) {
        alert('デッキが空です。先にカードを追加してください。');
        return;
      }

      // 他行で既に選ばれているカードは重複選択を抑制
      const used = new Set(
        cardNotes
          .filter((_, i) => i !== pickingIndex)
          .map(r => String(r.cd))
          .filter(Boolean)
      );

      const grid = elCandidates();
      if (!grid) return;

      grid.innerHTML = '';
      sortByRule(list.slice()).forEach(cd => {
        const wrap = document.createElement('div');
        wrap.className = 'item' + (used.has(cd) ? ' disabled' : '');
        wrap.dataset.cd = cd;

        const img = document.createElement('img');
        ensureImg(img, cd);
        wrap.appendChild(img);

        if (!used.has(cd)) wrap.addEventListener('click', () => pickCard(cd));
        grid.appendChild(wrap);
      });

      showPickerModal(true);
    }

    // --- init：hiddenから読み、空なら1行作って描画 ---
    function init() {
      const wrap = elWrap();
      const hid  = elHidden();
      if (!wrap || !hid) return;

      try {
        const raw = (hid.value || '[]');
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          cardNotes = arr.map(r => ({ cd: String(r.cd || ''), text: String(r.text || '') }));
        }
      } catch (_) {}

      if (!cardNotes.length) cardNotes = [{ cd: '', text: '' }];
      renderRows();

      // クリック委任（追加/削除/上下/ピッカー/閉じる）
      if (!_bound) {
        _bound = true;
        document.addEventListener('click', (e) => {
          if (e.target?.id === 'add-card-note') {
            e.preventDefault();
            addRow();
            return;
          }

          const rowEl = e.target.closest?.('.post-card-note');
          if (rowEl) {
            const idx = rowEl.dataset.index | 0;
            if (e.target.matches('.note-remove')) { removeRow(idx); return; }
            if (e.target.matches('.note-move')) {
              const dir = parseInt(e.target.dataset.dir, 10) || 0;
              moveRow(idx, dir);
              return;
            }
            if (e.target.matches('.pick-btn, .thumb img')) { openPickerFor(idx); return; }
          }

          // モーダル閉じる
          if (
            e.target?.id === 'cardNoteClose' ||
            (e.target?.id === 'cardNoteSelectModal' && e.target === elModal())
          ) {
            showPickerModal(false);
            pickingIndex = -1;
          }
        });
      }
    }

    return { init, replace, get, getList, addRow };
  })();

  // 互換公開（buildDeckPostPayload が CardNotes.getList を見る）
  window.CardNotes = window.CardNotes || CardNotes;

  // page2互換：read/writeCardNotes が呼ばれても壊れないように
  window.readCardNotes = window.readCardNotes || function () {
    try { return window.CardNotes?.getList?.() || []; } catch { return []; }
  };
  window.writeCardNotes = window.writeCardNotes || function (val) {
    try { window.CardNotes?.replace?.(Array.isArray(val) ? val : []); } catch (_) {}
  };

  // =====================================================
  // 2) tags（ユーザータグ） - 整理版
  // 仕様：
  // - #user-tags の .chip.user-chip の dataset.key を正とする
  // - 最大3 / 重複排除 / trim正規化
  // - クリックで削除（page2互換）＋ ×ボタンでも削除（既存互換）
  // - 履歴（localStorage） + onUserTagAddedフック
  // =====================================================
  const UserTags = (() => {
    const MAX_TAGS = 3;
    const USER_TAG_HISTORY_KEY = 'dm_user_tag_history_v1';
    let publicSuggestedTags_ = [];
    let publicSuggestStatus_ = 'idle';
    let publicSuggestQuery_ = null;
    let publicSuggestGeneration_ = 0;
    let publicSuggestTimer_ = null;

    function elBox_() { return document.getElementById('user-tags'); }
    function elInput_() { return document.getElementById('user-tag-input'); }
    function elAddBtn_() { return document.getElementById('user-tag-add'); }
    function elSuggestBtn_() { return document.getElementById('user-tag-suggest'); }
    function elSuggestBox_() { return document.getElementById('user-tag-suggest-box'); }

    function normalize_(s) {
      // page2互換：全角スペース含めて空白を潰す
      return String(s ?? '')
        .replace(/　+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function read() {
      const box = elBox_();
      if (!box) return [];

      const tags = Array.from(box.querySelectorAll('.chip.user-chip'))
        .map(ch => normalize_(ch.dataset?.key || ''))
        .filter(Boolean);

      // 念のため上限 & 重複排除
      return Array.from(new Set(tags)).slice(0, MAX_TAGS);
    }

    function write(arr) {
      const box = elBox_();
      if (!box) return;

      const tags = Array.isArray(arr)
        ? Array.from(new Set(arr.map(normalize_).filter(Boolean))).slice(0, MAX_TAGS)
        : [];

      // 他コードが参照しても壊れないように保持（任意）
      window.PostUserTags = tags;

      box.innerHTML = '';

      for (const t of tags) {
        const chip = document.createElement('span');
        chip.className = 'chip user-chip active';
        chip.dataset.key = t;

        // 表示テキストはテキストノードにして、read() が textContent 互換に依存しないようにする
        chip.appendChild(document.createTextNode(t));

        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'rm';
        rm.textContent = '×';

        const removeThis = () => {
          chip.remove();
          window.PostUserTags = read();
          window.scheduleAutosave?.();
        };

        // 既存互換：×ボタンでも削除（バブリング抑止）
        rm.addEventListener('click', (e) => {
          e.stopPropagation();
          removeThis();
        });

        chip.appendChild(rm);
        box.appendChild(chip);
      }
    }

    // --- 履歴 ---
    function getHistory() {
      try {
        const raw = localStorage.getItem(USER_TAG_HISTORY_KEY) || '[]';
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.map(normalize_).filter(Boolean);
      } catch (_) {}
      return [];
    }

    function pushHistory(tag) {
      const t = normalize_(tag);
      if (!t) return;

      let list = getHistory().filter(x => x !== t);
      list.unshift(t);
      if (list.length > 20) list = list.slice(0, 20);

      try { localStorage.setItem(USER_TAG_HISTORY_KEY, JSON.stringify(list)); } catch (_) {}
    }

    function tagCandidateKey_(tag) {
      return normalize_(tag).normalize('NFKC').replace(/^#+/, '').trim();
    }

    function currentSuggestQuery_() {
      return tagCandidateKey_(elInput_()?.value || '');
    }

    function getSuggestedTags_() {
      // サーバーが許可した候補と使用投稿数だけを表示し、履歴から追加しない。
      if (publicSuggestQuery_ !== currentSuggestQuery_()) return [];
      return publicSuggestedTags_;
    }

    // どこからでも呼べるフック（既存があれば上書きしない）
    function ensureHook_() {
      window.onUserTagAdded = window.onUserTagAdded || function(tag) {
        pushHistory(tag);
      };
    }

    // --- UI（入力→追加） ---
    function bindUI() {
      if (window.__dmUserTagUiBound) return;
      window.__dmUserTagUiBound = true;

      const box = elBox_();
      const input = elInput_();
      const addBtn = elAddBtn_();
      const suggestBtn = elSuggestBtn_();
      const suggestBox = elSuggestBox_();
      if (!box || !input || !addBtn) return;

      ensureHook_();

      function closeSuggest_() {
        if (!suggestBox) return;
        clearTimeout(publicSuggestTimer_);
        publicSuggestGeneration_ += 1;
        suggestBox.dataset.postedLimit = '';
        suggestBox.style.display = 'none';
        suggestBox.replaceChildren();
      }

      function renderSuggest_() {
        if (!suggestBox) return;

        const query = currentSuggestQuery_();
        const selected = new Set(read().map(tagCandidateKey_));
        const postedLimit = Math.max(40, Number(suggestBox.dataset.postedLimit || 40) || 40);
        // 別名での検索結果を落とさないよう、文字列の再絞り込みは行わない。
        const allPostedRows = getSuggestedTags_().filter(item => !selected.has(tagCandidateKey_(item.tag)));
        const postedRows = allPostedRows.slice(0, postedLimit);
        const rows = postedRows;

        suggestBox.replaceChildren();

        const toolbar = document.createElement('div');
        toolbar.className = 'user-tag-suggest-toolbar';
        let statusText = '';
        if (publicSuggestStatus_ === 'idle' || publicSuggestStatus_ === 'loading') {
          statusText = '候補を読み込み中…';
        } else if (publicSuggestStatus_ === 'error') {
          statusText = rows.length
            ? '取得できませんでした。前回の候補を表示しています。'
            : '候補を取得できませんでした。再試行してください。';
        } else if (!rows.length) {
          statusText = query ? '入力に一致する候補がありません' : '追加できる候補がありません';
        } else if (publicSuggestedTags_.length >= 100) {
          statusText = '候補は最大100件です。入力で絞り込めます。';
        }
        let status = null;
        if (statusText) {
          status = document.createElement('div');
          status.className = 'user-tag-suggest-status';
          status.setAttribute('role', 'status');
          status.setAttribute('aria-live', 'polite');
          status.textContent = statusText;
        }

        const refreshBtn = document.createElement('button');
        refreshBtn.type = 'button';
        refreshBtn.className = 'user-tag-suggest-refresh';
        const refreshIcon = document.createElement('img');
        refreshIcon.src = 'img/user-tag-refresh.png';
        refreshIcon.alt = '';
        refreshIcon.setAttribute('aria-hidden', 'true');
        refreshIcon.draggable = false;
        refreshBtn.appendChild(refreshIcon);
        refreshBtn.setAttribute('aria-label', 'タグ候補を再取得');
        refreshBtn.title = 'タグ候補を再取得';
        refreshBtn.disabled = publicSuggestStatus_ === 'loading' || publicSuggestStatus_ === 'idle';
        refreshBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!refreshBtn.disabled) loadPublicSuggest_(true);
        });
        toolbar.appendChild(refreshBtn);
        if (status) toolbar.appendChild(status);
        suggestBox.appendChild(toolbar);
        suggestBox.setAttribute('aria-busy', String(publicSuggestStatus_ === 'loading'));

        if (publicSuggestStatus_ === 'error') {
          const retryBtn = document.createElement('button');
          retryBtn.type = 'button';
          retryBtn.className = 'user-tag-suggest-more';
          retryBtn.textContent = '再試行';
          retryBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            loadPublicSuggest_(true);
          });
          suggestBox.appendChild(retryBtn);
        }

        for (const item of rows) {
          const tag = item.tag;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'user-tag-suggest-item';
          // 通常時だけ最初の候補を右上の更新領域に合わせる。下の候補は幅を戻す。
          if (item === rows[0] && !statusText) btn.classList.add('is-first-candidate');
          btn.dataset.tag = tag;

          const label = document.createElement('span');
          label.className = 'user-tag-suggest-label';
          label.textContent = tag;

          btn.appendChild(label);
          const meta = document.createElement('span');
          meta.className = 'user-tag-suggest-meta';
          meta.textContent = String(item.count);
          meta.title = '使用投稿数';
          btn.appendChild(meta);
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            addTag(tag);
            renderSuggest_();
          });

          suggestBox.appendChild(btn);
        }

        if (allPostedRows.length > postedRows.length) {
          const moreBtn = document.createElement('button');
          moreBtn.type = 'button';
          moreBtn.className = 'user-tag-suggest-more';
          moreBtn.textContent = `さらに表示（残り${allPostedRows.length - postedRows.length}件）`;
          moreBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            suggestBox.dataset.postedLimit = String(postedLimit + 40);
            renderSuggest_();
          });
          suggestBox.appendChild(moreBtn);
        }

        suggestBox.style.display = 'block';
      }

      function loadPublicSuggest_(refresh = false) {
        clearTimeout(publicSuggestTimer_);
        const query = currentSuggestQuery_();
        const generation = ++publicSuggestGeneration_;
        publicSuggestStatus_ = 'loading';
        renderSuggest_();
        // 検索変更・開閉後の古い応答は画面に反映しない。同じ検索の通信はAPI側で共有する。
        return Promise.resolve()
          .then(() => {
            if (typeof window.DeckPostApi?.apiPublicUserTags !== 'function') throw new Error('公開候補APIが読み込まれていません');
            return window.DeckPostApi.apiPublicUserTags({ q: query, refresh });
          })
          .then(result => {
            if (generation !== publicSuggestGeneration_ || query !== currentSuggestQuery_()) return;
            if (!result?.ok || !Array.isArray(result.tags)) throw new Error(result?.error || '公開候補を取得できませんでした');
            publicSuggestedTags_ = result.tags;
            publicSuggestQuery_ = query;
            publicSuggestStatus_ = 'ready';
          })
          .catch(() => {
            if (generation === publicSuggestGeneration_ && query === currentSuggestQuery_()) publicSuggestStatus_ = 'error';
          })
          .finally(() => {
            if (generation === publicSuggestGeneration_ && suggestBox?.style.display === 'block') renderSuggest_();
          });
      }

      function schedulePublicSuggest_() {
        clearTimeout(publicSuggestTimer_);
        publicSuggestGeneration_ += 1;
        publicSuggestStatus_ = 'loading';
        suggestBox.dataset.postedLimit = '40';
        renderSuggest_();
        // 連続入力中は通信せず、検索語が落ち着いてから取得する。
        publicSuggestTimer_ = setTimeout(() => loadPublicSuggest_(), 300);
      }

      function addTag(raw) {
        const v = normalize_(raw != null ? raw : input.value);
        if (!v) return;

        const now = read(); // DOMが正
        if (now.includes(v)) {
          input.value = '';
          if (suggestBox?.style.display === 'block') schedulePublicSuggest_();
          return;
        }

        if (now.length >= MAX_TAGS) {
          alert('ユーザータグは最大3個までです');
          return;
        }

        now.push(v);
        write(now);

        pushHistory(v);
        try { window.onUserTagAdded?.(v); } catch (_) {}
        input.value = '';
        window.scheduleAutosave?.();
        if (suggestBox?.style.display === 'block') schedulePublicSuggest_();
      }

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addTag();
        }
      });

      addBtn.addEventListener('click', () => addTag());

      suggestBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (suggestBox?.style.display === 'block') {
          closeSuggest_();
          return;
        }
        renderSuggest_();
        loadPublicSuggest_();
      });

      input.addEventListener('input', () => {
        if (suggestBox?.style.display === 'block') schedulePublicSuggest_();
      });

      document.addEventListener('click', (e) => {
        if (!suggestBox || suggestBox.style.display !== 'block') return;
        if (suggestBox.contains(e.target) || suggestBtn?.contains(e.target) || input.contains(e.target)) return;
        closeSuggest_();
      });
    }

    return { read, write, bindUI, getHistory, pushHistory };
  })();

  // --- 互換公開（既存呼び出しを壊さない） ---
  function readUserTags() { return UserTags.read(); }
  function writeUserTags(arr) { UserTags.write(arr); }

  // page2互換：候補機能が getUserTagHistory() を直参照する想定
  window.getUserTagHistory = window.getUserTagHistory || function() {
    return UserTags.getHistory();
  };

  // onUserTagAdded が無い環境でも履歴が動くよう保険（既存があれば上書きしない）
  window.onUserTagAdded = window.onUserTagAdded || function(tag) {
    UserTags.pushHistory(tag);
  };

  // initPost() から呼ぶ用（従来の bindUserTagUI_ 互換）
  function bindUserTagUI_() { UserTags.bindUI(); }


  // =====================================================
  // 3) tags（選択タグ） - 整理版（SelectTags module）
  // 仕様：
  // - localStorage に選択状態を保存（dm_post_select_tags_v1）
  // - 候補：基本タグ + デッキ内カテゴリ（五十音） + キャンペーンタグ（先頭） + コラボ（末尾）
  // - 外部連携：deckmaker-campaign.js から read/write できる互換APIを提供
  // =====================================================
  const SelectTags = (() => {
    const KEY = 'dm_post_select_tags_v1';

    const elRoot = () => document.getElementById('select-tags');

    function normalize_(s) {
      return String(s ?? '').replace(/\s+/g, ' ').trim();
    }

    function readSet_() {
      try {
        const arr = JSON.parse(localStorage.getItem(KEY) || '[]');
        if (!Array.isArray(arr)) return new Set();
        return new Set(arr.map(normalize_).filter(Boolean));
      } catch (_) {
        return new Set();
      }
    }

    function writeSet_(setOrArr) {
      const arr = Array.isArray(setOrArr)
        ? setOrArr
        : Array.from(setOrArr || []);
      const cleaned = Array.from(new Set(arr.map(normalize_).filter(Boolean)));
      try { localStorage.setItem(KEY, JSON.stringify(cleaned)); } catch (_) {}
      return new Set(cleaned);
    }

    // デッキ内カテゴリタグ化
    function getDeckCategoryTags_() {
      const d = window.deck || {};
      const map = window.cardMap || window.allCardsMap || {};
      const bad = new Set(['ノーカテゴリ', 'なし', '-', '－', '', null, undefined]);

      const set = new Set();
      for (const [cd, n] of Object.entries(d)) {
        if (!(n | 0)) continue;
        const c = map[cd] || map[window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5,'0')] || null;
        const cat = c?.category;
        const s = normalize_(cat);
        if (!s || bad.has(s)) continue;
        set.add(s);
      }
      return Array.from(set);
    }

    // コラボ判定：cardMap.pack / dataset.pack どちらでも
    function hasCollabInDeck_() {
      const d = window.deck || {};
      const keys = Object.keys(d || {});
      if (!keys.length) return false;

      const map = window.cardMap || window.allCardsMap || {};

      // 1) まず cardMap / allCardsMap の pack を優先
      for (const cd of keys) {
        if (!(d[cd] | 0)) continue;
        const c = map[cd] || map[window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5,'0')] || null;
        const pack = normalize_(c?.pack).toLowerCase();
        if (pack && /コラボ|collab/.test(pack)) return true;
      }

      // 2) フォールバック：一覧DOMの dataset.pack
      for (const cd of keys) {
        if (!(d[cd] | 0)) continue;
        const el = document.querySelector(`.card[data-cd="${CSS.escape(cd)}"]`);
        const pack = normalize_(el?.dataset?.pack).toLowerCase();
        if (pack && /コラボ|collab/.test(pack)) return true;
      }

      return false;
    }

    function hasDeckCardMatching_(predicate) {
      const d = window.deck || {};
      const map = window.cardMap || window.allCardsMap || {};
      for (const [cd, count] of Object.entries(d)) {
        if (!(count | 0)) continue;
        const normalizedCd = window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5, '0');
        const card = map[cd] || map[normalizedCd] || window.getCard?.(normalizedCd) || null;
        if (card && predicate(card)) return true;
      }
      return false;
    }

    function hasBpCardInDeck_() {
      return hasDeckCardMatching_(card => {
        const flag = card.BP_flag ?? card.bp_flag;
        return flag === true || flag === 1 || String(flag).toLowerCase() === 'true';
      });
    }

    function hasFieldCardInDeck_() {
      return hasDeckCardMatching_(card => {
        const field = normalize_(card.field);
        return Boolean(field) && !['フィールド関係なし', 'なし', '-'].includes(field);
      });
    }

    // 候補生成：基本 + カテゴリ（五十音） + campaign（先頭） + collab（末尾）
    function buildCandidates_() {
      const baseCandidates = Array.isArray(window.POST_TAG_CANDIDATES)
        ? window.POST_TAG_CANDIDATES.map(normalize_).filter(Boolean)
        : [];

      const categoryTags = getDeckCategoryTags_()
        .sort((a, b) => (window.getCategoryOrder?.(a) ?? 9999) - (window.getCategoryOrder?.(b) ?? 9999));

      const merged = [];
      const seen = new Set();

      for (const t of baseCandidates) {
        if (!t || seen.has(t)) continue;
        merged.push(t); seen.add(t);
      }
      for (const t of categoryTags) {
        if (!t || seen.has(t)) continue;
        merged.push(t); seen.add(t);
      }

      // campaign tag（先頭）
      const campTag = normalize_(window.__activeCampaignTag || '');
      if (campTag && !seen.has(campTag)) {
        merged.unshift(campTag);
        seen.add(campTag);
      }

      // collab（末尾）
      if (hasCollabInDeck_() && !seen.has('コラボカードあり')) {
        merged.push('コラボカードあり');
      }

      // 条件付きタグは「アグロデッキ」の直後にまとめて表示する
      const conditionalTags = [];
      if (hasFieldCardInDeck_()) conditionalTags.push('フィールドデッキ');
      if (hasBpCardInDeck_()) conditionalTags.push('BPデッキ');
      for (const tag of conditionalTags) {
        const currentIndex = merged.indexOf(tag);
        if (currentIndex >= 0) merged.splice(currentIndex, 1);
      }
      const aggroIndex = merged.indexOf('アグロデッキ');
      merged.splice(aggroIndex >= 0 ? aggroIndex + 1 : merged.length, 0, ...conditionalTags);

      return merged;
    }

    // タグの（五十音改行）ラップ
    function formatLabel_(label) {
      // 重要：XSS対策
      const esc = window.escapeHtml_;
      return esc(String(label)).replace(/（/g, '<br>（');
    }

    function render() {
      const root = elRoot();
      if (!root) return;

      const selected = readSet_();
      const candidates = buildCandidates_();
      let selectedChanged = false;
      for (const conditionalTag of ['フィールドデッキ', 'BPデッキ']) {
        if (selected.has(conditionalTag) && !candidates.includes(conditionalTag)) {
          selected.delete(conditionalTag);
          selectedChanged = true;
        }
      }
      if (selectedChanged) writeSet_(selected);

      // UI再構築
      root.innerHTML = '';

      const hint = document.createElement('div');
      hint.className = 'post-hint';
      hint.textContent = '⇩タップでさらにタグを追加';
      root.appendChild(hint);

      const frag = document.createDocumentFragment();
      for (const label of candidates) {
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.dataset.label = label;
        chip.dataset.tag = label;
        chip.innerHTML = formatLabel_(label);
        if (selected.has(label)) chip.classList.add('active');

        chip.addEventListener('click', () => {
          if (window.handleCampaignTagAttempt_?.(label) === false) return;
          const now = readSet_(); // 常に最新
          const on = chip.classList.toggle('active');
          if (on) now.add(label);
          else now.delete(label);
          writeSet_(now);
          window.scheduleAutosave?.();
        });

        frag.appendChild(chip);
      }
      root.appendChild(frag);

      // 外部から取得するAPI（必要最低限）
      window.getSelectedPostTags = () => Array.from(readSet_());
    }

    function clear() {
      writeSet_([]);
      const root = elRoot();
      if (root) root.querySelectorAll('.chip.active').forEach(ch => ch.classList.remove('active'));
    }

    function setSelected(arr) {
      const set = writeSet_(Array.isArray(arr) ? arr : []);
      // UIがあるなら反映
      const root = elRoot();
      if (root) {
        root.querySelectorAll('.chip').forEach(ch => {
          const label = normalize_(ch.dataset.label || ch.dataset.tag || ch.textContent);
          ch.classList.toggle('active', set.has(label));
        });
      }
    }

    // deckmaker-campaign.js 連携用（命名互換）
    // ✅ deckmaker-campaign.js は Set 前提で .has() を呼ぶので、ここは Set を返す
    function __dmReadSelectedTags() { return readSet_(); }

    // ✅ 書き込みは Array / Set どっちでも受ける
    function __dmWriteSelectedTags(setOrArray) {
      const arr = Array.isArray(setOrArray) ? setOrArray : Array.from(setOrArray || []);
      setSelected(arr);
    }

    // deckmaker-campaign.js より後に読み込まれた場合でも、deckmaker-post.js（SelectTags）を本命にする
    window.__dmReadSelectedTags  = __dmReadSelectedTags;
    window.__dmWriteSelectedTags = __dmWriteSelectedTags;

    return { render, clear, setSelected, getSelected: __dmReadSelectedTags };
  })();

  async function renderPostSelectTags(){
    // 互換：外から呼ばれても動くように
    try { SelectTags.render(); } catch (e) { console.error(e); }
  }

  // =====================================================
  // 4) UI：同意チェック
  // =====================================================
  function bindMinimalAgreeCheck(){
    const agree  = document.getElementById('post-agree');
    const submit = document.getElementById('post-submit');
    const wrap = document.getElementById('post-submit-wrap');
    const form = document.getElementById('deck-post-form');
    if (!agree || !submit) return;

    const sync = () => {
      const ok = !!agree.checked;
      submit.disabled = !!postFlowTransaction_ || !ok;
      submit.classList.toggle('is-disabled', !ok);
      updatePostSubmitGuidance_();
    };

    agree.addEventListener('change', sync);
    form?.addEventListener('input', sync);
    form?.addEventListener('change', sync);
    wrap?.addEventListener('mouseenter', updatePostSubmitGuidance_);
    wrap?.addEventListener('focusin', updatePostSubmitGuidance_);
    wrap?.addEventListener('touchstart', () => {
      updatePostSubmitGuidance_();
      if (submit.disabled) showPostSubmitTooltipOnce_();
    }, { passive: true });
    sync();
  }

  // =====================================================
  // 5) リセット
  // =====================================================
  function resetDeckPostForm(){
    const ok = window.confirm('入力内容を削除します。\n投稿者名とXアカウントは残します。\nよろしいですか？');
    if (!ok) return;
    if (window.backupDeckmakerNow?.() === false) return;
    window.DeckmakerLethalPost?.reset?.();

    window.writeDeckNameInput?.('');

    writePostNote('');

    const notesWrap   = document.getElementById('post-card-notes');
    const notesHidden = document.getElementById('post-card-notes-hidden');
    if (notesWrap)   notesWrap.innerHTML = '';
    if (notesHidden) notesHidden.value = '[]';
    window.writeCardNotes?.([]);

    try { SelectTags.clear(); } catch (_) {}

    const userTagsHidden = document.getElementById('post-user-tags-hidden');
    if (userTagsHidden) userTagsHidden.value = '';
    writeUserTags([]);

    const pastedPreview = document.getElementById('pasted-code-preview');
    const clearBtn      = document.getElementById('btn-clear-code');
    const shareHidden   = document.getElementById('post-share-code');
    const deckCodeHidden = document.getElementById('post-deck-code');
    if (pastedPreview) pastedPreview.textContent = '（未設定）';
    if (clearBtn)      clearBtn.disabled = true;
    if (shareHidden)   shareHidden.value = '';
    if (deckCodeHidden) deckCodeHidden.value = window.exportDeckCode?.() || '';

    const agree = document.getElementById('post-agree');
    if (agree) agree.checked = false;

    const submit = document.getElementById('post-submit');
    if (submit){
      submit.disabled = true;
      submit.classList.add('is-disabled');
    }

    window.refreshPostSummary?.();
    window.scheduleAutosave?.();
    updatePostSubmitGuidance_();
  }

  function formatDraftSavedAt_(value) {
    const d = new Date(value || '');
    if (Number.isNaN(d.getTime())) return 'なし';
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${y}/${m}/${day} ${d.getHours()}:${minutes}`;
  }

  function setupPostDraftMenu_() {
    const wrap = document.querySelector('.post-draft-wrap');
    const toggle = document.getElementById('post-draft-toggle');
    const menu = document.getElementById('post-draft-menu');
    const status = document.getElementById('post-draft-status');
    const saveBtn = document.getElementById('post-draft-save');
    const restoreBtn = document.getElementById('post-draft-restore');
    const historySelect = document.getElementById('post-history-select');
    const historyRestore = document.getElementById('post-history-restore');
    let saveFailureNotified = false;
    let historyRows = [];
    window.addEventListener('deckmaker:save-status', (event) => {
      const message = String(event.detail || '');
      if (message.includes('失敗')) {
        if (!saveFailureNotified) showPostToast(message, 'danger');
        saveFailureNotified = true;
      } else if (message === '自動保存済み') {
        saveFailureNotified = false;
      }
    });
    historyRestore?.addEventListener('click', () => {
      const row = historyRows[Number(historySelect?.value)];
      if (!row) return;
      if (!window.confirm('選択した履歴を復元します。現在の内容も履歴に退避します。よろしいですか？')) return;
      if (window.restoreDeckmakerHistory?.(row)) {
        window.refreshPostSummary?.();
        setOpen_(false);
      }
    });
    if (!wrap || !toggle || !menu) return;

    function getDraft_() {
      try { return window.readDeckmakerPostDraft?.() || null; } catch (_) { return null; }
    }

    function canRestoreDraft_(draft) {
      if (!draft) return false;
      if (typeof window.canRestoreDeckmakerData === 'function') return window.canRestoreDeckmakerData(draft);
      return !!(
        (draft.cardCounts && typeof draft.cardCounts === 'object') ||
        (draft.cards && typeof draft.cards === 'object' && !Array.isArray(draft.cards))
      );
    }

    function refreshStatus_() {
      const draft = getDraft_();
      const savedAt = draft?.savedAt || draft?.date || '';
      const hasDraft = canRestoreDraft_(draft);
      if (status) status.textContent = hasDraft
        ? `${formatDraftSavedAt_(savedAt)}　解説${String(draft.note || '').length}文字`
        : '保存された下書きはありません';
      if (restoreBtn) restoreBtn.disabled = !hasDraft;
      historyRows = window.readDeckmakerHistory?.() || [];
      if (historySelect) {
        historySelect.replaceChildren();
        if (!historyRows.length) {
          const option = document.createElement('option');
          option.textContent = '履歴はまだありません';
          historySelect.appendChild(option);
        }
        historyRows.forEach((row, index) => {
          const option = document.createElement('option');
          option.value = String(index);
          option.textContent = `${formatDraftSavedAt_(row.savedAt)} 解説${String(row.note || '').length}文字`;
          historySelect.appendChild(option);
        });
        historySelect.disabled = !historyRows.length;
      }
      if (historyRestore) historyRestore.disabled = !historyRows.length;
    }

    function setOpen_(open) {
      menu.hidden = !open;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      menu.classList.toggle('is-floating', open);
      if (open) {
        refreshStatus_();
        positionDraftMenu_();
      } else {
        menu.style.left = '';
        menu.style.top = '';
      }
    }

    function positionDraftMenu_() {
      if (menu.hidden) return;
      const rect = toggle.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const margin = 12;
      const width = menuRect.width || 190;
      const height = menuRect.height || 0;
      const left = Math.min(
        Math.max(margin, rect.right - width),
        Math.max(margin, window.innerWidth - width - margin)
      );
      const bottomTop = rect.bottom + margin;
      const topTop = rect.top - height - margin;
      const fitsBelow = bottomTop + height <= window.innerHeight - margin;
      const top = fitsBelow ? bottomTop : Math.max(margin, topTop);
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
    }

    toggle.addEventListener('click', (e) => {
      e.preventDefault();
      setOpen_(menu.hidden);
    });

    saveBtn?.addEventListener('click', () => {
      try {
        window.saveDeckmakerPostDraft?.();
        refreshStatus_();
        alert('下書きを保存しました。');
      } catch (_) {
        alert('下書き保存に失敗しました。');
      }
    });

    restoreBtn?.addEventListener('click', () => {
      const draft = getDraft_();
      if (!canRestoreDraft_(draft)) {
        refreshStatus_();
        alert('保存された下書きがありません。');
        return;
      }
      const ok = window.confirm('保存された下書きを復元します。\n現在のデッキリストと投稿内容は上書きされます。\nよろしいですか？');
      if (!ok) return;
      const restored = window.restoreDeckmakerPostDraft?.();
      if (!restored) {
        refreshStatus_();
        alert('下書きデータを復元できませんでした。もう一度保存し直してください。');
        return;
      }
      window.refreshPostSummary?.();
      refreshStatus_();
      setOpen_(false);
    });

    document.addEventListener('click', (e) => {
      if (menu.hidden || wrap.contains(e.target)) return;
      setOpen_(false);
    });

    window.addEventListener('resize', positionDraftMenu_);
    window.addEventListener('scroll', (event) => {
      if (event.target instanceof Node && menu.contains(event.target)) return;
      setOpen_(false);
    }, true);
    menu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      setOpen_(false);
      toggle.focus();
    });

    refreshStatus_();
  }

  // =====================================================
  // 6) 成功チェック
  // =====================================================
  function showSuccessCheck(){
    const el = document.getElementById('success-check');
    if (!el) return;

    el.style.display = 'flex';
    el.style.animation = 'popin 0.25s ease forwards';
    setTimeout(() => { el.style.animation = 'fadeout 0.5s ease forwards'; }, 1800);
    setTimeout(() => { el.style.display = 'none'; }, 2400);
  }

  // =====================================================
  // 7) 投稿トースト表示
  // =====================================================
  function escapeToastHtml_(value) {
    if (typeof window.escapeHtml_ === 'function') return window.escapeHtml_(value);
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // コピーと詳細表示は許可済みのコード・固定説明・HTTP番号だけに限定する。
  const POST_ERROR_EXPLANATIONS = Object.freeze({
    dup_post: '同じ内容の二重送信を防ぐため、投稿を受け付けませんでした。',
    too_many_posts: '短時間の連続投稿を制限しています。少し時間をおいて再度お試しください。',
    campaign_daily_limit: 'キャンペーンの本日の投稿上限に達しました。',
    same_deck_exists: '同じデッキの既存投稿が見つかりました。',
    INVALID_JSON: '投稿サーバーから正常な応答を受け取れませんでした。',
    UPDATE_FAILED: '既存投稿の更新を完了できませんでした。',
    NETWORK_ERROR: '投稿サーバーとの通信に失敗しました。通信状況を確認してください。',
    POST_FAILED: '投稿を完了できませんでした。入力内容を確認し、再度お試しください。',
  });

  function normalizePostErrorDetails_(details = {}) {
    const rawCode = String(details?.code || details?.error || details?.name || '');
    const code = Object.prototype.hasOwnProperty.call(POST_ERROR_EXPLANATIONS, rawCode)
      ? rawCode : (rawCode === 'TypeError' ? 'NETWORK_ERROR' : 'POST_FAILED');
    const rawStatus = details?.status;
    const status = /^\d{3}$/.test(String(rawStatus)) && Number(rawStatus) >= 100 && Number(rawStatus) <= 599
      ? Number(rawStatus) : '';
    return { code, reason: POST_ERROR_EXPLANATIONS[code], status, statusText: '' };
  }

  function buildPostErrorCopyText_(details){
    const d = normalizePostErrorDetails_(details);
    return ['デッキ投稿エラー', 'エラーコード: ' + d.code, '説明: ' + d.reason,
      ...(d.status ? ['HTTP: ' + d.status] : [])].join('\n');
  }

  function renderPostErrorDetailsHtml_(details) {
    const d = normalizePostErrorDetails_(details);
    const rows = [];

    if (d.code) rows.push(['エラーコード', d.code]);
    if (d.status) {
      const statusText = d.statusText ? ` ${d.statusText}` : '';
      rows.push(['HTTP', `${d.status}${statusText}`]);
    }
    if (d.reason) rows.push(['失敗原因', d.reason]);

    if (!rows.length) return '';

    return `
      <dl class="post-toast-details">
        ${rows.map(([label, value]) => `
          <div class="post-toast-detail-row">
            <dt>${escapeToastHtml_(label)}</dt>
            <dd>${escapeToastHtml_(value)}</dd>
          </div>
        `).join('')}
      </dl>
    `;
  }

  function renderPersistToastHtml_(message, details = null){
    const safe = escapeToastHtml_(message ?? '');
    const detailsHtml = renderPostErrorDetailsHtml_(details);

    return `
      <div class="post-toast-main">${safe}</div>
      ${detailsHtml}
      <div class="post-toast-hint">
        エラーが続く場合は、エラー情報をコピーしてお知らせください。スクリーンショットでも確認できます。
      </div>
      <div class="post-toast-actions">
        <button id="toast-copy-btn" type="button">エラー情報をコピー</button>
        <button id="toast-close-btn" type="button">閉じる</button>
      </div>
      <div class="post-toast-copy-status" role="status" aria-live="polite"></div>
      <div class="post-toast-copy-fallback" hidden>
        <label for="toast-copy-text">コピー用のエラー情報</label>
        <textarea id="toast-copy-text" readonly rows="5" spellcheck="false"></textarea>
      </div>
    `;
  }

  function showPostToast(message, type = 'success', persist = false, details = null) {
    const box = document.getElementById('post-toast');
    if (!box) return;

    clearTimeout(window._postToastTimer);
    if (type === 'danger' || (persist && type === 'info')) type = 'error';
    if (persist) box.innerHTML = renderPersistToastHtml_(message, details);
    else box.textContent = String(message ?? '');

    box.className = 'post-toast ' + type;
    box.style.display = 'block';

    if (persist) {
      const copyText = buildPostErrorCopyText_(details);
      const copyBtn = box.querySelector('#toast-copy-btn');
      const copyStatus = box.querySelector('.post-toast-copy-status');
      const fallback = box.querySelector('.post-toast-copy-fallback');
      const copyField = box.querySelector('#toast-copy-text');
      if (copyField) copyField.value = copyText;
      copyBtn?.addEventListener('click', async () => {
        if (copyBtn.disabled) return;
        copyBtn.disabled = true;
        try {
          if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
          await navigator.clipboard.writeText(copyText);
          if (!box.contains(copyBtn)) return;
          copyStatus.textContent = 'エラー情報をコピーしました。';
          fallback.hidden = true;
        } catch (_) {
          if (!box.contains(copyBtn)) return;
          fallback.hidden = false;
          copyStatus.textContent = '自動コピーできませんでした。下の選択済みの情報をコピーしてください。';
          copyField.focus({ preventScroll: true });
          copyField.select();
          copyField.scrollIntoView({ block: 'nearest' });
        } finally {
          copyBtn.disabled = false;
        }
      });
      document.getElementById('toast-close-btn')?.addEventListener('click', () => {
        box.style.display = 'none';
        box.innerHTML = '';
      });
      return;
    }

    clearTimeout(window._postToastTimer);
    window._postToastTimer = setTimeout(() => { box.style.display = 'none'; }, 3500);
  }

  function getPostDeckCount_(){
    if (typeof window.getDeckCount === 'function') return window.getDeckCount() | 0;
    const d = window.deck || {};
    return Object.values(d).reduce((a, v) => a + (v | 0), 0);
  }

  function getPostFieldLabel_(el){
    const id = el?.id || '';
    const map = {
      'post-deck-name': 'デッキ名',
      'post-note': 'デッキ解説',
      'auth-display-name': '投稿者名',
      'post-rep-validator': 'メインカード',
      'post-cardnote-validator': 'カード解説',
      'post-agree': '投稿同意',
    };
    if (map[id]) return map[id];

    const row = el?.closest?.('.info-row');
    const labelText = row?.querySelector?.('.info-label')?.textContent?.replace(/\s+/g, ' ').trim();
    if (labelText) return labelText;

    return el?.getAttribute?.('aria-label') || el?.name || '入力項目';
  }

  function getPostInvalidControls_(form){
    if (!form) return [];
    return Array.from(form.querySelectorAll('input, textarea, select'))
      .filter(el => !el.disabled && typeof el.checkValidity === 'function' && !el.checkValidity())
      .map(el => ({
        el,
        label: getPostFieldLabel_(el),
        message: el.validationMessage || '入力してください',
      }));
  }

  function getPostSubmitGuidanceItems_(){
    const items = [];
    const deckName = document.getElementById('post-deck-name')?.value?.trim() || '';
    const note = document.getElementById('post-note')?.value?.trim() || '';
    const posterName = document.getElementById('auth-display-name')?.value?.trim() || '';
    const deckCount = getPostDeckCount_();

    if (!document.getElementById('post-agree')?.checked) items.push('投稿同意にチェック');
    if (!deckName) items.push('デッキ名を入力');
    if (deckCount < 30 || deckCount > 40) items.push(`デッキ枚数を30〜40枚に調整（現在${deckCount}枚）`);
    if (!window.representativeCd) items.push('メインカードを選択');
    if (!note) items.push('デッキ解説を入力');
    if (hasDeckNoteLimitIssue_()) items.push(`デッキ解説を${POST_DECK_NOTE_MAX_LENGTH}字以内に調整`);
    if (!posterName) items.push('投稿者名を入力');
    if (hasIncompleteCardNotes_()) items.push('カード解説の未入力行を確認');
    if (getOverLimitCardNoteTextarea_()) items.push(`カード解説を各${POST_CARD_NOTE_MAX_LENGTH}字以内に調整`);

    return items;
  }

  function hasIncompleteCardNotes_(){
    const list = window.CardNotes?.getList?.() || [];
    return list.some(r => {
      const cd = String(r.cd || '').trim();
      const text = String(r.text || '').trim();

      if (!cd && !text) return false;
      return !!(cd && !text);
    });
  }

  function clearPostAuxiliaryValidity_(){
    document.getElementById('post-rep-validator')?.setCustomValidity?.('');
    document.getElementById('post-cardnote-validator')?.setCustomValidity?.('');
  }

  function hasPostPreValidationIssue_(){
    clearPostAuxiliaryValidity_();
    const form = document.getElementById('deck-post-form');
    if (form && !form.checkValidity()) return true;
    if ((window.validateDeckBeforePost?.() || []).length) return true;
    if (!window.representativeCd) return true;
    if (hasIncompleteCardNotes_()) return true;
    if (hasDeckNoteLimitIssue_()) return true;
    if (getOverLimitCardNoteTextarea_()) return true;
    return false;
  }

  function updatePostSubmitGuidance_(){
    const wrap = document.getElementById('post-submit-wrap');
    const tip = document.getElementById('post-submit-tooltip');
    const btn = document.getElementById('post-submit');
    if (!wrap) return;

    const items = getPostSubmitGuidanceItems_();
    const message = items.length
      ? `投稿前に確認してください。\n・${items.slice(0, 5).join('\n・')}`
      : '入力内容を確認して投稿できます。';

    wrap.dataset.tooltip = message;
    if (tip) tip.textContent = message;
    if (btn) btn.setAttribute('aria-label', message.replace(/\n/g, ' '));
  }

  function showPostSubmitTooltipOnce_(){
    const wrap = document.getElementById('post-submit-wrap');
    if (!wrap) return;
    wrap.classList.add('is-tooltip-show');
    clearTimeout(wrap.__postTooltipTimer);
    wrap.__postTooltipTimer = setTimeout(() => {
      wrap.classList.remove('is-tooltip-show');
    }, 2600);
  }

  function scrollToPostField_(el){
    if (!el) return;
    const target = el.closest?.('.info-row') || el;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    try {
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    } catch (_) {
      target.scrollIntoView();
    }

    if (typeof el.focus === 'function' && el.getAttribute('aria-hidden') !== 'true') {
      setTimeout(() => el.focus({ preventScroll: true }), reduce ? 0 : 280);
    }
  }

  function showPostValidationNotice_(items){
    const list = (items || []).map(item => {
      if (typeof item === 'string') return item;
      const label = item?.label || getPostFieldLabel_(item?.el);
      return `${label}: ${item?.message || '入力してください'}`;
    });
    const message = list.length
      ? `投稿前に入力内容を確認してください。\n${list.map(v => `・${v}`).join('\n')}`
      : '投稿前に入力内容を確認してください。';
    showPostToast(message, 'danger');
  }

  // =====================================================
  // 8) 同一デッキ投稿の更新確認モーダル
  // =====================================================
  function ensureSameDeckUpdateModal_(){
    if (document.getElementById('sameDeckUpdateModal')) return;

    const wrap = document.createElement('div');
    wrap.id = 'sameDeckUpdateModal';
    wrap.className = 'modal';
    wrap.style.display = 'none';
    wrap.innerHTML = `
      <div class="modal-content deck-post-result-dialog" role="dialog" aria-modal="true" aria-labelledby="sameDeckUpdateTitle">
        <button type="button" class="modal-close-x" data-same-deck-close aria-label="閉じる">×</button>
        <div class="deck-post-result-header" id="sameDeckUpdateTitle">同じデッキリストの投稿があります</div>
        <div class="deck-post-result-body">
          <div class="deck-post-result-text">
            <div class="deck-post-result-row">
              <span class="deck-post-result-label">既存投稿</span>
              <span id="same-deck-existing-title" class="deck-post-result-deck-name">（投稿タイトル）</span>
            </div>
            <p class="deck-post-result-desc">
              新しい投稿は作らず、既存投稿を今の入力内容で更新できます。
            </p>
          </div>
        </div>
        <div class="deck-post-result-buttons">
          <button type="button" class="btn ghost" data-same-deck-close>閉じる</button>
          <button type="button" class="btn primary" data-same-deck-update>今の内容で既存投稿を更新</button>
        </div>
      </div>
    `;

    document.body.appendChild(wrap);
  }

  function confirmSameDeckUpdate_(info = {}){
    ensureSameDeckUpdateModal_();

    const modal = document.getElementById('sameDeckUpdateModal');
    const titleEl = document.getElementById('same-deck-existing-title');
    if (!modal) return Promise.resolve(false);

    if (titleEl) titleEl.textContent = String(info.existingTitle || '（投稿タイトル）');
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';

    return new Promise((resolve) => {
      const updateBtn = modal.querySelector('[data-same-deck-update]');
      const closeBtns = modal.querySelectorAll('[data-same-deck-close]');

      const cleanup = (value) => {
        updateBtn?.removeEventListener('click', onUpdate);
        closeBtns.forEach((btn) => btn.removeEventListener('click', onClose));
        modal.removeEventListener('click', onBackdrop);
        modal.style.display = 'none';
        document.body.style.overflow = '';
        resolve(value);
      };

      const onUpdate = () => cleanup(true);
      const onClose = () => cleanup(false);
      const onBackdrop = (e) => {
        if (e.target === modal) cleanup(false);
      };

      updateBtn?.addEventListener('click', onUpdate);
      closeBtns.forEach((btn) => btn.addEventListener('click', onClose));
      modal.addEventListener('click', onBackdrop);
    });
  }

  // =====================================================
  // 9) 投稿成功モーダル（deckmaker-post.jsで完結）
  // =====================================================
  let _lastPostedId = '';

  // 投稿用入力だけを消す。デッキ本体・名前・代表カード・投稿者情報は維持する。
  function resetPostedInputs_(){
    if (window.persistDeckmakerPostReset?.() !== true) {
      showPostToast('保存に失敗したためリセットを中止しました。入力内容は残っています。', 'error', true);
      return false;
    }
    writePostNote('');
    window.writeCardNotes?.([]);
    SelectTags.clear();
    SelectTags.render();
    writeUserTags([]);
    const userInput = document.getElementById('user-tag-input');
    if (userInput) userInput.value = '';
    const userHidden = document.getElementById('post-user-tags-hidden');
    if (userHidden) userHidden.value = '';
    window.DeckmakerLethalPost?.reset?.();
    window.DeckmakerLethalPost?.close?.();
    window.resetLethalPlannerComposer?.();
    window.writePastedDeckCode?.('');
    const code = document.getElementById('post-deck-code');
    if (code) code.value = window.exportDeckCode?.() || '';
    const agree = document.getElementById('post-agree');
    if (agree) agree.checked = false;
    const submit = document.getElementById('post-submit');
    if (submit){ submit.disabled = true; submit.classList.add('is-disabled'); }
    document.getElementById('post-note')?.dispatchEvent(new Event('input', { bubbles: true }));
    userInput?.dispatchEvent(new Event('input', { bubbles: true }));
    window.refreshPostSummary?.();
    window.scheduleAutosave?.();
    updatePostSubmitGuidance_();
    return true;
  }

  function confirmPostedInputs_({ signal, isCurrent }){
    if (signal.aborted || !isCurrent()) return Promise.resolve(false);
    const result = document.getElementById('deck-post-result-modal');
    const previousInert = result?.inert;
    const previousFocus = document.activeElement;
    const choice = document.createElement('div');
    choice.className = 'modal deck-post-input-choice-modal';
    choice.style.display = 'flex';
    choice.innerHTML = `
      <div class="modal-content deck-post-input-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="post-input-choice-title">
        <button type="button" class="modal-close-x" data-input-choice="cancel" aria-label="投稿完了画面に戻る">×</button>
        <h3 id="post-input-choice-title">今の入力内容をどうしますか？</h3>
        <p>デッキ本体・デッキ名・代表カードは残ります。</p>
        <p>リセットすると、デッキ解説・カード解説・選択／手入力タグ・登録リーサル・貼り付けた共有コード・投稿同意を消します。</p>
        <p>投稿者名・X・ゲーム内ID、保存デッキ・手動下書き・履歴は残ります。デッキから算出するタグとコードは維持します。</p>
        <div class="deck-post-input-choice-actions">
          <button type="button" data-input-choice="keep" class="btn primary">入力内容を残す</button>
          <button type="button" data-input-choice="reset" class="btn ghost">投稿用入力をリセット</button>
          <button type="button" data-input-choice="cancel" class="btn ghost">投稿完了画面に戻る</button>
        </div>
      </div>`;
    const dialog = choice.querySelector('[role="dialog"]');
    dialog.tabIndex = -1;
    if (result) result.inert = true;
    document.body.appendChild(choice);
    return new Promise(resolve => {
      let finished = false;
      const finish = action => {
        if (finished) return;
        finished = true;
        signal.removeEventListener('abort', abort);
        document.removeEventListener('keydown', keydown, true);
        choice.remove();
        if (result) result.inert = previousInert;
        if (!isCurrent()) { resolve(false); return; }
        if (action === 'reset' && !resetPostedInputs_()) {
          previousFocus?.focus?.({ preventScroll: true }); resolve(false); return;
        }
        if (action === 'keep') window.saveAutosaveNow?.(true);
        if (action === 'cancel') previousFocus?.focus?.({ preventScroll: true });
        resolve(action === 'keep' || action === 'reset');
      };
      const abort = () => finish('cancel');
      const keydown = event => {
        if (event.key === 'Escape'){ event.preventDefault(); event.stopImmediatePropagation(); finish('cancel'); }
        if (event.key === 'Tab') {
          const buttons = Array.from(choice.querySelectorAll('button'));
          const next = event.shiftKey ? buttons[buttons.length - 1] : buttons[0];
          if (document.activeElement === dialog || !choice.contains(document.activeElement) || (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) || (event.shiftKey && document.activeElement === buttons[0])) {
            event.preventDefault(); next.focus();
          }
        }
      };
      signal.addEventListener('abort', abort, { once: true });
      document.addEventListener('keydown', keydown, true);
      choice.addEventListener('click', event => {
        const button = event.target.closest('[data-input-choice]');
        if (button) finish(button.dataset.inputChoice);
        else if (event.target === choice) finish('cancel');
      });
      dialog.focus({ preventScroll: true });
    });
  }

  function openPostSuccessModal(opts = {}) {
    _lastPostedId = String(opts.postId || '');
    window.DeckPostResultModal?.openPostSuccess?.({ ...opts, onRequestClose: confirmPostedInputs_ });
  }

  function openPostUpdateSuccessModal(opts = {}){
    window.DeckPostResultModal?.openPostUpdateSuccess?.({ ...opts, onRequestClose: confirmPostedInputs_ });
  }

  function initPostUpdateSuccessModal_(){
    window.DeckPostResultModal?.ensure?.();
  }

  window.openPostUpdateSuccessModal = window.openPostUpdateSuccessModal || openPostUpdateSuccessModal;

  function initPostSuccessModal() {
    window.DeckPostResultModal?.ensure?.();
  }

  (function bootPostSuccessModal(){
    const init = () => {
      initPostSuccessModal();
      initPostUpdateSuccessModal_();
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  })();

  // =====================================================
  // 追記：投稿成功モーダル内：画像プレビュー（任意の共通関数がある場合のみ）
  // =====================================================
  async function updatePostSuccessPreview(opts = {}){
    const container =
      document.getElementById('deck-post-result-preview') ||
      document.getElementById('post-success-preview');
    if (!container) return;
    container.innerHTML = '';

    // デッキが空の場合は何もしない
    const deckObj = window.deck || {};
    const total = Object.values(deckObj).reduce((a,b)=> a + (b|0), 0);
    if (!total) return;

    // common-page24.js 側で公開されている想定（無ければ何もしない）
    //後々要チェックしてほしい
    if (typeof window.buildShareNodeForPreview       !== 'function' ||
        typeof window.buildDeckSummaryDataForPreview !== 'function' ||
        typeof window.getCanvasSpecForPreview        !== 'function') {
      return;
    }

    const data   = window.buildDeckSummaryDataForPreview();
    const aspect = '3:4';
    const kinds  = data.uniqueList ? data.uniqueList.length : 0;
    const spec   = window.getCanvasSpecForPreview(aspect, kinds);
    spec.cols = 5;

    try{
      const node = await window.buildShareNodeForPreview(data, spec);
      if (opts.isCurrent && !opts.isCurrent()) return;

      node.style.position = 'relative';
      node.style.left = '0';
      node.style.top  = '0';

      const containerWidth = container.clientWidth || spec.width;
      let scale = containerWidth / spec.width;
      if (scale > 1) scale = 1;

      container.style.width  = `${spec.width  * scale}px`;
      container.style.height = `${spec.height * scale}px`;
      container.style.overflow = 'hidden';

      node.style.width  = `${spec.width}px`;
      node.style.height = `${spec.height}px`;
      node.style.transformOrigin = 'top left';
      node.style.transform = `scale(${scale})`;

      container.appendChild(node);

    }catch(err){
      console.error('updatePostSuccessPreview error:', err);
    }
  }

  window.updatePostSuccessPreview = window.updatePostSuccessPreview || updatePostSuccessPreview;

  // デバッグ：投稿なしで成功モーダル確認
  window.debugShowPostSuccessModal = window.debugShowPostSuccessModal || async function(deckName){
    let campaign = null;
    try { campaign = await (window.fetchActiveCampaign?.() || Promise.resolve(null)); }
    catch(_){ campaign = null; }

    window.openPostSuccessModal?.({
      deckName: (deckName || (window.readDeckNameInput?.() || '').trim() || 'テスト用デッキ'),
      campaign,
    });
  };

  // =====================================================
  // 9) デッキ特徴量（コスト/タイプ/タイプ別パワー）を投稿用にまとめる
  // - 32本ヒスト：0..30 + 31+
  // =====================================================
  function buildDeckFeaturesForPost() {
    const deckObj = window.deck || {};
    const entries = Object.entries(deckObj).filter(([, n]) => (n | 0) > 0);

    const HLEN = 32, LIM = 31;
    const hCost = new Array(HLEN).fill(0);

    const byType = { Chg: [], Atk: [], Blk: [] };
    const typeMix = { Chg: 0, Atk: 0, Blk: 0 };

    const getCardLocal = (cd) => {
      const cd5 = window.normCd5 ? window.normCd5(cd) : String(cd ?? '').padStart(5, '0').slice(0, 5);
      return window.cardMap?.[cd5] || window.cardMap?.[String(cd)] || null;
    };

    for (const [cd, nRaw] of entries) {
      const cnt = nRaw | 0;
      const c = getCardLocal(cd) || {};
      const costN = Number(c.cost) || 0;
      const powerN = Number(c.power) || 0;

      const costBin = Math.max(0, Math.min(LIM, costN));
      hCost[costBin] += cnt;

      const typeKey =
        (c.type === 'チャージャー') ? 'Chg' :
        (c.type === 'アタッカー')  ? 'Atk' :
        (c.type === 'ブロッカー')  ? 'Blk' : null;

      if (typeKey) {
        typeMix[typeKey] += cnt;
        for (let i = 0; i < cnt; i++) byType[typeKey].push(powerN);
      }
    }

    function hist32(arr) {
      const h = new Array(HLEN).fill(0);
      arr.forEach(v => {
        const p = Math.max(0, Math.min(LIM, Number(v) || 0));
        h[p] += 1;
      });
      return h;
    }

    const typePower = {
      Chg: { hist: hist32(byType.Chg), sum: byType.Chg.reduce((a, b) => a + b, 0), n: byType.Chg.length },
      Atk: { hist: hist32(byType.Atk), sum: byType.Atk.reduce((a, b) => a + b, 0), n: byType.Atk.length },
      Blk: { hist: hist32(byType.Blk), sum: byType.Blk.reduce((a, b) => a + b, 0), n: byType.Blk.length },
    };
    ['Chg', 'Atk', 'Blk'].forEach(k => {
      const o = typePower[k];
      o.avg = o.n ? (o.sum / o.n) : 0;
    });

    return {
      costHistJSON: JSON.stringify(hCost),
      costHistV: 1,
      typeMixJSON: JSON.stringify([typeMix.Chg, typeMix.Atk, typeMix.Blk]),
      typePowerHistJSON: JSON.stringify(typePower),
      typePowerHistV: 1
    };
  }

  // =====================================================
  // 10) 投稿ペイロード（フォーム値）構築
  // =====================================================
  function buildDeckPostPayload() {
    const infoNameEl = document.getElementById('info-deck-name');
    const postNameEl = document.getElementById('post-deck-name');

    const title =
      postNameEl?.value?.trim() ||
      infoNameEl?.value?.trim() ||
      '';
    const comment = document.getElementById('post-note')?.value.trim() || '';
    const code =
      document.getElementById('post-deck-code')?.value?.trim() ||
      window.exportDeckCode?.() ||
      '';
    const races   =
      document.getElementById('post-races-hidden')?.value ||
      (typeof window.getMainRacesInDeck === 'function' ? window.getMainRacesInDeck().join(',') : '');
    const mainRace = typeof window.getMainRace === 'function' ? window.getMainRace() : '';
    const raceKey = typeof window.buildRaceKey === 'function' ? window.buildRaceKey() : '';
    const g = typeof window.getRaceCode === 'function' ? window.getRaceCode() : 1;
    const repImg  = document.getElementById('post-rep-img')?.value || '';
    const shareCode = document.getElementById('post-share-code')?.value.trim() || '';

    console.log('[post payload check]', {
      title,
      code,
      races,
      raceKey,
      g,
      shareCode
    });

    // 投稿者名
    let posterInp = '';
    try {
      const el = document.getElementById('auth-display-name');
      if (el) {
        posterInp = (typeof window.validatePosterNameOrThrow_ === 'function')
          ? window.validatePosterNameOrThrow_(el.value)
          : (el.value || '').trim();
        el.value = posterInp;
      }
    } catch (e) {
      throw e; // submit側でtoast
    }

    // X（正規化）
    let posterXIn = '';
    try {
      posterXIn = normalizeXInput_();
    } catch (_) {}

    // カード解説
    let cardNotes = [];
    try {
      if (window.CardNotes && typeof window.CardNotes.getList === 'function') {
        cardNotes = window.CardNotes.getList();
      } else {
        const hidden = document.getElementById('post-card-notes-hidden');
        if (hidden && hidden.value) {
          const arr = JSON.parse(hidden.value);
          if (Array.isArray(arr)) {
            cardNotes = arr.map(r => ({ cd: String(r.cd || ''), text: String(r.text || '') }));
          }
        }
      }
    } catch (_) { cardNotes = []; }

    // auth情報（あれば）
    const A = window.Auth || {};
    const token = A.token || '';
    const user  = A.user || null;

    // 公開名とXは入力欄の内容だけを使い、アカウント情報で再補完しない。
    const posterName = posterInp;
    const posterX    = posterXIn;
    const username   = user?.username || '';

    // 枚数
    const count = (() => {
      try {
        if (typeof window.getDeckCount === 'function') return window.getDeckCount() | 0;
        const d = window.deck || {};
        return Object.values(d).reduce((a, n) => a + (n | 0), 0);
      } catch(_) { return 0; }
    })();

    // タグ（page2互換）
    const autoTags = Array.from(document.querySelectorAll('#auto-tags .chip[data-auto="true"]'))
      .map(el => el.textContent.trim()).filter(Boolean);

    const selectTags = Array.from(document.querySelectorAll('#select-tags .chip.active'))
      .map(el => (el.dataset.label || el.dataset.tag || el.textContent || '').trim())
      .filter(Boolean);

    const userTags = (() => {
      try {
        const tags = readUserTags();
        return Array.isArray(tags) ? tags.slice(0, 3) : [];
      } catch (_) { return []; }
    })();
    const gameUserId = (() => {
      try {
        return String(window.CampaignUI?.readCampaignGameUserId_?.() || '').trim();
      } catch (_) {
        return '';
      }
    })();

    return {
      title, comment, code, count, races, raceKey, mainRace, g, repImg,
      cardNotes,
      lethalPlans: window.DeckmakerLethalPost?.getValid?.() || [],
      shareCode,
      ua: navigator.userAgent,
      autoTags,
      selectTags,
      userTags,
      gameUserId,
      token,
      poster: { name: posterName, x: posterX, username },
    };
  }

  // =====================================================
  // 11) deckmaker-post.js 単体で submit を完結させる（キャンペーン込み）
  //  ※ CampaignUI があればそちらのモーダルを優先
  // =====================================================
  async function handlePostSubmit_(e){
    e?.preventDefault();
    const transaction = beginPostFlow_();
    if (!transaction) return false;
    try {
      if (window.DeckmakerLethalPost?.hasInvalid?.()) {
        alert('登録済みリーサルプランに、現在のデッキでは成立しない組み合わせがあります。再登録または削除してください。');
        return false;
      }
      const submit = (event, opts) => submitDeckPost(event, opts, transaction);
      if (window.CampaignUI && typeof window.CampaignUI.onClickPostButton === 'function'){
        if (hasPostPreValidationIssue_()) return await submit(e, { joinCampaign: false, campaign: null });
        await window.CampaignUI.onClickPostButton({ submit });
        return false;
      }
      return await submit(e, { joinCampaign: false, campaign: null });
    } catch (err) {
      console.error(err);
      showPostToast('投稿の確認に失敗しました。再度お試しください。', 'error', true);
      return false;
    } finally {
      endPostFlow_(transaction);
    }
  }

  // =====================================================
  // 12) submit 本体
  // =====================================================
  async function submitDeckPost(e, opts = {}, transaction = null){
    e?.preventDefault();

    if (isPostingDeck || (postFlowTransaction_ && transaction !== postFlowTransaction_)){
      showPostToast('投稿処理中です。完了までお待ちください。', 'info');
      return false;
    }
    transaction = transaction || beginPostFlow_();
    isPostingDeck = true;
    const btn = document.getElementById('post-submit');
    const resetPostButton_ = () => endPostFlow_(transaction);
    try {
    const form = document.getElementById('deck-post-form');
    clearPostAuxiliaryValidity_();
    hasDeckNoteLimitIssue_();
    getOverLimitCardNoteTextarea_();
    if (form && !form.checkValidity()){
      const invalidItems = getPostInvalidControls_(form);
      showPostValidationNotice_(invalidItems);
      const firstInvalid = invalidItems[0]?.el;
      scrollToPostField_(firstInvalid);
      setTimeout(() => firstInvalid?.reportValidity?.(), 320);
      resetPostButton_();
      return false;
    }

    // 投稿前チェック（page2互換）
    const msgs = window.validateDeckBeforePost?.() || [];
    if (msgs.length){
      showPostValidationNotice_(msgs);
      const firstMsg = String(msgs[0] || '');
      if (firstMsg.includes('枚数')) {
        scrollToPostField_(document.getElementById('post-deck-count'));
      } else if (firstMsg.includes('デッキ名')) {
        scrollToPostField_(document.getElementById('post-deck-name'));
      } else if (firstMsg.includes('同意')) {
        scrollToPostField_(document.getElementById('post-agree'));
        showPostSubmitTooltipOnce_();
      }
      resetPostButton_();
      return false;
    }

    try{
      const nameEl = document.getElementById('auth-display-name');
      if (nameEl){
        if (typeof window.validatePosterNameOrThrow_ === 'function') {
          nameEl.value = window.validatePosterNameOrThrow_(nameEl.value);
        } else {
          nameEl.value = String(nameEl.value || '').trim();
        }
        if (!nameEl.value) throw new Error('公開する名前を入力してください');
      }

      normalizeXInput_();
    }catch(err){
      showPostToast(err?.message || '入力内容を確認してください', 'danger', true);
      resetPostButton_();
      return false;
    }

    // 代表カード未選択チェック
    const repValidator = document.getElementById('post-rep-validator');
    if (repValidator){
      repValidator.setCustomValidity('');
      const hasRep = !!window.representativeCd;
      if (!hasRep){
        repValidator.setCustomValidity('メインカードを選択してください');
        showPostValidationNotice_([{ el: repValidator, label: 'メインカード', message: 'カード名をタップして選択してください' }]);
        scrollToPostField_(document.getElementById('post-representative') || repValidator);
        setTimeout(() => repValidator.reportValidity(), 320);
        resetPostButton_();
        return false;
      }
    }

    // カード解説未入力チェック
    const cardnoteValidator = document.getElementById('post-cardnote-validator');
    if (cardnoteValidator){
      cardnoteValidator.setCustomValidity('');
      if (hasIncompleteCardNotes_()){
        cardnoteValidator.setCustomValidity('カード解説が未入力の行があります');
        showPostValidationNotice_([{ el: cardnoteValidator, label: 'カード解説', message: 'カードを選んだ行の解説を入力してください' }]);
        scrollToPostField_(document.getElementById('post-card-notes') || cardnoteValidator);
        setTimeout(() => cardnoteValidator.reportValidity(), 320);
        resetPostButton_();
        return false;
      }
    }

    if (btn){
      btn.setAttribute('aria-label', '投稿中…');
    }

    // representativeCd が空なら保険で自動補完
    if (!window.representativeCd){
      const d = window.deck || {};
      const cds = Object.entries(d)
        .filter(([, n]) => (n | 0) > 0)
        .map(([cd]) => cd);

      if (cds.length){
        cds.sort((a,b) => (parseInt(a,10)||0) - (parseInt(b,10)||0));
        const autoCd = cds[0];
        try{
          const info = (window.cardMap || window.allCardsMap || {})[autoCd] || {};
          window.setRepresentativeCard?.(autoCd, info.name || '');
        }catch(_){
          window.setRepresentativeCard?.(autoCd, '');
        }
      }
    }

    const base = buildDeckPostPayload();
    const feat = buildDeckFeaturesForPost();
    const payload = { ...base, ...feat };

    if (typeof window.buildCardsForPost_ === 'function'){
      payload.cards = window.buildCardsForPost_();
      payload.cardsJSON = JSON.stringify(payload.cards);
    } else {
      const cardsMap = {};
      try {
        const d = window.deck || {};
        Object.entries(d).forEach(([cd, n]) => {
          n = n | 0;
          if (n > 0) cardsMap[window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5,'0')] = n;
        });
      } catch(_) {}
      payload.cards = cardsMap;
      payload.cardsJSON = JSON.stringify(cardsMap);
    }

    const joinCampaign = !!opts.joinCampaign;
    const camp = opts.campaign || null;
    const isActive = !!(camp && (camp.isActive === true || String(camp.isActive) === 'true') && String(camp.campaignId || ''));
    payload.joinCampaign = joinCampaign;
    payload.campaignId = (joinCampaign && isActive) ? String(camp.campaignId || '') : '';
    payload.gameUserId = normalizeGameUserId_(payload.gameUserId);

    const rules = (() => {
      const raw = camp?.rulesJSON;
      if (!raw) return {};
      if (typeof raw === 'object') return raw || {};
      try { return JSON.parse(String(raw)) || {}; } catch (_) { return {}; }
    })();
    if (joinCampaign && isActive && rules.requireGameUserId && !/^\d{16}$/.test(payload.gameUserId)){
      showPostToast('ゲーム内ユーザーIDは16桁で入力してください', 'danger', true);
      resetPostButton_();
      return false;
    }

    payload.repCd = window.representativeCd || '';
    const repCd5 = window.normCd5 ? window.normCd5(payload.repCd) : String(payload.repCd || '').trim().padStart(5, '0').slice(0, 5);
    payload.repImg = repCd5 ? `img/${repCd5}.webp` : '';

    try{
      const res = await fetch(`${GAS_POST_ENDPOINT}?mode=post`, {
        method : 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body   : JSON.stringify(payload),
      });
      let json = null;
      try {
        json = await res.json();
      } catch (_) {
        const txt = await res.text().catch(()=> '');
        const err = new Error('サーバー応答がJSONではありません。');
        err.code = 'INVALID_JSON';
        err.status = res.status;
        err.statusText = res.statusText;
        err.reason = txt.slice(0, 200) || '応答本文が空です。';
        throw err;
      }

      if (json.ok){
        showPostToast('投稿が完了しました', 'success');
        try { showSuccessCheck(); } catch(_){}

        const deckName =
          (window.readDeckNameInput?.() ||
            document.getElementById('post-deck-name')?.value ||
            '').trim();

        const postId = String(json.postId || '');
        openPostSuccessModal({ deckName, postId, campaign: camp });
        window.MesorogiaPwaInstall?.showNudge?.();
      }else{
        const failureDetails = {
          code: json.code || json.error || 'POST_FAILED',
          status: res.status,
          statusText: res.statusText,
          reason: json.reason || json.message || json.error || '投稿APIが失敗応答を返しました。',
        };

        if (json.error === 'same_deck_exists'){
          const shouldUpdate = await confirmSameDeckUpdate_(json);
          if (!shouldUpdate) {
            showPostToast('既存投稿の更新をキャンセルしました。', 'info', false, failureDetails);
            return false;
          }

          const existingPostId = String(json.existingPostId || '').trim();
          if (!existingPostId) {
            showPostToast('更新対象の投稿IDを取得できませんでした。', 'error', true, failureDetails);
            return false;
          }

          const updateRes = await fetch(`${GAS_POST_ENDPOINT}?mode=update`, {
            method : 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body   : JSON.stringify({ ...payload, postId: existingPostId }),
          });
          const updateJson = await updateRes.json().catch(() => null);
          if (!updateJson || !updateJson.ok) {
            showPostToast(`投稿更新失敗：${updateJson?.error || '不明なエラー'}`, 'error', true, {
              code: updateJson?.error || 'UPDATE_FAILED',
              status: updateRes.status,
              statusText: updateRes.statusText,
              reason: updateJson?.reason || updateJson?.message || updateJson?.error || '投稿更新APIが失敗応答を返しました。',
            });
            return false;
          }

          showPostToast('投稿を更新しました', 'success');
          try { showSuccessCheck(); } catch(_){}

          const deckName =
            (window.readDeckNameInput?.() ||
              document.getElementById('post-deck-name')?.value ||
              '').trim();
          openPostUpdateSuccessModal({ deckName, postId: existingPostId });
          window.MesorogiaPwaInstall?.showNudge?.();
        }else if (json.error === 'campaign_daily_limit'){
          showPostToast(
            json.message || '本日の投稿上限数に達しました。明日また投稿してください。',
            'error',
            true,
            failureDetails
          );
        }else if (json.error === 'too_many_posts'){
          showPostToast('短時間に連続して投稿することはできません。少し時間をおいて再度お試しください。', 'error', true, failureDetails);
        }else if (json.error === 'dup_post'){
          showPostToast('同じ内容の投稿を二重送信しそうだったのでブロックしました。', 'error', true, failureDetails);
        }else{
          showPostToast(`投稿失敗：${json.error || '不明なエラー'}`, 'error', true, failureDetails);
        }
      }
    }catch(err){
      console.error(err);
      showPostToast('通信エラーが発生しました', 'error', true, {
        code: err?.code || err?.name || 'NETWORK_ERROR',
        status: err?.status || '',
        statusText: err?.statusText || '',
        reason: err?.reason || err?.message || '投稿APIへの通信に失敗しました。',
      });
    }

    return false;
    } finally {
      endPostFlow_(transaction);
    }
  }

  // =====================================================
  // 13) 投稿前チェック（page2互換：移植前と同じ仕様）
  // =====================================================
  function validateDeckBeforePost(){
    const msgs = [];

    const n = (() => {
      if (typeof window.getDeckCount === 'function') return window.getDeckCount() | 0;
      const d = window.deck || {};
      return Object.values(d).reduce((a, v) => a + (v | 0), 0);
    })();
    if (n < 30 || n > 40) msgs.push(`枚数が範囲外(${n})`);

    if (typeof window.validateDeckConstraints === 'function') {
      const more = window.validateDeckConstraints();
      if (Array.isArray(more)) msgs.push(...more);
    }

    const infoNameEl = document.getElementById('info-deck-name');
    const postNameEl = document.getElementById('post-deck-name');
    const title =
      (postNameEl?.value?.trim()) ||
      (infoNameEl?.value?.trim()) ||
      '';

    if (!title) msgs.push('デッキ名が未入力');
    if (!document.getElementById('post-agree')?.checked) msgs.push('ガイドライン未同意');

    return msgs;
  }


  // =====================================================
  // 追記：ユーザー用デッキコード貼り付け（軽量判定）
  //　移植予定：デッキ投稿でも使うので将来logic or domに移植予定
  // =====================================================
  function validateDeckCodeLight_(raw){
    const s = String(raw || '').trim();
    if (!s) return { ok:false, reason:'空文字' };
    if (s.length < 60)  return { ok:false, reason:'短すぎ' };
    if (s.length > 400) return { ok:false, reason:'長すぎ' };
    if (/\s/.test(s)) return { ok:false, reason:'空白/改行を含む' };
    if (/https?:\/\//i.test(s)) return { ok:false, reason:'URL形式' };
    if (/^[A-Za-z]{20,}$/.test(s)) return { ok:false, reason:'英字のみの単語' };
    if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return { ok:false, reason:'文字種/末尾が不正' };

    const padLen = (s.match(/=+$/) || [''])[0].length;
    if (padLen > 2) return { ok:false, reason:'パディング異常' };
    const coreLen = s.replace(/=+$/,'').length;
    if (coreLen % 4 === 1) return { ok:false, reason:'長さ整合×' };

    const hasLower = /[a-z]/.test(s);
    const hasUpper = /[A-Z]/.test(s);
    const hasDigit = /\d/.test(s);
    const hasMark  = /[+/_-]/.test(s);
    const mixedCnt = [hasLower,hasUpper,hasDigit,hasMark].filter(Boolean).length;
    if (mixedCnt < 3) return { ok:false, reason:'多様性不足' };

    const digitCount = (s.match(/\d/g) || []).length;
    if (digitCount < 6) return { ok:false, reason:'数字が少なすぎ' };

    return { ok:true, reason:'' };
  }

  function initUserPasteCode_(){
    const pasteBtn  = document.getElementById('btn-paste-code');
    const clearBtn  = document.getElementById('btn-clear-code');
    const previewEl = document.getElementById('pasted-code-preview');
    const shareEl   = document.getElementById('post-share-code');
    if (!pasteBtn || !clearBtn || !previewEl || !shareEl) return;

    function setCodeBoth(v){
      const s = String(v || '').trim();
      shareEl.value = s;
    }

    function reflectUI(s){
      const vr = validateDeckCodeLight_(s || '');
      const ok = !!vr.ok;

      previewEl.textContent = (ok && s) ? s : '（未設定）';
      previewEl.title = !s ? '' : (ok ? '判定: デッキコード（OK）' : `判定: 不明（${vr.reason || '形式不一致'}）`);

      previewEl.classList.toggle('ok', ok && !!s);
      previewEl.classList.toggle('ng', !ok && !!s);

      clearBtn.disabled = !(ok && !!s);
    }

    async function doPaste(){
      try{
        const t = await navigator.clipboard.readText();
        const s = String(t || '').trim();
        if (!s){ alert('クリップボードが空です'); return; }

        const vr = validateDeckCodeLight_(s);
        if (!vr.ok){
          setCodeBoth('');
          reflectUI('');
          window.scheduleAutosave?.();
          alert(`貼り付けた文字列はデッキコードではなさそうです。\n理由: ${vr.reason || '形式不一致'}`);
          return;
        }

        setCodeBoth(s);
        reflectUI(s);
        window.scheduleAutosave?.();
      }catch(err){
        console.error(err);
        alert('デッキコードの貼り付けに失敗しました（権限やブラウザ設定をご確認ください）');
      }
    }

    function doClear(){
      setCodeBoth('');
      reflectUI('');
      window.scheduleAutosave?.();
    }

    pasteBtn.addEventListener('click', doPaste);
    clearBtn.addEventListener('click', doClear);

    window.writePastedDeckCode = function(s){
      try{
        setCodeBoth(s);
        reflectUI(String(s || '').trim());
      }catch(_){}
    };

    reflectUI(shareEl.value || '');
  }


  // =====================================================
  // 14) init（結線）
  // =====================================================
  function initPost(){
    bindMinimalAgreeCheck();
    setupPostDraftMenu_();

    const resetBtn = document.getElementById('post-reset');
    if (resetBtn) resetBtn.addEventListener('click', resetDeckPostForm);

    const imgBtn = document.getElementById('post-open-imagegen');
    if (imgBtn){
      imgBtn.addEventListener('click', () => {
        if (typeof window.exportDeckImage === 'function'){
          window.exportDeckImage();
          return;
        }
        const proxy = document.getElementById('exportPngBtn');
        if (proxy){
          proxy.click();
          return;
        }
        alert('画像生成機能が見つかりませんでした（exportDeckImage / #exportPngBtn）');
      });
    }

    const xBtn = document.getElementById('x-link-btn');
    const xEl  = document.getElementById('auth-x');
    if (xBtn && xEl){
      xBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const norm = normalizeXInput_();

        const user = String(norm || '').replace(/^@/, '').trim();
        if (!user){
          alert('Xアカウント名を入力してください');
          return;
        }
        if (!isValidXHandle(norm)){
          alert('Xアカウント名が不正です（英数と_、最大15文字）');
          return;
        }
        window.open(`https://x.com/${encodeURIComponent(user)}`, '_blank', 'noopener');
      });
    }

    const form = document.getElementById('deck-post-form');
    if (form && !form.__postBound){
      form.__postBound = true;

      // inline onsubmit があると二重実行し得るので剥がす
      try { form.removeAttribute('onsubmit'); } catch(_){}

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handlePostSubmit_(e);
      });
    }

    // --- page2未移植分の初期化 ---
    setupPostFlowHelpModal_();
    setupExclusiveSubtabs_();
    bindNoteFullModal_();
    initUserPasteCode_();
    window.CardNotes?.init?.();

    // 入力監視（note / user-tag追加でautosave）
    const note = document.getElementById('post-note');
    bindLimitStatus_(note, POST_DECK_NOTE_MAX_LENGTH, 'デッキ解説', 'post-note-char-limit');
    if (note && !document.getElementById('post-note-reset')) {
      const status = ensureLimitStatus_(note, 'post-note-char-limit');
      const actions = document.createElement('div');
      actions.className = 'post-note-actions';
      status.before(actions);
      actions.appendChild(status);
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.id = 'post-note-reset';
      reset.className = 'post-note-reset';
      reset.textContent = '解説リセット';
      reset.addEventListener('click', () => {
        if (!note.value) return;
        if (!window.confirm('デッキ解説のみをリセットします。よろしいですか？')) return;
        if (window.backupDeckmakerNow?.() === false) return;
        writePostNote('');
        note.dispatchEvent(new Event('input', { bubbles: true }));
        note.focus();
      });
      actions.appendChild(reset);
    }
    note?.addEventListener('input', () => {
      updateLimitStatus_(note, POST_DECK_NOTE_MAX_LENGTH, 'デッキ解説', 'post-note-char-limit');
      window.scheduleAutosave?.();
    });

    // ユーザータグUI（page2移植分）
    bindUserTagUI_();
  }


  // =====================================================
  // 15) boot（loader方式に追従して init を確実に呼ぶ）
  // =====================================================
  function bootPost_(){
    if (window.__dmPostBooted) return;
    window.__dmPostBooted = true;
    try { initPost(); } catch(e){ console.error('[post] initPost failed', e); }
  }

  // loader が提供する onDeckmakerReady を優先
  if (typeof window.onDeckmakerReady === 'function'){
    window.onDeckmakerReady(bootPost_);
  } else {
    // フォールバック：イベント or DOMContentLoaded
    window.addEventListener('deckmaker-page:ready', bootPost_, { once:true });
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootPost_, { once:true });
    } else {
      bootPost_();
    }
  }

  // =====================================================
  // 公開（互換のため window へ）※まとめ版
  // =====================================================
  window.DeckmakerPost = { init: initPost };
  window.submitDeckPost = submitDeckPost;
  window.renderPostSelectTags = renderPostSelectTags;
  window.openPostSuccessModal = window.openPostSuccessModal || openPostSuccessModal;

  window.readPostNote  = window.readPostNote  || readPostNote;
  window.writePostNote = window.writePostNote || writePostNote;
  window.readUserTags  = window.readUserTags  || readUserTags;
  window.writeUserTags = window.writeUserTags || writeUserTags;

  window.normalizeHandle = window.normalizeHandle || normalizeHandle;

  window.openNoteFull_  = window.openNoteFull_  || openNoteFull_;
  window.closeNoteFull_ = window.closeNoteFull_ || closeNoteFull_;

  // page2が「preset insert」を関数で呼んでいた場合の保険（任意）
  window.NOTE_PRESETS = window.NOTE_PRESETS || NOTE_PRESETS;

  // page2側で呼ばれがちな初期化名（保険）
  window.initPost = window.initPost || initPost;

  Object.assign(window, {
    showPostToast: window.showPostToast || showPostToast,
    buildDeckFeaturesForPost: window.buildDeckFeaturesForPost || buildDeckFeaturesForPost,
    buildDeckPostPayload: window.buildDeckPostPayload || buildDeckPostPayload,
    validateDeckBeforePost: window.validateDeckBeforePost || validateDeckBeforePost,
  });

// =====================================================
// page2互換：8章で使っていた“保険用API”
// - page2の8章を削除しても落ちないように受け皿だけ残す
// =====================================================

// 旧: window.autoTagList / window.selectedTagList が存在前提のコードが残っていてもOKにする
window.autoTagList     ??= []; // updateAutoTags()
window.selectedTagList ??= []; // renderPostSelectTags()

// 旧: page2 の note-side-list クリックでカード詳細モーダルを開く仕組みの受け皿
window.openCardDetailModal = window.openCardDetailModal || function(cardId, options){
  document.dispatchEvent(new CustomEvent('open-card-detail', {
    detail: {
      cardId: String(cardId || ''),
      anchorRect: options?.anchorRect || null,
    }
  }));
};

// 旧: add-note-btn（簡易追加）互換
window.__appendNoteRow = window.__appendNoteRow || function(cd, text=''){
  try{
    const curr = window.readCardNotes?.() || [];
    curr.push({ cd: String(cd || ''), text: String(text || '') });
    window.writeCardNotes?.(curr);
  }catch(_){}
};

// 旧: onCardsLoaded 互換（もしどこかが呼んでいてもエラーにしない）
window.onCardsLoaded = window.onCardsLoaded || function(){
  try { window.renderPostSelectTags?.(); } catch(_){}
};

})();
