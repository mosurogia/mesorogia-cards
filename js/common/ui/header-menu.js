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

    // 既存のページ用アイコンを使い、未整備の項目だけ共通の線画を添える。
    function addSidebarPageIcons(panel) {
        const imageByPage = {
            'tier.html': 'header_icon_5.webp',
            'glossary.html': 'header_icon_6.webp',
            'profile-card.html': 'header_icon_7.webp',
            install: 'appicon_192.webp'
        };
        const shapeByItem = {
            'index.html': 'M3 11 12 4l9 7M5 10v10h5v-5h4v5h5V10',
            planned: 'M4 6h3c4 0 6 12 10 12h3m-3-3 3 3-3 3M4 18h3c4 0 6-12 10-12h3m-3-3 3 3-3 3',
            page: 'M6 3h8l4 4v14H6zM9 12h6m-6 4h6'
        };

        panel.querySelectorAll(':scope > a, :scope > button').forEach((item) => {
            const key = item.hasAttribute('data-header-disabled-link') ? 'planned'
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
        addSidebarPageIcons(nav);
        links.append(nav);
        const account = trigger.closest('.main-header').querySelector('[data-header-auth]');
        if (account) {
            const section = document.createElement('section');
            section.className = 'header-sidebar-account';
            section.setAttribute('aria-labelledby', 'header-sidebar-account-title');
            const title = document.createElement('h3');
            title.id = 'header-sidebar-account-title';
            title.textContent = 'アカウント';
            section.append(title, account);
            dialog.append(section);
        }
        dialog.append(links);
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
            if (event.target.closest('[data-header-disabled-link]')) return;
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
