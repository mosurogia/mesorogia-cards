(() => {
  'use strict';

  const els = {
    form: document.getElementById('profile-card-form'),
    playerName: document.getElementById('profile-player-name'),
    startedAtOptions: document.getElementById('profile-started-at-options'),
    favoriteRaceOptions: Array.from(document.querySelectorAll('input[name="profileFavoriteRace"]')),
    favoriteCategory: document.getElementById('profile-favorite-category'),
    favoriteCategoryLabel: document.getElementById('profile-favorite-category-label'),
    categoryOpen: document.getElementById('profile-category-open'),
    categoryModal: document.getElementById('profile-category-modal'),
    categoryModalCurrent: document.getElementById('profile-category-modal-current'),
    categoryOptions: document.getElementById('profile-category-options'),
    categoryClear: document.getElementById('profile-category-clear'),
    mainDeck: document.getElementById('profile-main-deck'),
    xAccount: document.getElementById('profile-x-account'),
    xOpen: document.getElementById('profile-x-open'),
    loginButton: document.getElementById('profile-login-button'),
    activityLoginButton: document.getElementById('profile-activity-login'),
    activityAccountButton: document.getElementById('profile-activity-account'),
    activityRefreshButton: document.getElementById('profile-activity-refresh'),
    accountButton: document.getElementById('profile-account-button'),
    loginHint: document.getElementById('profile-login-hint'),
    loginResult: document.getElementById('profile-login-result'),
    loginResultData: document.getElementById('profile-login-result-data'),
    loginResultMessage: document.getElementById('profile-login-result-message'),
    loginResultApply: document.getElementById('profile-login-result-apply'),
    loginResultDecline: document.getElementById('profile-login-result-decline'),
    loginResultClose: document.getElementById('profile-login-result-close'),
    avatarFile: document.getElementById('profile-avatar-file'),
    avatarCrop: document.getElementById('profile-avatar-crop'),
    avatarCropPreview: document.getElementById('profile-avatar-crop-preview'),
    avatarZoom: document.getElementById('profile-avatar-zoom'),
    avatarPreset: document.getElementById('profile-avatar-preset'),
    avatarReset: document.getElementById('profile-avatar-reset'),
    favoriteCard: document.getElementById('profile-favorite-card'),
    favoriteCardOpen: document.getElementById('profile-favorite-card-open'),
    favoriteCardMediaOpen: document.getElementById('profile-favorite-card-media-open'),
    favoriteCardLabel: document.getElementById('profile-favorite-card-label'),
    favoriteCardMediaPreview: document.getElementById('profile-favorite-card-media-preview'),
    comment: document.getElementById('profile-card-comment'),
    characterCount: document.getElementById('profile-card-character-count'),
    tags: document.getElementById('profile-card-tags'),
    previewStage: document.getElementById('profile-card-preview-stage'),
    canvas: document.getElementById('profile-card-canvas'),
    avatarPreview: document.getElementById('profile-avatar-preview'),
    cardPreview: document.getElementById('profile-favorite-card-preview'),
    exportButton: document.getElementById('profile-card-export'),
    resetButton: document.getElementById('profile-card-reset'),
    error: document.getElementById('profile-card-error'),
    announcement: document.getElementById('profile-card-announcement'),
    playerNamePreview: document.getElementById('profile-player-name-preview'),
    startedAtPreview: document.getElementById('profile-started-at-preview'),
    favoriteRacePreview: document.getElementById('profile-favorite-race-preview'),
    favoriteCategoryPreview: document.getElementById('profile-favorite-category-preview'),
    mainDeckPreview: document.getElementById('profile-main-deck-preview'),
    commentPreview: document.getElementById('profile-card-comment-preview'),
    tagsPreview: document.getElementById('profile-card-tags-preview'),
    xAccountPreview: document.getElementById('profile-card-x-account-preview'),
    xAccountLogo: document.getElementById('profile-card-x-logo'),
    xAccountValue: document.getElementById('profile-card-x-account-value')
  };

  const DEFAULT_CARD_CD = '90003';
  const EMPTY_CARD_CD = '00000';
  const DEFAULT_CARD_NAME = '旧神 アルテミス';
  const DEFAULT_PLAYER_NAME = '';
  const DEFAULT_AVATAR_SRC = 'img/appicon_1024.webp';
  const DEFAULT_STARTED_AT = '';
  const SEASON_NAMES = ['春', '夏', '秋', '冬'];
  const DEFAULT_TAGS = [];
  const DEFAULT_COMMENT = 'メソロギアを楽しんでいます。よろしくお願いします！';
  // 表示形式ごとの入力を独立して保持し、切替で長文や空欄を失わない。
  const layoutLimits = { intro: 140, history: 80, cards: 50 };
  let profileLayout = 'history';
  let layoutComments = { intro: DEFAULT_COMMENT, history: DEFAULT_COMMENT, cards: DEFAULT_COMMENT };
  let favoriteCards = [];
  let favoritePickGeneration = 0;
  const layoutTabs = Array.from(document.querySelectorAll('[data-profile-layout]'));
  document.querySelector('.profile-layout-tabs').setAttribute('aria-orientation', 'horizontal');
  const historyInput = document.getElementById('profile-history');
  const favoritesEditor = document.getElementById('profile-favorites-editor');
  const achievementPreview = document.querySelector('.profile-card-canvas__achievements');
  const PROFILE_CARD_WIDTH = 500;
  const PROFILE_CARD_HEIGHT = 625;
  let avatarObjectUrl = '';
  let playerNameAutoFillAllowed = true;
  let xAccountAutoFillAllowed = true;
  let xAccountAutoFilledValue = '';
  let pendingLoginAttempt = null;
  let lastCompletedLoginAttempt = null;
  let pendingLoginData = null;
  let loginReturnFocus = null;
  const AVATAR_ZOOM_MIN = 0.5;
  const AVATAR_ZOOM_MAX = 2;
  const DEFAULT_AVATAR_ZOOM = 1;
  const avatarPosition = { x: 0, y: 0, zoom: DEFAULT_AVATAR_ZOOM };
  let avatarDrag = null;
  const avatarPointers = new Map();
  let avatarPinchStart = null;
  let avatarBlob = null;
  let draftOwner;
  let draftLoading = true;
  let draftApplying = false;
  let draftRestored = false;
  let draftDirty = false;
  let draftRecoveryBlocked = false;
  let draftTimer = 0;
  let draftGeneration = 0;
  let draftRevision = 0;
  let draftDbPromise = null;
  let draftWrites = Promise.resolve();
  let draftSwitch = Promise.resolve();
  let profileAuthReady = false;
  let profileActivityAuthScope;
  let loadedProfileCards = null;
  let savedAvatarBlob = null;
  const draftStatus = document.getElementById('profile-draft-status');
  const draftPendingPrefix = 'mesorogia_profile_image_pending_v1:';

  // 終了時の非同期保存が間に合わない場合に備え、画像本体を除いた小さな退避だけ同期保存する。
  function readPendingDraft(owner) {
    try { return JSON.parse(localStorage.getItem(draftPendingPrefix + owner) || 'null'); }
    catch (_) { return null; }
  }

  // 下書きはログイン状態に依存せず、このブラウザーで一つだけ保持する。
  function getDraftOwner() {
    return 'shared';
  }

  // 初回だけ、ログイン中の旧下書き、ゲストの旧下書きの順に引き継ぐ。
  function getLegacyDraftOwners() {
    const auth = window.Auth;
    const id = auth?.verified && auth?.token && (auth.user?.userId || auth.user?.uid || auth.user?.id);
    return id ? [`user:${id}`, 'guest'] : ['guest'];
  }

  function openDraftDb() {
    if (!draftDbPromise) {
      draftDbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open('mesorogia-profile-image-drafts', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('drafts');
        request.onsuccess = () => {
          request.result.onversionchange = () => { request.result.close(); draftDbPromise = null; };
          resolve(request.result);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('下書き保存先を開けませんでした'));
      }).catch(error => { draftDbPromise = null; throw error; });
    }
    return draftDbPromise;
  }

  async function accessDraft(mode, owner, value) {
    const db = await openDraftDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('drafts', mode === 'read' ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('drafts');
      const request = mode === 'read' ? store.get(owner)
        : mode === 'delete' ? store.delete(owner) : store.put(value, owner);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error('保存を完了できませんでした'));
    });
  }

  function readImageDraft() {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      data: {
        playerName: els.playerName.value, x: els.xAccount.value, startedAt: getStartedAt(),
        race: getFavoriteRace(), category: els.favoriteCategory.value, mainDeck: els.mainDeck.value,
        comment: els.comment.value, profileLayout, layoutComments: { ...layoutComments }, history: historyInput.value, favoriteCards: [...favoriteCards], tags: getSelectedTags(), cardCd: els.favoriteCard.value,
        activityPrivacyVersion: 2, ownedRatePrivate: !document.getElementById('profile-show-owned').checked,
        showCompletionRate: document.getElementById('profile-show-completion').checked,
        showPublicDecks: document.getElementById('profile-show-posts').checked,
        avatar: avatarBlob, position: { ...avatarPosition }
      }
    };
  }

  function allowDraftSaveAfterEdit() {
    if (!draftLoading && !draftApplying) draftRecoveryBlocked = false;
  }

  function scheduleDraftSave() {
    if (draftRecoveryBlocked || draftLoading || draftApplying || !profileAuthReady || !draftOwner) return;
    draftDirty = true;
    draftRevision += 1;
    draftStatus.textContent = '下書き：保存中…';
    clearTimeout(draftTimer);
    draftTimer = setTimeout(flushImageDraft, 400);
  }

  function flushImageDraft() {
    clearTimeout(draftTimer);
    if (!draftDirty || draftLoading || !draftOwner) return draftWrites;
    const owner = draftOwner;
    const generation = draftGeneration;
    const revision = draftRevision;
    const record = readImageDraft();
    const pendingBefore = readPendingDraft(owner);
    let pendingStored = false;
    try {
      const { avatar, ...data } = record.data;
      localStorage.setItem(draftPendingPrefix + owner, JSON.stringify({
        version: 1, updatedAt: record.updatedAt, data,
        hasAvatar: !!avatar, avatarPending: !!avatar && avatar !== savedAvatarBlob
      }));
      pendingStored = true;
    } catch (_) { /* 退避に失敗してもIndexedDBへの保存は試行する。 */ }
    draftWrites = draftWrites.catch(() => {}).then(() => accessDraft('write', owner, record));
    draftWrites.then(() => {
      try {
        const pending = readPendingDraft(owner);
        if (pending?.updatedAt === record.updatedAt || (!pendingStored && pending?.updatedAt === pendingBefore?.updatedAt)) localStorage.removeItem(draftPendingPrefix + owner);
      } catch (_) { /* 本体が保存済みなら古い退避は次回の日時比較で無視する。 */ }
      if (generation !== draftGeneration || revision !== draftRevision) return;
      savedAvatarBlob = record.data.avatar;
      draftDirty = false;
      draftStatus.textContent = '下書き：この端末に保存済み';
    }).catch(() => {
      if (generation === draftGeneration) draftStatus.textContent = '下書き：保存できません。容量・設定をご確認ください。入力は残っています。';
    });
    return draftWrites;
  }

  function restoreImageDraft(record) {
    const data = record?.data;
    if (record?.version !== 1 || !data || typeof data !== 'object') throw new Error('未対応の下書き');
    for (const key of ['playerName', 'x', 'startedAt', 'race', 'category', 'mainDeck', 'comment', 'cardCd']) {
      if (typeof data[key] !== 'string') throw new Error('下書きの形式が不正です');
    }
    if (!Array.isArray(data.tags) || data.tags.some(tag => typeof tag !== 'string') ||
        (data.avatar != null && (!(data.avatar instanceof Blob) || !data.avatar.type.startsWith('image/')))) throw new Error('下書きの形式が不正です');
    els.playerName.value = data.playerName.slice(0, 24);
    els.xAccount.value = data.x.slice(0, 50);
    els.mainDeck.value = data.mainDeck.slice(0, 30);
    profileLayout = Object.hasOwn(layoutLimits, data.profileLayout) ? data.profileLayout : 'history';
    layoutComments = Object.fromEntries(Object.entries(layoutLimits).map(([mode, limit]) => [mode,
      (typeof data.layoutComments?.[mode] === 'string' ? data.layoutComments[mode] : data.comment).slice(0, limit)]));
    els.comment.value = layoutComments[profileLayout];
    historyInput.value = typeof data.history === 'string' ? data.history.slice(0, 40) : '';
    const seenCards = new Set();
    favoriteCards = Array.isArray(data.favoriteCards) ? data.favoriteCards.slice(0, 5).map(cd => {
      if (typeof cd !== 'string' || !loadedProfileCards?.[cd] || seenCards.has(cd)) return '';
      seenCards.add(cd);
      return cd;
    }) : [];
    trimFavoriteSlots();
    favoritePickGeneration += 1;
    // 旧版のOFFは初期値と明示選択を判別できないため、公開へ変更しない。
    document.getElementById('profile-show-owned').checked = !(data.activityPrivacyVersion === 2
      ? data.ownedRatePrivate === true : data.showOwnedRate === false);
    document.getElementById('profile-show-posts').checked = data.showPublicDecks !== false;
    document.getElementById('profile-show-completion').checked = data.showCompletionRate === true;
    getStartedAtOptions().forEach(input => { input.checked = input.value === data.startedAt; });
    if (!getStartedAtOptions().some(input => input.checked)) getStartedAtOptions().find(input => input.value === DEFAULT_STARTED_AT)?.click();
    els.favoriteRaceOptions.forEach(input => { input.checked = input.value === (els.favoriteRaceOptions.some(option => option.value === data.race) ? data.race : ''); });
    const categories = [...(window.CATEGORY_ORDER_LIST || []), ...(window.CATEGORY_GROUPS || []).flatMap(group => group.list || [])];
    els.favoriteCategory.value = categories.includes(data.category) ? data.category : '';
    els.favoriteCategoryLabel.textContent = els.favoriteCategory.value || '未選択';
    els.categoryModalCurrent.textContent = els.favoriteCategory.value || '未選択';
    els.tags.querySelectorAll('input').forEach(input => { input.checked = data.tags.slice(0, 4).includes(input.value); });
    const card = loadedProfileCards?.[data.cardCd];
    setFavoriteCard(card || { cd: EMPTY_CARD_CD });
    useDefaultAvatar();
    if (data.avatar) {
      avatarBlob = data.avatar;
      avatarObjectUrl = URL.createObjectURL(avatarBlob);
      els.avatarCropPreview.src = avatarObjectUrl;
      els.avatarPreview.src = avatarObjectUrl;
    }
    const finite = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    avatarPosition.x = Math.max(-35, Math.min(35, finite(data.position?.x, 0)));
    avatarPosition.y = Math.max(-35, Math.min(35, finite(data.position?.y, 0)));
    avatarPosition.zoom = clampAvatarZoom(finite(data.position?.zoom, DEFAULT_AVATAR_ZOOM));
    els.avatarZoom.value = String(avatarPosition.zoom);
    applyAvatarTransform();
    playerNameAutoFillAllowed = false;
    xAccountAutoFillAllowed = false;
    xAccountAutoFilledValue = '';
    updatePreview();
    renderCategoryOptions();
    return !card && !!data.cardCd && data.cardCd !== EMPTY_CARD_CD;
  }

  async function switchImageDraftOwner() {
    if (!profileAuthReady) return;
    const nextOwner = getDraftOwner();
    if (nextOwner === draftOwner) return;
    flushImageDraft();
    const generation = ++draftGeneration;
    draftOwner = nextOwner;
    draftLoading = true;
    draftApplying = true;
    draftDirty = false;
    draftRestored = false;
    draftRecoveryBlocked = false;
    savedAvatarBlob = null;
    els.form.inert = true;
    els.exportButton.disabled = true;
    if (els.loginResult.open) els.loginResult.close();
    pendingLoginData = null;
    resetForm();
    draftStatus.textContent = '下書き：読み込み中…';
    let message = '下書き：入力すると自動保存します。';
    try {
      if (!nextOwner) throw new Error('利用者IDを取得できませんでした');
      let record = await accessDraft('read', nextOwner);
      let pending = readPendingDraft(nextOwner);
      let migrated = false;
      if (record === undefined && !pending) {
        for (const legacyOwner of getLegacyDraftOwners()) {
          const legacyRecord = await accessDraft('read', legacyOwner);
          const legacyPending = readPendingDraft(legacyOwner);
          if (legacyRecord !== undefined || legacyPending) {
            record = legacyRecord;
            pending = legacyPending;
            migrated = true;
            break;
          }
        }
      }
      const pendingIsNewer = pending?.version === 1 && Number.isFinite(Date.parse(pending.updatedAt)) &&
        (!record || record.version !== 1 || !Number.isFinite(Date.parse(record.updatedAt)) || Date.parse(pending.updatedAt) > Date.parse(record.updatedAt));
      const missingAvatar = pendingIsNewer && pending.hasAvatar && pending.avatarPending;
      if (pendingIsNewer) record = {
        version: 1, updatedAt: pending.updatedAt,
        data: { ...pending.data, avatar: pending.hasAvatar && !missingAvatar ? record?.data?.avatar || null : null }
      };
      await profileCardsReady;
      if (generation !== draftGeneration) return;
      if (record !== undefined) {
        const missingCard = restoreImageDraft(record);
        draftRestored = true;
        savedAvatarBlob = avatarBlob;
        // 旧データは残し、復元できた内容だけ共通の保存先へコピーする。
        if (migrated) await accessDraft('write', nextOwner, readImageDraft());
        if (missingAvatar) setStatus('持込アイコン画像を復元できませんでした。', true);
        message = missingCard ? '下書き：復元済み。見つからないカードは選び直してください。' : '下書き：この端末に保存済み';
      }
    } catch (_) {
      if (generation !== draftGeneration) return;
      // 読めなかった下書きを、初期値や活動欄の再描画で上書きしない。
      draftRecoveryBlocked = true;
      message = nextOwner ? '下書き：読み込めません。再入力すると保存を再試行します。' : '下書き：利用者ID未確認のため保存できません。';
    }
    if (generation !== draftGeneration) return;
    draftLoading = false;
    if (!draftRestored && pendingLoginAttempt === null) { applyAccountPlayerName(); applyAccountX(); }
    draftApplying = false;
    window.ProfileCardActivity?.refresh();
    els.form.inert = false;
    updateImageActions();
    draftStatus.textContent = message;
  }

  async function resetImageDraft() {
    if (draftLoading || !draftOwner || !window.confirm('このブラウザーのプロフィール画像の下書きをリセットしますか？入力内容と持込アイコン画像を初期状態に戻します。')) return;
    const owner = draftOwner;
    const generation = draftGeneration;
    clearTimeout(draftTimer);
    draftLoading = true;
    els.form.inert = true;
    els.exportButton.disabled = true;
    try {
      localStorage.removeItem(draftPendingPrefix + owner);
      draftWrites = draftWrites.catch(() => {}).then(() => accessDraft('delete', owner));
      await draftWrites;
      if (generation !== draftGeneration) return;
      draftApplying = true;
      resetForm();
      // 空の共通下書きを保存し、次回起動時に旧下書きを再移行しない。
      await accessDraft('write', owner, readImageDraft());
      draftDirty = false;
      draftRestored = false;
      draftRecoveryBlocked = false;
      savedAvatarBlob = null;
      draftLoading = false;
      applyAccountPlayerName(); applyAccountX();
      window.ProfileCardActivity?.refresh();
      draftStatus.textContent = '下書き：リセット済み。入力すると自動保存します。';
    } catch (_) {
      if (generation === draftGeneration) draftStatus.textContent = '下書き：リセットできません。入力は残っています。';
    } finally {
      if (generation === draftGeneration) { draftApplying = false; draftLoading = false; els.form.inert = false; updateImageActions(); }
    }
  }

  // 初期化途中の一時的な未ログイン表示へ下書きを誤保存しない。
  const originalAuthInit = window.Auth?.init;
  if (originalAuthInit) {
    window.Auth.init = async function (...args) {
      try { return await originalAuthInit.apply(this, args); }
      finally { profileAuthReady = true; draftSwitch = switchImageDraftOwner(); }
    };
  } else profileAuthReady = true;
  window.addEventListener('pagehide', () => { flushImageDraft().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushImageDraft().catch(() => {}); });

  function getProfileCardHeight() {
    return PROFILE_CARD_HEIGHT;
  }

  // 右パネルが画面より高いまま固定されないよう、表示画像だけを利用可能な高さに合わせる。
  function fitPreviewPanel() {
    if (!window.matchMedia('(min-width: 1280px)').matches || expandedImage) {
      previewPanel.classList.remove('is-height-limited');
      previewPanel.style.removeProperty('--profile-preview-width');
      return;
    }
    const rect = previewPanel.getBoundingClientRect();
    const zoom = rect.width / previewPanel.offsetWidth || 1;
    const viewport = window.visualViewport;
    const viewportHeight = viewport?.height || window.innerHeight;
    const top = rect.top - (viewport?.offsetTop || 0);
    const available = (viewportHeight - Math.max(8 * zoom, top) - 8 * zoom) / zoom;
    const panelOverhead = Math.ceil(previewPanel.offsetHeight - previewWrap.offsetHeight);
    const wrapStyle = getComputedStyle(previewWrap);
    const verticalPadding = parseFloat(wrapStyle.paddingTop) + parseFloat(wrapStyle.paddingBottom);
    const horizontalPadding = parseFloat(wrapStyle.paddingLeft) + parseFloat(wrapStyle.paddingRight);
    const imageHeight = available - panelOverhead - verticalPadding;
    const width = Math.floor(Math.min(500, previewWrap.clientWidth - horizontalPadding, imageHeight * 4 / 5));
    const limited = viewportHeight / zoom < 420 || imageHeight < 180 || width < 144;
    previewPanel.classList.toggle('is-height-limited', limited);
    if (limited) previewPanel.style.removeProperty('--profile-preview-width');
    else if (previewPanel.style.getPropertyValue('--profile-preview-width') !== width + 'px') previewPanel.style.setProperty('--profile-preview-width', width + 'px');
  }

  function queuePreviewFit() {
    if (previewFitFrame) return;
    previewFitFrame = requestAnimationFrame(() => { previewFitFrame = 0; updatePreviewScale(); });
  }

  function updatePreviewScale() {
    fitPreviewPanel();
    const stageWidth = els.previewStage.getBoundingClientRect().width;
    const scale = Math.min(1, stageWidth / PROFILE_CARD_WIDTH);
    els.canvas.style.setProperty('--profile-card-preview-scale', String(scale));
    els.previewStage.style.height = `${Math.ceil(getProfileCardHeight() * scale)}px`;
  }

  function getFavoriteRace() {
    return els.favoriteRaceOptions.find((input) => input.checked)?.value || '';
  }

  function getStartedAtOptions() {
    return Array.from(els.startedAtOptions.querySelectorAll('input[name="profileStartedAt"]'));
  }

  function getStartedAt() {
    return getStartedAtOptions().find((input) => input.checked)?.value || '';
  }

  function getCategoryRace(category) {
    const groups = Array.isArray(window.CATEGORY_GROUPS) ? window.CATEGORY_GROUPS : [];
    return groups.find((group) => group.list?.includes(category))?.race || 'none';
  }

  function formatCategoryLabel(category) {
    const readingIndex = category.indexOf('（');
    if (readingIndex < 0) return escapeHtml(category);
    return `${escapeHtml(category.slice(0, readingIndex))}<wbr>（${escapeHtml(category.slice(readingIndex + 1))}`;
  }

  function fitCategoryOptionLabels() {
    const options = Array.from(els.categoryOptions.querySelectorAll('.profile-card-category-option'));
    options.forEach((option) => {
      option.classList.remove('is-compact', 'is-wrap');
      if (option.scrollWidth > option.clientWidth + 1) option.classList.add('is-compact');
    });
    window.requestAnimationFrame(() => {
      options.forEach((option) => {
        if (option.scrollWidth > option.clientWidth + 1) option.classList.add('is-wrap');
      });
    });
  }

  function renderCategoryOptions() {
    const groups = Array.isArray(window.CATEGORY_GROUPS) ? window.CATEGORY_GROUPS : [];
    const selectedCategory = els.favoriteCategory.value;
    const categories = groups.map((group) => ({ race: group.race, list: group.list || [] }));
    const categoryOrder = Array.isArray(window.CATEGORY_ORDER_LIST) ? window.CATEGORY_ORDER_LIST : [];
    const groupedNames = new Set(categories.flatMap((group) => group.list));
    const otherCategories = categoryOrder.filter((category) => !groupedNames.has(category));
    if (otherCategories.length) categories.push({ race: 'none', list: otherCategories });

    els.categoryOptions.innerHTML = categories.map((group) => `
      <section class="profile-card-category-group">
        <h3>${escapeHtml(group.race === 'none' ? 'その他' : group.race)}</h3>
        <div class="profile-card-category-group__items">
          ${group.list.map((category) => `<button type="button" class="profile-card-category-option${category === selectedCategory ? ' is-selected' : ''}" aria-pressed="${category === selectedCategory}" data-category="${escapeHtml(category)}" data-race="${escapeHtml(group.race || getCategoryRace(category))}"><span class="profile-card-category-option__label">${formatCategoryLabel(category)}</span></button>`).join('')}
        </div>
      </section>
    `).join('');
  }

  function closeCategoryModal() {
    els.categoryModal.hidden = true;
    els.categoryOpen.focus();
  }

  function openCategoryModal() {
    els.categoryModal.hidden = false;
    window.requestAnimationFrame(() => {
      fitCategoryOptionLabels();
      els.categoryModal.querySelector(`[data-category="${CSS.escape(els.favoriteCategory.value)}"]`)?.focus();
    });
  }

  function setFavoriteCategory(category) {
    allowDraftSaveAfterEdit();
    els.favoriteCategory.value = category;
    els.favoriteCategoryLabel.textContent = category || '未選択';
    els.categoryModalCurrent.textContent = category || '未選択';
    renderCategoryOptions();
    fitCategoryOptionLabels();
    updatePreview();
    closeCategoryModal();
  }

  function getSeasonOrder(year, seasonIndex) {
    return year * SEASON_NAMES.length + seasonIndex;
  }

  function getCurrentSeason() {
    const now = new Date();
    const month = now.getMonth();
    let seasonIndex;
    let seasonYear = now.getFullYear();
    if (month < 3) {
      seasonIndex = 3;
      seasonYear -= 1;
    } else if (month < 6) {
      seasonIndex = 0;
    } else if (month < 9) {
      seasonIndex = 1;
    } else {
      seasonIndex = 2;
    }
    return { year: seasonYear, seasonIndex };
  }

  function renderStartedAtOptions() {
    const previousValue = getStartedAt();
    const current = getCurrentSeason();
    const startOrder = getSeasonOrder(2025, 1);
    const endOrder = Math.max(startOrder, getSeasonOrder(current.year, current.seasonIndex));
    const options = ['リリース初期から'];

    for (let order = startOrder; order <= endOrder; order += 1) {
      const year = Math.floor(order / SEASON_NAMES.length);
      const seasonIndex = order % SEASON_NAMES.length;
      options.push(`${year}年${SEASON_NAMES[seasonIndex]}ごろ`);
    }

    els.startedAtOptions.innerHTML = options.map((value) => `
      <label class="profile-card-period-option">
        <input type="radio" name="profileStartedAt" value="${escapeHtml(value)}"${value === previousValue || (!options.includes(previousValue) && value === DEFAULT_STARTED_AT) ? ' checked' : ''}>
        <span>${escapeHtml(value || '未設定')}</span>
      </label>
    `).join('');
  }

  function scheduleStartedAtOptionsRefresh() {
    const now = new Date();
    const year = now.getFullYear();
    const nextStarts = [2, 5, 8, 11]
      .map((month) => new Date(year, month, 1))
      .find((date) => date > now) || new Date(year + 1, 2, 1);
    const refreshDelay = Math.min(2147483647, Math.max(1000, nextStarts.getTime() - now.getTime() + 1000));
    window.setTimeout(() => {
      renderStartedAtOptions();
      updatePreview();
      scheduleStartedAtOptionsRefresh();
    }, refreshDelay);
  }

  function setStatus(message, isError = false) {
    document.getElementById('profile-card-error-message').textContent = isError ? message : '';
    els.error.hidden = !isError;
    els.announcement.textContent = isError ? '' : message;
  }

  function applyAccountPlayerName() {
    if (draftLoading || !profileAuthReady) return;
    if (!playerNameAutoFillAllowed || els.playerName.value.trim()) return;
    const displayName = String(window.Auth?.user?.displayName || '').trim();
    if (!displayName) return;
    els.playerName.value = displayName.slice(0, els.playerName.maxLength || 24);
    updatePreview();
    setStatus('ログイン中の表示名をプレイヤー名の初期値に反映しました。');
  }

  function updateProfileAuthActions() {
    const loggedIn = !!(window.Auth?.user && window.Auth?.token && window.Auth?.verified);
    els.loginButton.hidden = loggedIn;
    els.activityLoginButton.hidden = loggedIn;
    els.activityAccountButton.hidden = !loggedIn;
    els.loginHint.hidden = loggedIn;
    els.accountButton.hidden = !loggedIn;
  }

  // 登録済みXは初期値として反映し、手入力や明示的な空欄を保護する
  function applyAccountX() {
    if (draftLoading || !profileAuthReady) return;
    const loggedIn = !!(window.Auth?.user && window.Auth?.token && window.Auth?.verified);
    const registeredX = loggedIn ? String(window.Auth.user.x || '').trim() : '';
    if (!xAccountAutoFillAllowed || els.xAccount.value.trim() || !registeredX) return;
    els.xAccount.value = registeredX;
    xAccountAutoFilledValue = registeredX;
    updatePreview();
  }

  // 実際のログイン操作だけで完了モーダルを開き、確認前の自動反映を止める
  function closeLoginResult({ apply = false } = {}) {
    const data = pendingLoginData;
    if (apply && data && window.Auth?.verified && window.Auth?.token) {
      if (data.displayName) els.playerName.value = data.displayName.slice(0, els.playerName.maxLength || 24);
      if (data.x) els.xAccount.value = data.x;
      updatePreview();
    }
    playerNameAutoFillAllowed = false;
    xAccountAutoFillAllowed = false;
    xAccountAutoFilledValue = '';
    pendingLoginData = null;
    pendingLoginAttempt = null;
    if (els.loginResult.open) els.loginResult.close();
    const target = loginReturnFocus?.isConnected && loginReturnFocus.getClientRects().length
      ? loginReturnFocus : (loginReturnFocus === els.activityLoginButton
        ? (els.activityRefreshButton.disabled ? document.getElementById('profile-activity-title') : els.activityRefreshButton)
        : (els.accountButton.hidden ? els.loginButton : els.accountButton));
    target?.focus();
  }

  document.addEventListener('click', (event) => {
    const entry = event.target.closest('[data-open="authLoginModal"], [data-header-action="login"], [data-auth-entry]');
    if (entry) loginReturnFocus = entry;
  }, true);
  window.addEventListener('auth:login-start', (event) => {
    pendingLoginAttempt = event.detail.attemptId;
  });
  window.addEventListener('auth:login-failed', (event) => {
    if (pendingLoginAttempt === event.detail.attemptId) pendingLoginAttempt = null;
  });
  window.addEventListener('auth:login-success', async (event) => {
    event.preventDefault();
    await draftSwitch;
    const { attemptId, user } = event.detail;
    if (attemptId === lastCompletedLoginAttempt || attemptId !== pendingLoginAttempt) return;
    lastCompletedLoginAttempt = attemptId;
    pendingLoginData = {
      displayName: String(user?.displayName || '').trim(),
      x: String(user?.x || '').trim()
    };
    els.loginResultData.replaceChildren();
    for (const [key, label] of [['displayName', 'プレイヤー名'], ['x', 'Xアカウント']]) {
      if (!pendingLoginData[key]) continue;
      const row = document.createElement('div');
      const title = document.createElement('dt');
      const value = document.createElement('dd');
      title.textContent = label;
      value.textContent = pendingLoginData[key];
      row.append(title, value);
      els.loginResultData.append(row);
    }
    const hasData = !!(pendingLoginData.displayName || pendingLoginData.x);
    els.loginResultMessage.textContent = hasData ? '登録済みのデータを入力欄に反映しますか？' : 'ログインしました。登録済みのプレイヤー名・Xはありません。';
    els.loginResultApply.hidden = !hasData;
    els.loginResultDecline.textContent = hasData ? '反映しない' : '閉じる';
    els.loginResult.showModal();
    els.loginResultDecline.focus();
  });
  els.loginResultApply.addEventListener('click', () => closeLoginResult({ apply: true }));
  els.loginResultDecline.addEventListener('click', () => closeLoginResult());
  els.loginResultClose.addEventListener('click', () => closeLoginResult());
  els.loginResult.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeLoginResult();
  });
  els.loginResult.addEventListener('click', (event) => {
    if (event.target !== els.loginResult) return;
    const rect = els.loginResult.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeLoginResult();
  });

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    })[char]);
  }

  function getSelectedTags() {
    return Array.from(els.tags.querySelectorAll('input:checked')).map((input) => input.value);
  }

  function renderTags() {
    const tags = getSelectedTags();
    els.tagsPreview.innerHTML = tags.map((tag) => `<span class="profile-card-canvas__tag">${escapeHtml(tag)}</span>`).join('');
  }

  function formatXAccount(value) {
    let handle = String(value ?? '').trim();
    if (!handle) return '';
    handle = handle.replace(/^https?:\/\/(www\.)?(x\.com|twitter\.com)\//i, '');
    handle = handle.split(/[/?#]/)[0].replace(/^@+/, '').trim();
    return handle ? `@${handle}` : '';
  }

  function updatePreview() {
    const playerName = els.playerName.value.trim() || '神託者';
    const startedAt = getStartedAt();
    const favoriteRace = getFavoriteRace();
    const favoriteCategory = els.favoriteCategory.value;
    const mainDeck = els.mainDeck.value.trim() || '未設定';
    const comment = els.comment.value.trim() || '自己紹介を入力してください。';
    const xAccount = formatXAccount(els.xAccount.value);

    els.playerNamePreview.textContent = playerName;
    els.startedAtPreview.textContent = startedAt;
    els.startedAtPreview.hidden = !startedAt;
    els.favoriteRacePreview.textContent = favoriteRace || '未設定';
    els.favoriteCategoryPreview.textContent = favoriteCategory;
    els.mainDeckPreview.textContent = mainDeck;
    els.commentPreview.textContent = comment;
    els.xAccountValue.textContent = xAccount;
    els.xAccountPreview.hidden = !xAccount;
    els.canvas.dataset.race = favoriteRace;
    renderProfileLayout();
    els.characterCount.textContent = `${els.comment.value.length} / ${layoutLimits[profileLayout]}文字`;
    renderTags();
    window.ProfileCardActivity?.render();
    updatePreviewScale();
    rememberChoiceSelection();
    syncGeneratedImage();
    scheduleDraftSave();
  }

  function renderProfileLayout() {
    els.canvas.dataset.profileLayout = profileLayout;
    els.comment.maxLength = layoutLimits[profileLayout];
    layoutTabs.forEach(tab => {
      const selected = tab.dataset.profileLayout === profileLayout;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    document.getElementById('profile-layout-panel').setAttribute('aria-labelledby', `profile-layout-${profileLayout}`);
    document.getElementById('profile-history-field').hidden = profileLayout !== 'history';
    document.getElementById('profile-favorites-field').hidden = profileLayout !== 'cards';
    achievementPreview.hidden = profileLayout === 'intro';
    achievementPreview.replaceChildren();
    const title = document.createElement('span');
    title.textContent = profileLayout === 'cards' ? 'お気に入り' : '実績・経歴';
    achievementPreview.appendChild(title);
    if (profileLayout === 'cards') {
      const row = document.createElement('div');
      row.className = 'profile-favorite-strip';
      for (const cd of favoriteCards.filter(Boolean)) {
        const image = document.createElement('img');
        window.setCardImageSrc?.(image, loadedProfileCards[cd]);
        image.alt = loadedProfileCards[cd].name;
        row.appendChild(image);
      }
      if (!favoriteCards.some(Boolean)) row.textContent = '—';
      achievementPreview.appendChild(row);
    } else {
      const text = document.createElement('p');
      text.textContent = historyInput.value.trim() || '—';
      achievementPreview.appendChild(text);
    }
    // フォーカス中の削除ボタンを通常入力の再描画で作り直さない。
    const selection = `${!!loadedProfileCards}:${favoriteCards.join(',')}`;
    if (favoritesEditor.dataset.selection !== selection) {
      favoritesEditor.dataset.selection = selection;
      favoritesEditor.replaceChildren();
      for (let index = 0; index < 5; index += 1) {
        const cd = favoriteCards[index];
        const slot = document.createElement('div');
        slot.className = 'profile-favorite-slot';
        slot.dataset.slot = String(index);
        if (cd && loadedProfileCards?.[cd]) {
          slot.classList.add('is-filled');
          const image = document.createElement('img');
          window.setCardImageSrc?.(image, loadedProfileCards[cd]);
          image.alt = loadedProfileCards[cd].name;
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'profile-favorite-remove';
          // フォントの字面に依存せず、背景の中央へ対称な線を配置する。
          remove.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M3 3l10 10M13 3L3 13"/></svg>';
          remove.setAttribute('aria-label', `${index + 1}枠目の${loadedProfileCards[cd].name}を外す`);
          remove.title = `${loadedProfileCards[cd].name}を外す`;
          remove.addEventListener('click', () => {
            favoriteCards[index] = '';
            trimFavoriteSlots();
            allowDraftSaveAfterEdit();
            updatePreview();
            favoritesEditor.querySelector(`[data-slot="${index}"] button`)?.focus();
          });
          slot.append(image, remove);
        } else {
          const add = document.createElement('button');
          add.type = 'button';
          add.className = 'profile-favorite-add';
          add.textContent = '+';
          add.setAttribute('aria-label', `お気に入りカードを${index + 1}枠目に追加`);
          add.title = `お気に入りカードを${index + 1}枠目に追加`;
          add.disabled = !loadedProfileCards;
          add.addEventListener('click', () => openFavoriteSlot(index));
          slot.appendChild(add);
        }
        favoritesEditor.appendChild(slot);
      }
    }
  }

  // 空き枠の位置は保持し、旧下書きの詰めた配列もそのまま受け入れる。
  function trimFavoriteSlots() {
    while (favoriteCards.length && !favoriteCards[favoriteCards.length - 1]) favoriteCards.pop();
  }

  function openFavoriteSlot(index) {
    if (!loadedProfileCards || favoriteCards[index] || typeof window.openCardPickModal !== 'function') return;
    const generation = favoritePickGeneration;
    window.openCardPickModal({ showDeckActions: false, onPicked: ({ cd }) => {
      cd = String(cd);
      if (generation !== favoritePickGeneration || !loadedProfileCards[cd] || favoriteCards.includes(cd) || favoriteCards[index]) return;
      while (favoriteCards.length <= index) favoriteCards.push('');
      favoriteCards[index] = cd;
      allowDraftSaveAfterEdit();
      updatePreview();
      favoritesEditor.querySelector(`[data-slot="${index}"] button`)?.focus();
    } });
  }

  function selectProfileLayout(mode) {
    if (!Object.hasOwn(layoutLimits, mode)) return;
    layoutComments[profileLayout] = els.comment.value;
    profileLayout = mode;
    els.comment.value = layoutComments[mode];
    allowDraftSaveAfterEdit();
    updatePreview();
  }

  layoutTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectProfileLayout(tab.dataset.profileLayout));
    tab.addEventListener('keydown', event => {
      const next = (event.key === 'ArrowRight' || event.key === 'ArrowDown') ? (index + 1) % 3 : (event.key === 'ArrowLeft' || event.key === 'ArrowUp') ? (index + 2) % 3 : event.key === 'Home' ? 0 : event.key === 'End' ? 2 : -1;
      if (next < 0) return;
      event.preventDefault();
      selectProfileLayout(layoutTabs[next].dataset.profileLayout);
      layoutTabs[next].focus();
    });
  });
  let previewReturnTarget = document.getElementById('profile-card-comment-title');
  let previewReturnScrollY = 0;
  let lastEditorHeading = document.querySelector('.profile-card-page__heading h1');
  els.form.addEventListener('focusin', event => {
    lastEditorHeading = event.target.closest('.profile-card-editor__section')?.querySelector('h2') || document.querySelector('.profile-card-page__heading h1');
  });
  // ページ内の移動だけを行い、入力値や生成済み画像の状態は変更しない。
  function moveProfileFocus(target) {
    if (!target) return;
    if (document.activeElement?.matches('input, textarea, select')) document.activeElement.blur();
    requestAnimationFrame(() => {
      const header = document.querySelector('.main-header');
      const style = header && getComputedStyle(header);
      const rect = header?.getBoundingClientRect();
      const offset = rect && style.display !== 'none' && ['fixed', 'sticky'].includes(style.position) && rect.top <= 0 ? Math.max(0, rect.bottom) : 0;
      target.style.scrollMarginTop = `${offset + 12}px`;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }
  const previewJumpButton = document.querySelector('[data-profile-preview-jump]');
  const previewArea = document.getElementById('profile-card-preview-area');
  let previewOccupiesScreen = false;
  // プレビューが表示領域の半分以上を占める間は、同じボタンで入力へ戻す。
  function syncPreviewJumpDirection() {
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop || 0;
    const height = viewport?.height || window.innerHeight;
    const rect = previewArea.getBoundingClientRect();
    const visibleHeight = Math.max(0, Math.min(rect.bottom, top + height) - Math.max(rect.top, top));
    previewOccupiesScreen = visibleHeight >= height * .5;
    const label = previewOccupiesScreen ? '入力画面へ戻る' : 'プレビューへ進む';
    if (previewJumpButton.textContent !== label) previewJumpButton.textContent = label;
    previewJumpButton.setAttribute('aria-controls', previewOccupiesScreen ? 'profile-card-form' : 'profile-card-preview-area');
  }
  previewJumpButton.addEventListener('click', () => {
    if (previewOccupiesScreen) {
      if (previewReturnTarget) {
        previewReturnTarget.tabIndex = -1;
        previewReturnTarget.focus({ preventScroll: true });
      }
      window.scrollTo({ top: previewReturnScrollY, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    previewReturnTarget = lastEditorHeading;
    previewReturnScrollY = window.scrollY;
    moveProfileFocus(document.getElementById('profile-card-preview-title'));
  });
  document.getElementById('scrollTopFixed').addEventListener('click', () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) window.scrollTo({ top: 0, behavior: 'auto' });
    else if (typeof window.scrollToTop === 'function') window.scrollToTop();
    else window.scrollTo({ top: 0, behavior: 'smooth' });
    document.querySelector('.profile-card-page__heading h1').focus({ preventScroll: true });
  });

  const floatingNav = document.getElementById('profile-floating-nav');
  let floatingFrame = 0;
  let floatingWidth = window.innerWidth;
  let floatingMaxHeight = window.visualViewport?.height || window.innerHeight;
  function syncProfileFloatingNav() {
    floatingFrame = 0;
    syncPreviewJumpDirection();
    const viewport = window.visualViewport;
    const width = viewport?.width || window.innerWidth;
    const height = viewport?.height || window.innerHeight;
    if (Math.abs(width - floatingWidth) > 40) { floatingWidth = width; floatingMaxHeight = height; }
    floatingMaxHeight = Math.max(floatingMaxHeight, height);
    const editing = document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
    const keyboardGap = Math.max(0, window.innerHeight - (viewport?.offsetTop || 0) - height);
    const keyboard = window.matchMedia('(max-width: 900px)').matches && editing && (keyboardGap > 100 || floatingMaxHeight - height > 120);
    const blocking = !!document.querySelector('dialog[open], .profile-card-category-modal:not([hidden])') || Array.from(document.querySelectorAll('.modal, .account-modal, .card-detail-modal-root')).some(element => {
      const style = getComputedStyle(element);
      return !element.hidden && style.display !== 'none' && style.visibility !== 'hidden';
    });
    const hidden = !!keyboard || blocking;
    if (floatingNav.hidden !== hidden) floatingNav.hidden = hidden;
    const nav = document.querySelector('.app-bottom-nav');
    const rect = nav?.getBoundingClientRect();
    const visible = nav && getComputedStyle(nav).display !== 'none' && rect.bottom > 0 && rect.top < window.innerHeight;
    const offset = visible ? Math.max(0, window.innerHeight - rect.top) : document.body.classList.contains('is-pwa-standalone') ? 67 : 0;
    const value = `${Math.ceil(offset)}px`;
    if (floatingNav.style.getPropertyValue('--profile-bottom-nav-offset') !== value) floatingNav.style.setProperty('--profile-bottom-nav-offset', value);
  }
  function queueProfileFloatingNav() {
    if (!floatingFrame) floatingFrame = requestAnimationFrame(syncProfileFloatingNav);
  }
  window.addEventListener('scroll', queueProfileFloatingNav, { passive: true });
  window.addEventListener('resize', queueProfileFloatingNav);
  new ResizeObserver(queueProfileFloatingNav).observe(previewArea);
  window.visualViewport?.addEventListener('resize', queueProfileFloatingNav);
  window.visualViewport?.addEventListener('scroll', queueProfileFloatingNav);
  document.addEventListener('focusin', queueProfileFloatingNav);
  document.addEventListener('focusout', queueProfileFloatingNav);
  new MutationObserver(queueProfileFloatingNav).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['open', 'hidden', 'style', 'class'] });
  syncProfileFloatingNav();

  function setCardPreview(card) {
    const previewImages = [els.cardPreview, els.favoriteCardMediaPreview].filter(Boolean);
    previewImages.forEach((image) => {
      if (typeof window.setCardImageSrc === 'function') {
        window.setCardImageSrc(image, card || DEFAULT_CARD_CD);
      } else {
        const imageSrc = window.getCardImageSrc?.(card || DEFAULT_CARD_CD) || `img/${card?.cd || DEFAULT_CARD_CD}.webp`;
        image.src = imageSrc;
      }
      image.alt = card?.name ? `推しカード：${card.name}` : '推しカード';
    });
  }

  function openFavoriteCardModal() {
    if (typeof window.openCardPickModal !== 'function') {
      setStatus('カード選択機能を読み込めませんでした。', true);
      return;
    }
    window.openCardPickModal({
      showDeckActions: false,
      onPicked: ({ cd, name }) => setFavoriteCard({ cd, name })
    });
  }

  function applyAvatarTransform() {
    const transform = `translate(${avatarPosition.x}%, ${avatarPosition.y}%) scale(${avatarPosition.zoom})`;
    [els.avatarCropPreview, els.avatarPreview].forEach((image) => {
      image.style.transform = transform;
      image.style.transformOrigin = 'center';
    });
    syncGeneratedImage();
    scheduleDraftSave();
  }

  function clampAvatarZoom(value) {
    return Math.max(AVATAR_ZOOM_MIN, Math.min(AVATAR_ZOOM_MAX, value));
  }

  function getAvatarPointerDistance() {
    const pointers = Array.from(avatarPointers.values());
    if (pointers.length < 2) return 0;
    return Math.hypot(pointers[1].x - pointers[0].x, pointers[1].y - pointers[0].y);
  }

  function updateAvatarPinch() {
    const distance = getAvatarPointerDistance();
    if (!distance) return;
    if (!avatarPinchStart) avatarPinchStart = { distance, zoom: avatarPosition.zoom };
    avatarPosition.zoom = clampAvatarZoom(avatarPinchStart.zoom * (distance / avatarPinchStart.distance));
    els.avatarZoom.value = avatarPosition.zoom.toFixed(2);
    applyAvatarTransform();
  }

  function resetAvatarPosition() {
    avatarPosition.x = 0;
    avatarPosition.y = 0;
    avatarPosition.zoom = DEFAULT_AVATAR_ZOOM;
    els.avatarZoom.value = String(DEFAULT_AVATAR_ZOOM);
    applyAvatarTransform();
  }

  function setFavoriteCard(card) {
    allowDraftSaveAfterEdit();
    const cd = String(card?.cd || DEFAULT_CARD_CD).padStart(5, '0');
    const name = String(card?.name || '').trim();
    els.favoriteCard.value = cd;
    els.favoriteCardLabel.textContent = name || 'カードを選択';
    setCardPreview(card || { cd });
    updatePreview();
  }

  function populateCards(cardMap) {
    const cards = Object.values(cardMap || {})
      .filter((card) => card?.cd && card?.name)
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ja'));
    if (cards.length > 0) {
      const defaultCard = cards.find((card) => String(card.cd) === DEFAULT_CARD_CD);
      setFavoriteCard(defaultCard || { cd: EMPTY_CARD_CD });
      if (!defaultCard) setStatus('初期カードのアルテミスが見つかりませんでした。', true);
    } else {
      els.favoriteCardLabel.textContent = 'カードを読み込めませんでした';
      els.favoriteCard.disabled = true;
    }
  }

  async function loadCards() {
    try {
      const cardMap = await window.ensureCardMapLoaded();
      loadedProfileCards = cardMap;
      const wasApplying = draftApplying;
      draftApplying = true;
      populateCards(cardMap);
      draftApplying = wasApplying;
    } catch (error) {
      els.favoriteCard.disabled = true;
      els.favoriteCardLabel.textContent = 'カードを読み込めませんでした';
      setStatus('カードデータを読み込めませんでした。', true);
      console.error('[profile-card] カードデータ読み込み失敗', error);
    }
  }

  function handleAvatarFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
    avatarBlob = file;
    avatarObjectUrl = URL.createObjectURL(file);
    els.avatarCropPreview.src = avatarObjectUrl;
    els.avatarPreview.src = avatarObjectUrl;
    els.avatarPreview.alt = '読み込んだアイコン画像';
    resetAvatarPosition();
    setStatus('アイコン画像を反映しました。');
  }

  function useDefaultAvatar() {
    if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
    avatarObjectUrl = '';
    avatarBlob = null;
    els.avatarFile.value = '';
    els.avatarCropPreview.src = DEFAULT_AVATAR_SRC;
    els.avatarPreview.src = DEFAULT_AVATAR_SRC;
    els.avatarPreview.alt = '基本アイコン';
    resetAvatarPosition();
    setStatus('基本アイコンを反映しました。');
  }

  // 書き出しライブラリが未対応の色表記を、複製上だけ同じRGB色に変換する
  function normalizeExportColors(clonedDocument, clonedCanvas) {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    function toRgb(color) {
      if (!/^(color|lab|lch|oklab|oklch)\(/.test(color)) return color;
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return `rgba(${r}, ${g}, ${b}, ${a / 255})`;
    }
    const colorProperties = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor'];
    for (const element of [clonedCanvas, ...clonedCanvas.querySelectorAll('*')]) {
      const style = clonedDocument.defaultView.getComputedStyle(element);
      for (const property of colorProperties) element.style[property] = toRgb(style[property]);
      for (const property of ['boxShadow', 'textShadow']) {
        element.style[property] = style[property].replace(/(?:color|lab|lch|oklab|oklch)\([^)]*\)/g, toRgb);
      }
    }
  }

  let generatedFile = null;
  let generatedUrl = '';
  let generatedSignature = '';
  let currentInputSignature = '';
  let generationJob = null;
  let sharing = false;
  let sharedUrl = '';
  let expandedImage = false;
  let everGenerated = false;
  let generationFailed = false;
  let imageScopeOwner;
  let previewFitFrame = 0;
  const avatarSignatureIds = new WeakMap();
  let nextAvatarSignatureId = 0;
  const retiredImageUrls = new Set();
  const saveActions = document.getElementById('profile-card-save-actions');
  const saveHint = document.getElementById('profile-card-save-hint');
  const saveImage = document.getElementById('profile-card-save-image');
  const completedImage = document.getElementById('profile-card-generated');
  const previewWrap = document.getElementById('profile-card-preview-wrap');
  const saveButton = document.getElementById('profile-card-download');
  const shareButton = document.getElementById('profile-card-share');
  const previewPanel = document.querySelector('.profile-card-preview-area');
  const createOverlay = document.getElementById('profile-card-create-overlay');
  const headerActions = document.getElementById('profile-card-image-header-actions');
  const imageState = document.getElementById('profile-card-image-state');
  const zoomBackButton = document.getElementById('profile-card-zoom-back');

  // 画面幅による縮尺変更を編集と誤認しないよう、画像用入力だけを比較する。
  function getImageSignature() {
    const { avatar, ...data } = readImageDraft().data;
    if (avatar && !avatarSignatureIds.has(avatar)) avatarSignatureIds.set(avatar, ++nextAvatarSignatureId);
    return JSON.stringify({ ...data, avatar: avatar ? avatarSignatureIds.get(avatar) : null, owner: draftOwner, activity: window.ProfileCardActivity?.getSignature() });
  }

  function retireImageUrl(url) {
    if (!url) return;
    retiredImageUrls.add(url);
    const release = () => {
      if (!retiredImageUrls.has(url)) return;
      if (url === sharedUrl) { setTimeout(release, 60000); return; }
      retiredImageUrls.delete(url);
      URL.revokeObjectURL(url);
    };
    // 表示中は解放せず、非表示後も長押し・保存操作のために猶予を持たせる。
    setTimeout(release, 60000);
  }

  function setImageExpanded(expanded) {
    expandedImage = expanded && !!generatedFile;
    previewWrap.classList.toggle('is-image-expanded', expandedImage);
    previewPanel.classList.toggle('is-image-zoomed', expandedImage);
    saveImage.setAttribute('aria-expanded', String(expandedImage));
    saveImage.setAttribute('aria-label', expandedImage ? '完成画像を元の大きさに戻す' : '完成画像を拡大して確認');
    zoomBackButton.hidden = !expandedImage;
    previewWrap.scrollTop = 0;
    previewWrap.scrollLeft = 0;
    queuePreviewFit();
  }

  function updateImageActions() {
    const dirty = !!generatedFile && generatedSignature !== getImageSignature();
    const busy = !!generationJob || sharing || draftLoading;
    els.exportButton.disabled = busy;
    els.exportButton.hidden = false;
    els.exportButton.textContent = generationJob ? (everGenerated ? '更新中…' : '作成中…') : (everGenerated ? '画像を更新' : '画像を作成');
    const buttonParent = everGenerated ? headerActions : createOverlay;
    if (els.exportButton.parentElement !== buttonParent) buttonParent.appendChild(els.exportButton);
    createOverlay.hidden = everGenerated;
    completedImage.hidden = !generatedFile;
    els.previewStage.hidden = !!generatedFile;
    saveActions.hidden = !generatedFile;
    saveButton.disabled = !generatedFile || dirty || busy;
    shareButton.disabled = !generatedFile || dirty || busy || !canShareGeneratedImage();
    document.getElementById('profile-card-share-label').textContent = sharing ? '共有中…' : '共有する';
    shareButton.setAttribute('aria-busy', String(sharing));
    const state = generationJob ? 'busy' : generationFailed ? 'failed' : dirty ? 'dirty' : generatedFile ? 'ready' : 'empty';
    imageState.dataset.state = state;
    imageState.textContent = generationJob ? (everGenerated ? '更新中' : '作成中') : generationFailed ? '作成失敗' : dirty ? '変更あり' : generatedFile ? '最新反映済み' : '未作成';
    saveHint.textContent = dirty ? '変更を反映するには「画像を更新」' : canShareGeneratedImage() ? '長押しで保存・タップで拡大' : '共有非対応：保存ボタン・長押しで保存';
    saveImage.alt = dirty ? '変更前のプロフィール画像（画像を更新してください）' : '作成したプロフィール画像';
    updatePreviewScale();
  }

  // 共通下書きの初期化時だけ結果を破棄し、入力変更時は変更ありとして更新を待つ。
  function showEditorPreview() {
    setImageExpanded(false);
    saveImage.removeAttribute('src');
    retireImageUrl(generatedUrl);
    generatedUrl = '';
    generatedFile = null;
    generatedSignature = '';
    everGenerated = false;
    generationFailed = false;
    updateImageActions();
  }

  function syncGeneratedImage() {
    const signature = getImageSignature();
    if (currentInputSignature === signature) return;
    currentInputSignature = signature;
    if (generationJob) generationJob.cancelled = true;
    generationFailed = false;
    if (imageScopeOwner !== draftOwner) {
      imageScopeOwner = draftOwner;
      showEditorPreview();
      return;
    }
    if (generatedFile) {
      setImageExpanded(false);
      setStatus('変更あり。画像を更新してください。');
    }
    updateImageActions();
  }

  function currentGeneratedImage() {
    if (generatedFile && generatedSignature === getImageSignature()) return true;
    updateImageActions();
    setStatus('画像を更新してから保存してください。');
    return false;
  }

  function downloadGeneratedImage() {
    if (sharing || !currentGeneratedImage()) return;
    const link = document.createElement('a');
    link.href = generatedUrl;
    link.download = 'mesorogia-profile-card.png';
    link.click();
    setStatus('PNG画像の保存を開始しました。保存できない場合は完成画像を長押ししてください。');
  }

  function canShareGeneratedImage() {
    try {
      return !!generatedFile && typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
        && navigator.canShare({ files: [generatedFile] });
    } catch (_) { return false; }
  }

  async function shareGeneratedImage() {
    if (sharing || !currentGeneratedImage()) return;
    if (!canShareGeneratedImage()) {
      setStatus('このブラウザーでは画像を共有できません。「画像を保存」または画像の長押しで保存してください。');
      return;
    }
    const file = generatedFile;
    const signature = generatedSignature;
    sharing = true;
    sharedUrl = generatedUrl;
    updateImageActions();
    try {
      await navigator.share({ files: [file], title: 'メソロギア プロフィールカード' });
      if (generatedSignature === signature && signature === getImageSignature()) setStatus('共有メニューの操作が完了しました。');
    } catch (error) {
      if (generatedSignature === signature && signature === getImageSignature()) setStatus(error?.name === 'AbortError'
        ? '共有をキャンセルしました。完成画像はこのまま保存できます。'
        : '共有できませんでした。「画像を保存」または画像の長押しをご利用ください。');
    } finally {
      sharedUrl = '';
      sharing = false;
      updateImageActions();
    }
  }

  saveButton.addEventListener('click', downloadGeneratedImage);
  shareButton.addEventListener('click', shareGeneratedImage);
  zoomBackButton.addEventListener('click', () => { setImageExpanded(false); saveImage.focus({ preventScroll: true }); });
  let imagePointer = null;
  saveImage.addEventListener('pointerdown', event => { imagePointer = { time: Date.now(), x: event.clientX, y: event.clientY }; });
  saveImage.addEventListener('click', event => {
    if (event.detail && imagePointer && (Date.now() - imagePointer.time > 450 || Math.hypot(event.clientX - imagePointer.x, event.clientY - imagePointer.y) > 8)) return;
    setImageExpanded(!expandedImage);
  });
  saveImage.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setImageExpanded(!expandedImage); }
    if (event.key === 'Escape') { event.preventDefault(); setImageExpanded(false); }
  });
  document.getElementById('profile-card-error-close').addEventListener('click', () => { els.error.hidden = true; });

  async function exportCardImage() {
    if (draftLoading || generationJob || sharing) return;
    if (typeof html2canvas !== 'function') {
      setStatus('画像生成機能を読み込めませんでした。', true);
      return;
    }
    generationFailed = false;
    const job = { signature: getImageSignature(), cancelled: false };
    generationJob = job;
    currentInputSignature = job.signature;
    updateImageActions();
    setStatus('完成画像を作成しています…');
    els.exportButton.textContent = '作成中…';
    els.exportButton.setAttribute('aria-busy', 'true');
    try {
      if (!els.xAccountPreview.hidden) await els.xAccountLogo.decode();
      // 背景装飾も通常の画像として読み込み、画像化前に準備完了を待つ。
      // 壊れた持込画像を欠落したまま出力せず、入力を残してエラーにする。
      await els.avatarPreview.decode();
      await document.getElementById('profile-card-emblem').decode();
      await document.fonts.ready;
      if (job.cancelled || job.signature !== getImageSignature()) return;
      const canvas = await html2canvas(els.canvas, {
        backgroundColor: null, scale: 2, useCORS: true, logging: false,
        width: PROFILE_CARD_WIDTH, height: getProfileCardHeight(),
        onclone: clonedDocument => {
          const clonedCanvas = clonedDocument.getElementById('profile-card-canvas');
          if (clonedCanvas) {
            const stage = clonedDocument.getElementById('profile-card-preview-stage');
            stage.hidden = false;
            stage.style.width = '500px';
            stage.style.height = '625px';
            clonedDocument.getElementById('profile-card-generated').hidden = true;
            clonedDocument.getElementById('profile-card-create-overlay').hidden = true;
            clonedCanvas.style.transform = 'none';
            normalizeExportColors(clonedDocument, clonedCanvas);
          }
        }
      });
      if (job.cancelled || job.signature !== getImageSignature()) return;
      const blob = await new Promise((resolve, reject) => canvas.toBlob(
        value => value ? resolve(value) : reject(new Error('PNG生成失敗')), 'image/png'));
      if (job.cancelled || job.signature !== getImageSignature()) return;
      const file = new File([blob], 'mesorogia-profile-card.png', { type: 'image/png' });
      const nextUrl = URL.createObjectURL(file);
      const previousUrl = generatedUrl;
      generatedFile = file;
      generatedUrl = nextUrl;
      generatedSignature = job.signature;
      saveImage.src = generatedUrl;
      everGenerated = true;
      generationFailed = false;
      retireImageUrl(previousUrl);
      setImageExpanded(false);
      updateImageActions();
      setStatus('画像を作成しました。');
      saveImage.focus({ preventScroll: true });
    } catch (error) {
      if (!job.cancelled) {
        generationFailed = true;
        console.error('[profile-card] 画像生成失敗', error);
        setStatus('画像の作成に失敗しました。', true);
      }
    } finally {
      if (generationJob === job) generationJob = null;
      els.exportButton.removeAttribute('aria-busy');
      updateImageActions();
    }
  }

  function resetForm() {
    if (generationJob) generationJob.cancelled = true;
    if (everGenerated) showEditorPreview();
    els.form.reset();
    playerNameAutoFillAllowed = true;
    xAccountAutoFillAllowed = true;
    xAccountAutoFilledValue = '';
    els.playerName.value = DEFAULT_PLAYER_NAME;
    getStartedAtOptions().forEach((input) => { input.checked = input.value === DEFAULT_STARTED_AT; });
    els.favoriteRaceOptions.forEach((input) => { input.checked = input.value === ''; });
    els.favoriteCategory.value = '聖焔龍（フォルティア）';
    els.favoriteCategoryLabel.textContent = els.favoriteCategory.value;
    setFavoriteCard(loadedProfileCards?.[DEFAULT_CARD_CD] || { cd: DEFAULT_CARD_CD, name: DEFAULT_CARD_NAME });
    els.mainDeck.value = '';
    els.xAccount.value = '';
    profileLayout = 'history';
    layoutComments = { intro: DEFAULT_COMMENT, history: DEFAULT_COMMENT, cards: DEFAULT_COMMENT };
    historyInput.value = '';
    favoriteCards = [];
    favoritePickGeneration += 1;
    els.comment.value = DEFAULT_COMMENT;
    document.getElementById('profile-show-owned').checked = true;
    document.getElementById('profile-show-completion').checked = false;
    document.getElementById('profile-show-posts').checked = true;
    els.tags.querySelectorAll('input').forEach((input) => { input.checked = DEFAULT_TAGS.includes(input.value); });
    els.avatarFile.value = '';
    useDefaultAvatar();
    updatePreview();
    applyAccountPlayerName();
    applyAccountX();
    setStatus('入力を初期状態に戻しました。');
  }

  // デッキメーカーと共通の正規化・検証を使ってXを確認する
  els.xOpen.addEventListener('click', () => {
    const norm = window.normalizeHandle?.(els.xAccount.value) || '';
    if (norm) {
      const wasAutoFilled = els.xAccount.value === xAccountAutoFilledValue;
      els.xAccount.value = norm;
      if (wasAutoFilled) xAccountAutoFilledValue = norm;
    }
    updatePreview();
    const user = norm.replace(/^@/, '').trim();
    if (!user) {
      alert('Xアカウント名を入力してください');
      return;
    }
    if (!window.isValidXHandle?.(norm)) {
      alert('Xアカウント名が不正です（英数と_、最大15文字）');
      return;
    }
    window.open(`https://x.com/${encodeURIComponent(user)}`, '_blank', 'noopener');
  });

  // 選択中の項目を再操作すると解除でき、空欄用の追加ボタンは置かない。
  const choiceSelection = new WeakMap();
  const choiceSelector = 'input[name="profileStartedAt"], input[name="profileFavoriteRace"]';
  function rememberChoiceSelection() {
    els.form.querySelectorAll(choiceSelector).forEach(input => choiceSelection.set(input, input.checked));
  }
  function clearChoice(input) {
    input.checked = false;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  els.form.addEventListener('click', (event) => {
    const input = event.target.closest('label')?.querySelector(choiceSelector);
    if (!input || !choiceSelection.get(input)) return;
    event.preventDefault();
    queueMicrotask(() => clearChoice(input));
  });
  els.form.addEventListener('keydown', (event) => {
    if (event.key !== ' ' || !event.target.matches(choiceSelector) || !event.target.checked) return;
    event.preventDefault();
    clearChoice(event.target);
  });

  window.addEventListener('profile-card-activity:change', updatePreview);
  els.form.addEventListener('input', (event) => {
    allowDraftSaveAfterEdit();
    if (event.target === els.comment) layoutComments[profileLayout] = els.comment.value;
    if (event.target === els.playerName) playerNameAutoFillAllowed = false;
    if (event.target === els.xAccount) {
      xAccountAutoFillAllowed = false;
      xAccountAutoFilledValue = '';
    }
    updatePreview();
  });
  els.form.addEventListener('change', (event) => {
    allowDraftSaveAfterEdit();
    if (event.target === els.xAccount) {
      xAccountAutoFillAllowed = false;
      xAccountAutoFilledValue = '';
    }
    if (event.target === els.avatarFile) handleAvatarFile(event);
    if (event.target.matches('#profile-card-tags input') && getSelectedTags().length > 4) {
      event.target.checked = false;
      setStatus('タグは4個まで選択できます。', true);
    }
    updatePreview();
  });
  els.avatarZoom.addEventListener('input', () => {
    avatarPosition.zoom = clampAvatarZoom(Number(els.avatarZoom.value) || DEFAULT_AVATAR_ZOOM);
    applyAvatarTransform();
  });
  els.avatarPreset.addEventListener('click', useDefaultAvatar);
  els.avatarReset.addEventListener('click', resetAvatarPosition);
  els.avatarCrop.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    avatarPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    els.avatarCrop.setPointerCapture(event.pointerId);
    if (avatarPointers.size >= 2) {
      avatarDrag = null;
      avatarPinchStart = null;
      updateAvatarPinch();
      return;
    }
    avatarDrag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: avatarPosition.x, y: avatarPosition.y };
    els.avatarCrop.classList.add('is-dragging');
  });
  els.avatarCrop.addEventListener('pointermove', (event) => {
    event.preventDefault();
    if (avatarPointers.has(event.pointerId)) avatarPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (avatarPointers.size >= 2) {
      updateAvatarPinch();
      return;
    }
    if (!avatarDrag || avatarDrag.pointerId !== event.pointerId) return;
    const rect = els.avatarCrop.getBoundingClientRect();
    avatarPosition.x = Math.max(-35, Math.min(35, avatarDrag.x + ((event.clientX - avatarDrag.startX) / rect.width) * 100));
    avatarPosition.y = Math.max(-35, Math.min(35, avatarDrag.y + ((event.clientY - avatarDrag.startY) / rect.height) * 100));
    applyAvatarTransform();
  });
  const endAvatarDrag = (event) => {
    avatarPointers.delete(event.pointerId);
    if (els.avatarCrop.hasPointerCapture(event.pointerId)) els.avatarCrop.releasePointerCapture(event.pointerId);
    if (avatarPointers.size >= 2) return;
    avatarPinchStart = null;
    if (avatarPointers.size === 1) {
      const [pointerId, pointer] = avatarPointers.entries().next().value;
      avatarDrag = { pointerId, startX: pointer.x, startY: pointer.y, x: avatarPosition.x, y: avatarPosition.y };
      return;
    }
    avatarDrag = null;
    els.avatarCrop.classList.remove('is-dragging');
  };
  els.avatarCrop.addEventListener('pointerup', endAvatarDrag);
  els.avatarCrop.addEventListener('pointercancel', endAvatarDrag);
  els.exportButton.addEventListener('click', exportCardImage);
  els.resetButton.addEventListener('click', resetImageDraft);
  els.favoriteCardOpen.addEventListener('click', openFavoriteCardModal);
  els.favoriteCardMediaOpen.addEventListener('click', openFavoriteCardModal);
  els.categoryOpen.addEventListener('click', openCategoryModal);
  els.categoryOptions.addEventListener('click', (event) => {
    const option = event.target.closest('[data-category]');
    if (option) setFavoriteCategory(option.dataset.category || '');
  });
  els.categoryClear.addEventListener('click', () => setFavoriteCategory(''));
  els.categoryModal.addEventListener('click', (event) => {
    if (event.target.matches('[data-category-modal-close]')) closeCategoryModal();
  });
  const previousReflectLoginUI = window.reflectLoginUI;
  window.reflectLoginUI = function reflectLoginUIWithProfileCard() {
    if (typeof previousReflectLoginUI === 'function') previousReflectLoginUI.apply(this, arguments);
    updateProfileAuthActions();
    // 入力は共通で保ち、認証情報が変わった場合だけプレイ情報を再取得する。
    const activityScope = window.Auth?.verified && window.Auth?.token
      ? `${window.Auth.user?.userId || window.Auth.user?.uid || window.Auth.user?.id || ''}:${window.Auth.token}` : 'guest';
    if (activityScope !== profileActivityAuthScope) {
      profileActivityAuthScope = activityScope;
      window.ProfileCardActivity?.refresh();
    }
    if (profileAuthReady && getDraftOwner() !== draftOwner) draftSwitch = switchImageDraftOwner();
    if (!window.Auth?.user || !window.Auth?.token || !window.Auth?.verified) {
      if (els.loginResult.open) closeLoginResult();
      applyAccountX();
    } else if (pendingLoginAttempt === null && !pendingLoginData) {
      applyAccountX();
      applyAccountPlayerName();
    }
  };
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.categoryModal.hidden) closeCategoryModal();
  });
  renderCategoryOptions();
  if (typeof ResizeObserver === 'function') {
    const previewResizeObserver = new ResizeObserver(queuePreviewFit);
    previewResizeObserver.observe(els.previewStage);
    previewResizeObserver.observe(els.canvas);
    previewResizeObserver.observe(previewPanel);
  } else {
    window.addEventListener('resize', updatePreviewScale);
  }
  window.addEventListener('resize', queuePreviewFit);
  window.addEventListener('scroll', queuePreviewFit, { passive: true });
  window.visualViewport?.addEventListener('resize', queuePreviewFit);
  updatePreviewScale();
  els.favoriteCategoryLabel.textContent = els.favoriteCategory.value;
  els.categoryModalCurrent.textContent = els.favoriteCategory.value || '未選択';
  renderStartedAtOptions();
  els.tags.querySelectorAll('input').forEach((input) => { input.checked = DEFAULT_TAGS.includes(input.value); });
  updatePreview();
  applyAvatarTransform();
  applyAccountPlayerName();
  applyAccountX();
  updateProfileAuthActions();
  scheduleStartedAtOptionsRefresh();
  const profileCardsReady = loadCards();
  els.form.inert = true;
  els.exportButton.disabled = true;
  if (profileAuthReady) draftSwitch = switchImageDraftOwner();
})();
