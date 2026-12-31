/**
 * Firebase Auth (Google Sign-In) + Cloud Firestore sync for UIT Roadmap.
 * Stores each user's selected program (`selectedProgramId`) and per-program
 * courses (`programs.{programId}`: actualSemesters, plannedSemesters, customCourses)
 * under Firestore document `users/{uid}`.
 * Keeps backwards compatibility with legacy root-level CE21 fields.
 */
(function (global) {
  'use strict';

  const SYNC_DEBOUNCE_MS = 400;
  const AUTH_CACHE_KEY = 'uit_auth_cache_v1';

  let app = null;
  let auth = null;
  let db = null;
  let currentUser = null;
  let unsubscribeDoc = null;
  let syncTimer = null;
  let activeState = null;
  let activeProgramId = null;
  let onStateChangeCallback = null;
  let onAuthResolvedCallback = null;
  let onProgramFromCloudCallback = null;
  let syncState = 'idle'; // idle | unconfigured | signed_out | syncing | synced | error
  let lastSavedPayloadHash = '';
  let cachedUserDoc = null;

  function saveAuthCache(user) {
    try {
      if (!user || !user.uid) {
        localStorage.removeItem(AUTH_CACHE_KEY);
        return;
      }
      localStorage.setItem(
        AUTH_CACHE_KEY,
        JSON.stringify({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || '',
          photoURL: user.photoURL || '',
        })
      );
    } catch (_) {}
  }

  function getCachedAuthHint() {
    try {
      const raw = localStorage.getItem(AUTH_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.uid ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function isConfigured() {
    const cfg = global.CE21_FIREBASE_CONFIG;
    if (!cfg || !cfg.apiKey || !cfg.projectId || !cfg.appId) return false;
    return (
      !String(cfg.apiKey).startsWith('REPLACE_ME') &&
      !String(cfg.appId).startsWith('REPLACE_ME') &&
      !String(cfg.messagingSenderId || '').startsWith('REPLACE_ME')
    );
  }

  function hasAnyCourses(semesters) {
    return Array.isArray(semesters) && semesters.some((s) => Array.isArray(s.items) && s.items.length > 0);
  }

  function serializeProgramPayload(state, programId) {
    return JSON.stringify({
      programId: programId || activeProgramId || 'ce21',
      actualSemesters: Array.isArray(state.actualSemesters) ? state.actualSemesters : [],
      plannedSemesters: Array.isArray(state.plannedSemesters) ? state.plannedSemesters : [],
      customCourses: Array.isArray(state.customCourses) ? state.customCourses : [],
      englishCompleted: Boolean(state.englishCompleted),
    });
  }

  function getDocRef(uid) {
    return db.collection('users').doc(uid);
  }

  function setSyncState(next) {
    syncState = next;
    renderAuthUI();
  }

  function ensureAuthSlot() {
    let slot = document.getElementById('firebaseAuthSlot');
    if (slot) return slot;
    const actions = document.querySelector('.topbar-actions');
    if (!actions) return null;
    slot = document.createElement('div');
    slot.id = 'firebaseAuthSlot';
    slot.className = 'auth-slot';
    const themeBtn = document.getElementById('btnThemeToggle');
    if (themeBtn) actions.insertBefore(slot, themeBtn);
    else actions.appendChild(slot);
    return slot;
  }

  function getSyncTitle() {
    switch (syncState) {
      case 'synced':
        return 'Đã đồng bộ dữ liệu lên Firestore';
      case 'syncing':
        return 'Đang đồng bộ lên Firestore...';
      case 'error':
        return 'Lỗi đồng bộ Firestore — dữ liệu vẫn đang được lưu cục bộ';
      case 'unconfigured':
        return 'Chưa cấu hình Firebase (đang lưu cục bộ trên trình duyệt)';
      default:
        return 'Đăng nhập Google để đồng bộ dữ liệu lên Firebase';
    }
  }

  function renderAuthUI() {
    const slot = ensureAuthSlot();
    if (!slot) return;
    const S = global.CE21Store;
    const esc = S ? S.escapeHtml : (x) => String(x || '');

    if (!isConfigured()) {
      slot.innerHTML = `
        <button type="button" class="btn btn-secondary auth-btn" id="btnFirebaseSetupInfo" title="${esc(getSyncTitle())}">
          <span class="sync-dot is-offline"></span>
          <span>Local</span>
        </button>
      `;
      slot.querySelector('#btnFirebaseSetupInfo').addEventListener('click', () => {
        if (S) {
          S.showToast('Chưa điền Firebase config trong js/firebase-config.js (đang lưu localStorage).', 'warn');
        }
      });
      return;
    }

    const displayUser = currentUser || (syncState !== 'signed_out' ? getCachedAuthHint() : null);
    if (!displayUser) {
      slot.innerHTML = `
        <button type="button" class="btn btn-secondary auth-btn" id="btnGoogleSignIn" title="${esc(getSyncTitle())}">
          <span>Đăng nhập Google</span>
        </button>
      `;
      slot.querySelector('#btnGoogleSignIn').addEventListener('click', signInWithGoogle);
      return;
    }

    const displayName = displayUser.displayName || displayUser.email || 'Tài khoản';
    const firstName = displayName.trim().split(/\s+/).slice(-1)[0];
    const photo = displayUser.photoURL
      ? `<img class="auth-avatar" src="${esc(displayUser.photoURL)}" alt="" referrerpolicy="no-referrer" />`
      : `<span class="auth-avatar auth-avatar-fallback">${esc(firstName.charAt(0).toUpperCase())}</span>`;

    const dotClass =
      syncState === 'synced'
        ? 'is-synced'
        : syncState === 'syncing' || !currentUser
        ? 'is-syncing'
        : syncState === 'error'
        ? 'is-error'
        : 'is-offline';

    slot.innerHTML = `
      <div class="auth-chip" title="${esc(displayName + ' • ' + getSyncTitle())}">
        <span class="sync-dot ${dotClass}"></span>
        ${photo}
        <span class="auth-name">${esc(firstName)}</span>
        <button type="button" class="auth-signout-btn" id="btnGoogleSignOut" title="Đăng xuất">Thoát</button>
      </div>
    `;
    slot.querySelector('#btnGoogleSignOut').addEventListener('click', signOut);
  }

  async function signInWithGoogle() {
    const S = global.CE21Store;
    if (!auth) {
      if (S) S.showToast('Chưa cấu hình Firebase.', 'warn');
      return null;
    }
    try {
      const provider = new global.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const res = await auth.signInWithPopup(provider);
      return res.user || null;
    } catch (err) {
      if (err && err.code === 'auth/popup-closed-by-user') return null;
      console.error('[UITFirebase] Sign-in failed:', err);
      if (S) S.showToast('Đăng nhập Google thất bại. Kiểm tra cấu hình Auth/domain.', 'danger');
      throw err;
    }
  }

  function clearLocalUserData() {
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (
          key === 'uit_ce21_planner_v1' ||
          key === 'uit_ce21_planner_v2' ||
          key.startsWith('uit_planner_prog_') ||
          key === 'uit_selected_program_v1' ||
          key === 'uit_tkb_selected_v1' ||
          key === 'uit_guest_mode_v1'
        ) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch (_) {}
  }

  async function signOut() {
    const S = global.CE21Store;
    if (!auth) return;
    try {
      detachDocListener();
      clearTimeout(syncTimer);
      cachedUserDoc = null;
      lastSavedPayloadHash = '';
      saveAuthCache(null);
      clearLocalUserData();
      await auth.signOut();
      if (S) S.showToast('Đã đăng xuất và xóa dữ liệu tạm trên trình duyệt.', 'info');
    } catch (err) {
      console.error('[UITFirebase] Sign-out failed:', err);
      if (S) S.showToast('Không thể đăng xuất.', 'danger');
    }
  }

  function detachDocListener() {
    if (typeof unsubscribeDoc === 'function') {
      unsubscribeDoc();
      unsubscribeDoc = null;
    }
  }

  async function fetchUserDocOnce(uid) {
    if (!db || !uid) return null;
    try {
      const snap = await Promise.race([
        getDocRef(uid).get(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('firestore-timeout')), 3000)),
      ]);
      cachedUserDoc = snap.exists ? snap.data() || {} : {};
      return cachedUserDoc;
    } catch (err) {
      console.error('[UITFirebase] Failed to fetch user doc:', err);
      return null;
    }
  }

  async function saveSelectedProgram(programId) {
    if (!db || !currentUser || !programId) return;
    try {
      await getDocRef(currentUser.uid).set(
        {
          selectedProgramId: programId,
          email: currentUser.email || '',
          displayName: currentUser.displayName || '',
          updatedAt: global.firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      cachedUserDoc = { ...(cachedUserDoc || {}), selectedProgramId: programId };
    } catch (err) {
      console.error('[UITFirebase] Failed to save selectedProgramId:', err);
    }
  }

  function extractProgramDataFromDoc(data, programId) {
    if (!data || typeof data !== 'object') return null;
    const programsMap = data.programs && typeof data.programs === 'object' ? data.programs : null;
    if (programsMap && programsMap[programId]) {
      return programsMap[programId];
    }
    // Backwards compatibility for legacy CE21 root fields
    if (
      programId === 'ce21' &&
      (Array.isArray(data.actualSemesters) || Array.isArray(data.plannedSemesters) || Array.isArray(data.customCourses))
    ) {
      return {
        actualSemesters: data.actualSemesters,
        plannedSemesters: data.plannedSemesters,
        customCourses: data.customCourses,
        englishCompleted: Boolean(data.englishCompleted),
      };
    }
    return null;
  }

  async function pushActualCoursesNow(state) {
    if (!db || !currentUser || !state) return;
    const S = global.CE21Store;
    const pid = activeProgramId || state.programId || 'ce21';
    const payloadHash = serializeProgramPayload(state, pid);
    if (payloadHash === lastSavedPayloadHash) {
      setSyncState('synced');
      return;
    }

    setSyncState('syncing');
    try {
      const docRef = getDocRef(currentUser.uid);
      const actualSemesters = Array.isArray(state.actualSemesters) ? state.actualSemesters : [];
      const plannedSemesters = Array.isArray(state.plannedSemesters) ? state.plannedSemesters : [];
      const customCourses = Array.isArray(state.customCourses) ? state.customCourses : [];
      const englishCompleted = Boolean(state.englishCompleted);
      const updatePayload = {
        selectedProgramId: pid,
        email: currentUser.email || '',
        displayName: currentUser.displayName || '',
        updatedAt: global.firebase.firestore.FieldValue.serverTimestamp(),
        programs: {
          [pid]: {
            actualSemesters,
            plannedSemesters,
            customCourses,
            englishCompleted,
          },
        },
      };
      // Mirror CE21 to root fields for backwards compatibility
      if (pid === 'ce21') {
        updatePayload.actualSemesters = actualSemesters;
        updatePayload.plannedSemesters = plannedSemesters;
        updatePayload.customCourses = customCourses;
        updatePayload.englishCompleted = englishCompleted;
      }
      await docRef.set(updatePayload, { merge: true });
      lastSavedPayloadHash = payloadHash;
      setSyncState('synced');
    } catch (err) {
      console.error('[UITFirebase] Failed to save to Firestore:', err);
      setSyncState('error');
      if (S) S.showToast('Không lưu được lên Firestore (đã lưu tạm localStorage).', 'warn');
    }
  }

  function scheduleSync(state) {
    if (!db || !currentUser || !state) return;
    activeState = state;
    const pid = activeProgramId || state.programId || 'ce21';
    const payloadHash = serializeProgramPayload(state, pid);
    if (payloadHash === lastSavedPayloadHash) return;

    setSyncState('syncing');
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      pushActualCoursesNow(activeState);
    }, SYNC_DEBOUNCE_MS);
  }

  function attachDocListener(uid) {
    detachDocListener();
    setSyncState('syncing');

    const S = global.CE21Store;
    const docRef = getDocRef(uid);

    unsubscribeDoc = docRef.onSnapshot(
      (snapshot) => {
        if (snapshot.metadata && snapshot.metadata.hasPendingWrites) return;
        const data = snapshot.exists ? snapshot.data() || {} : {};
        cachedUserDoc = data;

        if (!activeState || !activeProgramId) {
          setSyncState('synced');
          return;
        }

        const progData = extractProgramDataFromDoc(data, activeProgramId);
        if (!progData) {
          if (
            hasAnyCourses(activeState.actualSemesters) ||
            hasAnyCourses(activeState.plannedSemesters) ||
            (activeState.customCourses && activeState.customCourses.length > 0)
          ) {
            pushActualCoursesNow(activeState);
          } else {
            lastSavedPayloadHash = serializeProgramPayload(activeState, activeProgramId);
            setSyncState('synced');
          }
          return;
        }

        const remoteActual = Array.isArray(progData.actualSemesters) ? progData.actualSemesters : null;
        const remotePlanned = Array.isArray(progData.plannedSemesters) ? progData.plannedSemesters : null;
        const remoteCustom = Array.isArray(progData.customCourses) ? progData.customCourses : null;

        let changed = false;
        let shouldPushMissingPlanned = false;
        if (remoteActual) {
          const nextActual = remoteActual.length > 0
            ? remoteActual
            : [{ id: 'act_hk1', name: 'Học kỳ 1', items: [] }];
          if (JSON.stringify(activeState.actualSemesters) !== JSON.stringify(nextActual)) {
            activeState.actualSemesters = nextActual;
            changed = true;
          }
        }
        if (remotePlanned) {
          const nextPlanned = remotePlanned.length > 0
            ? remotePlanned
            : [{ id: 'plan_hk1', name: 'Học kỳ dự kiến 1', items: [] }];
          if (JSON.stringify(activeState.plannedSemesters) !== JSON.stringify(nextPlanned)) {
            activeState.plannedSemesters = nextPlanned;
            changed = true;
          }
        } else if (hasAnyCourses(activeState.plannedSemesters)) {
          shouldPushMissingPlanned = true;
        }
        if (remoteCustom) {
          if (JSON.stringify(activeState.customCourses || []) !== JSON.stringify(remoteCustom)) {
            activeState.customCourses = remoteCustom;
            changed = true;
          }
        }
        if (typeof progData.englishCompleted === 'boolean') {
          if (Boolean(activeState.englishCompleted) !== progData.englishCompleted) {
            activeState.englishCompleted = progData.englishCompleted;
            changed = true;
          }
        }

        if (shouldPushMissingPlanned) {
          pushActualCoursesNow(activeState);
          if (changed) {
            if (S && typeof S.saveStateLocal === 'function') {
              S.saveStateLocal(activeState);
            }
            if (typeof onStateChangeCallback === 'function') {
              onStateChangeCallback();
            }
          }
          return;
        }

        lastSavedPayloadHash = serializeProgramPayload(activeState, activeProgramId);
        setSyncState('synced');

        if (changed) {
          if (S && typeof S.saveStateLocal === 'function') {
            S.saveStateLocal(activeState);
          }
          if (typeof onStateChangeCallback === 'function') {
            onStateChangeCallback();
          }
        }
      },
      (err) => {
        console.error('[UITFirebase] Firestore snapshot error:', err);
        setSyncState('error');
        if (S) S.showToast('Mất kết nối đồng bộ Firestore.', 'warn');
      }
    );
  }

  function initAuth(onAuthResolved) {
    onAuthResolvedCallback = typeof onAuthResolved === 'function' ? onAuthResolved : null;

    if (!isConfigured() || !global.firebase) {
      setSyncState('unconfigured');
      if (onAuthResolvedCallback) onAuthResolvedCallback(null, null);
      return;
    }

    if (!app) {
      try {
        app = global.firebase.apps.length
          ? global.firebase.app()
          : global.firebase.initializeApp(global.CE21_FIREBASE_CONFIG);
        auth = global.firebase.auth(app);
        db = global.firebase.firestore(app);
      } catch (err) {
        console.error('[UITFirebase] Init error:', err);
        setSyncState('error');
        if (onAuthResolvedCallback) onAuthResolvedCallback(null, null);
        return;
      }
    }

    auth.onAuthStateChanged(async (user) => {
      currentUser = user || null;
      lastSavedPayloadHash = '';
      if (currentUser) {
        saveAuthCache(currentUser);
        const hasLocalProgram = Boolean(
          global.UITPrograms &&
          typeof global.UITPrograms.getSelectedProgramId === 'function' &&
          global.UITPrograms.getSelectedProgramId()
        );

        renderAuthUI();
        if (hasLocalProgram) {
          // Do not block page navigation on a Firestore round-trip; onSnapshot handles sync.
          if (activeState && activeProgramId) {
            attachDocListener(currentUser.uid);
          }
          if (onAuthResolvedCallback) onAuthResolvedCallback(currentUser, cachedUserDoc);
        } else {
          const userDoc = await fetchUserDocOnce(currentUser.uid);
          if (onAuthResolvedCallback) onAuthResolvedCallback(currentUser, userDoc);
        }
      } else {
        detachDocListener();
        clearTimeout(syncTimer);
        cachedUserDoc = null;
        saveAuthCache(null);
        setSyncState('signed_out');
        if (onAuthResolvedCallback) onAuthResolvedCallback(null, null);
      }
    });
  }

  function bindProgramSync(programId, state, onStateSynced) {
    activeProgramId = programId;
    activeState = state;
    onStateChangeCallback = typeof onStateSynced === 'function' ? onStateSynced : null;
    lastSavedPayloadHash = '';

    if (currentUser && db) {
      // Seed immediately from cached doc if available so UI renders right away
      const cached = extractProgramDataFromDoc(cachedUserDoc, programId);
      if (cached) {
        if (Array.isArray(cached.actualSemesters) && cached.actualSemesters.length > 0) {
          activeState.actualSemesters = cached.actualSemesters;
        }
        if (Array.isArray(cached.plannedSemesters) && cached.plannedSemesters.length > 0) {
          activeState.plannedSemesters = cached.plannedSemesters;
        }
        if (Array.isArray(cached.customCourses)) {
          activeState.customCourses = cached.customCourses;
        }
        if (typeof cached.englishCompleted === 'boolean') {
          activeState.englishCompleted = cached.englishCompleted;
        }
        if (global.CE21Store) global.CE21Store.saveStateLocal(activeState);
        lastSavedPayloadHash = serializeProgramPayload(activeState, programId);
      }
      attachDocListener(currentUser.uid);
    } else {
      renderAuthUI();
    }
  }

  // Legacy wrapper for any page calling CE21Firebase.init directly
  function init(state, onStateSynced) {
    const pid = (state && state.programId) || (global.CURRICULUM_META && global.CURRICULUM_META.id) || 'ce21';
    activeProgramId = pid;
    activeState = state;
    onStateChangeCallback = typeof onStateSynced === 'function' ? onStateSynced : null;
    initAuth((user) => {
      if (user) attachDocListener(user.uid);
    });
  }

  global.CE21Firebase = {
    isConfigured,
    init,
    initAuth,
    bindProgramSync,
    saveSelectedProgram,
    signInWithGoogle,
    signOut,
    scheduleSync,
    pushActualCoursesNow,
    getUser: () => currentUser,
    getCachedAuthHint,
    getCachedUserDoc: () => cachedUserDoc,
    getSyncState: () => syncState,
  };
})(window);
