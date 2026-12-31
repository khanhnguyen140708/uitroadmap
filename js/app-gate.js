/**
 * Application Gate: Mandatory Google Sign-In/Sign-Up + UIT Program Selector.
 * Shared across index.html, tracker.html, and planner.html.
 */
(function (global) {
  'use strict';

  const GROUP_ORDER = [
    'Chính quy',
    'Tiếng Anh / Tiên tiến / Việt Nhật',
    'Cử nhân tài năng',
    'Liên kết quốc tế',
    'VB2 & Liên thông',
    'Hệ từ xa',
  ];

  const COHORT_OPTIONS = [
    { id: 'all', label: 'Tất cả khóa' },
    { id: '2026', label: 'K21 (2026)' },
    { id: '2025', label: 'K20 (2025)' },
    { id: '2024', label: 'K19 (2024)' },
    { id: '2023', label: 'K18 (2023)' },
    { id: '2022', label: 'K17 (2022)' },
  ];

  const GOOGLE_SVG = `
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"/>
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"/>
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"/>
    </svg>
  `;
  const GUEST_MODE_KEY = 'uit_guest_mode_v1';
  let gateEl = null;

  function isGuestMode() {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function setGuestMode(enabled) {
    try {
      if (enabled) localStorage.setItem(GUEST_MODE_KEY, '1');
      else localStorage.removeItem(GUEST_MODE_KEY);
    } catch (_) {}
  }
  let readyCallback = null;
  let programChangedCallback = null;
  let hasBooted = false;
  let currentGroupFilter = 'all';
  let currentCohortFilter = '2026';

  function ensureGateElement() {
    if (gateEl) return gateEl;
    gateEl = document.createElement('div');
    gateEl.id = 'appGateOverlay';
    gateEl.className = 'app-gate-overlay';
    document.body.appendChild(gateEl);
    return gateEl;
  }

  function showGate() {
    const el = ensureGateElement();
    el.hidden = false;
    el.classList.add('is-visible');
    document.body.classList.add('is-gated');
  }

  function hideGate() {
    if (!gateEl) return;
    gateEl.classList.remove('is-visible');
    gateEl.hidden = true;
    document.body.classList.remove('is-gated');
  }

  function renderLoading(text) {
    const el = ensureGateElement();
    const esc = global.CE21Store.escapeHtml;
    el.innerHTML = `
      <div class="gate-card gate-loading-card">
        <div class="gate-spinner"></div>
        <p>${esc(text || 'Đang khởi tạo...')}</p>
      </div>
    `;
    showGate();
  }

  function renderLoginScreen() {
    const el = ensureGateElement();
    el.innerHTML = `
      <div class="gate-card gate-auth-card">
        <div class="gate-brand-row">
          <div class="brand-badge gate-badge">
            <img class="brand-badge-img" src="assets/logos/uit.svg.png" alt="UIT" />
          </div>
          <div>
            <h2>UIT Roadmap</h2>
            <p class="gate-sub">Theo dõi chương trình đào tạo &amp; lập kế hoạch học tập</p>
          </div>
        </div>

        <div class="gate-divider"></div>

        <div class="gate-auth-copy">
          <h3>Đăng nhập để bắt đầu</h3>
          <p>
            Vui lòng đăng nhập hoặc đăng ký bằng tài khoản <strong>Google</strong> để lưu tiến độ học phần,
            lựa chọn chương trình đào tạo và đồng bộ dữ liệu trên mọi thiết bị.
          </p>
        </div>

        <button type="button" class="btn-google-cta" id="btnGateGoogleLogin">
          ${GOOGLE_SVG}
          <span>Đăng nhập / Đăng ký bằng Google</span>
        </button>

        <div class="gate-skip-box">
          <button type="button" class="btn-gate-skip" id="btnGateSkipLogin">
            Bỏ qua đăng nhập (xem thử)
          </button>
          <p class="gate-skip-warning">
            ⚠ Nếu bỏ qua đăng nhập, lộ trình học của bạn sẽ <strong>không được lưu và đồng bộ</strong> lên tài khoản.
          </p>
        </div>

        <div class="gate-auth-error" id="gateAuthError" hidden></div>

        <ul class="gate-features">
          <li>Hỗ trợ đầy đủ <strong>116 chương trình đào tạo K17–K21 (2022–2026)</strong> theo Portal UIT</li>
          <li>Số tín chỉ tích lũy và danh sách môn bắt buộc riêng cho từng ngành</li>
          <li>Tự động đồng bộ học phần thực tế trên Cloud Firestore</li>
        </ul>

        <div class="gate-footer-link">
          Nguồn dữ liệu:
          <a href="https://portal.uit.edu.vn/chuong-trinh-dao-tao" target="_blank" rel="noopener noreferrer">
            portal.uit.edu.vn/chuong-trinh-dao-tao ↗
          </a>
          <div style="margin-top: 6px;">
            <a href="https://web.facebook.com/profile.php?id=61584813191752" target="_blank" rel="noopener noreferrer">Feedback (Facebook)</a>
            <span class="gate-footer-sep">•</span>
            <a href="https://github.com/khanhnguyen140708/uitroadmap" target="_blank" rel="noopener noreferrer">GitHub Repo</a>
          </div>
        </div>
      </div>
    `;
    showGate();

    const btn = el.querySelector('#btnGateGoogleLogin');
    const errBox = el.querySelector('#gateAuthError');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      errBox.hidden = true;
      try {
        await global.CE21Firebase.signInWithGoogle();
      } catch (err) {
        const code = err && err.code ? ` (${err.code})` : '';
        errBox.textContent = `Không thể đăng nhập Google${code}. Vui lòng thử lại hoặc kiểm tra trình chặn popup.`;
        errBox.hidden = false;
      } finally {
        btn.disabled = false;
      }
    });

    const skipBtn = el.querySelector('#btnGateSkipLogin');
    if (skipBtn) {
      skipBtn.addEventListener('click', () => {
        const ok = global.confirm(
          'Bạn đang chọn bỏ qua đăng nhập.\n\nLưu ý: Lộ trình học sẽ KHÔNG được lưu và đồng bộ lên tài khoản của bạn. Bạn vẫn muốn tiếp tục?'
        );
        if (!ok) return;
        setGuestMode(true);
        const S = global.CE21Store;
        const savedPid = global.UITPrograms.getSelectedProgramId();
        if (savedPid) {
          selectAndBootProgram(savedPid, false);
          if (S) S.showToast('Đang xem ở chế độ khách — lộ trình học sẽ không được lưu lên tài khoản.', 'warn');
        } else {
          renderProgramSelector({ allowClose: false });
        }
      });
    }
  }

  function renderProgramSelector(options) {
    const opts = options || {};
    const allowClose = Boolean(opts.allowClose);
    const currentId = global.UITPrograms.getSelectedProgramId();
    const index = global.UITPrograms.getIndex();
    const S = global.CE21Store;
    const esc = S.escapeHtml;
    const el = ensureGateElement();
    const user = global.CE21Firebase ? global.CE21Firebase.getUser() : null;

    const groups = ['all', ...GROUP_ORDER.filter((g) => index.some((p) => p.group === g))];

    el.innerHTML = `
      <div class="gate-card gate-program-card">
        <div class="gate-program-head">
          <div>
            <h2>Chọn chương trình đào tạo của bạn</h2>
            <p class="gate-sub">
              ${user ? `Xin chào <strong>${esc(user.displayName || user.email)}</strong> • ` : ''}Dữ liệu theo dõi trực tiếp từ
              <a href="https://portal.uit.edu.vn/chuong-trinh-dao-tao" target="_blank" rel="noopener noreferrer">Portal UIT ↗</a>
            </p>
          </div>
          <div class="gate-head-actions">
            ${allowClose ? `<button type="button" class="btn btn-secondary" id="btnCloseProgramPicker">Đóng</button>` : ''}
            ${user ? `<button type="button" class="btn btn-secondary" id="btnGateSignOut">Đăng xuất</button>` : ''}
          </div>
        </div>

        <div class="gate-program-toolbar">
          <div class="search-box gate-search">
            <span class="search-icon">⌕</span>
            <input type="search" id="programSearchInput" placeholder="Tìm ngành hoặc mã (VD: KTMT, KHMT, Kỹ thuật phần mềm, AI, ATTT...)" autocomplete="off" />
          </div>
          <div class="gate-group-pills" id="programCohortPills">
            ${COHORT_OPTIONS
              .map(
                (c) =>
                  `<button type="button" class="gate-pill gate-pill-cohort${currentCohortFilter === c.id ? ' is-active' : ''}" data-cohort="${esc(c.id)}">${esc(c.label)}</button>`
              )
              .join('')}
          </div>
          <div class="gate-group-pills" id="programGroupPills">
            ${groups
              .map(
                (g) =>
                  `<button type="button" class="gate-pill${currentGroupFilter === g ? ' is-active' : ''}" data-group="${esc(g)}">${
                    g === 'all' ? 'Tất cả hệ' : esc(g)
                  }</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="gate-program-list" id="programCardsList"></div>
      </div>
    `;
    showGate();

    const searchInput = el.querySelector('#programSearchInput');
    const cohortPillsWrap = el.querySelector('#programCohortPills');
    const pillsWrap = el.querySelector('#programGroupPills');
    const listWrap = el.querySelector('#programCardsList');

    const closeBtn = el.querySelector('#btnCloseProgramPicker');
    if (closeBtn) closeBtn.addEventListener('click', hideGate);

    const signOutBtn = el.querySelector('#btnGateSignOut');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', () => global.CE21Firebase.signOut());
    }

    function renderCards() {
      const q = S.normalizeVi(searchInput.value);
      const filtered = index.filter((p) => {
        if (currentCohortFilter !== 'all' && !String(p.cohort || '').includes(currentCohortFilter)) return false;
        if (currentGroupFilter !== 'all' && p.group !== currentGroupFilter) return false;
        if (!q) return true;
        return S.normalizeVi(`${p.name} ${p.shortCode} ${p.group} ${p.cohort} ${p.slug}`).includes(q);
      });

      if (filtered.length === 0) {
        listWrap.innerHTML = `<div class="gate-empty">Không tìm thấy chương trình đào tạo phù hợp.</div>`;
        return;
      }

      listWrap.innerHTML = filtered
        .map((p) => {
          const isCurrent = p.id === currentId;
          const unit = p.creditUnit || 'TC';
          const courseMeta = p.totalCourses > 0
            ? `${p.totalCourses} học phần • ${p.mandatoryCourses} bắt buộc`
            : `Xem chi tiết trên Portal UIT`;
          return `
            <button type="button" class="program-option-card${isCurrent ? ' is-current' : ''}" data-program-id="${esc(p.id)}">
              <div class="prog-opt-top">
                <span class="prog-opt-code">${esc(p.shortCode)}</span>
                <span class="prog-opt-group">${esc(p.cohort)} • ${esc(p.group)}</span>
                ${isCurrent ? `<span class="prog-opt-current">Đang chọn</span>` : ''}
              </div>
              <div class="prog-opt-name">${esc(p.name)}</div>
              <div class="prog-opt-meta">
                <span class="prog-opt-tc"><strong>${p.totalCreditsRequired}</strong> ${esc(unit)}</span>
                <span class="prog-opt-courses">${esc(courseMeta)}</span>
              </div>
              ${p.note ? `<div class="prog-opt-note">${esc(p.note)}</div>` : ''}
            </button>
          `;
        })
        .join('');

      listWrap.querySelectorAll('.program-option-card').forEach((card) => {
        card.addEventListener('click', () => {
          const pid = card.dataset.programId;
          selectAndBootProgram(pid, allowClose, { persistRemote: true });
        });
      });
    }

    cohortPillsWrap.querySelectorAll('.gate-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        currentCohortFilter = pill.dataset.cohort;
        cohortPillsWrap.querySelectorAll('.gate-pill').forEach((x) => x.classList.toggle('is-active', x === pill));
        renderCards();
      });
    });
    pillsWrap.querySelectorAll('.gate-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        currentGroupFilter = pill.dataset.group;
        pillsWrap.querySelectorAll('.gate-pill').forEach((x) => x.classList.toggle('is-active', x === pill));
        renderCards();
      });
    });
    searchInput.addEventListener('input', renderCards);
    renderCards();
    setTimeout(() => searchInput.focus(), 60);
  }

  function ensureSwitchProgramButton() {
    const actions = document.querySelector('.topbar-actions');
    if (!actions) return;
    let btn = document.getElementById('btnSwitchProgram');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btnSwitchProgram';
      btn.className = 'btn btn-secondary btn-switch-program';
      btn.title = 'Chọn hoặc đổi chương trình đào tạo';
      const firstBtn = actions.firstElementChild;
      if (firstBtn) actions.insertBefore(btn, firstBtn);
      else actions.appendChild(btn);
      btn.addEventListener('click', () => {
        renderProgramSelector({ allowClose: true });
      });
    }
    const meta = global.CURRICULUM_META;
    const S = global.CE21Store;
    const esc = S && typeof S.escapeHtml === 'function' ? S.escapeHtml : (v) => String(v || '');
    if (meta && S && typeof S.getFacultyLogo === 'function') {
      const logo = S.getFacultyLogo(meta);
      btn.innerHTML = `<img class="btn-switch-logo" src="${esc(logo.src)}" alt="${esc(logo.alt)}" /><span>${esc(meta.shortCode)}</span>`;
    } else if (meta) {
      btn.textContent = meta.shortCode;
    } else {
      btn.innerHTML = `<img class="btn-switch-logo" src="assets/logos/uit.svg.png" alt="UIT" /><span>Đổi CTĐT</span>`;
    }
  }

  async function selectAndBootProgram(programId, isSwitch, options) {
    const opts = options || {};
    const S = global.CE21Store;
    if (!opts.silent) {
      renderLoading('Đang tải dữ liệu chương trình đào tạo...');
    }
    try {
      await global.UITPrograms.loadProgram(programId);
      global.UITPrograms.setSelectedProgramId(programId);
      if ((isSwitch || opts.persistRemote) && global.CE21Firebase && global.CE21Firebase.getUser()) {
        global.CE21Firebase.saveSelectedProgram(programId);
      }

      const state = S.loadState(programId);
      S.applyTheme(state);
      S.bindThemeToggle(state);
      S.updateBrandUI();
      if (typeof S.syncNavLinks === 'function') S.syncNavLinks(programId);
      ensureSwitchProgramButton();
      hideGate();

      if (!hasBooted) {
        hasBooted = true;
        if (typeof readyCallback === 'function') readyCallback(state);
      } else if (isSwitch && typeof programChangedCallback === 'function') {
        programChangedCallback(state);
      } else if (typeof readyCallback === 'function') {
        readyCallback(state);
      }

      if (isSwitch) {
        S.showToast(`Đã chuyển sang ${global.CURRICULUM_META.programName} (${global.CURRICULUM_META.totalCreditsRequired} ${S.getCreditUnit()}).`, 'success');
      }
    } catch (err) {
      console.error('[UITGate] Failed to load program:', err);
      S.showToast('Không thể tải dữ liệu chương trình đào tạo.', 'danger');
      renderProgramSelector({ allowClose: isSwitch });
    }
  }

  function start(onReady, onProgramChanged) {
    readyCallback = onReady;
    programChangedCallback = onProgramChanged || onReady;

    global.CE21Store.applyTheme({ theme: global.CE21Store.getSavedTheme() });

    const savedPid = global.UITPrograms.getSelectedProgramId();
    if (!global.CE21Firebase || !global.CE21Firebase.isConfigured()) {
      // Fallback if Firebase config is absent
      if (savedPid) selectAndBootProgram(savedPid, false);
      else renderProgramSelector({ allowClose: false });
      return;
    }

    const cachedAuth =
      typeof global.CE21Firebase.getCachedAuthHint === 'function'
        ? global.CE21Firebase.getCachedAuthHint()
        : null;
    const guest = isGuestMode();
    const optimisticBoot = Boolean((cachedAuth || guest) && savedPid);

    if (optimisticBoot) {
      // Boot immediately from cached auth/guest + local program so tab switches don't stall.
      selectAndBootProgram(savedPid, false, { silent: true });
    } else {
      renderLoading('Đang kiểm tra trạng thái đăng nhập...');
    }

    global.CE21Firebase.initAuth((user, userDoc) => {
      if (!user) {
        if (isGuestMode()) {
          if (!optimisticBoot) {
            if (savedPid) selectAndBootProgram(savedPid, false);
            else renderProgramSelector({ allowClose: false });
          }
          return;
        }
        renderLoginScreen();
        return;
      }

      setGuestMode(false);

      const cloudPid = userDoc && userDoc.selectedProgramId && global.UITPrograms.getProgramMeta(userDoc.selectedProgramId)
        ? userDoc.selectedProgramId
        : null;
      const localPid = global.UITPrograms.getSelectedProgramId();
      const targetPid = cloudPid || localPid;

      if (optimisticBoot && localPid) {
        if (cloudPid && cloudPid !== localPid) {
          selectAndBootProgram(cloudPid, true);
        }
        return;
      }

      if (targetPid) {
        selectAndBootProgram(targetPid, hasBooted);
      } else {
        renderProgramSelector({ allowClose: false });
      }
    });
  }

  global.UITGate = {
    start,
    openProgramSelector: () => renderProgramSelector({ allowClose: hasBooted }),
  };
})(window);
