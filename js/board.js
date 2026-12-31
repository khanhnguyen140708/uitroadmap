/**
 * Shared Board Controller for Tracker & Planner.
 * Turns #semestersGrid into a dot-grid board with Lock/Unlock toggle
 * and per-semester drag-to-resize handles persisted in localStorage.
 */
(function (global) {
  'use strict';

  const MIN_WIDTH = 220;
  const MIN_HEIGHT = 180;
  const MAX_HEIGHT = 1200;

  function createBoard(options) {
    const boardEl = options.boardEl;
    const toolbarActionsEl = options.toolbarActionsEl;
    const pageKey = options.pageKey || 'default';
    const getProgramId = options.getProgramId || (() => 'default');

    if (!boardEl || !toolbarActionsEl) {
      return { applyToBoard() {}, setProgram() {} };
    }

    const lockStorageKey = `uit_board_lock_v1_${pageKey}`;
    let isLocked = true;
    try {
      const saved = localStorage.getItem(lockStorageKey);
      if (saved === '0') isLocked = false;
      else if (saved === '1') isLocked = true;
    } catch (_) {}

    let sizes = {};
    let lockBtn = null;
    let resetBtn = null;

    function sizesStorageKey() {
      return `uit_board_sizes_v1_${pageKey}_${getProgramId() || 'default'}`;
    }

    function loadSizes() {
      sizes = {};
      try {
        const raw = localStorage.getItem(sizesStorageKey());
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') sizes = parsed;
        }
      } catch (_) {}
    }

    function saveSizes() {
      try {
        localStorage.setItem(sizesStorageKey(), JSON.stringify(sizes));
      } catch (_) {}
    }

    function saveLockState() {
      try {
        localStorage.setItem(lockStorageKey, isLocked ? '1' : '0');
      } catch (_) {}
    }

    function hasAnyCustomSize() {
      return Object.keys(sizes).length > 0;
    }

    function updateToolbarUI() {
      if (lockBtn) {
        lockBtn.classList.toggle('is-unlocked', !isLocked);
        lockBtn.setAttribute('aria-pressed', String(!isLocked));
        lockBtn.title = isLocked
          ? 'Đang khóa kích thước — nhấn để mở khóa và kéo góc dưới phải của từng học kỳ'
          : 'Đang mở khóa — nhấn để khóa lại kích thước các học kỳ';
        lockBtn.innerHTML = isLocked
          ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>Khóa</span>`
          : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg><span>Mở khóa</span>`;
      }
      if (resetBtn) {
        resetBtn.hidden = isLocked || !hasAnyCustomSize();
      }
      boardEl.classList.toggle('is-unlocked', !isLocked);
      boardEl.classList.toggle('is-locked', isLocked);
    }

    function ensureToolbarButtons() {
      if (!lockBtn) {
        lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = 'btn btn-secondary board-lock-btn';
        lockBtn.id = `btnBoardLockToggle_${pageKey}`;
        lockBtn.addEventListener('click', () => {
          isLocked = !isLocked;
          saveLockState();
          updateToolbarUI();
          if (global.CE21Store && typeof global.CE21Store.showToast === 'function') {
            global.CE21Store.showToast(
              isLocked
                ? 'Đã khóa kích thước các học kỳ.'
                : 'Đã mở khóa — kéo góc dưới bên phải của từng học kỳ để đổi kích thước.',
              'info'
            );
          }
        });
        toolbarActionsEl.prepend(lockBtn);
      }
      if (!resetBtn) {
        resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'btn btn-secondary board-reset-btn';
        resetBtn.id = `btnBoardResetSizes_${pageKey}`;
        resetBtn.title = 'Đưa kích thước tất cả học kỳ về mặc định';
        resetBtn.textContent = 'Đặt lại kích thước';
        resetBtn.hidden = true;
        resetBtn.addEventListener('click', () => {
          sizes = {};
          saveSizes();
          applyToBoard();
          updateToolbarUI();
          if (global.CE21Store && typeof global.CE21Store.showToast === 'function') {
            global.CE21Store.showToast('Đã đặt lại kích thước các học kỳ về mặc định.', 'success');
          }
        });
        lockBtn.insertAdjacentElement('afterend', resetBtn);
      }
      updateToolbarUI();
    }

    function applyCardSize(card, semId) {
      const sz = sizes[semId];
      if (sz && Number.isFinite(sz.w) && Number.isFinite(sz.h)) {
        card.style.width = `${Math.round(sz.w)}px`;
        card.style.height = `${Math.round(sz.h)}px`;
        card.classList.add('has-custom-size');
      } else {
        card.style.width = '';
        card.style.height = '';
        card.classList.remove('has-custom-size');
      }
    }

    function attachResizeHandle(card, semId) {
      if (card.querySelector('.sem-resize-handle')) return;

      const handle = document.createElement('div');
      handle.className = 'sem-resize-handle';
      handle.title = 'Kéo để thay đổi kích thước học kỳ';
      handle.setAttribute('aria-label', 'Kéo để thay đổi kích thước học kỳ');
      handle.innerHTML = `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M11 3L3 11M11 7L7 11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

      handle.addEventListener('pointerdown', (e) => {
        if (isLocked || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        const startX = e.clientX;
        const startY = e.clientY;
        const rect = card.getBoundingClientRect();
        const startW = rect.width;
        const startH = rect.height;
        const maxW = Math.max(360, boardEl.clientWidth - 40);

        const badge = document.createElement('div');
        badge.className = 'sem-resize-badge';
        badge.textContent = `${Math.round(startW)} × ${Math.round(startH)}`;
        card.appendChild(badge);
        card.classList.add('is-resizing');
        document.body.classList.add('is-board-resizing');
        handle.setPointerCapture(e.pointerId);

        let curW = startW;
        let curH = startH;

        function onMove(ev) {
          curW = Math.min(maxW, Math.max(MIN_WIDTH, startW + (ev.clientX - startX)));
          curH = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, startH + (ev.clientY - startY)));
          card.style.width = `${Math.round(curW)}px`;
          card.style.height = `${Math.round(curH)}px`;
          card.classList.add('has-custom-size');
          badge.textContent = `${Math.round(curW)} × ${Math.round(curH)}`;
        }

        function onUp(ev) {
          handle.releasePointerCapture(ev.pointerId);
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
          card.classList.remove('is-resizing');
          document.body.classList.remove('is-board-resizing');
          badge.remove();

          sizes[semId] = { w: Math.round(curW), h: Math.round(curH) };
          saveSizes();
          updateToolbarUI();
        }

        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });

      card.appendChild(handle);
    }

    function applyToBoard() {
      const cards = boardEl.querySelectorAll('.semester-card[data-sem-id]');
      cards.forEach((card) => {
        const semId = card.dataset.semId;
        applyCardSize(card, semId);
        attachResizeHandle(card, semId);
      });
      updateToolbarUI();
    }

    function setProgram() {
      loadSizes();
      applyToBoard();
    }

    loadSizes();
    ensureToolbarButtons();

    return {
      applyToBoard,
      setProgram,
      isLocked: () => isLocked,
    };
  }

  global.UITBoard = { createBoard };
})(window);
