/**
 * js/pages/cards/cards-groups-ui.js
 * - グループUI（PCサイドバー中心）
 * - スマホの一括並び替えは保存前の下書きをモーダルで編集
 *
 * 新仕様：
 * - グループ選択（rowクリック）→ 選択行の操作が有効化
 * - グループ名クリック → インラインで名前編集（Enter確定 / Escキャンセル）
 * - PCとスマホでカード選択・名前変更・削除のアイコンを共用
 * - PCの並べ替え矢印は通常グループだけに表示
 * - 画像保存は上部の「画像にまとめる」へ統一
 */
(function () {
'use strict';

function qs(sel, root = document) { return root.querySelector(sel); }
const escapeHtml_ = window.escapeHtml_;
const GENERATED_GROUP_ID = 'generated';
const INNOCENT_OLDGOD_MISSING_GROUP_ID = 'missing_innocent_oldgod';
// カードの右下に増減バッジを重ね、外枠からはみ出す分も描画領域に確保する。
const GROUP_CARD_EDIT_ICON_ = "<svg class=\"cg-selection-icon\" viewBox=\"0 0 76 38\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"1\" y=\"1\" width=\"60\" height=\"30\" rx=\"5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\"/><g fill=\"#edf4fa\" stroke=\"currentColor\" stroke-width=\"1.3\"><rect x=\"5\" y=\"6\" width=\"13\" height=\"19\" rx=\"1.5\"/><rect x=\"23\" y=\"6\" width=\"13\" height=\"19\" rx=\"1.5\"/><rect x=\"41\" y=\"6\" width=\"13\" height=\"19\" rx=\"1.5\"/></g><rect x=\"42\" y=\"20\" width=\"32\" height=\"17\" rx=\"5\" fill=\"#258443\" stroke=\"#fff\" stroke-width=\"1.2\"/><path d=\"M47 28.5h9M51.5 24v9M62 28.5h7\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\"/></svg>";
const GROUP_DELETE_ICON_ = "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"11\" fill=\"#d9363e\"/><path d=\"M9.5 7V5.5q0-1 1-1h3q1 0 1 1V7\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" stroke-linecap=\"round\"/><rect x=\"6\" y=\"7\" width=\"12\" height=\"2.2\" rx=\"1.1\" fill=\"#fff\"/><path d=\"M7 10h10l-.7 8.8q-.1 1.2-1.3 1.2H9q-1.2 0-1.3-1.2Z\" fill=\"#fff\"/><path d=\"M10 12v5M14 12v5\" fill=\"none\" stroke=\"#d9363e\" stroke-width=\"1.6\" stroke-linecap=\"round\"/></svg>";

const DEFAULT_GROUP_IDS = new Set(['fav', INNOCENT_OLDGOD_MISSING_GROUP_ID, GENERATED_GROUP_ID]);

function ensureReady_() {
    return !!(window.CardGroups && document.getElementById('cards-groups-list') && document.getElementById('grid'));
}

// UI上の「選択中グループ」（activeId/editingIdとは別）
let uiSelectedId = '';
let groupOrderContext = null;
let lastEditStartedAt = 0;
const EDIT_START_GUARD_MS = 500;

function markEditStarted_() {
  lastEditStartedAt = Date.now();
  window.__CardGroupsUI = window.__CardGroupsUI || {};
  window.__CardGroupsUI.lastEditStartedAt = lastEditStartedAt;
}

function isJustStartedEditing_() {
  return Date.now() - lastEditStartedAt < EDIT_START_GUARD_MS;
}

function getStorageStatus_(groupSnapshot) {
  const Auth = window.Auth;
  const loggedIn = !!(Auth?.user && Auth?.token && Auth?.verified);
  const status = window.AccountCardGroupsSync?.getStatus?.(groupSnapshot) || window.AccountAppDataSync?.getStatus?.() || {};
  const state = status.state || 'local';
  const localUpdatedAt = state === 'local' ? (window.CardGroups?.getUpdatedAt?.() || '') : '';
  const lastSync = status.lastSync || (loggedIn ? readAccountLastSync_() : '') || localUpdatedAt;

  if (status.syncing || status.state === 'syncing' || window.CardGroups?.canEdit?.() === false) {
    return { label: 'アカウント確認中', modifier: 'syncing', title: buildDataSourceTitle_(lastSync, 'カードグループ') };
  }
  if (status.state === 'error') {
    return { label: '連携失敗', modifier: 'error', title: buildDataSourceTitle_(lastSync, 'カードグループ') };
  }

  return loggedIn && (status.source === 'account' || status.state === 'account')
    ? { label: 'アカウント連携中', modifier: 'account', title: buildDataSourceTitle_(lastSync, 'カードグループ') }
    : { label: 'ローカル保存', modifier: 'local', title: buildDataSourceTitle_(lastSync, 'カードグループ') };
}

function readAccountLastSync_() {
  try { return localStorage.getItem('appDataAccountLastSync') || ''; } catch { return ''; }
}

function getMobileSaveLabel_(loggedIn, groupSnapshot) {
  const status = window.AccountCardGroupsSync?.getStatus?.(groupSnapshot) || {};
  if (status.state === 'error') return '同期エラー';
  if (status.syncing || status.state === 'syncing' || window.CardGroups?.canEdit?.() === false) return '同期確認中';
  if (status.confirmationPending) return '同期確認待ち';
  if (loggedIn && status.linked === true) {
    if (status.pending) return 'アカウントへ保存待ち';
    return status.state === 'account' ? 'アカウントと同期' : '同期確認待ち';
  }
  return '端末内保存';
}

function formatDataSourceUpdatedAt_(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';

  const date = new Date(raw);
  if (!Number.isNaN(date.getTime())) {
    return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
  }

  const normalized = raw.replace(/-/g, '/');
  const match = normalized.match(/^(\d{4})\/0?(\d{1,2})\/0?(\d{1,2})/);
  return match ? `${match[1]}/${Number(match[2])}/${Number(match[3])}` : raw;
}

function buildDataSourceTitle_(value, fallback) {
  const updatedAt = formatDataSourceUpdatedAt_(value);
  return updatedAt ? `最終更新:${updatedAt}` : `${fallback}: ローカル保存`;
}

function buildLocalStorageTooltipAttr_(modifier, message) {
  return modifier === 'local' ? ` data-tooltip="${escapeHtml_(message)}" tabindex="0"` : '';
}

function buildAuthActionsHtml_(loggedIn) {
  return `
    <div class="cards-auth-actions cg-auth-actions data-source-auth-actions" style="${loggedIn ? 'display:none;' : ''}">
      <button type="button" class="cards-auth-btn primary" data-open="authLoginModal" data-auth-entry="login">ログイン</button>
      <button type="button" class="cards-auth-btn" data-open="authLoginModal" data-auth-entry="signup">新規登録</button>
    </div>
  `;
}

function buildAccountSettingsButtonHtml_(loggedIn) {
  if (!loggedIn) return '';
  return `
    <div class="cg-head-row cg-head-row-account">
      <button type="button" class="btn danger cg-account-settings-btn" id="cg-account-settings-btn" aria-label="アカウント設定" title="アカウント設定">
        <span class="cg-account-settings-icon" aria-hidden="true">⚙</span>
        <span class="cg-account-settings-label" aria-hidden="true">アカウント設定</span>
      </button>
    </div>
  `;
}

// =====================================================
// 画像生成の上限（重複を除いたカード種類数）
// =====================================================
const MAX_EXPORT_CARDS = 70;

// g.cards の合計枚数（{cd:count} / {cd:true} 両対応）
function sumGroupCards_(cardsObj) {
  const obj = cardsObj || {};
  let total = 0;
  for (const v of Object.values(obj)) {
    if (typeof v === 'number') total += (v | 0);
    else if (v) total += 1; // boolean等は1枚扱い
  }
  return total;
}

function countGroupCardKinds_(cardsObj) {
    return Object.values(cardsObj || {}).reduce((total, value) => {
        const count = (typeof value === 'number') ? (value | 0) : (value ? 1 : 0);
        return total + (count > 0 ? 1 : 0);
    }, 0);
}

function isDefaultGroup_(id) {
  return DEFAULT_GROUP_IDS.has(String(id || ''));
}

function getGroupOrderIssue_(st, originalOrder) {
  if (window.CardGroups.canEdit?.() === false) return '同期中は保存できません。同期完了後にお試しください。';
  if (st.editingId) return 'カードの選択を完了してから並び替えてください。';
  if (st.order.length !== originalOrder.length || st.order.some((id, index) => id !== originalOrder[index])) {
    return 'グループが変更されました。閉じてから並び替えを開き直してください。';
  }
  return '';
}

function syncGroupOrderDialog_(st) {
  if (!groupOrderContext) return;
  const issue = getGroupOrderIssue_(st, groupOrderContext.originalOrder);
  groupOrderContext.dialog.querySelector('[data-order-save]').disabled = !!issue;
  if (issue || groupOrderContext.lastIssue) groupOrderContext.dialog.querySelector('[data-order-status]').textContent = issue;
  groupOrderContext.lastIssue = issue;
}

function openGroupOrderDialog_() {
  if (groupOrderContext) return;
  const st = window.CardGroups.getState();
  const issue = getGroupOrderIssue_(st, st.order);
  if (issue) return alert(issue);
  const dialog = document.createElement('dialog');
  dialog.className = 'cg-order-dialog';
  dialog.setAttribute('aria-labelledby', 'cg-order-title');
  dialog.innerHTML = `<div class="cg-order-heading"><h2 id="cg-order-title">グループの並び替え・削除</h2><button type="button" data-order-close aria-label="閉じる">×</button></div>
    <p class="cg-order-help">上下ボタンで並び替え、ごみ箱で削除予定にします。「保存」でまとめて確定します。固定グループは移動・削除できません。</p>
    <ol class="cg-order-list"></ol><p class="cg-order-status" data-order-status role="status"></p>
    <div class="cg-order-footer"><button type="button" data-order-close>キャンセル</button><button type="button" data-order-save>保存</button></div>`;
  const context = {
    dialog,
    originalOrder: st.order.slice(),
    deletedIds: [],
    fixedIds: st.order.filter(isDefaultGroup_),
    draftIds: st.order.filter(id => !isDefaultGroup_(id)),
  };
  groupOrderContext = context;
  const renderList = () => {
    const groups = window.CardGroups.getState().groups;
    dialog.querySelector('.cg-order-list').innerHTML = context.fixedIds.concat(context.draftIds).map(id => {
      const fixed = isDefaultGroup_(id);
      const index = context.draftIds.indexOf(id);
      const group = groups[id];
      const cardCodes = Object.keys(group?.cards || {}).filter(cd => typeof group.cards[cd] === 'number' ? group.cards[cd] > 0 : !!group.cards[cd]);
      const sortedCodes = window.sortCardCodes?.(cardCodes, window.cardMap || {}) || cardCodes;
      const miniCodes = sortedCodes.slice(0, 6);
      return `<li class="cg-order-entry" data-order-group="${escapeHtml_(id)}"><div class="cg-order-card-info"><div class="cg-order-label"><span class="cg-order-name" title="${escapeHtml_(group?.name || '')}">${escapeHtml_(group?.name || '')}${fixed ? '<small> 固定</small>' : ''}</span><span class="cg-order-count">${sumGroupCards_(group?.cards)}枚</span></div>
        <div class="cg-order-thumbs" aria-label="グループ内カードの簡易表示">${miniCodes.length ? miniCodes.map(cd => `<img src="img/${escapeHtml_(window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5, '0'))}.webp" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='img/00000.webp';"/>`).join('') : '<span class="cg-order-empty">カードなし</span>'}${sortedCodes.length > miniCodes.length ? `<span class="cg-order-more">+${sortedCodes.length - miniCodes.length}</span>` : ''}</div></div>
        <button type="button" data-order-id="${escapeHtml_(id)}" data-order-direction="-1" aria-label="${escapeHtml_(groups[id]?.name || '')}を上へ"${fixed || index <= 0 ? ' disabled' : ''}>↑</button>
        <button type="button" data-order-id="${escapeHtml_(id)}" data-order-direction="1" aria-label="${escapeHtml_(groups[id]?.name || '')}を下へ"${fixed || index >= context.draftIds.length - 1 ? ' disabled' : ''}>↓</button>
        <button type="button" class="cg-order-delete" data-order-delete="${escapeHtml_(id)}" aria-label="${escapeHtml_(group?.name || '')}を削除予定にする" title="削除予定にする"${fixed || group?.fixed || group?.autoLocked ? ' disabled' : ''}>${GROUP_DELETE_ICON_}</button></li>`;
    }).join('');
  };
  dialog.addEventListener('click', (event) => {
    const close = event.target.closest('[data-order-close]');
    if (close) return dialog.close();
    const deletion = event.target.closest('[data-order-delete]');
    if (deletion && !deletion.disabled) {
      const current = window.CardGroups.getState();
      const issue = getGroupOrderIssue_(current, context.originalOrder);
      if (issue) { dialog.querySelector('[data-order-status]').textContent = issue; return; }
      const id = deletion.dataset.orderDelete;
      const group = current.groups[id];
      if (!group || isDefaultGroup_(id) || group.fixed || group.autoLocked) return;
      context.deletedIds.push(id);
      context.draftIds = context.draftIds.filter(value => value !== id);
      renderList();
      dialog.querySelector('[data-order-status]').textContent = `${group.name}を削除予定にしました（未保存）。キャンセルで取り消せます。`;
      dialog.querySelector('[data-order-save]').focus();
      return;
    }
    const move = event.target.closest('[data-order-direction]');
    if (move && !move.disabled) {
      const index = context.draftIds.indexOf(move.dataset.orderId);
      const nextIndex = index + Number(move.dataset.orderDirection);
      if (index < 0 || nextIndex < 0 || nextIndex >= context.draftIds.length) return;
      context.draftIds.splice(index, 1);
      context.draftIds.splice(nextIndex, 0, move.dataset.orderId);
      renderList();
      dialog.querySelector('[data-order-status]').textContent = `${window.CardGroups.getState().groups[move.dataset.orderId]?.name || 'グループ'}を移動しました（未保存）。`;
      const nextButton = Array.from(dialog.querySelectorAll('[data-order-direction]')).find(button => button.dataset.orderId === move.dataset.orderId && button.dataset.orderDirection === move.dataset.orderDirection && !button.disabled);
      (nextButton || dialog.querySelector('[data-order-save]')).focus();
      return;
    }
    if (event.target.closest('[data-order-save]')) {
      const current = window.CardGroups.getState();
      const message = getGroupOrderIssue_(current, context.originalOrder);
      if (!message && context.deletedIds.length) {
        const names = context.deletedIds.map(id => current.groups[id]?.name || '').join('、');
        if (!confirm(`「${names}」を削除して変更を保存しますか？`)) return;
      }
      const result = message ? { ok: false } : window.CardGroups.reorderGroups?.(context.draftIds, context.originalOrder, context.deletedIds);
      if (!result?.ok) {
        dialog.querySelector('[data-order-status]').textContent = message || '保存できませんでした。閉じてから並び替えを開き直してください。';
        dialog.querySelector('[data-order-save]').disabled = true;
        return;
      }
      dialog.close();
      scheduleHeavySync_();
    }
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  });
  const previousOverflow = document.body.style.overflow;
  dialog.addEventListener('close', () => {
    groupOrderContext = null;
    dialog.remove();
    document.body.style.overflow = previousOverflow;
    requestAnimationFrame(() => document.getElementById('cg-mobile-order')?.focus({ preventScroll: true }));
  }, { once: true });
  document.body.appendChild(dialog);
  renderList();
  dialog.showModal();
  document.body.style.overflow = 'hidden';
}

// UI側の選択解除を外部から呼べるようにする（cardFilter から使う）
window.__CardGroupsUI = window.__CardGroupsUI || {};
window.__CardGroupsUI.clearSelected = function () {
  uiSelectedId = '';
};

let creatingFromResults = false;
let lastResultsCreateAt = 0;
window.__CardGroupsUI.createFromResults = function () {
  if (creatingFromResults || Date.now() - lastResultsCreateAt < 500) return;
  const groups = window.CardGroups;
  if (!groups || groups.canEdit?.() === false || groups.getState().editingId) return;
  if (!groups.canCreate()) return alert('作成できるグループ数の上限です。');
  const returnFocus = document.activeElement;
  window.applyFilters?.();
  if (document.querySelector('#active-chips-bar [data-result-action="create"]')?.disabled) return;
  const cards = Array.from(new Set(window.__visibleCardCds || []));
  if (!cards.length) return alert('グループ化するカードがありません。');

  // 開いた時点の全件を確認し、背景の条件が変わってもこの一覧から作成する。
  creatingFromResults = true;
  const previousOverflow = document.body.style.overflow;
  const dialog = document.createElement('dialog');
  dialog.className = 'cg-results-dialog';
  dialog.setAttribute('aria-labelledby', 'cg-results-title');
  dialog.innerHTML = `<form class="cg-results-form" novalidate>
    <div class="cg-results-heading"><h2 id="cg-results-title">検索結果をカードグループ化</h2><button type="button" data-results-close aria-label="閉じる">×</button></div>
    <label for="cg-results-name">グループ名</label><input id="cg-results-name" name="groupName" value="新しいグループ" autocomplete="off" required aria-describedby="cg-results-status">
    <p class="cg-results-count"></p><ul class="cg-results-cards" aria-label="グループ化するカード"></ul>
    <p class="cg-results-help">保存するとカードグループ一覧に追加されます。名前やカードは後から編集できます。</p>
    <p id="cg-results-status" class="cg-results-status" role="status"></p>
    <div class="cg-results-footer"><button type="button" data-results-close>キャンセル</button><button type="submit" class="cg-results-create">保存する</button></div>
  </form>`;
  dialog.querySelector('.cg-results-count').textContent = `対象: ${cards.length}枚（開いた時点の検索結果）`;
  const list = dialog.querySelector('.cg-results-cards');
  const fragment = document.createDocumentFragment();
  cards.forEach(cd => {
    const item = document.createElement('li');
    const image = document.createElement('img');
    const card = (window.cardMap || {})[cd] || (window.allCardsMap || {})[cd];
    image.src = `img/${encodeURIComponent(cd)}.webp`;
    image.alt = card?.name || `カード ${cd}`;
    image.title = image.alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.onerror = () => { image.onerror = null; image.src = 'img/00000.webp'; };
    item.appendChild(image);
    fragment.appendChild(item);
  });
  list.appendChild(fragment);
  const nameInput = dialog.querySelector('#cg-results-name');
  const status = dialog.querySelector('.cg-results-status');
  const submit = dialog.querySelector('.cg-results-create');
  let saving = false;
  let completed = false;
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    if (saving || completed || !dialog.open) return;
    if (!nameInput.value.trim()) {
      status.textContent = 'グループ名を入力してください。';
      nameInput.focus();
      return;
    }
    if (groups.canEdit?.() === false || groups.getState().editingId) {
      status.textContent = '現在はグループを作成できません。保存状態を確認してください。';
      return;
    }
    saving = true;
    submit.disabled = true;
    submit.textContent = '保存中…';
    try {
      const result = groups.createGroup(nameInput.value, cards);
      if (!result?.ok || !groups.getState().groups[result.id]) {
        status.textContent = result?.reason === 'limit' ? '作成できるグループ数の上限です。' : 'グループを作成できませんでした。保存状態を確認して再度お試しください。';
        return;
      }
      completed = true;
      lastResultsCreateAt = Date.now();
      uiSelectedId = result.id;
      try { groups.setActive(result.id); } catch (error) { console.warn('[cards] 作成後の選択に失敗しました', error); }
      scheduleHeavySync_();
      dialog.close();
    } catch (error) {
      console.error('[cards] 検索結果のグループ作成に失敗しました', error);
      status.textContent = 'グループを作成できませんでした。保存状態を確認して再度お試しください。';
    } finally {
      saving = false;
      submit.disabled = false;
      submit.textContent = '保存する';
    }
  });
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-results-close]')) return dialog.close();
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(dialog.querySelectorAll('button:not(:disabled), input:not(:disabled)'));
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  dialog.addEventListener('close', () => {
    creatingFromResults = false;
    document.body.style.overflow = previousOverflow;
    dialog.remove();
    // チップの再描画が落ち着いてから、差し替え後の入口へフォーカスを戻す。
    requestAnimationFrame(() => {
      if (document.querySelector('.cg-results-dialog[open]')) return;
      const fallback = document.querySelector('#active-chips-bar .cards-group-results:not(:disabled)') || document.getElementById('cards-group-toggle');
      const canRestore = returnFocus?.isConnected && !returnFocus.disabled && returnFocus.matches('button, input, select, textarea, a[href], [tabindex]');
      (canRestore ? returnFocus : fallback)?.focus();
    });
  }, { once: true });
  document.body.appendChild(dialog);
  document.body.style.overflow = 'hidden';
  dialog.showModal();
  nameInput.focus();
  nameInput.select();
};

// rAFで重い処理を“1回だけ”にまとめる（固まり対策）
let rafQueued = false;
function scheduleHeavySync_() {
  if (rafQueued) return;
  rafQueued = true;
  requestAnimationFrame(() => {
    rafQueued = false;
    try { renderSidebar_(); } catch {}
    try { applyEditVisual_(); } catch {}
    try { syncBulkActions_(); } catch {}
    try { window.applyFilters?.(); } catch {}
  });
}

// 選択行の内側へ操作を配置する。スマホでは既存の情報列を維持する。
function attachGroupActions_(row, actions, mobile = false) {
  if (!row) return;
  if (mobile) {
    const info = document.createElement('div');
    info.className = 'cg-mobile-info';
    info.append(...Array.from(row.children));
    row.classList.add('has-mobile-actions');
    row.append(info);
  }
  row.append(actions);
}

function renderSidebar_() {
    const host = document.getElementById('cards-groups-list');
    if (!host) return;

    const st = window.CardGroups.getState();
    syncGroupOrderDialog_(st);
    // 編集中の行と操作対象を画面幅にかかわらず一致させる。
    if (st.editingId) uiSelectedId = st.editingId;
    const groups = st.order.map(id => st.groups[id]).filter(Boolean);
    const canEditGroups = window.CardGroups.canEdit?.() !== false;
    const storageStatus = getStorageStatus_(st);
    const loggedIn = !!(window.Auth?.user && window.Auth?.token && window.Auth?.verified);

    // 選択が消えてたらクリア
    if (uiSelectedId && !st.groups[uiSelectedId]) uiSelectedId = '';

    // status：表示文字列を1本化（全部同じ場所に出す）
    let statusLine = '';
    let helpLine = '';

    // 優先度：編集中 > 適用中 > 選択中 > 未選択
    if (st.editingId) {
    statusLine = `編集中：<b>${escapeHtml_(st.groups[st.editingId]?.name || '')}</b>`;
    } else if (st.activeId) {
    statusLine = `適用中：<b>${escapeHtml_(st.groups[st.activeId]?.name || '')}</b>`;
    } else if (uiSelectedId) {
    statusLine = `選択：<b>${escapeHtml_(st.groups[uiSelectedId]?.name || '')}</b>`;
    } else {
    statusLine = `<span class="cg-warn">グループ未選択</span>`;
    helpLine = `<div class="cg-help">タップしてグループを選択してください</div>`;
    }

    const previousList = qs('#cg-sidebar-list', host);
    const focusedElement = host.contains(document.activeElement) ? document.activeElement : null;
    const focusedOperationId = focusedElement?.id?.startsWith('cg-op-') ? focusedElement.id : '';
    const focusedCommand = focusedElement?.dataset.cgCommand;
    const focusedGroupId = focusedElement?.closest('.cg-row')?.dataset.gid;
    const previousScrollLeft = previousList?.scrollLeft || 0;
    const previousActionId = qs('.cg-mobile-actions', host)?.dataset.gid || '';
    const previousActionIndex = Array.from(previousList?.querySelectorAll('.cg-row') || []).findIndex((row) => row.dataset.gid === previousActionId);
    const previousActionOffset = Array.from(previousList?.querySelectorAll('.cg-row') || []).find((row) => row.dataset.gid === previousActionId)?.offsetLeft;

    host.innerHTML = `
    <div class="cg-head${loggedIn ? ' is-auth-logged-in' : ''}">
        <div class="cg-head-row cg-head-row-title">
        <div class="cg-head-title"><span class="cg-head-title-icon" aria-hidden="true">🗂️ </span>カードグループ</div>
        </div>

        ${buildAccountSettingsButtonHtml_(loggedIn)}

        <div class="cg-head-row cg-head-row-source data-source-row">
        ${buildAuthActionsHtml_(loggedIn)}
        <div class="cg-storage-status data-source-badge is-${storageStatus.modifier}" aria-live="polite" title="${escapeHtml_(storageStatus.title)}"${buildLocalStorageTooltipAttr_(storageStatus.modifier, 'カードグループはブラウザに保存されます。\nキャッシュを削除するとデータが消えるのでご注意ください。')}>${storageStatus.label}</div>
        </div>

        <div class="cg-head-row cg-head-row-ops cg-ops-grid">
            <!-- カード選択 / 名前変更 / 削除 -->
            <div class="cg-ops-row cg-ops-row-top">
                <button type="button"
                class="${st.editingId ? 'cg-head-btn cg-op-edit-done' : 'cg-icon-btn cg-card-edit-btn'}"
                id="cg-op-edit"
                title="${st.editingId ? '編集を終了（選択完了）' : 'グループカード編集'}"
                data-mode="${st.editingId ? 'done' : 'edit'}"
                aria-label="${st.editingId ? '選択完了' : 'カード選択'}"
                >${st.editingId ? '選択完了' : GROUP_CARD_EDIT_ICON_}</button>

                <button type="button" class="cg-icon-btn" id="cg-op-rename" data-cg-command="rename" aria-label="名前を変更" title="名前を変更"><span class="cg-rename-icon" aria-hidden="true"></span></button>
                <button type="button" class="cg-icon-btn" id="cg-op-del" aria-label="グループを削除" title="グループを削除（確認あり）">${GROUP_DELETE_ICON_}</button>
            </div>

            ${st.editingId || isDefaultGroup_(uiSelectedId) || st.groups[uiSelectedId]?.fixed ? '' : `
            <!-- 2段目：↑ / ↓（編集中は非表示） -->
            <div class="cg-ops-row cg-ops-row-bottom">
                <button type="button" class="cg-icon-btn" id="cg-op-up" title="上へ">↑</button>
                <button type="button" class="cg-icon-btn" id="cg-op-down" title="下へ">↓</button>
            </div>
            `}
        </div>
    </div>

    <div class="cg-list ${canEditGroups ? '' : 'is-sync-locked'}" id="cg-sidebar-list">
        ${groups.map(g => rowHtml_(g, st)).join('')}
    </div>

    <button type="button" class="cg-add" id="cg-sidebar-add">＋ グループを追加</button>
    <div class="cg-limit" id="cg-sidebar-limit" style="display:none;"></div>
    `;

    // PCは認証操作と保存状態を同じ行にまとめ、追加入口を一覧の上へ置く。
    if (window.matchMedia('(min-width: 901px)').matches) {
      const head = qs('.cg-head', host);
      const source = qs('.cg-head-row-source', host);
      const accountRow = qs('.cg-head-row-account', host);
      const accountButton = qs('#cg-account-settings-btn', host);
      if (accountButton && source) {
        source.prepend(accountButton);
        accountRow?.remove();
      }
      head?.append(qs('#cg-sidebar-add', host));
    }

    // スマホの操作を選択タイルの同じ枠内へまとめ、既存操作へ委譲する。
    if (window.matchMedia('(max-width: 900px)').matches) {
      const list = qs('#cg-sidebar-list', host);
      const tools = document.createElement('div');
      tools.className = 'cg-mobile-tools';
      const authButton = document.createElement('button');
      authButton.type = 'button';
      authButton.className = 'cg-tools-auth' + (loggedIn ? ' account-settings-action' : '');
      const authLabel = loggedIn ? 'アカウント設定' : 'ログイン・新規登録';
      const saveLabel = getMobileSaveLabel_(loggedIn, st);
      authButton.textContent = authLabel;
      const authRow = document.createElement('div');
      authRow.className = 'cg-tools-auth-row';
      const saveStatus = document.createElement('span');
      const badgeModifier = saveLabel === '端末内保存' ? 'local' : saveLabel === 'アカウントと同期' ? 'account' : saveLabel === '同期エラー' ? 'error' : 'syncing';
      saveStatus.className = `cg-tools-save-status data-source-badge is-${badgeModifier}`;
      saveStatus.textContent = saveLabel;
      saveStatus.title = saveLabel;
      saveStatus.setAttribute('role', 'status');
      if (loggedIn) authRow.append(authButton);
      else {
        authRow.innerHTML = buildAuthActionsHtml_(false);
        authRow.firstElementChild.classList.add('cg-tools-auth-actions');
      }
      authRow.append(saveStatus);
      authButton.addEventListener('click', () => {
        if (loggedIn) window.openAccountDataModal?.({ scope: 'cardGroupSettings' });
        else window.openAuthModal?.('login');
      });
      const toolActions = document.createElement('div');
      toolActions.className = 'cg-tools-actions';
      const orderButton = document.createElement('button');
      orderButton.type = 'button';
      orderButton.id = 'cg-mobile-order';
      orderButton.textContent = '並び替え・削除';
      orderButton.disabled = !canEditGroups || !!st.editingId;
      orderButton.title = st.editingId ? 'カードの選択を完了してから並び替えてください' : 'グループ全体の順番を編集';
      orderButton.addEventListener('click', openGroupOrderDialog_);
      const addButton = qs('#cg-sidebar-add', host);
      addButton.textContent = '＋グループ追加';
      toolActions.append(addButton, orderButton);
      tools.append(authRow, toolActions);
      list.appendChild(tools);
      requestAnimationFrame(() => { if (list.isConnected) list.scrollLeft = previousScrollLeft; });
    }
    // 旧操作はイベントの委譲先として保持し、一覧には表示しない。
    const legacyActions = qs('.cg-head-row-ops', host);
    if (legacyActions) {
      legacyActions.hidden = true;
      if (window.matchMedia('(min-width: 901px)').matches) {
        const targetId = st.editingId || uiSelectedId;
        const targetRow = Array.from(host.querySelectorAll('.cg-row')).find(row => row.dataset.gid === targetId);
        if (targetRow) {
          legacyActions.hidden = false;
          legacyActions.classList.remove('cg-head-row', 'cg-head-row-ops');
          legacyActions.classList.add('cg-group-actions');
          legacyActions.dataset.gid = targetId;
          legacyActions.querySelector('#cg-op-rename')?.remove();
          const topActions = legacyActions.querySelector('.cg-ops-row-top');
          let bottomActions = legacyActions.querySelector('.cg-ops-row-bottom');
          if (!bottomActions) {
            bottomActions = document.createElement('div');
            bottomActions.className = 'cg-ops-row cg-ops-row-bottom';
            legacyActions.append(bottomActions);
          }
          // 下段は上移動・下移動・削除の順でまとめる。
          bottomActions.append(legacyActions.querySelector('#cg-op-del'));

          const editButton = legacyActions.querySelector('#cg-op-edit');
          editButton.innerHTML = st.editingId ? '✓ 完了' : `編集 ${GROUP_CARD_EDIT_ICON_}`;
          if (st.editingId) {
            const selectionActions = document.createElement('div');
            selectionActions.className = 'cg-ops-row';
            [['全選択', 'group-select-all-btn'], ['解除', 'group-reset-btn']].forEach(([label, id]) => {
              const button = document.createElement('button');
              button.type = 'button';
              button.className = 'cg-head-btn';
              button.textContent = label;
              button.addEventListener('click', () => document.getElementById(id)?.click());
              selectionActions.append(button);
            });
            topActions.append(...Array.from(selectionActions.children));
          }
          attachGroupActions_(targetRow, legacyActions);
        }
      }
    }
    // --- 選択グループ操作の有効・無効
    const hasSel = !!uiSelectedId;
    const isEditing = !!st.editingId;
    const selectedGroup = hasSel ? st.groups[uiSelectedId] : null;
    const selectedCardTotal = sumGroupCards_(selectedGroup?.cards || {});
    const selectedFixedLocked = isDefaultGroup_(uiSelectedId);
    const selectedAutoLocked = !!selectedGroup?.autoLocked;

    // 編集ボタン：通常は「選択が必要」／編集中は「終了ボタン」なので常に押せる
    {
    const b = qs('#cg-op-edit', host);
    if (b) {
        b.disabled = !canEditGroups || (!hasSel && !isEditing) || (!isEditing && selectedAutoLocked);
        b.classList.toggle('is-disabled', b.disabled);
        if (selectedAutoLocked) b.title = '自動更新グループは編集できません';
    }
    }

    // 削除：選択が必要（編集中でも許可）
    {
    const b = qs('#cg-op-del', host);
    if (b) {
        b.disabled = !canEditGroups || !hasSel || selectedFixedLocked || selectedAutoLocked;
        b.classList.toggle('is-disabled', b.disabled);
        if (selectedAutoLocked) b.title = '自動更新グループは削除できません';
    }
    }

    // ↑↓：選択が必要、かつ編集中は無効
    ['#cg-op-up', '#cg-op-down'].forEach(sel => {
    const b = qs(sel, host);
    if (!b) return;
    const movableIds = st.order.filter(id => !isDefaultGroup_(id));
    const selectedIndex = movableIds.indexOf(uiSelectedId);
    const atEdge = sel === '#cg-op-up' ? selectedIndex <= 0 : selectedIndex === movableIds.length - 1;
    b.disabled = !canEditGroups || (!hasSel) || isEditing || selectedFixedLocked || atEdge;
    b.classList.toggle('is-disabled', b.disabled);
    });

    {
    const b = qs('#cg-sidebar-add', host);
    if (b) {
        b.disabled = !canEditGroups;
        b.classList.toggle('is-disabled', b.disabled);
        b.title = canEditGroups ? '' : 'アカウント同期中は操作できません';
    }
    }

    qs('#cg-account-settings-btn', host)?.addEventListener('click', () => {
    window.openAccountDataModal?.({ scope: 'cards' });
    });

    // 編集（= startEditing）／編集中なら「選択完了（stopEditing）」にトグル
    qs('#cg-op-edit', host)?.addEventListener('click', () => {
    const st2 = window.CardGroups.getState();

    // 編集中 → 終了（選択完了）
    if (st2.editingId) {
        if (isJustStartedEditing_()) return;
        window.CardGroups.stopEditing();
        scheduleHeavySync_();
        return;
    }

    // 通常 → 編集開始
    if (!uiSelectedId) return showSelectWarn_();
    const res = window.CardGroups.startEditing(uiSelectedId);
    if (res && res.ok === false) return;
    markEditStarted_();

    scheduleHeavySync_();
    });

    // 名前変更はスマホと同じ既存の行内編集へつなぐ。
    qs('#cg-op-rename', host)?.addEventListener('click', () => {
      const row = Array.from(host.querySelectorAll('.cg-row')).find(item => item.dataset.gid === uiSelectedId);
      row?.querySelector('.cg-name-text')?.click();
    });

    // 削除（confirm）
    qs('#cg-op-del', host)?.addEventListener('click', () => {
    const st2 = window.CardGroups.getState();
    if (!uiSelectedId) return showSelectWarn_();

    const g = st2.groups[uiSelectedId];
    if (!g) return;

    const count = Object.keys(g.cards || {}).length;
    const ok = confirm(`「${g.name}」を削除しますか？\n（登録カード：${count}枚）`);
    if (!ok) return;

    const result = window.CardGroups.deleteGroup(uiSelectedId);
    if (result?.ok === false) return;
    uiSelectedId = '';
    scheduleHeavySync_();
    });

    // ↑/↓（1つだけ移動）
    qs('#cg-op-up', host)?.addEventListener('click', () => moveSelectedBy_(-1));
    qs('#cg-op-down', host)?.addEventListener('click', () => moveSelectedBy_(+1));

    // 追加
    qs('#cg-sidebar-add', host)?.addEventListener('click', () => {
    if (window.CardGroups.canEdit?.() === false) return;
    if (!window.CardGroups.canCreate()) {
        showLimit_('#cg-sidebar-limit');
        return;
    }
    window.CardGroups.createGroupAndEdit();
    // createGroupAndEdit が editingId に入る想定：選択も追従
    try {
        const st3 = window.CardGroups.getState();
        uiSelectedId = st3.editingId || uiSelectedId;
    } catch {}
    // onChange → scheduleHeavySync_
    });

    // スマホでは非表示の旧操作欄へ委譲するボタンを、選択中のタイル内に設ける。
    if (window.matchMedia('(max-width: 900px)').matches) {
      const targetId = st.editingId || uiSelectedId;
      const targetRow = Array.from(host.querySelectorAll('.cg-row')).find(row => row.dataset.gid === targetId);
      if (targetRow) {
        const actions = document.createElement('div');
        actions.className = 'cg-mobile-actions' + (st.editingId ? ' is-editing' : '');
        actions.dataset.gid = targetId;
        const buttons = document.createElement('div');
        buttons.className = 'cg-mobile-buttons';
        const commands = [
          ['edit', st.editingId ? '✓ 完了' : 'カード選択', 'cg-op-edit'],
          ['rename', '名前変更', 'cg-op-rename'],
          ['del', '削除', 'cg-op-del'],
        ];
        if (st.editingId) commands.push(
          ['select-all', '全選択', 'group-select-all-btn'],
          ['reset-cards', '解除', 'group-reset-btn'],
        );
        commands.forEach(([command, label, sourceId]) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.cgCommand = command;
          button.textContent = label;
          button.addEventListener('click', event => {
            event.stopPropagation();
            document.getElementById(sourceId)?.click();
          });
          buttons.append(button);
        });
        actions.append(buttons);
        attachGroupActions_(targetRow, actions, true);
      }
    }

    host.querySelectorAll('[data-cg-command]').forEach((button) => {
      const command = button.dataset.cgCommand;
      button.disabled = command === 'rename'
        ? !canEditGroups || isDefaultGroup_(uiSelectedId) || !!st.editingId
        : command === 'select-all' || command === 'reset-cards'
          ? !canEditGroups || !st.editingId
          : !!qs('#cg-op-' + command, host)?.disabled;
      if (command === 'up' || command === 'down') {
        const index = st.order.indexOf(uiSelectedId);
        button.disabled = button.disabled || !!st.editingId || (command === 'up' ? index <= 0 : index >= st.order.length - 1);
      }
    });
    bindRowEvents_(host);
    if (focusedOperationId || focusedCommand) {
      const row = Array.from(host.querySelectorAll('.cg-row')).find(item => item.dataset.gid === focusedGroupId);
      const next = focusedOperationId ? qs('#' + focusedOperationId, host)
        : Array.from(row?.querySelectorAll('[data-cg-command]') || []).find(button => button.dataset.cgCommand === focusedCommand);
      const fallback = row?.querySelector('.cg-name-btn') || host.querySelector('.cg-name-btn');
      (next && !next.disabled ? next : fallback)?.focus({ preventScroll: true });
    }
}

function showSelectWarn_() {
    // status行に出す方針：再描画せずに簡易表示
    const cur = document.querySelector('#cards-groups-list .cg-current');
    if (!cur) return;
    cur.classList.add('cg-pulse-warn');
    setTimeout(() => { try { cur.classList.remove('cg-pulse-warn'); } catch {} }, 650);
}

function moveSelectedBy_(delta) {
    const st = window.CardGroups.getState();
    if (!uiSelectedId) return showSelectWarn_();
    if (st.editingId) return; // 編集中は移動禁止

    const fromIndex = st.order.indexOf(uiSelectedId);
    if (fromIndex < 0) return;

    const toIndex = Math.max(0, Math.min(st.order.length - 1, fromIndex + delta));
    if (toIndex === fromIndex) return;

    window.CardGroups.moveGroup(uiSelectedId, toIndex);
    // onChangeで再描画される
}

function rowHtml_(g, st) {
  const isActive = st.activeId === g.id;
  const isEditing = st.editingId === g.id;
  const isSelected = uiSelectedId === g.id;

  const cardsObj = g.cards || {};
  const total = sumGroupCards_(cardsObj);

  // サムネ：先頭8枚
  const allCdsRaw = Object.keys(cardsObj);

  const allCds = window.sortCardCodes?.(allCdsRaw, window.cardMap || {}) || allCdsRaw
    .map(cd => window.normCd5 ? window.normCd5(cd) : String(cd).padStart(5, '0'))
    .sort((a, b) => a.localeCompare(b, 'ja'));

  const miniCds = allCds.slice(0, 8);
  const more = Math.max(0, allCds.length - miniCds.length);

  const emptyLabel = st.editingId === g.id
    ? 'カード未選択（カードをタップして追加）'
    : (g.autoLocked ? '未コンプカードはありません' : 'ここにカードが表示されます');

  return `
    <div class="cg-row ${total === 0 ? 'is-empty' : ''} ${isActive ? 'is-active' : ''} ${isEditing ? 'is-editing' : ''} ${isSelected ? 'is-selected' : ''}"
      data-gid="${g.id}" data-fixed="${g.fixed ? '1' : ''}">
      <div class="cg-row-top">
        <button type="button" class="cg-name-btn" title="グループ名をクリックで編集">
          <span class="cg-name-text">${escapeHtml_(g.name)}</span>
        </button>
        ${isSelected && !g.fixed && !isDefaultGroup_(g.id) ? '<button type="button" class="cg-inline-rename" data-cg-rename aria-label="グループ名を変更" title="名前を変更"><span class="cg-rename-icon" aria-hidden="true"></span></button>' : ''}
        <input class="cg-name-input" type="text" value="${escapeHtml_(g.name)}" aria-label="グループ名を編集" />
        <span class="cg-count" title="このグループの枚数">${total}枚</span>
      </div>

      <div class="cg-mini" aria-label="グループ内カードの簡易表示">
        ${
          allCds.length === 0
            ? `<div class="cg-mini-empty">${escapeHtml_(emptyLabel)}</div>`
            : `
              ${miniCds.map((cd, i) => `
                <span class="cg-mini-card" style="--i:${i}">
                  <img src="img/${escapeHtml_(cd)}.webp" alt="" loading="lazy" decoding="async"
                    onerror="this.onerror=null;this.src='img/00000.webp';" />
                </span>
              `).join('')}
              ${more ? `<span class="cg-mini-more">+${more}</span>` : ``}
            `
        }
      </div>
    </div>
  `.trim();
}


function showLimit_(sel) {
    const el = qs(sel);
    if (!el) return;
    el.style.display = '';
    el.textContent = 'グループは最大10個まで作成できます。';
    setTimeout(() => { try { el.style.display = 'none'; } catch {} }, 2200);
}

function bindRowEvents_(root) {
  if (root.dataset.cgRowBound) return;
  root.dataset.cgRowBound = '1';

  root.addEventListener('click', (e) => {
    const row = e.target.closest('.cg-row');
    if (!row) return;
    if (e.target.closest('.cg-mobile-actions, .cg-group-actions, .cg-name-input')) return;
    const gid = row.dataset.gid;
    if (!gid) return;
    if (window.CardGroups.canEdit?.() === false) return;

    const st = window.CardGroups.getState();

    // ① グループ名クリック → 名前編集モードへ（固定グループは除外）
    const renameAction = e.target.closest('[data-cg-rename]');
    const nameText = renameAction || e.target.closest('.cg-name-text');
    if (nameText && (renameAction || !window.matchMedia('(max-width: 900px)').matches || !e.isTrusted)) {
    e.preventDefault();
    e.stopPropagation();
    if (window.CardGroups.canEdit?.() === false) return;
    if (isDefaultGroup_(gid)) return;

    uiSelectedId = gid;
    const input = row.querySelector('.cg-name-input');
    if (!input) return;

    row.classList.add('is-renaming');
    input.style.display = '';
    input.focus();
    input.select();
    return;
    }

    // ② それ以外の部分 → 行選択（※解除時は後で外す）
    uiSelectedId = gid;

    // ✅ ③ クリック1回で「選択＋絞り込み（active）」、同じグループ再タップで解除
    //    ※ 編集中は “フィルター適用しない” 方針なので active は触らない
    if (!st.editingId) {
    const isSame = (st.activeId === gid);

    if (isSame) {
        // ✅ 再タップ解除：active解除 + UI選択も解除（= グループ未選択）
        window.CardGroups?.setActive?.('');
        uiSelectedId = '';
    } else {
        // 選択適用：activeにして、UI選択もそのまま
        window.CardGroups?.setActive?.(gid);
        uiSelectedId = gid;

        // ✅ SPドロワー：必要なら「選択後に閉じる」（ユーザー設定ON時のみ）
        try { window.__SpGroupDrawer?.onGroupSelected?.(); } catch {}
    }
    }

    // 再描画 + applyFilters（scheduleHeavySync_ 内でまとめて実行）
    scheduleHeavySync_();
  });

  // rename: Enter確定 / Escキャンセル / blur確定
  root.addEventListener('keydown', (e) => {
    const input = e.target.closest('.cg-name-input');
    if (!input) return;

    const row = input.closest('.cg-row');
    const gid = row?.dataset.gid;
    if (!gid) return;

    if (e.key === 'Escape') {
      const st = window.CardGroups.getState();
      input.value = st.groups[gid]?.name || input.value;
      row.classList.remove('is-renaming');
      input.style.display = 'none';
      e.stopPropagation();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      input.blur();
    }
  });

  root.addEventListener('blur', (e) => {
    const input = e.target.closest('.cg-name-input');
    if (!input) return;

    const row = input.closest('.cg-row');
    const gid = row?.dataset.gid;
    if (!gid) return;

    const st = window.CardGroups.getState();
    const g = st.groups[gid];
    if (!g) {
    row.classList.remove('is-renaming');
    input.style.display = 'none';
    return;
    }

    const next = String(input.value || '').trim();
    if (next && next !== g.name) {
      window.CardGroups.renameGroup(gid, next);
    }

    row.classList.remove('is-renaming');
    input.style.display = 'none';

    const nameSpan = row.querySelector('.cg-name-text');
    if (nameSpan && next) nameSpan.textContent = next;

  }, true);
}

// 編集モード：カード側の視覚反映
function applyEditVisual_() {
    const st = window.CardGroups.getState();
    const editingId = st.editingId || '';
    document.body.classList.toggle('is-group-editing', !!editingId);

    const grid = document.getElementById('grid');
    if (!grid) return;

    const cards = Array.from(grid.querySelectorAll('.card'));
    if (!editingId) {
    cards.forEach(el => el.classList.remove('group-picked'));
    return;
    }

    cards.forEach(el => {
    const cd = window.normCd5 ? window.normCd5(el.dataset.cd) : String(el.dataset.cd || '').padStart(5, '0');
    const picked = window.CardGroups.hasCard(editingId, cd);
    el.classList.toggle('group-picked', picked);
    });
}

// 編集中：カードクリックを「追加/削除」に差し替え（zoom-btnは除外）
function bindCardTapOverride_() {
    const grid = document.getElementById('grid');
    if (!grid || grid.dataset.groupTapBound) return;
    grid.dataset.groupTapBound = '1';

    grid.addEventListener('click', (e) => {
    const st = window.CardGroups.getState();
    const editingId = st.editingId || '';
    if (!editingId) return;
    if (window.CardGroups.canEdit?.() === false) return;

    if (e.target.closest('.zoom-btn, .card-detail-favorite')) return;

    const cardEl = e.target.closest('.card');
    if (!cardEl || !grid.contains(cardEl)) return;

    e.preventDefault();
    e.stopPropagation();

    const cd = window.normCd5 ? window.normCd5(cardEl.dataset.cd) : String(cardEl.dataset.cd || '').padStart(5, '0');
    window.CardGroups.toggleCardInGroup(editingId, cd);
    cardEl.classList.toggle('group-picked', window.CardGroups.hasCard(editingId, cd));
    }, { capture: true });
}


function syncBulkActions_() {
  const st = window.CardGroups.getState();
  const el = document.getElementById('group-bulk-actions');
  if (!el) return;

  el.style.display = st.editingId ? '' : 'none';
}


function selectAllCards_() {
  const st = window.CardGroups.getState();
  const editingId = st.editingId;
  if (!editingId) return;
  if (window.CardGroups.canEdit?.() === false) return;

  const grid = document.getElementById('grid');
  if (!grid) return;

  const cards = grid.querySelectorAll('.card');

  cards.forEach(el => {
    const cd = window.normCd5 ? window.normCd5(el.dataset.cd) : String(el.dataset.cd || '').padStart(5, '0');
    window.CardGroups.addCardToGroup(editingId, cd); // ← なければtoggleでもOK
    el.classList.add('group-picked');
  });
}

function selectAllCards_() {
  const st = window.CardGroups.getState();
  const editingId = st.editingId;
  if (!editingId) return;
  if (window.CardGroups.canEdit?.() === false) return;

  const visibleCardCds = Array.isArray(window.__visibleCardCds)
    ? window.__visibleCardCds
    : [];

  visibleCardCds.forEach(cd => {
    const safeCd = window.normCd5 ? window.normCd5(cd) : String(cd || '').padStart(5, '0');
    if (!safeCd) return;
    window.CardGroups.addCardToGroup(editingId, safeCd);
  });

  const grid = document.getElementById('grid');
  if (!grid) return;

  grid.querySelectorAll('.card').forEach(el => {
    const cd = window.normCd5 ? window.normCd5(el.dataset.cd) : String(el.dataset.cd || '').padStart(5, '0');
    if (!visibleCardCds.includes(cd)) return;
    el.classList.add('group-picked');
  });
}

function resetSelectedCards_() {
  const st = window.CardGroups.getState();
  const editingId = st.editingId;
  if (!editingId) return;
  if (window.CardGroups.canEdit?.() === false) return;
  const groupName = String(st.groups?.[editingId]?.name || 'このグループ');

  if (!window.confirm(`「${groupName}」の選択カードをリセットします。よろしいですか？`)) {
    return;
  }

  window.CardGroups.clearGroupCards?.(editingId);

  const grid = document.getElementById('grid');
  if (!grid) return;

  grid.querySelectorAll('.card.group-picked').forEach(el => {
    el.classList.remove('group-picked');
  });
}


let initialized = false;

function init() {
  if (initialized) return;
  initialized = true;

  if (!ensureReady_()) return;

// ★ サムネの並びと自動グループを安定させる（cardMap を先に読む）
  try {
    window.ensureCardMapLoaded?.().then(() => {
      try { window.CardGroups?.refreshAutoGroups?.({ force: true }); } catch {}
      scheduleHeavySync_();
    });
  } catch {}

  // ✅ 再読込時はグループフィルターを解除
  try {
    window.CardGroups?.clearActiveOnBoot?.();
  } catch {}

let lastEditingId = window.CardGroups.getState()?.editingId || '';
window.CardGroups.onChange(() => {
  try {
    const st = window.CardGroups.getState();
    const editingId = st.editingId || '';

    // 編集開始・終了時だけ並び替え、編集中のカード追加では一覧位置を動かさない
    if (editingId !== lastEditingId) {
      lastEditingId = editingId;
      try { window.sortCards?.(); } catch {}
    }

    if (st.editingId) {
      uiSelectedId = st.editingId;
    } else if (!st.activeId) {
      // ✅ 外部解除（チップ解除など）で「選択中」が残るのを防ぐ
      uiSelectedId = '';
    }
  } catch {}
  scheduleHeavySync_();
});

document.getElementById('group-select-all-btn')
  ?.addEventListener('click', selectAllCards_);
document.getElementById('group-reset-btn')
  ?.addEventListener('click', resetSelectedCards_);

try {
  window.OwnedStore?.onChange?.(() => {
    try { window.CardGroups?.refreshAutoGroups?.(); } catch {}
  });
} catch {}

  renderSidebar_();
  applyEditVisual_();
  bindCardTapOverride_();
}


window.addEventListener('DOMContentLoaded', init);
window.addEventListener('card-page:ready', init);
window.addEventListener('cards-group-layout:changed', scheduleHeavySync_);
window.addEventListener('card-groups:data-replaced', scheduleHeavySync_);
window.addEventListener('account-owned-sync:ready', scheduleHeavySync_);
window.addEventListener('account-owned-sync:status', scheduleHeavySync_);
window.__CardGroupsUI.refresh = scheduleHeavySync_;
})();
