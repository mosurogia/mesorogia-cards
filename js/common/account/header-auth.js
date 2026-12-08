/* =========================
 * js/common/account/header-auth.js
 * - 全ページ共通ヘッダーのアカウント導線
 * - 認証本体は auth-core.js / auth-ui.js を流用
 * ========================= */
(function(){
    'use strict';

    const Auth = window.Auth;
    const MENU_ID = 'header-auth-menu';

    function isLoggedIn(){
        return !!(Auth?.user && Auth?.token && Auth?.verified);
    }

    function getUserLabel(){
        const user = Auth?.user || {};
        return user.displayName || user.username || 'ユーザー';
    }

    function openModal(id){
        const modal = document.getElementById(id);
        if (modal) modal.style.display = 'flex';
    }

    function fillAccountForm(){
        const user = Auth?.user || {};
        const login = document.getElementById('acct-login-name');
        const name = document.getElementById('acct-poster-name');
        const x = document.getElementById('acct-x');

        if (login) {
            login.value = '';
            login.placeholder = user.username ? `現在: ${user.username}` : '（未設定）';
        }
        if (name) {
            name.value = '';
            name.placeholder = user.displayName ? `現在: ${user.displayName}` : '（未設定）';
        }
        if (x) {
            x.value = '';
            x.placeholder = user.x ? `現在: ${user.x}` : '（未設定）';
        }
    }

    function closeMenu(root){
        if (root?.closest('.header-sidebar')) return;
        const menu = root?.querySelector('.header-auth-menu');
        const button = root?.querySelector('.header-auth-user');
        if (menu) menu.hidden = true;
        if (button) button.setAttribute('aria-expanded', 'false');
    }

    function toggleMenu(root){
        const menu = root?.querySelector('.header-auth-menu');
        const button = root?.querySelector('.header-auth-user');
        if (!menu || !button) return;

        const willOpen = menu.hidden;
        menu.hidden = !willOpen;
        button.setAttribute('aria-expanded', String(willOpen));
    }

    function render(){
        const loggedIn = isLoggedIn();
        document.querySelectorAll('.header-sidebar-login-badge').forEach((badge) => {
            badge.hidden = loggedIn;
        });
        document.querySelectorAll('.header-sidebar-subpage').forEach((link) => {
            link.hidden = !loggedIn;
        });
        // 認証済みかどうかを、サイドバーを開く前にも確認できるようにする。
        document.querySelectorAll('.header-menu-button--sidebar').forEach((button) => {
            button.classList.toggle('is-header-authenticated', loggedIn);
            const label = button.querySelector('.header-sidebar-auth-state');
            const status = loggedIn ? 'ログイン済み' : '未ログイン';
            if (label) label.textContent = status;
            button.title = status;
        });
        document.querySelectorAll('[data-header-auth]').forEach((root, index) => {
            const inSidebar = !!root.closest('.header-sidebar');
            const menuId = `${MENU_ID}-${index + 1}`;

            if (!loggedIn) {
                if (inSidebar) {
                    root.innerHTML = `
                        <h3 class="header-auth-name" id="header-sidebar-account-name">アカウント</h3>
                        <div class="header-sidebar-auth-actions">
                            <button type="button" class="header-auth-login" data-header-action="login">ログイン</button>
                            <button type="button" class="header-auth-signup" data-header-action="signup">新規登録</button>
                        </div>
                    `;
                    return;
                }
                root.innerHTML = `
                    <button type="button" class="header-auth-login" data-header-action="login" aria-label="ログイン">
                        ログイン
                    </button>
                `;
                return;
            }

            root.innerHTML = `
                <div class="header-auth-dropdown">
                    ${inSidebar ? '<h3 class="header-auth-name" id="header-sidebar-account-name"></h3>' : `
                    <button type="button" class="header-auth-user" aria-label="アカウントメニュー" aria-haspopup="true" aria-expanded="false" aria-controls="${menuId}">
                        <span aria-hidden="true">👤</span>
                        <span class="header-auth-name"></span>
                    </button>`}
                    <div class="header-auth-menu" id="${menuId}" ${inSidebar ? '' : 'role="menu" hidden'}>
                        <button type="button" role="menuitem" data-header-action="account">アカウントデータ</button>
                        <a role="menuitem" href="cards.html#checker" data-header-action="owned-data">所持データ</a>
                        <a role="menuitem" href="deckmaker.html#saved-deck" data-header-action="saved-deck">保存デッキ</a>
                        <a role="menuitem" href="match-results.html" data-header-action="match-results">戦績ページへ</a>
                        <a role="menuitem" href="deck-post.html#mine" data-header-action="mine-posts">マイ投稿</a>
                        <button type="button" role="menuitem" class="header-auth-logout" data-header-action="logout">ログアウト</button>
                    </div>
                </div>
            `;
            root.querySelector('.header-auth-name').textContent = getUserLabel();
            if (inSidebar) {
                // サイドバーのアカウント欄には設定とログアウトだけを残す。
                const menu = root.querySelector('.header-auth-menu');
                const settings = menu.querySelector('[data-header-action="account"]');
                const logoutButton = menu.querySelector('[data-header-action="logout"]');
                const actions = document.createElement('div');
                actions.className = 'header-sidebar-auth-actions';
                settings.removeAttribute('role');
                logoutButton.removeAttribute('role');
                settings.textContent = 'アカウント設定';
                actions.append(settings, logoutButton);
                menu.replaceWith(actions);
            }
        });
    }

    async function logout(root){
        const button = root?.querySelector('[data-header-action="logout"]');
        if (button) {
            button.disabled = true;
            button.textContent = 'ログアウト中…';
        }

        try {
            await Auth?.logout?.();
            try { window.onDeckPostAuthChanged?.(); } catch(_) {}
            closeMenu(root);
            if (root?.closest('.header-sidebar[open]')) {
                root.querySelector('[data-header-action="login"]')?.focus({ preventScroll: true });
            }
            alert('ログアウトしました');
        } catch(e) {
            alert('ログアウト失敗：' + (e?.message || 'unknown'));
            if (button) {
                button.disabled = false;
                button.textContent = 'ログアウト';
            }
        }
    }

    function openSavedDeck(){
        const target = document.getElementById('saved-deck');
        const tab = document.getElementById('tab2');
        if (target && tab && typeof window.switchTab === 'function') {
            window.switchTab('edit', tab);
            setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
        }
    }

    function openMinePosts(){
        const mineBtn = document.getElementById('toMineBtn');
        if (mineBtn) {
            mineBtn.click();
        }
    }

    function handleRouteHash(){
        const hash = location.hash;
        if (hash === '#saved-deck') {
            openSavedDeck();
            return;
        }
        if (hash === '#mine') {
            openMinePosts();
        }
    }

    function bindEvents(){
        document.addEventListener('click', (event) => {
            const root = event.target.closest('[data-header-auth]') ||
                event.target.closest('.header-sidebar-subpage')?.closest('.header-sidebar')?.querySelector('[data-header-auth]');
            const actionEl = event.target.closest('[data-header-action], .header-auth-user');

            if (!root || !actionEl) {
                document.querySelectorAll('[data-header-auth]').forEach(closeMenu);
                return;
            }

            if (actionEl.classList.contains('header-auth-user')) {
                event.preventDefault();
                toggleMenu(root);
                return;
            }

            const action = actionEl.getAttribute('data-header-action');
            if (action === 'login' || action === 'signup') {
                event.preventDefault();
                if (typeof window.openAuthModal === 'function') {
                    window.openAuthModal(action);
                } else {
                    window.setAuthModalMode?.(action);
                    openModal('authLoginModal');
                }
                return;
            }

            if (action === 'account') {
                event.preventDefault();

                if (typeof window.openAccountDataModal === 'function') {
                    window.openAccountDataModal({ scope: 'all' });
                } else {
                    openModal('accountDataModal');
                }

                closeMenu(root);
                return;
            }

            if (action === 'logout') {
                event.preventDefault();
                logout(root);
                return;
            }

            if (action === 'saved-deck' && location.pathname.endsWith('/deckmaker.html')) {
                event.preventDefault();
                closeMenu(root);
                openSavedDeck();
                return;
            }

            if (action === 'mine-posts' && location.pathname.endsWith('/deck-post.html')) {
                event.preventDefault();
                closeMenu(root);
                openMinePosts();
                return;
            }

            closeMenu(root);
        });

        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            document.querySelectorAll('[data-header-auth]').forEach(closeMenu);
        });
    }

    function chainReflectLoginUI(){
        const prev = window.reflectLoginUI;
        window.reflectLoginUI = function reflectLoginUIWithHeader(){
            if (typeof prev === 'function') prev.apply(this, arguments);
            render();
        };
    }

    window.addEventListener('DOMContentLoaded', () => {
        chainReflectLoginUI();
        bindEvents();
        render();
        setTimeout(handleRouteHash, 0);
    });
})();
