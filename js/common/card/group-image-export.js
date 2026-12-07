/* =========================
 * js/common/card/group-image-export.js
 * - カードグループ画像生成（html2canvas）
 * 依存：
 *   - window.cardMap
 *   - html2canvas
 * 公開：
 *   - window.exportGroupImage
 * ========================= */
(function(){
  'use strict';

  const IMG_DIR = 'img/';
  const FALLBACK_IMG = IMG_DIR + '00000.webp';

  async function exportGroupImage(opts = {}){
    if (window.__isExportingGroupImg) return;
    window.__isExportingGroupImg = true;

    // ✅ 追加：ローディング開始（デッキと同じUIを使う）
    const loader = window.__DeckImgLoading?.show?.('画像生成中…');
    let node;

    try{
      const name = String(opts.groupName || 'group').trim() || 'group';
      const list = Array.isArray(opts.cards) ? opts.cards : [];
      const unique = Array.from(new Set(list.map(normCd).filter(Boolean)));
      const imageHeader = opts.imageHeader ? {
        title: String(opts.imageHeader.title || ''),
        chips: Array.from(opts.imageHeader.chips || [], text => String(text)),
        chipBorders: Array.from(opts.imageHeader.chipBorders || [], border => {
          if (!border || ![2, 3].includes(border.width)) return null;
          const paint = String(border.paint || '');
          if (/url\s*\(|var\s*\(|[;{}<>]/i.test(paint)) return null;
          const gradient = border.kind === 'gradient' && /^linear-gradient\(/i.test(paint);
          const solid = border.kind === 'solid';
          if (!(gradient || solid) || !CSS.supports(gradient ? 'background-image' : 'color', paint)) return null;
          return { kind: border.kind, width: border.width, paint };
        }),
      } : null;

      if (unique.length === 0){
        alert('グループにカードがありません。');
        return;
      }

      const spec = getGroupCanvasSpec(unique.length);
      node = await buildGroupShareNode({ name, unique, imageHeader }, spec);
      const safeName = name.replace(/[\/:*?"<>|]+/g,'_').slice(0,40);
      document.body.appendChild(node);
      if (imageHeader) {
        // 条件が増えた分だけ上部を伸ばし、カード欄の寸法を維持する。
        const headerHeight = Math.ceil(node.firstElementChild.getBoundingClientRect().height);
        node.style.gridTemplateRows = `${headerHeight}px auto ${spec.footerH}px`;
        node.style.height = `${spec.height + headerHeight - spec.headerH}px`;
      }

      await nextFrame(); await nextFrame();

      let canvas;
      try {
        canvas = await html2canvas(node, {
          scale: getExportScale(unique.length),
          useCORS: true,
          backgroundColor: '#fff',
          scrollX: 0,
          scrollY: 0,
          width:  node.scrollWidth,
          height: node.scrollHeight,
          // 生成対象と祖先、スタイルを残し、実画面には触れず複製だけを軽くする。
          ignoreElements: (element) => {
            if (element === node || element.contains(node) || node.contains(element)) return false;
            if (element.matches('style, link[rel="stylesheet"]') || element.querySelector('style, link[rel="stylesheet"]')) return false;
            return document.body.contains(element);
          },
        });
      } catch (e) {
        console.error('[group-image-export] html2canvas failed', e, {
          spec,
          kinds: unique.length,
          nodeW: node?.scrollWidth,
          nodeH: node?.scrollHeight,
          dpr: window.devicePixelRatio,
        });
        alert('画像生成に失敗しました（端末やブラウザの制限の可能性があります）');
        node.remove(); // これも忘れず
        return;
      }
      // 少ない段数でも、PCでは従来の3段画像よりカードを大きく見せない。
      const rows = Math.ceil(unique.length / spec.cols);
      const referenceHeight = Math.max(node.scrollHeight + Math.max(0, 3 - rows) * (spec.cardH + spec.gap), getGroupCanvasSpec(18).height);
      await downloadCanvas(canvas, `${safeName}_group.png`, spec.width / referenceHeight);
      node.remove();

    } finally {
      node?.remove();
      // ✅ 追加：ローディング終了
      try { window.__DeckImgLoading?.hide?.(loader); } catch {}
      window.__isExportingGroupImg = false;
    }
  }

  window.exportGroupImage = exportGroupImage;

  // --------------------
  // DOM
  // --------------------
  function getGroupCanvasSpec(kinds){
    const isWideLayout = kinds > 30;
    const WIDTH = isWideLayout ? 1920 : 1350;
    const PADDING = isWideLayout ? 32 : 24;
    const COLS = isWideLayout ? getWideLayoutColumns(kinds) : 6;
    const GAP = isWideLayout ? 12 : 10;
    const CARD_AR = 532/424;

    const usableW = WIDTH - PADDING*2;
    const cardW = (usableW - GAP*(COLS-1)) / COLS;
    const cardH = cardW * CARD_AR;

    const rows = Math.max(1, Math.ceil((kinds||0)/COLS));
    const HEADER_H = isWideLayout ? 160 : 140;
    const FOOTER_H = isWideLayout ? 64 : 60;

    const height = PADDING + HEADER_H + (rows*cardH + GAP*(rows-1)) + FOOTER_H + PADDING;

    return { width: WIDTH, height, padding: PADDING, cols: COLS, gap: GAP, cardW, cardH, headerH: HEADER_H, footerH: FOOTER_H };
  }

  function getWideLayoutColumns(kinds){
    return kinds <= 50 ? 10 : 12;
  }

  async function buildGroupShareNode(data, spec){
    const root = document.createElement('div');
    Object.assign(root.style, {
      position: 'fixed', left: '-9999px', top: '0',
      width: spec.width + 'px',
      height: spec.height + 'px',
      padding: spec.padding + 'px',
      boxSizing: 'border-box',
      background: 'linear-gradient(160deg,#f7f8fb 0%,#fff 50%,#f3f6fb 100%)',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, Noto Sans JP, sans-serif',
      color: '#0f172a',
      display: 'grid',
      gridTemplateRows: `${spec.headerH}px auto ${spec.footerH}px`,
      gap: '10px',
    });

    // header
    const header = document.createElement('div');
    Object.assign(header.style, {
      background: 'rgba(255,255,255,0.90)',
      border: '1px solid rgba(15,23,42,0.10)',
      borderRadius: '16px',
      padding: '14px 16px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      boxShadow: '0 14px 34px rgba(2,6,23,0.10)',
    });

    const title = document.createElement('div');
    title.textContent = data.name;
    Object.assign(title.style, {
      fontSize: '44px',
      fontWeight: '900',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      maxWidth: '75%',
    });

    const meta = document.createElement('div');
    meta.textContent = `${data.unique.length}枚`;
    Object.assign(meta.style, { fontSize: '28px', fontWeight: '800', opacity: '0.85' });

    header.appendChild(title);
    header.appendChild(meta);

    if (data.imageHeader) {
      // 一覧経路だけ条件見出しを使う。既存のグループ全件画像には条件を付けない。
      Object.assign(header.style, {
        display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) max-content',
        alignItems: 'start', gap: '18px', boxSizing: 'border-box', minHeight: '0',
        background: '#fff', borderBottom: '2px solid #dcebf5',
      });
      const content = document.createElement('div');
      Object.assign(content.style, { display: 'flex', flexDirection: 'column', gap: '14px', minWidth: '0' });
      title.textContent = data.imageHeader.title;
      Object.assign(title.style, { fontSize: '40px', whiteSpace: 'normal', overflow: 'visible', overflowWrap: 'anywhere', maxWidth: 'none' });
      if (title.textContent) content.appendChild(title);
      const chips = document.createElement('div');
      Object.assign(chips.style, { display: 'flex', flexWrap: 'wrap', gap: '10px', minWidth: '0' });
      data.imageHeader.chips.forEach((text, index) => {
        const chip = document.createElement('div');
        chip.textContent = text;
        Object.assign(chip.style, {
          background: '#e9f5fb', color: '#1f3f5f', border: '2px solid #b5d9f3',
          borderRadius: '14px', padding: '8px 14px', fontSize: '28px', fontWeight: '700', lineHeight: '1.4',
          whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%', boxSizing: 'border-box', minWidth: '0',
        });
        const border = data.imageHeader.chipBorders[index];
        // 元フィルターの基準幅を保持し、生成画像でのみ枠を1px強調する。
        const imageBorderWidth = border ? border.width + 1 : 2;
        if (border?.kind === 'gradient') {
          // 描画ライブラリでも枠が背景に隠れないよう、同じグラデーションを外側へ分ける。
          const content = document.createElement('div');
          content.textContent = text;
          Object.assign(content.style, { background: '#e9f5fb', borderRadius: `${14 - imageBorderWidth}px`, padding: '8px 14px', minWidth: '0' });
          chip.textContent = '';
          chip.style.border = '0';
          chip.style.padding = `${imageBorderWidth}px`;
          chip.style.background = border.paint;
          chip.appendChild(content);
        } else if (border?.kind === 'solid') {
          chip.style.border = `${imageBorderWidth}px solid ${border.paint}`;
        }
        chips.appendChild(chip);
      });
      if (chips.childElementCount) content.appendChild(chips);
      header.replaceChildren(content, meta);
      root.style.gridTemplateRows = `max-content auto ${spec.footerH}px`;
    }

    // grid panel
    const panel = document.createElement('div');
    Object.assign(panel.style, {
      background: 'rgba(255,255,255,0.88)',
      border: '1px solid rgba(15,23,42,0.10)',
      borderRadius: '16px',
      padding: '12px',
      boxShadow: '0 14px 34px rgba(2,6,23,0.10)',
    });

    const grid = document.createElement('div');
    Object.assign(grid.style, {
      display: 'grid',
      gridTemplateColumns: `repeat(${spec.cols}, 1fr)`,
      gap: spec.gap + 'px',
      alignContent: 'start',
    });

    const tiles = await buildTiles(data.unique);
    grid.append(...tiles);
    panel.appendChild(grid);

    // footer
    const footer = document.createElement('div');
    Object.assign(footer.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      fontSize: '22px',
      opacity: '0.75',
      padding: '6px 10px',
    });
    footer.textContent = (location.origin + location.pathname);

    root.appendChild(header);
    root.appendChild(panel);
    root.appendChild(footer);

    return root;
  }

  async function buildTiles(uniqueList){
    const out = [];
    const imgs = await Promise.all(uniqueList.map(cd => loadCardImageSafe(cd)));
    for (let i=0; i<uniqueList.length; i++){
      const img = imgs[i];
      const wrap = document.createElement('div');
      Object.assign(wrap.style, {
        borderRadius: '12px',
        overflow: 'hidden',
        aspectRatio: '424 / 532',
        background: '#fff',
        boxShadow: '0 10px 24px rgba(2,6,23,0.10)',
      });
      Object.assign(img.style, { width:'100%', height:'100%', objectFit:'cover' });
      wrap.appendChild(img);
      out.push(wrap);
    }
    return out;
  }

  // --------------------
  // utils
  // --------------------
  function normCd(cd){
    if (typeof window.normCd5 === 'function') return window.normCd5(cd);
    const s = String(cd || '').trim();
    return s ? s.padStart(5,'0').slice(0,5) : '';
  }

  function loadCardImageSafe(cd){
    return new Promise((resolve)=>{
      const code5 = normCd(cd);
      const img = new Image();
      img.decoding = 'async';
      img.loading = 'eager';
      img.crossOrigin = 'anonymous';

      const done = () => resolve(img);
      img.onload = done;
      img.onerror = () => {
        img.onerror = done;
        img.onload  = done;
        img.src = FALLBACK_IMG;
      };
      img.src = code5 ? (IMG_DIR + code5 + '.webp') : FALLBACK_IMG;
    });
  }

  function nextFrame(){ return new Promise(r => requestAnimationFrame(() => r())); }

  // 横長レイアウトはキャンバスが大きいため、スマホでのメモリ不足を避ける。
  function getExportScale(kinds){
    if (kinds > 30) return 2;
    const dpr = window.devicePixelRatio || 1;
    if (dpr >= 3) return 3;
    if (dpr >= 2) return 2;
    return 2; // 1.x でも 2 に寄せる（文字が潰れにくい）
  }


async function downloadCanvas(canvas, fileName, previewReferenceAspectRatio){
  // ✅ 共通モーダルが使えるならそれを使う（保存/共有UIつき）
  if (typeof window.showDeckImgPreviewModal === 'function') {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error('PNG画像の生成に失敗しました')), 'image/png');
    });
    window.showDeckImgPreviewModal([{ blob, fileName, previewReferenceAspectRatio }]);
    return;
  }

  // フォールバック：従来通りダウンロード直行
  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  a.click();
}

})();
