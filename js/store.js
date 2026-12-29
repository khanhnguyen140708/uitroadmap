/**
 * Shared state, storage, and helper utilities for UIT Roadmap (multi-program static app).
 * Supports per-program localStorage persistence with backwards-compatible migration for CE21.
 */
(function (global) {
  'use strict';

  const LEGACY_CE21_KEY = 'uit_ce21_planner_v2';
  const LEGACY_V1_KEY = 'uit_ce21_planner_v1';
  const THEME_KEY = 'uit_planner_theme_v1';
  const OVERLOAD_THRESHOLD = 24;

  const STATUS_META = {
    done: { label: 'Đã học', next: 'doing' },
    doing: { label: 'Đang học', next: 'done' },
    planned: { label: 'Dự kiến', next: 'doing' },
  };

  let activeProgramId = 'ce21';
  let activeSummaryBuckets = [];

  function getStorageKey(programId) {
    const pid = programId || activeProgramId || 'ce21';
    if (pid === 'ce21') return LEGACY_CE21_KEY;
    return `uit_planner_prog_${pid}_v1`;
  }

  function normalizeVi(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getCategories() {
    return Array.isArray(global.COURSE_CATEGORIES) ? global.COURSE_CATEGORIES : [];
  }

  function getCategory(catId) {
    const cats = getCategories();
    return cats.find((c) => c.id === catId) || cats[0] || { id: 'other', label: 'Khác', shortLabel: 'Khác', color: '#64748b' };
  }

  function getAllCourses(state) {
    const base = Array.isArray(global.COURSES_DATA) ? global.COURSES_DATA : [];
    return [...base, ...((state && state.customCourses) || [])];
  }

  function getCourse(state, code) {
    return getAllCourses(state).find((c) => c.code === code) || null;
  }

  function getTotalRequired() {
    return (global.CURRICULUM_META && Number(global.CURRICULUM_META.totalCreditsRequired)) || 128;
  }

  function getCreditUnit() {
    return (global.CURRICULUM_META && global.CURRICULUM_META.creditUnit) || 'TC';
  }

  function getSavedTheme() {
    try {
      const params = new URLSearchParams(global.location.search);
      const fromUrl = params.get('theme');
      if (fromUrl === 'light' || fromUrl === 'dark') {
        try { localStorage.setItem(THEME_KEY, fromUrl); } catch (_) {}
        return fromUrl;
      }
    } catch (_) {}
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (t === 'light' || t === 'dark') return t;
    } catch (_) {}
    return 'dark';
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme === 'light' ? 'light' : 'dark');
    } catch (_) {}
  }

  function syncNavLinks(programId) {
    if (global.location.protocol !== 'file:') return;
    const pid = programId || activeProgramId;
    const theme = getSavedTheme();
    document.querySelectorAll('a[href]').forEach((a) => {
      const raw = a.getAttribute('href') || '';
      const base = raw.split('?')[0].split('#')[0];
      if (!/^(index|tracker|planner)\.html$/.test(base)) return;
      const p = new URLSearchParams();
      if (pid) p.set('prog', pid);
      if (theme) p.set('theme', theme);
      a.setAttribute('href', `${base}?${p.toString()}`);
    });
  }

  function setActiveProgram(programData) {
    if (!programData || !programData.meta) return;
    activeProgramId = programData.meta.id;
    activeSummaryBuckets = Array.isArray(programData.summaryBuckets) ? programData.summaryBuckets : [];
    global.CE21Store.SUMMARY_BUCKETS = activeSummaryBuckets;
  }

  function getActiveProgramId() {
    return activeProgramId;
  }

  function buildDefaultState(programId) {
    return {
      programId: programId || activeProgramId,
      actualSemesters: [
        { id: 'act_hk1', name: 'Học kỳ 1', items: [] },
      ],
      plannedSemesters: [
        { id: 'plan_hk1', name: 'Học kỳ dự kiến 1', items: [] },
      ],
      customCourses: [],
      theme: getSavedTheme(),
    };
  }

  function migrateFromV1(raw) {
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.semesters)) return null;
      const actualSemesters = [];
      const plannedSemesters = [];

      for (const sem of parsed.semesters) {
        const items = Array.isArray(sem.items) ? sem.items : [];
        const hasReal = items.some((it) => it.status === 'done' || it.status === 'doing');
        if (hasReal) {
          actualSemesters.push({
            id: sem.id,
            name: sem.name,
            items: items.map((it) => ({
              code: it.code,
              status: it.status === 'done' ? 'done' : 'doing',
            })),
          });
        } else {
          plannedSemesters.push({
            id: sem.id,
            name: sem.name,
            items: items.map((it) => ({ code: it.code, status: 'planned' })),
          });
        }
      }

      if (actualSemesters.length === 0) {
        actualSemesters.push({ id: 'act_hk1', name: 'Học kỳ 1', items: [] });
      }
      if (plannedSemesters.length === 0) {
        plannedSemesters.push({ id: 'plan_hk1', name: 'Học kỳ dự kiến 1', items: [] });
      }

      return {
        programId: 'ce21',
        actualSemesters,
        plannedSemesters,
        customCourses: Array.isArray(parsed.customCourses) ? parsed.customCourses : [],
        theme: parsed.theme === 'light' ? 'light' : 'dark',
      };
    } catch (_) {
      return null;
    }
  }

  function loadState(programId) {
    const pid = programId || activeProgramId || 'ce21';
    activeProgramId = pid;
    const key = getStorageKey(pid);

    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.actualSemesters) && Array.isArray(parsed.plannedSemesters)) {
          const theme = getSavedTheme() || (parsed.theme === 'light' ? 'light' : 'dark');
          return {
            programId: pid,
            actualSemesters: parsed.actualSemesters.length ? parsed.actualSemesters : [{ id: 'act_hk1', name: 'Học kỳ 1', items: [] }],
            plannedSemesters: parsed.plannedSemesters.length ? parsed.plannedSemesters : [{ id: 'plan_hk1', name: 'Học kỳ dự kiến 1', items: [] }],
            customCourses: Array.isArray(parsed.customCourses) ? parsed.customCourses : [],
            theme,
          };
        }
      }
      if (pid === 'ce21') {
        const legacy = localStorage.getItem(LEGACY_V1_KEY);
        if (legacy) {
          const migrated = migrateFromV1(legacy);
          if (migrated) {
            saveStateLocal(migrated);
            return migrated;
          }
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    return buildDefaultState(pid);
  }

  function saveStateLocal(state) {
    const pid = (state && state.programId) || activeProgramId || 'ce21';
    try {
      localStorage.setItem(getStorageKey(pid), JSON.stringify(state));
      if (state && state.theme) saveTheme(state.theme);
    } catch (_) {
      showToast('Không thể lưu vào trình duyệt (localStorage bị đầy hoặc bị chặn).', 'warn');
    }
  }

  function saveState(state, options) {
    saveStateLocal(state);
    if (options && options.skipRemote) return;
    if (global.CE21Firebase && typeof global.CE21Firebase.scheduleSync === 'function') {
      global.CE21Firebase.scheduleSync(state);
    }
  }

  function findCourseLocation(state, code) {
    for (const sem of state.actualSemesters) {
      const idx = sem.items.findIndex((it) => it.code === code);
      if (idx !== -1) return { bucket: 'actual', sem, idx, item: sem.items[idx] };
    }
    for (const sem of state.plannedSemesters) {
      const idx = sem.items.findIndex((it) => it.code === code);
      if (idx !== -1) return { bucket: 'planned', sem, idx, item: sem.items[idx] };
    }
    return null;
  }

  function calcSemesterStats(state, sem) {
    let tc = 0;
    let lt = 0;
    let th = 0;
    let separateCount = 0;
    let doneTC = 0;
    let doingTC = 0;

    for (const it of sem.items) {
      const c = getCourse(state, it.code);
      if (!c) continue;
      if (c.separateCredits) {
        separateCount++;
      } else {
        const cr = Number(c.credits) || 0;
        tc += cr;
        lt += Number(c.lt) || 0;
        th += Number(c.th) || 0;
        if (it.status === 'done') doneTC += cr;
        else if (it.status === 'doing') doingTC += cr;
      }
    }

    return { tc, lt, th, separateCount, doneTC, doingTC, isOverload: tc > OVERLOAD_THRESHOLD };
  }

  function calcOverallStats(state) {
    let doneCredits = 0;
    let doingCredits = 0;
    let plannedCredits = 0;
    let doneCourses = 0;
    let doingCourses = 0;
    let plannedCourses = 0;

    const bucketActual = {};
    for (const b of activeSummaryBuckets) {
      bucketActual[b.id] = 0;
    }
    const bucketPlanned = { ...bucketActual };

    function addToBucket(map, course, cr) {
      if (course.category === 'tccn_iot' || course.category === 'tccn_ai' || course.category === 'tccn_chung') {
        if (map.tccn !== undefined) map.tccn += cr;
        else if (map[course.category] !== undefined) map[course.category] += cr;
      } else if (map[course.category] !== undefined) {
        map[course.category] += cr;
      }
    }

    for (const sem of state.actualSemesters) {
      for (const it of sem.items) {
        const c = getCourse(state, it.code);
        if (!c) continue;
        if (it.status === 'done') doneCourses++;
        else doingCourses++;
        if (c.separateCredits) continue;
        const cr = Number(c.credits) || 0;
        if (it.status === 'done') doneCredits += cr;
        else doingCredits += cr;
        addToBucket(bucketActual, c, cr);
      }
    }

    for (const sem of state.plannedSemesters) {
      for (const it of sem.items) {
        const c = getCourse(state, it.code);
        if (!c) continue;
        plannedCourses++;
        if (c.separateCredits) continue;
        const cr = Number(c.credits) || 0;
        plannedCredits += cr;
        addToBucket(bucketPlanned, c, cr);
      }
    }

    return {
      doneCredits,
      doingCredits,
      plannedCredits,
      totalActualCredits: doneCredits + doingCredits,
      doneCourses,
      doingCourses,
      plannedCourses,
      bucketActual,
      bucketPlanned,
    };
  }

  function applyTheme(state) {
    const theme = (state && state.theme) || getSavedTheme();
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
    const btn = document.getElementById('btnThemeToggle');
    if (btn) btn.textContent = theme === 'light' ? '☾' : '☀';
  }

  function bindThemeToggle(state) {
    const btn = document.getElementById('btnThemeToggle');
    if (!btn || btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      const next = (document.documentElement.getAttribute('data-theme') || getSavedTheme()) === 'light' ? 'dark' : 'light';
      if (state) state.theme = next;
      saveTheme(next);
      applyTheme({ theme: next });
      syncNavLinks(state && state.programId);
    });
  }

  global.addEventListener('storage', (e) => {
    if (e.key === THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
      applyTheme({ theme: e.newValue });
      syncNavLinks();
    }
  });

  function showToast(message, type = 'info') {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const node = document.createElement('div');
    node.className = `toast is-${type}`;
    node.textContent = message;
    container.appendChild(node);
    setTimeout(() => {
      node.style.opacity = '0';
      node.style.transition = 'opacity 0.2s';
      setTimeout(() => node.remove(), 220);
    }, 2600);
  }

  function exportJson(state) {
    const meta = global.CURRICULUM_META || { id: activeProgramId, programName: 'UIT Program', cohort: '' };
    const payload = {
      app: 'UIT Roadmap',
      version: 3,
      programId: meta.id || activeProgramId,
      program: meta.programName,
      cohort: meta.cohort,
      exportedAt: new Date().toISOString(),
      actualSemesters: state.actualSemesters,
      plannedSemesters: state.plannedSemesters,
      customCourses: state.customCourses,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uit-${activeProgramId}-plan-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất dữ liệu ra file JSON.', 'success');
  }

  function bindImportExport(state, onImported) {
    const btnExport = document.getElementById('btnExport');
    const btnImport = document.getElementById('btnImport');
    const input = document.getElementById('importFileInput');

    if (btnExport && btnExport.dataset.bound !== '1') {
      btnExport.dataset.bound = '1';
      btnExport.addEventListener('click', () => exportJson(state));
    }
    if (btnImport && input && btnImport.dataset.bound !== '1') {
      btnImport.dataset.bound = '1';
      btnImport.addEventListener('click', () => {
        input.value = '';
        input.click();
      });
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(String(reader.result));
            if (Array.isArray(data.actualSemesters) && Array.isArray(data.plannedSemesters)) {
              state.actualSemesters = data.actualSemesters;
              state.plannedSemesters = data.plannedSemesters;
              if (Array.isArray(data.customCourses)) state.customCourses = data.customCourses;
            } else if (Array.isArray(data.semesters)) {
              const migrated = migrateFromV1(String(reader.result));
              if (!migrated) throw new Error('Invalid format');
              state.actualSemesters = migrated.actualSemesters;
              state.plannedSemesters = migrated.plannedSemesters;
              state.customCourses = migrated.customCourses;
            } else {
              throw new Error('Invalid format');
            }
            saveState(state);
            showToast('Đã nhập dữ liệu thành công.', 'success');
            if (typeof onImported === 'function') onImported();
          } catch (_) {
            showToast('File JSON không hợp lệ.', 'danger');
          }
        };
        reader.readAsText(file);
      });
    }
  }

  function updateBrandUI() {
    const meta = global.CURRICULUM_META;
    if (!meta) return;
    const badge = document.querySelector('.brand-badge');
    if (badge) badge.textContent = meta.shortCode || meta.id.toUpperCase();
    const titleEl = document.querySelector('.brand-text h1');
    if (titleEl) titleEl.textContent = 'UIT Roadmap';
    const subEl = document.querySelector('.brand-text p');
    if (subEl) {
      const linkHtml = meta.sourceUrl
        ? ` <a class="source-link" href="${escapeHtml(meta.sourceUrl)}" target="_blank" rel="noopener noreferrer">Portal UIT ↗</a>`
        : '';
      subEl.innerHTML = `${escapeHtml(meta.programName.replace(/^Cử nhân ngành\s*/i, '').replace(/^Chương trình\s*/i, 'CT '))} • ${escapeHtml(meta.cohort || '')}${linkHtml}`;
    }
    const pageTitle = document.title.split('—')[0].split('|')[0].trim();
    document.title = `${pageTitle} — ${meta.shortCode} | UIT Roadmap`;
  }

  global.CE21Store = {
    STORAGE_KEY: LEGACY_CE21_KEY,
    OVERLOAD_THRESHOLD,
    STATUS_META,
    SUMMARY_BUCKETS: activeSummaryBuckets,
    getStorageKey,
    setActiveProgram,
    getActiveProgramId,
    getTotalRequired,
    getCreditUnit,
    getSavedTheme,
    saveTheme,
    normalizeVi,
    escapeHtml,
    getCategories,
    getCategory,
    getAllCourses,
    getCourse,
    loadState,
    saveState,
    saveStateLocal,
    findCourseLocation,
    calcSemesterStats,
    calcOverallStats,
    applyTheme,
    bindThemeToggle,
    syncNavLinks,
    bindImportExport,
    updateBrandUI,
    showToast,
  };
})(window);
