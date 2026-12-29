/**
 * Dynamic UIT curriculum loader.
 * Loads program data lazily from js/programs/<id>.js and populates
 * the active globals consumed by CE21Store and page scripts.
 */
(function (global) {
  'use strict';

  const SELECTED_PROGRAM_KEY = 'uit_selected_program_v1';
  const registry = {};
  const pending = {};

  global.UIT_REGISTER_PROGRAM = function (id, data) {
    registry[id] = data;
  };

  function getIndex() {
    return Array.isArray(global.UIT_PROGRAMS_INDEX) ? global.UIT_PROGRAMS_INDEX : [];
  }

  function getProgramMeta(id) {
    return getIndex().find((p) => p.id === id) || null;
  }

  function getSelectedProgramId() {
    try {
      const params = new URLSearchParams(global.location.search);
      const fromUrl = params.get('prog');
      if (fromUrl && getProgramMeta(fromUrl)) {
        try { localStorage.setItem(SELECTED_PROGRAM_KEY, fromUrl); } catch (_) {}
        return fromUrl;
      }
    } catch (_) {}
    try {
      const id = localStorage.getItem(SELECTED_PROGRAM_KEY);
      if (id && getProgramMeta(id)) return id;
    } catch (_) {}
    return null;
  }

  function setSelectedProgramId(id) {
    try {
      if (id) localStorage.setItem(SELECTED_PROGRAM_KEY, id);
      else localStorage.removeItem(SELECTED_PROGRAM_KEY);
    } catch (_) {}
  }

  function applyProgramGlobals(data) {
    global.CURRICULUM_META = data.meta;
    global.COURSE_CATEGORIES = data.categories;
    global.COURSES_DATA = data.courses;
    global.DEFAULT_SEMESTER_PLAN = data.defaultSemesterPlan || [];
    if (global.CE21Store && typeof global.CE21Store.setActiveProgram === 'function') {
      global.CE21Store.setActiveProgram(data);
    }
    return data;
  }

  function loadProgram(id) {
    const meta = getProgramMeta(id);
    if (!meta) return Promise.reject(new Error(`Không tìm thấy CTĐT: ${id}`));

    if (registry[id]) {
      return Promise.resolve(applyProgramGlobals(registry[id]));
    }
    if (pending[id]) return pending[id];

    pending[id] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `${meta.dataFile}?v=20261229`;
      script.async = true;
      script.onload = () => {
        delete pending[id];
        if (!registry[id]) {
          reject(new Error(`Dữ liệu CTĐT ${id} không hợp lệ.`));
          return;
        }
        resolve(applyProgramGlobals(registry[id]));
      };
      script.onerror = () => {
        delete pending[id];
        reject(new Error(`Không tải được dữ liệu CTĐT ${id}.`));
      };
      document.head.appendChild(script);
    });

    return pending[id];
  }

  function getActiveProgramData() {
    const id = (global.CURRICULUM_META && global.CURRICULUM_META.id) || getSelectedProgramId();
    return id ? registry[id] || null : null;
  }

  global.UITPrograms = {
    SELECTED_PROGRAM_KEY,
    getIndex,
    getProgramMeta,
    getSelectedProgramId,
    setSelectedProgramId,
    loadProgram,
    getActiveProgramData,
  };
})(window);
