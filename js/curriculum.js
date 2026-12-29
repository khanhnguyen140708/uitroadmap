(() => {
  'use strict';

  const S = window.CE21Store;
  let state = null;

  const el = {
    heroProgramTitle: document.getElementById('heroProgramTitle'),
    heroProgramSub: document.getElementById('heroProgramSub'),
    blockGrid: document.getElementById('blockGrid'),
    tabList: document.getElementById('tabList'),
    tabRoadmap: document.getElementById('tabRoadmap'),
    tableFilterBar: document.getElementById('tableFilterBar'),
    searchInput: document.getElementById('searchInput'),
    catSelect: document.getElementById('catSelect'),
    statusSelect: document.getElementById('statusSelect'),
    viewList: document.getElementById('viewList'),
    viewRoadmap: document.getElementById('viewRoadmap'),
    courseTableBody: document.getElementById('courseTableBody'),
  };

  function renderHero() {
    const meta = window.CURRICULUM_META;
    if (!meta) return;
    const unit = S.getCreditUnit();
    const mandatoryCount = (window.COURSES_DATA || []).filter((c) => c.type === 'Bắt buộc').length;
    if (el.heroProgramTitle) {
      el.heroProgramTitle.textContent = `${meta.programName} (${meta.cohort})`;
    }
    if (el.heroProgramSub) {
      const noteHtml = meta.note ? `<br/><span style="color: var(--warn); font-size: 12px;">⚠ ${S.escapeHtml(meta.note)}</span>` : '';
      el.heroProgramSub.innerHTML =
        `Tổng số tín chỉ tích lũy tối thiểu toàn khóa: <strong>${meta.totalCreditsRequired} ${S.escapeHtml(unit)}</strong>` +
        ` • <strong>${(window.COURSES_DATA || []).length}</strong> học phần (${mandatoryCount} bắt buộc)${noteHtml}`;
    }
    const semCount = (window.DEFAULT_SEMESTER_PLAN || []).length;
    el.tabRoadmap.textContent = semCount > 0 ? `Lộ trình chuẩn ${semCount} học kỳ` : 'Lộ trình chuẩn';
  }

  function populateCategories() {
    el.catSelect.innerHTML = '<option value="all">Tất cả nhóm kiến thức</option>';
    for (const cat of COURSE_CATEGORIES) {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.label;
      el.catSelect.appendChild(opt);
    }
  }

  function renderBlocks() {
    const stats = S.calcOverallStats(state);
    const activeCat = el.catSelect.value;
    el.blockGrid.innerHTML = '';

    for (const b of S.SUMMARY_BUCKETS) {
      const actual = stats.bucketActual[b.id] || 0;
      const planned = stats.bucketPlanned[b.id] || 0;
      const card = document.createElement('div');
      card.className = `block-card${activeCat === b.filterVal ? ' is-active' : ''}`;
      card.style.setProperty('--cat-color', b.color);
      card.title = `Nhấn để lọc khối ${b.label}`;
      card.innerHTML = `
        <div class="block-card-title">${S.escapeHtml(b.label)}</div>
        <div class="block-card-stats">
          <span><strong>${actual}</strong> / ${b.req} TC thực tế</span>
          ${planned > 0 ? `<span style="color: var(--planned);">+${planned} dự kiến</span>` : ''}
        </div>
      `;
      card.addEventListener('click', () => {
        showListTab(true);
        el.catSelect.value = b.filterVal;
        syncActiveBlockCard();
        renderTable({ animate: true });
      });
      el.blockGrid.appendChild(card);
    }
  }

  function syncActiveBlockCard() {
    const activeCat = el.catSelect.value;
    const cards = el.blockGrid.querySelectorAll('.block-card');
    S.SUMMARY_BUCKETS.forEach((b, i) => {
      if (cards[i]) cards[i].classList.toggle('is-active', activeCat === b.filterVal);
    });
  }

  function triggerPopBlur(targetEl) {
    if (!targetEl) return;
    targetEl.classList.remove('is-pop-blur');
    void targetEl.offsetWidth;
    targetEl.classList.add('is-pop-blur');
  }

  function getStatusBadgeHtml(code) {
    const loc = S.findCourseLocation(state, code);
    const course = S.getCourse(state, code);
    const autoEnDone = Boolean(state.englishCompleted && S.isEnglishCourse(course));
    if (!loc) {
      if (autoEnDone) return '<span class="status-pill status-done">Đã học • Chuẩn TA</span>';
      return '<span style="color: var(--text-muted); font-size: 11.5px;">Chưa xếp</span>';
    }
    const st = autoEnDone ? 'done' : (loc.item.status || (loc.bucket === 'planned' ? 'planned' : 'doing'));
    const label = S.STATUS_META[st] ? S.STATUS_META[st].label : st;
    return `<span class="status-pill status-${st}">${label} • ${S.escapeHtml(loc.sem.name)}</span>`;
  }

  function renderTable(options) {
    const animate = Boolean(options && options.animate);
    const query = S.normalizeVi(el.searchInput.value);
    const catFilter = el.catSelect.value;
    const statusFilter = el.statusSelect.value;

    const courses = S.getAllCourses(state).filter((c) => {
      if (catFilter !== 'all' && c.category !== catFilter) return false;
      const loc = S.findCourseLocation(state, c.code);
      const autoEnDone = Boolean(state.englishCompleted && S.isEnglishCourse(c));
      const st = autoEnDone ? 'done' : (loc ? (loc.item.status || (loc.bucket === 'planned' ? 'planned' : 'doing')) : 'none');
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (!query) return true;
      const hay = S.normalizeVi(`${c.code} ${c.nameVi} ${c.nameEn || ''} ${c.orientation || ''}`);
      return hay.includes(query);
    });

    if (courses.length === 0) {
      el.courseTableBody.innerHTML =
        '<tr><td colspan="8" style="text-align:center; padding: 28px; color: var(--text-muted);">Không tìm thấy học phần phù hợp.</td></tr>';
      if (animate) triggerPopBlur(el.courseTableBody);
      return;
    }

    const frag = document.createDocumentFragment();
    courses.forEach((c, idx) => {
      const cat = S.getCategory(c.category);
      const tr = document.createElement('tr');
      tr.style.setProperty('--cat-color', cat.color);
      if (animate && idx < 12) tr.style.setProperty('--row-i', String(idx));
      const tcText = c.separateCredits ? 'Riêng' : c.credits;
      tr.innerHTML = `
        <td><span class="course-code">${S.escapeHtml(c.code)}</span></td>
        <td>
          <div style="font-weight: 500;">${S.escapeHtml(c.nameVi)}</div>
          ${c.nameEn ? `<div style="font-size: 11px; color: var(--text-muted);">${S.escapeHtml(c.nameEn)}</div>` : ''}
        </td>
        <td>
          <span class="cat-badge"><i style="background:${cat.color}"></i>${S.escapeHtml(cat.shortLabel)}</span>
        </td>
        <td style="color: var(--text-secondary);">${S.escapeHtml(c.type || '')}</td>
        <td class="num"><strong>${tcText}</strong></td>
        <td class="num" style="color: var(--text-muted);">${c.separateCredits ? '-' : c.lt}</td>
        <td class="num" style="color: var(--text-muted);">${c.separateCredits ? '-' : c.th}</td>
        <td>${getStatusBadgeHtml(c.code)}</td>
      `;
      frag.appendChild(tr);
    });

    el.courseTableBody.innerHTML = '';
    el.courseTableBody.appendChild(frag);
    if (animate) triggerPopBlur(el.courseTableBody);
  }

  function renderRoadmap() {
    el.viewRoadmap.innerHTML = '';
    const plans = window.DEFAULT_SEMESTER_PLAN || [];
    if (plans.length === 0) {
      el.viewRoadmap.innerHTML =
        `<div style="grid-column: 1 / -1; text-align: center; padding: 36px 16px; color: var(--text-muted);">` +
        `Portal UIT chưa công bố bảng lộ trình từng học kỳ cho chương trình này.` +
        ` <a href="${S.escapeHtml((window.CURRICULUM_META && window.CURRICULUM_META.sourceUrl) || 'https://portal.uit.edu.vn/chuong-trinh-dao-tao')}" target="_blank" rel="noopener noreferrer" style="color: var(--primary);">Xem trực tiếp Portal UIT ↗</a>` +
        `</div>`;
      return;
    }
    for (const semPlan of plans) {
      let totalTC = 0;
      const listHtml = semPlan.courses
        .map((code) => {
          const c = S.getCourse(state, code);
          if (!c) return '';
          if (!c.separateCredits) totalTC += Number(c.credits) || 0;
          const cat = S.getCategory(c.category);
          return `
            <li style="--cat-color: ${cat.color}">
              <span class="rm-left">
                <span class="course-code">${S.escapeHtml(c.code)}</span>
                <span class="rm-name" title="${S.escapeHtml(c.nameVi)}">${S.escapeHtml(c.nameVi)}</span>
              </span>
              <span class="course-credits">${c.separateCredits ? 'Riêng' : c.credits + ' TC'}</span>
            </li>
          `;
        })
        .join('');

      const card = document.createElement('div');
      card.className = 'roadmap-card';
      card.innerHTML = `
        <div class="roadmap-card-head">
          <strong>${S.escapeHtml(semPlan.name)}</strong>
          <span class="credit-badge">${totalTC} TC</span>
        </div>
        <ul class="roadmap-list">${listHtml}</ul>
        <button type="button" class="btn btn-secondary" data-copy-plan="${semPlan.id}" style="margin-top: auto; height: 30px; font-size: 11.5px;">
          ＋ Chép sang Dự kiến
        </button>
      `;

      card.querySelector('[data-copy-plan]').addEventListener('click', () => {
        copyRoadmapSemToPlanner(semPlan);
      });

      el.viewRoadmap.appendChild(card);
    }
  }

  function copyRoadmapSemToPlanner(semPlan) {
    const newItems = [];
    for (const code of semPlan.courses) {
      // Avoid duplicating if already present in actual or planned
      if (!S.findCourseLocation(state, code)) {
        newItems.push({ code, status: 'planned' });
      }
    }
    if (newItems.length === 0) {
      S.showToast(`Tất cả môn của ${semPlan.name} đã có trong Thực tế hoặc Dự kiến.`, 'warn');
      return;
    }
    state.plannedSemesters.push({
      id: `plan_${Date.now()}`,
      name: `${semPlan.name} (Dự kiến)`,
      items: newItems,
    });
    S.saveState(state);
    renderBlocks();
    renderTable();
    S.showToast(`Đã chép ${newItems.length} môn của ${semPlan.name} sang trang Dự kiến.`, 'success');
  }

  function showListTab(skipAnimate) {
    el.tabList.classList.add('is-active');
    el.tabRoadmap.classList.remove('is-active');
    el.viewList.hidden = false;
    el.tableFilterBar.style.display = 'flex';
    el.viewRoadmap.hidden = true;
    if (!skipAnimate) triggerPopBlur(el.viewList);
  }

  function showRoadmapTab() {
    el.tabRoadmap.classList.add('is-active');
    el.tabList.classList.remove('is-active');
    el.viewList.hidden = true;
    el.tableFilterBar.style.display = 'none';
    el.viewRoadmap.hidden = false;
    renderRoadmap();
    triggerPopBlur(el.viewRoadmap);
  }

  el.tabList.addEventListener('click', () => showListTab(false));
  el.tabRoadmap.addEventListener('click', showRoadmapTab);
  el.searchInput.addEventListener('input', () => renderTable());
  el.catSelect.addEventListener('change', () => {
    syncActiveBlockCard();
    renderTable({ animate: true });
  });
  el.statusSelect.addEventListener('change', () => renderTable({ animate: true }));

  function renderAllCurriculum() {
    if (!state) return;
    renderHero();
    renderBlocks();
    renderTable();
    if (!el.viewRoadmap.hidden) renderRoadmap();
  }

  function bootWithState(nextState) {
    state = nextState;
    S.bindImportExport(state, renderAllCurriculum);
    populateCategories();
    el.searchInput.value = '';
    el.catSelect.value = 'all';
    el.statusSelect.value = 'all';
    showListTab(true);
    renderAllCurriculum();
    if (window.CE21Firebase) {
      window.CE21Firebase.bindProgramSync(state.programId, state, renderAllCurriculum);
    }
  }

  window.UITGate.start(bootWithState, bootWithState);
})();
