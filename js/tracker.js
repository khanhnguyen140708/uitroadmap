(() => {
  'use strict';

  const S = window.CE21Store;
  let state = null;
  let collapsedCategories = new Set();
  let dragPayload = null;
  let quickTargetSemId = '';
  let boardCtrl = null;

  const el = {
    catalogList: document.getElementById('trkCatalogList'),
    catalogCount: document.getElementById('trkCatalogCount'),
    catalogPanel: document.getElementById('trkCatalogPanel'),
    courseSearch: document.getElementById('trkCourseSearch'),
    categoryFilter: document.getElementById('trkCategoryFilter'),
    hideAssignedToggle: document.getElementById('hideAssignedToggle'),
    quickTargetSelect: document.getElementById('trkQuickTargetSelect'),
    semestersGrid: document.getElementById('trkSemestersGrid'),
    categoryProgressPills: document.getElementById('categoryProgressPills'),
    kpiDoneCredits: document.getElementById('kpiDoneCredits'),
    kpiDoneSub: document.getElementById('kpiDoneSub'),
    kpiDoingCredits: document.getElementById('kpiDoingCredits'),
    kpiRemainCredits: document.getElementById('kpiRemainCredits'),
    kpiDoneCourses: document.getElementById('kpiDoneCourses'),
    btnToggleEnglish: document.getElementById('btnToggleEnglish'),
    kpiEnglishStatus: document.getElementById('kpiEnglishStatus'),
    progressText: document.getElementById('trkProgressText'),
    progressBarDone: document.getElementById('trkProgressBarDone'),
    progressBarDoing: document.getElementById('trkProgressBarDoing'),
    btnAddSemester: document.getElementById('btnAddSemester'),
  };

  function findInActual(code) {
    for (const sem of state.actualSemesters) {
      const idx = sem.items.findIndex((it) => it.code === code);
      if (idx !== -1) return { sem, idx, item: sem.items[idx] };
    }
    return null;
  }

  function removeFromPlanned(code) {
    for (const sem of state.plannedSemesters) {
      sem.items = sem.items.filter((it) => it.code !== code);
    }
  }

  function populateCategorySelect() {
    el.categoryFilter.innerHTML = '<option value="all">Tất cả nhóm kiến thức</option>';
    for (const cat of COURSE_CATEGORIES) {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.label;
      el.categoryFilter.appendChild(opt);
    }
  }

  function populateTargetSelect() {
    el.quickTargetSelect.innerHTML = '';
    for (const sem of state.actualSemesters) {
      const opt = document.createElement('option');
      opt.value = sem.id;
      opt.textContent = sem.name;
      el.quickTargetSelect.appendChild(opt);
    }
    if (!state.actualSemesters.some((s) => s.id === quickTargetSemId)) {
      quickTargetSemId = state.actualSemesters[0]?.id || '';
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
    const hideAssigned = el.hideAssignedToggle.checked;

    const filtered = S.getAllCourses(state).filter((c) => {
      if (filterCat !== 'all' && c.category !== filterCat) return false;
      const autoEnDone = Boolean(state.englishCompleted && S.isEnglishCourse(c));
      if (hideAssigned && (findInActual(c.code) || autoEnDone)) return false;
      if (!query) return true;
      return S.normalizeVi(`${c.code} ${c.nameVi} ${c.nameEn || ''} ${c.orientation || ''}`).includes(query);
    });

    el.catalogCount.textContent = filtered.length;

    if (filtered.length === 0) {
      el.catalogList.innerHTML = '<div class="catalog-empty">Không tìm thấy học phần phù hợp.</div>';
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
        const assigned = findInActual(course.code);
        const autoEnDone = Boolean(state.englishCompleted && S.isEnglishCourse(course));
        const itemEl = document.createElement('div');
        itemEl.className = `catalog-item${assigned || autoEnDone ? ' is-assigned' : ''}`;
        itemEl.draggable = true;
        itemEl.style.setProperty('--cat-color', cat.color);
        if (itemIdx < 12) itemEl.style.setProperty('--item-i', String(itemIdx));
        const creditText = course.separateCredits ? 'Tính riêng' : `${course.credits} TC`;
        const tagHtml = assigned
          ? `<span class="assigned-tag">${S.escapeHtml(assigned.sem.name)}</span>`
          : (autoEnDone ? '<span class="assigned-tag">Chuẩn TA</span>' : '');
        itemEl.innerHTML = `
          <div class="item-main">
            <div class="item-top">
              <span class="course-code">${S.escapeHtml(course.code)}</span>
              <span class="course-credits${course.separateCredits ? ' is-separate' : ''}">${creditText}</span>
              ${tagHtml}
            </div>
            <div class="course-name">${S.escapeHtml(course.nameVi)}</div>
          </div>
          <button type="button" class="item-add-btn" title="Thêm vào học kỳ đang chọn">＋</button>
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
          assignCourse(course.code, quickTargetSemId);
        });
        itemEl.addEventListener('dblclick', () => {
          assignCourse(course.code, quickTargetSemId);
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

    const calendarTerms = S.getCalendarTerms(state.programId);

    for (const sem of state.actualSemesters) {
      const stats = S.calcSemesterStats(state, sem);
      const termInfo = S.getSemesterTermState(state, sem);
      const card = document.createElement('section');
      card.className = `semester-card${termInfo.state === 'active' ? ' is-term-active' : ''}`;
      card.dataset.semId = sem.id;

      const termBadgeHtml = termInfo.term
        ? (termInfo.state === 'active'
          ? `<span class="term-live-badge" title="${S.formatDateVi(termInfo.term.startDate)} – ${S.formatDateVi(termInfo.term.endDate)}">● Đang học</span>`
          : `<span class="term-date-meta" title="${S.formatDateVi(termInfo.term.startDate)} – ${S.formatDateVi(termInfo.term.endDate)}">${S.escapeHtml(termInfo.state === 'upcoming' ? 'Sắp tới' : 'Đã kết thúc')}</span>`)
        : '';

      const termSelectHtml = calendarTerms.length > 0
        ? `
          <div class="semester-term-row">
            <select class="semester-term-select" aria-label="Gắn lịch học kỳ">
              <option value="">${termInfo.termId && !sem.termId ? `Tự động: ${S.escapeHtml(termInfo.term.label)}` : 'Tự động theo tên kỳ'}</option>
              ${calendarTerms.map((t) => `<option value="${S.escapeHtml(t.id)}"${sem.termId === t.id ? ' selected' : ''}>${S.escapeHtml(t.label)} (${S.formatDateVi(t.startDate).slice(0, 5)}–${S.formatDateVi(t.endDate).slice(0, 5)})</option>`).join('')}
              <option value="none"${sem.termId === 'none' ? ' selected' : ''}>Không gắn lịch</option>
            </select>
            ${termBadgeHtml}
          </div>
        `
        : '';

      const header = document.createElement('div');
      header.className = 'semester-header';
      header.innerHTML = `
        <div class="semester-title-row">
          <input type="text" class="semester-title-input" value="${S.escapeHtml(sem.name)}" aria-label="Tên học kỳ" />
          <div class="semester-header-actions">
            <button type="button" class="sem-mini-btn danger" data-action="delete-sem" title="Xóa học kỳ">✕</button>
          </div>
        </div>
        <div class="semester-stats-row">
          <span class="credit-badge">${stats.tc} TC</span>
          <span class="lt-th-meta">LT: ${stats.lt} • TH: ${stats.th}</span>
          ${stats.separateCount > 0 ? `<span class="sem-separate-pill">+${stats.separateCount} GDTC/QP</span>` : ''}
        </div>
        ${termSelectHtml}
      `;

      const termSelect = header.querySelector('.semester-term-select');
      if (termSelect) {
        termSelect.addEventListener('change', () => {
          const val = termSelect.value;
          if (!val) delete sem.termId;
          else sem.termId = val;
          S.saveState(state);
          renderSemesters();
        });
      }

      const titleInput = header.querySelector('.semester-title-input');
      titleInput.addEventListener('change', () => {
        const next = titleInput.value.trim();
        if (!next) {
          titleInput.value = sem.name;
          return;
        }
        sem.name = next;
        S.saveState(state);
        populateTargetSelect();
        renderCatalog();
        renderSemesters();
      });

      header.querySelector('[data-action="delete-sem"]').addEventListener('click', () => {
        if (state.actualSemesters.length <= 1) {
          S.showToast('Cần giữ lại ít nhất 1 học kỳ thực tế.', 'warn');
          return;
        }
        if (sem.items.length > 0 && !confirm(`Xóa "${sem.name}" cùng ${sem.items.length} môn đã ghi?`)) return;
        state.actualSemesters = state.actualSemesters.filter((s) => s.id !== sem.id);
        S.saveState(state);
        renderAll();
      });

      const dropzone = document.createElement('div');
      dropzone.className = 'semester-dropzone';

      if (sem.items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'semester-empty';
        empty.textContent = 'Kéo thả học phần đã học hoặc đang học vào đây';
        dropzone.appendChild(empty);
      } else {
        for (const it of sem.items) {
          const course = S.getCourse(state, it.code);
          if (!course) continue;
          const cat = S.getCategory(course.category);
          const status = it.status === 'doing' ? 'doing' : 'done';
          const courseEl = document.createElement('div');
          courseEl.className = `sem-course status-${status}`;
          courseEl.draggable = true;
          courseEl.style.setProperty('--cat-color', cat.color);
          const creditLabel = course.separateCredits ? 'Tính riêng' : `${course.credits} TC (${course.lt}L/${course.th}T)`;

          courseEl.innerHTML = `
            <div class="sem-course-top">
              <span class="course-code">${S.escapeHtml(course.code)}</span>
              <span class="course-credits">${S.escapeHtml(cat.shortLabel)}</span>
              <button type="button" class="sem-course-remove" title="Gỡ môn khỏi học kỳ">×</button>
            </div>
            <div class="sem-course-name">${S.escapeHtml(course.nameVi)}</div>
            <div class="sem-course-bottom">
              <button type="button" class="status-pill status-${status}" title="Nhấn để đổi Đã học / Đang học">
                ${S.STATUS_META[status].label}
              </button>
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
            assignCourse(dragPayload.code, sem.id, targetIdx);
            clearDropHighlights();
          });

          courseEl.querySelector('.sem-course-remove').addEventListener('click', (e) => {
            e.stopPropagation();
            sem.items = sem.items.filter((x) => x.code !== course.code);
            S.saveState(state);
            renderAll();
          });

          courseEl.querySelector('.status-pill').addEventListener('click', (e) => {
            e.stopPropagation();
            it.status = status === 'done' ? 'doing' : 'done';
            S.saveState(state);
            renderSemesters();
            renderSummary();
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
        assignCourse(dragPayload.code, sem.id);
        clearDropHighlights();
      });

      const footer = document.createElement('div');
      footer.className = 'semester-footer';
      footer.innerHTML = `
        <span class="semester-footer-label">Đánh dấu cả kỳ:</span>
        <div class="sem-status-btns">
          <button type="button" class="sem-status-dot-btn done" data-bulk="done">Đã học</button>
          <button type="button" class="sem-status-dot-btn doing" data-bulk="doing">Đang học</button>
        </div>
      `;
      footer.querySelectorAll('[data-bulk]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (sem.items.length === 0) return;
          for (const it of sem.items) it.status = btn.dataset.bulk;
          S.saveState(state);
          renderSemesters();
          renderSummary();
          S.showToast(`Đã chuyển ${sem.name} sang "${S.STATUS_META[btn.dataset.bulk].label}".`, 'success');
        });
      });

      card.appendChild(header);
      card.appendChild(dropzone);
      card.appendChild(footer);
      frag.appendChild(card);
    }

    el.semestersGrid.innerHTML = '';
    el.semestersGrid.appendChild(frag);
    if (boardCtrl) boardCtrl.applyToBoard();
  }

  function renderSummary() {
    const stats = S.calcOverallStats(state);
    const req = S.getTotalRequired();
    const unit = S.getCreditUnit();
    const remain = Math.max(0, req - stats.doneCredits);
    const pctDone = Math.min(100, (stats.doneCredits / req) * 100);
    const pctDoing = Math.min(100 - pctDone, (stats.doingCredits / req) * 100);

    el.kpiDoneCredits.textContent = stats.doneCredits;
    if (el.kpiDoneSub) el.kpiDoneSub.textContent = `/ ${req} ${unit}`;
    el.kpiDoingCredits.textContent = stats.doingCredits;
    el.kpiRemainCredits.textContent = remain;
    el.kpiDoneCourses.textContent = stats.doneCourses;

    if (el.btnToggleEnglish && el.kpiEnglishStatus) {
      const doneEn = Boolean(state.englishCompleted);
      el.btnToggleEnglish.classList.toggle('is-done', doneEn);
      el.btnToggleEnglish.setAttribute('aria-pressed', String(doneEn));
      el.kpiEnglishStatus.textContent = doneEn ? '✓ Đã đạt' : 'Chưa đạt';
    }

    el.progressText.textContent = `Tiến độ tích lũy: ${Math.round((stats.doneCredits / req) * 100)}% (${stats.doneCredits}/${req} ${unit})`;
    el.progressBarDone.style.width = `${pctDone}%`;
    el.progressBarDoing.style.width = `${pctDoing}%`;

    el.categoryProgressPills.innerHTML = '';
    for (const b of S.SUMMARY_BUCKETS) {
      const val = stats.bucketActual[b.id] || 0;
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `cat-pill${val >= b.req ? ' is-complete' : ''}`;
      pill.innerHTML = `
        <span class="cat-dot" style="background: ${b.color}"></span>
        <span>${b.label}</span>
        <span class="cat-num">${val}/${b.req}</span>
      `;
      pill.addEventListener('click', () => {
        el.categoryFilter.value = b.filterVal;
        renderCatalog();
      });
      el.categoryProgressPills.appendChild(pill);
    }
  }

  function assignCourse(code, targetSemId, insertIndex = -1) {
    const targetSem = state.actualSemesters.find((s) => s.id === targetSemId);
    if (!targetSem) return;

    const existing = findInActual(code);
    let status = S.getDefaultStatusForSemester(state, targetSem);
    if (existing) {
      status = existing.item.status;
      const oldIdx = existing.sem.items.findIndex((x) => x.code === code);
      existing.sem.items.splice(oldIdx, 1);
      if (existing.sem.id === targetSemId && insertIndex > oldIdx) insertIndex--;
    } else {
      removeFromPlanned(code);
    }

    const item = { code, status };
    if (insertIndex >= 0 && insertIndex <= targetSem.items.length) targetSem.items.splice(insertIndex, 0, item);
    else targetSem.items.push(item);

    S.saveState(state);
    renderAll();
    if (!existing) {
      const c = S.getCourse(state, code);
      S.showToast(`Đã thêm ${code}${c ? ' (' + c.credits + ' TC)' : ''} vào ${targetSem.name}.`, 'success');
    }
  }

  function clearDropHighlights() {
    document.querySelectorAll('#view-tracker .drop-active').forEach((n) => n.classList.remove('drop-active'));
    el.catalogPanel.classList.remove('drop-remove-active');
  }

  function renderAll() {
    populateTargetSelect();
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
      const sem = state.actualSemesters.find((s) => s.id === dragPayload.fromSemId);
      if (sem) sem.items = sem.items.filter((x) => x.code !== dragPayload.code);
      S.saveState(state);
      renderAll();
      clearDropHighlights();
      S.showToast(`Đã gỡ ${dragPayload.code} khỏi học phần thực tế.`, 'info');
    }
  });

  el.courseSearch.addEventListener('input', () => renderCatalog());
  el.categoryFilter.addEventListener('change', () => renderCatalog({ animate: true }));
  el.hideAssignedToggle.addEventListener('change', () => renderCatalog({ animate: true }));
  el.quickTargetSelect.addEventListener('change', () => {
    quickTargetSemId = el.quickTargetSelect.value;
  });

  el.btnAddSemester.addEventListener('click', () => {
    const num = state.actualSemesters.length + 1;
    const id = `act_${Date.now()}`;
    state.actualSemesters.push({ id, name: `Học kỳ ${num}`, items: [] });
    quickTargetSemId = id;
    S.saveState(state);
    renderAll();
    S.showToast(`Đã thêm Học kỳ ${num}.`, 'success');
  });

  if (el.btnToggleEnglish) {
    el.btnToggleEnglish.addEventListener('click', () => {
      state.englishCompleted = !Boolean(state.englishCompleted);
      S.saveState(state);
      renderAll();
      S.showToast(
        state.englishCompleted
          ? 'Đã đạt chuẩn Tiếng Anh — tự động tính hoàn thành các học phần Tiếng Anh.'
          : 'Đã bỏ đánh dấu chuẩn đầu ra Tiếng Anh.',
        state.englishCompleted ? 'success' : 'info'
      );
    });
  }

  function bootWithState(nextState) {
    state = nextState;
    collapsedCategories = new Set();
    quickTargetSemId = state.actualSemesters[0]?.id || '';
    if (!boardCtrl && window.UITBoard) {
      boardCtrl = window.UITBoard.createBoard({
        boardEl: el.semestersGrid,
        toolbarActionsEl: document.getElementById('trkBoardToolbarActions'),
        pageKey: 'tracker',
        getProgramId: () => state && state.programId,
      });
    } else if (boardCtrl) {
      boardCtrl.setProgram();
    }
    populateCategorySelect();
    renderAll();
  }

  window.UITViews = window.UITViews || {};
  window.UITViews.tracker = {
    init: bootWithState,
    onProgramChange: bootWithState,
    render: renderAll,
    onShow: renderAll,
  };
})();
