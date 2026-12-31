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

  function getSyncLabel() {
    switch (syncState) {
      case 'synced':
        return 'Đã đồng bộ';
      case 'syncing':
        return 'Đang đồng bộ...';
      case 'error':
        return 'Lỗi đồng bộ';
      case 'unconfigured':
        return 'Lưu cục bộ';
      default:
        return 'Chưa đăng nhập';
    }
  }

  function setDotClass(el, dotClass) {
    if (!el) return;
    el.classList.remove('is-synced', 'is-syncing', 'is-error', 'is-offline');
    el.classList.add(dotClass);
  }

  const GUEST_PROFILE_KEY = 'uit_guest_profile_v2';

  const GUEST_ANIMALS = [
    { id: 'cat', name: 'Cat', color: '#f59e0b', ear: '#d97706', belly: '#fef3c7' },
    { id: 'dog', name: 'Dog', color: '#c08457', ear: '#8d5b34', belly: '#fde68a' },
    { id: 'fox', name: 'Fox', color: '#ea580c', ear: '#9a3412', belly: '#ffedd5' },
    { id: 'panda', name: 'Panda', color: '#f8fafc', ear: '#1e293b', belly: '#e2e8f0' },
    { id: 'rabbit', name: 'Bunny', color: '#e2e8f0', ear: '#f472b6', belly: '#ffffff' },
    { id: 'penguin', name: 'Penguin', color: '#334155', ear: '#0f172a', belly: '#f1f5f9' },
    { id: 'capybara', name: 'Capybara', color: '#b47b4e', ear: '#7c4d25', belly: '#ead2b5' },
    { id: 'bear', name: 'Bear', color: '#9a6340', ear: '#6b3f22', belly: '#e7c5a5' },
  ];

  const GUEST_TRAITS = [
    'Cool', 'Hoodie', 'Dreamy', 'Mystery', 'Classy',
    'Chill', 'Minimal', 'Cute', 'Nerdy', 'Dapper',
    'Cozy', 'Retro', 'Streetwear', 'Calm', 'Playful',
    'NightOwl', 'Bold', 'Sunny', 'Sharp', 'Velvet',
  ];

  const GUEST_BGS = [
    '#dbeafe', '#fce7f3', '#dcfce7', '#fef3c7',
    '#ede9fe', '#e0f2fe', '#ffedd5', '#f1f5f9',
  ];

  const GUEST_SHIRTS = [
    { id: 'hoodie', color: '#3b82f6', accent: '#1d4ed8' },
    { id: 'tee', color: '#10b981', accent: '#047857' },
    { id: 'sweater', color: '#8b5cf6', accent: '#6d28d9' },
    { id: 'vest', color: '#1e293b', accent: '#f8fafc' },
    { id: 'jacket', color: '#ef4444', accent: '#b91c1c' },
    { id: 'shirt', color: '#0ea5e9', accent: '#e0f2fe' },
  ];

  const GUEST_HATS = ['cap', 'beanie', 'crown', 'headphones', 'glasses', 'none'];

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function createGuestProfile() {
    const animal = pickRandom(GUEST_ANIMALS);
    const trait = pickRandom(GUEST_TRAITS);
    const num = Math.floor(10 + Math.random() * 90);
    const hat = pickRandom(GUEST_HATS);
    const shirt = pickRandom(GUEST_SHIRTS);
    const bg = pickRandom(GUEST_BGS);
    const profile = {
      name: `${animal.name} ${trait} ${num}`,
      shortName: `${animal.name} #${num}`,
      animalId: animal.id,
      hat,
      shirtId: shirt.id,
      bg,
    };
    try {
      localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(profile));
    } catch (_) {}
    return profile;
  }

  function getGuestProfile() {
    try {
      const raw = localStorage.getItem(GUEST_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.name && parsed.animalId) return parsed;
      }
    } catch (_) {}
    return createGuestProfile();
  }

  function buildGuestAvatarSvg(profile) {
    const animal = GUEST_ANIMALS.find((a) => a.id === profile.animalId) || GUEST_ANIMALS[0];
    const shirt = GUEST_SHIRTS.find((s) => s.id === profile.shirtId) || GUEST_SHIRTS[0];
    const bg = profile.bg || '#dbeafe';
    const hat = profile.hat || 'none';

    let ears = '';
    if (animal.id === 'rabbit') {
      ears = `<ellipse cx="22" cy="14" rx="5.5" ry="12" fill="${animal.color}" stroke="#cbd5e1" stroke-width="1"/><ellipse cx="22" cy="15" rx="2.8" ry="8" fill="${animal.ear}"/><ellipse cx="42" cy="14" rx="5.5" ry="12" fill="${animal.color}" stroke="#cbd5e1" stroke-width="1"/><ellipse cx="42" cy="15" rx="2.8" ry="8" fill="${animal.ear}"/>`;
    } else if (animal.id === 'cat' || animal.id === 'fox') {
      ears = `<polygon points="15,28 19,12 29,22" fill="${animal.color}"/><polygon points="18,26 20,16 26,22" fill="${animal.ear}"/><polygon points="49,28 45,12 35,22" fill="${animal.color}"/><polygon points="46,26 44,16 38,22" fill="${animal.ear}"/>`;
    } else if (animal.id === 'dog') {
      ears = `<ellipse cx="14" cy="34" rx="5.5" ry="11" transform="rotate(14 14 34)" fill="${animal.ear}"/><ellipse cx="50" cy="34" rx="5.5" ry="11" transform="rotate(-14 50 34)" fill="${animal.ear}"/>`;
    } else if (animal.id === 'penguin') {
      ears = '';
    } else {
      ears = `<circle cx="19" cy="19" r="6.5" fill="${animal.ear}"/><circle cx="45" cy="19" r="6.5" fill="${animal.ear}"/>`;
    }

    const eyePatches =
      animal.id === 'panda'
        ? `<ellipse cx="25" cy="31" rx="5" ry="4.2" transform="rotate(-12 25 31)" fill="#1e293b"/><ellipse cx="39" cy="31" rx="5" ry="4.2" transform="rotate(12 39 31)" fill="#1e293b"/>`
        : '';

    const muzzle =
      animal.id === 'penguin'
        ? `<polygon points="28,35 36,35 32,40.5" fill="#f59e0b"/>`
        : `<ellipse cx="32" cy="38.5" rx="8" ry="5.5" fill="${animal.belly}"/><ellipse cx="32" cy="36.2" rx="2.6" ry="1.8" fill="#1e293b"/><path d="M29 39.2q3 2.6 6 0" stroke="#1e293b" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;

    const bodyPatch =
      shirt.id === 'vest'
        ? `<path d="M12 64c1-13 9-19 20-19s19 6 20 19Z" fill="${shirt.color}"/><polygon points="26,45 32,57 38,45" fill="${shirt.accent}"/><polygon points="30.5,47 32,59 33.5,47" fill="#ef4444"/>`
        : shirt.id === 'hoodie'
        ? `<path d="M12 64c1-13 9-19 20-19s19 6 20 19Z" fill="${shirt.color}"/><path d="M24 46q8 7 16 0" stroke="${shirt.accent}" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M28 50v8M36 50v8" stroke="#f8fafc" stroke-width="1.5" stroke-linecap="round"/>`
        : shirt.id === 'shirt'
        ? `<path d="M12 64c1-13 9-19 20-19s19 6 20 19Z" fill="${shirt.color}"/><polygon points="25,45 32,51 28,53" fill="${shirt.accent}"/><polygon points="39,45 32,51 36,53" fill="${shirt.accent}"/><circle cx="32" cy="56" r="1.2" fill="${shirt.accent}"/>`
        : `<path d="M12 64c1-13 9-19 20-19s19 6 20 19Z" fill="${shirt.color}"/><path d="M25 46q7 4 14 0" stroke="${shirt.accent}" stroke-width="2" fill="none" stroke-linecap="round"/>`;

    let hatSvg = '';
    if (hat === 'cap') {
      hatSvg = `<path d="M17 24c1-10 29-10 30 0Z" fill="#ef4444"/><path d="M16 23h34c2 0 3 2.5 1 3.5H17c-1.5-.8-2-2.8-1-3.5Z" fill="#b91c1c"/>`;
    } else if (hat === 'beanie') {
      hatSvg = `<path d="M17 25c1-12 29-12 30 0Z" fill="#6366f1"/><rect x="16" y="21.5" width="32" height="5" rx="2.5" fill="#4338ca"/><circle cx="32" cy="11" r="3.4" fill="#a5b4fc"/>`;
    } else if (hat === 'crown') {
      hatSvg = `<polygon points="21,21 20,10 27,15 32,8 37,15 44,10 43,21" fill="#facc15" stroke="#ca8a04" stroke-width="1" stroke-linejoin="round"/>`;
    } else if (hat === 'headphones') {
      hatSvg = `<path d="M15 31c0-13 34-13 34 0" stroke="#0f172a" stroke-width="3.2" fill="none" stroke-linecap="round"/><rect x="11" y="26" width="6.5" height="12" rx="3" fill="#334155"/><rect x="46.5" y="26" width="6.5" height="12" rx="3" fill="#334155"/><rect x="12.5" y="28.5" width="2" height="7" rx="1" fill="#38bdf8"/><rect x="49.5" y="28.5" width="2" height="7" rx="1" fill="#38bdf8"/>`;
    } else if (hat === 'glasses') {
      hatSvg = `<rect x="19" y="27" width="11" height="7.5" rx="3" fill="rgba(15,23,42,0.75)" stroke="#0f172a" stroke-width="1.4"/><rect x="34" y="27" width="11" height="7.5" rx="3" fill="rgba(15,23,42,0.75)" stroke="#0f172a" stroke-width="1.4"/><path d="M30 30.5h4" stroke="#0f172a" stroke-width="1.6"/>`;
    }

    const eyeColor = animal.id === 'panda' ? '#f8fafc' : '#0f172a';
    const eyes = hat === 'glasses'
      ? ''
      : `<circle cx="25" cy="31" r="2.2" fill="${eyeColor}"/><circle cx="39" cy="31" r="2.2" fill="${eyeColor}"/>`;

    const face =
      animal.id === 'penguin'
        ? `<circle cx="32" cy="31" r="16" fill="${animal.color}"/><ellipse cx="32" cy="34" rx="11.5" ry="11.5" fill="${animal.belly}"/>`
        : `<circle cx="32" cy="32" r="16.5" fill="${animal.color}" stroke="${animal.id === 'panda' || animal.id === 'rabbit' ? '#cbd5e1' : 'none'}" stroke-width="1"/>`;

    return `<svg viewBox="0 0 64 64" width="100%" height="100%" role="img" aria-label="${profile.name}" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="${bg}"/>${bodyPatch}${ears}${face}${eyePatches}${eyes}${muzzle}${hatSvg}</svg>`;
  }

  function renderAuthUI() {
    const slot = ensureAuthSlot();
    if (!slot) return;
    const S = global.CE21Store;
    const esc = S ? S.escapeHtml : (x) => String(x || '');

    const triggerAvatar = document.getElementById('profileTriggerAvatar');
    const triggerDot = document.getElementById('profileTriggerDot');
    const triggerName = document.getElementById('profileTriggerName');
    const cardAvatar = document.getElementById('profileCardAvatar');
    const cardName = document.getElementById('profileCardName');
    const cardDot = document.getElementById('profileCardDot');
    const cardStatusText = document.getElementById('profileCardStatusText');

    const SIGN_IN_ICON =
      '<svg viewBox="0 0 20 20" fill="none"><path d="M11.5 3.5H15a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5h-3.5M8.5 13.5 12 10m0 0L8.5 6.5M12 10H3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const SIGN_OUT_ICON =
      '<svg viewBox="0 0 20 20" fill="none"><path d="M8.5 3.5H5A1.5 1.5 0 0 0 3.5 5v10A1.5 1.5 0 0 0 5 16.5h3.5M13 13.5l3.5-3.5m0 0L13 6.5m3.5 3.5H8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const REROLL_ICON =
      '<svg viewBox="0 0 20 20" fill="none"><path d="M16 10a6 6 0 1 1-1.8-4.3M16 4v3.5h-3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    if (!isConfigured()) {
      const guest = getGuestProfile();
      const guestSvg = buildGuestAvatarSvg(guest);
      if (triggerAvatar) triggerAvatar.innerHTML = guestSvg;
      if (cardAvatar) cardAvatar.innerHTML = guestSvg;
      if (triggerName) triggerName.textContent = guest.shortName;
      if (cardName) cardName.textContent = guest.name;
      setDotClass(triggerDot, 'is-offline');
      setDotClass(cardDot, 'is-offline');
      if (cardStatusText) cardStatusText.textContent = 'Chế độ Local';
      slot.innerHTML = `
        <button type="button" class="profile-menu-item" id="btnRerollGuest" role="menuitem" title="Đổi avatar &amp; tên ẩn danh khác">
          <span class="profile-menu-icon" aria-hidden="true">${REROLL_ICON}</span>
          <span class="profile-menu-label">Đổi danh tính ẩn danh</span>
        </button>
        <button type="button" class="profile-menu-item" id="btnFirebaseSetupInfo" role="menuitem" title="${esc(getSyncTitle())}">
          <span class="profile-menu-icon" aria-hidden="true">${SIGN_IN_ICON}</span>
          <span class="profile-menu-label">Cấu hình đồng bộ</span>
        </button>
      `;
      slot.querySelector('#btnRerollGuest').addEventListener('click', () => {
        createGuestProfile();
        renderAuthUI();
      });
      slot.querySelector('#btnFirebaseSetupInfo').addEventListener('click', () => {
        if (S) {
          S.showToast('Chưa điền Firebase config trong js/firebase-config.js (đang lưu localStorage).', 'warn');
        }
      });
      return;
    }

    const displayUser = currentUser || (syncState !== 'signed_out' ? getCachedAuthHint() : null);
    if (!displayUser) {
      const guest = getGuestProfile();
      const guestSvg = buildGuestAvatarSvg(guest);
      if (triggerAvatar) triggerAvatar.innerHTML = guestSvg;
      if (cardAvatar) cardAvatar.innerHTML = guestSvg;
      if (triggerName) triggerName.textContent = guest.shortName;
      if (cardName) cardName.textContent = guest.name;
      setDotClass(triggerDot, 'is-offline');
      setDotClass(cardDot, 'is-offline');
      if (cardStatusText) cardStatusText.textContent = 'Khách • Lưu trên trình duyệt';

      slot.innerHTML = `
        <button type="button" class="profile-menu-item" id="btnRerollGuest" role="menuitem" title="Đổi avatar &amp; tên ẩn danh khác">
          <span class="profile-menu-icon" aria-hidden="true">${REROLL_ICON}</span>
          <span class="profile-menu-label">Đổi danh tính ẩn danh</span>
        </button>
        <button type="button" class="profile-menu-item is-primary" id="btnGoogleSignIn" role="menuitem" title="${esc(getSyncTitle())}">
          <span class="profile-menu-icon" aria-hidden="true">${SIGN_IN_ICON}</span>
          <span class="profile-menu-label">Đăng nhập Google</span>
        </button>
      `;
      slot.querySelector('#btnRerollGuest').addEventListener('click', () => {
        createGuestProfile();
        renderAuthUI();
      });
      slot.querySelector('#btnGoogleSignIn').addEventListener('click', signInWithGoogle);
      return;
    }

    const displayName = displayUser.displayName || displayUser.email || 'Tài khoản';
    const firstName = displayName.trim().split(/\s+/).slice(-1)[0];
    const initial = esc(firstName.charAt(0).toUpperCase());
    const avatarHtml = displayUser.photoURL
      ? `<img src="${esc(displayUser.photoURL)}" alt="" referrerpolicy="no-referrer" />`
      : `<span class="profile-avatar-fallback">${initial}</span>`;

    const dotClass =
      syncState === 'synced'
        ? 'is-synced'
        : syncState === 'syncing' || !currentUser
        ? 'is-syncing'
        : syncState === 'error'
        ? 'is-error'
        : 'is-offline';

    if (triggerAvatar) triggerAvatar.innerHTML = avatarHtml;
    if (cardAvatar) cardAvatar.innerHTML = avatarHtml;
    if (triggerName) triggerName.textContent = firstName;
    if (cardName) cardName.textContent = displayName;
    setDotClass(triggerDot, dotClass);
    setDotClass(cardDot, dotClass);
    if (cardStatusText) cardStatusText.textContent = getSyncLabel();

    slot.innerHTML = `
      <button type="button" class="profile-menu-item is-danger" id="btnGoogleSignOut" role="menuitem" title="Đăng xuất">
        <span class="profile-menu-icon" aria-hidden="true">${SIGN_OUT_ICON}</span>
        <span class="profile-menu-label">Đăng xuất</span>
      </button>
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
          key === 'uit_guest_mode_v1' ||
          key === 'uit_brand_cache_v1'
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

  // Sync guest identity live across all open tabs on the same origin
  global.addEventListener('storage', (e) => {
    if (e.key === GUEST_PROFILE_KEY && !currentUser) {
      renderAuthUI();
    }
  });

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
