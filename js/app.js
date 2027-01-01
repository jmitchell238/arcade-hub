/* Arcade Hub — catalog launcher */
(() => {
  'use strict';

  const RECENT_KEY = (typeof RECENT_KEY_DEFAULT !== 'undefined')
    ? RECENT_KEY_DEFAULT
    : 'arcade-hub-recent';
  const RECENT_MAX = (typeof RECENT_MAX_DEFAULT !== 'undefined')
    ? RECENT_MAX_DEFAULT
    : 6;

  const $ = (sel, root = document) => root.querySelector(sel);

  const els = {
    tagline: $('#tagline'),
    featured: $('#featured'),
    gameGrid: $('#gameGrid'),
    gameCount: $('#gameCount'),
    filterBar: $('#filterBar'),
    filterBtn: $('#filterBtn'),
    filterLabel: $('#filterLabel'),
    emptyState: $('#emptyState'),
    recentSection: $('#recentSection'),
    recentRow: $('#recentRow'),
    installBtn: $('#installBtn'),
    sheet: $('#sheet'),
    sheetBackdrop: $('#sheetBackdrop'),
    sheetClose: $('#sheetClose'),
    sheetCover: $('#sheetCover'),
    sheetTags: $('#sheetTags'),
    sheetTitle: $('#sheetTitle'),
    sheetSub: $('#sheetSub'),
    sheetVersion: $('#sheetVersion'),
    sheetDesc: $('#sheetDesc'),
    playBtn: $('#playBtn'),
    openNewTab: $('#openNewTab'),
    toast: $('#toast'),
    saveNotice: $('#saveNotice'),
    saveNoticeHelp: $('#saveNoticeHelp'),
    saveNoticeHow: $('#saveNoticeHow'),
    sheetSaves: $('#sheetSaves'),
    needNet: $('#needNet'),
    needNetTitle: $('#needNetTitle'),
    needNetOk: $('#needNetOk'),
  };

  /** @type {{ id: string, title: string, subtitle?: string, description?: string, url: string, cover?: string, accent?: string, tags?: string[], featured?: boolean }[]} */
  let games = [];
  let activeFilter = 'All';
  let activeGame = null;
  let deferredPrompt = null;
  let toastTimer = 0;

  // Prefer shared helpers from catalog.js; fall back if script order breaks.
  const _escapeHtml = typeof escapeHtml === 'function'
    ? escapeHtml
    : (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const _formatGameVersion = typeof formatGameVersion === 'function'
    ? formatGameVersion
    : (v) => {
      if (v == null) return '';
      const s = String(v).trim();
      if (!s) return '';
      return s.charAt(0) === 'v' || s.charAt(0) === 'V' ? s : `v${s}`;
    };
  const _pickFeatured = typeof pickFeatured === 'function'
    ? pickFeatured
    : (list) => list.find(g => g.featured) || list[0] || null;
  const _versionProbeUrls = typeof versionProbeUrls === 'function'
    ? versionProbeUrls
    : (g) => {
      const base = String(g && g.url || '').replace(/\/?$/, '/');
      if (!/^https:\/\//i.test(base)) return [];
      return [
        base + 'js/config.js',
        base + 'js/config/index.js',
        base + 'js/core/constants.js',
        base + 'js/constants.js',
      ];
    };
  const _parseGameVersionFromSource = typeof parseGameVersionFromSource === 'function'
    ? parseGameVersionFromSource
    : (text) => {
      const m = String(text || '').match(/GAME_VERSION\s*=\s*['"]([^'"]+)['"]/);
      return m ? m[1].replace(/^v/i, '') : null;
    };
  const _resolveDisplayVersion = typeof resolveDisplayVersion === 'function'
    ? resolveDisplayVersion
    : (catalog, live) => _formatGameVersion(live) || _formatGameVersion(catalog) || '';
  const _allTags = typeof allTags === 'function'
    ? () => allTags(games)
    : () => {
      const set = new Set();
      for (const g of games) for (const t of g.tags || []) set.add(t);
      return ['All', ...[...set].sort((a, b) => a.localeCompare(b))];
    };
  const _filteredGames = typeof filteredGames === 'function'
    ? () => filteredGames(games, activeFilter)
    : () => activeFilter === 'All' ? games : games.filter(g => (g.tags || []).includes(activeFilter));
  const _byId = typeof byId === 'function'
    ? (id) => byId(games, id)
    : (id) => games.find(g => g.id === id);
  const _loadRecent = typeof loadRecent === 'function'
    ? () => loadRecent(localStorage, RECENT_KEY)
    : () => {
      try {
        const raw = localStorage.getItem(RECENT_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter(id => typeof id === 'string') : [];
      } catch { return []; }
    };
  const _saveRecent = typeof saveRecent === 'function'
    ? (id) => saveRecent(localStorage, id, { key: RECENT_KEY, max: RECENT_MAX })
    : (id) => {
      const next = [id, ..._loadRecent().filter(x => x !== id)].slice(0, RECENT_MAX);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* */ }
      return next;
    };

  // ---------- utils ----------
  function toast(msg, ms = 2200) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), ms);
  }

  // ---------- render ----------
  function renderFilters() {
    const tags = _allTags();
    els.filterBar.innerHTML = tags.map(t =>
      `<button type="button" class="filter-chip${t === activeFilter ? ' active' : ''}" data-filter="${_escapeHtml(t)}" aria-pressed="${t === activeFilter}">${_escapeHtml(t)}</button>`
    ).join('');
    els.filterLabel.textContent = activeFilter;
    els.filterBtn.classList.toggle('filtering', activeFilter !== 'All');
  }

  function showFilterMenu(open) {
    els.filterBar.classList.toggle('hidden', !open);
    els.filterBtn.setAttribute('aria-expanded', String(open));
  }

  function renderFeatured() {
    const featured = _pickFeatured(games, new Date());
    if (!featured) {
      els.featured.classList.add('hidden');
      return;
    }
    els.featured.classList.remove('hidden');
    els.featured.tabIndex = 0;
    els.featured.setAttribute('role', 'button');
    els.featured.setAttribute('aria-label', `Featured: ${featured.title}`);
    els.featured.dataset.id = featured.id;
    // Desktop and mobile banners are framed for this hero. The portrait cover
    // is a tall poster, and cropping it into the banner hid the game.
    const featDesk = featured.featuredDesktop || featured.cover || '';
    const featMob = featured.featuredMobile || featDesk;
    const featCover = featMob
      ? `<picture>
          <source media="(min-width: 800px)" srcset="${_escapeHtml(featDesk)}">
          <img class="featured-bg-img" src="${_escapeHtml(featMob)}" alt="" decoding="async" draggable="false">
        </picture>`
      : '';
    els.featured.innerHTML = `
      <div class="featured-bg">${featCover}</div>
      <div class="featured-shade"></div>
      <div class="featured-content">
        <span class="badge">Featured</span>
        <h3>${_escapeHtml(featured.title)}</h3>
        <p>${_escapeHtml(featured.subtitle || featured.description || '')}</p>
        <button type="button" class="featured-cta" data-play="${_escapeHtml(featured.id)}">▶  Play now</button>
      </div>
    `;
  }

  function cardHtml(g, index) {
    const tags = (g.tags || []).slice(0, 3)
      .map(t => `<span class="tag">${_escapeHtml(t)}</span>`).join('');
    const delay = Math.min(index * 40, 280);
    // Real <img> covers (not only CSS background) so WebKit/iPad always paints art.
    // Version badges stay on the detail sheet only — they covered titles on collapsed cards.
    const cover = g.cover
      ? `<img class="card-cover-img" src="${_escapeHtml(g.cover)}" alt="" loading="lazy" decoding="async" draggable="false" />`
      : '';
    return `
      <button type="button" class="game-card" role="listitem" data-id="${_escapeHtml(g.id)}"
        style="--card-accent:${_escapeHtml(g.accent || '#3de7ff')}; animation-delay:${delay}ms"
        aria-label="${_escapeHtml(g.title)}">
        <div class="card-cover">
          ${cover}
          <span class="dl-badge" hidden></span>
          <span class="card-play" aria-hidden="true">▶</span>
        </div>
        <div class="card-meta">
          <h3>${_escapeHtml(g.title)}</h3>
          <p>${_escapeHtml(g.subtitle || '')}</p>
          <div class="card-tags">${tags}</div>
        </div>
      </button>
    `;
  }

  function renderGrid() {
    const list = _filteredGames();
    els.gameCount.textContent = `${games.length} game${games.length === 1 ? '' : 's'}`;
    els.gameGrid.innerHTML = list.map((g, i) => cardHtml(g, i)).join('');
    els.emptyState.classList.toggle('hidden', list.length > 0);
    paintDownloads();
  }

  function renderRecent() {
    const ids = _loadRecent().filter(id => _byId(id));
    if (!ids.length) {
      els.recentSection.classList.add('hidden');
      return;
    }
    els.recentSection.classList.remove('hidden');
    els.recentRow.innerHTML = ids.map(id => {
      const g = _byId(id);
      return `
        <button type="button" class="recent-chip" data-id="${_escapeHtml(g.id)}" aria-label="Play ${_escapeHtml(g.title)}">
          <span class="recent-thumb" style="background-image:url('${_escapeHtml(g.cover || '')}')"></span>
          ${_escapeHtml(g.title)}
        </button>
      `;
    }).join('');
  }

  function renderAll() {
    renderFeatured();
    renderFilters();
    renderGrid();
    renderRecent();
  }

  // ---------- downloaded games ----------
  const DL_ICONS = {
    yes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>',
    no: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17a4.3 4.3 0 0 1-.6-8.56A5.8 5.8 0 0 1 17.6 9.6 3.75 3.75 0 0 1 17.2 17M12 11v9m-3-3l3 3 3-3"/></svg>',
  };
  /** Ids stored on this device, or null while unknown (then no badges show). */
  let downloaded = null;

  async function refreshDownloads() {
    if (!navigator.serviceWorker || !window.caches) return;
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      const scopes = regs.filter(r => r.active).map(r => r.scope);
      const stored = await Promise.all(games
        .filter(g => scopes.includes(g.url))
        .map(async g => (await caches.match(g.url, { ignoreSearch: true })
          || await caches.match(g.url + 'index.html', { ignoreSearch: true })) ? g.url : null));
      downloaded = downloadedGameIds(games, scopes, stored.filter(Boolean));
    } catch (err) {
      console.warn('[hub] download check failed', err);
      downloaded = null;
    }
    paintDownloads();
  }

  function paintDownloads() {
    for (const card of els.gameGrid.querySelectorAll('.game-card')) {
      const badge = card.querySelector('.dl-badge');
      const game = _byId(card.dataset.id);
      if (!badge || !game) continue;
      badge.hidden = !downloaded;
      if (!downloaded) continue;
      const has = downloaded.has(game.id);
      badge.classList.toggle('has', has);
      badge.innerHTML = has ? DL_ICONS.yes : DL_ICONS.no;
      card.setAttribute('aria-label', `${game.title}, ${has ? 'downloaded' : 'not downloaded'}`);
    }
    paintSheetDownload();
  }

  function paintSheetDownload() {
    const old = els.sheetTags.querySelector('.dl-tag');
    if (old) old.remove();
    if (!activeGame || !downloaded) return;
    const has = downloaded.has(activeGame.id);
    els.sheetTags.insertAdjacentHTML('afterbegin',
      `<span class="tag dl-tag${has ? ' has' : ''}">${has ? DL_ICONS.yes + 'Downloaded' : DL_ICONS.no + 'Not downloaded'}</span>`);
  }

  /** "Connected" is only a guess on some devices, so ask the game's own site. */
  async function canReach(url) {
    if (navigator.onLine === false) return false;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 5000);
    try {
      await fetch(url, { method: 'HEAD', cache: 'no-store', signal: stop.signal });
      return true;
    } catch { return false; }
    finally { clearTimeout(timer); }
  }

  function showNeedNet(game) {
    els.toast.classList.add('hidden');
    els.needNetTitle.textContent = `${game.title} isn't downloaded yet`;
    els.needNet.classList.remove('hidden');
    els.needNetOk.focus({ preventScroll: true });
  }

  function closeNeedNet() { els.needNet.classList.add('hidden'); }

  // ---------- sheet ----------
  const sheetSideways = window.matchMedia('(orientation: landscape) and (max-height: 560px)');
  const onSheetTurn = () => { if (activeGame) openSheet(activeGame); };
  if (sheetSideways.addEventListener) sheetSideways.addEventListener('change', onSheetTurn);

  function openSheet(game) {
    if (!game) return;
    activeGame = game;
    // Prefer <img> so cover art shows reliably on iPad WebKit (bg-image can fail with shorthand resets).
    let img = els.sheetCover.querySelector('.sheet-cover-img');
    // Held sideways, the tall poster fits beside the words (same rule as the CSS)
    const sheetArt = (sheetSideways.matches && game.cover) || game.featuredDesktop || game.cover;
    if (sheetArt) {
      if (!img) {
        img = document.createElement('img');
        img.className = 'sheet-cover-img';
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        els.sheetCover.insertBefore(img, els.sheetCover.firstChild);
      }
      img.src = sheetArt;
      img.hidden = false;
    } else if (img) {
      img.removeAttribute('src');
      img.hidden = true;
    }
    els.sheetCover.style.backgroundImage = '';
    els.sheetTags.innerHTML = (game.tags || [])
      .map(t => `<span class="tag">${_escapeHtml(t)}</span>`).join('');
    paintSheetDownload();
    els.sheetTitle.textContent = game.title;
    // Every poster has the game's name on it, but only some wide pictures do
    els.sheet.classList.toggle('name-in-art', !!sheetArt && (sheetArt === game.cover || game.wideArtHasName === true));
    els.sheetSub.textContent = game.subtitle || '';
    els.sheetDesc.textContent = game.description || '';
    // Prefer live GAME_VERSION from the game; catalog version is fallback only
    const ver = _resolveDisplayVersion(game.version, game.liveVersion);
    if (els.sheetVersion) {
      if (ver) {
        els.sheetVersion.textContent = ver;
        els.sheetVersion.classList.remove('hidden');
      } else {
        els.sheetVersion.textContent = '';
        els.sheetVersion.classList.add('hidden');
      }
    }
    els.playBtn.style.setProperty('--btn-accent', game.accent || '#58d68d');
    els.sheet.style.setProperty('--sheet-accent', game.accent || '#58d68d');
    els.sheet.querySelector('.sheet-body').scrollTop = 0;
    els.playBtn.dataset.accent = '1';
    els.openNewTab.href = game.url;
    els.sheet.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    // Avoid iOS focus scroll jump when opening the sheet from a card tap
    try { els.sheetClose.focus({ preventScroll: true }); }
    catch { try { els.sheetClose.focus(); } catch { /* */ } }
  }

  function closeSheet() {
    els.sheet.classList.add('hidden');
    document.body.style.overflow = '';
    activeGame = null;
  }

  // ---------- play (links out — games are NOT bundled) ----------
  async function playGame(game, { newTab = false } = {}) {
    if (!game || !game.url) {
      toast('This game has no URL yet.');
      return false;
    }
    const stored = !downloaded || downloaded.has(game.id);
    // A new tab must open straight from the tap, so there only the quick check is used
    if (!stored && (newTab ? navigator.onLine === false : !(await canReach(game.url)))) {
      showNeedNet(game);
      return false;
    }
    _saveRecent(game.id);
    renderRecent();
    toast(`Launching ${game.title}…`);
    // Tell the game it was opened from the hub, so it can show a back button.
    const launchUrl = (() => {
      try { const u = new URL(game.url); u.searchParams.set('from', 'hub'); return u.href; }
      catch { return game.url; }
    })();
    setTimeout(() => {
      if (newTab) {
        window.open(launchUrl, '_blank', 'noopener');
      } else {
        window.location.href = launchUrl;
      }
    }, 180);
    return true;
  }

  // ---------- events ----------
  function handleActivate(t, e) {
    if (!t || !t.closest) return false;

    if (!els.needNet.classList.contains('hidden')) {
      if (t === els.needNet || t.closest('#needNetOk')) closeNeedNet();
      return true;
    }

    // The tag menu: its button opens and shuts it, and a tap anywhere else shuts it.
    if (t.closest('#filterBtn')) {
      showFilterMenu(els.filterBar.classList.contains('hidden'));
      return true;
    }
    if (!els.filterBar.contains(t)) showFilterMenu(false);

    const chip = t.closest('[data-filter]');
    if (chip && els.filterBar.contains(chip)) {
      activeFilter = chip.dataset.filter;
      renderFilters();
      renderGrid();
      showFilterMenu(false);
      return true;
    }

    const playNow = t.closest('[data-play]');
    if (playNow) {
      if (e) e.stopPropagation();
      const g = _byId(playNow.dataset.play);
      if (g) playGame(g);
      return true;
    }

    if (t.closest('#featured') && !t.closest('[data-play]')) {
      const g = _byId(els.featured.dataset.id);
      if (g) openSheet(g);
      return true;
    }

    const card = t.closest('[data-id]');
    if (card && (els.gameGrid.contains(card) || els.recentRow.contains(card))) {
      const g = _byId(card.dataset.id);
      if (!g) return true;
      if (els.recentRow.contains(card)) playGame(g);
      else openSheet(g);
      return true;
    }

    if (t === els.sheetClose || t === els.sheetBackdrop || t.closest('#sheetClose')) {
      closeSheet();
      return true;
    }
    if ((t === els.playBtn || t.closest('#playBtn')) && activeGame) {
      playGame(activeGame);
      return true;
    }
    if (t === els.installBtn || t.closest('#installBtn')) {
      promptInstall();
      return true;
    }
    return false;
  }

  /** Suppress the synthetic click that follows a touchend we already handled. */
  let ignoreClickUntil = 0;

  function onClick(e) {
    if (Date.now() < ignoreClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    handleActivate(e.target, e);
  }

  /**
   * iPad/iOS sometimes fails to deliver click after touch on complex card layouts.
   * Mirror primary actions on touchend (tap without scroll) so cards stay tappable.
   */
  let touchStartY = 0;
  let touchStartX = 0;
  let touchArmed = false;

  function onTouchStart(e) {
    const touch = e.changedTouches && e.changedTouches[0];
    if (!touch) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchArmed = true;
  }

  function onTouchEnd(e) {
    if (!touchArmed) return;
    touchArmed = false;
    const touch = e.changedTouches && e.changedTouches[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchStartX);
    const dy = Math.abs(touch.clientY - touchStartY);
    if (dx > 12 || dy > 12) return; // scroll / drag — not a tap
    const el = document.elementFromPoint(touch.clientX, touch.clientY) || e.target;
    // Only synthetic-handle library/featured/recent — let normal controls use click
    if (!el || !el.closest) return;
    if (!el.closest('.game-card, .recent-chip, #featured, .filter-chip, .featured-cta')) return;
    if (handleActivate(el, e)) {
      ignoreClickUntil = Date.now() + 500;
      e.preventDefault(); // suppress ghost click after successful tap
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') showFilterMenu(false);
    if (e.key === 'Escape' && !els.needNet.classList.contains('hidden')) {
      closeNeedNet();
      return;
    }
    if (e.key === 'Escape' && !els.sheet.classList.contains('hidden')) {
      closeSheet();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === els.featured) {
      e.preventDefault();
      const g = _byId(els.featured.dataset.id);
      if (g) openSheet(g);
    }
  }

  // ---------- PWA install ----------
  function promptInstall() {
    if (!deferredPrompt) {
      toast('Use your browser menu → Add to Home Screen');
      return;
    }
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(choice => {
      if (choice.outcome === 'accepted') toast('Arcade Hub installed!');
      deferredPrompt = null;
      els.installBtn.classList.add('hidden');
    });
  }

  function setupInstall() {
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      els.installBtn.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      els.installBtn.classList.add('hidden');
      toast('Installed on your home screen');
    });

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches
      || navigator.standalone === true;
    if (isIos && !isStandalone) {
      els.installBtn.classList.remove('hidden');
      els.installBtn.title = 'Share → Add to Home Screen';
    }
  }

  // ---------- saved games: warn when the browser erases them on close ----------
  function readJson(store, key) {
    try { return JSON.parse(store.getItem(key)) || null; } catch { return null; }
  }
  function writeJson(store, key, value) {
    try { store.setItem(key, JSON.stringify(value)); } catch { /* storage is off */ }
  }

  /** Whether anything at all is stored for this site. The games share it with the hub. */
  async function anythingStored() {
    try { if (localStorage.length) return true; } catch { /* storage is off */ }
    if (navigator.serviceWorker && navigator.serviceWorker.controller) return true;
    try { if ((await caches.keys()).length) return true; } catch { /* no caches */ }
    try { if ((await indexedDB.databases()).length) return true; } catch { /* can't list */ }
    return false;
  }

  /**
   * Facts for saveWarning(). Must finish before the service worker registers, because
   * that stores files and reloads the page on a first visit. What this window found
   * is kept in sessionStorage so the reload, or coming back from a game, agrees.
   */
  async function readSaveFacts() {
    const browser = saveBrowser(navigator);
    const installed = window.matchMedia('(display-mode: standalone)').matches;
    const now = Date.now();
    const visit = readJson(localStorage, VISIT_KEY);
    let win = readJson(sessionStorage, VISIT_KEY);
    if (!win || !visit) {
      win = { fresh: !(await anythingStored()), wasGranted: false, closed: !!(win && win.closed) };
      if (browser.chromium && navigator.storage && navigator.storage.persisted) {
        win.wasGranted = await navigator.storage.persisted().catch(() => false);
      }
      const kept = !!visit && (visit.kept || now - visit.first > VISIT_KEPT_MS);
      writeJson(localStorage, VISIT_KEY, { closed: false, ...visit, first: visit ? visit.first : now, kept });
      writeJson(sessionStorage, VISIT_KEY, win);
    }
    const saved = readJson(localStorage, VISIT_KEY) || {};
    return {
      browser, installed, fresh: win.fresh, wasGranted: win.wasGranted, granted: null,
      kept: !!saved.kept, closed: !!(saved.closed || win.closed),
    };
  }

  /** Bold the **setting names** in a step. */
  function stepHtml(step) {
    return _escapeHtml(step).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }

  function openSaveHelp(open) {
    els.saveNoticeHelp.classList.toggle('hidden', !open);
    els.saveNoticeHow.classList.toggle('hidden', open);
    els.saveNoticeHow.setAttribute('aria-expanded', String(open));
    $('#saveNoticeClose').textContent = open ? 'Done' : 'Not now';
  }

  function showSaveNotice(kind, browser, open) {
    const help = saveHelp(kind, browser);
    els.saveNotice.dataset.kind = kind;
    $('#saveNoticeTitle').textContent = help.title;
    $('#saveNoticeBody').textContent = help.body;
    $('#saveNoticeSteps').innerHTML = help.steps.map(s => `<li>${stepHtml(s)}</li>`).join('');
    $('#saveNoticeAfter').textContent = help.after;
    $('#saveNoticeGrownUp').textContent = help.grownUp;
    openSaveHelp(open);
    els.saveNotice.classList.remove('hidden');
  }

  async function setupSaveNotice(facts) {
    // Only Chromium answers by itself. Firefox would ask the player, so it isn't asked.
    if (facts.browser.chromium && facts.browser.computer && navigator.storage && navigator.storage.persist) {
      facts.granted = await navigator.storage.persist().catch(() => null);
    }
    const kind = saveWarning(facts);
    if (kind && !facts.closed) showSaveNotice(kind, facts.browser, false);
    els.sheetSaves.classList.toggle('hidden', !!kind || !saveTipNeeded(facts));

    els.saveNoticeHow.addEventListener('click', () => openSaveHelp(true));
    $('#saveNoticeClose').addEventListener('click', () => {
      els.saveNotice.classList.add('hidden');
      if (els.saveNotice.dataset.kind === 'tip') return;
      // Lasts until the data is erased again, which is when it's worth showing again.
      writeJson(localStorage, VISIT_KEY, { ...readJson(localStorage, VISIT_KEY), closed: true });
      writeJson(sessionStorage, VISIT_KEY, { ...readJson(sessionStorage, VISIT_KEY), closed: true });
    });
    $('#sheetSavesHow').addEventListener('click', () => {
      closeSheet();
      showSaveNotice('tip', facts.browser, true);
      els.saveNotice.scrollIntoView({ block: 'center' });
    });
  }

  // ---------- version UI ----------
  function applyVersionLabels() {
    const name = (typeof HUB_NAME !== 'undefined' ? HUB_NAME : 'Arcade Hub');
    const label = (typeof HUB_VERSION_LABEL !== 'undefined' ? HUB_VERSION_LABEL : '');
    const full = label ? (name + ' ' + label) : name;
    const tag = document.getElementById('versionTag');
    const line = document.getElementById('versionLine');
    if (tag) tag.textContent = full;
    if (line) line.textContent = full;
  }

  // ---------- PWA + auto-update (same pattern as VoidRush / hole-game) ----------
  function safeReloadForUpdate() {
    if (window.__reloaded) return;
    window.__reloaded = true;
    location.reload();
  }

  function activateWaitingWorker(reg) {
    if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  }

  function watchInstallingWorker(reg) {
    const worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        worker.postMessage({ type: 'SKIP_WAITING' });
      }
    });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!(location.protocol === 'https:' || location.hostname === 'localhost' ||
          location.hostname === '127.0.0.1')) return;

    navigator.serviceWorker.register('./sw.js').then(reg => {
      activateWaitingWorker(reg);
      if (reg.installing) watchInstallingWorker(reg);
      reg.addEventListener('updatefound', () => watchInstallingWorker(reg));

      const checkForUpdate = () => { reg.update().catch(() => {}); };
      checkForUpdate();
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkForUpdate();
      });
      window.addEventListener('focus', checkForUpdate);
      setInterval(checkForUpdate, 60 * 1000);

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        safeReloadForUpdate();
      });
    }).catch(err => console.warn('[sw] register failed', err));

    function checkRemoteVersion() {
      fetch('js/config.js', { cache: 'no-store' })
        .then(r => r.ok ? r.text() : '')
        .then(text => {
          const m = text.match(/(?:HUB_VERSION|GAME_VERSION)\s*=\s*['"]([^'"]+)['"]/);
          const current = (typeof HUB_VERSION !== 'undefined' ? HUB_VERSION : GAME_VERSION);
          if (m && m[1] && m[1] !== current) safeReloadForUpdate();
        })
        .catch(() => {});
    }
    checkRemoteVersion();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) checkRemoteVersion();
    });
    setInterval(checkRemoteVersion, 2 * 60 * 1000);
  }

  // ---------- live game versions (from each game's GAME_VERSION) ----------
  /** Update detail-sheet version only (library cards do not show versions). */
  function paintVersionBadges(game) {
    const ver = _resolveDisplayVersion(game.version, game.liveVersion);
    if (activeGame && activeGame.id === game.id && els.sheetVersion) {
      if (ver) {
        els.sheetVersion.textContent = ver;
        els.sheetVersion.classList.remove('hidden');
      } else {
        els.sheetVersion.textContent = '';
        els.sheetVersion.classList.add('hidden');
      }
    }
  }

  async function fetchLiveVersion(game) {
    const urls = _versionProbeUrls(game);
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'no-store', mode: 'cors' });
        if (!res.ok) continue;
        const text = await res.text();
        const ver = _parseGameVersionFromSource(text);
        if (ver) {
          game.liveVersion = ver;
          return ver;
        }
      } catch {
        /* try next probe path */
      }
    }
    return null;
  }

  /**
   * Probe every catalog game for its live GAME_VERSION and refresh badges.
   * Catalog `version` is only a fallback until (or if) the probe fails.
   */
  async function hydrateLiveVersions() {
    await Promise.all(games.map(async (g) => {
      await fetchLiveVersion(g);
      paintVersionBadges(g);
    }));
  }

  // ---------- boot ----------
  async function boot() {
    applyVersionLabels();
    setupInstall();
    // The notice is an extra: if anything in it fails or hangs, the hub still starts.
    Promise.race([
      readSaveFacts(),
      new Promise((_, reject) => setTimeout(reject, 3000, new Error('took too long'))),
    ])
      .then(facts => { registerSW(); return setupSaveNotice(facts); }, () => registerSW())
      .catch(err => console.warn('[hub] save check failed', err));
    document.addEventListener('click', onClick);
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('keydown', onKey);
    els.openNewTab.addEventListener('click', e => {
      if (!activeGame) return;
      e.preventDefault();
      playGame(activeGame, { newTab: true });
    });

    try {
      const res = await fetch('./games.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (typeof validateCatalog === 'function') {
        const v = validateCatalog(data);
        if (!v.ok) console.warn('[hub] catalog issues:', v.errors);
      }
      games = Array.isArray(data.games) ? data.games : [];
      if (data.hub?.tagline) els.tagline.textContent = data.hub.tagline;
      if (data.hub?.name) document.title = data.hub.name;
    } catch (err) {
      console.error(err);
      toast('Could not load games catalog');
      games = [];
    }

    renderAll();
    refreshDownloads();
    // Coming back from a game: it has probably just been downloaded
    window.addEventListener('pageshow', e => { if (e.persisted) refreshDownloads(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDownloads(); });
    // Source of truth: each game's GAME_VERSION (not the stale games.json copy)
    hydrateLiveVersions();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
