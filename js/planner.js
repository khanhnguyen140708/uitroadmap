(() => {
  'use strict';

  const S = window.CE21Store;
  let state = null;
  let collapsedCategories = new Set();
  let dragPayload = null;
  let quickTargetSemId = '';
  let boardCtrl = null;

  const el = {
    catalogList: document.getElementById('plnCatalogList'),
    catalogCount: document.getElementById('plnCatalogCount'),
    catalogPanel: document.getElementById('plnCatalogPanel'),
    courseSearch: document.getElementById('plnCourseSearch'),
    categoryFilter: document.getElementById('plnCategoryFilter'),
    hideTakenToggle: document.getElementById('hideTakenToggle'),
    quickTargetSelect: document.getElementById('plnQuickTargetSelect'),
    semestersGrid: document.getElementById('plnSemestersGrid'),
    creditWarningGlobal: document.getElementById('creditWarningGlobal'),

    kpiPlannedCredits: document.getElementById('kpiPlannedCredits'),
    kpiPlannedCourses: document.getElementById('kpiPlannedCourses'),
    kpiActualDone: document.getElementById('kpiActualDone'),
    kpiActualSub: document.getElementById('kpiActualSub'),
    kpiProjectedTotal: document.getElementById('kpiProjectedTotal'),
    kpiProjectedSub: document.getElementById('kpiProjectedSub'),
    progressText: document.getElementById('plnProgressText'),
    progressBarDone: document.getElementById('plnProgressBarDone'),
    progressBarDoing: document.getElementById('plnProgressBarDoing'),
    progressBarPlanned: document.getElementById('progressBarPlanned'),

    btnAddPlannedSem: document.getElementById('btnAddPlannedSem'),

    btnOpenCustomModal: document.getElementById('btnOpenCustomModal'),
    btnCloseCustomModal: document.getElementById('btnCloseCustomModal'),
    btnCancelCustomModal: document.getElementById('btnCancelCustomModal'),
    customCourseModal: document.getElementById('customCourseModal'),
    customCourseForm: document.getElementById('customCourseForm'),
    customCode: document.getElementById('customCode'),
    customNameVi: document.getElementById('customNameVi'),
    customCredits: document.getElementById('customCredits'),
    customLt: document.getElementById('customLt'),
    customTh: document.getElementById('customTh'),
    customCategory: document.getElementById('customCategory'),
    customTargetSem: document.getElementById('customTargetSem'),
  };

  function populateCategorySelect() {
    el.categoryFilter.innerHTML = '<option value="all">Tất cả nhóm kiến thức</option>';
    for (const cat of COURSE_CATEGORIES) {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.label;
      el.categoryFilter.appendChild(opt);
    }
  }

  function populateTargetSelects() {
    el.quickTargetSelect.innerHTML = '';
    el.customTargetSem.innerHTML = '<option value="">— Chưa xếp (để ở menu) —</option>';

    for (const sem of state.plannedSemesters) {
      const opt1 = document.createElement('option');
      opt1.value = sem.id;
      opt1.textContent = sem.name;
      el.quickTargetSelect.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = sem.id;
      opt2.textContent = sem.name;
      el.customTargetSem.appendChild(opt2);
    }

    if (!state.plannedSemesters.some((s) => s.id === quickTargetSemId)) {
      quickTargetSemId = state.plannedSemesters[0]?.id || '';
    }
    el.quickTargetSelect.value = quickTargetSemId;
  }

  function triggerCatalogPopBlur() {
    el.catalogList.classList.remove('is-pop-blur');
    void el.catalogList.offsetWidth;
    el.catalogList.classList.add('is-pop-blur');
  }

  function renderCatalog(options) {
    const animate = Boolean(options && options.animate);
    const query = S.normalizeVi(el.courseSearch.value);
    const filterCat = el.categoryFilter.value;
    const hideTaken = el.hideTakenToggle.checked;

    const filtered = S.getAllCourses(state).filter((c) => {
      if (filterCat !== 'all' && c.category !== filterCat) return false;
      const loc = S.findCourseLocation(state, c.code);
      if (hideTaken && loc) return false;
      if (!query) return true;
      return S.normalizeVi(`${c.code} ${c.nameVi} ${c.nameEn || ''} ${c.orientation || ''}`).includes(query);
    });

    el.catalogCount.textContent = filtered.length;

    if (filtered.length === 0) {
      el.catalogList.innerHTML =
        '<div class="catalog-empty">Không tìm thấy học phần.<br/>Bỏ chọn "Chưa học" nếu muốn xem cả môn đã xếp.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const cat of COURSE_CATEGORIES) {
      const items = filtered.filter((c) => c.category === cat.id);
      if (items.length === 0) continue;

      const isCollapsed = !query && filterCat === 'all' && collapsedCategories.has(cat.id);
      const groupEl = document.createElement('div');
      groupEl.className = `cat-group${isCollapsed ? ' is-collapsed' : ''}`;

      const headerBtn = document.createElement('button');
      headerBtn.type = 'button';
      headerBtn.className = 'cat-group-header';
      headerBtn.innerHTML = `
        <span class="cat-group-title">
          <span class="chevron">▼</span>
          <span class="cat-group-dot" style="background: ${cat.color}"></span>
          <span class="cat-group-name">${cat.label}</span>
        </span>
        <span class="cat-group-meta">${items.length} môn</span>
      `;
      headerBtn.addEventListener('click', () => {
        const willExpand = collapsedCategories.has(cat.id);
        if (willExpand) collapsedCategories.delete(cat.id);
        else collapsedCategories.add(cat.id);
        groupEl.classList.toggle('is-collapsed');
        if (willExpand) {
          groupEl.classList.remove('is-expanding');
          void groupEl.offsetWidth;
          groupEl.classList.add('is-expanding');
        } else {
          groupEl.classList.remove('is-expanding');
        }
      });

      const listEl = document.createElement('div');
      listEl.className = 'cat-group-list';

      items.forEach((course, itemIdx) => {
        const loc = S.findCourseLocation(state, course.code);
        const itemEl = document.createElement('div');
        itemEl.className = `catalog-item${loc ? ' is-assigned' : ''}`;
        itemEl.draggable = true;
        itemEl.style.setProperty('--cat-color', cat.color);
        if (itemIdx < 12) itemEl.style.setProperty('--item-i', String(itemIdx));
        const creditText = course.separateCredits ? 'Tính riêng' : `${course.credits} TC`;

        let locBadge = '';
        if (loc) {
          const prefix = loc.bucket === 'actual' ? (loc.item.status === 'done' ? 'Đã học' : 'Đang học') : loc.sem.name;
          locBadge = `<span class="assigned-tag">${S.escapeHtml(prefix)}</span>`;
        }

        itemEl.innerHTML = `
          <div class="item-main">
            <div class="item-top">
              <span class="course-code">${S.escapeHtml(course.code)}</span>
              <span class="course-credits${course.separateCredits ? ' is-separate' : ''}">${creditText}</span>
              ${locBadge}
            </div>
            <div class="course-name">${S.escapeHtml(course.nameVi)}</div>
          </div>
          <button type="button" class="item-add-btn" title="Thêm vào kỳ dự kiến đang chọn">＋</button>
        `;

        itemEl.addEventListener('dragstart', (e) => {
          dragPayload = { code: course.code, source: 'catalog' };
          itemEl.classList.add('is-dragging');
          e.dataTransfer.effectAllowed = 'copyMove';
          e.dataTransfer.setData('text/plain', course.code);
        });
        itemEl.addEventListener('dragend', () => {
          itemEl.classList.remove('is-dragging');
          clearDropHighlights();
          dragPayload = null;
        });

        itemEl.querySelector('.item-add-btn').addEventListener('click', (e) => {
          e.stopPropagation();
          assignCourseToPlanned(course.code, quickTargetSemId);
        });
        itemEl.addEventListener('dblclick', () => {
          assignCourseToPlanned(course.code, quickTargetSemId);
        });

        listEl.appendChild(itemEl);
      });

      groupEl.appendChild(headerBtn);
      groupEl.appendChild(listEl);
      frag.appendChild(groupEl);
    }

    el.catalogList.innerHTML = '';
    el.catalogList.appendChild(frag);
    if (animate) triggerCatalogPopBlur();
  }

  function renderSemesters() {
    const frag = document.createDocumentFragment();
    const overloadedNames = [];

    for (const sem of state.plannedSemesters) {
      const stats = S.calcSemesterStats(state, sem);
      if (stats.isOverload) overloadedNames.push(`${sem.name} (${stats.tc} TC)`);

      const card = document.createElement('section');
      card.className = `semester-card${stats.isOverload ? ' is-overload' : ''}`;
      card.dataset.semId = sem.id;

      const header = document.createElement('div');
      header.className = 'semester-header';
      header.innerHTML = `
        <div class="semester-title-row">
          <input type="text" class="semester-title-input" value="${S.escapeHtml(sem.name)}" aria-label="Tên học kỳ dự kiến" />
          <div class="semester-header-actions">
            <button type="button" class="sem-mini-btn" data-action="clear-sem" title="Làm trống kỳ này">Xóa môn</button>
            <button type="button" class="sem-mini-btn danger" data-action="delete-sem" title="Xóa kỳ dự kiến này">✕</button>
          </div>
        </div>
        <div class="semester-stats-row">
          <span class="credit-badge${stats.isOverload ? ' is-overload' : ''}">
            ${stats.isOverload ? '⚠ ' : ''}${stats.tc} TC
          </span>
          <span class="lt-th-meta">LT: ${stats.lt} • TH: ${stats.th}</span>
          ${stats.separateCount > 0 ? `<span class="sem-separate-pill">+${stats.separateCount} GDTC/QP</span>` : ''}
        </div>
      `;

      const titleInput = header.querySelector('.semester-title-input');
      titleInput.addEventListener('change', () => {
        const next = titleInput.value.trim();
        if (!next) {
          titleInput.value = sem.name;
          return;
        }
        sem.name = next;
        S.saveState(state);
        populateTargetSelects();
        renderCatalog();
      });

      header.querySelector('[data-action="clear-sem"]').addEventListener('click', () => {
        if (sem.items.length === 0) return;
        sem.items = [];
        S.saveState(state);
        renderAll();
      });

      header.querySelector('[data-action="delete-sem"]').addEventListener('click', () => {
        if (sem.items.length > 0 && !confirm(`Xóa "${sem.name}" cùng ${sem.items.length} môn dự kiến?`)) return;
        state.plannedSemesters = state.plannedSemesters.filter((s) => s.id !== sem.id);
        S.saveState(state);
        renderAll();
      });

      const dropzone = document.createElement('div');
      dropzone.className = 'semester-dropzone';

      if (sem.items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'semester-empty';
        empty.textContent = 'Kéo thả học phần dự kiến cho kỳ sau vào đây';
        dropzone.appendChild(empty);
      } else {
        for (const it of sem.items) {
          const course = S.getCourse(state, it.code);
          if (!course) continue;
          const cat = S.getCategory(course.category);
          const courseEl = document.createElement('div');
          courseEl.className = 'sem-course status-planned';
          courseEl.draggable = true;
          courseEl.style.setProperty('--cat-color', cat.color);
          const creditLabel = course.separateCredits ? 'Tính riêng' : `${course.credits} TC (${course.lt}L/${course.th}T)`;

          courseEl.innerHTML = `
            <div class="sem-course-top">
              <span class="course-code">${S.escapeHtml(course.code)}</span>
              <span class="course-credits">${S.escapeHtml(cat.shortLabel)}</span>
              <button type="button" class="sem-course-remove" title="Gỡ môn khỏi ${S.escapeHtml(sem.name)}">×</button>
            </div>
            <div class="sem-course-name">${S.escapeHtml(course.nameVi)}</div>
            <div class="sem-course-bottom">
              <span class="status-pill status-planned">Dự kiến</span>
              <span class="sem-course-meta">${creditLabel}</span>
            </div>
          `;

          courseEl.addEventListener('dragstart', (e) => {
            dragPayload = { code: course.code, source: 'semester', fromSemId: sem.id };
            courseEl.classList.add('is-dragging');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', course.code);
          });
          courseEl.addEventListener('dragend', () => {
            courseEl.classList.remove('is-dragging');
            clearDropHighlights();
            dragPayload = null;
          });
          courseEl.addEventListener('dragover', (e) => {
            if (!dragPayload) return;
            e.preventDefault();
            e.stopPropagation();
            card.classList.add('drop-active');
          });
          courseEl.addEventListener('drop', (e) => {
            if (!dragPayload) return;
            e.preventDefault();
            e.stopPropagation();
            const targetIdx = sem.items.findIndex((x) => x.code === course.code);
            assignCourseToPlanned(dragPayload.code, sem.id, targetIdx);
            clearDropHighlights();
          });

          courseEl.querySelector('.sem-course-remove').addEventListener('click', (e) => {
            e.stopPropagation();
            sem.items = sem.items.filter((x) => x.code !== course.code);
            S.saveState(state);
            renderAll();
          });

          dropzone.appendChild(courseEl);
        }
      }

      card.addEventListener('dragover', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        card.classList.add('drop-active');
      });
      card.addEventListener('dragleave', (e) => {
        if (!card.contains(e.relatedTarget)) card.classList.remove('drop-active');
      });
      card.addEventListener('drop', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        assignCourseToPlanned(dragPayload.code, sem.id);
        clearDropHighlights();
      });

      const footer = document.createElement('div');
      footer.className = 'semester-footer';
      footer.innerHTML = `
        <span class="semester-footer-label">${sem.items.length} môn</span>
        <button type="button" class="promote-btn" data-promote>Chốt sang thực tế →</button>
      `;
      footer.querySelector('[data-promote]').addEventListener('click', () => {
        promoteToActual(sem);
      });

      card.appendChild(header);
      card.appendChild(dropzone);
      card.appendChild(footer);
      frag.appendChild(card);
    }

    el.semestersGrid.innerHTML = '';
    el.semestersGrid.appendChild(frag);
    if (boardCtrl) boardCtrl.applyToBoard();

    if (overloadedNames.length > 0) {
      el.creditWarningGlobal.innerHTML = `<span style="color: var(--warn);">⚠ Vượt ${S.OVERLOAD_THRESHOLD} TC: ${overloadedNames.join(', ')}</span>`;
    } else {
      el.creditWarningGlobal.textContent = '';
    }
  }

  function renderSummary() {
    const stats = S.calcOverallStats(state);
    const req = CURRICULUM_META.totalCreditsRequired;
    const projected = stats.doneCredits + stats.doingCredits + stats.plannedCredits;

    const pctDone = Math.min(100, (stats.doneCredits / req) * 100);
    const pctDoing = Math.min(100 - pctDone, (stats.doingCredits / req) * 100);
    const pctPlanned = Math.min(100 - pctDone - pctDoing, (stats.plannedCredits / req) * 100);

    el.kpiPlannedCredits.textContent = stats.plannedCredits;
    el.kpiPlannedCourses.textContent = stats.plannedCourses;
    el.kpiActualDone.textContent = stats.doneCredits;
    el.kpiProjectedTotal.textContent = projected;
    if (el.kpiActualSub) el.kpiActualSub.textContent = `/ ${req} ${S.getCreditUnit()}`;
    if (el.kpiProjectedSub) el.kpiProjectedSub.textContent = `/ ${req} ${S.getCreditUnit()}`;

    el.progressText.textContent = `Tổng kết hợp (Thực tế + Dự kiến): ${projected} / ${req} ${S.getCreditUnit()} (${Math.round((projected / req) * 100)}%)`;
    el.progressBarDone.style.width = `${pctDone}%`;
    el.progressBarDoing.style.width = `${pctDoing}%`;
    el.progressBarPlanned.style.width = `${pctPlanned}%`;
  }

  function assignCourseToPlanned(code, targetSemId, insertIndex = -1) {
    const targetSem = state.plannedSemesters.find((s) => s.id === targetSemId);
    if (!targetSem) {
      if (state.plannedSemesters.length === 0) {
        S.showToast('Chưa có kỳ dự kiến nào. Nhấn "＋ Thêm kỳ dự kiến" để tạo mới.', 'warn');
      }
      return;
    }

    const loc = S.findCourseLocation(state, code);
    if (loc && loc.bucket === 'actual') {
      if (!confirm(`${code} đang nằm trong "${loc.sem.name}" (Thực tế). Chuyển sang "${targetSem.name}" (Dự kiến)?`)) {
        return;
      }
      loc.sem.items = loc.sem.items.filter((x) => x.code !== code);
    } else if (loc && loc.bucket === 'planned') {
      const oldIdx = loc.sem.items.findIndex((x) => x.code === code);
      loc.sem.items.splice(oldIdx, 1);
      if (loc.sem.id === targetSemId && insertIndex > oldIdx) insertIndex--;
    }

    const item = { code, status: 'planned' };
    if (insertIndex >= 0 && insertIndex <= targetSem.items.length) targetSem.items.splice(insertIndex, 0, item);
    else targetSem.items.push(item);

    S.saveState(state);
    renderAll();

    if (!loc) {
      const c = S.getCourse(state, code);
      S.showToast(`Đã xếp ${code}${c ? ' (' + c.credits + ' TC)' : ''} vào ${targetSem.name}.`, 'success');
    }
  }

  function promoteToActual(sem) {
    if (sem.items.length === 0) {
      S.showToast('Kỳ dự kiến đang trống, chưa có môn để chốt.', 'warn');
      return;
    }
    if (!confirm(`Chuyển "${sem.name}" (${sem.items.length} môn) sang trang Học phần thực tế với trạng thái "Đang học"?`)) {
      return;
    }
    const cleanName = sem.name.replace(/\s*\(Dự kiến\)\s*/i, '').trim() || sem.name;
    state.actualSemesters.push({
      id: `act_${Date.now()}`,
      name: cleanName,
      items: sem.items.map((it) => ({ code: it.code, status: 'doing' })),
    });
    state.plannedSemesters = state.plannedSemesters.filter((s) => s.id !== sem.id);
    S.saveState(state);
    renderAll();
    S.showToast(`Đã chốt "${cleanName}" sang trang Học phần thực tế.`, 'success');
  }

  function clearDropHighlights() {
    document.querySelectorAll('#view-planner .drop-active').forEach((n) => n.classList.remove('drop-active'));
    el.catalogPanel.classList.remove('drop-remove-active');
  }

  function renderAll() {
    populateTargetSelects();
    renderCatalog();
    renderSemesters();
    renderSummary();
  }

  // Drop back on catalog to remove
  el.catalogPanel.addEventListener('dragover', (e) => {
    if (dragPayload && dragPayload.source === 'semester') {
      e.preventDefault();
      el.catalogPanel.classList.add('drop-remove-active');
    }
  });
  el.catalogPanel.addEventListener('dragleave', (e) => {
    if (!el.catalogPanel.contains(e.relatedTarget)) el.catalogPanel.classList.remove('drop-remove-active');
  });
  el.catalogPanel.addEventListener('drop', (e) => {
    if (dragPayload && dragPayload.source === 'semester') {
      e.preventDefault();
      const sem = state.plannedSemesters.find((s) => s.id === dragPayload.fromSemId);
      if (sem) sem.items = sem.items.filter((x) => x.code !== dragPayload.code);
      S.saveState(state);
      renderAll();
      clearDropHighlights();
      S.showToast(`Đã gỡ ${dragPayload.code} khỏi kỳ dự kiến.`, 'info');
    }
  });

  el.courseSearch.addEventListener('input', () => renderCatalog());
  el.categoryFilter.addEventListener('change', () => renderCatalog({ animate: true }));
  el.hideTakenToggle.addEventListener('change', () => renderCatalog({ animate: true }));
  el.quickTargetSelect.addEventListener('change', () => {
    quickTargetSemId = el.quickTargetSelect.value;
  });

  el.btnAddPlannedSem.addEventListener('click', () => {
    const num = state.plannedSemesters.length + 1;
    const id = `plan_${Date.now()}`;
    state.plannedSemesters.push({ id, name: `Học kỳ dự kiến ${num}`, items: [] });
    quickTargetSemId = id;
    S.saveState(state);
    renderAll();
    S.showToast(`Đã thêm Học kỳ dự kiến ${num}.`, 'success');
  });

  // Custom Course Modal
  function openCustomModal() {
    el.customCourseForm.reset();
    el.customCredits.value = 3;
    el.customLt.value = 3;
    el.customTh.value = 0;
    el.customTargetSem.value = quickTargetSemId || '';
    el.customCourseModal.hidden = false;
    setTimeout(() => el.customCode.focus(), 30);
  }
  function closeCustomModal() {
    el.customCourseModal.hidden = true;
  }

  el.btnOpenCustomModal.addEventListener('click', openCustomModal);
  el.btnCloseCustomModal.addEventListener('click', closeCustomModal);
  el.btnCancelCustomModal.addEventListener('click', closeCustomModal);
  el.customCourseModal.addEventListener('click', (e) => {
    if (e.target === el.customCourseModal) closeCustomModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.customCourseModal.hidden) closeCustomModal();
  });

  el.customCourseForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = el.customCode.value.trim().toUpperCase();
    const nameVi = el.customNameVi.value.trim();
    const credits = Math.max(0, Number(el.customCredits.value) || 0);
    const lt = Math.max(0, Number(el.customLt.value) || 0);
    const th = Math.max(0, Number(el.customTh.value) || 0);
    const category = el.customCategory.value;
    const targetSemId = el.customTargetSem.value;

    if (!code || !nameVi) return;
    if (S.getCourse(state, code)) {
      S.showToast(`Mã học phần "${code}" đã tồn tại.`, 'warn');
      return;
    }

    state.customCourses.push({
      code,
      nameVi,
      nameEn: '',
      category,
      credits,
      lt,
      th,
      type: 'Tự chọn',
      isCustom: true,
    });

    if (targetSemId) assignCourseToPlanned(code, targetSemId);
    else {
      S.saveState(state);
      renderCatalog();
    }

    closeCustomModal();
    S.showToast(`Đã tạo môn tự do ${code} (${credits} TC).`, 'success');
  });

  function bootWithState(nextState) {
    state = nextState;
    collapsedCategories = new Set();
    quickTargetSemId = state.plannedSemesters[0]?.id || '';
    if (!boardCtrl && window.UITBoard) {
      boardCtrl = window.UITBoard.createBoard({
        boardEl: el.semestersGrid,
        toolbarActionsEl: document.getElementById('plnBoardToolbarActions'),
        pageKey: 'planner',
        getProgramId: () => state && state.programId,
      });
    } else if (boardCtrl) {
      boardCtrl.setProgram();
    }
    populateCategorySelect();
    renderAll();
  }

  window.UITViews = window.UITViews || {};
  window.UITViews.planner = {
    init: bootWithState,
    onProgramChange: bootWithState,
    render: renderAll,
    onShow: renderAll,
  };
})();
