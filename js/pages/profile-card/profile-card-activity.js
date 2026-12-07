/* プロフィール画像に載せる活動情報。保存・同期は行わず、利用できる現在値を読み取り、画像の表示選択とは分ける。 */
(function () {
  'use strict';
  const ownedInput = document.getElementById('profile-show-owned');
  const completionInput = document.getElementById('profile-show-completion');
  const completionStatus = document.getElementById('profile-completion-status');
  const postsInput = document.getElementById('profile-show-posts');
  const ownedStatus = document.getElementById('profile-owned-status');
  const postsStatus = document.getElementById('profile-posts-status');
  const panel = document.getElementById('profile-card-activity');
  const values = document.getElementById('profile-card-activity-values');
  const refreshButton = document.getElementById('profile-activity-refresh');
  const refreshStatus = document.getElementById('profile-activity-refresh-status');
  const sourceBadge = document.getElementById('profile-activity-source');
  const helpButton = document.getElementById('profile-activity-help-open');
  const helpDialog = document.getElementById('profile-activity-help');
  // ネイティブのモーダルでフォーカスを内部へ限定し、閉じたら入口へ戻す。
  helpButton.addEventListener('click', () => {
    if (helpDialog.open) return;
    helpDialog.showModal();
    helpButton.setAttribute('aria-expanded', 'true');
  });
  document.getElementById('profile-activity-help-close').addEventListener('click', () => helpDialog.close());
  helpDialog.addEventListener('close', () => {
    helpButton.setAttribute('aria-expanded', 'false');
    helpButton.focus({ preventScroll: true });
  });
  helpDialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = Array.from(helpDialog.querySelectorAll('button:not(:disabled), a[href], [tabindex="0"]'));
    const first = controls[0], last = controls[controls.length - 1];
    if (!first) return;
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
  helpDialog.addEventListener('click', event => {
    if (event.target !== helpDialog) return;
    const rect = helpDialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) helpDialog.close();
  });
  let activeRefresh = null, activeScope, activeToken;
  let completionText = '取得中…';
  let ownedText = '取得中…', postsText = '取得中…', sequence = 0, displayScope, lastNotice = '';
  function ensureOwner() {
    const scope = owner();
    if (scope !== displayScope) {
      displayScope = scope;
      ownedText = '取得中…'; completionText = '取得中…'; postsText = '取得中…';
    }
  }
  function getSignature() {
    ensureOwner();
    return [ownedInput.checked ? ownedText : null, completionInput.checked ? completionText : null, owner()?.startsWith('user:') && postsInput.checked ? postsText : null];
  }
  function notify() {
    const signature = JSON.stringify([owner(), ...getSignature()]);
    if (signature === lastNotice) return;
    lastNotice = signature;
    window.dispatchEvent(new Event('profile-card-activity:change'));
  }
  // 画像では読込中の文言だけを短くし、フォーム側の進行表示は維持する。
  function imageStatus(text) { return text === '取得中…' ? '-' : text; }
  // 内訳は数字と単位を一つのまとまりにし、種・枚だけが次行へ落ちないようにする。
  function renderRateStatus(element, text) {
    const match = text.match(/^(.+%)(（\d+\/)(\d+(?:種|枚)）)$/);
    if (!match) { element.textContent = text; return; }
    const rate = document.createElement('span');
    rate.className = 'profile-activity-rate';
    rate.textContent = match[1];
    const counts = document.createElement('span');
    counts.className = 'profile-activity-counts';
    const numerator = document.createElement('span');
    numerator.textContent = match[2];
    const denominator = document.createElement('span');
    denominator.textContent = match[3];
    counts.append(numerator, document.createElement('wbr'), denominator);
    element.replaceChildren(rate, counts);
  }
  function render() {
    ensureOwner();
    renderSourceBadge();
    renderRateStatus(ownedStatus, ownedText);
    renderRateStatus(completionStatus, completionText);
    const loggedIn = owner()?.startsWith('user:');
    postsStatus.textContent = loggedIn ? postsText : 'ログインすると利用できます。';
    postsInput.disabled = !loggedIn;
    values.replaceChildren();
    function addMetric(title, text) {
      const item = document.createElement('div');
      item.className = 'profile-card-activity-owned';
      if (title === '投稿デッキ数') item.classList.add('profile-card-activity-posts');
      const label = document.createElement('span');
      label.textContent = title;
      const number = document.createElement('strong');
      number.textContent = imageStatus(text.split('（')[0]);
      item.append(label, number);
      // 率と同じ確定済み集計文字列から内訳を取り出し、未取得などには数値を補わない。
      const counts = text.match(/（(\d+)\/(\d+)(種|枚)）$/);
      if (counts) {
        const detail = document.createElement('small');
        detail.textContent = '（' + counts[1] + '/' + counts[2] + counts[3] + '）';
        item.append(detail);
      }
      values.append(item);
    }
    // 非表示の指標は数値・属性・ゲージを含め画像DOMへ挿入しない。
    if (ownedInput.checked) addMetric('所持率（種類）', ownedText);
    if (completionInput.checked) addMetric('コンプ率（枚数）', completionText);
    if (loggedIn && postsInput.checked) addMetric('投稿デッキ数', postsText);
    if (!values.childElementCount) values.textContent = '—';
    panel.hidden = false;
  }
  // 共通バッジの見た目を使い、この画面が実際に読んだ所持データの出所を示す。
  function renderSourceBadge() {
    const scope = owner();
    const authPending = !!window.Auth?.token && !window.Auth?.verified;
    const source = authPending || !scope ? 'unknown' : scope.startsWith('user:') ? 'account' : 'local';
    const failed = !scope || /失敗|未確認/.test(ownedText);
    const pending = authPending || ownedText === '取得中…';
    const state = failed ? 'error' : pending ? 'syncing' : source;
    const label = source === 'account' ? 'アカウントデータ' : source === 'local' ? 'ローカルデータ' : 'データ元';
    sourceBadge.className = `data-source-badge is-${state}`;
    sourceBadge.dataset.source = source;
    sourceBadge.dataset.state = failed ? 'error' : pending ? 'loading' : 'ready';
    sourceBadge.textContent = failed ? `${label}取得失敗` : pending ? `${label}確認中` : label;
    sourceBadge.title = source === 'account' ? '所持率・コンプ率は現在のアカウントの所持データを参照します。' : source === 'local' ? '所持率・コンプ率はこの端末の所持データを参照します。' : '利用者とデータ元を確認しています。';
  }
  function owner() {
    const auth = window.Auth;
    if (!auth?.user || !auth?.token || !auth?.verified) return 'guest';
    const id = auth.user.userId || auth.user.uid || auth.user.id;
    return id ? 'user:' + id : null;
  }
  async function ownedRate(loggedIn) {
    let map, registered = false;
    if (loggedIn) {
      // ログイン中は現在アカウントの応答だけを使い、空や失敗を端末データで補わない。
      const base = window.API || window.GAS_API_BASE;
      if (!base || !window.postJSON) throw new Error('取得失敗');
      const result = await window.postJSON(base + '?mode=appDataGet', window.Auth.attachToken({}));
      if (!result?.ok || !result.appData || typeof result.appData !== 'object') throw new Error('取得失敗');
      map = result.appData.ownedCards || result.appData.ownedData || {};
    } else {
      const sync = window.AccountOwnedSync;
      if (sync?.isReady && !sync.isReady()) return { owned: '取得中…', completion: '取得中…' };
      const source = localStorage.getItem('ownedCardsActiveSource');
      // ログアウト処理前のアカウント複製をゲストのデータとして読まない。
      if (source === 'account') {
        map = JSON.parse(localStorage.getItem('ownedCardsGuestLocal') || '{}');
      } else {
        const raw = localStorage.getItem('ownedCards');
        map = raw ? JSON.parse(raw) : {};
        registered = !!localStorage.getItem('ownedCardsUpdatedAt');
      }
    }
    if (!map || Array.isArray(map) || typeof map !== 'object') throw new Error('取得失敗');
    registered = registered || Object.keys(map).length > 0;
    if (!registered) return { owned: '未登録', completion: '未登録' };
    const cards = await window.fetchLatestCards();
    const include = localStorage.getItem('mosurogia_summary_include_unobtainable') === '1';
    const entries = cards.filter(card => card.is_latest && (include || !/コラボ|collab|特殊|special/i.test(String(card.pack_name || ''))));
    if (!entries.length) throw new Error('取得失敗');
    const limits = new Map(entries.map(card => [String(card.cd), card.race === '旧神' ? 1 : 3]));
    // 共有チェッカーを変えず、プロフィールの充足率だけカードごとの必要枚数で上限を設ける。
    const sum = window.calculateOwnedSummary(entries, cd => {
      const value = map[String(cd)];
      return Math.min(limits.get(String(cd)) || 3, Math.max(0, (typeof value === 'number' ? value : value?.normal) | 0));
    });
    return { owned: sum.typePercentText + '%（' + sum.ownedTypes + '/' + sum.totalTypes + '種）',
      completion: sum.percentText + '%（' + sum.owned + '/' + sum.total + '枚）' };
  }
  // 本人の所属は認証付きmine、公開可否は認証なし一覧とのID交差で確認する。
  // 全件を確認できない・途中で件数が変化する場合は、部分件数を表示しない。
  async function postIds(mine, token, stale) {
    const base = window.DECKPOST_API_BASE || window.GAS_API_BASE;
    if (!base || !window.DeckPostApi?.jsonpRequest) throw new Error('未取得');
    const ids = new Set();
    let expected = null, offset = 0;
    for (let page = 0; page < 50; page++) {
      if (stale()) throw new Error('中断');
      const query = new URLSearchParams({ mode: 'list', limit: '100', offset: String(offset), sort: 'new' });
      if (mine) { query.set('mine', '1'); query.set('token', token); }
      const result = await window.DeckPostApi.jsonpRequest(base + '?' + query);
      if (!result || result.ok === false || !Array.isArray(result.items)) throw new Error('取得失敗');
      const total = result.total ?? result.totalCount;
      if (total == null || !/^(0|[1-9]\d*)$/.test(String(total)) || !Number.isSafeInteger(Number(total)) || Number(total) < 0) throw new Error('未取得');
      if (expected !== null && expected !== Number(total)) throw new Error('再取得が必要');
      expected = Number(total);
      if (expected > 5000) throw new Error('未取得（件数上限）');
      for (const item of result.items) {
        const id = String(item.postId || '').trim();
        if (!id || ids.has(id)) throw new Error('未取得');
        ids.add(id);
      }
      offset += result.items.length;
      if (offset === expected) return ids;
      if (!result.items.length || offset > expected) throw new Error('未取得');
    }
    throw new Error('未取得（件数上限）');
  }
  async function refresh() {
    const scope = owner(), token = window.Auth?.token || '';
    if (activeRefresh && activeScope === scope && activeToken === token) return activeRefresh;
    const job = ++sequence;
    activeScope = scope; activeToken = token;
    const stale = () => job !== sequence || scope !== owner() || token !== (window.Auth?.token || '');
    const loggedIn = scope?.startsWith('user:');
    // 同じ利用者の背景確認では確定値を保ち、値が実際に変わったときだけ画像を更新対象にする。
    ensureOwner();
    if (!loggedIn) postsText = '未ログイン';
    render(); notify();
    if (!scope) { ownedText = '利用者未確認'; completionText = '利用者未確認'; postsText = '利用者未確認'; activeRefresh = null; refreshButton.disabled = false; refreshButton.setAttribute('aria-busy', 'false'); refreshStatus.textContent = '利用者を確認できません。'; render(); notify(); return; }
    refreshButton.disabled = true;
    refreshButton.setAttribute('aria-busy', 'true');
    refreshStatus.textContent = '更新中…';
    const tasks = [];
    tasks.push((async () => {
      let text;
      try { text = await ownedRate(loggedIn); } catch (_) { text = { owned: '取得失敗', completion: '取得失敗' }; }
      if (stale()) return;
      ownedText = text.owned; completionText = text.completion; render(); notify();
    })());
    if (loggedIn) tasks.push((async () => {
      let text;
      try {
        const mine = await postIds(true, token, stale);
        const publicIds = mine.size ? await postIds(false, '', stale) : new Set();
        text = [...mine].filter(id => publicIds.has(id)).length + '件';
      } catch (error) { text = ['未取得', '再取得が必要', '未取得（件数上限）'].includes(error.message) ? error.message : '取得失敗'; }
      if (stale()) return;
      postsText = text; render(); notify();
    })());
    activeRefresh = Promise.all(tasks).finally(() => {
      if (job !== sequence) return;
      activeRefresh = null;
      refreshButton.disabled = false;
      refreshButton.setAttribute('aria-busy', 'false');
      const failed = ownedText.includes('失敗') || (loggedIn && /失敗|未取得|再取得/.test(postsText));
      refreshStatus.textContent = failed ? '取得できない項目があります。もう一度再取得してください。' : ownedText === '取得中…' ? '所持データの準備中です。' : '';
      renderSourceBadge();
    });
    return activeRefresh;
  }
  function reflectSelection() { render(); notify(); }
  ownedInput.addEventListener('change', reflectSelection);
  completionInput.addEventListener('change', reflectSelection);
  postsInput.addEventListener('change', reflectSelection);
  window.addEventListener('account-owned-sync:status', refresh);
  window.addEventListener('owned-data:replaced', refresh);
  refreshButton.addEventListener('click', refresh);
  // 別タブで更新した所持情報は、古い生成画像と区別して再取得する。
  window.addEventListener('storage', event => { if (/^(ownedCards|mosurogia_summary_include_unobtainable)/.test(event.key || '')) refresh(); });
  window.ProfileCardActivity = { refresh, render, getSignature };
  render();
})();
