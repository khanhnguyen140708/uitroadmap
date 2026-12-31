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
    return 'light';
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme === 'dark' ? 'dark' : 'light');
    } catch (_) {}
  }

  function syncNavLinks(programId) {
    if (global.location.protocol !== 'file:') return;
    const pid = programId || activeProgramId;
    const theme = getSavedTheme();
    document.querySelectorAll('a[href]').forEach((a) => {
      const raw = a.getAttribute('href') || '';
      const base = raw.split('?')[0].split('#')[0];
      if (!/^(index|tracker|planner|tkb)\.html$/.test(base)) return;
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
      englishCompleted: false,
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
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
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
          const theme = getSavedTheme() || (parsed.theme === 'dark' ? 'dark' : 'light');
          return {
            programId: pid,
            actualSemesters: parsed.actualSemesters.length ? parsed.actualSemesters : [{ id: 'act_hk1', name: 'Học kỳ 1', items: [] }],
            plannedSemesters: parsed.plannedSemesters,
            customCourses: Array.isArray(parsed.customCourses) ? parsed.customCourses : [],
            englishCompleted: Boolean(parsed.englishCompleted),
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

  function isEnglishCourse(course) {
    if (!course) return false;
    const code = String(course.code || '').trim().toUpperCase();
    if (/^ENG\d+$/i.test(code) || /^ENGL\d+$/i.test(code)) return true;
    if (course.category === 'ngoai_ngu' && !/^ENGG/i.test(code)) return true;
    return false;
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

    const actualCodes = new Set();
    const autoEn = Boolean(state.englishCompleted);

    for (const sem of state.actualSemesters) {
      for (const it of sem.items) {
        const c = getCourse(state, it.code);
        if (!c) continue;
        actualCodes.add(c.code);
        const isDone = it.status === 'done' || (autoEn && isEnglishCourse(c));
        if (isDone) doneCourses++;
        else doingCourses++;
        if (c.separateCredits) continue;
        const cr = Number(c.credits) || 0;
        if (isDone) doneCredits += cr;
        else doingCredits += cr;
        addToBucket(bucketActual, c, cr);
      }
    }

    if (autoEn) {
      for (const c of getAllCourses(state)) {
        if (!isEnglishCourse(c) || actualCodes.has(c.code)) continue;
        doneCourses++;
        if (c.separateCredits) continue;
        const cr = Number(c.credits) || 0;
        doneCredits += cr;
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

  const MOON_SVG =
    '<svg viewBox="0 0 20 20" fill="none"><path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const SUN_SVG =
    '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="3.5" stroke="currentColor" stroke-width="1.6"/><path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7 14 6M6 14l-1.3 1.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

  function applyTheme(state) {
    const theme = (state && state.theme) || getSavedTheme();
    const normalized = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    const label = document.getElementById('profileThemeLabel');
    const badge = document.getElementById('profileThemeBadge');
    const icon = document.getElementById('profileThemeIcon');
    const btn = document.getElementById('btnThemeToggle');
    if (label || badge || icon) {
      if (label) label.textContent = normalized === 'light' ? 'Giao diện tối' : 'Giao diện sáng';
      if (badge) badge.textContent = normalized === 'light' ? 'Sáng' : 'Tối';
      if (icon) icon.innerHTML = normalized === 'light' ? MOON_SVG : SUN_SVG;
    } else if (btn) {
      btn.textContent = normalized === 'light' ? '☾' : '☀';
    }
  }

  function closeProfileMenu() {
    const trigger = document.getElementById('profileMenuTrigger');
    const card = document.getElementById('profileMenuCard');
    if (card) card.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function bindProfileMenu() {
    const menu = document.getElementById('profileMenu');
    const trigger = document.getElementById('profileMenuTrigger');
    const card = document.getElementById('profileMenuCard');
    if (!menu || !trigger || !card || menu.dataset.bound === '1') return;
    menu.dataset.bound = '1';

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = card.hidden;
      card.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    card.addEventListener('click', (e) => {
      const action = e.target.closest('#btnExport, #btnImport, #btnSwitchProgram, #btnGoogleSignOut, #btnGoogleSignIn');
      if (action) closeProfileMenu();
    });

    document.addEventListener('click', (e) => {
      if (!card.hidden && !menu.contains(e.target)) {
        closeProfileMenu();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !card.hidden) {
        closeProfileMenu();
        trigger.focus();
      }
    });
  }

  function bindThemeToggle(state) {
    bindProfileMenu();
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

  let boundIoState = null;
  let boundIoCallback = null;

  function bindImportExport(state, onImported) {
    boundIoState = state;
    boundIoCallback = onImported;
    const btnExport = document.getElementById('btnExport');
    const btnImport = document.getElementById('btnImport');
    const input = document.getElementById('importFileInput');

    if (btnExport && btnExport.dataset.bound !== '1') {
      btnExport.dataset.bound = '1';
      btnExport.addEventListener('click', () => exportJson(boundIoState));
    }
    if (btnImport && input && btnImport.dataset.bound !== '1') {
      btnImport.dataset.bound = '1';
      btnImport.addEventListener('click', () => {
        input.value = '';
        input.click();
      });
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file || !boundIoState) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const data = JSON.parse(String(reader.result));
            if (Array.isArray(data.actualSemesters) && Array.isArray(data.plannedSemesters)) {
              boundIoState.actualSemesters = data.actualSemesters;
              boundIoState.plannedSemesters = data.plannedSemesters;
              if (Array.isArray(data.customCourses)) boundIoState.customCourses = data.customCourses;
              if (typeof data.englishCompleted === 'boolean') boundIoState.englishCompleted = data.englishCompleted;
            } else if (Array.isArray(data.semesters)) {
              const migrated = migrateFromV1(String(reader.result));
              if (!migrated) throw new Error('Invalid format');
              boundIoState.actualSemesters = migrated.actualSemesters;
              boundIoState.plannedSemesters = migrated.plannedSemesters;
              boundIoState.customCourses = migrated.customCourses;
            } else {
              throw new Error('Invalid format');
            }
            saveState(boundIoState);
            showToast('Đã nhập dữ liệu thành công.', 'success');
            if (typeof boundIoCallback === 'function') boundIoCallback();
          } catch (_) {
            showToast('File JSON không hợp lệ.', 'danger');
          }
        };
        reader.readAsText(file);
      });
    }
  }

  const DEFAULT_UIT_LOGO = { src: 'assets/logos/uit.svg.png', alt: 'UIT', faculty: 'UIT' };

  const FACULTY_LOGO_RULES = [
    { match: /^(bcu-cs|cs|ai)/i, src: 'assets/logos/cs.png', alt: 'Khoa KHMT', faculty: 'CS' },
    { match: /^se/i, src: 'assets/logos/se.jpg', alt: 'Khoa KTPM', faculty: 'SE' },
    { match: /^(uon-ce|ce|ic)/i, src: 'assets/logos/ce.png', alt: 'Khoa KTMT', faculty: 'CE' },
    { match: /^(it|ds)/i, src: 'assets/logos/ise.jpg', alt: 'Khoa KH&KTTT', faculty: 'ISE' },
    { match: /^(is|tmdt)/i, src: 'assets/logos/is.png', alt: 'Khoa HTTT', faculty: 'IS' },
    { match: /^(bcu-ns|nt|mmtt)/i, src: 'assets/logos/nc.png', alt: 'Khoa MMT&TT', faculty: 'NC' },
  ];

  function getFacultyLogo(programIdOrMeta) {
    const rawId = typeof programIdOrMeta === 'string'
      ? programIdOrMeta
      : (programIdOrMeta && (programIdOrMeta.id || programIdOrMeta.shortCode)) || '';
    const id = String(rawId).trim().toLowerCase();
    for (const rule of FACULTY_LOGO_RULES) {
      if (rule.match.test(id)) {
        return { src: rule.src, alt: rule.alt, faculty: rule.faculty };
      }
    }
    return DEFAULT_UIT_LOGO;
  }

  const BRAND_CACHE_KEY = 'uit_brand_cache_v1';

  function updateBrandUI() {
    const meta = global.CURRICULUM_META;
    if (!meta) return;
    const logo = getFacultyLogo(meta);
    const badgeTitle = `${meta.shortCode || meta.id.toUpperCase()} — ${logo.alt}`;
    const linkHtml = meta.sourceUrl
      ? ` <a class="source-link" href="${escapeHtml(meta.sourceUrl)}" target="_blank" rel="noopener noreferrer">Portal UIT ↗</a>`
      : '';
    const subHtml = `${escapeHtml(meta.programName.replace(/^Cử nhân ngành\s*/i, '').replace(/^Chương trình\s*/i, 'CT '))} • ${escapeHtml(meta.cohort || '')}${linkHtml}`;

    const badge = document.querySelector('.brand-badge');
    if (badge) {
      badge.innerHTML = `<img class="brand-badge-img" src="${escapeHtml(logo.src)}" alt="${escapeHtml(logo.alt)}" />`;
      badge.title = badgeTitle;
    }
    const titleEl = document.querySelector('.brand-text h1');
    if (titleEl) titleEl.textContent = 'UIT Roadmap';
    const subEl = document.querySelector('.brand-text p');
    if (subEl) subEl.innerHTML = subHtml;

    try {
      localStorage.setItem(
        BRAND_CACHE_KEY,
        JSON.stringify({
          logoSrc: logo.src,
          logoAlt: logo.alt,
          badgeTitle,
          subHtml,
        })
      );
    } catch (_) {}

    const pageTitle = document.title.split('—')[0].split('|')[0].trim();
    document.title = `${pageTitle} — ${meta.shortCode} | UIT Roadmap`;
  }

  // Kế hoạch đào tạo đại học năm học 2026-2027 (nguồn: pdtdh_bieu_do_ke_hoach_dao_tao_nam_hoc_2026-2027-ver-5.jpg)
  // Mỗi kỳ tính từ Thứ Hai tuần bắt đầu đến Chủ Nhật tuần kết thúc (bao gồm cả tuần D dự trữ/ôn tập & T thi cuối kỳ).
  const ACADEMIC_CALENDAR_2026_2027 = {
    cq_prev: [
      { id: '2025-2026_HKH', label: 'HK hè 2025–2026', startDate: '2026-08-03', endDate: '2026-09-06' },
      { id: '2026-2027_HK1', label: 'HK1 2026–2027', startDate: '2026-09-07', endDate: '2027-01-24' },
      { id: '2026-2027_HK2', label: 'HK2 2026–2027', startDate: '2027-01-25', endDate: '2027-07-04' },
      { id: '2026-2027_HKH', label: 'HK hè 2026–2027', startDate: '2027-07-12', endDate: '2027-08-29' },
    ],
    cq_2026: [
      { id: '2026-2027_HK1', label: 'HK1 2026–2027', startDate: '2026-09-07', endDate: '2027-01-24' },
      { id: '2026-2027_HK2', label: 'HK2 2026–2027', startDate: '2027-01-25', endDate: '2027-07-11' },
      { id: '2026-2027_HKH', label: 'HK hè 2026–2027', startDate: '2027-07-12', endDate: '2027-09-05' },
    ],
    vb2_prev: [
      { id: '2025-2026_HKH', label: 'HK hè 2025–2026', startDate: '2026-08-03', endDate: '2026-09-06' },
      { id: '2026-2027_HK1', label: 'HK1 2026–2027', startDate: '2026-09-07', endDate: '2027-01-24' },
      { id: '2026-2027_HK2', label: 'HK2 2026–2027', startDate: '2027-01-25', endDate: '2027-06-27' },
    ],
    vb2_2026: [
      { id: '2026-2027_HK1', label: 'HK1 2026–2027', startDate: '2026-09-07', endDate: '2027-01-24' },
      { id: '2026-2027_HK2', label: 'HK2 2026–2027', startDate: '2027-01-25', endDate: '2027-06-27' },
    ],
    lt_prev: [
      { id: '2026-2027_HK1', label: 'HK1 2026–2027', startDate: '2026-09-07', endDate: '2027-01-24' },
    ],
    lt_2026: [
      { id: '2026-2027_HK1', label: 'HK1 2026–2027', startDate: '2026-09-07', endDate: '2027-02-21' },
      { id: '2026-2027_HK2', label: 'HK2 2026–2027', startDate: '2027-02-22', endDate: '2027-08-01' },
    ],
  };

  function getProgramInfo(programId) {
    const pid = programId || activeProgramId;
    const list = Array.isArray(global.UIT_PROGRAMS_INDEX) ? global.UIT_PROGRAMS_INDEX : [];
    return list.find((p) => p.id === pid) || null;
  }

  function getProgramEntryYear(programId) {
    const info = getProgramInfo(programId);
    const meta = global.CURRICULUM_META;
    const cohortText = (info && info.cohort) || (meta && meta.cohort) || '';
    const m = String(cohortText).match(/20\d{2}/);
    return m ? Number(m[0]) : null;
  }

  function getProgramTrackKey(programId) {
    const pid = String(programId || activeProgramId || '').toLowerCase();
    const info = getProgramInfo(pid);
    const group = info ? info.group : '';
    const entryYear = getProgramEntryYear(pid);
    const is2026 = entryYear !== null && entryYear >= 2026;

    if (group === 'Hệ từ xa' || pid.includes('-tx')) return null;
    if (group === 'VB2 & Liên thông' || pid.includes('-vb2') || pid.includes('-lt')) {
      if (pid.includes('-lt')) return is2026 ? 'lt_2026' : 'lt_prev';
      return is2026 ? 'vb2_2026' : 'vb2_prev';
    }
    if (entryYear === null) return 'cq_prev';
    return is2026 ? 'cq_2026' : 'cq_prev';
  }

  function getCalendarTerms(programId) {
    const key = getProgramTrackKey(programId);
    return (key && ACADEMIC_CALENDAR_2026_2027[key]) || [];
  }

  function getTodayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDateVi(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const parts = iso.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
  }

  function getTermById(programId, termId) {
    if (!termId) return null;
    return getCalendarTerms(programId).find((t) => t.id === termId) || null;
  }

  function getActiveTerm(programId, todayIso) {
    const today = todayIso || getTodayIso();
    return getCalendarTerms(programId).find((t) => today >= t.startDate && today <= t.endDate) || null;
  }

  function inferTermIdForSemester(state, sem) {
    if (!sem) return null;
    if (sem.termId === 'none') return null;
    if (sem.termId) return sem.termId;

    const pid = (state && state.programId) || activeProgramId;
    const terms = getCalendarTerms(pid);
    if (!terms.length) return null;

    const raw = normalizeVi(sem.name || '');
    const yearMatch = raw.match(/(20\d{2})\s*[-–/]\s*(20\d{2})/);
    if (yearMatch) {
      const yRange = `${yearMatch[1]}-${yearMatch[2]}`;
      if (/\bhe\b|\bhkh\b/.test(raw)) {
        const hit = terms.find((t) => t.id === `${yRange}_HKH`);
        if (hit) return hit.id;
      } else if (/\bhk\s*2\b|\bhoc ky\s*2\b/.test(raw)) {
        const hit = terms.find((t) => t.id === `${yRange}_HK2`);
        if (hit) return hit.id;
      } else if (/\bhk\s*1\b|\bhoc ky\s*1\b/.test(raw)) {
        const hit = terms.find((t) => t.id === `${yRange}_HK1`);
        if (hit) return hit.id;
      }
    }

    const entryYear = getProgramEntryYear(pid);
    const numMatch = raw.match(/^(?:hoc ky|hk)\s*(\d{1,2})\b/);
    if (entryYear !== null && numMatch) {
      const n = Number(numMatch[1]);
      if (n >= 1 && n <= 16) {
        const acadYear = entryYear + Math.floor((n - 1) / 2);
        const semNum = ((n - 1) % 2) + 1;
        const candidate = `${acadYear}-${acadYear + 1}_HK${semNum}`;
        if (terms.some((t) => t.id === candidate)) return candidate;
      }
    }

    return null;
  }

  function getSemesterTermState(state, sem, todayIso) {
    const pid = (state && state.programId) || activeProgramId;
    const termId = inferTermIdForSemester(state, sem);
    const term = getTermById(pid, termId);
    if (!term) return { termId: null, term: null, state: null, isManual: sem && sem.termId === 'none' };

    const today = todayIso || getTodayIso();
    let st = 'past';
    if (today < term.startDate) st = 'upcoming';
    else if (today <= term.endDate) st = 'active';
    return { termId: term.id, term, state: st, isManual: Boolean(sem && sem.termId) };
  }

  function getDefaultStatusForSemester(state, sem, todayIso) {
    const info = getSemesterTermState(state, sem, todayIso);
    if (info.state === 'active' || info.state === 'upcoming') return 'doing';
    return 'done';
  }

  global.CE21Store = {
    STORAGE_KEY: LEGACY_CE21_KEY,
    OVERLOAD_THRESHOLD,
    STATUS_META,
    SUMMARY_BUCKETS: activeSummaryBuckets,
    ACADEMIC_CALENDAR_2026_2027,
    getStorageKey,
    setActiveProgram,
    getActiveProgramId,
    getProgramInfo,
    getProgramEntryYear,
    getProgramTrackKey,
    getCalendarTerms,
    getTodayIso,
    formatDateVi,
    getTermById,
    getActiveTerm,
    inferTermIdForSemester,
    getSemesterTermState,
    getDefaultStatusForSemester,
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
    isEnglishCourse,
    calcSemesterStats,
    calcOverallStats,
    applyTheme,
    bindThemeToggle,
    syncNavLinks,
    bindImportExport,
    getFacultyLogo,
    updateBrandUI,
    showToast,
  };
})(window);
