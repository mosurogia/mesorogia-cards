/* =========================
 * js/common/ui/header-menu.js
 * - 共通ヘッダーの探索メニューを制御
 * ========================= */
(function () {
    'use strict';

    // 自己紹介カードだけを新着対象にし、閲覧済みなら通知を消す。
    const PROFILE_SEEN_KEY = 'mesorogia:profile-card:launch-seen';
    let profileSeen = false;

    function updateMenuNotice() {
        const pageName = window.location.pathname.split('/').pop();
        profileSeen = profileSeen || pageName === 'profile-card.html';
        try {
            profileSeen = profileSeen || window.localStorage.getItem(PROFILE_SEEN_KEY) === '1';
            if (pageName === 'profile-card.html') window.localStorage.setItem(PROFILE_SEEN_KEY, '1');
        } catch (_) {
            // 保存が制限されている場合は、このページ内の閲覧状態を使う。
        }
        // ヘッダーと情報タブの通知を、自己紹介カードの閲覧状態へ揃える。
        document.documentElement.classList.toggle('has-info-news', !profileSeen);
        document.documentElement.classList.toggle('has-header-menu-news', !profileSeen);
        const unreadNames = [];
        if (!profileSeen) unreadNames.push('プロフィール');
        const label = document.querySelector('.header-menu-button--new .sr-only');
        if (label?.closest('.header-menu-button--sidebar')) {
            label.textContent = unreadNames.length
                ? `メニュー・アカウント（新着：${unreadNames.join('、')}）`
                : 'メニュー・アカウント';
        } else if (label) label.textContent = unreadNames.length
            ? `探索・情報メニュー（新着：${unreadNames.join('、')}）`
            : '探索・情報メニュー';
    }

    updateMenuNotice();
    window.addEventListener('pageshow', updateMenuNotice);
    window.addEventListener('storage', (event) => {
        if (event.key === PROFILE_SEEN_KEY || event.key === null) updateMenuNotice();
    });

    function getMenu(root) {
        return root?.querySelector('.header-menu-panel');
    }

    function getButton(root) {
        return root?.querySelector('.header-menu-button');
    }

    function closeMenu(root) {
        const menu = getMenu(root);
        const button = getButton(root);
        if (menu) menu.hidden = true;
        if (button) button.setAttribute('aria-expanded', 'false');
    }

    function closeOtherMenus(currentRoot) {
        document.querySelectorAll('[data-header-dropdown]').forEach((root) => {
            if (root !== currentRoot) closeMenu(root);
        });
    }

    function toggleMenu(root) {
        const menu = getMenu(root);
        const button = getButton(root);
        if (!menu || !button) return;

        const willOpen = menu.hidden;
        closeOtherMenus(root);
        menu.hidden = !willOpen;
        button.setAttribute('aria-expanded', String(willOpen));
    }

    function runAppAction(action) {
        if (action === 'install') {
            if (typeof window.MesorogiaPwaInstall?.open === 'function') {
                window.MesorogiaPwaInstall.open();
            } else {
                alert('ブラウザのメニューからホーム画面に追加してください。');
            }
            return;
        }
    }

    function updateHeaderLogoTitle() {
        const header = document.querySelector('.main-header');
        const title = header?.querySelector('.header-logo-title');
        const nav = header?.querySelector('.header-nav');
        if (!header || !title || !nav) return;

        header.classList.remove('is-header-logo-title-hidden');

        if (window.matchMedia('(max-width: 560px)').matches) {
            header.classList.add('is-header-logo-title-hidden');
            return;
        }

        const titleRect = title.getBoundingClientRect();
        const navRect = nav.getBoundingClientRect();
        const headerRect = header.getBoundingClientRect();
        const hasHorizontalOverflow = header.scrollWidth > Math.ceil(header.clientWidth + 1);
        const touchesNav = titleRect.right + 8 > navRect.left;
        const outsideHeader = titleRect.right > headerRect.right - 4;

        if (hasHorizontalOverflow || touchesNav || outsideHeader) {
            header.classList.add('is-header-logo-title-hidden');
        }
    }

    function bindHeaderLogoTitle() {
        let frameId = 0;
        const requestUpdate = () => {
            if (frameId) cancelAnimationFrame(frameId);
            frameId = requestAnimationFrame(() => {
                frameId = 0;
                updateHeaderLogoTitle();
            });
        };

        requestUpdate();
        window.addEventListener('resize', requestUpdate);
        window.addEventListener('load', requestUpdate);

        const account = document.querySelector('.main-header .header-account');
        if (account && typeof MutationObserver === 'function') {
            new MutationObserver(requestUpdate).observe(account, {
                childList: true,
                subtree: true,
                characterData: true
            });
        }
    }

    // プロフィールは認証状態に依存しない探索メニューへ集約する。
    function addProfileLinks() {
        document.querySelectorAll('.header-explore-menu .header-menu-panel').forEach((menu) => {
            const glossary = Array.from(menu.querySelectorAll('a')).find((link) =>
                new URL(link.href).pathname.endsWith('/glossary.html'));
            if (!glossary) return;
            const profileLinks = Array.from(menu.querySelectorAll('a')).filter((link) =>
                new URL(link.href).pathname.endsWith('/profile-card.html'));
            const link = profileLinks.shift() || document.createElement('a');
            profileLinks.forEach((duplicate) => duplicate.remove());
            link.setAttribute('role', 'menuitem');
            link.href = new URL('profile-card.html', glossary.href).href;
            link.innerHTML = '<span>プロフィール</span><span class="header-menu-badge">NEW</span>';
            if (window.location.pathname.endsWith('/profile-card.html')) link.setAttribute('aria-current', 'page');
            glossary.after(link);
        });
    }

    // 主要ページはヘッダーに加え、サイドバーからも開けるようにする。
    function addSidebarMainLinks(panel) {
        const home = panel.querySelector('a[href="index.html"]');
        if (!home) return;

        const pageName = window.location.pathname.split('/').pop();
        const pages = [
            ['cards.html', '図鑑', 'cards.html#checker', '所持データ', 'owned-data'],
            ['deckmaker.html', 'デッキメーカー', 'deckmaker.html#saved-deck', '保存デッキ', 'saved-deck'],
            ['deck-post.html', 'デッキ投稿', 'deck-post.html#mine', 'マイ投稿', 'mine-posts']
        ];
        const links = document.createDocumentFragment();
        pages.forEach(([href, name, subHref, subName, action]) => {
            const link = document.createElement('a');
            link.href = href;
            link.textContent = name;
            if (pageName === href) link.setAttribute('aria-current', 'page');

            const subLink = document.createElement('a');
            subLink.href = subHref;
            subLink.textContent = subName;
            subLink.className = 'header-sidebar-subpage';
            subLink.dataset.headerAction = action;
            subLink.hidden = true;
            links.append(link, subLink);
        });
        home.after(links);

        const matchResults = document.createElement('a');
        matchResults.href = 'match-results.html';
        matchResults.textContent = '戦績';
        if (pageName === 'match-results.html') matchResults.setAttribute('aria-current', 'page');
        const badge = document.createElement('span');
        badge.className = 'header-menu-badge header-sidebar-login-badge';
        badge.textContent = 'ログイン必須';
        matchResults.append(badge);
        const profile = Array.from(panel.querySelectorAll('a')).find((link) =>
            new URL(link.href).pathname.endsWith('/profile-card.html'));
        if (profile) profile.after(matchResults);
        else panel.append(matchResults);
    }

    // 既存のページ用アイコンを使い、未整備の項目だけ共通の線画を添える。
    function addSidebarPageIcons(panel) {
        const imageByPage = {
            'cards.html': 'header_icon_1.webp',
            'deckmaker.html': 'header_icon_2.webp',
            'deck-post.html': 'header_icon_3.webp',
            'match-results.html': 'header_icon_4.webp',
            'tier.html': 'header_icon_5.webp',
            'glossary.html': 'header_icon_6.webp',
            'profile-card.html': 'header_icon_7.webp',
            install: 'appicon_192.webp'
        };
        const shapeByItem = {
            'index.html': 'M3 11 12 4l9 7M5 10v10h5v-5h4v5h5V10',
            feedback: 'M4 4h16v12H9l-5 4zM8 8h8m-8 4h5',
            subpage: 'M6 5v8a2 2 0 0 0 2 2h10m-3-3 3 3-3 3',
            planned: 'M4 6h3c4 0 6 12 10 12h3m-3-3 3 3-3 3M4 18h3c4 0 6-12 10-12h3m-3-3 3 3-3 3',
            page: 'M6 3h8l4 4v14H6zM9 12h6m-6 4h6'
        };

        panel.querySelectorAll(':scope > a, :scope > button').forEach((item) => {
            const key = item.classList.contains('header-sidebar-subpage') ? 'subpage'
                : item.hasAttribute('data-header-disabled-link') ? 'planned'
                : item.hasAttribute('data-header-feedback') ? 'feedback'
                : item.getAttribute('data-header-app-action') || new URL(item.href, document.baseURI).pathname.split('/').pop();
            const badge = item.querySelector('.header-menu-badge');
            const label = document.createElement('span');
            label.className = 'header-sidebar-page-label';
            Array.from(item.childNodes).forEach((node) => {
                if (node !== badge) label.append(node);
            });
            const icon = document.createElement('span');
            icon.className = 'header-sidebar-page-icon';
            icon.setAttribute('aria-hidden', 'true');
            if (imageByPage[key]) {
                const img = document.createElement('img');
                img.src = `img/${imageByPage[key]}`;
                img.alt = '';
                icon.append(img);
            } else {
                const ns = 'http://www.w3.org/2000/svg';
                const svg = document.createElementNS(ns, 'svg');
                svg.setAttribute('viewBox', '0 0 24 24');
                svg.setAttribute('fill', 'none');
                svg.setAttribute('stroke', 'currentColor');
                svg.setAttribute('stroke-width', '1.75');
                svg.setAttribute('stroke-linecap', 'round');
                svg.setAttribute('stroke-linejoin', 'round');
                const path = document.createElementNS(ns, 'path');
                path.setAttribute('d', shapeByItem[key] || shapeByItem.page);
                svg.append(path);
                icon.append(svg);
            }
            item.replaceChildren(icon, label, ...(badge ? [badge] : []));
        });
    }

    // ページ移動ではない導線を一覧の下に分ける。
    function buildSidebarTools(panel) {
        const tools = document.createElement('nav');
        tools.className = 'header-menu-panel header-sidebar-tools';
        tools.setAttribute('aria-label', 'アプリとご意見');

        const install = panel.querySelector('[data-header-app-action="install"]') || document.createElement('button');
        install.type = 'button';
        install.dataset.headerAppAction = 'install';
        install.textContent = 'アプリ版の案内';
        tools.append(install);

        const feedbackSource = document.querySelector('.footer-link[href="https://forms.gle/qXwEivHAkVBqmZVt7"]');
        if (feedbackSource) {
            const feedback = document.createElement('a');
            feedback.href = feedbackSource.href;
            feedback.target = '_blank';
            feedback.rel = 'noopener noreferrer';
            feedback.dataset.headerFeedback = '';
            feedback.textContent = 'ご意見・ご要望';
            tools.append(feedback);
        }

        addSidebarPageIcons(tools);
        return tools;
    }

    // 既存のリンクと認証欄を移し、ページごとの内容は変更しない。
    function mountSidebar() {
        const root = document.querySelector('.main-header .header-explore-menu');
        const nav = getMenu(root);
        const trigger = getButton(root);
        if (!nav || !trigger || typeof HTMLDialogElement === 'undefined' ||
            typeof HTMLDialogElement.prototype.showModal !== 'function') return;

        const dialog = document.createElement('dialog');
        dialog.id = 'header-sidebar';
        dialog.className = 'header-sidebar';
        dialog.setAttribute('aria-label', 'サイトメニュー');
        dialog.innerHTML = `
            <div class="header-sidebar-heading">
                <button type="button" class="header-sidebar-close" aria-label="メニューを閉じる" autofocus>×</button>
            </div>
        `;

        const links = document.createElement('nav');
        links.setAttribute('aria-label', 'ページ一覧');
        nav.removeAttribute('role');
        nav.querySelectorAll('[role="menuitem"]').forEach((item) => item.removeAttribute('role'));
        addSidebarMainLinks(nav);
        const sidebarTools = buildSidebarTools(nav);
        addSidebarPageIcons(nav);
        links.append(nav);
        const account = trigger.closest('.main-header').querySelector('[data-header-auth]');
        if (account) {
            const section = document.createElement('section');
            section.className = 'header-sidebar-account';
            section.setAttribute('aria-labelledby', 'header-sidebar-account-name');
            section.append(account);
            dialog.append(section);
        }
        dialog.append(links, sidebarTools);
        document.body.append(dialog);
        nav.hidden = false;

        if (account) {
            trigger.classList.add('header-menu-button--sidebar');
            trigger.insertAdjacentHTML('afterbegin', `
                <span class="header-sidebar-account-mark" aria-hidden="true">
                    <svg class="header-sidebar-account-icon" width="14" height="14" viewBox="0 0 24 24"
                         fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"
                         focusable="false">
                        <circle cx="12" cy="7" r="4"/>
                        <path d="M4 21v-2a8 8 0 0 1 16 0v2"/>
                    </svg>
                    <span class="header-sidebar-account-check">✓</span>
                </span>
            `);
            const statusLabel = document.createElement('span');
            statusLabel.className = 'sr-only header-sidebar-auth-state';
            trigger.append(statusLabel);
            updateMenuNotice();
        }
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.setAttribute('aria-controls', dialog.id);
        function closeSidebar() {
            if (!dialog.open) return;
            dialog.close();
            document.documentElement.classList.remove('is-header-sidebar-open');
            trigger.setAttribute('aria-expanded', 'false');
            trigger.focus();
        }

        trigger.addEventListener('click', (event) => {
            event.preventDefault();
            if (dialog.open) return closeSidebar();
            dialog.showModal();
            document.documentElement.classList.add('is-header-sidebar-open');
            trigger.setAttribute('aria-expanded', 'true');
        });

        dialog.addEventListener('cancel', (event) => {
            event.preventDefault();
            closeSidebar();
        });

        // 既存の認証・アプリ起動処理より先に閉じ、モーダルを重ねない。
        dialog.addEventListener('click', (event) => {
            if (event.target === dialog) {
                const rect = dialog.getBoundingClientRect();
                if (event.clientX < rect.left || event.clientX >= rect.right ||
                    event.clientY < rect.top || event.clientY >= rect.bottom) closeSidebar();
                return;
            }
            if (event.target.closest('[data-header-disabled-link], [data-header-action="logout"]')) return;
            if (event.target.closest('.header-sidebar-close, a[href], [data-header-action], [data-header-app-action]')) {
                closeSidebar();
            }
        }, true);
        window.addEventListener('pagehide', closeSidebar);
    }

    function bindEvents() {
        document.querySelectorAll('.header-explore-menu .header-menu-button').forEach((button) => button.classList.add('header-menu-button--new'));
        updateMenuNotice();
        addProfileLinks();
        mountSidebar();
        bindHeaderLogoTitle();

        document.addEventListener('click', (event) => {
            const disabledLink = event.target.closest('[data-header-disabled-link]');
            if (disabledLink) {
                event.preventDefault();
                return;
            }

            const appActionButton = event.target.closest('[data-header-app-action]');
            if (appActionButton) {
                event.preventDefault();
                const root = appActionButton.closest('[data-header-dropdown]');
                closeMenu(root);
                runAppAction(appActionButton.getAttribute('data-header-app-action'));
                return;
            }

            const button = event.target.closest('.header-menu-button');
            if (button) {
                const root = button.closest('[data-header-dropdown]');
                if (!root) return;
                event.preventDefault();
                toggleMenu(root);
                return;
            }

            const root = event.target.closest('[data-header-dropdown]');
            if (root && event.target.closest('.header-menu-panel a')) closeMenu(root);
            if (!root) {
                document.querySelectorAll('[data-header-dropdown]').forEach(closeMenu);
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            document.querySelectorAll('[data-header-dropdown]').forEach((root) => {
                if (!getMenu(root)?.hidden) { closeMenu(root); getButton(root)?.focus(); }
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindEvents, { once: true });
    } else {
        bindEvents();
    }
})();
