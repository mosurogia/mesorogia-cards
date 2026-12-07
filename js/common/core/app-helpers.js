/* =========================
 * js/common/core/app-helpers.js
 * - UI寄りの共通機能 / API / footer 等
 * ========================= */

// ========================
// ページトップ移動ボタン
// ========================
window.scrollToTop = window.scrollToTop || function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

// ========================
// data-source-badge ツールチップ
// ========================
(function () {
    let tooltipEl = null;
    let tooltipTarget = null;
    let longPressTimer = 0;
    let longPressTarget = null;
    let longPressPoint = null;
    let suppressClickTarget = null;

    function ensureTooltipEl_() {
        if (tooltipEl && document.body.contains(tooltipEl)) return tooltipEl;
        const el = document.createElement('div');
        el.id = 'data-source-badge-tooltip';
        el.setAttribute('role', 'tooltip');
        document.body.appendChild(el);
        tooltipEl = el;
        return el;
    }

    function hideTooltip_() {
        tooltipTarget = null;
        const el = tooltipEl || document.getElementById('data-source-badge-tooltip');
        if (!el) return;
        el.classList.remove('is-show');
        el.textContent = '';
    }

    function positionTooltip_(anchor) {
        const el = ensureTooltipEl_();
        const rect = anchor.getBoundingClientRect();
        const gap = 8;
        const margin = 12;
        const maxWidth = Math.min(280, Math.max(160, window.innerWidth - margin * 2));
        el.style.width = `${maxWidth}px`;
        el.style.maxWidth = `${Math.max(160, window.innerWidth - margin * 2)}px`;

        const tipRect = el.getBoundingClientRect();
        const left = Math.min(
            Math.max(margin, rect.left),
            Math.max(margin, window.innerWidth - tipRect.width - margin)
        );
        const topAbove = rect.top - tipRect.height - gap;
        const topBelow = rect.bottom + gap;
        const top = topAbove >= margin
            ? topAbove
            : Math.min(topBelow, Math.max(margin, window.innerHeight - tipRect.height - margin));

        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
    }

    function showTooltip_(anchor) {
        const text = String(anchor?.dataset?.tooltip || '').trim();
        if (!text) return;
        tooltipTarget = anchor;
        const el = ensureTooltipEl_();
        el.textContent = text;
        positionTooltip_(anchor);
        el.classList.add('is-show');
    }

    function clearLongPress_() {
        if (longPressTimer) {
            window.clearTimeout(longPressTimer);
            longPressTimer = 0;
        }
        longPressTarget = null;
        longPressPoint = null;
    }

    function bindTooltip_() {
        if (document.body.dataset.dataSourceTooltipBound === '1') return;
        document.body.dataset.dataSourceTooltipBound = '1';

        document.addEventListener('mouseover', (e) => {
            const target = e.target.closest('.data-source-badge[data-tooltip]');
            if (!target) return;
            showTooltip_(target);
        });

        document.addEventListener('mouseout', (e) => {
            const target = e.target.closest('.data-source-badge[data-tooltip]');
            if (!target) return;
            if (target.contains(e.relatedTarget)) return;
            hideTooltip_();
        });

        document.addEventListener('focusin', (e) => {
            const target = e.target.closest('.data-source-badge[data-tooltip]');
            if (!target) return;
            showTooltip_(target);
        });

        document.addEventListener('focusout', (e) => {
            const target = e.target.closest('.data-source-badge[data-tooltip]');
            if (!target) return;
            if (target.contains(e.relatedTarget)) return;
            hideTooltip_();
        });

        document.addEventListener('pointerdown', (e) => {
            const target = e.target.closest('.data-source-badge[data-tooltip]');
            if (target) {
                if (e.pointerType !== 'mouse') {
                    clearLongPress_();
                    longPressTarget = target;
                    longPressPoint = { x: e.clientX, y: e.clientY };
                    longPressTimer = window.setTimeout(() => {
                        suppressClickTarget = target;
                        showTooltip_(target);
                        clearLongPress_();
                    }, 560);
                }
                return;
            }
            hideTooltip_();
        });

        document.addEventListener('pointermove', (e) => {
            if (!longPressTarget || !longPressPoint) return;
            const moved = Math.hypot(e.clientX - longPressPoint.x, e.clientY - longPressPoint.y);
            if (moved > 10) clearLongPress_();
        }, { passive: true });

        document.addEventListener('pointerup', clearLongPress_);
        document.addEventListener('pointercancel', clearLongPress_);

        document.addEventListener('click', (e) => {
            if (!suppressClickTarget) return;
            if (!suppressClickTarget.contains(e.target)) {
                suppressClickTarget = null;
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            suppressClickTarget = null;
        }, true);

        document.addEventListener('contextmenu', (e) => {
            const target = e.target.closest('.data-source-badge[data-tooltip]');
            if (!target || target !== tooltipTarget) return;
            e.preventDefault();
        });

        document.addEventListener('scroll', () => {
            if (!tooltipTarget) return;
            hideTooltip_();
        }, { passive: true, capture: true });

        window.addEventListener('resize', () => {
            if (!tooltipTarget) return;
            positionTooltip_(tooltipTarget);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindTooltip_, { once: true });
    } else {
        bindTooltip_();
    }
    window.__DataSourceBadgeTooltip = window.__DataSourceBadgeTooltip || {
        show: showTooltip_,
        hide: hideTooltip_,
        reposition: () => {
            if (!tooltipTarget) return;
            positionTooltip_(tooltipTarget);
        },
    };
})();

// ========================
// キャンペーン
// ========================
(function () {
    let _campCache = { t: 0, v: null };

    window.fetchActiveCampaign = async function fetchActiveCampaign(opts = {}) {
        const ttlMs = Number(opts.ttlMs || 30000);
        const now = Date.now();

        if (_campCache.v && (now - _campCache.t) < ttlMs) return _campCache.v;

        const base = window.DECKPOST_API_BASE || window.GAS_API_BASE;
        if (!base) return null;

        try {
            const res = await fetch(`${base}?mode=campaignGetActive`, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
                body: JSON.stringify({}),
            });

            const json = await res.json();
            const camp = json && json.ok ? (json.campaign || null) : null;

            _campCache = { t: now, v: camp };
            return camp;
        } catch (_) {
            return null;
        }
    };
})();

// ========================
// フッター：フィードバックURL自動付与
// フォームのURLを直接埋めるとGoogle側でスパムと判定されるため、jsで動的に生成してセットする
// ========================
(function () {
    const FORM_ID = '1FAIpQLSdB-MkMc0AxNWdlZ1PX-62nj-wINtn0C34-Pj4ykXwceAWtEg';
    const FORM_BASE = `https://docs.google.com/forms/d/e/${FORM_ID}/viewform?usp=pp_url`;
    const ENTRY_URL = 'entry.1634483845';

    function buildFeedbackUrl_() {
        const u = new URL(FORM_BASE);
        u.searchParams.set(ENTRY_URL, location.href);
        return u.toString();
    }

    document.addEventListener('DOMContentLoaded', () => {
        const a = document.querySelector('a.footer-feedback');
        if (a) a.href = buildFeedbackUrl_();
    });
})();

// ========================
// 画像生成中オーバーレイ
// ========================
(function () {
    function showDeckImageLoadingOverlay(message) {
        document.getElementById('deckimg-loading-overlay')?.remove();

        const overlay = document.createElement('div');
        overlay.id = 'deckimg-loading-overlay';
        overlay.className = 'deckimg-loading-overlay';
        Object.assign(overlay.style, {
            position: 'fixed',
            inset: '0',
            zIndex: 99999,
            display: 'grid',
            placeItems: 'center',
            background: 'rgba(0,0,0,.45)',
            backdropFilter: 'blur(2px)',
            color: '#fff',
            fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, Noto Sans JP, sans-serif',
        });

        const box = document.createElement('div');
        Object.assign(box.style, {
            background: 'rgba(20,20,28,.9)',
            border: '1px solid rgba(255,255,255,.12)',
            borderRadius: '14px',
            padding: '18px 22px',
            boxShadow: '0 8px 24px rgba(0,0,0,.4)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '12px',
            fontSize: '18px',
        });

        const spinner = document.createElement('div');
        Object.assign(spinner.style, {
            width: '18px',
            height: '18px',
            borderRadius: '999px',
            border: '3px solid rgba(255,255,255,.2)',
            borderTopColor: '#fff',
            animation: 'deckimg-spin 0.9s linear infinite',
        });

        const text = document.createElement('div');
        text.textContent = message || '生成中…';

        box.appendChild(spinner);
        box.appendChild(text);
        overlay.appendChild(box);

        const style = document.createElement('style');
        style.textContent = '@keyframes deckimg-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}';
        overlay.appendChild(style);

        document.body.appendChild(overlay);
        return overlay;
    }

    function hideDeckImageLoadingOverlay(overlay) {
        if (!overlay) return;
        overlay.remove();
    }

    window.__DeckImgLoading = window.__DeckImgLoading || {
        show: showDeckImageLoadingOverlay,
        hide: hideDeckImageLoadingOverlay,
    };
})();

// ========================
// 画像プレビュー
// ========================
(function () {
    let previewScrollSession = null;

    function lockDeckImagePreviewScroll_(modal) {
        if (previewScrollSession) {
            previewScrollSession.preview = modal;
            previewScrollSession.reconcile();
            return () => {
                if (previewScrollSession?.preview === modal) {
                    previewScrollSession.preview = null;
                    previewScrollSession.reconcile();
                }
            };
        }
        const html = document.documentElement;
        const body = document.body;
        const read = (element, property) => ({ value: element.style.getPropertyValue(property), priority: element.style.getPropertyPriority(property) });
        const locks = [];
        const add = (element, property, value) => locks.push({ element, property, value, previous: read(element, property) });
        const gutter = Math.max(0, window.innerWidth - html.clientWidth);
        if (gutter > 0) {
            if (CSS.supports('scrollbar-gutter', 'stable')) {
                add(html, 'scrollbar-gutter', getComputedStyle(html).scrollbarGutter.includes('both-edges') ? 'stable both-edges' : 'stable');
            } else {
                add(body, 'padding-right', `${(parseFloat(getComputedStyle(body).paddingRight) || 0) + gutter}px`);
            }
        }
        [html, body].forEach(element => {
            add(element, 'overflow-x', 'hidden');
            add(element, 'overflow-y', 'hidden');
        });
        const session = { preview: modal, x: window.scrollX, y: window.scrollY, raf: 0, applied: false };
        const otherModalIsOpen = () => Array.from(document.querySelectorAll('.modal, dialog[open], [role="dialog"], [aria-modal="true"]')).some(element => {
            if (element.id === 'deckimg-preview-modal' || !element.getClientRects().length) return false;
            const style = getComputedStyle(element);
            return style.display !== 'none' && style.visibility !== 'hidden';
        });
        const observer = new MutationObserver(() => {
            if (!session.raf) session.raf = requestAnimationFrame(session.reconcile);
        });
        session.reconcile = () => {
            if (previewScrollSession !== session) return;
            if (session.raf) cancelAnimationFrame(session.raf);
            session.raf = 0;
            // 他のモーダルが変更した復元先を記録し、そのロックを勝手に解除しない。
            if (session.applied) locks.forEach(lock => {
                const current = read(lock.element, lock.property);
                if (current.value !== lock.value || current.priority !== 'important') lock.previous = current;
            });
            if (session.preview?.isConnected || otherModalIsOpen()) {
                locks.forEach(lock => {
                    const current = read(lock.element, lock.property);
                    if (current.value !== lock.value || current.priority !== 'important') lock.element.style.setProperty(lock.property, lock.value, 'important');
                });
                session.applied = true;
                return;
            }
            observer.disconnect();
            if (session.raf) cancelAnimationFrame(session.raf);
            previewScrollSession = null;
            locks.forEach(lock => {
                if (lock.previous.value) lock.element.style.setProperty(lock.property, lock.previous.value, lock.previous.priority);
                else lock.element.style.removeProperty(lock.property);
            });
            window.scrollTo(session.x, session.y);
        };
        previewScrollSession = session;
        session.reconcile();
        observer.observe(html, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'open', 'hidden'] });
        return () => {
            if (previewScrollSession === session && session.preview === modal) {
                session.preview = null;
                session.reconcile();
            }
        };
    }

    function closeDeckImagePreviewModal() {
        const modal = document.getElementById('deckimg-preview-modal');
        if (!modal) return;
        modal?.releasePreviewItems?.();
        modal?.remove();
        modal.releaseScrollLock?.();
    }

    async function shareDeckImage_(source, fileName) {
        const file = source instanceof File ? source : new File([await (await fetch(source)).blob()], fileName, { type: 'image/png' });
        if (!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] }))) {
            throw new Error('share_not_supported');
        }
        await navigator.share({ files: [file] });
    }

    // 案内と共有ボタンで同じ判定を使い、デスクトップ表示のiPadも含める。
    function isIosImageDevice_() {
        const ua = String(navigator.userAgent || '').toLowerCase();
        return /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && (navigator.maxTouchPoints || 0) >= 2);
    }

    function buildDeckImageHint_() {
        const ua = String(navigator.userAgent || '').toLowerCase();
        if (isIosImageDevice_()) return '長押しして「写真に保存」や「共有」から保存できます。';
        if (/android/.test(ua)) return '長押しして「画像をダウンロード」や「共有」から保存できます。';
        return '画像を右クリックして「画像をコピー」を選ぶと、noteなどにそのまま貼り付けられます。保存する場合は「名前を付けて画像を保存」を選んでください。';
    }

    function normalizeDeckImagePreviewItems_(canvasOrItems, fileName) {
        const sourceItems = Array.isArray(canvasOrItems) ? canvasOrItems : [{ canvas: canvasOrItems, fileName }];
        return sourceItems
            .map((item, index) => {
                const canvas = item instanceof HTMLCanvasElement ? item : item?.canvas;
                const blob = item?.blob;
                if (!(canvas instanceof HTMLCanvasElement) && !(blob instanceof Blob)) return null;
                const currentFileName = item?.fileName || fileName || `image_${index + 1}.png`;
                return {
                    // 既存のcanvas入力は維持し、グループ画像だけ同じPNG Blobを使い回す。
                    dataUrl: blob instanceof Blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png'),
                    file: blob instanceof Blob ? new File([blob], currentFileName, { type: 'image/png' }) : null,
                    usesObjectUrl: blob instanceof Blob,
                    sharePending: false,
                    releaseRequested: false,
                    releaseTimer: 0,
                    fileName: currentFileName,
                    label: item?.label || '',
                    previewReferenceAspectRatio: Number(item?.previewReferenceAspectRatio) || 0,
                };
            })
            .filter(Boolean);
    }

    function showDeckImgPreviewModal(canvasOrItems, fileName) {
        const previewItems = normalizeDeckImagePreviewItems_(canvasOrItems, fileName);
        if (!previewItems.length) return;

        const isDesktop = window.matchMedia('(min-width: 769px)').matches;
        const previewWidth = isDesktop ? 'min(92vw, 1500px)' : 'min(80vw, 500px)';
        const previewMaxHeight = isDesktop ? 'calc(100vh - 180px)' : '';

        closeDeckImagePreviewModal();

        const modal = document.createElement('div');
        modal.id = 'deckimg-preview-modal';
        const previewResizeCleanups = [];
        // 長押しや保存に使う間は保持し、閉じた後も共有完了と猶予時間を待って解放する。
        const releaseItem = (item) => {
            if (!item.usesObjectUrl || !item.releaseRequested || item.sharePending || item.releaseTimer) return;
            item.releaseTimer = setTimeout(() => URL.revokeObjectURL(item.dataUrl), 60000);
        };
        modal.releasePreviewItems = () => {
            previewResizeCleanups.forEach(cleanup => cleanup());
            previewItems.forEach((item) => { item.releaseRequested = true; releaseItem(item); });
        };
        Object.assign(modal.style, {
            position: 'fixed',
            inset: '0',
            zIndex: '9999',
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'flex-start',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            padding: isDesktop ? '16px 0' : '40px 0',
            color: '#fff',
            fontFamily: 'system-ui, sans-serif',
        });

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = '×';
        Object.assign(closeButton.style, {
            position: 'absolute',
            top: '16px',
            right: '16px',
            background: 'rgba(255,255,255,0.9)',
            color: '#111',
            border: 'none',
            borderRadius: '50%',
            width: '36px',
            height: '36px',
            fontSize: '22px',
            fontWeight: '700',
            lineHeight: '1',
            cursor: 'pointer',
            boxShadow: '0 0 6px rgba(0,0,0,0.3)',
        });
        closeButton.addEventListener('click', closeDeckImagePreviewModal);
        modal.appendChild(closeButton);

        const hintBar = document.createElement('div');
        Object.assign(hintBar.style, {
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            margin: '15px',
            fontSize: 'clamp(14px, 2vw, 18px)',
            textAlign: 'center',
        });

        const hint = document.createElement('div');
        hint.textContent = buildDeckImageHint_();
        hintBar.appendChild(hint);

        const createActionButton_ = (label) => {
            const button = document.createElement('a');
            button.textContent = label;
            Object.assign(button.style, {
                flex: isDesktop ? '0 1 360px' : '1 1 0',
                display: 'inline-block',
                textAlign: 'center',
                textDecoration: 'none',
                background: '#fff',
                color: '#111',
                padding: '10px 12px',
                borderRadius: '10px',
                fontWeight: '800',
                fontSize: '14px',
                boxShadow: '0 2px 8px rgba(0,0,0,.25)',
            });
            return button;
        };

        modal.appendChild(hintBar);

        const ua = String(navigator.userAgent || '').toLowerCase();
        const isIos = isIosImageDevice_();
        const isAndroid = /android/.test(ua);
        const canShowShare = isIos || isAndroid;

        previewItems.forEach((item, index) => {
            if (previewItems.length > 1) {
                const label = document.createElement('div');
                label.textContent = item.label || `${index + 1}枚目`;
                Object.assign(label.style, {
                    width: previewWidth,
                    maxWidth: previewWidth,
                    margin: index === 0 ? '4px auto 0' : '20px auto 0',
                    fontSize: '14px',
                    fontWeight: '800',
                    color: 'rgba(255,255,255,0.92)',
                });
                modal.appendChild(label);
            }

            const buttonBar = document.createElement('div');
            Object.assign(buttonBar.style, {
                width: previewWidth,
                maxWidth: previewWidth,
                display: 'flex',
                justifyContent: isDesktop ? 'center' : '',
                gap: '8px',
                margin: '8px auto 12px',
            });

            const saveButton = createActionButton_('ダウンロード');
            saveButton.href = item.dataUrl;
            saveButton.download = item.fileName;

            const shareButton = createActionButton_('共有');
            shareButton.href = 'javascript:void(0)';
            if (!canShowShare) {
                shareButton.style.display = 'none';
            } else {
                shareButton.onclick = async () => {
                    if (item.sharePending) return;
                    item.sharePending = true;
                    shareButton.setAttribute('aria-disabled', 'true');
                    try {
                        await shareDeckImage_(item.file || item.dataUrl, item.fileName);
                    } catch (error) {
                        if (error?.name !== 'AbortError') alert('この端末では画像共有に対応していません。ダウンロードしてご利用ください。');
                    } finally {
                        item.sharePending = false;
                        shareButton.removeAttribute('aria-disabled');
                        releaseItem(item);
                    }
                };
            }

            buttonBar.appendChild(saveButton);
            buttonBar.appendChild(shareButton);
            modal.appendChild(buttonBar);

            const image = document.createElement('img');
            image.src = item.dataUrl;
            image.alt = item.fileName || '画像プレビュー';
            Object.assign(image.style, {
                maxWidth: previewWidth,
                maxHeight: previewMaxHeight,
                height: 'auto',
                borderRadius: '12px',
                boxShadow: '0 0 24px rgba(0,0,0,0.6)',
                objectFit: 'contain',
            });
            if (item.previewReferenceAspectRatio > 0) {
                // カード一覧・グループ画像だけを制限し、スマホと他用途の倍率は変えない。
                const updateGroupPreviewSize = () => {
                    const desktop = window.matchMedia('(min-width: 769px)').matches;
                    const pc = window.matchMedia('(min-width: 901px)').matches;
                    image.style.maxWidth = pc
                        ? `min(92vw, 1500px, calc((100vh - 180px) * ${item.previewReferenceAspectRatio}))`
                        : desktop ? 'min(92vw, 1500px)' : 'min(80vw, 500px)';
                    image.style.maxHeight = desktop ? 'calc(100vh - 180px)' : '';
                };
                updateGroupPreviewSize();
                window.addEventListener('resize', updateGroupPreviewSize);
                previewResizeCleanups.push(() => window.removeEventListener('resize', updateGroupPreviewSize));
            }
            modal.appendChild(image);
        });

        const note = document.createElement('div');
        note.textContent = 'ここで生成した画像はXやDiscordなどにそのまま共有できます。';
        Object.assign(note.style, {
            width: previewWidth,
            maxWidth: previewWidth,
            fontSize: 'clamp(12px, 1.8vw, 14px)',
            color: 'rgba(255,255,255,0.8)',
            textAlign: 'center',
            margin: '10px auto 16px',
        });
        modal.appendChild(note);

        modal.addEventListener('click', (event) => {
            if (event.target === modal && event.clientY < window.innerHeight * 0.9) {
                closeDeckImagePreviewModal();
            }
        });

        document.body.appendChild(modal);
        modal.releaseScrollLock = lockDeckImagePreviewScroll_(modal);
        const onEscape = event => {
            if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
            const activeModal = document.activeElement?.closest('.modal, [role="dialog"], [aria-modal="true"]');
            if (activeModal && Number(getComputedStyle(activeModal).zIndex) > 9999) return;
            event.preventDefault();
            closeDeckImagePreviewModal();
        };
        document.addEventListener('keydown', onEscape);
        previewResizeCleanups.push(() => document.removeEventListener('keydown', onEscape));
    }

    window.showDeckImgPreviewModal = window.showDeckImgPreviewModal || showDeckImgPreviewModal;
})();
