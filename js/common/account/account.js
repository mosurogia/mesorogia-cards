/* =========================
 * js/common/account/account.js
 * - アカウント情報モーダル（開閉/保存/反映）
 * - updateProfile をGASへ送る
 * 依存：
 *   - window.Auth / window.postJSON / window.API（auth-core.js）
 *   - window.normalizeHandle / window.isValidXHandle / window.validatePosterNameOrThrow_（auth-core.js）
 * ========================= */

(function(){
    const accountDraftIds = ['acct-login-name', 'acct-password', 'acct-poster-name', 'acct-x'];
    let accountDraftBaseline = null;
    function readAccountDraft_(){
        return accountDraftIds.map(id => document.getElementById(id)?.value || '');
    }
    function rememberAccountDraft_(){ accountDraftBaseline = readAccountDraft_(); }
    document.addEventListener('account-profile:saved', rememberAccountDraft_);
    function canDiscardAccountDraft_(){
        if (!accountDraftBaseline) return true;
        const current = readAccountDraft_();
        if (current.every((value, index) => value === accountDraftBaseline[index])) return true;
        return window.confirm('保存されていない変更があります。変更を破棄して閉じますか？');
    }
    function closeAccountModal_(){
        if (!canDiscardAccountDraft_()) return false;
        const modal = document.getElementById('accountDataModal');
        if (modal) modal.style.display = 'none';
        accountDraftBaseline = null;
        return true;
    }
    // 共通の閉じるハンドラーより先に判定し、取消時に別ハンドラーで閉じないようにする。
    document.addEventListener('click', (event) => {
        const modal = document.getElementById('accountDataModal');
        if (!modal || modal.style.display === 'none') return;
        if (event.target === modal || event.target.closest?.('[data-close="accountDataModal"]')) {
            event.preventDefault();
            event.stopImmediatePropagation();
            closeAccountModal_();
        }
    }, true);
    document.addEventListener('keydown', (event) => {
        const modal = document.getElementById('accountDataModal');
        if (event.key !== 'Escape' || !modal || modal.style.display === 'none') return;
        const focusedDialog = event.target.closest?.('[role="dialog"], #authLoginModal');
        if (focusedDialog && !modal.contains(focusedDialog)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        closeAccountModal_();
    }, true);

    function ensureAccountDataModal_(){
    if (document.getElementById('accountDataModal')) return;

    const wrap = document.createElement('div');
    wrap.className = 'account-modal';
    wrap.id = 'accountDataModal';
    wrap.style.display = 'none';

    wrap.innerHTML = `
        <form id="account-data-form" class="modal-content account-data-content" role="dialog" aria-modal="true" aria-labelledby="accountModalTitle">
        <div class="account-modal-head">
            <h3 id="accountModalTitle">アカウント設定</h3>
            <button type="button" class="account-close" data-close="accountDataModal" aria-label="閉じる">×</button>
        </div>

        <nav class="account-jump-chips" aria-label="アカウント設定メニュー">
            <button type="button" class="account-jump-chip" data-account-jump="account">アカウント</button>
            <button type="button" class="account-jump-chip" data-account-jump="post">投稿</button>
            <button type="button" class="account-jump-chip" data-account-jump="cardGroups">カードグループ</button>
            <button type="button" class="account-jump-chip" data-account-jump="ownedCards">所持率</button>
            <button type="button" class="account-jump-chip" data-account-jump="savedDecks">保存デッキ</button>
            <button type="button" class="account-jump-chip" data-account-jump="matchResults">戦績</button>
        </nav>

        <div class="account-modal-body account-data-sections">
            <section class="account-data-section account-login-required-section" data-account-loggedout>
            <div class="account-section-head">
                <h4>アカウント連携</h4>
                <span class="account-section-status">未ログイン</span>
            </div>
            <p class="account-login-required-text">
                アカウント情報、投稿、カードグループ、所持率、保存デッキ、戦績はログインすると表示できます。
            </p>
            <div class="account-login-required-actions">
                <button type="button" class="cards-auth-btn primary" data-open="authLoginModal" data-auth-entry="login">ログイン</button>
                <button type="button" class="cards-auth-btn" data-open="authLoginModal" data-auth-entry="signup">新規登録</button>
            </div>
            </section>

            <section class="account-data-section" id="account-section-account" data-account-section="account">
            <div class="account-section-head">
                <h4>アカウント情報</h4>
                <span class="account-section-status" id="account-profile-status">ログイン情報</span>
            </div>
            <dl class="account-data-summary">
                <div><dt>ユーザー名</dt><dd id="acct-current-login">-</dd></div>
                <div>
                    <dt>ユーザーID</dt>
                    <dd class="account-copy-value">
                        <span id="acct-current-user-id">-</span>
                        <button
                            type="button"
                            class="account-copy-btn"
                            id="acct-copy-user-id"
                            aria-label="ユーザーIDをコピー"
                            title="ユーザーIDをコピー"
                        >
                            <img src="./img/copy.webp" alt="">
                        </button>
                    </dd>
                </div>
            </dl>
            <div class="account-field">
                <label for="acct-login-name">新しいユーザー名</label>
                <input id="acct-login-name" name="new-username" type="text" autocomplete="username" placeholder="新しいユーザー名を入力">
            </div>
            <div class="account-field">
                <label for="acct-password">新しいパスワード</label>
                <div class="account-pass-row">
                <input id="acct-password" name="new-password" type="password" autocomplete="new-password" placeholder="※4文字以上">
                <button type="button" class="btn ghost" id="acct-pass-toggle">表示</button>
                </div>
                <small class="account-hint">※ 保存時に現在のパスワード確認を行います</small>
            </div>
            <div class="account-section-actions">
                <button type="submit" class="btn ghost" id="acct-save-btn" disabled>保存</button>
            </div>
            </section>

            <section class="account-data-section" id="account-section-post" data-account-section="post">
            <div class="account-section-head">
                <h4>デッキ投稿情報</h4>
                <button
                    type="button"
                    class="account-section-link"
                    data-account-page="deck-post.html#mine"
                    aria-label="デッキ投稿ページへ移動"
                    title="デッキ投稿ページへ移動"
                >
                    <img src="./img/page-jump.webp" alt="">
                </button>
                <span class="account-section-status" id="account-post-status">投稿データ</span>
            </div>
            <dl class="account-data-summary">
                <div><dt>投稿数</dt><dd id="acct-post-count">-</dd></div>
                <div><dt>いいねしたデッキ数</dt><dd id="acct-liked-deck-count">-</dd></div>
                <div><dt>最終投稿日</dt><dd id="acct-last-posted-at">-</dd></div>
                <div><dt>投稿者名</dt><dd id="acct-current-poster-name">-</dd></div>
                <div><dt>Xアカウント名</dt><dd id="acct-current-x">-</dd></div>
            </dl>
            <small class="account-hint" id="acct-post-profile-hint">※ デッキ投稿に表示される名前とXアカウントです</small>
            <div class="account-field">
                <label for="acct-poster-name">投稿者名</label>
                <input id="acct-poster-name" name="poster-name" type="text" maxlength="24" autocomplete="nickname" placeholder="投稿に表示する名前（任意）">
            </div>
            <div class="account-field">
                <label for="acct-x">Xアカウント</label>
                <div class="X-info">
                <input id="acct-x" name="poster-x" type="text" inputmode="verbatim" placeholder="（@なし可）">
                <button type="button" class="x-link-btn" id="acct-x-open" title="Xプロフィールを開く">X を確認</button>
                </div>
            </div>
            <div class="account-section-actions">
                <button type="submit" class="btn ghost" id="acct-post-save-btn" disabled>保存</button>
            </div>
            </section>

            <section class="account-data-section" id="account-section-cardGroups" data-account-section="cardGroups">
            <div class="account-section-head">
                <h4>カードグループ</h4>
                <button
                    type="button"
                    class="account-section-link"
                    data-account-page="cards.html"
                    aria-label="カード一覧ページへ移動"
                    title="カード一覧ページへ移動"
                >
                    <img src="./img/page-jump.webp" alt="">
                </button>
                <span class="account-section-status" id="acct-card-groups-status">未取得</span>
            </div>
            <dl class="account-data-summary">
                <div><dt>グループ数</dt><dd id="acct-card-groups-count">-</dd></div>
            </dl>
            <div class="account-section-actions">
                <button
                    type="button"
                    class="btn danger account-reset-btn"
                    data-account-reset="cardGroups"
                >
                <span class="account-reset-icon">!</span>
                    カードグループデータリセット
                </button>
            </div>
            </section>

            <section class="account-data-section" id="account-section-ownedCards" data-account-section="ownedCards">
            <div class="account-section-head">
                <h4>所持率データ</h4>
                <button
                    type="button"
                    class="account-section-link"
                    data-account-page="cards.html#checker"
                    aria-label="所持率チェッカーへ移動"
                    title="所持率チェッカーへ移動"
                >
                    <img src="./img/page-jump.webp" alt="">
                </button>
                <span class="account-section-status" id="acct-owned-status">未取得</span>
            </div>
            <dl class="account-data-summary">
                <div><dt>所持カード種類数</dt><dd id="acct-owned-type-count">-</dd></div>
                <div><dt>合計所持枚数</dt><dd id="acct-owned-total-count">-</dd></div>
            </dl>
            <div class="account-section-actions">
                <button type="button" class="btn danger account-reset-btn" data-account-reset="ownedCards">
                    <span class="account-reset-icon">!</span>
                    所持率データリセット
                </button>
            </div>
            </section>

            <section class="account-data-section" id="account-section-savedDecks" data-account-section="savedDecks">
            <div class="account-section-head">
                <h4>保存デッキ</h4>
                <button
                    type="button"
                    class="account-section-link"
                    data-account-page="deckmaker.html#saved-deck"
                    aria-label="保存デッキ一覧へ移動"
                    title="保存デッキ一覧へ移動"
                >
                    <img src="./img/page-jump.webp" alt="">
                </button>
                <span class="account-section-status" id="acct-saved-decks-status">未取得</span>
            </div>
            <dl class="account-data-summary">
                <div><dt>保存デッキ数</dt><dd id="acct-saved-decks-count">-</dd></div>
            </dl>
            <div class="account-section-actions">
                <button type="button" class="btn danger account-reset-btn" data-account-reset="savedDecks">
                    <span class="account-reset-icon">!</span>
                    保存デッキデータリセット
                </button>
            </div>
            </section>

            <section class="account-data-section" id="account-section-matchResults" data-account-section="matchResults">
            <div class="account-section-head">
                <h4>戦績情報</h4>
                <button
                    type="button"
                    class="account-section-link"
                    data-account-page="match-results.html"
                    aria-label="戦績ページへ移動"
                    title="戦績ページへ移動"
                >
                    <img src="./img/page-jump.webp" alt="">
                </button>
                <span class="account-section-status" id="acct-match-results-status">準備中</span>
            </div>
            <dl class="account-data-summary">
                <div><dt>登録戦績数</dt><dd id="acct-match-results-count">-</dd></div>
                <div><dt id="acct-match-winrate-label">勝率</dt><dd id="acct-match-winrate">-</dd></div>
            </dl>
            <div class="account-section-actions">
                <button type="button" class="btn danger account-reset-btn" data-account-reset="matchResults">
                    <span class="account-reset-icon">!</span>
                    戦績データリセット
                </button>
            </div>
            </section>

            <section class="account-data-section account-offline-card-section" id="account-section-offline-cards" aria-labelledby="account-offline-card-title">
            <div class="account-section-head">
                <h4 id="account-offline-card-title">オフラインデータの管理</h4>
                <span class="account-section-status" id="offline-card-save-status">確認用</span>
            </div>

            <div class="account-maintenance-list">
                <div class="account-maintenance-item">
                    <div class="account-maintenance-text">
                        <strong>オフライン用データ</strong>
                        <span>カード画像などをこの端末に保存します。通信量は多めです。</span>
                    </div>
                    <button type="button" class="btn ghost" id="offline-card-save-btn" data-offline-cards-save>
                        カードデータを保存
                    </button>
                </div>
            </div>

            <div class="account-offline-card-status-row">
                <span class="account-offline-card-progress" id="offline-card-save-progress" aria-live="polite"></span>
                <span class="account-offline-card-saved-wrap" id="offline-card-save-date-wrap" hidden>
                    <span class="account-offline-card-saved-at" id="offline-card-save-date"></span>
                    <button type="button" class="account-offline-card-delete" id="offline-card-clear-btn"
                        data-offline-cards-clear aria-label="保存済みカード画像を削除" title="保存済みカード画像を削除">🗑</button>
                </span>
            </div>

            <p class="account-offline-card-error" id="offline-card-save-error" hidden></p>
            </section>

            <section class="account-data-section account-cache-repair-section" id="account-section-cache-repair" aria-labelledby="account-cache-repair-title">
            <div class="account-section-head">
                <h4 id="account-cache-repair-title">不具合修正</h4>
            </div>

            <div class="account-maintenance-list">
                <div class="account-maintenance-item">
                    <div class="account-maintenance-text">
                        <strong>再読み込み</strong>
                        <span>古い不要なファイルなどを削除して再読み込みします。<br>カードデータなどは残ります。</span>
                    </div>
                    <button type="button" class="btn ghost" data-pwa-cache-repair>
                        再読み込み
                    </button>
                </div>
            </div>
            </section>

        </div>

        <div class="account-modal-footer">
            <button type="button" class="account-footer-logout btn ghost" id="account-footer-logout">
                ログアウト
            </button>
            <button type="button" class="btn ghost" data-close="accountDataModal">閉じる</button>
        </div>
        </form>
    `;

    document.body.appendChild(wrap);
    }

    function fillAccountForm_(){
    const user = window.Auth?.user || {};
    const login = document.getElementById('acct-login-name');
    const name = document.getElementById('acct-poster-name');
    const currentUserId = document.getElementById('acct-current-user-id');
        if (currentUserId) {
            currentUserId.textContent = user.userId || '（未取得）';
        }
    const x = document.getElementById('acct-x');
    const pass = document.getElementById('acct-password');
    const saveBtn = document.getElementById('acct-save-btn');

    if (login) {
        login.value = '';
        login.placeholder = user.username ? `現在: ${user.username}` : '（未設定）';
    }
    const currentLogin = document.getElementById('acct-current-login');
    if (currentLogin) currentLogin.textContent = user.username || '（未設定）';

    if (name) {
        name.value = '';
        name.placeholder = user.displayName ? `現在: ${user.displayName}` : '（未設定）';
    }
    const currentName = document.getElementById('acct-current-poster-name');
    if (currentName) currentName.textContent = user.displayName || '（未設定）';

    if (x) {
        x.value = String(user.x || '').replace(/^@/, '');
        x.placeholder = user.x ? `現在: ${user.x}` : '（未設定）';
    }
    const currentX = document.getElementById('acct-current-x');
    if (currentX) currentX.textContent = user.x ? `@${String(user.x).replace(/^@/, '')}` : '（未設定）';

    const postProfileHint = document.getElementById('acct-post-profile-hint');
    if (postProfileHint) {
        postProfileHint.textContent = (!user.displayName || !user.x)
            ? '※ 投稿者名とXアカウント名は未設定でも投稿できますが、軽く入れておくと投稿時の入力が楽になります'
            : '※ デッキ投稿に表示される名前とXアカウントです';
    }

    if (pass) pass.value = '';
    if (saveBtn) saveBtn.disabled = true;
    const postSaveBtn = document.getElementById('acct-post-save-btn');
    if (postSaveBtn) postSaveBtn.disabled = true;
    }

    window.openAccountDataModal = function openAccountDataModal(opts = {}){
    ensureAccountDataModal_();
    const existing = document.getElementById('accountDataModal');
    if (!existing || existing.style.display === 'none') {
        fillAccountForm_();
        rememberAccountDraft_();
    }

    const modal = document.getElementById('accountDataModal');
    if (modal) modal.style.display = 'flex';

    try {
        window.AccountDataManager?.open?.(opts);
    } catch(_) {}
    };


    function openModal(id){ const m = document.getElementById(id); if (m) m.style.display = 'flex'; }
    function closeModal(id){ if (id === 'accountDataModal') return closeAccountModal_(); const m = document.getElementById(id); if (m) m.style.display = 'none'; }
    function getTextByIds_(ids){
        for (const id of ids) {
            const text = (document.getElementById(id)?.textContent || '').trim();
            if (text) return text;
        }
        return '';
    }
    function cleanCampaignTitle_(title){
        return String(title || '')
            .replace(/[（(]\s*\d{4}\/\d{1,2}\/\d{1,2}\s*〜\s*\d{4}\/\d{1,2}\/\d{1,2}\s*[)）]\s*/g, '')
            .trim();
    }
    function formatCampaignDate_(value){
        if (!value) return '';
        const date = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(date.getTime())) return '';
        return window.fmtDate?.(date) || `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
    }
    function getCampaignRangeText_(camp){
        const visibleRange = getTextByIds_(['event-notice-range', 'campaign-info-range', 'campaign-banner-range']);
        if (visibleRange) return visibleRange;

        const startText = formatCampaignDate_(camp?.startAt);
        const endText = formatCampaignDate_(camp?.endAt);
        if (startText && endText) return `${startText}〜${endText}`;
        return startText || endText || '';
    }
    function getCampaignNameText_(camp){
        const visibleName = getTextByIds_(['event-notice-title', 'campaign-info-title', 'campaign-banner-title']);
        if (visibleName) return visibleName;
        return cleanCampaignTitle_(camp?.title) || 'キャンペーン';
    }
    async function prepareCampaignDetailModal_(btn){
        const prevText = (btn?.textContent || '').trim();
        if (btn) {
            btn.disabled = true;
            btn.setAttribute('aria-busy', 'true');
            btn.textContent = '読み込み中…';
        }

        try {
            let camp = null;
            try {
                camp = window.__activeCampaign ||
                    await (window.fetchActiveCampaign?.({ ttlMs: 60000 }) || Promise.resolve(null));
                if (camp) window.__activeCampaign = camp;
            } catch(_) {
                camp = window.__activeCampaign || null;
            }

            try {
                window.setCampaignDetailRules?.(camp);
            } catch(_) {}

            const campaignName = getCampaignNameText_(camp);
            const campaignRange = getCampaignRangeText_(camp);
            const campaignTag = String(camp?.tag || camp?.campaignTag || window.__activeCampaignTag || campaignName || '').trim();

            const $range = document.getElementById('campaignDetailRange');
            if ($range) $range.textContent = campaignRange || '開催期間はキャンペーン告知をご確認ください';

            const $name = document.getElementById('campaignDetailNameInline');
            if ($name) $name.textContent = campaignName;

            if (window.setCampaignDetailTags) window.setCampaignDetailTags(campaignTag ? [campaignTag] : []);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.removeAttribute('aria-busy');
                btn.textContent = prevText || '詳細 ▶';
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        ensureAccountDataModal_();
        const copyUserIdBtn = document.getElementById('acct-copy-user-id');
        if (copyUserIdBtn) {
            copyUserIdBtn.addEventListener('click', async () => {
                const userId = document.getElementById('acct-current-user-id')?.textContent?.trim() || '';

                if (!userId || userId === '-' || userId === '（未取得）') {
                    alert('コピーできるユーザーIDがありません');
                    return;
                }

                try {
                    await navigator.clipboard.writeText(userId);

                    copyUserIdBtn.classList.add('is-copied');
                    copyUserIdBtn.title = 'コピーしました';

                    setTimeout(() => {
                        copyUserIdBtn.classList.remove('is-copied');
                        copyUserIdBtn.title = 'ユーザーIDをコピー';
                    }, 1000);
                } catch (err) {
                    console.error(err);
                    alert('コピーに失敗しました');
                }
            });
        }
        const footerLogoutBtn = document.getElementById('account-footer-logout');
        if (footerLogoutBtn) {
            footerLogoutBtn.addEventListener('click', async () => {
                if (footerLogoutBtn.disabled || !canDiscardAccountDraft_()) return;
                rememberAccountDraft_();
                const prevLabel = footerLogoutBtn.textContent;

                footerLogoutBtn.disabled = true;
                footerLogoutBtn.textContent = 'ログアウト中…';
                footerLogoutBtn.setAttribute('aria-busy', 'true');

                try {
                    await window.Auth?.logout?.();
                    try { window.onDeckPostAuthChanged?.(); } catch(_) {}
                    closeModal('accountDataModal');
                    alert('ログアウトしました');
                } catch (err) {
                    console.error(err);
                    alert('ログアウト失敗: ' + (err?.message || 'unknown'));
                } finally {
                    footerLogoutBtn.disabled = false;
                    footerLogoutBtn.textContent = prevLabel || 'ログアウト';
                    footerLogoutBtn.setAttribute('aria-busy', 'false');
                }
            });
        }


        // モーダル開閉（共通）
        document.querySelectorAll('[data-open]').forEach(btn=>{
        btn.addEventListener('click', async ()=>{
            const id = btn.getAttribute('data-open');
            if (id === 'authLoginModal') {
            const mode = btn.getAttribute('data-auth-entry') || 'login';
            if (typeof window.openAuthModal === 'function') {
                window.openAuthModal(mode);
            } else {
                openModal(id);
            }
            return;
            }

            if (id === 'accountDataModal') {
                window.openAccountDataModal?.({ scope: btn.getAttribute('data-account-scope') || 'all' });
                return;
            }

            if (id === 'campaignDetailModal') {
                await prepareCampaignDetailModal_(btn);
                openModal(id);
                return;
            }

            if (id) openModal(id);
        });
        });

        document.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-close]');
        if (!btn) return;

        const id = btn.getAttribute('data-close');
        if (id) closeModal(id);
        });

        // 新しいパスワードの表示切替
        const passInput = document.getElementById('acct-password');
        const passToggle= document.getElementById('acct-pass-toggle');
        if (passToggle && passInput){
        passToggle.addEventListener('click', ()=>{
            const type = passInput.getAttribute('type') === 'password' ? 'text' : 'password';
            passInput.setAttribute('type', type);
            passToggle.textContent = (type === 'password' ? '表示' : '非表示');
        });
        }

        // X確認（正規化→検証→open）
        const xBtn = document.getElementById('acct-x-open');
        const xInput = document.getElementById('acct-x');
        if (xBtn && xInput){
        xBtn.addEventListener('click', (e)=>{
            e.preventDefault();

            const norm = window.normalizeHandle?.(xInput.value) || '';
            if (norm) xInput.value = norm;

            const user = String(norm || '').replace(/^@/, '').trim();
            if (!user){
            alert('Xアカウント名を入力してください');
            return;
            }
            if (!window.isValidXHandle?.(norm)){
            alert('Xアカウント名が不正です（英数と_、最大15文字）');
            return;
            }
            window.open(`https://x.com/${encodeURIComponent(user)}`, '_blank', 'noopener');
        });
        }

        // 保存ボタン：入力またはXの変更があれば有効
        document.addEventListener('input', () => {
        const $login = document.getElementById('acct-login-name');
        const $pwd   = document.getElementById('acct-password');
        const $pname = document.getElementById('acct-poster-name');
        const $x     = document.getElementById('acct-x');
        const btn    = document.getElementById('acct-save-btn');
        const postBtn = document.getElementById('acct-post-save-btn');
        if (!btn && !postBtn) return;

        const accountAny =
            ($login?.value?.trim()?.length || 0) > 0 ||
            ($pwd  ?.value?.trim()?.length || 0) > 0;
        const postAny =
            ($pname?.value?.trim()?.length || 0) > 0 ||
            String($x?.value || '').trim().replace(/^@/, '') !== String(window.Auth?.user?.x || '').trim().replace(/^@/, '');

        if (btn) btn.disabled = !accountAny;
        if (postBtn) postBtn.disabled = !postAny;
        });
    });
})();

// ===== アカウント保存（共通・一元化） =====
(function setupAccountSaveOnce(){
    if (window.__acctSaveBound) return;
    window.__acctSaveBound = true;

    const API      = window.API;
    const postJSON = window.postJSON;
    const Auth     = window.Auth;

    function buildPayloadFromForm(){
        const curLoginRaw = (document.getElementById('acct-login-name')?.placeholder || '').trim();
        const curLogin    = curLoginRaw.replace(/^現在:\s*/,'').trim();

        const curNameRaw  = (document.getElementById('acct-poster-name')?.placeholder || '').trim();
        const curName     = curNameRaw.replace(/^現在:\s*/,'').trim();

        const curX        = String(Auth?.user?.x || '').trim().replace(/^@/, '');

        const newLogin   = (document.getElementById('acct-login-name')?.value || '').trim();
        const newPass    = (document.getElementById('acct-password')?.value || '').trim();
        const newNameRaw = (document.getElementById('acct-poster-name')?.value || '').trim();
        const newXRaw    = (document.getElementById('acct-x')?.value || '').trim();

        const payload = { loginName: curLogin };

        if (newLogin && newLogin.toLowerCase() !== curLogin.toLowerCase()){
        payload.newLoginName = newLogin.toLowerCase();
        }
        if (newPass){
        payload.newPassword = newPass;
        }

        try {
            window.validatePosterNameOrThrow_(newNameRaw);
        } catch (error) {
            alert(error.message);
            return null;
        }

        let newXNorm = '';
        if (newXRaw){
        const norm = window.normalizeHandle?.(newXRaw) || '';
        if (!window.isValidXHandle?.(norm)){
            alert('Xアカウント名が不正です（英数と_、最大15文字）');
            return null;
        }
        newXNorm = norm.replace(/^@/, '');
        }

        if (newNameRaw && newNameRaw !== curName){
        payload.posterName = newNameRaw;
        }
        if (newXNorm !== curX){
        payload.xAccount = newXNorm;
        }
        return payload;
    }

    function applyResultToForm(resUser){
        const $login = document.getElementById('acct-login-name');
        const $name  = document.getElementById('acct-poster-name');
        const $x     = document.getElementById('acct-x');
        const $pw    = document.getElementById('acct-password');

        const $userId = document.getElementById('acct-current-user-id');
        if ($userId) {
            $userId.textContent = resUser?.userId || '（未取得）';
        }

        if ($login){
        const now = resUser?.username || ($login.placeholder || '').replace(/^現在:\s*/,'').trim();
        $login.value = '';
        $login.placeholder = now ? `現在: ${now}` : '（未設定）';
        const current = document.getElementById('acct-current-login');
        if (current) current.textContent = now || '（未設定）';
        }
        if ($name){
        const now = resUser?.displayName ?? ($name.placeholder || '').replace(/^現在:\s*/,'').trim();
        $name.value = '';
        $name.placeholder = now ? `現在: ${now}` : '（未設定）';
        const current = document.getElementById('acct-current-poster-name');
        if (current) current.textContent = now || '（未設定）';
        }
        if ($x){
        const now = resUser?.x ?? ($x.placeholder || '').replace(/^現在:\s*/,'').trim();
        $x.value = String(now || '').replace(/^@/, '');
        $x.placeholder = now ? `現在: ${now}` : '（未設定）';
        const current = document.getElementById('acct-current-x');
        if (current) current.textContent = now ? `@${String(now).replace(/^@/, '')}` : '（未設定）';
        }
        const postProfileHint = document.getElementById('acct-post-profile-hint');
        if (postProfileHint) {
        const displayName = resUser?.displayName ?? ($name?.placeholder || '').replace(/^現在:\s*/,'').trim();
        const xAccount = resUser?.x ?? ($x?.placeholder || '').replace(/^現在:\s*/,'').trim();
        postProfileHint.textContent = (!displayName || displayName === '（未設定）' || !xAccount || xAccount === '（未設定）')
            ? '※ 投稿者名とXアカウント名は未設定でも投稿できますが、軽く入れておくと投稿時の入力が楽になります'
            : '※ デッキ投稿に表示される名前とXアカウントです';
        }
        if ($pw){ $pw.value = ''; }
        document.dispatchEvent(new Event('account-profile:saved'));
    }

    document.addEventListener('submit', async (ev) => {
        const form = ev.target.closest?.('#account-data-form');
        if (!form) return;

        ev.preventDefault();

        const submitter = ev.submitter?.closest?.('button[type="submit"]');
        const btn = submitter || document.getElementById('acct-save-btn');
        if (!btn) return;

        const payload = buildPayloadFromForm();
        if (!payload) return;

        const keys = Object.keys(payload);
        if (keys.length <= 1){
        alert('新しい変更データを入力してください');
        return;
        }

        const curPw = window.prompt('現在のパスワードを入力してください');
        if (!curPw || !curPw.trim()){
        alert('保存をキャンセルしました');
        return;
        }
        payload.password = curPw.trim();

        const sendBody = (Auth && typeof Auth.attachToken === 'function')
        ? Auth.attachToken(payload)
        : payload;

        btn.disabled = true;
        const keep = btn.textContent;
        btn.textContent = '送信中...';

        let saved = false;
        try{
        const res = await postJSON(`${API}?mode=updateProfile`, sendBody);
        if (!res?.ok) throw new Error(res?.error || 'update failed');

        if (res.user && Auth) {
            Auth._save(res.user, Auth.token);
        }

        try {
            if (typeof window.refreshWhoAmI === 'function') {
            await window.refreshWhoAmI();
            } else if (Auth && typeof Auth.whoami === 'function') {
            await Auth.whoami();
            }
        } catch(_) {}

        const newUser = (Auth && Auth.user) ? Auth.user : (res.user || null);
        applyResultToForm(newUser);
        const accountBtn = document.getElementById('acct-save-btn');
        const postBtn = document.getElementById('acct-post-save-btn');
        if (accountBtn) accountBtn.disabled = true;
        if (postBtn) postBtn.disabled = true;

        window.reflectLoginUI?.();
        window.AccountDataManager?.refresh?.();

        saved = true;
        alert('アカウント情報を更新しました');
        }catch(err){
        console.error(err);
        alert('保存に失敗しました：' + err.message);
        }finally{
        btn.disabled = saved;
        btn.textContent = keep;
        }
    });
})();

// ======================================
//  マイ投稿用: whoami → ユーザー名反映
// ======================================
window.refreshWhoAmI = window.refreshWhoAmI || async function refreshWhoAmI(){
    if (!window.Auth) return;

    const span = document.getElementById('mine-login-username');
    const note = document.querySelector('.mine-login-note');

    const res = await window.Auth.whoami();
    const loggedIn = !!(res && res.ok && res.user);

    if (span){
        span.textContent = loggedIn
        ? (res.user.displayName || res.user.username || 'ログイン中')
        : '未ログイン';
    }

    if (note){
        note.style.display = loggedIn ? 'none' : '';
    }
};
