/**
 * Xếp Thời Khóa Biểu (TKB) module for UIT Roadmap.
 * Ported core schedule logic from Dang-Ky-Hoc-Phan-UIT (dkhp-uit.vercel.app)
 * without Excel upload — loads shared JSON from data/tkb-data.json.
 */
(() => {
  'use strict';

  const S = window.CE21Store;
  const DATA_URL = 'data/tkb-data.json';
  const SELECTED_STORAGE_KEY = 'uit_tkb_selected_v1';

  const DAYS = [2, 3, 4, 5, 6, 7];
  const TIET_ONLINE_INDEX = 13;
  const TIET_ONLINE_VALUE = '*';

  // Exact UIT period time lookup from Dang-Ky-Hoc-Phan-UIT
  const TIME_LOOKUP = [
    '7:30 – 8:15',   // Tiết 1
    '8:15 – 9:00',   // Tiết 2
    '9:00 – 9:45',   // Tiết 3
    '10:00 – 10:45', // Tiết 4
    '10:45 – 11:30', // Tiết 5
    '13:00 – 13:45', // Tiết 6
    '13:45 – 14:30', // Tiết 7
    '14:30 – 15:15', // Tiết 8
    '15:30 – 16:15', // Tiết 9
    '16:15 – 17:00', // Tiết 10
    'Buổi tối',      // Tiết 11
    'Buổi tối',      // Tiết 12
    'Buổi tối',      // Tiết 13
    'Online',        // Tiết *
  ];

  // Deterministic palette for course cards (distinct & readable in both themes)
  const COURSE_COLORS = [
    '#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777',
    '#0891b2', '#ea580c', '#4f46e5', '#0d9488', '#ca8a04',
    '#9333ea', '#16a34a', '#0284c7', '#c026d3', '#65a30d',
  ];

  let appState = null;
  let tkbMeta = null;
  let rawRows = [];
  let classSections = []; // Grouped by MaLop (supports multi-session classes)
  let courseGroups = [];  // Grouped by MaMH (for picking lecturers side-by-side)
  let sectionByMaLop = new Map();
  let selectedMaLops = new Set();
  let hoveredMaLop = null;
  let collapsedCourses = new Set();
  let plannedCodes = new Set();
  let dataLoadError = '';

  const el = {
    kpiCredits: document.getElementById('tkbKpiCredits'),
    kpiCreditNote: document.getElementById('tkbKpiCreditNote'),
    kpiClasses: document.getElementById('tkbKpiClasses'),
    kpiConflicts: document.getElementById('tkbKpiConflicts'),
    dataStatus: document.getElementById('tkbDataStatus'),
    btnCopyCodes: document.getElementById('btnCopyClassCodes'),
    btnClear: document.getElementById('btnClearTkb'),

    courseCount: document.getElementById('tkbCourseCount'),
    searchInput: document.getElementById('tkbSearchInput'),
    searchClear: document.getElementById('tkbSearchClear'),
    facultyFilter: document.getElementById('tkbFacultyFilter'),
    dayFilter: document.getElementById('tkbDayFilter'),
    sessionFilter: document.getElementById('tkbSessionFilter'),
    htgdFilter: document.getElementById('tkbHtgdFilter'),
    onlyPlanned: document.getElementById('tkbOnlyPlanned'),
    onlySelected: document.getElementById('tkbOnlySelected'),
    hideConflict: document.getElementById('tkbHideConflict'),
    catalogList: document.getElementById('tkbCatalogList'),

    conflictBanner: document.getElementById('tkbConflictBanner'),
    selectedStrip: document.getElementById('tkbSelectedStrip'),
    table: document.getElementById('tkbTable'),
    tableBody: document.getElementById('tkbTableBody'),
    unscheduledWrap: document.getElementById('tkbUnscheduledWrap'),
    unscheduledList: document.getElementById('tkbUnscheduledList'),
  };

  // --- Helpers ported from Dang-Ky-Hoc-Phan-UIT/react/src/utils.ts ---

  function getDanhSachTiet(tietRaw) {
    const tiet = String(tietRaw == null ? '' : tietRaw).trim();
    if (!tiet || tiet === '*') return ['*'];
    if (tiet.includes(',')) {
      return tiet.split(',').map((s) => s.trim()).filter(Boolean);
    }
    return tiet.split('').filter(Boolean);
  }

  function getTietIndex(tietStr) {
    const s = String(tietStr || '').trim();
    if (s === TIET_ONLINE_VALUE) return TIET_ONLINE_INDEX;
    if (s === '0') return 9;
    const n = parseInt(s, 10);
    return Number.isNaN(n) ? -1 : n - 1;
  }

  function getBuoiFromTiet(tietRaw) {
    const list = getDanhSachTiet(tietRaw);
    if (list.includes('*')) return 'online';
    const indices = list.map(getTietIndex).filter((i) => i >= 0);
    if (indices.some((i) => i >= 10 && i <= 12)) return 'toi';
    if (indices.some((i) => i >= 0 && i <= 4)) return 'sang';
    if (indices.some((i) => i >= 5 && i <= 9)) return 'chieu';
    return 'online';
  }

  function getSessionTimeSlots(session) {
    const thu = String(session.Thu == null ? '' : session.Thu).trim();
    if (!thu || thu === '*') return [];
    const tiets = getDanhSachTiet(session.Tiet);
    if (tiets.length === 1 && tiets[0] === '*') return [];
    return tiets.map((t) => `${thu}-${t}`);
  }

  function getSectionTimeSlots(section) {
    const slots = [];
    for (const ses of section.sessions) {
      for (const s of getSessionTimeSlots(ses)) {
        slots.push(s);
      }
    }
    return slots;
  }

  function sectionsOverlap(secA, secB) {
    if (!secA || !secB || secA.MaLop === secB.MaLop) return false;
    const slotsA = getSectionTimeSlots(secA);
    if (slotsA.length === 0) return false;
    const setB = new Set(getSectionTimeSlots(secB));
    if (setB.size === 0) return false;
    return slotsA.some((s) => setB.has(s));
  }

  function findConflictsWithSelected(section) {
    const conflicts = [];
    for (const maLop of selectedMaLops) {
      if (maLop === section.MaLop) continue;
      const other = sectionByMaLop.get(maLop);
      if (other && sectionsOverlap(other, section)) {
        conflicts.push(other);
      }
    }
    return conflicts;
  }

  function formatDayLabel(thu) {
    const t = String(thu || '').trim();
    if (!t || t === '*') return 'Chưa xếp / Online';
    return `Thứ ${t}`;
  }

  function formatSessionSchedule(ses) {
    const thu = String(ses.Thu || '').trim();
    const tiet = String(ses.Tiet || '').trim();
    if (!thu || thu === '*') return 'Chưa xếp lịch cố định';
    if (!tiet || tiet === '*') return `Thứ ${thu} • Online`;
    const list = getDanhSachTiet(tiet);
    const idxs = list.map(getTietIndex).filter((i) => i >= 0 && i < TIME_LOOKUP.length);
    const tietText = `Tiết ${list.join(',')}`;
    if (idxs.length > 0 && idxs[0] < 10) {
      const start = TIME_LOOKUP[idxs[0]].split('–')[0].trim();
      const end = TIME_LOOKUP[idxs[idxs.length - 1]].split('–')[1]?.trim() || '';
      const timeRange = end ? ` (${start}–${end})` : '';
      return `Thứ ${thu}, ${tietText}${timeRange}`;
    }
    return `Thứ ${thu}, ${tietText}`;
  }

  function getCourseColor(maMH) {
    const str = String(maMH || '');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return COURSE_COLORS[hash % COURSE_COLORS.length];
  }

  function formatCachTuan(ct) {
    const s = String(ct == null ? '' : ct).trim();
    if (!s || s === '1') return '';
    return `Cách ${s} tuần`;
  }

  // --- Persistence ---

  function loadSelectedClasses() {
    try {
      const raw = localStorage.getItem(SELECTED_STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.map((x) => String(x || '').trim()).filter(Boolean));
      }
    } catch (_) {}
    return new Set();
  }

  function saveSelectedClasses() {
    try {
      localStorage.setItem(SELECTED_STORAGE_KEY, JSON.stringify([...selectedMaLops]));
    } catch (_) {}
  }

  function refreshPlannedCodes() {
    plannedCodes = new Set();
    if (!appState || !Array.isArray(appState.plannedSemesters)) return;
    for (const sem of appState.plannedSemesters) {
      for (const it of sem.items || []) {
        if (it && it.code) plannedCodes.add(String(it.code).trim().toUpperCase());
      }
    }
  }

  // --- Data Normalization & Indexing ---

  function normalizeRow(row) {
    if (!row || typeof row !== 'object') return null;
    const maLop = String(row.MaLop || '').trim();
    const maMH = String(row.MaMH || '').trim();
    if (!maLop || !maMH) return null;

    return {
      STT: row.STT,
      MaMH: maMH,
      MaLop: maLop,
      TenMH: String(row.TenMH || maMH).trim(),
      MaGV: String(row.MaGV || '').trim(),
      TenGV: String(row.TenGV || '').trim(),
      SiSo: String(row.SiSo == null ? '' : row.SiSo).trim(),
      SoTc: Number.isFinite(Number(row.SoTc)) ? parseInt(row.SoTc, 10) : 0,
      ThucHanh: Number(row.ThucHanh) || 0,
      HTGD: String(row.HTGD || '').trim(),
      Thu: String(row.Thu == null ? '' : row.Thu).trim() || '*',
      Tiet: String(row.Tiet == null ? '' : row.Tiet).trim() || '*',
      CachTuan: String(row.CachTuan == null ? '1' : row.CachTuan).trim(),
      PhongHoc: String(row.PhongHoc || '').trim(),
      KhoaHoc: String(row.KhoaHoc || '').trim(),
      HocKy: String(row.HocKy || '').trim(),
      NamHoc: String(row.NamHoc || '').trim(),
      HeDT: String(row.HeDT || '').trim(),
      KhoaQL: String(row.KhoaQL || '').trim(),
      NBD: String(row.NBD || '').trim(),
      NKT: String(row.NKT || '').trim(),
      GhiChu: String(row.GhiChu || '').trim(),
      NgonNgu: String(row.NgonNgu || '').trim(),
    };
  }

  function buildIndexes(rows) {
    rawRows = [];
    sectionByMaLop = new Map();
    const courseMap = new Map();

    for (const r of rows) {
      const row = normalizeRow(r);
      if (!row) continue;
      rawRows.push(row);

      let section = sectionByMaLop.get(row.MaLop);
      if (!section) {
        section = {
          MaLop: row.MaLop,
          MaMH: row.MaMH,
          TenMH: row.TenMH,
          SoTc: row.SoTc,
          MaGV: row.MaGV,
          TenGV: row.TenGV,
          SiSo: row.SiSo,
          HTGD: row.HTGD,
          KhoaQL: row.KhoaQL,
          HeDT: row.HeDT,
          NgonNgu: row.NgonNgu,
          GhiChu: row.GhiChu,
          NBD: row.NBD,
          NKT: row.NKT,
          color: getCourseColor(row.MaMH),
          sessions: [],
        };
        sectionByMaLop.set(row.MaLop, section);
      }

      // Deduplicate identical Thu+Tiet+PhongHoc rows
      const dup = section.sessions.some(
        (s) => s.Thu === row.Thu && s.Tiet === row.Tiet && s.PhongHoc === row.PhongHoc
      );
      if (!dup) {
        section.sessions.push({
          Thu: row.Thu,
          Tiet: row.Tiet,
          PhongHoc: row.PhongHoc,
          CachTuan: row.CachTuan,
          NBD: row.NBD,
          NKT: row.NKT,
          buoi: getBuoiFromTiet(row.Tiet),
        });
      }

      if (!section.TenGV && row.TenGV) section.TenGV = row.TenGV;
      if (!section.GhiChu && row.GhiChu) section.GhiChu = row.GhiChu;
      if (!section.SoTc && row.SoTc) section.SoTc = row.SoTc;

      let group = courseMap.get(row.MaMH);
      if (!group) {
        group = {
          MaMH: row.MaMH,
          TenMH: row.TenMH,
          SoTc: row.SoTc,
          KhoaQL: row.KhoaQL,
          color: getCourseColor(row.MaMH),
          sections: [],
        };
        courseMap.set(row.MaMH, group);
      }
      if (!group.sections.includes(section)) {
        group.sections.push(section);
      }
    }

    classSections = [...sectionByMaLop.values()].sort((a, b) => a.MaLop.localeCompare(b.MaLop));
    for (const g of courseMap.values()) {
      g.sections.sort((a, b) => a.MaLop.localeCompare(b.MaLop));
    }
    courseGroups = [...courseMap.values()].sort((a, b) => a.MaMH.localeCompare(b.MaMH));

    // Prune stale selected class codes that no longer exist if data is loaded
    if (classSections.length > 0) {
      let pruned = false;
      for (const code of [...selectedMaLops]) {
        if (!sectionByMaLop.has(code)) {
          selectedMaLops.delete(code);
          pruned = true;
        }
      }
      if (pruned) saveSelectedClasses();
    }

    populateFilterOptions();
  }

  function populateFilterOptions() {
    const faculties = new Set();
    const htgds = new Set();
    for (const s of classSections) {
      if (s.KhoaQL) faculties.add(s.KhoaQL);
      if (s.HTGD) htgds.add(s.HTGD);
    }

    const prevFac = el.facultyFilter.value || 'all';
    el.facultyFilter.innerHTML = '<option value="all">Tất cả khoa</option>';
    [...faculties].sort().forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      el.facultyFilter.appendChild(opt);
    });
    if ([...faculties].includes(prevFac)) el.facultyFilter.value = prevFac;

    const prevHtgd = el.htgdFilter.value || 'all';
    el.htgdFilter.innerHTML = '<option value="all">Tất cả HTGD</option>';
    [...htgds].sort().forEach((h) => {
      const opt = document.createElement('option');
      opt.value = h;
      opt.textContent = h;
      el.htgdFilter.appendChild(opt);
    });
    if ([...htgds].includes(prevHtgd)) el.htgdFilter.value = prevHtgd;
  }

  // --- Fetching data/tkb-data.json ---

  async function loadTkbData() {
    dataLoadError = '';
    try {
      const res = await fetch(`${DATA_URL}?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();

      if (Array.isArray(json)) {
        tkbMeta = { title: 'Thời khóa biểu dự kiến', updatedAt: '' };
        buildIndexes(json);
      } else if (json && Array.isArray(json.classes)) {
        tkbMeta = json.meta || {};
        buildIndexes(json.classes);
      } else {
        throw new Error('Cấu trúc file JSON không đúng (cần mảng classes).');
      }
    } catch (err) {
      console.error('[UIT TKB] Failed to load tkb-data.json:', err);
      dataLoadError = err && err.message ? err.message : 'Không thể tải dữ liệu TKB.';
      tkbMeta = null;
      buildIndexes([]);
    }
    renderAll();
  }

  // --- Calculations ---

  function getSelectedSections() {
    const out = [];
    for (const maLop of selectedMaLops) {
      const sec = sectionByMaLop.get(maLop);
      if (sec) out.push(sec);
    }
    return out;
  }

  function calcTotalCredits(sections) {
    // Deduplicate by MaLop (already unique in selectedSections)
    return sections.reduce((acc, s) => acc + (Number(s.SoTc) || 0), 0);
  }

  function calcConflictPairs(sections) {
    const pairs = [];
    for (let i = 0; i < sections.length; i++) {
      for (let j = i + 1; j < sections.length; j++) {
        if (sectionsOverlap(sections[i], sections[j])) {
          pairs.push([sections[i], sections[j]]);
        }
      }
    }
    return pairs;
  }

  // --- Rendering ---

  function renderDataStatus() {
    if (dataLoadError) {
      el.dataStatus.innerHTML = `<span style="color: var(--danger);">Lỗi tải dữ liệu: ${S.escapeHtml(dataLoadError)}</span>`;
      return;
    }
    if (classSections.length === 0) {
      el.dataStatus.textContent = 'Chưa có dữ liệu TKB (sẽ đồng bộ vào ngày 06/01)';
      return;
    }
    const parts = [];
    if (tkbMeta && tkbMeta.semester) parts.push(`HK${tkbMeta.semester}`);
    if (tkbMeta && tkbMeta.academicYear) parts.push(tkbMeta.academicYear);
    parts.push(`${classSections.length} lớp • ${courseGroups.length} học phần`);
    if (tkbMeta && tkbMeta.updatedAt) parts.push(`Cập nhật: ${tkbMeta.updatedAt}`);
    el.dataStatus.textContent = parts.join(' • ');
  }

  function renderSummary() {
    const selected = getSelectedSections();
    const totalTC = calcTotalCredits(selected);
    const conflictPairs = calcConflictPairs(selected);

    el.kpiCredits.textContent = String(totalTC);
    if (totalTC === 0) {
      el.kpiCredits.style.color = 'var(--text)';
      el.kpiCreditNote.textContent = '14–24 TC';
    } else if (totalTC < 14) {
      el.kpiCredits.style.color = 'var(--warn)';
      el.kpiCreditNote.textContent = 'Chưa đủ 14 TC';
    } else if (totalTC > 24) {
      el.kpiCredits.style.color = 'var(--danger)';
      el.kpiCreditNote.textContent = 'Vượt 24 TC';
    } else {
      el.kpiCredits.style.color = 'var(--done)';
      el.kpiCreditNote.textContent = 'Đạt 14–24 TC';
    }

    el.kpiClasses.textContent = String(selected.length);
    el.kpiConflicts.textContent = String(conflictPairs.length);
    el.kpiConflicts.style.color = conflictPairs.length > 0 ? 'var(--danger)' : 'var(--done)';

    if (conflictPairs.length > 0) {
      const desc = conflictPairs
        .slice(0, 3)
        .map(([a, b]) => `${a.MaLop} ↔ ${b.MaLop}`)
        .join(', ');
      const extra = conflictPairs.length > 3 ? ` (+${conflictPairs.length - 3})` : '';
      el.conflictBanner.hidden = false;
      el.conflictBanner.textContent = `⚠ Trùng lịch: ${desc}${extra}`;
    } else {
      el.conflictBanner.hidden = true;
      el.conflictBanner.textContent = '';
    }

    renderSelectedStrip(selected, conflictPairs);
  }

  function renderSelectedStrip(selected, conflictPairs) {
    if (selected.length === 0) {
      el.selectedStrip.hidden = true;
      el.selectedStrip.innerHTML = '';
      return;
    }

    const conflictedSet = new Set();
    for (const [a, b] of conflictPairs) {
      conflictedSet.add(a.MaLop);
      conflictedSet.add(b.MaLop);
    }

    el.selectedStrip.hidden = false;
    el.selectedStrip.innerHTML = '';
    for (const sec of selected) {
      const isConflict = conflictedSet.has(sec.MaLop);
      const chip = document.createElement('span');
      chip.className = `tkb-selected-chip${isConflict ? ' is-conflict' : ''}`;
      chip.style.setProperty('--course-color', sec.color);
      chip.title = `${sec.TenMH} — GV: ${sec.TenGV || 'Chưa rõ'}`;
      chip.innerHTML = `
        <span class="tkb-chip-dot"></span>
        <strong>${S.escapeHtml(sec.MaLop)}</strong>
        <span class="tkb-chip-gv">${S.escapeHtml(sec.TenGV || '—')}</span>
        <button type="button" class="tkb-chip-remove" aria-label="Bỏ chọn ${S.escapeHtml(sec.MaLop)}">×</button>
      `;
      chip.querySelector('.tkb-chip-remove').addEventListener('click', () => toggleSection(sec.MaLop));
      el.selectedStrip.appendChild(chip);
    }
  }

  function hasViDiacritics(str) {
    const s = String(str || '');
    if (/[đĐ]/.test(s)) return true;
    return /[\u0300-\u036f]/.test(s.normalize('NFD'));
  }

  function normalizeExactVi(str) {
    return String(str || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function matchesSearch(hayRaw, queryRaw) {
    const q = normalizeExactVi(queryRaw);
    if (!q) return true;
    const hayExact = normalizeExactVi(hayRaw);
    const hayPlain = S.normalizeVi(hayRaw);
    const tokens = q.split(' ').filter(Boolean);
    return tokens.every((tok) => {
      if (hasViDiacritics(tok)) {
        return hayExact.includes(tok);
      }
      return hayPlain.includes(S.normalizeVi(tok));
    });
  }

  function renderCatalog() {
    const queryRaw = el.searchInput.value;
    const query = queryRaw.trim();
    const fac = el.facultyFilter.value;
    const day = el.dayFilter.value;
    const sessionType = el.sessionFilter.value;
    const htgd = el.htgdFilter.value;
    const onlyPlanned = el.onlyPlanned.checked;
    const onlySelected = el.onlySelected.checked;
    const hideConflict = el.hideConflict.checked;

    const filteredGroups = [];
    let totalMatchedSections = 0;

    for (const group of courseGroups) {
      const isPlanned = plannedCodes.has(group.MaMH.toUpperCase());
      if (onlyPlanned && !isPlanned) continue;

      const matchedSections = group.sections.filter((sec) => {
        if (onlySelected && !selectedMaLops.has(sec.MaLop)) return false;
        if (fac !== 'all' && sec.KhoaQL !== fac) return false;
        if (htgd !== 'all' && sec.HTGD !== htgd) return false;

        if (day !== 'all') {
          const matchDay = sec.sessions.some((s) =>
            day === '*' ? s.Thu === '*' || !s.Thu : s.Thu === day
          );
          if (!matchDay) return false;
        }

        if (sessionType !== 'all') {
          const matchBuoi = sec.sessions.some((s) => s.buoi === sessionType);
          if (!matchBuoi) return false;
        }

        if (hideConflict && !selectedMaLops.has(sec.MaLop)) {
          if (findConflictsWithSelected(sec).length > 0) return false;
        }

        if (query) {
          const hay = `${sec.MaMH} ${sec.MaLop} ${sec.TenMH} ${sec.TenGV} ${sec.MaGV} ${sec.PhongHoc} ${sec.GhiChu}`;
          if (!matchesSearch(hay, queryRaw)) return false;
        }

        return true;
      });

      if (matchedSections.length > 0) {
        filteredGroups.push({ group, matchedSections, isPlanned });
        totalMatchedSections += matchedSections.length;
      }
    }

    // Put planned courses first for convenience
    filteredGroups.sort((a, b) => {
      if (a.isPlanned !== b.isPlanned) return a.isPlanned ? -1 : 1;
      return a.group.MaMH.localeCompare(b.group.MaMH);
    });

    el.courseCount.textContent = String(totalMatchedSections);

    if (classSections.length === 0) {
      el.catalogList.innerHTML = `
        <div class="catalog-empty">
          <strong>Chưa có danh sách lớp</strong><br />
          Dữ liệu TKB từ file Excel sẽ được cập nhật thành JSON và đồng bộ vào ngày <strong>06/01</strong>.
        </div>
      `;
      return;
    }

    if (filteredGroups.length === 0) {
      el.catalogList.innerHTML = `
        <div class="catalog-empty">
          Không tìm thấy lớp học phần phù hợp với bộ lọc hiện tại.
        </div>
      `;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const { group, matchedSections, isPlanned } of filteredGroups) {
      const hasSelectedInGroup = group.sections.some((s) => selectedMaLops.has(s.MaLop));
      const isCollapsed = !query && !onlySelected && collapsedCourses.has(group.MaMH);

      const groupEl = document.createElement('div');
      groupEl.className = `tkb-course-group${isCollapsed ? ' is-collapsed' : ''}${hasSelectedInGroup ? ' has-selected' : ''}`;
      groupEl.style.setProperty('--course-color', group.color);

      const headerBtn = document.createElement('button');
      headerBtn.type = 'button';
      headerBtn.className = 'tkb-course-header';
      headerBtn.innerHTML = `
        <span class="tkb-course-header-main">
          <span class="chevron">▼</span>
          <span class="tkb-course-dot"></span>
          <span class="course-code">${S.escapeHtml(group.MaMH)}</span>
          ${isPlanned ? '<span class="tkb-planned-badge" title="Môn có trong Dự kiến kỳ sau">Dự kiến</span>' : ''}
          <span class="tkb-course-title">${S.escapeHtml(group.TenMH)}</span>
        </span>
        <span class="tkb-course-meta">${group.SoTc} TC • ${matchedSections.length} lớp</span>
      `;
      headerBtn.addEventListener('click', () => {
        if (collapsedCourses.has(group.MaMH)) collapsedCourses.delete(group.MaMH);
        else collapsedCourses.add(group.MaMH);
        groupEl.classList.toggle('is-collapsed');
      });

      const listEl = document.createElement('div');
      listEl.className = 'tkb-section-list';

      for (const sec of matchedSections) {
        const isSelected = selectedMaLops.has(sec.MaLop);
        const conflicts = isSelected ? [] : findConflictsWithSelected(sec);
        const isConflicted = conflicts.length > 0;

        const card = document.createElement('div');
        card.className = `tkb-section-card${isSelected ? ' is-selected' : ''}${isConflicted ? ' is-conflict' : ''}`;
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.setAttribute('aria-pressed', String(isSelected));

        const schedulesHtml = sec.sessions
          .map((ses) => {
            const room = ses.PhongHoc ? ` • ${S.escapeHtml(ses.PhongHoc)}` : '';
            const ct = formatCachTuan(ses.CachTuan);
            const ctHtml = ct ? ` <span class="tkb-ct-tag">${S.escapeHtml(ct)}</span>` : '';
            return `<div class="tkb-sec-schedule">${S.escapeHtml(formatSessionSchedule(ses))}${room}${ctHtml}</div>`;
          })
          .join('');

        const metaParts = [];
        if (sec.HTGD) metaParts.push(sec.HTGD);
        if (sec.SiSo) metaParts.push(`SS: ${sec.SiSo}`);
        if (sec.NgonNgu) metaParts.push(sec.NgonNgu);

        card.innerHTML = `
          <div class="tkb-sec-top">
            <span class="tkb-sec-code">${S.escapeHtml(sec.MaLop)}</span>
            <span class="tkb-sec-badges">
              ${metaParts.length ? `<span class="tkb-sec-meta">${S.escapeHtml(metaParts.join(' • '))}</span>` : ''}
              <span class="tkb-sec-check">${isSelected ? '✓' : '＋'}</span>
            </span>
          </div>
          <div class="tkb-sec-gv">
            <span class="tkb-gv-label">GV:</span>
            <span class="tkb-gv-name">${S.escapeHtml(sec.TenGV || 'Chưa phân công')}</span>
          </div>
          <div class="tkb-sec-schedules">${schedulesHtml}</div>
          ${sec.GhiChu ? `<div class="tkb-sec-note">${S.escapeHtml(sec.GhiChu)}</div>` : ''}
          ${
            isConflicted
              ? `<div class="tkb-sec-conflict">⚠ Trùng lịch với ${S.escapeHtml(conflicts.map((c) => c.MaLop).join(', '))}</div>`
              : ''
          }
        `;

        card.addEventListener('click', () => toggleSection(sec.MaLop));
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleSection(sec.MaLop);
          }
        });
        card.addEventListener('mouseenter', () => {
          if (!selectedMaLops.has(sec.MaLop)) {
            hoveredMaLop = sec.MaLop;
            renderGrid();
          }
        });
        card.addEventListener('mouseleave', () => {
          if (hoveredMaLop === sec.MaLop) {
            hoveredMaLop = null;
            renderGrid();
          }
        });

        listEl.appendChild(card);
      }

      groupEl.appendChild(headerBtn);
      groupEl.appendChild(listEl);
      frag.appendChild(groupEl);
    }

    el.catalogList.innerHTML = '';
    el.catalogList.appendChild(frag);
  }

  function renderGrid() {
    const activeSections = getSelectedSections();
    const previewSection =
      hoveredMaLop && !selectedMaLops.has(hoveredMaLop) ? sectionByMaLop.get(hoveredMaLop) || null : null;

    // Build cell matrix: 14 rows (0..9 day, 10..12 night, 13 online *) x days 2..7
    const matrix = Array.from({ length: 14 }, () => {
      const row = {};
      for (const d of DAYS) row[d] = [];
      return row;
    });
    const unscheduled = [];

    function placeSectionOnGrid(sec, isPreview) {
      let hasPlaced = false;
      for (const ses of sec.sessions) {
        const thuNum = parseInt(ses.Thu, 10);
        if (!DAYS.includes(thuNum)) {
          if (!isPreview) unscheduled.push({ sec, ses });
          continue;
        }
        const tietList = getDanhSachTiet(ses.Tiet);
        const idxs = tietList.map(getTietIndex).filter((i) => i >= 0 && i < 14).sort((a, b) => a - b);
        if (idxs.length === 0) {
          if (!isPreview) unscheduled.push({ sec, ses });
          continue;
        }
        hasPlaced = true;
        // Group consecutive period indices so multi-period classes span cleanly
        const groups = [];
        for (const i of idxs) {
          const last = groups[groups.length - 1];
          if (last && i === last[last.length - 1] + 1) last.push(i);
          else groups.push([i]);
        }
        for (const g of groups) {
          const entry = {
            sec,
            ses,
            isPreview,
            span: g.length,
            startIdx: g[0],
            isHead: true,
          };
          matrix[g[0]][thuNum].push(entry);
          for (let k = 1; k < g.length; k++) {
            matrix[g[k]][thuNum].push({ ...entry, isHead: false });
          }
        }
      }
      if (!hasPlaced && isPreview) {
        unscheduled.push({ sec, ses: sec.sessions[0], isPreview: true });
      }
    }

    for (const sec of activeSections) placeSectionOnGrid(sec, false);
    if (previewSection) placeSectionOnGrid(previewSection, true);

    const frag = document.createDocumentFragment();
    for (let rowIdx = 0; rowIdx < 14; rowIdx++) {
      // Always show periods 1-10; show evening (11-13) and online (*) only when occupied
      const hasAny = DAYS.some((d) => matrix[rowIdx][d].length > 0);
      if (rowIdx >= 10 && !hasAny) continue;

      const tr = document.createElement('tr');
      const tietLabel = rowIdx === TIET_ONLINE_INDEX ? 'Online (*)' : `Tiết ${rowIdx + 1}`;
      const timeLabel = TIME_LOOKUP[rowIdx];

      const th = document.createElement('td');
      th.className = 'tkb-cell-tiet';
      th.innerHTML = `<strong>${tietLabel}</strong><span>${timeLabel}</span>`;
      tr.appendChild(th);

      for (const d of DAYS) {
        const entries = matrix[rowIdx][d];
        const heads = entries.filter((e) => e.isHead);
        const nonHeads = entries.filter((e) => !e.isHead);

        // If a single selected class cleanly spans this cell with nothing else overlapping
        if (entries.length === 1 && nonHeads.length === 1) {
          continue; // covered by rowSpan above
        }

        const td = document.createElement('td');
        td.className = 'tkb-cell';

        // Only use rowSpan when there is a single block with no overlaps
        if (entries.length === 1 && heads.length === 1 && heads[0].span > 1) {
          // Verify no other row in this span has extra overlapping entries
          let cleanSpan = true;
          for (let r = rowIdx + 1; r < rowIdx + heads[0].span; r++) {
            if (matrix[r][d].length !== 1) {
              cleanSpan = false;
              break;
            }
          }
          if (cleanSpan) {
            td.rowSpan = heads[0].span;
            td.classList.add('tkb-cell-filled');
            td.appendChild(buildGridBlock(heads[0], false));
            tr.appendChild(td);
            continue;
          }
        }

        if (entries.length > 0) {
          const isOverlap = entries.filter((e) => !e.isPreview).length > 1;
          const hasPreviewOverlap = entries.some((e) => e.isPreview) && entries.some((e) => !e.isPreview);
          if (isOverlap) td.classList.add('is-conflict-cell');
          else if (hasPreviewOverlap) td.classList.add('is-preview-conflict');

          // Render heads first; if a continued block overlaps, show compact continuation marker
          const toRender = heads.length > 0 ? entries : [entries[0]];
          for (const item of toRender) {
            td.appendChild(buildGridBlock(item, isOverlap || hasPreviewOverlap));
          }
        }

        tr.appendChild(td);
      }

      frag.appendChild(tr);
    }

    el.tableBody.innerHTML = '';
    el.tableBody.appendChild(frag);

    // Unscheduled / Online classes
    if (unscheduled.length === 0) {
      el.unscheduledWrap.hidden = true;
      el.unscheduledList.innerHTML = '';
    } else {
      el.unscheduledWrap.hidden = false;
      el.unscheduledList.innerHTML = '';
      for (const item of unscheduled) {
        el.unscheduledList.appendChild(buildGridBlock(item, false));
      }
    }
  }

  function buildGridBlock(item, isConflict) {
    const { sec, ses, isPreview } = item;
    const block = document.createElement('div');
    block.className = `tkb-block${isPreview ? ' is-preview' : ''}${isConflict && !isPreview ? ' is-conflict' : ''}`;
    block.style.setProperty('--course-color', sec.color);

    const ct = formatCachTuan(ses && ses.CachTuan);
    const metaLine = [ses && ses.PhongHoc ? ses.PhongHoc : '', ct].filter(Boolean).join(' • ');
    const tooltipLines = [
      `${sec.MaLop} — ${sec.TenMH} (${sec.SoTc} TC)`,
      `GV: ${sec.TenGV || 'Chưa phân công'}`,
      ses ? formatSessionSchedule(ses) : '',
      ses && ses.PhongHoc ? `Phòng: ${ses.PhongHoc}` : '',
      sec.NBD || sec.NKT ? `Thời gian: ${sec.NBD || '?'} → ${sec.NKT || '?'}` : '',
      sec.GhiChu ? `Ghi chú: ${sec.GhiChu}` : '',
      isPreview ? '(Đang xem trước — nhấn vào lớp bên trái để chọn)' : '(Nhấn để bỏ chọn lớp này)',
    ].filter(Boolean);
    block.title = tooltipLines.join('\n');

    block.innerHTML = `
      <div class="tkb-block-code">${S.escapeHtml(sec.MaLop)}</div>
      <div class="tkb-block-name">${S.escapeHtml(sec.TenMH)}</div>
      <div class="tkb-block-gv">${S.escapeHtml(sec.TenGV || 'Chưa rõ GV')}</div>
      ${metaLine ? `<div class="tkb-block-meta">${S.escapeHtml(metaLine)}</div>` : ''}
    `;

    if (!isPreview) {
      block.addEventListener('click', () => toggleSection(sec.MaLop));
    }
    return block;
  }

  function renderAll() {
    refreshPlannedCodes();
    renderDataStatus();
    renderSummary();
    renderCatalog();
    renderGrid();
  }

  // --- Actions ---

  function toggleSection(maLop) {
    if (selectedMaLops.has(maLop)) {
      selectedMaLops.delete(maLop);
      saveSelectedClasses();
      renderAll();
      S.showToast(`Đã bỏ chọn ${maLop}.`, 'info');
      return;
    }

    const sec = sectionByMaLop.get(maLop);
    if (!sec) return;

    const conflicts = findConflictsWithSelected(sec);
    selectedMaLops.add(maLop);
    hoveredMaLop = null;
    saveSelectedClasses();
    renderAll();

    if (conflicts.length > 0) {
      S.showToast(
        `Đã thêm ${maLop} (lưu ý trùng lịch với ${conflicts.map((c) => c.MaLop).join(', ')}).`,
        'warn'
      );
    } else {
      S.showToast(`Đã thêm ${maLop} — ${sec.TenGV || sec.TenMH}.`, 'success');
    }
  }

  function copySelectedCodes() {
    const codes = [...selectedMaLops];
    if (codes.length === 0) {
      S.showToast('Chưa chọn lớp nào để sao chép.', 'warn');
      return;
    }
    const text = codes.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => S.showToast(`Đã sao chép ${codes.length} mã lớp.`, 'success'),
        () => S.showToast('Không thể sao chép tự động.', 'danger')
      );
    } else {
      S.showToast('Trình duyệt không hỗ trợ clipboard.', 'warn');
    }
  }

  function clearSelected() {
    if (selectedMaLops.size === 0) return;
    if (!confirm(`Bỏ chọn tất cả ${selectedMaLops.size} lớp trong thời khóa biểu?`)) return;
    selectedMaLops.clear();
    hoveredMaLop = null;
    saveSelectedClasses();
    renderAll();
    S.showToast('Đã xóa toàn bộ lớp đã chọn.', 'info');
  }

  // --- Event Bindings ---

  function syncSearchClearBtn() {
    if (el.searchClear) {
      el.searchClear.hidden = !el.searchInput.value;
    }
  }

  el.searchInput.addEventListener('input', () => {
    syncSearchClearBtn();
    renderCatalog();
  });
  if (el.searchClear) {
    el.searchClear.addEventListener('click', () => {
      el.searchInput.value = '';
      syncSearchClearBtn();
      renderCatalog();
      el.searchInput.focus();
    });
  }
  syncSearchClearBtn();
  el.facultyFilter.addEventListener('change', renderCatalog);
  el.dayFilter.addEventListener('change', renderCatalog);
  el.sessionFilter.addEventListener('change', renderCatalog);
  el.htgdFilter.addEventListener('change', renderCatalog);
  el.onlyPlanned.addEventListener('change', renderCatalog);
  el.onlySelected.addEventListener('change', renderCatalog);
  el.hideConflict.addEventListener('change', renderCatalog);
  el.btnCopyCodes.addEventListener('click', copySelectedCodes);
  el.btnClear.addEventListener('click', clearSelected);

  let dataLoaded = false;

  function bootWithState(nextState) {
    appState = nextState;
    selectedMaLops = loadSelectedClasses();
    if (!dataLoaded) {
      dataLoaded = true;
      loadTkbData();
    } else {
      renderAll();
    }
  }

  function onShowView() {
    if (!appState) return;
    if (!dataLoaded) {
      dataLoaded = true;
      loadTkbData();
    } else {
      renderAll();
    }
  }

  window.UITViews = window.UITViews || {};
  window.UITViews.tkb = {
    init: bootWithState,
    onProgramChange: bootWithState,
    render: renderAll,
    onShow: onShowView,
  };
})();
