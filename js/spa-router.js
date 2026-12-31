/**
 * SPA Router & Unified Boot Controller for UIT Roadmap.
 * Manages hash routing (#/curriculum, #/tracker, #/planner, #/tkb),
 * smooth sliding .nav-tab indicator, and single init/sync across all 4 views.
 */
(function (global) {
  'use strict';

  const ROUTES = {
    curriculum: {
      viewId: 'view-curriculum',
      title: 'Chương trình đào tạo',
      hash: '#/curriculum',
    },
    tracker: {
      viewId: 'view-tracker',
      title: 'Học phần thực tế',
      hash: '#/tracker',
    },
    planner: {
      viewId: 'view-planner',
      title: 'Dự kiến kỳ sau',
      hash: '#/planner',
    },
    tkb: {
      viewId: 'view-tkb',
      title: 'Xếp TKB',
      hash: '#/tkb',
    },
  };

  const DEFAULT_ROUTE = 'curriculum';
  const ROUTE_KEYS = Object.keys(ROUTES);

  let currentRoute = DEFAULT_ROUTE;
  let currentState = null;
  let isBooted = false;
  let indicatorEl = null;
  let navEl = null;
  let dirtyViews = new Set();

  function parseRouteFromHash() {
    const raw = String(global.location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
    const key = raw.split(/[?#]/)[0].replace(/\.html$/, '');
    if (!key || key === 'index') return DEFAULT_ROUTE;
    if (ROUTES[key]) return key;
    return DEFAULT_ROUTE;
  }

  function updateDocumentTitle(routeKey) {
    const cfg = ROUTES[routeKey] || ROUTES[DEFAULT_ROUTE];
    const meta = global.CURRICULUM_META;
    if (meta && meta.shortCode) {
      document.title = `${cfg.title} — ${meta.shortCode} | UIT Roadmap`;
    } else {
      document.title = `${cfg.title} | UIT Roadmap`;
    }
  }

  function ensureNavIndicator() {
    if (!navEl) navEl = document.querySelector('.main-nav');
    if (!navEl) return null;
    if (!indicatorEl) {
      indicatorEl = navEl.querySelector('.nav-tab-indicator');
      if (!indicatorEl) {
        indicatorEl = document.createElement('span');
        indicatorEl.className = 'nav-tab-indicator';
        indicatorEl.setAttribute('aria-hidden', 'true');
        navEl.prepend(indicatorEl);
      }
    }
    return indicatorEl;
  }

  function moveIndicator(activeTab, instant) {
    const ind = ensureNavIndicator();
    if (!ind || !activeTab || !navEl) return;

    const navRect = navEl.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    if (tabRect.width === 0 || navRect.width === 0) return;

    const offsetLeft = activeTab.offsetLeft;
    const width = activeTab.offsetWidth;

    if (instant) {
      ind.classList.add('is-instant');
    } else {
      ind.classList.remove('is-instant');
    }

    ind.style.width = `${width}px`;
    ind.style.transform = `translateX(${offsetLeft}px)`;
    ind.classList.add('is-ready');

    if (instant) {
      // Force reflow so subsequent transitions animate smoothly
      void ind.offsetWidth;
      ind.classList.remove('is-instant');
    }
  }

  function setActiveRoute(routeKey, options) {
    const opts = options || {};
    const target = ROUTES[routeKey] ? routeKey : DEFAULT_ROUTE;
    const changed = target !== currentRoute;
    currentRoute = target;

    // Toggle views
    for (const key of ROUTE_KEYS) {
      const viewEl = document.getElementById(ROUTES[key].viewId);
      if (viewEl) {
        viewEl.hidden = key !== target;
      }
    }

    // Update nav tabs & sliding indicator
    let activeTab = null;
    document.querySelectorAll('.main-nav .nav-tab[data-route]').forEach((tab) => {
      const isMatch = tab.dataset.route === target;
      tab.classList.toggle('is-active', isMatch);
      tab.setAttribute('aria-current', isMatch ? 'page' : 'false');
      if (isMatch) activeTab = tab;
    });

    if (activeTab) {
      moveIndicator(activeTab, Boolean(opts.instant));
    }

    updateDocumentTitle(target);

    // Sync hash if navigated programmatically
    if (opts.updateHash) {
      const desiredHash = ROUTES[target].hash;
      if (global.location.hash !== desiredHash) {
        global.history.pushState(null, '', desiredHash);
      }
    }

    // Render active view if booted and changed or marked dirty
    if (isBooted && currentState) {
      const viewMod = global.UITViews && global.UITViews[target];
      if (viewMod && (changed || dirtyViews.has(target) || opts.forceRender)) {
        dirtyViews.delete(target);
        if (typeof viewMod.onShow === 'function') {
          viewMod.onShow(currentState);
        } else if (typeof viewMod.render === 'function') {
          viewMod.render(currentState);
        }
      }
    }
  }

  function renderActiveAndMarkDirty() {
    if (!isBooted || !currentState) return;
    for (const key of ROUTE_KEYS) {
      if (key === currentRoute) {
        const viewMod = global.UITViews && global.UITViews[key];
        if (viewMod && typeof viewMod.render === 'function') {
          viewMod.render(currentState);
        }
      } else {
        dirtyViews.add(key);
      }
    }
  }

  function initAllViews(state) {
    currentState = state;
    dirtyViews.clear();
    const views = global.UITViews || {};
    for (const key of ROUTE_KEYS) {
      if (views[key] && typeof views[key].init === 'function') {
        views[key].init(state);
      }
    }
    if (global.CE21Store) {
      global.CE21Store.bindImportExport(state, renderActiveAndMarkDirty);
    }
    if (global.CE21Firebase) {
      global.CE21Firebase.bindProgramSync(state.programId, state, renderActiveAndMarkDirty);
    }
    isBooted = true;
    setActiveRoute(currentRoute, { instant: true, forceRender: true });
  }

  function onProgramChanged(nextState) {
    currentState = nextState;
    dirtyViews.clear();
    const views = global.UITViews || {};
    for (const key of ROUTE_KEYS) {
      if (views[key] && typeof views[key].onProgramChange === 'function') {
        views[key].onProgramChange(nextState);
      } else if (views[key] && typeof views[key].init === 'function') {
        views[key].init(nextState);
      }
    }
    if (global.CE21Store) {
      global.CE21Store.bindImportExport(nextState, renderActiveAndMarkDirty);
    }
    if (global.CE21Firebase) {
      global.CE21Firebase.bindProgramSync(nextState.programId, nextState, renderActiveAndMarkDirty);
    }
    updateDocumentTitle(currentRoute);
    const activeTab = document.querySelector('.main-nav .nav-tab.is-active');
    if (activeTab) moveIndicator(activeTab, true);
  }

  function bindNavigation() {
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[data-route-link], a.nav-tab[data-route]');
      if (!link) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const route = link.dataset.route || link.dataset.routeLink;
      if (!route || !ROUTES[route]) return;
      e.preventDefault();
      setActiveRoute(route, { updateHash: true });
    });

    global.addEventListener('hashchange', () => {
      const next = parseRouteFromHash();
      setActiveRoute(next, { updateHash: false });
    });

    let resizeRaf = null;
    global.addEventListener('resize', () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        const activeTab = document.querySelector('.main-nav .nav-tab.is-active');
        if (activeTab) moveIndicator(activeTab, true);
      });
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        const activeTab = document.querySelector('.main-nav .nav-tab.is-active');
        if (activeTab) moveIndicator(activeTab, true);
      });
    }
  }

  // Boot sequence
  currentRoute = parseRouteFromHash();
  bindNavigation();
  setActiveRoute(currentRoute, { instant: true });

  // Double rAF ensures layout is settled before measuring tab indicator on first paint
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const activeTab = document.querySelector('.main-nav .nav-tab.is-active');
      if (activeTab) moveIndicator(activeTab, true);
    });
  });

  if (global.UITGate && typeof global.UITGate.start === 'function') {
    global.UITGate.start(initAllViews, onProgramChanged);
  }

  global.UITRouter = {
    navigate: (route) => setActiveRoute(route, { updateHash: true }),
    getCurrentRoute: () => currentRoute,
    refreshActiveView: renderActiveAndMarkDirty,
  };
})(window);
