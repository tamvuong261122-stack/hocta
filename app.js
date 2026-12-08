import {
    state, initializeApp, getAuth, signInAnonymously, signInWithCustomToken,
    getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot,
    appId, PERM_META, SEED_USERS, SEED_TOPICS, LS_KEYS, safeStorage,
    syncToLocalStorage, setSaveStatus, hideLoading,
    isAdminUser, getUserPerms, hasPerm, hasAnySubPerm, canAccessAdminPanel,
    getUserRoleSummaryText, renderUserPermBadgesHtml, syncRoleNavigationAndGuards,
    saveUserDoc, deleteUserDoc, saveTopicDoc, deleteTopicDoc, saveProgressDoc,
    loadUserRuleQuizState, computeReviewPoints,
    playSfx, updateSfxUI, loadSfxPrefs, cancelReviewIntro, stopReviewTimer, formatDurationShort,
    closeModal, openConfirmModal, showToast, escapeHtml, escapeJs
} from './state.js';

import {
    renderMyTopics, renderCommunityTopics, renderAuthorProfile,
    renderTopicDetail, clearFillAutoNextTimer
} from './vocab.js';

import {
    ENGLISH_RULES_DATA, initAppRules, mergeRemoteRules, renderEnglishRules
} from './rules.js';

let unsubscribeSelfUserDoc = null;
let unsubscribeSelfRuleQuizDoc = null;
let sessionChannel = null;

// ============================================================
// 2. INITIALIZATION & FIREBASE + LOCALSTORAGE SYNC
// ============================================================
export async function initApp() {
    const syncLabel = document.getElementById('auth-sync-status');

    // Load cached localStorage data first for instant availability
    const cachedUsers = safeStorage.get(LS_KEYS.USERS);
    const cachedTopics = safeStorage.get(LS_KEYS.TOPICS);
    const cachedProgress = safeStorage.get(LS_KEYS.PROGRESS);
    const cachedHistory = safeStorage.get(LS_KEYS.HISTORY);
    const cachedFeedbacks = safeStorage.get(LS_KEYS.FEEDBACKS);
    const cachedRuleChats = safeStorage.get(LS_KEYS.RULE_CHATS);
    const cachedRuleChatMeta = safeStorage.get(LS_KEYS.RULE_CHAT_META);
    const cachedChatSound = safeStorage.get(LS_KEYS.CHAT_SOUND);
    if (typeof cachedChatSound === 'boolean' && typeof ruleChatState !== 'undefined') {
        ruleChatState.soundEnabled = cachedChatSound;
    }

    state.appUsers = (Array.isArray(cachedUsers) && cachedUsers.length > 0) ? cachedUsers : structuredClone(SEED_USERS);
    state.appTopics = (Array.isArray(cachedTopics) && cachedTopics.length > 0) ? cachedTopics : structuredClone(SEED_TOPICS);
    state.appProgress = (cachedProgress && typeof cachedProgress === 'object') ? cachedProgress : {};
    state.appReviewHistory = Array.isArray(cachedHistory) ? cachedHistory : [];
    state.appFeedbacks = Array.isArray(cachedFeedbacks) ? cachedFeedbacks : [];
    state.appRuleChats = Array.isArray(cachedRuleChats) ? cachedRuleChats : [];
    state.appRuleChatMeta = (cachedRuleChatMeta && typeof cachedRuleChatMeta === 'object') ? cachedRuleChatMeta : {};
    const cachedRuleChatCfg = safeStorage.get(LS_KEYS.RULE_CHAT_CONFIG);
    if (cachedRuleChatCfg && typeof cachedRuleChatCfg === 'object') state.appRuleChatConfig = cachedRuleChatCfg;

    // Lấy địa chỉ IP hiện tại của thiết bị
    fetchClientIp().then(ip => {
        if (ip) {
            state.currentClientIp = ip;
            if (state.currentUser && state.currentUser.lastIp !== ip) {
                state.currentUser = { ...state.currentUser, lastIp: ip };
                saveUserDoc(state.currentUser);
            }
        }
    });

    // Cấu hình Firebase Cloud (vocaflow-app-47bb4)
    const firebaseConfig = {
        apiKey: "AIzaSyDoxLXzY0OWZDe1IETkwnTJBpCqzQxT5Lg",
        authDomain: "vocaflow-app-47bb4.firebaseapp.com",
        projectId: "vocaflow-app-47bb4",
        storageBucket: "vocaflow-app-47bb4.firebasestorage.app",
        messagingSenderId: "541418273735",
        appId: "1:541418273735:web:b7075cca1626a0775577e2",
        measurementId: "G-NTGML1BRCV"
    };

    try {
        if (firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId) {
            const app = initializeApp(firebaseConfig);
            state.auth = getAuth(app);
            state.db = getFirestore(app);
            state.useFirebase = true;

            if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                await signInWithCustomToken(state.auth, __initial_auth_token);
            } else {
                await signInAnonymously(state.auth);
            }
            state.fbUser = state.auth.currentUser;

            if (syncLabel) {
                syncLabel.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-500"></span> Đã kết nối Firebase Cloud';
            }
            setSaveStatus('saved');
            startFirestoreListeners();
        } else {
            state.useFirebase = false;
            if (syncLabel) {
                syncLabel.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span> Chế độ lưu cục bộ (LocalStorage)';
            }
            setSaveStatus('offline');
        }
    } catch (err) {
        console.warn('Firebase init fallback to localStorage:', err);
        state.useFirebase = false;
        if (syncLabel) {
            syncLabel.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span> Đang dùng bộ nhớ cục bộ';
        }
        setSaveStatus('offline');
    }

    initSessionBroadcastChannel();
    syncToLocalStorage();

    // Khôi phục phiên đăng nhập nếu có
    const savedSession = safeStorage.get(LS_KEYS.SESSION);
    const savedUid = typeof savedSession === 'string' ? savedSession : savedSession?.userId;
    const savedToken = typeof savedSession === 'object' ? savedSession?.sessionToken : null;

    if (savedUid) {
        const foundUser = state.appUsers.find(u => u.id === savedUid && !u.locked);
        if (foundUser) {
            if (savedToken && foundUser.activeSessionId && foundUser.activeSessionId !== savedToken) {
                safeStorage.remove(LS_KEYS.SESSION);
            } else {
                state.currentSessionToken = savedToken || foundUser.activeSessionId || generateSessionToken();
                state.currentUser = {
                    ...foundUser,
                    activeSessionId: state.currentSessionToken,
                    lastIp: state.currentClientIp || foundUser.lastIp || 'Chưa ghi nhận'
                };
                safeStorage.set(LS_KEYS.SESSION, { userId: state.currentUser.id, sessionToken: state.currentSessionToken });
                saveUserDoc(state.currentUser);
                subscribeToCurrentUserSession();
                hideLoading();
                enterMainApp();
                return;
            }
        }
    }

    hideLoading();
    showAuthScreen();
}

export function generateSessionToken() {
    return 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
}

export function broadcastSessionUpdate(userId, sessionToken) {
    try {
        if (sessionChannel) {
            sessionChannel.postMessage({ type: 'NEW_SESSION', userId, sessionToken });
        }
    } catch (e) { /* ignore */ }
}

export function initSessionBroadcastChannel() {
    try {
        if ('BroadcastChannel' in window && !sessionChannel) {
            sessionChannel = new BroadcastChannel('vocaflow_session_channel_v2');
            sessionChannel.onmessage = (event) => {
                const msg = event?.data;
                if (!msg || msg.type !== 'NEW_SESSION' || !state.currentUser) return;
                if (msg.userId === state.currentUser.id && msg.sessionToken && msg.sessionToken !== state.currentSessionToken) {
                    enforceSingleActiveSession({
                        ...state.currentUser,
                        activeSessionId: msg.sessionToken
                    });
                }
            };
        }
    } catch (e) { /* ignore */ }
}

export function subscribeToCurrentUserSession() {
    if (unsubscribeSelfUserDoc) {
        try { unsubscribeSelfUserDoc(); } catch (e) { /* ignore */ }
        unsubscribeSelfUserDoc = null;
    }
    if (!state.useFirebase || !state.db || !state.currentUser) return;

    try {
        const selfRef = doc(state.db, 'artifacts', appId, 'public', 'data', 'users', state.currentUser.id);
        unsubscribeSelfUserDoc = onSnapshot(selfRef, (snap) => {
            if (!snap.exists() || !state.currentUser) return;
            const remoteSelf = snap.data();
            const idx = state.appUsers.findIndex(u => u.id === remoteSelf.id);
            if (idx >= 0) state.appUsers[idx] = remoteSelf;
            else state.appUsers.push(remoteSelf);
            safeStorage.set(LS_KEYS.USERS, state.appUsers);

            if (remoteSelf.locked) {
                handleLogout(true, 'Tài khoản của bạn đã bị khóa bởi quản trị viên.');
                return;
            }
            if (enforceSingleActiveSession(remoteSelf)) {
                return;
            }
            const prevPermSig = JSON.stringify({ r: state.currentUser.role, p: getUserPerms(state.currentUser) });
            state.currentUser = { ...state.currentUser, ...remoteSelf };
            const nextPermSig = JSON.stringify({ r: state.currentUser.role, p: getUserPerms(state.currentUser) });
            updateNavbarUser();
            syncRoleNavigationAndGuards(prevPermSig !== nextPermSig);
            if (prevPermSig !== nextPermSig) {
                refreshCurrentView();
            } else if (state.currentView === 'profile') {
                renderProfileView();
            }
        }, (err) => console.warn('Self user snapshot error:', err));

        if (unsubscribeSelfRuleQuizDoc) {
            try { unsubscribeSelfRuleQuizDoc(); } catch (e) { /* ignore */ }
            unsubscribeSelfRuleQuizDoc = null;
        }
        const ruleQuizRef = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_quiz', state.currentUser.id);
        unsubscribeSelfRuleQuizDoc = onSnapshot(ruleQuizRef, (snap) => {
            if (!snap.exists() || !state.currentUser) return;
            const data = snap.data();
            if (data && data.state && typeof data.state === 'object') {
                state.ruleQuizState = data.state;
                const allSaved = safeStorage.get(LS_KEYS.RULE_QUIZ) || {};
                allSaved[state.currentUser.id] = state.ruleQuizState;
                safeStorage.set(LS_KEYS.RULE_QUIZ, allSaved);
                if (state.currentView === 'rules') renderEnglishRules();
            }
        }, (err) => console.warn('Self rule quiz snapshot error:', err));
    } catch (err) {
        console.warn('subscribeToCurrentUserSession error:', err);
    }
}

export function enforceSingleActiveSession(userRecord) {
    if (!state.currentUser || !userRecord || userRecord.id !== state.currentUser.id) return false;
    if (state.isKickedByNewSession) return true;
    if (userRecord.activeSessionId && state.currentSessionToken && userRecord.activeSessionId !== state.currentSessionToken) {
        state.isKickedByNewSession = true;
        handleLogout(true, 'Tài khoản của bạn vừa được đăng nhập ở một nơi khác!');
        return true;
    }
    return false;
}

export function startFirestoreListeners() {
    if (!state.useFirebase || !state.db) return;

    try {
        const usersCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'users');
        onSnapshot(usersCol, (snap) => {
            const remoteUsers = [];
            snap.forEach(d => remoteUsers.push(d.data()));
            if (remoteUsers.length > 0) {
                state.appUsers = remoteUsers;
                safeStorage.set(LS_KEYS.USERS, state.appUsers);
                if (state.currentUser) {
                    const updatedSelf = state.appUsers.find(u => u.id === state.currentUser.id);
                    if (updatedSelf) {
                        if (updatedSelf.locked) {
                            handleLogout(true, 'Tài khoản của bạn đã bị khóa bởi quản trị viên.');
                            return;
                        }
                        if (enforceSingleActiveSession(updatedSelf)) {
                            return;
                        }
                        const prevSig = JSON.stringify({ r: state.currentUser.role, p: getUserPerms(state.currentUser) });
                        state.currentUser = { ...state.currentUser, ...updatedSelf };
                        const nextSig = JSON.stringify({ r: state.currentUser.role, p: getUserPerms(state.currentUser) });
                        updateNavbarUser();
                        syncRoleNavigationAndGuards(prevSig !== nextSig);
                        if (prevSig !== nextSig) refreshCurrentView();
                    }
                }
                if (state.currentView === 'admin') renderAdminDashboard();
            }
        }, (err) => console.warn('Users snapshot error:', err));

        const topicsCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'topics');
        onSnapshot(topicsCol, (snap) => {
            const remoteTopics = [];
            snap.forEach(d => remoteTopics.push(d.data()));
            if (remoteTopics.length > 0) {
                state.appTopics = remoteTopics;
                safeStorage.set(LS_KEYS.TOPICS, state.appTopics);
                refreshCurrentView();
            }
        }, (err) => console.warn('Topics snapshot error:', err));

        const historyCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'review_history');
        onSnapshot(historyCol, (snap) => {
            const remoteHistory = [];
            snap.forEach(d => remoteHistory.push(d.data()));
            remoteHistory.sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0));
            state.appReviewHistory = remoteHistory;
            safeStorage.set(LS_KEYS.HISTORY, state.appReviewHistory);
            if (state.currentView === 'admin') renderAdminHistory();
            if (state.currentView === 'topic-detail' && currentTopicId) renderTopicFeedbackBox(currentTopicId);
            refreshVisibleLeaderboards();
        }, (err) => console.warn('Review history snapshot error:', err));

        const progressCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'progress');
        onSnapshot(progressCol, (snap) => {
            const remoteProgress = {};
            snap.forEach(d => {
                const data = d.data();
                if (data && data.statuses) {
                    remoteProgress[d.id] = data.statuses;
                }
            });
            if (Object.keys(remoteProgress).length > 0) {
                state.appProgress = { ...state.appProgress, ...remoteProgress };
                safeStorage.set(LS_KEYS.PROGRESS, state.appProgress);
                if (state.currentView === 'my-topics') renderMyTopics();
            }
        }, (err) => console.warn('Progress snapshot error:', err));

        const rulesCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'rules');
        onSnapshot(rulesCol, (snap) => {
            const remoteRules = [];
            snap.forEach(d => remoteRules.push(d.data()));
            if (remoteRules.length > 0) {
                mergeRemoteRules(remoteRules);
                if (state.currentView === 'rules') renderEnglishRules();
                if (state.currentView === 'profile') renderProfileView();
            }
        }, (err) => console.warn('Rules snapshot error:', err));

        const feedbacksCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'feedbacks');
        onSnapshot(feedbacksCol, (snap) => {
            const remoteFeedbacks = [];
            snap.forEach(d => remoteFeedbacks.push(d.data()));
            remoteFeedbacks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            state.appFeedbacks = remoteFeedbacks;
            safeStorage.set(LS_KEYS.FEEDBACKS, state.appFeedbacks);
            updateAdminFeedbackBadge();
            if (state.currentView === 'topic-detail' && currentTopicId) renderTopicFeedbackBox(currentTopicId);
            if (state.currentView === 'admin' && state.currentAdminTab === 'feedbacks') renderAdminFeedbacks();
        }, (err) => console.warn('Feedbacks snapshot error:', err));

        const ruleChatsCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'rule_chats');
        let ruleChatsInitialLoaded = false;
        onSnapshot(ruleChatsCol, (snap) => {
            const prevIds = new Set(state.appRuleChats.map(m => m.id));
            const remoteChats = [];
            snap.forEach(d => remoteChats.push(d.data()));
            remoteChats.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
            state.appRuleChats = remoteChats;
            safeStorage.set(LS_KEYS.RULE_CHATS, state.appRuleChats);

            if (ruleChatsInitialLoaded && state.currentUser) {
                const incoming = remoteChats.filter(m =>
                    !prevIds.has(m.id) &&
                    m.senderId !== state.currentUser.id &&
                    !m.isAutoBot &&
                    (isRuleChatStaff() ? !m.isStaff : (m.threadUserId === state.currentUser.id && m.isStaff))
                );
                if (incoming.length > 0 && typeof notifyIncomingRuleChat === 'function') {
                    notifyIncomingRuleChat(incoming[incoming.length - 1]);
                }
            }
            ruleChatsInitialLoaded = true;
            refreshRuleChatUI(false);
        }, (err) => console.warn('Rule chats snapshot error:', err));

        const ruleChatMetaCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'rule_chat_meta');
        onSnapshot(ruleChatMetaCol, (snap) => {
            const remoteMeta = {};
            snap.forEach(d => { remoteMeta[d.id] = d.data(); });
            state.appRuleChatMeta = { ...state.appRuleChatMeta, ...remoteMeta };
            safeStorage.set(LS_KEYS.RULE_CHAT_META, state.appRuleChatMeta);
            refreshRuleChatUI(false);
        }, (err) => console.warn('Rule chat meta snapshot error:', err));

        const ruleChatCfgRef = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chat_config', 'default');
        onSnapshot(ruleChatCfgRef, (snap) => {
            if (snap.exists()) {
                state.appRuleChatConfig = snap.data();
                safeStorage.set(LS_KEYS.RULE_CHAT_CONFIG, state.appRuleChatConfig);
                refreshRuleChatUI(false);
                if (state.currentView === 'admin' && state.currentAdminTab === 'feedbacks' && state.currentAdminFbSubtab === 'autoreply') {
                    renderAdminAutoReplyEditor(false);
                }
            }
        }, (err) => console.warn('Rule chat config snapshot error:', err));
    } catch (err) {
        console.warn('startFirestoreListeners error:', err);
    }
}



// ============================================================
// 3. AUTHENTICATION & NAVIGATION
// ============================================================
export function showSessionAlertBanner(message) {
    const banner = document.getElementById('session-alert-banner');
    const textEl = document.getElementById('session-alert-text');
    if (!banner || !textEl) return;
    textEl.textContent = message || 'Tài khoản của bạn đã được đăng nhập ở nơi khác!';
    banner.classList.remove('hidden');
}

window.hideSessionAlertBanner = function() {
    const banner = document.getElementById('session-alert-banner');
    if (banner) banner.classList.add('hidden');
};

export function showAuthScreen() {
    const shell = document.getElementById('app-shell');
    shell.classList.add('hidden');
    shell.classList.remove('flex');
    document.getElementById('auth-screen').classList.remove('hidden');
    switchAuthTab('login');
}

window.switchAuthTab = function(tab) {
    const loginForm = document.getElementById('login-form');
    const regForm = document.getElementById('register-form');
    const loginBtn = document.getElementById('tab-login-btn');
    const regBtn = document.getElementById('tab-register-btn');

    const activeCls = 'flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all bg-white text-brand-600 shadow-sm';
    const inactiveCls = 'flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all text-slate-500 hover:text-slate-700';

    if (tab === 'register') {
        loginForm.classList.add('hidden');
        regForm.classList.remove('hidden');
        loginBtn.className = inactiveCls;
        regBtn.className = activeCls;
    } else {
        regForm.classList.add('hidden');
        loginForm.classList.remove('hidden');
        loginBtn.className = activeCls;
        regBtn.className = inactiveCls;
    }
};

window.handleLogin = function(e) {
    e.preventDefault();
    const username = document.getElementById('login-username').value.trim().toLowerCase();
    const password = document.getElementById('login-password').value;

    const found = state.appUsers.find(u => u.username.toLowerCase() === username && u.password === password);
    if (!found) {
        showToast('Sai tên đăng nhập hoặc mật khẩu!', 'error');
        return;
    }
    if (found.locked) {
        showToast('Tài khoản này đang bị khóa bởi quản trị viên.', 'error');
        return;
    }

    state.isKickedByNewSession = false;
    state.currentSessionToken = generateSessionToken();
    hideSessionAlertBanner();

    state.currentUser = {
        ...found,
        activeSessionId: state.currentSessionToken,
        lastIp: state.currentClientIp || found.lastIp || 'Chưa ghi nhận',
        lastLoginAt: new Date().toISOString()
    };
    safeStorage.set(LS_KEYS.SESSION, { userId: state.currentUser.id, sessionToken: state.currentSessionToken });
    saveUserDoc(state.currentUser);
    broadcastSessionUpdate(state.currentUser.id, state.currentSessionToken);
    subscribeToCurrentUserSession();

    if (!state.currentClientIp) {
        fetchClientIp().then(ip => {
            if (ip && state.currentUser && state.currentUser.id === found.id) {
                state.currentClientIp = ip;
                state.currentUser = { ...state.currentUser, lastIp: ip };
                saveUserDoc(state.currentUser);
            }
        });
    }

    enterMainApp();
    showToast(`Chào mừng ${state.currentUser.displayName} quay trở lại!`, 'success');
};

window.handleRegister = async function(e) {
    e.preventDefault();
    const displayName = document.getElementById('reg-displayname').value.trim().replace(/\s+/g, ' ');
    const username = document.getElementById('reg-username').value.trim().toLowerCase();
    const password = document.getElementById('reg-password').value;

    if (state.appUsers.some(u => (u.username || '').trim().toLowerCase() === username)) {
        showToast('Tên tài khoản này đã được sử dụng, vui lòng chọn tên khác!', 'error');
        return;
    }

    if (state.appUsers.some(u => (u.displayName || '').trim().replace(/\s+/g, ' ').toLowerCase() === displayName.toLowerCase())) {
        showToast('Tên hiển thị này đã tồn tại, vui lòng chọn tên hiển thị khác!', 'error');
        return;
    }

    const detectedIp = state.currentClientIp || (await fetchClientIp()) || 'Chưa ghi nhận';
    if (detectedIp && detectedIp !== 'Chưa ghi nhận') state.currentClientIp = detectedIp;

    state.isKickedByNewSession = false;
    state.currentSessionToken = generateSessionToken();
    const newUser = {
        id: 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        username,
        displayName,
        password,
        role: 'user',
        permissions: { accounts: false, moderation: false, content: false },
        locked: false,
        activeSessionId: state.currentSessionToken,
        lastIp: detectedIp,
        createdAt: new Date().toISOString()
    };

    await saveUserDoc(newUser);
    state.currentUser = newUser;
    safeStorage.set(LS_KEYS.SESSION, { userId: state.currentUser.id, sessionToken: state.currentSessionToken });
    broadcastSessionUpdate(state.currentUser.id, state.currentSessionToken);
    subscribeToCurrentUserSession();
    document.getElementById('register-form').reset();
    enterMainApp();
    showToast('Đăng ký tài khoản thành công!', 'success');
};

window.handleLogout = function(kicked = false, reason = '') {
    if (unsubscribeSelfUserDoc) {
        try { unsubscribeSelfUserDoc(); } catch (e) { /* ignore */ }
        unsubscribeSelfUserDoc = null;
    }
    if (unsubscribeSelfRuleQuizDoc) {
        try { unsubscribeSelfRuleQuizDoc(); } catch (e) { /* ignore */ }
        unsubscribeSelfRuleQuizDoc = null;
    }
    state.ruleQuizState = {};
    state.currentUser = null;
    window.currentTopicId = null;
    state.currentSessionToken = null;
    if (!kicked) {
        state.isKickedByNewSession = false;
        safeStorage.remove(LS_KEYS.SESSION);
    }
    document.getElementById('login-form').reset();
    if (typeof resetRuleChatOnLogout === 'function') resetRuleChatOnLogout();
    showAuthScreen();
    if (kicked && reason) {
        showSessionAlertBanner(reason);
        showToast(reason, 'error');
    }
};

export function syncSessionAcrossTabs() {
    if (!state.currentUser || state.isKickedByNewSession) return;
    const latestUser = state.appUsers.find(u => u.id === state.currentUser.id);
    if (latestUser) {
        enforceSingleActiveSession(latestUser);
    }
}

window.addEventListener('storage', (e) => {
    if (e.key === LS_KEYS.USERS || e.key === LS_KEYS.SESSION) {
        const latestUsers = safeStorage.get(LS_KEYS.USERS);
        if (Array.isArray(latestUsers) && latestUsers.length > 0) {
            state.appUsers = latestUsers;
        }
        syncSessionAcrossTabs();
    }
});

setInterval(syncSessionAcrossTabs, 2000);

export function enterMainApp() {
    document.getElementById('auth-screen').classList.add('hidden');
    const shell = document.getElementById('app-shell');
    shell.classList.remove('hidden');
    shell.classList.add('flex');
    updateNavbarUser();
    loadUserRuleQuizState();

    const isAdmin = isAdminUser(state.currentUser);
    syncRoleNavigationAndGuards(false);

    const defaultView = isAdmin ? 'admin' : 'my-topics';
    navigateTo(defaultView);
    autoStartChillMusicIfEnabled();

    // Mở nhanh chủ đề nếu link có tham số ?share=CODE
    try {
        const params = new URLSearchParams(window.location.search);
        const shareCode = (params.get('share') || '').trim().toUpperCase();
        if (shareCode) {
            const matched = state.appTopics.find(t => (t.shareCode || '').toUpperCase() === shareCode);
            if (matched) {
                openTopicDetail(matched.id);
            }
        }
    } catch (err) {
        console.warn('Share query check error:', err);
    }
}

export function updateNavbarUser() {
    if (!state.currentUser) return;
    const avatarEl = document.getElementById('user-avatar');
    const nameEl = document.getElementById('user-display-name');
    const roleEl = document.getElementById('user-role-badge');
    renderAvatarElement(avatarEl, state.currentUser);
    if (nameEl) nameEl.textContent = state.currentUser.displayName || state.currentUser.username;
    if (roleEl) {
        roleEl.textContent = getUserRoleSummaryText(state.currentUser);
    }
}

window.goHome = function() {
    if (!state.currentUser) return;
    navigateTo(state.currentUser.role === 'admin' ? 'admin' : 'my-topics');
};

window.navigateTo = function(viewName) {
    if (!state.currentUser) return;
    if (typeof cancelReviewIntro === 'function') cancelReviewIntro();
    if (viewName !== 'fill' && typeof clearFillAutoNextTimer === 'function') {
        clearFillAutoNextTimer();
    }
    if (!['matching', 'fill'].includes(viewName) && typeof stopReviewTimer === 'function') {
        stopReviewTimer();
    }
    if (viewName === 'admin' && !canAccessAdminPanel(state.currentUser)) {
        showToast('Bạn không có quyền truy cập khu vực này!', 'error');
        viewName = 'my-topics';
    }
    if (viewName === 'rule-editor' && !hasPerm('content')) {
        showToast('Bạn không có quyền chỉnh sửa Nội dung quy tắc!', 'error');
        viewName = 'rules';
    }
    const appMainEl = document.getElementById('app-main');
    if (appMainEl) {
        appMainEl.classList.toggle('max-w-7xl', viewName !== 'rule-editor');
        appMainEl.classList.toggle('max-w-[1600px]', viewName === 'rule-editor');
    }
    if (viewName === 'my-topics' && state.currentUser.role === 'admin') {
        viewName = 'admin';
    }
    const practiceViews = ['flashcard', 'matching', 'fill'];
    if (state.currentView !== viewName && !practiceViews.includes(state.currentView)) {
        state.previousView = state.currentView;
    }
    state.currentView = viewName;

    document.querySelectorAll('.app-view').forEach(v => v.classList.add('hidden'));
    const targetView = document.getElementById('view-' + viewName);
    if (targetView) targetView.classList.remove('hidden');

    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('bg-white', 'text-brand-600', 'shadow-sm');
        btn.classList.add('text-slate-600', 'hover:text-slate-900');
    });
    const activeDesktop = document.getElementById('nav-' + viewName);
    if (activeDesktop) {
        activeDesktop.classList.add('bg-white', 'text-brand-600', 'shadow-sm');
        activeDesktop.classList.remove('text-slate-600', 'hover:text-slate-900');
    }

    document.querySelectorAll('.mnav-btn').forEach(btn => {
        btn.classList.remove('bg-brand-50', 'text-brand-600');
        btn.classList.add('text-slate-500');
    });
    const activeMobile = document.getElementById('mnav-' + viewName);
    if (activeMobile) {
        activeMobile.classList.add('bg-brand-50', 'text-brand-600');
        activeMobile.classList.remove('text-slate-500');
    }

    refreshCurrentView();
    if (typeof updateRuleChatWidgetVisibility === 'function') updateRuleChatWidgetVisibility();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

export function refreshCurrentView() {
    if (!state.currentUser) return;
    if (state.currentView === 'my-topics') renderMyTopics();
    else if (state.currentView === 'community') renderCommunityTopics();
    else if (state.currentView === 'author-profile' && window.currentAuthorId) renderAuthorProfile(window.currentAuthorId, state.currentAuthorFallbackName);
    else if (state.currentView === 'rules') renderEnglishRules();
    else if (state.currentView === 'profile') renderProfileView();
    else if (state.currentView === 'topic-detail' && currentTopicId) renderTopicDetail(currentTopicId);
    else if (state.currentView === 'admin') renderAdminDashboard();
}



window.openProfileModal = function() {
    navigateTo('profile');
};

export function renderAvatarElement(el, userObj) {
    if (!el) return;
    const initial = (userObj?.displayName || userObj?.username || 'U').charAt(0).toUpperCase();
    if (userObj && userObj.avatarUrl && (userObj.avatarUrl.startsWith('data:image/') || userObj.avatarUrl.startsWith('https://'))) {
        el.innerHTML = `<img src="${escapeHtml(userObj.avatarUrl)}" alt="Avatar" class="w-full h-full object-cover">`;
    } else {
        el.textContent = initial;
    }
}

window.triggerAvatarUpload = function() {
    const input = document.getElementById('profile-avatar-input');
    if (input) {
        input.value = '';
        input.click();
    }
};

export function compressAvatarFile(file, targetSize = 180) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
        reader.onload = (e) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Tệp ảnh không hợp lệ.'));
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = targetSize;
                canvas.height = targetSize;
                const ctx = canvas.getContext('2d');
                const side = Math.min(img.width, img.height);
                const sx = (img.width - side) / 2;
                const sy = (img.height - side) / 2;
                ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);
                resolve(canvas.toDataURL('image/jpeg', 0.84));
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

window.handleAvatarFileChange = async function(event) {
    const file = event.target?.files?.[0];
    if (!file || !state.currentUser) return;
    if (!file.type || !file.type.startsWith('image/')) {
        showToast('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP...)!', 'error');
        return;
    }
    if (file.size > 15 * 1024 * 1024) {
        showToast('Ảnh quá lớn (tối đa 15MB), vui lòng chọn ảnh nhẹ hơn.', 'error');
        return;
    }

    try {
        const avatarDataUrl = await compressAvatarFile(file, 180);
        state.currentUser = { ...state.currentUser, avatarUrl: avatarDataUrl };
        await saveUserDoc(state.currentUser);
        updateNavbarUser();
        renderProfileView();
        showToast('Đã cập nhật ảnh đại diện!', 'success');
    } catch (err) {
        showToast(err?.message || 'Không thể xử lý ảnh này, vui lòng thử ảnh khác.', 'error');
    }
};

window.handleRemoveAvatar = async function() {
    if (!state.currentUser || !state.currentUser.avatarUrl) return;
    state.currentUser = { ...state.currentUser, avatarUrl: '' };
    await saveUserDoc(state.currentUser);
    updateNavbarUser();
    renderProfileView();
    showToast('Đã xóa ảnh đại diện.', 'info');
};

export function renderProfileView() {
    if (!state.currentUser) return;
    const isAdmin = state.currentUser.role === 'admin';

    const heroAvatar = document.getElementById('profile-hero-avatar');
    const heroName = document.getElementById('profile-hero-name');
    const heroUser = document.getElementById('profile-hero-username');
    const heroRole = document.getElementById('profile-hero-role');
    const removeBtn = document.getElementById('btn-remove-avatar');
    renderAvatarElement(heroAvatar, state.currentUser);
    if (removeBtn) removeBtn.classList.toggle('hidden', !state.currentUser.avatarUrl);
    if (heroName) heroName.textContent = state.currentUser.displayName || state.currentUser.username;
    if (heroUser) heroUser.textContent = '@' + (state.currentUser.username || '');
    if (heroRole) heroRole.textContent = isAdmin ? 'Quản trị viên (Toàn quyền)' : (hasAnySubPerm(state.currentUser) ? 'Tài khoản được phân quyền' : 'Học viên');
    const heroPermsEl = document.getElementById('profile-hero-perms');
    if (heroPermsEl) {
        if (!isAdmin && hasAnySubPerm(state.currentUser)) {
            heroPermsEl.innerHTML = renderUserPermBadgesHtml(state.currentUser);
            heroPermsEl.classList.remove('hidden');
        } else {
            heroPermsEl.innerHTML = '';
            heroPermsEl.classList.add('hidden');
        }
    }

    const userInput = document.getElementById('profile-username');
    const nameInput = document.getElementById('profile-displayname');
    if (userInput) userInput.value = state.currentUser.username || '';
    if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = state.currentUser.displayName || '';
    }
    const bioText = (state.currentUser.bio || '').trim();
    const heroBioEl = document.getElementById('profile-hero-bio');
    if (heroBioEl) {
     heroBioEl.textContent = bioText ? `“${bioText}”` : '';
    heroBioEl.classList.toggle('hidden', !bioText);
    }

    const bioInput = document.getElementById('profile-bio');
    if (bioInput && document.activeElement !== bioInput) {
    bioInput.value = bioText;
    }
    // Compute personal stats
    const myTopics = state.appTopics.filter(t => t.ownerId === state.currentUser.id);
    const totalWords = myTopics.reduce((sum, t) => sum + ((t.words || []).length), 0);
    let knownWords = 0;
    const userPrefix = `${state.currentUser.id}_`;
    Object.entries(state.appProgress || {}).forEach(([k, statuses]) => {
        if (k.startsWith(userPrefix) && statuses && typeof statuses === 'object') {
            knownWords += Object.values(statuses).filter(v => v === 'known').length;
        }
    });
    let ruleCorrect = 0;
    const activeRulesList = (typeof state.appRules !== 'undefined' && state.appRules.length) ? state.appRules : (typeof ENGLISH_RULES_DATA !== 'undefined' ? ENGLISH_RULES_DATA : []);
    if (activeRulesList.length) {
        activeRulesList.forEach(rule => {
            const st = state.ruleQuizState[rule.id];
            if (st && st.answers && Array.isArray(rule.quiz)) {
                rule.quiz.forEach((q, idx) => {
                    if (st.answers[idx] === q.answer) ruleCorrect++;
                });
            }
        });
    }

    const statTopics = document.getElementById('profile-stat-topics');
    const statWords = document.getElementById('profile-stat-words');
    const statKnown = document.getElementById('profile-stat-known');
    const statRules = document.getElementById('profile-stat-rules');
    if (statTopics) statTopics.textContent = myTopics.length;
    if (statWords) statWords.textContent = totalWords;
    if (statKnown) statKnown.textContent = knownWords;
    if (statRules) statRules.textContent = ruleCorrect;

    applyThemeUI(document.documentElement.classList.contains('dark'));
    updateMusicUI();
    updateSfxUI();
}

window.handleUpdateProfile = async function(e) {
    e.preventDefault();
    if (!state.currentUser) return;

    const newName = document.getElementById('profile-displayname').value.trim().replace(/\s+/g, ' ');
    const newBio = (document.getElementById('profile-bio')?.value || '').trim().slice(0, 160);
    const oldPwd = document.getElementById('profile-old-pwd').value;
    const newPwd = document.getElementById('profile-new-pwd').value;

    if (!newName) return;

    const duplicateName = state.appUsers.some(u =>
        u.id !== state.currentUser.id &&
        (u.displayName || '').trim().replace(/\s+/g, ' ').toLowerCase() === newName.toLowerCase()
    );
    if (duplicateName) {
        showToast('Tên hiển thị này đã có người dùng khác sử dụng!', 'error');
        return;
    }

    let finalPassword = state.currentUser.password;
    if (newPwd) {
        if (oldPwd !== state.currentUser.password) {
            showToast('Mật khẩu hiện tại chưa chính xác!', 'error');
            return;
        }
        if (newPwd.length < 4) {
            showToast('Mật khẩu mới cần tối thiểu 4 ký tự!', 'error');
            return;
        }
        finalPassword = newPwd;
    }

    const nameChanged = newName !== state.currentUser.displayName;
    state.currentUser = { ...state.currentUser, displayName: newName, bio: newBio, password: finalPassword };
    await saveUserDoc(state.currentUser);

    if (nameChanged) {
        const ownedTopics = state.appTopics.filter(t => t.ownerId === state.currentUser.id);
        for (const t of ownedTopics) {
            await saveTopicDoc({ ...t, ownerName: newName });
        }
    }

    document.getElementById('profile-old-pwd').value = '';
    document.getElementById('profile-new-pwd').value = '';
    updateNavbarUser();
    renderProfileView();
    showToast('Đã cập nhật thông tin tài khoản!', 'success');
};


// ============================================================
// 10. ADMIN DASHBOARD & GRANULAR PERMISSION MANAGEMENT
// ============================================================
export function canAccessAdminFeedbacksTab(user = state.currentUser) {
    return isAdminUser(user) || hasPerm('moderation', user) || hasPerm('content', user);
}

export function getAllowedAdminTabs() {
    const tabs = [];
    if (hasPerm('accounts')) tabs.push('users');
    if (hasPerm('moderation')) tabs.push('topics');
    if (isAdminUser()) tabs.push('history');
    if (canAccessAdminFeedbacksTab()) tabs.push('feedbacks');
    return tabs;
}

window.switchAdminTab = function(tab) {
    const allowed = getAllowedAdminTabs();
    if (allowed.length === 0) {
        navigateTo('my-topics');
        return;
    }
    if (!allowed.includes(tab)) {
        showToast('Bạn không có quyền truy cập mục này!', 'error');
        tab = allowed[0];
    }
    state.currentAdminTab = tab;

    const usersPanel = document.getElementById('admin-panel-users');
    const topicsPanel = document.getElementById('admin-panel-topics');
    const historyPanel = document.getElementById('admin-panel-history');
    const feedbacksPanel = document.getElementById('admin-panel-feedbacks');
    const usersTab = document.getElementById('admin-tab-users');
    const topicsTab = document.getElementById('admin-tab-topics');
    const historyTab = document.getElementById('admin-tab-history');
    const feedbacksTab = document.getElementById('admin-tab-feedbacks');

    const activeCls = 'px-4 py-2 rounded-xl text-sm font-semibold transition-all bg-brand-600 text-white shadow-sm';
    const inactiveCls = 'px-4 py-2 rounded-xl text-sm font-semibold transition-all bg-white text-slate-600 border border-slate-200 hover:bg-slate-50';
    const canFb = canAccessAdminFeedbacksTab();

    if (usersPanel) usersPanel.classList.toggle('hidden', tab !== 'users' || !hasPerm('accounts'));
    if (topicsPanel) topicsPanel.classList.toggle('hidden', tab !== 'topics' || !hasPerm('moderation'));
    if (historyPanel) historyPanel.classList.toggle('hidden', tab !== 'history' || !isAdminUser());
    if (feedbacksPanel) feedbacksPanel.classList.toggle('hidden', tab !== 'feedbacks' || !canFb);

    if (usersTab) usersTab.className = (tab === 'users' ? activeCls : inactiveCls) + (hasPerm('accounts') ? '' : ' hidden');
    if (topicsTab) topicsTab.className = (tab === 'topics' ? activeCls : inactiveCls) + (hasPerm('moderation') ? '' : ' hidden');
    if (historyTab) historyTab.className = (tab === 'history' ? activeCls : inactiveCls) + (isAdminUser() ? '' : ' hidden');
    if (feedbacksTab) feedbacksTab.className = (tab === 'feedbacks' ? activeCls : inactiveCls) + ' inline-flex items-center gap-1.5' + (canFb ? '' : ' hidden');

    if (tab === 'history' && isAdminUser()) renderAdminHistory();
    if (tab === 'feedbacks' && canFb) renderAdminFeedbacks();
};

export function renderAdminDashboard() {
    const allowedTabs = getAllowedAdminTabs();
    if (allowedTabs.length === 0) {
        navigateTo('my-topics');
        return;
    }

    const isSuperAdmin = isAdminUser();
    const canAccounts = hasPerm('accounts');
    const canModeration = hasPerm('moderation');
    const canContent = hasPerm('content');

    // Tiêu đề & mô tả theo đúng quyền hiện tại
    const titleEl = document.getElementById('admin-page-title');
    const subEl = document.getElementById('admin-page-subtitle');
    if (titleEl && subEl) {
        if (isSuperAdmin) {
            titleEl.innerHTML = '<i class="fa-solid fa-shield-halved text-brand-600"></i> Bảng Điều Khiển Quản Trị (Toàn quyền)';
            subEl.textContent = 'Toàn quyền quản lý tài khoản, phân quyền / cắt chức, kiểm duyệt chủ đề, góp ý và Bảng xếp hạng.';
        } else if (canAccounts && canModeration) {
            titleEl.innerHTML = '<i class="fa-solid fa-shield-halved text-brand-600"></i> Quản lý Tài khoản & Kiểm duyệt';
            subEl.textContent = 'Bạn được cấp quyền xem danh sách tài khoản, kiểm duyệt chủ đề và xử lý góp ý.';
        } else if (canAccounts) {
            titleEl.innerHTML = '<i class="fa-solid fa-user-gear text-brand-600"></i> Quản lý Tài khoản';
            subEl.textContent = 'Bạn được cấp quyền xem danh sách tài khoản trên hệ thống.';
        } else if (canModeration) {
            titleEl.innerHTML = '<i class="fa-solid fa-gavel text-amber-600"></i> Kiểm duyệt Chủ đề & Góp ý';
            subEl.textContent = 'Bạn được cấp quyền kiểm duyệt, xóa chủ đề vi phạm và phản hồi góp ý chủ đề.';
        } else if (canContent) {
            titleEl.innerHTML = '<i class="fa-regular fa-comments text-emerald-600"></i> Góp ý Nội dung Quy tắc';
            subEl.textContent = 'Xem và phản hồi các góp ý, báo lỗi từ học viên cho các bài Quy tắc Tiếng Anh.';
        }
    }

    // Chỉ hiển thị KPI tương ứng với quyền được cấp (không lộ số liệu của quyền khác)
    const kpiUsers = document.getElementById('admin-kpi-users');
    const kpiTopics = document.getElementById('admin-kpi-topics');
    const kpiWords = document.getElementById('admin-kpi-words');
    const kpiGrid = document.getElementById('admin-kpi-grid');
    if (kpiUsers) kpiUsers.classList.toggle('hidden', !canAccounts);
    if (kpiTopics) kpiTopics.classList.toggle('hidden', !canModeration);
    if (kpiWords) kpiWords.classList.toggle('hidden', !canModeration);
    if (kpiGrid) {
        const visibleKpis = (canAccounts ? 1 : 0) + (canModeration ? 2 : 0);
        if (visibleKpis === 0) {
            kpiGrid.className = 'hidden';
        } else {
            kpiGrid.className = `grid grid-cols-1 ${visibleKpis === 1 ? 'sm:grid-cols-1 max-w-sm' : (visibleKpis === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3')} gap-4 mb-6`;
        }
    }
    updateAdminFeedbackBadge();

    if (canAccounts) {
        document.getElementById('admin-stat-users').textContent = state.appUsers.length;
    }
    if (canModeration) {
        const totalWords = state.appTopics.reduce((sum, t) => sum + ((t.words || []).length), 0);
        document.getElementById('admin-stat-topics').textContent = state.appTopics.length;
        document.getElementById('admin-stat-words').textContent = totalWords;
    }

    // Đảm bảo đang đứng ở 1 tab hợp lệ với quyền hiện tại
    if (!allowedTabs.includes(state.currentAdminTab)) {
        state.currentAdminTab = allowedTabs[0];
    }
    switchAdminTab(state.currentAdminTab);

    // 1. Render bảng Tài khoản (Chỉ khi có quyền accounts)
    const usersTbody = document.getElementById('admin-users-tbody');
    const readonlyBanner = document.getElementById('admin-users-readonly-banner');
    const thPwd = document.getElementById('admin-th-pwd');
    const thActions = document.getElementById('admin-th-actions');

    if (readonlyBanner) readonlyBanner.classList.toggle('hidden', isSuperAdmin || !canAccounts);
    if (thPwd) thPwd.classList.toggle('hidden', !isSuperAdmin);
    if (thActions) thActions.classList.toggle('hidden', !isSuperAdmin);

    if (canAccounts && usersTbody) {
        usersTbody.innerHTML = state.appUsers.map(u => {
            const isSelf = state.currentUser && u.id === state.currentUser.id;
            const isTargetAdmin = u.role === 'admin';
            const targetHasPerms = isTargetAdmin || hasAnySubPerm(u);
            const ipDisplay = u.lastIp || 'Chưa ghi nhận';
            return `
                <tr class="hover:bg-slate-50/70 transition-colors">
                    <td class="py-3.5 px-5">
                        <div class="flex items-center gap-3">
                            <div class="w-8 h-8 rounded-lg ${isTargetAdmin ? 'bg-indigo-100 text-indigo-700' : 'bg-brand-100 text-brand-700'} font-bold text-xs flex items-center justify-center overflow-hidden shrink-0">
                                ${(u.avatarUrl && (u.avatarUrl.startsWith('data:image/') || u.avatarUrl.startsWith('https://')))
                                    ? `<img src="${escapeHtml(u.avatarUrl)}" alt="Avatar" class="w-full h-full object-cover">`
                                    : escapeHtml((u.displayName || 'U').charAt(0).toUpperCase())}
                            </div>
                            <span class="font-bold text-slate-800">${escapeHtml(u.displayName)}${isSelf ? ' <span class="text-[11px] font-semibold text-brand-600">(Bạn)</span>' : ''}</span>
                        </div>
                    </td>
                    <td class="py-3.5 px-5 font-mono text-xs text-slate-700">${escapeHtml(u.username)}</td>
                    ${isSuperAdmin ? `
                        <td class="py-3.5 px-5">
                            <div class="inline-flex items-center gap-1.5 font-mono text-xs bg-slate-100 px-2.5 py-1 rounded-lg text-slate-700">
                                <span id="admin-pwd-${escapeHtml(u.id)}" data-pwd="${escapeHtml(u.password || '')}">••••••••</span>
                                <button type="button" onclick="toggleAdminUserPassword('${escapeJs(u.id)}', this)" class="text-slate-400 hover:text-brand-600 transition-colors" title="Hiện / Ẩn mật khẩu">
                                    <i class="fa-regular fa-eye text-[11px]"></i>
                                </button>
                            </div>
                        </td>
                    ` : ''}
                    <td class="py-3.5 px-5">
                        <span class="inline-flex items-center gap-1.5 font-mono text-xs px-2.5 py-1 rounded-lg ${ipDisplay !== 'Chưa ghi nhận' ? 'bg-blue-50 text-brand-700 border border-blue-200/70' : 'bg-slate-100 text-slate-500'}">
                            <i class="fa-solid fa-network-wired text-[10px]"></i>
                            ${escapeHtml(ipDisplay)}
                        </span>
                    </td>
                    <td class="py-3.5 px-5">
                        ${renderUserPermBadgesHtml(u)}
                    </td>
                    <td class="py-3.5 px-5">
                        <span class="px-2.5 py-1 rounded-full text-xs font-bold ${u.locked ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}">
                            ${u.locked ? 'Đã khóa' : 'Hoạt động'}
                        </span>
                    </td>
                    ${isSuperAdmin ? `
                        <td class="py-3.5 px-5 text-right">
                            ${isSelf ? '<span class="text-xs text-slate-400 italic">Tài khoản hiện tại</span>' : `
                                <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                                    <button onclick="openPermModal('${escapeJs(u.id)}')" class="px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200/70 text-xs font-bold transition-all flex items-center gap-1" title="Phân 3 quyền hoặc lên Admin">
                                        <i class="fa-solid fa-user-shield text-[11px]"></i> Phân quyền
                                    </button>
                                    ${targetHasPerms ? `
                                        <button onclick="adminRevokeAllPermissions('${escapeJs(u.id)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/70 text-xs font-bold transition-all" title="Cắt toàn bộ quyền hạn về Học viên thường">
                                            Cắt chức
                                        </button>
                                    ` : ''}
                                    <button onclick="adminToggleLock('${escapeJs(u.id)}')" class="px-2.5 py-1.5 rounded-lg ${u.locked ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700' : 'bg-amber-50 hover:bg-amber-100 text-amber-700'} text-xs font-semibold transition-all">
                                        ${u.locked ? 'Mở khóa' : 'Khóa'}
                                    </button>
                                    <button onclick="adminDeleteUser('${escapeJs(u.id)}')" class="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-all" title="Xóa tài khoản">
                                        <i class="fa-solid fa-trash text-xs"></i>
                                    </button>
                                </div>
                            `}
                        </td>
                    ` : ''}
                </tr>
            `;
        }).join('');
    } else if (usersTbody) {
        usersTbody.innerHTML = '';
    }

    // 2. Render bảng Kiểm duyệt Chủ đề (Chỉ khi có quyền moderation)
    const topicsTbody = document.getElementById('admin-topics-tbody');
    if (canModeration && topicsTbody) {
        topicsTbody.innerHTML = state.appTopics.map(t => `
            <tr class="hover:bg-slate-50/70 transition-colors">
                <td class="py-3.5 px-5">
                    <div class="font-bold text-slate-800">${escapeHtml(t.title)}</div>
                    <div class="text-[11px] font-mono text-slate-400">${escapeHtml(t.shareCode || '')}</div>
                </td>
                <td class="py-3.5 px-5 text-slate-600">${escapeHtml(t.ownerName || 'Ẩn danh')}</td>
                <td class="py-3.5 px-5 font-semibold text-brand-700">${(t.words || []).length} từ</td>
                <td class="py-3.5 px-5">
                    <button onclick="adminToggleTopicPublic('${escapeJs(t.id)}')" class="px-2.5 py-1 rounded-full text-xs font-bold transition-all ${t.isPublic ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">
                        ${t.isPublic ? '<i class="fa-solid fa-globe mr-1"></i>Công khai' : '<i class="fa-solid fa-lock mr-1"></i>Riêng tư'}
                    </button>
                </td>
                <td class="py-3.5 px-5 text-right">
                    <div class="inline-flex items-center gap-1.5">
                        <button onclick="openTopicDetail('${escapeJs(t.id)}')" class="px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-semibold transition-all" title="Mở chủ đề để kiểm duyệt / xóa từ">
                            Xem & Xóa từ
                        </button>
                        <button onclick="confirmDeleteTopic('${escapeJs(t.id)}')" class="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-all" title="Xóa chủ đề">
                            <i class="fa-solid fa-trash text-xs"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    } else if (topicsTbody) {
        topicsTbody.innerHTML = '';
    }

    // 3. Lịch sử ôn tập (Chỉ dành cho Admin)
    if (isSuperAdmin) {
        renderAdminHistory();
    }
    // 4. Góp ý & Báo lỗi
    if (canAccessAdminFeedbacksTab() && state.currentAdminTab === 'feedbacks') {
        renderAdminFeedbacks();
    }
}

window.openPermModal = function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền phân quyền cho tài khoản khác!', 'error');
        return;
    }
    const u = state.appUsers.find(x => x.id === userId);
    if (!u) return;
    if (state.currentUser && u.id === state.currentUser.id) {
        showToast('Không thể tự chỉnh quyền của tài khoản hiện tại.', 'info');
        return;
    }

    const isTargetAdmin = u.role === 'admin';
    const perms = getUserPerms(u);

    document.getElementById('perm-modal-uid').value = u.id;
    renderAvatarElement(document.getElementById('perm-modal-avatar'), u);
    document.getElementById('perm-modal-name').textContent = u.displayName || u.username;
    document.getElementById('perm-modal-username').textContent = '@' + (u.username || '');
    document.getElementById('perm-modal-role-pill').textContent = getUserRoleSummaryText(u);

    document.getElementById('perm-chk-admin').checked = isTargetAdmin;
    document.getElementById('perm-chk-accounts').checked = isTargetAdmin || perms.accounts;
    document.getElementById('perm-chk-moderation').checked = isTargetAdmin || perms.moderation;
    document.getElementById('perm-chk-content').checked = isTargetAdmin || perms.content;

    onPermModalAdminToggle();
    document.getElementById('perm-modal').classList.remove('hidden');
};

window.onPermModalAdminToggle = function() {
    const isTargetAdmin = document.getElementById('perm-chk-admin')?.checked;
    const notice = document.getElementById('perm-modal-admin-notice');
    const subBox = document.getElementById('perm-modal-subperms-box');
    if (notice) notice.classList.toggle('hidden', !isTargetAdmin);
    if (subBox) {
        subBox.classList.toggle('opacity-50', Boolean(isTargetAdmin));
        subBox.classList.toggle('pointer-events-none', Boolean(isTargetAdmin));
    }
    if (isTargetAdmin) {
        document.getElementById('perm-chk-accounts').checked = true;
        document.getElementById('perm-chk-moderation').checked = true;
        document.getElementById('perm-chk-content').checked = true;
    }
};

window.setAllModalPerms = function(val) {
    if (!isAdminUser()) return;
    document.getElementById('perm-chk-admin').checked = false;
    document.getElementById('perm-chk-accounts').checked = Boolean(val);
    document.getElementById('perm-chk-moderation').checked = Boolean(val);
    document.getElementById('perm-chk-content').checked = Boolean(val);
    onPermModalAdminToggle();
};

window.handleSaveUserPermissions = async function(e) {
    e.preventDefault();
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền tăng hoặc thay đổi quyền hạn!', 'error');
        return;
    }
    const uid = document.getElementById('perm-modal-uid').value.trim();
    const u = state.appUsers.find(x => x.id === uid);
    if (!u || (state.currentUser && u.id === state.currentUser.id)) return;

    const makeAdmin = document.getElementById('perm-chk-admin').checked;
    const newPerms = makeAdmin
        ? { accounts: true, moderation: true, content: true }
        : {
            accounts: document.getElementById('perm-chk-accounts').checked,
            moderation: document.getElementById('perm-chk-moderation').checked,
            content: document.getElementById('perm-chk-content').checked
        };

    const updatedUser = {
        ...u,
        role: makeAdmin ? 'admin' : 'user',
        permissions: newPerms
    };

    await saveUserDoc(updatedUser);
    closeModal('perm-modal');
    renderAdminDashboard();
    showToast(`Đã cập nhật quyền cho ${u.displayName}: ${getUserRoleSummaryText(updatedUser)}.`, 'success');
};

window.adminRevokeAllPermissions = function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền cắt chức!', 'error');
        return;
    }
    const u = state.appUsers.find(x => x.id === userId);
    if (!u || (state.currentUser && u.id === state.currentUser.id)) return;

    openConfirmModal(
        'Cắt chức tài khoản?',
        `Thu hồi toàn bộ quyền hạn của "${u.displayName}" (${u.username}) và đưa về Học viên thường?`,
        async () => {
            await saveUserDoc({
                ...u,
                role: 'user',
                permissions: { accounts: false, moderation: false, content: false }
            });
            renderAdminDashboard();
            showToast(`Đã cắt toàn bộ quyền hạn của ${u.displayName}.`, 'success');
        }
    );
};

window.renderAdminHistory = function() {
    if (!isAdminUser()) return;
    const tbody = document.getElementById('admin-history-tbody');
    const filterSelect = document.getElementById('admin-history-user-filter');
    if (!tbody || !filterSelect) return;

    const currentFilter = filterSelect.value || 'all';
    const regularUsers = state.appUsers.filter(u => u.role !== 'admin');
    filterSelect.innerHTML = `
        <option value="all">Tất cả tài khoản thường (${regularUsers.length})</option>
        ${regularUsers.map(u => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.displayName)} (@${escapeHtml(u.username)})</option>`).join('')}
    `;
    if ([...filterSelect.options].some(o => o.value === currentFilter)) {
        filterSelect.value = currentFilter;
    }

    const selectedUid = filterSelect.value;
    const filtered = state.appReviewHistory.filter(item => {
        if (item.userRole === 'admin') return false;
        if (selectedUid !== 'all' && item.userId !== selectedUid) return false;
        return true;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="py-10 px-5 text-center text-sm text-slate-400">
                    Chưa có lượt ôn tập nào của tài khoản thường được ghi nhận.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(item => {
        const timeStr = item.completedAt ? new Date(item.completedAt).toLocaleString('vi-VN') : '';
        const acc = typeof item.accuracy === 'number' ? item.accuracy : (item.total > 0 ? Math.round((item.score / item.total) * 100) : 0);
        const badgeCls = acc >= 80
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : (acc >= 50 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200');

        const wrongList = Array.isArray(item.wrongWords) ? item.wrongWords : null;
        let wrongHtml = '';
        if (wrongList && wrongList.length > 0) {
            wrongHtml = `
                <div class="flex flex-wrap gap-1.5 max-w-xs">
                    ${wrongList.map(w => `
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 border border-rose-200/80 text-rose-700 text-xs" title="${escapeHtml(w.vi || '')}">
                            <b class="font-bold">${escapeHtml(w.en)}</b>${w.vi ? `<span class="text-[11px] text-rose-500">(${escapeHtml(w.vi)})</span>` : ''}
                        </span>
                    `).join('')}
                </div>
            `;
        } else if (item.score >= item.total) {
            wrongHtml = '<span class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600"><i class="fa-solid fa-check"></i>Không sai từ nào</span>';
        } else {
            wrongHtml = '<span class="text-xs text-slate-400 italic">Chưa lưu chi tiết</span>';
        }

        return `
            <tr class="hover:bg-slate-50/70 transition-colors">
                <td class="py-3.5 px-5 text-xs font-mono text-slate-500 whitespace-nowrap">${escapeHtml(timeStr)}</td>
                <td class="py-3.5 px-5">
                    <div class="font-bold text-slate-800 text-xs sm:text-sm">${escapeHtml(item.displayName || item.username)}</div>
                    <div class="text-[11px] font-mono text-slate-400">@${escapeHtml(item.username || '')}</div>
                </td>
                <td class="py-3.5 px-5 font-semibold text-slate-700">${escapeHtml(item.topicTitle || '')}</td>
                <td class="py-3.5 px-5">
                    <span class="px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 text-xs font-semibold">${escapeHtml(item.mode || 'Ôn tập')}</span>
                </td>
                <td class="py-3.5 px-5">
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold ${badgeCls}">
                        ${item.score}/${item.total} (${acc}%)
                    </span>
                </td>
                <td class="py-3.5 px-5">${wrongHtml}</td>
            </tr>
        `;
    }).join('');
};

window.confirmClearReviewHistory = function() {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền xóa lịch sử ôn tập!', 'error');
        return;
    }
    if (state.appReviewHistory.length === 0) {
        showToast('Lịch sử ôn tập hiện đang trống.', 'info');
        return;
    }
    openConfirmModal(
        'Xóa lịch sử ôn tập?',
        'Bạn có chắc chắn muốn xóa toàn bộ nhật ký ôn tập của học viên?',
        async () => {
            const toDelete = [...state.appReviewHistory];
            state.appReviewHistory = [];
            safeStorage.set(LS_KEYS.HISTORY, state.appReviewHistory);
            renderAdminHistory();
            if (state.useFirebase && state.db) {
                for (const item of toDelete) {
                    try {
                        await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'review_history', item.id));
                    } catch (e) { /* ignore */ }
                }
            }
            showToast('Đã xóa toàn bộ lịch sử ôn tập.', 'success');
        }
    );
};

window.adminToggleRole = async function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền thay đổi vai trò!', 'error');
        return;
    }
    const u = state.appUsers.find(x => x.id === userId);
    if (!u || (state.currentUser && u.id === state.currentUser.id)) return;
    const newRole = u.role === 'admin' ? 'user' : 'admin';
    const newPerms = newRole === 'admin'
        ? { accounts: true, moderation: true, content: true }
        : { accounts: false, moderation: false, content: false };
    await saveUserDoc({ ...u, role: newRole, permissions: newPerms });
    renderAdminDashboard();
    showToast(`Đã đổi vai trò của ${u.displayName} thành ${newRole === 'admin' ? 'Quản trị viên' : 'Học viên'}.`, 'success');
};

window.adminToggleLock = async function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền khóa/mở khóa tài khoản!', 'error');
        return;
    }
    const u = state.appUsers.find(x => x.id === userId);
    if (!u || (state.currentUser && u.id === state.currentUser.id)) return;
    await saveUserDoc({ ...u, locked: !u.locked });
    renderAdminDashboard();
    showToast(u.locked ? `Đã mở khóa tài khoản ${u.displayName}.` : `Đã khóa tài khoản ${u.displayName}.`, 'info');
};

window.adminDeleteUser = function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền xóa tài khoản!', 'error');
        return;
    }
    const u = state.appUsers.find(x => x.id === userId);
    if (!u || (state.currentUser && u.id === state.currentUser.id)) return;
    openConfirmModal(
        'Xóa tài khoản?',
        `Bạn có chắc chắn muốn xóa tài khoản "${u.displayName}" (${u.username}) khỏi hệ thống?`,
        async () => {
            await deleteUserDoc(userId);
            renderAdminDashboard();
            showToast('Đã xóa tài khoản.', 'success');
        }
    );
};

window.adminToggleTopicPublic = async function(topicId) {
    if (!hasPerm('moderation')) {
        showToast('Bạn không có quyền Kiểm duyệt chủ đề!', 'error');
        return;
    }
    const t = state.appTopics.find(x => x.id === topicId);
    if (!t) return;
    await saveTopicDoc({ ...t, isPublic: !t.isPublic });
    renderAdminDashboard();
    showToast(t.isPublic ? 'Đã chuyển chủ đề sang Riêng tư.' : 'Đã bật Công khai cho chủ đề.', 'success');
};

window.toggleAdminUserPassword = function(userId, btnEl) {
    if (!isAdminUser()) return;
    const spanEl = document.getElementById('admin-pwd-' + userId);
    if (!spanEl) return;
    const realPwd = spanEl.getAttribute('data-pwd') || '';
    const isHidden = spanEl.textContent === '••••••••';
    if (isHidden) {
        spanEl.textContent = realPwd || '(trống)';
        if (btnEl) btnEl.innerHTML = '<i class="fa-regular fa-eye-slash text-[11px]"></i>';
    } else {
        spanEl.textContent = '••••••••';
        if (btnEl) btnEl.innerHTML = '<i class="fa-regular fa-eye text-[11px]"></i>';
    }
};

export async function fetchClientIp() {
    const endpoints = [
        'https://api.ipify.org?format=json',
        'https://api64.ipify.org?format=json'
    ];
    for (const url of endpoints) {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3500);
            const res = await fetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            if (res.ok) {
                const data = await res.json();
                if (data && data.ip) return String(data.ip).trim();
            }
        } catch (err) {
            // Thử endpoint tiếp theo
        }
    }
    return null;
}



// ============================================================
// 12. DARK / LIGHT MODE & AUTO-PLAY CHILL FOCUS MUSIC ENGINE
// ============================================================
export function applyThemeUI(isDark) {
    document.documentElement.classList.toggle('dark', isDark);

    const lightCard = document.getElementById('theme-card-light');
    const darkCard = document.getElementById('theme-card-dark');
    const lightCheck = document.getElementById('theme-check-light');
    const darkCheck = document.getElementById('theme-check-dark');

    const activeCls = 'p-4 rounded-2xl border-2 border-brand-500 bg-brand-50 ring-2 ring-brand-500/20 text-left transition-all flex items-center justify-between gap-3 shadow-xs';
    const inactiveCls = 'p-4 rounded-2xl border-2 border-slate-200/80 hover:border-brand-300 bg-white text-left transition-all flex items-center justify-between gap-3';

    if (lightCard) lightCard.className = !isDark ? activeCls : inactiveCls;
    if (darkCard) darkCard.className = isDark ? activeCls : inactiveCls;
    if (lightCheck) lightCheck.classList.toggle('hidden', isDark);
    if (darkCheck) darkCheck.classList.toggle('hidden', !isDark);
}

export function initTheme() {
    let saved = null;
    try { saved = window.localStorage.getItem(LS_KEYS.THEME); } catch (e) {}
    const isDark = saved === 'dark';
    applyThemeUI(isDark);
}

window.setTheme = function(mode) {
    const isDark = mode === 'dark';
    try { window.localStorage.setItem(LS_KEYS.THEME, isDark ? 'dark' : 'light'); } catch (e) {}
    applyThemeUI(isDark);
};

window.toggleTheme = function() {
    const nextDark = !document.documentElement.classList.contains('dark');
    setTheme(nextDark ? 'dark' : 'light');
};

// ---- Generative Chill Focus Music Engine (Auto-play gentle volume, 100% Web Audio API) ----
const CHILL_GAIN_SCALE = 0.34; // Calibrated so 30% = comfortable gentle study background
const chillMusic = {
    ctx: null,
    masterGain: null,
    duckGain: null,
    warmFilter: null,
    delayNode: null,
    delayFeedback: null,
    enabled: true,         // Auto-play ON by default
    isPlaying: false,
    awaitingGesture: false,
    volume: 30,            // Default 30%: tiếng vừa nghe, êm dịu
    track: 'lofi',         // 'lofi' | 'rain' | 'focus'
    timerId: null,
    stepIndex: 0,
    ambientNodes: [],
    duckTimer: null,
    gestureHandler: null
};

const CHILL_TRACK_LABELS = {
    lofi: 'Lo-Fi Piano Ấm Áp',
    rain: 'Mưa Nhẹ & Đệm Êm',
    focus: 'Sóng Tập Trung Sâu'
};

export function loadMusicPrefs() {
    const prefs = safeStorage.get(LS_KEYS.MUSIC);
    if (prefs && typeof prefs === 'object') {
        if (typeof prefs.enabled === 'boolean') {
            chillMusic.enabled = prefs.enabled;
        }
        if (typeof prefs.volume === 'number' && prefs.volume >= 0 && prefs.volume <= 100) {
            chillMusic.volume = prefs.volume;
        }
        if (prefs.track && CHILL_TRACK_LABELS[prefs.track]) {
            chillMusic.track = prefs.track;
        }
    }
    const slider = document.getElementById('music-volume-slider');
    if (slider) slider.value = chillMusic.volume;
    updateMusicUI();
}

export function saveMusicPrefs() {
    safeStorage.set(LS_KEYS.MUSIC, {
        enabled: chillMusic.enabled,
        volume: chillMusic.volume,
        track: chillMusic.track
    });
}

export function ensureAudioContext() {
    if (!chillMusic.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        const ctx = new AudioCtx();
        const warmFilter = ctx.createBiquadFilter();
        warmFilter.type = 'lowpass';
        warmFilter.frequency.value = 1550;
        warmFilter.Q.value = 0.55;

        const delayNode = ctx.createDelay(1.0);
        delayNode.delayTime.value = 0.38;
        const delayFeedback = ctx.createGain();
        delayFeedback.gain.value = 0.26;
        const delayFilter = ctx.createBiquadFilter();
        delayFilter.type = 'lowpass';
        delayFilter.frequency.value = 980;
        const delayWet = ctx.createGain();
        delayWet.gain.value = 0.30;

        const duckGain = ctx.createGain();
        duckGain.gain.value = 1.0;

        const masterGain = ctx.createGain();
        masterGain.gain.value = (chillMusic.volume / 100) * CHILL_GAIN_SCALE;

        warmFilter.connect(duckGain);
        warmFilter.connect(delayNode);
        delayNode.connect(delayFilter);
        delayFilter.connect(delayFeedback);
        delayFeedback.connect(delayNode);
        delayFilter.connect(delayWet);
        delayWet.connect(duckGain);

        duckGain.connect(masterGain);
        masterGain.connect(ctx.destination);

        chillMusic.ctx = ctx;
        chillMusic.warmFilter = warmFilter;
        chillMusic.delayNode = delayNode;
        chillMusic.delayFeedback = delayFeedback;
        chillMusic.duckGain = duckGain;
        chillMusic.masterGain = masterGain;
    }
    return chillMusic.ctx;
}

export function createNoiseBuffer(ctx, durationSec = 4, type = 'pink') {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * durationSec;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        if (type === 'brown') {
            lastOut = (lastOut + 0.02 * white) / 1.02;
            data[i] = lastOut * 2.0;
        } else {
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
            b6 = white * 0.115926;
        }
    }
    return buffer;
}

export function playWarmNote(freq, startTime, duration, peakGain = 0.10, wave = 'triangle') {
    const ctx = chillMusic.ctx;
    if (!ctx || !chillMusic.warmFilter) return;

    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, startTime);
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(freq, startTime);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.65;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.06);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain * 0.42), startTime + duration * 0.48);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    subOsc.connect(subGain);
    subGain.connect(env);
    env.connect(chillMusic.warmFilter);

    osc.start(startTime);
    subOsc.start(startTime);
    osc.stop(startTime + duration + 0.08);
    subOsc.stop(startTime + duration + 0.08);
}

export function playSoftPadChord(freqs, startTime, duration, peakGain = 0.042) {
    const ctx = chillMusic.ctx;
    if (!ctx || !chillMusic.warmFilter) return;

    freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, startTime);
        osc.detune.setValueAtTime((i % 2 === 0 ? -4 : 4), startTime);

        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(peakGain, startTime + duration * 0.35);
        env.gain.linearRampToValueAtTime(peakGain * 0.85, startTime + duration * 0.65);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(env);
        env.connect(chillMusic.warmFilter);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.1);
    });
}

export function stopAmbientLayers() {
    if (chillMusic.timerId) {
        clearInterval(chillMusic.timerId);
        chillMusic.timerId = null;
    }
    chillMusic.ambientNodes.forEach(node => {
        try {
            if (node.stop) node.stop();
            if (node.disconnect) node.disconnect();
        } catch (e) {}
    });
    chillMusic.ambientNodes = [];
}

export function removeAutoStartGestureListener() {
    if (chillMusic.gestureHandler) {
        document.removeEventListener('pointerdown', chillMusic.gestureHandler, true);
        document.removeEventListener('touchstart', chillMusic.gestureHandler, true);
        document.removeEventListener('click', chillMusic.gestureHandler, true);
        document.removeEventListener('keydown', chillMusic.gestureHandler, true);
        chillMusic.gestureHandler = null;
    }
    chillMusic.awaitingGesture = false;
}

export function startAmbientNoiseLayer(mode) {
    const ctx = chillMusic.ctx;
    if (!ctx) return;

    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 5, mode === 'rain' ? 'pink' : 'brown');
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (mode === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 650;
        filter.Q.value = 0.45;
        gain.gain.value = 0.22;
    } else {
        filter.type = 'lowpass';
        filter.frequency.value = 380;
        gain.gain.value = 0.04;
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(chillMusic.duckGain);
    src.start();

    chillMusic.ambientNodes.push(src, filter, gain);
}

export function startTrackLoop() {
    stopAmbientLayers();
    const ctx = ensureAudioContext();
    if (!ctx) {
        chillMusic.isPlaying = false;
        updateMusicUI();
        return;
    }

    chillMusic.stepIndex = 0;

    if (chillMusic.track === 'lofi') {
        const chords = [
            [174.61, 220.00, 261.63, 329.63], // Fmaj7
            [164.81, 196.00, 246.94, 293.66], // Em7
            [146.83, 220.00, 261.63, 329.63], // Dm9
            [130.81, 196.00, 246.94, 329.63], // Cmaj7
            [110.00, 196.00, 246.94, 261.63], // Am9
            [174.61, 220.00, 261.63, 329.63], // Fmaj7
            [196.00, 246.94, 293.66, 329.63], // G6
            [130.81, 196.00, 246.94, 293.66]  // Cmaj9
        ];
        const topMelody = [523.25, 587.33, 659.25, 493.88, 440.00, 523.25, 392.00, 659.25];
        startAmbientNoiseLayer('lofi');

        const triggerBar = () => {
            if (!chillMusic.isPlaying || !chillMusic.ctx || chillMusic.ctx.state !== 'running') return;
            const now = chillMusic.ctx.currentTime + 0.05;
            const chord = chords[chillMusic.stepIndex % chords.length];
            chord.forEach((f, idx) => {
                playWarmNote(f, now + idx * 0.06, 3.2, idx === 0 ? 0.10 : 0.07, 'triangle');
            });
            const mel = topMelody[chillMusic.stepIndex % topMelody.length];
            playWarmNote(mel, now + 1.6, 1.8, 0.044, 'sine');
            if (chillMusic.stepIndex % 2 === 1) {
                playWarmNote(mel * 0.75, now + 2.4, 1.25, 0.032, 'sine');
            }
            chillMusic.stepIndex++;
        };

        triggerBar();
        chillMusic.timerId = setInterval(triggerBar, 3400);

    } else if (chillMusic.track === 'rain') {
        const padChords = [
            [130.81, 196.00, 246.94, 329.63],
            [110.00, 164.81, 246.94, 293.66],
            [174.61, 220.00, 261.63, 329.63],
            [146.83, 220.00, 261.63, 392.00]
        ];
        startAmbientNoiseLayer('rain');

        const triggerPad = () => {
            if (!chillMusic.isPlaying || !chillMusic.ctx || chillMusic.ctx.state !== 'running') return;
            const now = chillMusic.ctx.currentTime + 0.05;
            const chord = padChords[chillMusic.stepIndex % padChords.length];
            playSoftPadChord(chord, now, 6.8, 0.04);
            chillMusic.stepIndex++;
        };

        triggerPad();
        chillMusic.timerId = setInterval(triggerPad, 6200);

    } else {
        const scale = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
        const droneChords = [
            [130.81, 196.00, 293.66],
            [110.00, 164.81, 261.63],
            [174.61, 261.63, 329.63],
            [146.83, 220.00, 329.63]
        ];

        const triggerFocus = () => {
            if (!chillMusic.isPlaying || !chillMusic.ctx || chillMusic.ctx.state !== 'running') return;
            const now = chillMusic.ctx.currentTime + 0.05;
            if (chillMusic.stepIndex % 2 === 0) {
                const drone = droneChords[(chillMusic.stepIndex / 2) % droneChords.length];
                playSoftPadChord(drone, now, 6.2, 0.042);
            }
            const note = scale[(chillMusic.stepIndex * 3 + 1) % scale.length];
            playWarmNote(note, now + 0.4, 2.8, 0.045, 'sine');
            chillMusic.stepIndex++;
        };

        triggerFocus();
        chillMusic.timerId = setInterval(triggerFocus, 3000);
    }
}

export function beginPlaybackNow(fromGesture = false) {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const activate = () => {
        if (!chillMusic.enabled) return;
        removeAutoStartGestureListener();
        if (chillMusic.isPlaying) {
            updateMusicUI();
            return;
        }
        chillMusic.isPlaying = true;
        if (chillMusic.masterGain) {
            const targetGain = (chillMusic.volume / 100) * CHILL_GAIN_SCALE;
            chillMusic.masterGain.gain.cancelScheduledValues(ctx.currentTime);
            chillMusic.masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
            chillMusic.masterGain.gain.setTargetAtTime(Math.max(0.0001, targetGain), ctx.currentTime, 0.35);
        }
        startTrackLoop();
        updateMusicUI();
    };

    if (ctx.state === 'running') {
        activate();
        return;
    }

    // Arm gesture fallback right away because Chrome/Safari keep ctx.resume() pending until first tap/click
    if (!fromGesture) {
        armAutoStartOnFirstGesture();
    }

    try {
        const resumePromise = ctx.resume();
        if (resumePromise && typeof resumePromise.then === 'function') {
            resumePromise.then(() => {
                if (ctx.state === 'running') {
                    activate();
                } else {
                    armAutoStartOnFirstGesture();
                }
            }).catch(() => {
                armAutoStartOnFirstGesture();
            });
        }
    } catch (e) {
        armAutoStartOnFirstGesture();
    }
}

export function armAutoStartOnFirstGesture() {
    if (!chillMusic.enabled || chillMusic.isPlaying || chillMusic.gestureHandler) return;
    chillMusic.awaitingGesture = true;
    chillMusic.gestureHandler = () => {
        if (!chillMusic.enabled || chillMusic.isPlaying) {
            removeAutoStartGestureListener();
            return;
        }
        beginPlaybackNow(true);
    };
    document.addEventListener('pointerdown', chillMusic.gestureHandler, { capture: true, passive: true });
    document.addEventListener('touchstart', chillMusic.gestureHandler, { capture: true, passive: true });
    document.addEventListener('click', chillMusic.gestureHandler, { capture: true, passive: true });
    document.addEventListener('keydown', chillMusic.gestureHandler, { capture: true, passive: true });
    updateMusicUI();
}

export function autoStartChillMusicIfEnabled() {
    if (!chillMusic.enabled || chillMusic.isPlaying) {
        updateMusicUI();
        return;
    }
    beginPlaybackNow(false);
}

export function stopChillMusicRuntime() {
    removeAutoStartGestureListener();
    chillMusic.isPlaying = false;
    stopAmbientLayers();
    if (chillMusic.masterGain && chillMusic.ctx) {
        chillMusic.masterGain.gain.setTargetAtTime(0.0001, chillMusic.ctx.currentTime, 0.08);
    }
    updateMusicUI();
}

export function duckChillMusic(durationMs = 1800) {
    if (!chillMusic.isPlaying || !chillMusic.ctx || !chillMusic.duckGain) return;
    const now = chillMusic.ctx.currentTime;
    chillMusic.duckGain.gain.cancelScheduledValues(now);
    chillMusic.duckGain.gain.setTargetAtTime(0.22, now, 0.08);
    clearTimeout(chillMusic.duckTimer);
    chillMusic.duckTimer = setTimeout(() => {
        if (!chillMusic.ctx || !chillMusic.duckGain) return;
        chillMusic.duckGain.gain.setTargetAtTime(1.0, chillMusic.ctx.currentTime, 0.25);
    }, durationMs);
}

window.toggleChillMusic = function() {
    if (chillMusic.enabled && (chillMusic.isPlaying || chillMusic.awaitingGesture)) {
        chillMusic.enabled = false;
        saveMusicPrefs();
        stopChillMusicRuntime();
    } else {
        chillMusic.enabled = true;
        saveMusicPrefs();
        beginPlaybackNow(true);
    }
};

window.setChillVolume = function(val) {
    const num = Math.max(0, Math.min(100, Number(val) || 0));
    chillMusic.volume = num;
    if (chillMusic.masterGain && chillMusic.ctx && chillMusic.isPlaying) {
        chillMusic.masterGain.gain.setTargetAtTime((num / 100) * CHILL_GAIN_SCALE, chillMusic.ctx.currentTime, 0.05);
    }
    saveMusicPrefs();
    updateMusicUI();
};

window.selectChillTrack = function(trackKey) {
    if (!CHILL_TRACK_LABELS[trackKey]) return;
    chillMusic.track = trackKey;
    saveMusicPrefs();
    if (chillMusic.isPlaying) {
        startTrackLoop();
    } else if (chillMusic.enabled) {
        beginPlaybackNow(true);
    }
    updateMusicUI();
};

export function updateMusicUI() {
    const playing = chillMusic.isPlaying;
    const awaiting = chillMusic.enabled && chillMusic.awaitingGesture && !playing;
    const vol = chillMusic.volume;

    const eq = document.getElementById('music-eq-bars');
    const noteIcon = document.getElementById('music-note-icon');
    const statusEl = document.getElementById('profile-music-status');
    const switchBtn = document.getElementById('btn-music-switch');
    const switchIcon = document.getElementById('music-switch-icon');
    const switchText = document.getElementById('music-switch-text');
    const volValue = document.getElementById('music-vol-value');
    const volIcon = document.getElementById('music-vol-icon');
    const slider = document.getElementById('music-volume-slider');

    if (eq) {
        eq.classList.toggle('hidden', !playing);
        eq.classList.toggle('is-playing', playing);
    }
    if (noteIcon) noteIcon.classList.toggle('hidden', playing);

    if (statusEl) {
        if (playing) {
            statusEl.textContent = `Đang phát: ${CHILL_TRACK_LABELS[chillMusic.track]} (${vol}%)`;
        } else if (awaiting) {
            statusEl.textContent = `Tự động bật (${CHILL_TRACK_LABELS[chillMusic.track]}) — chạm bất kỳ đâu để phát`;
        } else {
            statusEl.textContent = 'Đang tắt — bấm Bật nhạc để nghe lại';
        }
    }

    const isOn = playing || awaiting;
    if (switchBtn) {
        switchBtn.className = isOn
            ? 'px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-2'
            : 'px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-2';
    }
    if (switchIcon) {
        switchIcon.className = isOn ? 'fa-solid fa-pause text-xs' : 'fa-solid fa-play text-xs';
    }
    if (switchText) {
        switchText.textContent = isOn ? 'Tắt nhạc' : 'Bật nhạc';
    }
    if (volValue) volValue.textContent = `${vol}%`;
    if (slider && Number(slider.value) !== vol) slider.value = vol;
    if (volIcon) {
        volIcon.className = vol === 0
            ? 'fa-solid fa-volume-xmark text-rose-500'
            : (vol < 50 ? 'fa-solid fa-volume-low text-brand-600' : 'fa-solid fa-volume-high text-brand-600');
    }

    document.querySelectorAll('.chill-track-btn').forEach(btn => {
        const isSelected = btn.getAttribute('data-track') === chillMusic.track;
        btn.className = isSelected
            ? 'chill-track-btn p-3.5 rounded-2xl border-2 border-brand-500 bg-brand-50 text-brand-700 text-left transition-all flex flex-col justify-between gap-2 shadow-xs'
            : 'chill-track-btn p-3.5 rounded-2xl border-2 border-slate-200/80 hover:border-brand-300 hover:bg-slate-50 text-slate-700 text-left transition-all flex flex-col justify-between gap-2';
        const check = btn.querySelector('.track-check');
        if (check) check.classList.toggle('hidden', !isSelected);
    });
}




// ---------------- REDESIGNED LEADERBOARD ENGINE (PODIUM + YOUR RANK + FILTERS) ----------------
state.lbModalState = {
    scope: 'topic',    // 'topic' | 'global'
    topicId: null,
    modeFilter: 'all', // 'all' | 'matching' | 'fill' | 'fill-meaning'
    period: 'all'      // 'all' | 'week' | 'today'
};

export function inferReviewModeKey(modeStr) {
    const s = String(modeStr || '').toLowerCase();
    if (s.includes('chọn nghĩa') || s.includes('matching')) return 'matching';
    if (s.includes('điền nghĩa') || s.includes('fill-meaning')) return 'fill-meaning';
    if (s.includes('điền từ') || s.includes('fill')) return 'fill';
    if (s.includes('luyện gõ') || s.includes('typing')) return 'typing';
    if (s.includes('flashcard')) return 'flashcard';
    return 'other';
}

export function getReviewModeShortLabel(modeKey, rawMode = '') {
    if (modeKey === 'matching') return 'Chọn nghĩa';
    if (modeKey === 'fill') return 'Điền từ';
    if (modeKey === 'fill-meaning') return 'Điền nghĩa';
    if (modeKey === 'typing') return 'Luyện gõ';
    return rawMode || 'Ôn tập';
}

export function getReviewModeBadgeStyle(modeKey) {
    if (modeKey === 'matching') return 'bg-violet-50 text-violet-700 border-violet-200/80';
    if (modeKey === 'fill') return 'bg-amber-50 text-amber-700 border-amber-200/80';
    if (modeKey === 'fill-meaning') return 'bg-brand-50 text-brand-700 border-brand-200/80';
    if (modeKey === 'typing') return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
    return 'bg-slate-100 text-slate-600 border-slate-200';
}

export function matchesPeriodFilter(isoDateStr, period = 'all') {
    if (!period || period === 'all') return true;
    const d = new Date(isoDateStr || 0);
    if (isNaN(d.getTime())) return false;
    const now = new Date();
    if (period === 'today') {
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    }
    if (period === 'week') {
        return (now.getTime() - d.getTime()) <= 7 * 24 * 60 * 60 * 1000;
    }
    return true;
}

export function getNormalizedHistoryRecord(item) {
    const modeKey = item.modeKey || inferReviewModeKey(item.mode);
    const total = Number(item.total) || 0;
    const score = Number(item.score) || 0;
    const accuracy = typeof item.accuracy === 'number' ? item.accuracy : (total > 0 ? Math.round((score / total) * 100) : 0);
    const durationSec = typeof item.durationSec === 'number' ? item.durationSec : 0;
    const points = typeof item.points === 'number' ? item.points : computeReviewPoints(score, total, durationSec);
    return { ...item, modeKey, score, total, accuracy, durationSec, points };
}

export function isBetterLeaderboardEntry(a, b) {
    if (a.points !== b.points) return a.points > b.points;
    if (a.accuracy !== b.accuracy) return a.accuracy > b.accuracy;
    const da = a.durationSec > 0 ? a.durationSec : 999999;
    const durB = b.durationSec > 0 ? b.durationSec : 999999;
    return da < durB;
}

export function computeTopicLeaderboard(topicId, modeFilter = 'all', period = 'all') {
    const eligible = state.appReviewHistory
        .map(getNormalizedHistoryRecord)
        .filter(item => {
            if (item.topicId !== topicId) return false;
            if (item.modeKey === 'flashcard' || item.modeKey === 'other') return false;
            if (item.isFullRun === false) return false;
            if (modeFilter !== 'all' && item.modeKey !== modeFilter) return false;
            if (!matchesPeriodFilter(item.completedAt, period)) return false;
            return item.total > 0;
        });

    const bestByUser = new Map();
    eligible.forEach(rec => {
        const prev = bestByUser.get(rec.userId);
        if (!prev || isBetterLeaderboardEntry(rec, prev)) {
            bestByUser.set(rec.userId, rec);
        }
    });

    return Array.from(bestByUser.values()).sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
        const da = a.durationSec > 0 ? a.durationSec : 999999;
        const durB = b.durationSec > 0 ? b.durationSec : 999999;
        if (da !== durB) return da - durB;
        return new Date(a.completedAt || 0) - new Date(b.completedAt || 0);
    });
}

export function computeGlobalLeaderboard(modeFilter = 'all', period = 'all') {
    const eligible = state.appReviewHistory
        .map(getNormalizedHistoryRecord)
        .filter(item => {
            if (item.modeKey === 'flashcard' || item.modeKey === 'other') return false;
            if (item.isFullRun === false) return false;
            if (modeFilter !== 'all' && item.modeKey !== modeFilter) return false;
            if (!matchesPeriodFilter(item.completedAt, period)) return false;
            return item.total > 0;
        });

    const byUser = new Map();
    eligible.forEach(rec => {
        let agg = byUser.get(rec.userId);
        if (!agg) {
            agg = {
                userId: rec.userId,
                username: rec.username,
                displayName: rec.displayName,
                sessions: 0,
                accSum: 0,
                bestPerTopicMode: new Map()
            };
            byUser.set(rec.userId, agg);
        }
        agg.sessions++;
        agg.accSum += rec.accuracy;
        const tmKey = `${rec.topicId}_${rec.modeKey}`;
        const prevBest = agg.bestPerTopicMode.get(tmKey) || 0;
        if (rec.points > prevBest) {
            agg.bestPerTopicMode.set(tmKey, rec.points);
        }
    });

    return Array.from(byUser.values()).map(agg => {
        let sumBest = 0;
        agg.bestPerTopicMode.forEach(v => { sumBest += v; });
        return {
            userId: agg.userId,
            username: agg.username,
            displayName: agg.displayName,
            points: sumBest,
            sessions: agg.sessions,
            accuracy: agg.sessions > 0 ? Math.round(agg.accSum / agg.sessions) : 0,
            avgAcc: agg.sessions > 0 ? Math.round(agg.accSum / agg.sessions) : 0
        };
    }).sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.avgAcc !== a.avgAcc) return b.avgAcc - a.avgAcc;
        return b.sessions - a.sessions;
    });
}

export function renderLbUserAvatar(userId, fallbackName, sizeCls = 'w-9 h-9 text-xs', ringCls = '') {
    const u = state.appUsers.find(x => x.id === userId);
    const name = u?.displayName || fallbackName || 'Học viên';
    const initial = name.charAt(0).toUpperCase();
    if (u?.avatarUrl && (u.avatarUrl.startsWith('data:image/') || u.avatarUrl.startsWith('https://'))) {
        return `<img src="${escapeHtml(u.avatarUrl)}" alt="Avatar" class="${sizeCls} rounded-full object-cover shrink-0 ${ringCls}">`;
    }
    return `<div class="${sizeCls} rounded-full bg-gradient-to-br from-brand-500 to-indigo-600 text-white font-extrabold flex items-center justify-center shrink-0 ${ringCls}">${escapeHtml(initial)}</div>`;
}

export function renderRankBadgeHtml(rank) {
    if (rank === 1) return `<span class="w-8 h-8 rounded-xl border lb-rank-1 font-black text-xs inline-flex items-center justify-center shrink-0 shadow-xs" title="Hạng 1"><i class="fa-solid fa-crown text-xs"></i></span>`;
    if (rank === 2) return `<span class="w-8 h-8 rounded-xl border lb-rank-2 font-black text-xs inline-flex items-center justify-center shrink-0">2</span>`;
    if (rank === 3) return `<span class="w-8 h-8 rounded-xl border lb-rank-3 font-black text-xs inline-flex items-center justify-center shrink-0">3</span>`;
    return `<span class="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 font-bold text-xs inline-flex items-center justify-center shrink-0">#${rank}</span>`;
}

export function getAccBarColor(acc) {
    if (acc >= 85) return 'bg-emerald-500';
    if (acc >= 60) return 'bg-amber-500';
    return 'bg-rose-500';
}

export function renderLeaderboardRowsHtml(ranked, isGlobal = false, limit = 15, compact = false, lbCtx = null) {
    const delCtx = lbCtx || {
        scope: isGlobal ? 'global' : 'topic',
        topicId: isGlobal ? '' : (currentTopicId || ''),
        modeFilter: 'all',
        period: 'all'
    };
    if (!ranked || ranked.length === 0) {
        return `
            <div class="py-10 px-5 rounded-3xl bg-slate-50 border border-dashed border-slate-200 text-center">
                <div class="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200/70 text-amber-500 flex items-center justify-center text-2xl mx-auto mb-3">
                    <i class="fa-solid fa-trophy"></i>
                </div>
                <p class="text-sm sm:text-base font-extrabold text-slate-800">Bảng xếp hạng đang chờ người đầu tiên!</p>
                <p class="text-xs text-slate-500 mt-1 max-w-sm mx-auto">Hoàn thành một lượt ôn tập đủ bộ từ để ghi tên lên vị trí <b>Top 1</b> và nhận vương miện vinh danh.</p>
            </div>
        `;
    }

    const topSlice = ranked.slice(0, limit);
    const myRankIdx = state.currentUser ? ranked.findIndex(r => r.userId === state.currentUser.id) : -1;

    // 1. Thẻ vị trí hiện tại của chính bạn (Your Rank Card)
    let myCardHtml = '';
    if (state.currentUser && myRankIdx >= 0) {
        const me = ranked[myRankIdx];
        const myRank = myRankIdx + 1;
        let gapMsg = '';
        if (myRank === 1) {
            gapMsg = '<span class="text-amber-600 font-bold"><i class="fa-solid fa-crown mr-1"></i>Bạn đang giữ ngôi Top 1!</span>';
        } else {
            const above = ranked[myRankIdx - 1];
            const aboveUser = state.appUsers.find(x => x.id === above.userId);
            const aboveName = aboveUser?.displayName || above.displayName || 'Top ' + (myRank - 1);
            const diff = Math.max(1, above.points - me.points + 1);
            gapMsg = `Cần thêm <b class="text-brand-600">+${diff.toLocaleString('vi-VN')} đ</b> để vượt <b>${escapeHtml(aboveName)}</b> (#${myRank - 1})`;
        }

        myCardHtml = `
            <div class="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-brand-50 via-white to-indigo-50/70 border border-brand-200/90 flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                    ${renderRankBadgeHtml(myRank)}
                    <div class="min-w-0">
                        <div class="text-xs sm:text-sm font-extrabold text-slate-900">
                            Thứ hạng của bạn: <span class="text-brand-600">#${myRank}</span> <span class="text-slate-400 font-semibold">/ ${ranked.length}</span>
                        </div>
                        <div class="text-[11px] text-slate-600 mt-0.5">${gapMsg}</div>
                    </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    <span class="px-3 py-1 rounded-xl bg-amber-100/90 text-amber-800 font-black font-mono text-xs sm:text-sm">
                        ${me.points.toLocaleString('vi-VN')} đ
                    </span>
                </div>
            </div>
        `;
    }

    // 2. Bục vinh danh Top 3 dạng bậc thang (Podium)
    let podiumHtml = '';
    if (!compact && topSlice.length >= 2) {
        const slots = topSlice.length >= 3
            ? [{ idx: 1, rank: 2, pedH: 'h-12', avSize: 'w-12 h-12 text-sm', ring: 'ring-2 ring-slate-400' },
               { idx: 0, rank: 1, pedH: 'h-16', avSize: 'w-14 h-14 text-base', ring: 'ring-4 ring-amber-400' },
               { idx: 2, rank: 3, pedH: 'h-9',  avSize: 'w-11 h-11 text-sm', ring: 'ring-2 ring-orange-400' }]
            : [{ idx: 0, rank: 1, pedH: 'h-14', avSize: 'w-14 h-14 text-base', ring: 'ring-4 ring-amber-400' },
               { idx: 1, rank: 2, pedH: 'h-10', avSize: 'w-12 h-12 text-sm', ring: 'ring-2 ring-slate-400' }];

        podiumHtml = `
            <div class="grid ${topSlice.length >= 3 ? 'grid-cols-3' : 'grid-cols-2 max-w-md mx-auto'} gap-2.5 sm:gap-3 items-end pt-3">
                ${slots.map(s => {
                    const row = topSlice[s.idx];
                    const u = state.appUsers.find(x => x.id === row.userId);
                    const name = u?.displayName || row.displayName || row.username || 'Học viên';
                    const isMe = state.currentUser && row.userId === state.currentUser.id;
                    return `
                        <div class="lb-podium-card lb-podium-${s.rank} overflow-hidden flex flex-col items-center text-center">
                            ${renderAdminDeleteRankBtn(row.userId, name, delCtx, true)}
                            <div class="px-2.5 pt-3.5 pb-2.5 w-full flex flex-col items-center">
                                ${s.rank === 1 ? '<div class="text-amber-500 text-base mb-1 animate-bounce"><i class="fa-solid fa-crown"></i></div>' : '<div class="h-3"></div>'}
                                <div class="relative mb-2">
                                    ${renderLbUserAvatar(row.userId, name, s.avSize, s.ring)}
                                    <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center border border-white shadow-xs lb-podium-pedestal-${s.rank}">${s.rank}</span>
                                </div>
                                <button type="button" onclick="closeModal('leaderboard-modal'); openAuthorProfile('${escapeJs(row.userId)}', '${escapeJs(name)}')" class="text-xs sm:text-sm font-extrabold text-slate-900 hover:text-brand-600 hover:underline truncate max-w-full">
                                    ${escapeHtml(name)}
                                </button>
                                ${isMe ? '<span class="mt-0.5 px-1.5 py-0.5 rounded bg-brand-600 text-white text-[9px] font-bold">Bạn</span>' : ''}
                                <div class="mt-1.5 text-[11px] font-semibold text-slate-600">
                                    ${isGlobal ? `${row.avgAcc}% · ${row.sessions} lượt` : `${row.accuracy}% · ${formatDurationShort(row.durationSec)}`}
                                </div>
                            </div>
                            <div class="w-full ${s.pedH} lb-podium-pedestal-${s.rank} flex flex-col items-center justify-center px-2">
                                <div class="text-xs sm:text-sm font-black font-mono leading-tight">${row.points.toLocaleString('vi-VN')} đ</div>
                                <div class="text-[10px] opacity-90 font-bold uppercase tracking-wider">Hạng ${s.rank}</div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    // 3. Bảng danh sách chi tiết từng học viên
    const tableRowsHtml = topSlice.map((row, idx) => {
        const rank = idx + 1;
        const isMe = state.currentUser && row.userId === state.currentUser.id;
        const u = state.appUsers.find(x => x.id === row.userId);
        const name = u?.displayName || row.displayName || row.username || 'Học viên';
        const acc = isGlobal ? row.avgAcc : row.accuracy;
        const barColor = getAccBarColor(acc);

        return `
            <div class="px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-3 transition-all ${isMe ? 'bg-brand-50/85 border-brand-300 shadow-xs' : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/60'}">
                <div class="flex items-center gap-3 min-w-0 flex-1">
                    ${renderRankBadgeHtml(rank)}
                    ${renderLbUserAvatar(row.userId, name, 'w-9 h-9 text-xs')}
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <button type="button" onclick="closeModal('leaderboard-modal'); openAuthorProfile('${escapeJs(row.userId)}', '${escapeJs(name)}')" class="text-xs sm:text-sm font-extrabold text-slate-900 hover:text-brand-600 hover:underline truncate max-w-[160px] sm:max-w-[220px]">
                                ${escapeHtml(name)}
                            </button>
                            ${isMe ? '<span class="px-1.5 py-0.5 rounded-md bg-brand-600 text-white text-[10px] font-bold shrink-0">Bạn</span>' : ''}
                            ${!isGlobal ? `<span class="px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${getReviewModeBadgeStyle(row.modeKey)}">${escapeHtml(getReviewModeShortLabel(row.modeKey, row.mode))}</span>` : ''}
                        </div>
                        <div class="mt-1 flex items-center gap-2.5 text-[11px] text-slate-500">
                            <div class="flex items-center gap-1.5">
                                <div class="w-14 h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                                    <div class="h-full ${barColor} rounded-full" style="width: ${Math.min(100, Math.max(0, acc))}%"></div>
                                </div>
                                <span class="font-bold text-slate-700">${acc}%</span>
                            </div>
                            ${isGlobal
                                ? `<span>·</span><span><i class="fa-solid fa-fire text-amber-500 mr-0.5"></i>${row.sessions} lượt ôn</span>`
                                : `<span>·</span><span>${row.score}/${row.total} câu</span><span>·</span><span class="font-mono"><i class="fa-regular fa-clock mr-0.5"></i>${formatDurationShort(row.durationSec)}</span>`}
                        </div>
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <div class="px-2.5 py-1 rounded-xl ${rank === 1 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-800'} text-xs sm:text-sm font-black font-mono">
                        ${row.points.toLocaleString('vi-VN')} đ
                    </div>
                    ${renderAdminDeleteRankBtn(row.userId, name, delCtx, false)}
                </div>
            </div>
        `;
    }).join('');

    return `
        <div class="space-y-4">
            ${myCardHtml}
            ${podiumHtml}
            <div class="space-y-2">
                ${tableRowsHtml}
            </div>
        </div>
    `;
}

export function renderInlineTopicLeaderboard(containerId, topicId, modeKey = 'all', latestEntry = null) {
    const box = document.getElementById(containerId);
    if (!box || !topicId) return;

    const ranked = computeTopicLeaderboard(topicId, modeKey, 'all');
    const noteBadge = (latestEntry && latestEntry.isFullRun === false)
        ? `<span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 text-[11px] font-semibold">Lượt ôn từ sai không ghi đè kỷ lục</span>`
        : '';

    box.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div class="flex items-center gap-2 flex-wrap">
                <span class="w-7 h-7 rounded-lg bg-amber-100 text-amber-600 inline-flex items-center justify-center text-xs"><i class="fa-solid fa-ranking-star"></i></span>
                <h4 class="text-sm font-extrabold text-slate-900">Bảng Xếp Hạng · ${escapeHtml(getReviewModeShortLabel(modeKey))}</h4>
                ${noteBadge}
            </div>
            <button type="button" onclick="openLeaderboardModal('topic', '${escapeJs(topicId)}', '${escapeJs(modeKey)}')" class="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200/80 text-xs font-bold transition-all">
                Mở BXH đầy đủ <i class="fa-solid fa-arrow-up-right-from-square text-[10px] ml-1"></i>
            </button>
        </div>
        ${renderLeaderboardRowsHtml(ranked, false, 5, false, { scope: 'topic', topicId, modeFilter: modeKey, period: 'all' })}
    `;
}

window.openFillLeaderboard = function() {
    const mk = state.fwState.mode === 'en-to-vi' ? 'fill-meaning' : 'fill';
    openLeaderboardModal('topic', currentTopicId, mk);
};

window.openLeaderboardModal = function(scope = 'global', topicId = null, modeFilter = 'all') {
    const resolvedTopicId = topicId || currentTopicId || null;
    state.lbModalState = {
        scope: (scope === 'topic' && resolvedTopicId) ? 'topic' : 'global',
        topicId: resolvedTopicId,
        modeFilter: modeFilter || 'all',
        period: state.lbModalState.period || 'all'
    };
    const modal = document.getElementById('leaderboard-modal');
    if (modal) modal.classList.remove('hidden');
    renderLeaderboardModalBody();
};

window.switchLeaderboardScope = function(scope) {
    if (scope === 'topic' && !state.lbModalState.topicId) {
        showToast('Hãy mở một chủ đề trước để xem bảng xếp hạng riêng của chủ đề đó!', 'info');
        return;
    }
    state.lbModalState.scope = scope;
    renderLeaderboardModalBody();
};

window.setLeaderboardModeFilter = function(modeKey) {
    state.lbModalState.modeFilter = modeKey || 'all';
    renderLeaderboardModalBody();
};

window.setLeaderboardPeriodFilter = function(period) {
    state.lbModalState.period = period || 'all';
    renderLeaderboardModalBody();
};

export function renderLeaderboardModalBody() {
    const body = document.getElementById('lb-modal-body');
    const titleEl = document.getElementById('lb-modal-title');
    const subEl = document.getElementById('lb-modal-subtitle');
    const totalEl = document.getElementById('lb-total-players');
    const btnTopic = document.getElementById('lb-scope-topic');
    const btnGlobal = document.getElementById('lb-scope-global');
    if (!body) return;

    const hasTopic = Boolean(state.lbModalState.topicId);
    if (btnTopic) {
        btnTopic.className = (state.lbModalState.scope === 'topic'
            ? 'px-3.5 py-1.5 rounded-lg transition-all bg-white text-slate-900 shadow-sm'
            : 'px-3.5 py-1.5 rounded-lg transition-all text-blue-100 hover:bg-white/10') + (hasTopic ? '' : ' hidden');
    }
    if (btnGlobal) {
        btnGlobal.className = state.lbModalState.scope === 'global'
            ? 'px-3.5 py-1.5 rounded-lg transition-all bg-white text-slate-900 shadow-sm'
            : 'px-3.5 py-1.5 rounded-lg transition-all text-blue-100 hover:bg-white/10';
    }

    document.querySelectorAll('.lb-period-btn').forEach(btn => {
        const isAct = btn.getAttribute('data-lbperiod') === state.lbModalState.period;
        btn.className = isAct
            ? 'lb-period-btn px-2.5 py-1 rounded-lg transition-all bg-amber-400 text-slate-950 font-extrabold shadow-xs'
            : 'lb-period-btn px-2.5 py-1 rounded-lg transition-all text-blue-100 hover:bg-white/10';
    });

    document.querySelectorAll('.lb-mode-btn').forEach(btn => {
        const isAct = btn.getAttribute('data-lbmode') === state.lbModalState.modeFilter;
        btn.className = isAct
            ? 'lb-mode-btn px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-brand-600 text-white shadow-xs'
            : 'lb-mode-btn px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-white border border-slate-200 text-slate-600 hover:bg-slate-100';
    });

    let ranked = [];
    const currentCtx = {
        scope: (state.lbModalState.scope === 'topic' && state.lbModalState.topicId) ? 'topic' : 'global',
        topicId: state.lbModalState.topicId || '',
        modeFilter: state.lbModalState.modeFilter || 'all',
        period: state.lbModalState.period || 'all'
    };

    if (currentCtx.scope === 'topic') {
        const topic = state.appTopics.find(t => t.id === state.lbModalState.topicId);
        if (titleEl) titleEl.textContent = `BXH · ${topic ? topic.title : 'Chủ đề'}`;
        if (subEl) subEl.textContent = 'Điểm = 100đ/câu đúng + Thưởng chính xác (100đ) + Thưởng tốc độ (150đ)';
        ranked = computeTopicLeaderboard(state.lbModalState.topicId, state.lbModalState.modeFilter, state.lbModalState.period);
        body.innerHTML = renderLeaderboardRowsHtml(ranked, false, 25, false, currentCtx);
    } else {
        if (titleEl) titleEl.textContent = 'Bảng Xếp Hạng Toàn Hệ Thống';
        if (subEl) subEl.textContent = 'Tổng điểm kỷ lục cao nhất đạt được qua các chủ đề & chế độ ôn tập';
        ranked = computeGlobalLeaderboard(state.lbModalState.modeFilter, state.lbModalState.period);
        body.innerHTML = renderLeaderboardRowsHtml(ranked, true, 30, false, currentCtx);
    }

    if (totalEl) totalEl.textContent = `${ranked.length} học viên`;
    const clearLbBtn = document.getElementById('lb-admin-clear-btn');
    if (clearLbBtn) clearLbBtn.classList.toggle('hidden', !isAdminUser() || ranked.length === 0);
}

export function refreshVisibleLeaderboards() {
    const lbModal = document.getElementById('leaderboard-modal');
    if (lbModal && !lbModal.classList.contains('hidden')) {
        renderLeaderboardModalBody();
    }
    if (state.currentView === 'matching' && !document.getElementById('mt-summary-box')?.classList.contains('hidden')) {
        renderInlineTopicLeaderboard('mt-leaderboard-box', currentTopicId, 'matching');
    } else if (state.currentView === 'fill' && !document.getElementById('fw-summary-container')?.classList.contains('hidden')) {
        const mk = state.fwState.mode === 'en-to-vi' ? 'fill-meaning' : 'fill';
        renderInlineTopicLeaderboard('fw-leaderboard-box', currentTopicId, mk);
    }
}



// ============================================================
// 14. XẾP HẠNG & BÀI ĐÁNH GIÁ CHỦ ĐỀ KIỂU CH PLAY (V20 - SAO CHƯA CHỌN TẮT + MODAL + LIKE/DISLIKE BÌNH LUẬN)
// ============================================================
const FB_CATEGORY_META = {
    bug:        { label: 'Báo lỗi sai',       short: 'Báo lỗi',  icon: 'fa-bug',             cls: 'bg-rose-50 text-rose-700 border-rose-200/80' },
    abuse:      { label: 'Vi phạm / Xúc phạm', short: 'Vi phạm',  icon: 'fa-flag',           cls: 'bg-red-50 text-red-700 border-red-200/90' },
    suggestion: { label: 'Góp ý cải thiện',   short: 'Góp ý',    icon: 'fa-lightbulb',       cls: 'bg-amber-50 text-amber-700 border-amber-200/80' },
    question:   { label: 'Thắc mắc',          short: 'Thắc mắc', icon: 'fa-circle-question', cls: 'bg-sky-50 text-sky-700 border-sky-200/80' },
    praise:     { label: 'Khen hữu ích',      short: 'Hữu ích',  icon: 'fa-heart',           cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' }
};

const GP_RATING_META = {
    0: { label: 'Chạm vào ngôi sao để chọn mức đánh giá', badgeCls: 'bg-slate-100 text-slate-500 border-slate-200' },
    1: { label: '1/5 sao · Rất tệ, cần sửa lại nhiều',    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200' },
    2: { label: '2/5 sao · Còn nhiều thiếu sót',          badgeCls: 'bg-orange-50 text-orange-700 border-orange-200' },
    3: { label: '3/5 sao · Bình thường, tạm ổn để học',   badgeCls: 'bg-amber-50 text-amber-700 border-amber-200' },
    4: { label: '4/5 sao · Hay và dễ hiểu',               badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    5: { label: '5/5 sao · Bộ từ cực kỳ chất lượng!',     badgeCls: 'bg-amber-50 text-amber-700 border-amber-200' }
};

const GP_QUICK_TAGS_POSITIVE = ['Từ vựng sát thực tế', 'Dễ học dễ nhớ', 'Đủ phiên âm IPA', 'Đề xuất cho người mới'];
const GP_QUICK_TAGS_CRITICAL = ['Có từ sai nghĩa/IPA', 'Cần bổ sung thêm từ', 'Nên thêm ví dụ câu', 'Chưa phân loại rõ'];

const FB_REPLY_QUICK_TEMPLATES = [
    'Cảm ơn bạn đã góp ý rất chi tiết! Mình đã kiểm tra và cập nhật lại từ vựng trong chủ đề rồi nhé ✅',
    'Cảm ơn đánh giá của bạn! Mình đã ghi nhận góp ý để bổ sung thêm ở lần cập nhật tới 💡',
    'Cảm ơn bạn đã ôn tập và đánh giá 5 sao! Chúc bạn học thật vui và nhớ từ thật nhanh ❤️'
];

const fbDraftState = {
    topic: {
        targetId: null,
        rating: 0, // 0 = chưa chọn sao nào (tất cả ngôi sao tắt!)
        chipFilter: 'all',
        search: '',
        sort: 'relevant',
        text: '',
        tags: [],
        wordId: '',
        images: [],
        openReplies: {},
        activeReplyBox: null,
        replyDraftText: '',
        openMenuId: null
    }
};

state.currentAdminFbSubtab = 'topic'; // 'topic' | 'rulechat' | 'autoreply'

if (typeof document !== 'undefined' && !window.__gpFbMenuClickBound) {
    window.__gpFbMenuClickBound = true;
    document.addEventListener('click', (e) => {
        if (!fbDraftState.topic.openMenuId) return;
        if (!e.target.closest('.gp-menu-wrap')) {
            fbDraftState.topic.openMenuId = null;
            document.querySelectorAll('.gp-menu-popover').forEach(el => el.classList.add('hidden'));
            document.querySelectorAll('.gp-menu-btn').forEach(el => el.classList.remove('is-open'));
        }
    });
}

export async function saveFeedbackDoc(fbObj) {
    setSaveStatus('saving');
    const idx = state.appFeedbacks.findIndex(f => f.id === fbObj.id);
    if (idx >= 0) state.appFeedbacks[idx] = fbObj;
    else state.appFeedbacks.unshift(fbObj);
    state.appFeedbacks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    safeStorage.set(LS_KEYS.FEEDBACKS, state.appFeedbacks);
    updateAdminFeedbackBadge();

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'feedbacks', fbObj.id);
            await setDoc(ref, fbObj);
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveFeedbackDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function deleteFeedbackDoc(fbId) {
    setSaveStatus('saving');
    state.appFeedbacks = state.appFeedbacks.filter(f => f.id !== fbId);
    safeStorage.set(LS_KEYS.FEEDBACKS, state.appFeedbacks);
    updateAdminFeedbackBadge();

    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'feedbacks', fbId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteFeedbackDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export function canManageFeedback(fb) {
    if (!state.currentUser || !fb) return false;
    if (isAdminUser()) return true;
    if (fb.targetType === 'topic') {
        const topic = state.appTopics.find(t => t.id === fb.targetId);
        return hasPerm('moderation') || (topic && topic.ownerId === state.currentUser.id);
    }
    if (fb.targetType === 'rule') return hasPerm('content');
    return false;
}

export function canDeleteFeedback(fb) {
    if (!state.currentUser || !fb) return false;
    return fb.userId === state.currentUser.id || canManageFeedback(fb);
}

// Kiểm tra lịch sử ôn tập thực tế của người dùng đối với 1 chủ đề
export function getUserTopicReviewStats(userId, topicId) {
    if (!userId || !topicId) return { hasReviewed: false, count: 0, bestAcc: 0, latestMode: '' };
    const runs = (state.appReviewHistory || []).filter(h => h && h.userId === userId && h.topicId === topicId);
    if (runs.length === 0) return { hasReviewed: false, count: 0, bestAcc: 0, latestMode: '' };
    let bestAcc = 0;
    runs.forEach(r => {
        const acc = typeof r.accuracy === 'number'
            ? r.accuracy
            : (r.total > 0 ? Math.round(((Number(r.score) || 0) / Number(r.total)) * 100) : 0);
        if (acc > bestAcc) bestAcc = acc;
    });
    return {
        hasReviewed: true,
        count: runs.length,
        bestAcc,
        latestMode: runs[0]?.mode || 'Ôn tập'
    };
}

export function hasUserReviewedTopic(userId, topicId) {
    return getUserTopicReviewStats(userId, topicId).hasReviewed;
}

export function canUserReplyToFeedback(fb) {
    if (!state.currentUser || !fb) return false;
    return hasUserReviewedTopic(state.currentUser.id, fb.targetId) || canManageFeedback(fb);
}

export function formatFeedbackTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatChPlayDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    return `${d.getDate()} thg ${d.getMonth() + 1}, ${d.getFullYear()}`;
}

export function formatChatTimeShort(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay = d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    if (sameDay) return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}

export function renderStarsReadonly(rating, sizeCls = 'text-xs', colorCls = 'text-amber-400') {
    const r = Math.max(0, Math.min(5, Number(rating) || 0));
    return `<span class="inline-flex items-center gap-0.5 ${sizeCls}" title="${r}/5 sao">` +
        [1, 2, 3, 4, 5].map(i => `<i class="fa-${i <= r ? 'solid' : 'regular'} fa-star ${i <= r ? colorCls : 'text-slate-300'}"></i>`).join('') +
        `</span>`;
}

export function getFeedbackImages(fb) {
    if (Array.isArray(fb?.images) && fb.images.length > 0) {
        return fb.images.filter(u => typeof u === 'string' && u.startsWith('data:image/'));
    }
    if (fb?.imageUrl && fb.imageUrl.startsWith('data:image/')) {
        return [fb.imageUrl];
    }
    return [];
}

export function getFeedbackLikesList(fb) {
    const legacyUpvotes = Array.isArray(fb?.upvotes) ? fb.upvotes : [];
    const reactLikes = Array.isArray(fb?.reactions?.like) ? fb.reactions.like : [];
    return Array.from(new Set([...legacyUpvotes, ...reactLikes]));
}

export function getFeedbackDislikesList(fb) {
    return Array.isArray(fb?.dislikes) ? [...fb.dislikes] : [];
}

export function getFeedbackRelevanceScore(fb) {
    const likes = getFeedbackLikesList(fb).length;
    const textBonus = (fb?.content || '').length > 25 ? 2 : 0;
    const imgBonus = getFeedbackImages(fb).length > 0 ? 2 : 0;
    const replyBonus = (fb?.replyText || (fb?.comments?.length > 0)) ? 1 : 0;
    return likes * 3 + textBonus + imgBonus + replyBonus;
}

window.scrollToTopicFeedback = function() {
    const el = document.getElementById('topic-feedback-section');
    if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
};

// Hover stars in both the strip and the write-review modal (unlit when 0)
window.hoverFeedbackDraftRating = function(targetType, hoverVal) {
    const draft = fbDraftState[targetType];
    if (!draft) return;
    const activeVal = hoverVal > 0 ? hoverVal : (draft.rating || 0);

    ['gp-stars-wrap-topic', 'gp-modal-stars-wrap'].forEach(wrapId => {
        const wrap = document.getElementById(wrapId);
        if (!wrap) return;
        wrap.querySelectorAll('.gp-big-star').forEach(btn => {
            const v = Number(btn.dataset.val);
            const on = activeVal > 0 && v <= activeVal;
            btn.classList.toggle('is-active', on);
            const ic = btn.querySelector('i');
            if (ic) ic.className = `fa-${on ? 'solid' : 'regular'} fa-star`;
        });
    });

    const meta = GP_RATING_META[activeVal] || GP_RATING_META[0];
    ['gp-rating-mood-topic', 'gp-modal-rating-mood'].forEach(lblId => {
        const lbl = document.getElementById(lblId);
        if (lbl) {
            lbl.className = `inline-block text-xs font-bold px-3.5 py-1 rounded-full border transition-all ${meta.badgeCls}`;
            lbl.textContent = meta.label;
        }
    });
};

export function syncChPlayWriteModalUI() {
    const draft = fbDraftState.topic;
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    const topicWords = Array.isArray(topic?.words) ? topic.words : [];

    const titleEl = document.getElementById('gp-modal-topic-title');
    const nameEl = document.getElementById('gp-modal-user-name');
    const avEl = document.getElementById('gp-modal-user-av');
    if (titleEl) titleEl.textContent = topic ? topic.title : 'Đánh giá chủ đề';
    const myName = state.currentUser?.displayName || state.currentUser?.username || 'Học viên';
    if (nameEl) nameEl.textContent = myName;
    if (avEl && typeof renderAvatarElement === 'function') renderAvatarElement(avEl, state.currentUser);

    // Sync stars & mood
    window.hoverFeedbackDraftRating('topic', 0);

    // Sync quick tags
    const tagsWrap = document.getElementById('gp-modal-tags-wrap');
    const tagsList = document.getElementById('gp-modal-tags-list');
    if (tagsWrap && tagsList) {
        if (draft.rating > 0) {
            tagsWrap.classList.remove('hidden');
            const pool = draft.rating >= 4 ? GP_QUICK_TAGS_POSITIVE : GP_QUICK_TAGS_CRITICAL;
            tagsList.innerHTML = pool.map(tg => {
                const picked = draft.tags.includes(tg);
                return `
                    <button type="button" onclick="toggleChPlayReviewTag('topic', '${escapeJs(tg)}')"
                        class="gp-tag-pill ${picked ? 'is-picked' : ''}">
                        ${picked ? '<i class="fa-solid fa-check text-[9px]"></i>' : '<i class="fa-solid fa-plus text-[9px] opacity-60"></i>'}
                        <span>${escapeHtml(tg)}</span>
                    </button>
                `;
            }).join('');
        } else {
            tagsWrap.classList.add('hidden');
        }
    }

    // Sync word select & pill
    const wordBtn = document.getElementById('gp-modal-word-btn');
    const wordSel = document.getElementById('gp-modal-word-select');
    const wordPillWrap = document.getElementById('gp-modal-word-pill-wrap');
    if (wordBtn) wordBtn.classList.toggle('hidden', topicWords.length === 0);
    if (wordSel) {
        wordSel.innerHTML = `<option value="">-- Chọn từ vựng muốn nhắc tới --</option>` +
            topicWords.map(w => `<option value="${escapeHtml(w.id)}" ${draft.wordId === w.id ? 'selected' : ''}>${escapeHtml(w.en)} — ${escapeHtml(w.vi)}</option>`).join('');
    }
    const selWord = draft.wordId ? topicWords.find(w => w.id === draft.wordId) : null;
    if (wordPillWrap) {
        if (selWord) {
            wordPillWrap.classList.remove('hidden');
            wordPillWrap.innerHTML = `
                <div class="fb-word-pill">
                    <i class="fa-solid fa-bookmark text-[10px] text-brand-600"></i>
                    <b class="font-extrabold">${escapeHtml(selWord.en)}</b>
                    <span class="opacity-80">— ${escapeHtml(selWord.vi)}</span>
                    <button type="button" onclick="setFeedbackDraftWord('topic', '')" class="ml-1 text-slate-400 hover:text-rose-500" title="Gỡ từ"><i class="fa-solid fa-xmark text-[11px]"></i></button>
                </div>
            `;
        } else {
            wordPillWrap.classList.add('hidden');
            wordPillWrap.innerHTML = '';
        }
    }

    // Sync textarea & counter
    const inp = document.getElementById('fb-input-topic');
    if (inp && inp.value !== draft.text) inp.value = draft.text || '';
    const cntEl = document.getElementById('fb-char-count-topic');
    if (cntEl) cntEl.textContent = `${(draft.text || '').length}/800`;

    // Sync images preview
    const imgWrap = document.getElementById('gp-modal-images-preview');
    const imgCountLbl = document.getElementById('gp-modal-img-count');
    if (imgCountLbl) imgCountLbl.textContent = `Ảnh (${draft.images.length}/3)`;
    if (imgWrap) {
        if (draft.images.length > 0) {
            imgWrap.classList.remove('hidden');
            imgWrap.innerHTML = draft.images.map((url, idx) => `
                <div class="relative inline-block">
                    <img src="${escapeHtml(url)}" alt="Ảnh ${idx + 1}" onclick="openRuleChatLightbox('${escapeJs(url)}')"
                        class="h-16 w-16 rounded-xl border border-slate-200 object-cover cursor-zoom-in">
                    <button type="button" onclick="removeFeedbackDraftImage('topic', ${idx})"
                        class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-800 hover:bg-rose-600 text-white text-[10px] flex items-center justify-center shadow-sm">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            `).join('');
        } else {
            imgWrap.classList.add('hidden');
            imgWrap.innerHTML = '';
        }
    }

    // Enable submit button ONLY when rating >= 1
    const subBtn = document.getElementById('gp-modal-submit-btn');
    if (subBtn) subBtn.disabled = !(draft.rating >= 1 && draft.rating <= 5);
}

window.openChPlayWriteModal = function(preselectRating = 0) {
    if (!state.currentUser || !currentTopicId) return;
    if (!hasUserReviewedTopic(state.currentUser.id, currentTopicId)) {
        showToast('Bạn cần hoàn thành ít nhất 1 lượt ôn tập chủ đề này trước khi viết đánh giá!', 'error');
        return;
    }
    if (preselectRating >= 1 && preselectRating <= 5) {
        const prevPos = fbDraftState.topic.rating >= 4;
        const nextPos = preselectRating >= 4;
        if (fbDraftState.topic.rating > 0 && prevPos !== nextPos) fbDraftState.topic.tags = [];
        fbDraftState.topic.rating = preselectRating;
    }
    syncChPlayWriteModalUI();
    document.getElementById('gp-write-review-modal')?.classList.remove('hidden');
    setTimeout(() => document.getElementById('fb-input-topic')?.focus(), 60);
};

window.closeChPlayWriteModal = function() {
    document.getElementById('gp-write-review-modal')?.classList.add('hidden');
    document.getElementById('gp-modal-emoji-strip')?.classList.add('hidden');
    document.getElementById('gp-modal-word-select-wrap')?.classList.add('hidden');
};

window.selectRatingInModal = function(rating) {
    const prevPos = fbDraftState.topic.rating >= 4;
    const nextPos = rating >= 4;
    if (fbDraftState.topic.rating > 0 && prevPos !== nextPos) fbDraftState.topic.tags = [];
    fbDraftState.topic.rating = rating;
    syncChPlayWriteModalUI();
    if (currentTopicId) renderTopicFeedbackBox(currentTopicId);
};

window.setFeedbackDraftRating = function(targetType, rating) {
    window.openChPlayWriteModal(rating);
};

window.toggleModalEmojiStrip = function() {
    document.getElementById('gp-modal-emoji-strip')?.classList.toggle('hidden');
    document.getElementById('gp-modal-word-select-wrap')?.classList.add('hidden');
};

window.toggleModalWordSelect = function() {
    document.getElementById('gp-modal-word-select-wrap')?.classList.toggle('hidden');
    document.getElementById('gp-modal-emoji-strip')?.classList.add('hidden');
};

window.toggleChPlayReviewTag = function(targetType, tagText) {
    const draft = fbDraftState[targetType];
    if (!draft) return;
    const idx = draft.tags.indexOf(tagText);
    if (idx >= 0) {
        draft.tags.splice(idx, 1);
    } else {
        if (draft.tags.length >= 3) {
            showToast('Chọn tối đa 3 thẻ nhận xét nhanh nhé!', 'info');
            return;
        }
        draft.tags.push(tagText);
    }
    syncChPlayWriteModalUI();
};

window.onFeedbackDraftInput = function(targetType, el) {
    const draft = fbDraftState[targetType];
    if (!draft || !el) return;
    draft.text = String(el.value || '');
    const counter = document.getElementById(`fb-char-count-${targetType}`);
    if (counter) counter.textContent = `${draft.text.length}/800`;
};

window.insertFeedbackDraftEmoji = function(targetType, em) {
    const inp = document.getElementById(`fb-input-${targetType}`);
    if (!inp || !fbDraftState[targetType]) return;
    const start = inp.selectionStart ?? inp.value.length;
    const end = inp.selectionEnd ?? inp.value.length;
    const nextVal = (inp.value.slice(0, start) + em + inp.value.slice(end)).slice(0, 800);
    inp.value = nextVal;
    window.onFeedbackDraftInput(targetType, inp);
    const pos = Math.min(nextVal.length, start + em.length);
    inp.focus();
    inp.setSelectionRange(pos, pos);
};

window.setFeedbackDraftWord = function(targetType, wordId) {
    if (!fbDraftState[targetType]) return;
    fbDraftState[targetType].wordId = String(wordId || '');
    document.getElementById('gp-modal-word-select-wrap')?.classList.add('hidden');
    syncChPlayWriteModalUI();
};

window.setChPlayChipFilter = function(targetType, chipKey) {
    const draft = fbDraftState[targetType];
    if (!draft) return;
    draft.chipFilter = (draft.chipFilter === chipKey && chipKey !== 'all') ? 'all' : chipKey;
    if (targetType === 'topic' && currentTopicId) renderTopicFeedbackBox(currentTopicId);
};

window.toggleFeedbackStarFilter = function(targetType, starVal) {
    const key = starVal > 0 ? String(starVal) : 'all';
    window.setChPlayChipFilter(targetType, key);
};

window.onFeedbackListSearch = function(targetType, val) {
    if (!fbDraftState[targetType]) return;
    fbDraftState[targetType].search = String(val || '');
    if (targetType === 'topic' && currentTopicId) renderTopicFeedbackBox(currentTopicId);
};

window.setFeedbackListSort = function(targetType, sortKey) {
    if (!fbDraftState[targetType]) return;
    fbDraftState[targetType].sort = sortKey || 'relevant';
    if (targetType === 'topic' && currentTopicId) renderTopicFeedbackBox(currentTopicId);
};

window.triggerFeedbackImageUpload = function(targetType) {
    const inp = document.getElementById(`fb-img-input-${targetType}`);
    if (inp) { inp.value = ''; inp.click(); }
};

export async function addFeedbackDraftImages(filesList, targetType) {
    const draft = fbDraftState[targetType];
    if (!draft) return;
    if (targetType === 'topic' && currentTopicId && !hasUserReviewedTopic(state.currentUser?.id, currentTopicId)) {
        showToast('Bạn cần hoàn thành ít nhất 1 lượt ôn tập chủ đề này trước khi viết đánh giá!', 'error');
        return;
    }
    const validFiles = Array.from(filesList || []).filter(f => f && f.type && f.type.startsWith('image/'));
    if (validFiles.length === 0) {
        showToast('Vui lòng chọn tệp ảnh hợp lệ (PNG, JPG, WEBP...)', 'error');
        return;
    }
    const remaining = Math.max(0, 3 - draft.images.length);
    if (remaining === 0) {
        showToast('Mỗi bài đánh giá đính kèm tối đa 3 ảnh minh họa!', 'info');
        return;
    }
    let added = 0;
    for (const file of validFiles.slice(0, remaining)) {
        try {
            const dataUrl = await compressChatImageFile(file, 800);
            draft.images.push(dataUrl);
            added++;
        } catch (err) {
            console.warn('addFeedbackDraftImages error:', err);
        }
    }
    if (added > 0) {
        syncChPlayWriteModalUI();
        showToast(added > 1 ? `Đã thêm ${added} ảnh minh họa!` : 'Đã đính kèm ảnh!', 'success');
    }
}

window.handleFeedbackImageChange = async function(event, targetType) {
    await addFeedbackDraftImages(event.target?.files, targetType);
};

window.handleFeedbackPaste = async function(e, targetType) {
    const items = e.clipboardData?.items;
    if (!items || !fbDraftState[targetType]) return;
    const files = [];
    for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) files.push(f);
        }
    }
    if (files.length > 0) {
        e.preventDefault();
        await addFeedbackDraftImages(files, targetType);
    }
};

window.handleFeedbackDragOver = function(e, targetType) {
    e.preventDefault();
    document.getElementById('gp-write-modal-sheet')?.classList.add('is-dragover');
};

window.handleFeedbackDragLeave = function(e, targetType) {
    if (!e.currentTarget.contains(e.relatedTarget)) {
        document.getElementById('gp-write-modal-sheet')?.classList.remove('is-dragover');
    }
};

window.handleFeedbackDrop = async function(e, targetType) {
    e.preventDefault();
    document.getElementById('gp-write-modal-sheet')?.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.length) {
        await addFeedbackDraftImages(e.dataTransfer.files, targetType);
    }
};

window.removeFeedbackDraftImage = function(targetType, idx) {
    const draft = fbDraftState[targetType];
    if (!draft) return;
    draft.images.splice(idx, 1);
    syncChPlayWriteModalUI();
};

// Like / Dislike bài đăng feedback chính
window.toggleFeedbackLike = async function(fbId) {
    if (!state.currentUser) return;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb) return;
    const uid = state.currentUser.id;
    const likes = getFeedbackLikesList(fb);
    let dislikes = getFeedbackDislikesList(fb);
    const idx = likes.indexOf(uid);
    if (idx >= 0) {
        likes.splice(idx, 1);
    } else {
        likes.push(uid);
        dislikes = dislikes.filter(id => id !== uid);
    }
    const nextReactions = { ...(fb.reactions || {}), like: likes };
    await saveFeedbackDoc({ ...fb, upvotes: likes, reactions: nextReactions, dislikes });
    refreshFeedbackViews();
};

window.toggleFeedbackDislike = async function(fbId) {
    if (!state.currentUser) return;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb) return;
    const uid = state.currentUser.id;
    let likes = getFeedbackLikesList(fb);
    const dislikes = getFeedbackDislikesList(fb);
    const idx = dislikes.indexOf(uid);
    if (idx >= 0) {
        dislikes.splice(idx, 1);
    } else {
        dislikes.push(uid);
        likes = likes.filter(id => id !== uid);
    }
    const nextReactions = { ...(fb.reactions || {}), like: likes };
    await saveFeedbackDoc({ ...fb, upvotes: likes, reactions: nextReactions, dislikes });
    refreshFeedbackViews();
};

window.toggleFeedbackUpvote = async function(fbId) {
    return window.toggleFeedbackLike(fbId);
};

// Like / Dislike từng bình luận con dưới bài đăng feedback
window.toggleFeedbackCommentLike = async function(fbId, commentId) {
    if (!state.currentUser) return;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !Array.isArray(fb.comments)) return;
    const uid = state.currentUser.id;
    const comments = fb.comments.map(c => {
        if (c.id !== commentId) return c;
        const likes = Array.isArray(c.likes) ? [...c.likes] : [];
        let dislikes = Array.isArray(c.dislikes) ? [...c.dislikes] : [];
        const idx = likes.indexOf(uid);
        if (idx >= 0) {
            likes.splice(idx, 1);
        } else {
            likes.push(uid);
            dislikes = dislikes.filter(id => id !== uid);
        }
        return { ...c, likes, dislikes };
    });
    await saveFeedbackDoc({ ...fb, comments });
    refreshFeedbackViews();
};

window.toggleFeedbackCommentDislike = async function(fbId, commentId) {
    if (!state.currentUser) return;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !Array.isArray(fb.comments)) return;
    const uid = state.currentUser.id;
    const comments = fb.comments.map(c => {
        if (c.id !== commentId) return c;
        let likes = Array.isArray(c.likes) ? [...c.likes] : [];
        const dislikes = Array.isArray(c.dislikes) ? [...c.dislikes] : [];
        const idx = dislikes.indexOf(uid);
        if (idx >= 0) {
            dislikes.splice(idx, 1);
        } else {
            dislikes.push(uid);
            likes = likes.filter(id => id !== uid);
        }
        return { ...c, likes, dislikes };
    });
    await saveFeedbackDoc({ ...fb, comments });
    refreshFeedbackViews();
};

// 3-dot Overflow Menu
window.toggleFeedbackItemMenu = function(e, fbId) {
    if (e) e.stopPropagation();
    const cur = fbDraftState.topic.openMenuId;
    fbDraftState.topic.openMenuId = (cur === fbId) ? null : fbId;
    document.querySelectorAll('.gp-menu-popover').forEach(el => {
        el.classList.toggle('hidden', el.dataset.fbmenu !== fbDraftState.topic.openMenuId);
    });
    document.querySelectorAll('.gp-menu-btn').forEach(el => {
        el.classList.toggle('is-open', el.dataset.fbmenubtn === fbDraftState.topic.openMenuId);
    });
};

// Community discussion replies
window.toggleFeedbackRepliesList = function(fbId) {
    const map = fbDraftState.topic.openReplies;
    map[fbId] = !map[fbId];
    refreshFeedbackViews();
};

window.openInlineFeedbackReply = function(fbId, mentionName = '') {
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb) return;
    if (!canUserReplyToFeedback(fb)) {
        showToast('Hoàn thành ít nhất 1 lượt ôn tập chủ đề này để bình luận phản hồi!', 'info');
        return;
    }
    fbDraftState.topic.activeReplyBox = fbId;
    fbDraftState.topic.replyDraftText = mentionName ? `@${mentionName} ` : '';
    fbDraftState.topic.openReplies[fbId] = true;
    refreshFeedbackViews();
    setTimeout(() => {
        const inp = document.getElementById(`fb-cmt-input-${fbId}`);
        if (inp) {
            inp.focus();
            inp.setSelectionRange(inp.value.length, inp.value.length);
        }
    }, 50);
};

window.cancelInlineFeedbackReply = function() {
    fbDraftState.topic.activeReplyBox = null;
    fbDraftState.topic.replyDraftText = '';
    refreshFeedbackViews();
};

window.onInlineReplyInput = function(el, fbId) {
    if (!el) return;
    fbDraftState.topic.replyDraftText = el.value;
    const btn = document.getElementById(`fb-cmt-submit-${fbId}`);
    if (btn) btn.disabled = !el.value.trim();
};

window.handleSubmitFeedbackComment = async function(e, fbId) {
    e.preventDefault();
    if (!state.currentUser) return;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !canUserReplyToFeedback(fb)) return;
    const inp = document.getElementById(`fb-cmt-input-${fbId}`);
    const text = (inp?.value || '').trim().slice(0, 450);
    if (!text) return;

    const topic = state.appTopics.find(t => t.id === fb.targetId);
    const isOwner = Boolean(topic && topic.ownerId === state.currentUser.id);
    const comments = Array.isArray(fb.comments) ? [...fb.comments] : [];
    comments.push({
        id: 'fbcmt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        userId: state.currentUser.id,
        displayName: state.currentUser.displayName || state.currentUser.username,
        avatarUrl: state.currentUser.avatarUrl || '',
        isAdmin: isAdminUser() || hasPerm('moderation'),
        isOwner,
        likes: [],
        dislikes: [],
        text,
        createdAt: new Date().toISOString()
    });
    fbDraftState.topic.openReplies[fbId] = true;
    fbDraftState.topic.activeReplyBox = null;
    fbDraftState.topic.replyDraftText = '';
    await saveFeedbackDoc({ ...fb, comments });
    if (typeof playSfx === 'function') playSfx('tick', 2);
    refreshFeedbackViews();
};

window.deleteFeedbackComment = async function(fbId, commentId) {
    if (!state.currentUser) return;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !Array.isArray(fb.comments)) return;
    const target = fb.comments.find(c => c.id === commentId);
    if (!target) return;
    if (target.userId !== state.currentUser.id && !canManageFeedback(fb)) return;

    const comments = fb.comments.filter(c => c.id !== commentId);
    await saveFeedbackDoc({ ...fb, comments });
    showToast('Đã xóa bình luận.', 'info');
    refreshFeedbackViews();
};

window.toggleFeedbackPin = async function(fbId) {
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !canManageFeedback(fb)) return;
    fbDraftState.topic.openMenuId = null;
    const nextPinned = !fb.pinned;
    await saveFeedbackDoc({ ...fb, pinned: nextPinned });
    showToast(nextPinned ? 'Đã ghim bài đánh giá lên đầu!' : 'Đã bỏ ghim.', 'info');
    refreshFeedbackViews();
};

window.openFeedbackEditModal = function(fbId) {
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !state.currentUser || fb.userId !== state.currentUser.id) return;
    fbDraftState.topic.openMenuId = null;
    document.getElementById('fb-edit-id').value = fb.id;
    document.getElementById('fb-edit-text').value = fb.content || '';
    document.getElementById('fb-edit-modal').classList.remove('hidden');
    setTimeout(() => document.getElementById('fb-edit-text')?.focus(), 50);
};

window.handleSaveFeedbackEdit = async function(e) {
    e.preventDefault();
    const fbId = document.getElementById('fb-edit-id').value;
    const content = (document.getElementById('fb-edit-text').value || '').trim().slice(0, 800);
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !content || !state.currentUser || fb.userId !== state.currentUser.id) return;
    await saveFeedbackDoc({ ...fb, content, editedAt: new Date().toISOString() });
    closeModal('fb-edit-modal');
    showToast('Đã cập nhật bài đánh giá!', 'success');
    refreshFeedbackViews();
};

window.applyFeedbackReplyQuickTpl = function(idx) {
    const txt = FB_REPLY_QUICK_TEMPLATES[idx];
    const el = document.getElementById('fb-reply-text');
    if (el && txt) {
        el.value = txt;
        el.focus();
    }
};

window.handleSubmitFeedback = async function(e, targetType, targetId) {
    if (e) e.preventDefault();
    if (!state.currentUser) return;

    const resolvedTopicId = targetId || currentTopicId;
    const reviewStats = getUserTopicReviewStats(state.currentUser.id, resolvedTopicId);
    if (!reviewStats.hasReviewed) {
        showToast('Bạn cần hoàn thành ít nhất 1 lượt ôn tập chủ đề này trước khi viết đánh giá!', 'error');
        return;
    }

    const draft = fbDraftState[targetType] || { rating: 0, tags: [], wordId: '', images: [] };
    if (!draft.rating || draft.rating < 1 || draft.rating > 5) {
        showToast('Vui lòng chạm chọn từ 1 đến 5 sao trước khi đăng!', 'info');
        return;
    }

    const input = document.getElementById(`fb-input-${targetType}`);
    const content = (input?.value || draft.text || '').trim();
    const images = Array.isArray(draft.images) ? [...draft.images] : [];
    const tags = Array.isArray(draft.tags) ? [...draft.tags] : [];

    const t = state.appTopics.find(x => x.id === resolvedTopicId);
    const targetTitle = t ? t.title : 'Chủ đề';
    const matchedWord = (t && draft.wordId) ? (t.words || []).find(w => w.id === draft.wordId) : null;
    const wordRef = matchedWord ? {
        id: matchedWord.id,
        en: matchedWord.en || '',
        vi: matchedWord.vi || '',
        phonetic: matchedWord.phonetic || ''
    } : null;

    const newFb = {
        id: 'fb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        targetType: 'topic',
        targetId: resolvedTopicId,
        targetTitle,
        category: draft.rating >= 4 ? 'praise' : 'suggestion',
        rating: draft.rating,
        content: content.slice(0, 800),
        tags,
        wordRef,
        images,
        imageUrl: images[0] || '',
        upvotes: [],
        dislikes: [],
        reactions: { like: [] },
        comments: [],
        reviewerStats: { count: reviewStats.count, bestAcc: reviewStats.bestAcc },
        pinned: false,
        userId: state.currentUser.id,
        username: state.currentUser.username,
        displayName: state.currentUser.displayName || state.currentUser.username,
        avatarUrl: state.currentUser.avatarUrl || '',
        status: 'open',
        replyText: '',
        replyBy: '',
        repliedAt: '',
        createdAt: new Date().toISOString()
    };

    if (fbDraftState[targetType]) {
        fbDraftState[targetType].rating = 0;
        fbDraftState[targetType].text = '';
        fbDraftState[targetType].tags = [];
        fbDraftState[targetType].images = [];
        fbDraftState[targetType].wordId = '';
    }
    if (input) input.value = '';
    closeChPlayWriteModal();
    await saveFeedbackDoc(newFb);
    if (typeof playSfx === 'function') playSfx('correct');
    showToast('Cảm ơn bạn đã gửi đánh giá trên VocaFlow! ⭐', 'success');
    renderTopicFeedbackBox(resolvedTopicId);
};

export function renderFeedbackSection(containerId, targetType, targetId, headingTitle) {
    const container = document.getElementById(containerId);
    if (!container || !targetId) return;

    const draft = fbDraftState[targetType];
    const activeElId = document.activeElement?.id || '';
    const activeSelStart = document.activeElement?.selectionStart ?? null;

    if (draft.targetId !== targetId) {
        draft.targetId = targetId;
        draft.rating = 0; // Mặc định chưa chọn sao -> ngôi sao tắt hoàn toàn!
        draft.chipFilter = 'all';
        draft.search = '';
        draft.sort = 'relevant';
        draft.text = '';
        draft.tags = [];
        draft.wordId = '';
        draft.images = [];
        draft.activeReplyBox = null;
        draft.openMenuId = null;
    }

    const topic = state.appTopics.find(t => t.id === targetId);
    const allItems = state.appFeedbacks.filter(f => f.targetType === targetType && f.targetId === targetId);

    const searchKw = (draft.search || '').trim().toLowerCase();
    const filtered = allItems.filter(f => {
        const r = Number(f.rating) || 5;
        if (draft.chipFilter === 'positive' && r < 4) return false;
        else if (draft.chipFilter === 'critical' && r > 3) return false;
        else if (draft.chipFilter === 'with_image' && getFeedbackImages(f).length === 0) return false;
        else if (['5', '4', '3', '2', '1'].includes(draft.chipFilter) && String(r) !== draft.chipFilter) return false;

        if (searchKw) {
            const hay = `${f.content || ''} ${f.displayName || ''} ${(f.tags || []).join(' ')} ${f.wordRef?.en || ''} ${f.wordRef?.vi || ''}`.toLowerCase();
            if (!hay.includes(searchKw)) return false;
        }
        return true;
    });

    filtered.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        if (draft.sort === 'relevant') {
            const diff = getFeedbackRelevanceScore(b) - getFeedbackRelevanceScore(a);
            if (diff !== 0) return diff;
        } else if (draft.sort === 'highest') {
            const diff = (Number(b.rating) || 5) - (Number(a.rating) || 5);
            if (diff !== 0) return diff;
        } else if (draft.sort === 'lowest') {
            const diff = (Number(a.rating) || 5) - (Number(b.rating) || 5);
            if (diff !== 0) return diff;
        }
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

    const totalCount = allItems.length;
    const avgNum = totalCount > 0
        ? allItems.reduce((s, f) => s + (Number(f.rating) || 5), 0) / totalCount
        : 0;
    const avgStr = totalCount > 0 ? avgNum.toFixed(1) : '0.0';
    const positivePct = totalCount > 0
        ? Math.round((allItems.filter(f => (Number(f.rating) || 5) >= 4).length / totalCount) * 100)
        : 0;

    const myReviewStats = getUserTopicReviewStats(state.currentUser?.id, targetId);
    const isCurrentTopicOwner = Boolean(topic && state.currentUser && topic.ownerId === state.currentUser.id);
    const myName = state.currentUser?.displayName || state.currentUser?.username || 'Học viên';
    const myAv = state.currentUser?.avatarUrl || '';
    const myInit = myName.charAt(0).toUpperCase();
    const curRatingMeta = GP_RATING_META[draft.rating] || GP_RATING_META[0];

    // Compact CH Play "Rate this topic" Strip (unlit stars -> opens modal when clicked!)
    const rateTriggerHtml = myReviewStats.hasReviewed ? `
        <div class="gp-rate-strip p-4 sm:p-5 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div class="flex items-center gap-3.5 min-w-0">
                <div class="w-11 h-11 rounded-full bg-gradient-to-br from-brand-600 to-indigo-600 text-white font-extrabold text-sm flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                    ${myAv ? `<img src="${escapeHtml(myAv)}" alt="Avatar" class="w-full h-full object-cover">` : escapeHtml(myInit)}
                </div>
                <div class="min-w-0">
                    <div class="text-sm sm:text-base font-extrabold text-slate-900">Xếp hạng chủ đề này</div>
                    <div class="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span class="text-emerald-600 font-semibold"><i class="fa-solid fa-circle-check mr-0.5"></i>Đã ôn ${myReviewStats.count} lượt (${myReviewStats.bestAcc}%)</span>
                        <span>·</span>
                        <span id="gp-rating-mood-${targetType}" class="font-medium">${curRatingMeta.label}</span>
                    </div>
                </div>
            </div>

            <div class="flex flex-wrap items-center justify-between md:justify-end gap-3">
                <div id="gp-stars-wrap-${targetType}" onmouseleave="hoverFeedbackDraftRating('${targetType}', 0)" class="flex items-center gap-0.5">
                    ${[1, 2, 3, 4, 5].map(n => {
                        const isOn = draft.rating > 0 && n <= draft.rating;
                        return `
                            <button type="button" data-val="${n}"
                                onmouseenter="hoverFeedbackDraftRating('${targetType}', ${n})"
                                onclick="openChPlayWriteModal(${n})"
                                class="gp-big-star ${isOn ? 'is-active' : ''}" title="Chấm ${n} sao">
                                <i class="fa-${isOn ? 'solid' : 'regular'} fa-star"></i>
                            </button>
                        `;
                    }).join('')}
                </div>
                <button type="button" onclick="openChPlayWriteModal(0)"
                    class="px-4 py-2 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold shadow-xs transition-all active:scale-95 whitespace-nowrap">
                    <i class="fa-solid fa-pen mr-1"></i> Viết bài đánh giá
                </button>
            </div>
        </div>
    ` : `
        <div class="p-5 mb-6 rounded-2xl bg-gradient-to-r from-brand-50/75 via-white to-indigo-50/50 border border-brand-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="flex items-start gap-3.5 min-w-0">
                <div class="w-11 h-11 rounded-2xl bg-brand-600 text-white flex items-center justify-center text-lg shadow-sm shadow-brand-600/25 shrink-0">
                    <i class="fa-solid fa-star"></i>
                </div>
                <div class="min-w-0">
                    <div class="text-sm sm:text-base font-extrabold text-slate-900">Hoàn thành 1 lượt ôn tập để mở khóa đánh giá</div>
                    <p class="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        Chỉ học viên đã luyện tập chủ đề này mới có thể chấm sao & nhận xét.
                        ${isCurrentTopicOwner ? '<br><span class="text-brand-600 font-semibold">Bạn là tác giả — bạn vẫn có thể bấm Phản hồi trực tiếp dưới đánh giá của học viên.</span>' : ''}
                    </p>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button type="button" onclick="startMatchingReview('${escapeJs(targetId)}')" class="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5">
                    <i class="fa-solid fa-list-check"></i> Chọn nghĩa
                </button>
                <button type="button" onclick="startFillWordMode('${escapeJs(targetId)}')" class="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5">
                    <i class="fa-solid fa-pen-to-square"></i> Điền từ
                </button>
                <button type="button" onclick="startFlashcard('${escapeJs(targetId)}')" class="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5">
                    <i class="fa-solid fa-clone"></i> Flashcard
                </button>
            </div>
        </div>
    `;

    container.classList.remove('hidden');
    container.innerHTML = `
        <div class="gp-card p-5 sm:p-7">
            <!-- CH Play Section Header -->
            <div class="flex flex-wrap items-center justify-between gap-2 mb-5">
                <div>
                    <h3 class="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2">
                        <span>Xếp hạng và bài đánh giá</span>
                    </h3>
                    <p class="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <i class="fa-solid fa-circle-check text-emerald-500"></i>
                        <span>Điểm xếp hạng đã được xác minh từ học viên đã ôn tập chủ đề này</span>
                    </p>
                </div>
                ${totalCount > 0 ? `
                    <span class="px-3 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-xs font-bold">
                        ${positivePct}% đánh giá tích cực
                    </span>
                ` : ''}
            </div>

            <!-- CH Play Rating Summary Overview Card -->
            <div class="gp-overview-box p-5 sm:p-6 mb-6 grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
                <!-- Left Big Score -->
                <div class="sm:col-span-4 flex flex-col items-center justify-center sm:border-r border-slate-200/70 sm:pr-4">
                    <div class="text-5xl font-black text-slate-900 tracking-tight leading-none">${avgStr}</div>
                    <div class="mt-2.5">${renderStarsReadonly(totalCount > 0 ? Math.round(avgNum) : 0, 'text-sm', 'text-amber-400')}</div>
                    <div class="text-xs font-bold text-slate-500 mt-1.5">${totalCount.toLocaleString('vi-VN')} bài đánh giá</div>
                </div>

                <!-- Right 5-to-1 CH Play Progress Bars -->
                <div class="sm:col-span-8 space-y-1">
                    ${[5, 4, 3, 2, 1].map(star => {
                        const cnt = totalCount > 0 ? allItems.filter(f => (Number(f.rating) || 5) === star).length : 0;
                        const pct = totalCount > 0 ? Math.round((cnt / totalCount) * 100) : 0;
                        const isSelected = draft.chipFilter === String(star);
                        return `
                            <button type="button" onclick="toggleFeedbackStarFilter('${targetType}', ${star})"
                                class="gp-bar-row ${isSelected ? 'is-selected' : ''}" title="Lọc bài đánh giá ${star} sao (${cnt})">
                                <span class="w-7 text-xs font-bold text-slate-700 inline-flex items-center justify-end gap-1 shrink-0">${star} <i class="fa-solid fa-star text-amber-400 text-[10px]"></i></span>
                                <div class="gp-bar-track">
                                    <div class="gp-bar-fill" style="width:${pct}%"></div>
                                </div>
                                <span class="w-14 text-right text-[11px] font-mono text-slate-500 shrink-0">${pct}% (${cnt})</span>
                            </button>
                        `;
                    }).join('')}
                </div>
            </div>

            <!-- CH Play "Rate this topic" Trigger Strip -->
            ${rateTriggerHtml}

            <!-- CH Play Filter Chips + Sort + Search -->
            ${totalCount > 0 ? `
                <div class="pb-4 mb-4 border-b border-slate-100 space-y-3">
                    <div class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                        ${[
                            ['all', 'Tất cả'],
                            ['positive', 'Tích cực'],
                            ['critical', 'Tiêu cực'],
                            ['with_image', 'Có hình ảnh'],
                            ['5', '5 ★'],
                            ['4', '4 ★'],
                            ['3', '3 ★'],
                            ['2', '2 ★'],
                            ['1', '1 ★']
                        ].map(([ck, clbl]) => `
                            <button type="button" onclick="setChPlayChipFilter('${targetType}', '${ck}')"
                                class="gp-chip ${draft.chipFilter === ck ? 'is-active' : ''}">
                                ${clbl}
                            </button>
                        `).join('')}
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="relative flex-1 sm:max-w-xs">
                            <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                            <input id="fb-search-${targetType}" type="text" value="${escapeHtml(draft.search || '')}" oninput="onFeedbackListSearch('${targetType}', this.value)"
                                placeholder="Tìm kiếm trong bài đánh giá..."
                                class="w-full pl-9 pr-3.5 py-2 rounded-full border border-slate-200 bg-slate-50 focus:bg-white text-xs outline-none focus:border-brand-500 transition-colors">
                        </div>
                        <div class="flex items-center gap-2 text-xs">
                            <span class="text-slate-400 font-semibold hidden sm:inline">Sắp xếp theo:</span>
                            <select onchange="setFeedbackListSort('${targetType}', this.value)"
                                class="px-3.5 py-2 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:border-brand-500 cursor-pointer">
                                <option value="relevant" ${draft.sort === 'relevant' ? 'selected' : ''}>Phù hợp nhất</option>
                                <option value="newest" ${draft.sort === 'newest' ? 'selected' : ''}>Mới nhất</option>
                                <option value="highest" ${draft.sort === 'highest' ? 'selected' : ''}>Đánh giá cao nhất</option>
                                <option value="lowest" ${draft.sort === 'lowest' ? 'selected' : ''}>Đánh giá thấp nhất</option>
                            </select>
                        </div>
                    </div>
                </div>
            ` : ''}

            <!-- CH Play Reviews Cards List -->
            <div class="space-y-3.5">
                ${filtered.length === 0 ? `
                    <div class="py-10 px-4 text-center rounded-2xl bg-slate-50/70 border border-dashed border-slate-200">
                        <div class="w-11 h-11 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center text-lg mx-auto mb-2">
                            <i class="fa-regular fa-star"></i>
                        </div>
                        <div class="text-sm font-bold text-slate-700">
                            ${totalCount === 0 ? 'Chưa có bài đánh giá nào' : 'Không tìm thấy bài đánh giá phù hợp'}
                        </div>
                        <p class="text-xs text-slate-400 mt-1">
                            ${totalCount === 0 ? 'Hoàn thành 1 lượt ôn tập chủ đề này để trở thành người đánh giá đầu tiên!' : 'Thử chọn lại bộ lọc sao hoặc xóa từ khóa tìm kiếm.'}
                        </p>
                    </div>
                ` : filtered.map(fb => renderFeedbackItemHtml(fb, false)).join('')}
            </div>
        </div>
    `;

    if (activeElId === `fb-search-${targetType}`) {
        const sEl = document.getElementById(activeElId);
        if (sEl) {
            sEl.focus();
            if (activeSelStart !== null) sEl.setSelectionRange(activeSelStart, activeSelStart);
        }
    }
}

export function renderFeedbackItemHtml(fb, showTargetLink = false) {
    const isResolved = fb.status === 'resolved';
    const canManage = canManageFeedback(fb);
    const canDel = canDeleteFeedback(fb);
    const isMine = state.currentUser && fb.userId === state.currentUser.id;
    const topic = state.appTopics.find(t => t.id === fb.targetId);
    const isTopicOwner = Boolean(topic && topic.ownerId === fb.userId);
    const liveUser = state.appUsers.find(u => u.id === fb.userId);
    const displayName = liveUser?.displayName || fb.displayName || 'Học viên';
    const avatarUrl = liveUser?.avatarUrl || fb.avatarUrl || '';
    const initial = displayName.charAt(0).toUpperCase();

    const images = getFeedbackImages(fb);
    const tags = Array.isArray(fb.tags) ? fb.tags : [];
    const likes = getFeedbackLikesList(fb);
    const dislikes = getFeedbackDislikesList(fb);
    const hasLiked = Boolean(state.currentUser && likes.includes(state.currentUser.id));
    const hasDisliked = Boolean(state.currentUser && dislikes.includes(state.currentUser.id));

    const nestedComments = Array.isArray(fb.comments) ? fb.comments : [];
    const isRepliesOpen = Boolean(fbDraftState.topic.openReplies[fb.id]);
    const isReplyingHere = fbDraftState.topic.activeReplyBox === fb.id;
    const isMenuOpen = fbDraftState.topic.openMenuId === fb.id;
    const hasMenuActions = isMine || canManage || canDel;

    return `
        <div class="gp-review-card ${fb.pinned ? 'is-pinned' : ''}">
            <!-- Row 1: Avatar + Name + Badges + 3-Dot Menu -->
            <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                    <button type="button" onclick="openAuthorProfile('${escapeJs(fb.userId)}', '${escapeJs(displayName)}')"
                        class="w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-indigo-600 text-white font-extrabold text-xs flex items-center justify-center overflow-hidden shrink-0 shadow-2xs hover:opacity-90 transition-opacity">
                        ${avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="Avatar" class="w-full h-full object-cover">` : escapeHtml(initial)}
                    </button>
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" onclick="openAuthorProfile('${escapeJs(fb.userId)}', '${escapeJs(displayName)}')"
                                class="text-sm font-extrabold text-slate-900 hover:text-brand-600 hover:underline truncate">
                                ${escapeHtml(displayName)}
                            </button>
                            ${isTopicOwner ? '<span class="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">Tác giả</span>' : ''}
                            ${fb.reviewerStats?.bestAcc ? `<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold"><i class="fa-solid fa-circle-check text-[9px] mr-0.5"></i>Đã ôn (${fb.reviewerStats.bestAcc}%)</span>` : ''}
                            ${fb.pinned ? '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold"><i class="fa-solid fa-thumbtack mr-0.5"></i>Nổi bật</span>' : ''}
                            ${isResolved ? '<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">Đã xử lý</span>' : ''}
                        </div>
                    </div>
                </div>

                ${hasMenuActions ? `
                    <div class="relative gp-menu-wrap shrink-0">
                        <button type="button" data-fbmenubtn="${escapeHtml(fb.id)}" onclick="toggleFeedbackItemMenu(event, '${escapeJs(fb.id)}')"
                            class="gp-menu-btn ${isMenuOpen ? 'is-open' : ''}" title="Tùy chọn">
                            <i class="fa-solid fa-ellipsis-vertical text-sm"></i>
                        </button>
                        <div data-fbmenu="${escapeHtml(fb.id)}" class="gp-menu-popover ${isMenuOpen ? '' : 'hidden'}">
                            ${isMine ? `
                                <button type="button" onclick="openFeedbackEditModal('${escapeJs(fb.id)}')" class="gp-menu-item">
                                    <i class="fa-solid fa-pen text-xs text-slate-500 w-4"></i>
                                    <span>Chỉnh sửa đánh giá</span>
                                </button>
                            ` : ''}
                            ${canManage ? `
                                <button type="button" onclick="openFeedbackReplyModal('${escapeJs(fb.id)}')" class="gp-menu-item">
                                    <i class="fa-solid fa-reply text-xs text-brand-600 w-4"></i>
                                    <span>Phản hồi của tác giả</span>
                                </button>
                                <button type="button" onclick="toggleFeedbackPin('${escapeJs(fb.id)}')" class="gp-menu-item">
                                    <i class="fa-solid fa-thumbtack text-xs text-amber-500 w-4"></i>
                                    <span>${fb.pinned ? 'Bỏ ghim nổi bật' : 'Ghim nổi bật'}</span>
                                </button>
                                <button type="button" onclick="toggleFeedbackStatus('${escapeJs(fb.id)}')" class="gp-menu-item">
                                    <i class="fa-solid ${isResolved ? 'fa-rotate-left text-amber-500' : 'fa-circle-check text-emerald-600'} text-xs w-4"></i>
                                    <span>${isResolved ? 'Mở lại chờ xử lý' : 'Đánh dấu đã xử lý'}</span>
                                </button>
                            ` : ''}
                            ${canDel ? `
                                <button type="button" onclick="confirmDeleteFeedback('${escapeJs(fb.id)}')" class="gp-menu-item is-danger">
                                    <i class="fa-regular fa-trash-can text-xs w-4"></i>
                                    <span>Xóa bài đánh giá</span>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                ` : ''}
            </div>

            <!-- Row 2: Golden Stars + CH Play Date -->
            <div class="flex flex-wrap items-center gap-2 mt-2">
                ${renderStarsReadonly(fb.rating, 'text-xs', 'text-amber-400')}
                <span class="text-xs text-slate-400 font-medium">
                    ${formatChPlayDate(fb.createdAt)}${fb.editedAt ? ' · Đã chỉnh sửa' : ''}
                </span>
            </div>

            ${showTargetLink ? `
                <div class="mt-2 flex items-center gap-1.5 text-xs">
                    <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold text-[10px]">Chủ đề</span>
                    <button type="button" onclick="openFeedbackTarget('${fb.targetType}', '${escapeJs(fb.targetId)}')"
                        class="font-bold text-brand-600 hover:underline truncate text-left">
                        ${escapeHtml(fb.targetTitle || fb.targetId)} <i class="fa-solid fa-arrow-up-right-from-square text-[10px] ml-0.5"></i>
                    </button>
                </div>
            ` : ''}

            <!-- Quick Tags if selected -->
            ${tags.length > 0 ? `
                <div class="mt-2 flex flex-wrap items-center gap-1.5">
                    ${tags.map(tg => `
                        <span class="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 text-[11px] font-semibold">
                            ${escapeHtml(tg)}
                        </span>
                    `).join('')}
                </div>
            ` : ''}

            <!-- Attached Vocab Word Pill -->
            ${fb.wordRef?.en ? `
                <div class="mt-2">
                    <div class="fb-word-pill">
                        <button type="button" onclick="speakText('${escapeJs(fb.wordRef.en)}')" class="fb-word-pill-speak" title="Nghe phát âm">
                            <i class="fa-solid fa-volume-high"></i>
                        </button>
                        <span class="font-extrabold">${escapeHtml(fb.wordRef.en)}</span>
                        ${fb.wordRef.vi ? `<span class="opacity-85 truncate">— ${escapeHtml(fb.wordRef.vi)}</span>` : ''}
                    </div>
                </div>
            ` : ''}

            <!-- Row 3: Review Body Text -->
            ${fb.content ? `<p class="text-sm text-slate-700 mt-2.5 whitespace-pre-line leading-relaxed break-words">${escapeHtml(fb.content)}</p>` : ''}

            <!-- Attached Images -->
            ${images.length > 0 ? `
                <div class="mt-2.5 flex flex-wrap gap-2">
                    ${images.map(url => `
                        <img src="${escapeHtml(url)}" alt="Ảnh đính kèm" onclick="openRuleChatLightbox('${escapeJs(url)}')"
                            class="h-28 w-auto max-w-[210px] rounded-xl border border-slate-200 cursor-zoom-in hover:opacity-95 object-cover">
                    `).join('')}
                </div>
            ` : ''}

            <!-- Row 4: Like + Dislike + Bình luận -->
            <div class="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                    <button type="button" onclick="toggleFeedbackLike('${escapeJs(fb.id)}')"
                        class="gp-helpful-btn ${hasLiked ? 'is-active' : ''}" title="Thích">
                        <i class="fa-${hasLiked ? 'solid' : 'regular'} fa-thumbs-up text-xs"></i>
                        <span>${likes.length > 0 ? likes.length : 'Thích'}</span>
                    </button>
                    <button type="button" onclick="toggleFeedbackDislike('${escapeJs(fb.id)}')"
                        class="gp-helpful-btn ${hasDisliked ? 'is-dislike-active' : ''}" title="Không thích">
                        <i class="fa-${hasDisliked ? 'solid' : 'regular'} fa-thumbs-down text-xs"></i>
                        ${dislikes.length > 0 ? `<span>${dislikes.length}</span>` : ''}
                    </button>
                </div>

                <div class="flex items-center gap-2">
                    ${nestedComments.length > 0 ? `
                        <button type="button" onclick="toggleFeedbackRepliesList('${escapeJs(fb.id)}')"
                            class="gp-helpful-btn ${isRepliesOpen ? 'is-active' : ''}">
                            <i class="fa-regular fa-comments text-xs"></i>
                            <span>${nestedComments.length} bình luận</span>
                        </button>
                    ` : ''}
                    <button type="button" onclick="openInlineFeedbackReply('${escapeJs(fb.id)}', '${escapeJs(displayName)}')"
                        class="gp-helpful-btn">
                        <i class="fa-regular fa-comment-dots text-xs"></i>
                        <span>Bình luận</span>
                    </button>
                </div>
            </div>

            <!-- Row 5: CH Play Official Developer / Author Response Card -->
            ${fb.replyText ? `
                <div class="gp-dev-reply">
                    <div class="flex items-center justify-between gap-2 mb-1">
                        <span class="text-xs font-extrabold text-brand-700 flex items-center gap-1.5">
                            <i class="fa-solid fa-reply"></i>
                            <span>${escapeHtml(fb.replyBy || 'Phản hồi của tác giả')}</span>
                        </span>
                        <span class="text-[11px] text-slate-400">${formatChPlayDate(fb.repliedAt)}</span>
                    </div>
                    <p class="text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed">${escapeHtml(fb.replyText)}</p>
                </div>
            ` : ''}

            <!-- Inline Comment Composer -->
            ${isReplyingHere ? `
                <form onsubmit="handleSubmitFeedbackComment(event, '${escapeJs(fb.id)}')" class="mt-3 pl-3.5 border-l-2 border-brand-500 space-y-2 animate-fade-in">
                    <input id="fb-cmt-input-${escapeHtml(fb.id)}" type="text" maxlength="450" required
                        value="${escapeHtml(fbDraftState.topic.replyDraftText || '')}"
                        oninput="onInlineReplyInput(this, '${escapeJs(fb.id)}')"
                        placeholder="Viết bình luận phản hồi bài đánh giá..."
                        class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs outline-none focus:border-brand-600">
                    <div class="flex items-center justify-end gap-2">
                        <button type="button" onclick="cancelInlineFeedbackReply()" class="px-3 py-1 rounded-full text-xs font-bold text-slate-500 hover:bg-slate-100">Hủy</button>
                        <button type="submit" id="fb-cmt-submit-${escapeHtml(fb.id)}" ${(fbDraftState.topic.replyDraftText || '').trim() ? '' : 'disabled'}
                            class="px-4 py-1 rounded-full bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white text-xs font-bold">
                            Gửi
                        </button>
                    </div>
                </form>
            ` : ''}

            <!-- Nested Discussion Comments with Like & Dislike -->
            ${(isRepliesOpen && nestedComments.length > 0) ? `
                <div class="mt-3 pl-3.5 border-l-2 border-slate-200 space-y-2.5 animate-fade-in">
                    ${nestedComments.map(c => {
                        const cUser = state.appUsers.find(u => u.id === c.userId);
                        const cName = cUser?.displayName || c.displayName || 'Học viên';
                        const cAv = cUser?.avatarUrl || c.avatarUrl || '';
                        const cLikes = Array.isArray(c.likes) ? c.likes : [];
                        const cDislikes = Array.isArray(c.dislikes) ? c.dislikes : [];
                        const cLiked = Boolean(state.currentUser && cLikes.includes(state.currentUser.id));
                        const cDisliked = Boolean(state.currentUser && cDislikes.includes(state.currentUser.id));
                        const canDelCmt = state.currentUser && (c.userId === state.currentUser.id || canManage);
                        return `
                            <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-start justify-between gap-2">
                                <div class="flex items-start gap-2.5 min-w-0 flex-1">
                                    <div class="w-7 h-7 rounded-full bg-brand-100 text-brand-700 font-extrabold text-[10px] flex items-center justify-center overflow-hidden shrink-0 mt-0.5">
                                        ${cAv ? `<img src="${escapeHtml(cAv)}" alt="Av" class="w-full h-full object-cover">` : escapeHtml(cName.charAt(0).toUpperCase())}
                                    </div>
                                    <div class="min-w-0 flex-1">
                                        <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                                            <span class="font-bold text-slate-800">${escapeHtml(cName)}</span>
                                            ${c.isOwner ? '<span class="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">Tác giả</span>' : ''}
                                            ${c.isAdmin && !c.isOwner ? '<span class="px-1.5 py-0.2 rounded bg-blue-100 text-brand-700 text-[9px] font-bold">Quản trị</span>' : ''}
                                            <span class="text-slate-400">· ${formatChPlayDate(c.createdAt)}</span>
                                        </div>
                                        <p class="text-xs text-slate-700 mt-1 whitespace-pre-line leading-relaxed break-words">${escapeHtml(c.text)}</p>
                                        <div class="flex items-center gap-1.5 mt-1.5 -ml-1">
                                            <button type="button" onclick="toggleFeedbackCommentLike('${escapeJs(fb.id)}', '${escapeJs(c.id)}')"
                                                class="gp-cmt-vote-btn ${cLiked ? 'is-liked' : ''}" title="Thích bình luận">
                                                <i class="fa-${cLiked ? 'solid' : 'regular'} fa-thumbs-up"></i>
                                                ${cLikes.length > 0 ? `<span>${cLikes.length}</span>` : ''}
                                            </button>
                                            <button type="button" onclick="toggleFeedbackCommentDislike('${escapeJs(fb.id)}', '${escapeJs(c.id)}')"
                                                class="gp-cmt-vote-btn ${cDisliked ? 'is-disliked' : ''}" title="Không thích bình luận">
                                                <i class="fa-${cDisliked ? 'solid' : 'regular'} fa-thumbs-down"></i>
                                                ${cDislikes.length > 0 ? `<span>${cDislikes.length}</span>` : ''}
                                            </button>
                                            <button type="button" onclick="openInlineFeedbackReply('${escapeJs(fb.id)}', '${escapeJs(cName)}')"
                                                class="gp-cmt-vote-btn">
                                                Trả lời
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                ${canDelCmt ? `
                                    <button type="button" onclick="deleteFeedbackComment('${escapeJs(fb.id)}', '${escapeJs(c.id)}')" class="text-slate-400 hover:text-rose-500 p-1 shrink-0" title="Xóa bình luận">
                                        <i class="fa-solid fa-xmark text-[11px]"></i>
                                    </button>
                                ` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            ` : ''}
        </div>
    `;
}

window.renderTopicFeedbackBox = function(topicId) {
    renderFeedbackSection('topic-feedback-section', 'topic', topicId, 'Xếp hạng và bài đánh giá');
};

window.openFeedbackReplyModal = function(fbId) {
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !canManageFeedback(fb)) {
        showToast('Bạn không có quyền phản hồi đánh giá này!', 'error');
        return;
    }
    fbDraftState.topic.openMenuId = null;
    document.getElementById('fb-reply-id').value = fb.id;
    const wordNote = fb.wordRef?.en ? ` [Từ: ${fb.wordRef.en}]` : '';
    document.getElementById('fb-reply-quote').textContent = `${fb.displayName}${wordNote}: “${fb.content || '[Đánh giá sao]'}”`;
    document.getElementById('fb-reply-text').value = fb.replyText || '';
    document.getElementById('fb-reply-resolve').checked = true;
    document.getElementById('fb-reply-modal').classList.remove('hidden');
    setTimeout(() => document.getElementById('fb-reply-text')?.focus(), 50);
};

window.handleSaveFeedbackReply = async function(e) {
    e.preventDefault();
    const fbId = document.getElementById('fb-reply-id').value;
    const replyText = document.getElementById('fb-reply-text').value.trim();
    const markResolved = document.getElementById('fb-reply-resolve').checked;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !replyText || !canManageFeedback(fb)) return;

    await saveFeedbackDoc({
        ...fb,
        replyText,
        replyBy: state.currentUser.displayName || state.currentUser.username,
        repliedAt: new Date().toISOString(),
        status: markResolved ? 'resolved' : fb.status
    });
    closeModal('fb-reply-modal');
    showToast('Đã đăng phản hồi của tác giả!', 'success');
    refreshFeedbackViews();
};

window.toggleFeedbackStatus = async function(fbId) {
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !canManageFeedback(fb)) return;
    fbDraftState.topic.openMenuId = null;
    const nextStatus = fb.status === 'resolved' ? 'open' : 'resolved';
    await saveFeedbackDoc({ ...fb, status: nextStatus });
    showToast(nextStatus === 'resolved' ? 'Đã đánh dấu xử lý xong!' : 'Đã mở lại trạng thái chờ xử lý.', 'info');
    refreshFeedbackViews();
};

window.confirmDeleteFeedback = function(fbId) {
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !canDeleteFeedback(fb)) return;
    fbDraftState.topic.openMenuId = null;
    openConfirmModal(
        'Xóa bài đánh giá?',
        'Bạn có chắc chắn muốn xóa bài đánh giá này khỏi hệ thống?',
        async () => {
            await deleteFeedbackDoc(fbId);
            showToast('Đã xóa bài đánh giá.', 'success');
            refreshFeedbackViews();
        }
    );
};

window.openFeedbackTarget = function(targetType, targetId) {
    if (targetType === 'topic') {
        openTopicDetail(targetId);
    } else {
        state.activeRuleId = targetId;
        state.rulesSearchQuery = '';
        state.activeRuleGroupFilter = 'all';
        state.rulesDisplayMode = 'lesson';
        state.activeRuleDetailTab = 'theory';
        navigateTo('rules');
    }
};

export function refreshFeedbackViews() {
    if (state.currentView === 'topic-detail' && currentTopicId) renderTopicFeedbackBox(currentTopicId);
    if (state.currentView === 'admin' && state.currentAdminTab === 'feedbacks') renderAdminFeedbacks();
}

// ---------------- BONG BÓNG MESSENGER & HỘP THƯ ADMIN V6 ----------------
const RC_EMOJIS = [
    '😀', '😊', '🥰', '😂', '🤔', '😅', '🙌', '👏',
    '👍', '❤️', '🔥', '✨', '🎉', '🙏', '💡', '📌',
    '🐛', '✅', '❌', '❓', '📖', '🎯', '🚀', '💯'
];

const RC_STICKERS = [
    { id: 'st_thanks', emoji: '🙏', label: 'Cảm ơn nhiều!' },
    { id: 'st_fire',   emoji: '🔥', label: 'Quá đỉnh!' },
    { id: 'st_study',  emoji: '📚', label: 'Đang cày từ!' },
    { id: 'st_bug',    emoji: '🐛', label: 'Bắt được lỗi!' },
    { id: 'st_ok',     emoji: '✅', label: 'Đã rõ ạ!' },
    { id: 'st_idea',   emoji: '💡', label: 'Ý tưởng hay!' }
];

const RC_THEMES = {
    messenger: { label: 'Messenger', primary: '#0084ff', bubble: 'linear-gradient(180deg, #0099ff 0%, #0084ff 100%)', avatar: 'linear-gradient(135deg, #0084ff 0%, #006aff 52%, #a033ff 100%)' },
    galaxy:    { label: 'Tím Galaxy', primary: '#7c3aed', bubble: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)', avatar: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)' },
    cherry:    { label: 'Hồng Cherry', primary: '#e11d48', bubble: 'linear-gradient(135deg, #f43f5e 0%, #ec4899 100%)', avatar: 'linear-gradient(135deg, #e11d48 0%, #db2777 100%)' },
    emerald:   { label: 'Xanh Ngọc', primary: '#059669', bubble: 'linear-gradient(135deg, #10b981 0%, #0d9488 100%)', avatar: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)' },
    sunset:    { label: 'Hoàng Hôn', primary: '#ea580c', bubble: 'linear-gradient(135deg, #f97316 0%, #ef4444 100%)', avatar: 'linear-gradient(135deg, #f97316 0%, #e11d48 100%)' }
};

const RC_QUICK_REACTIONS = ['👍', '❤️', '😄', '🙏'];

const RC_TICKET_STATUS_META = {
    open:       { label: 'Chờ phản hồi',  icon: 'fa-circle-dot',   cls: 'bg-amber-50 text-amber-700 border-amber-200/80' },
    processing: { label: 'Đang xử lý',    icon: 'fa-spinner',      cls: 'bg-sky-50 text-sky-700 border-sky-200/80' },
    resolved:   { label: 'Đã giải quyết', icon: 'fa-circle-check', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' }
};

const DEFAULT_AUTO_REPLY_CONFIG = {
    enabled: true,
    botTitle: 'CSKH',
    botStatus: 'CSKH đang hoạt động',
    greetingText: 'Xin chào {name}! 👋 CSKH VocaFlow có thể giúp gì cho bạn hôm nay? Chọn gợi ý câu hỏi bên dưới hoặc nhắn trực tiếp nhé!',
    greetingImageUrl: '',
    autoReplyOnMessage: true,
    autoReplyCooldown: 'day', // 'day' | '30m' | 'always'
    autoReplyText: 'Cảm ơn {name} đã nhắn cho CSKH! 🙏 Tụi mình đã tiếp nhận tin nhắn và sẽ phản hồi bạn trong giây lát nhé.',
    autoReplyImageUrl: '',
    flows: [
        {
            id: 'rule_bug',
            enabled: true,
            title: 'Phát hiện lỗi bài học / từ vựng',
            category: 'bug',
            routeTo: 'content',
            attachMode: 'rule',
            keywords: 'lỗi, sai, bug, chính tả, đáp án',
            autoUserText: 'Chào CSKH, mình phát hiện có lỗi ở bài học / từ vựng ạ!',
            autoBotReply: 'Chào {name}, cảm ơn bạn đã báo lỗi cho CSKH nhé! 🙏\n---\nBạn cho CSKH biết **tên bài và chỗ bạn thấy sai** nhé — bạn cũng có thể gửi kèm ảnh chụp màn hình để CSKH kiểm tra nhanh nha 📷!',
            autoBotImageUrl: '',
            placeholder: 'Nhập chỗ bạn phát hiện lỗi hoặc dán ảnh vào đây...'
        },
        {
            id: 'topic_abuse',
            enabled: true,
            title: 'Báo cáo chủ đề vi phạm / xúc phạm',
            category: 'abuse',
            routeTo: 'moderation',
            attachMode: 'topic',
            keywords: 'vi phạm, xúc phạm, tục, spam, báo cáo',
            autoUserText: 'Mình muốn báo cáo một chủ đề có từ ngữ vi phạm / xúc phạm!',
            autoBotReply: 'Cảm ơn {name} đã báo cáo kịp thời để giữ cộng đồng VocaFlow văn minh! 🛡️\n---\nBạn ghi **tên hoặc mã chia sẻ chủ đề vi phạm** và nội dung cần xử lý để bộ phận kiểm duyệt xem ngay nhé!',
            autoBotImageUrl: '',
            placeholder: 'Nhập tên/mã chủ đề và nội dung vi phạm...'
        },
        {
            id: 'rule_question',
            enabled: true,
            title: 'Thắc mắc bài học / cần giải thích thêm',
            category: 'question',
            routeTo: 'content',
            attachMode: 'rule',
            keywords: 'thắc mắc, giải thích, không hiểu, hỏi bài, ngữ pháp',
            autoUserText: 'Mình có thắc mắc về bài học, nhờ CSKH giải thích giúp mình với ạ!',
            autoBotReply: 'CSKH nghe đây {name} ơi! 📖\n---\nBạn đang vướng ở **bài Quy tắc nào** hoặc **câu bài tập nào**? Cứ nhắn cụ thể (hoặc gửi ảnh câu hỏi) để CSKH hỗ trợ ngay nhé!',
            autoBotImageUrl: '',
            placeholder: 'Nhập câu hỏi hoặc phần bạn chưa hiểu...'
        },
        {
            id: 'feature_idea',
            enabled: true,
            title: 'Góp ý tính năng / thêm bài học mới',
            category: 'suggestion',
            routeTo: 'content',
            attachMode: 'none',
            keywords: 'góp ý, đề xuất, tính năng, thêm bài',
            autoUserText: 'Mình muốn góp ý thêm tính năng / bài học mới cho VocaFlow!',
            autoBotReply: 'Rất vui khi nhận được góp ý từ {name}! 💡\n---\nBạn muốn VocaFlow bổ sung **tính năng gì** hoặc **bài học / Quy tắc** nào? Chia sẻ chi tiết bên dưới nha!',
            autoBotImageUrl: '',
            placeholder: 'Chia sẻ ý tưởng hoặc bài học bạn muốn thêm...'
        },
        {
            id: 'guide_score',
            enabled: true,
            title: 'Cách tính điểm BXH & chia sẻ chủ đề',
            category: 'question',
            routeTo: 'content',
            attachMode: 'none',
            keywords: 'bxh, bảng xếp hạng, tính điểm, chia sẻ, share',
            autoUserText: 'CSKH cho mình hỏi cách tính điểm BXH và cách chia sẻ chủ đề với ạ!',
            autoBotReply: 'Về **Bảng xếp hạng (BXH)**:\n• **100đ** mỗi câu đúng + thưởng chính xác (tối đa **100đ**) + thưởng tốc độ (tối đa **150đ**).\n• Chỉ lượt ôn đủ toàn bộ từ của chủ đề mới ghi kỷ lục nhé!\n---\nVề **Chia sẻ chủ đề**: Mở chủ đề → bấm **Chia sẻ** → bật Công khai hoặc gửi **Mã chia sẻ / Copy link** cho bạn bè là học chung được liền 🚀',
            autoBotImageUrl: '',
            placeholder: 'Bạn còn thắc mắc gì thêm cứ nhắn CSKH nhé...'
        }
    ],
    quickReplies: [
        'Cảm ơn bạn đã báo! CSKH đã tiếp nhận và đang kiểm tra ngay nhé 🙌',
        'CSKH đã sửa lỗi ở bài Quy tắc xong rồi, bạn tải lại trang xem giúp nhé ✅',
        'Cảm ơn bạn đã báo cáo! CSKH đã kiểm duyệt và xử lý nội dung vi phạm rồi nhé 🛡️',
        'Bạn chụp ảnh màn hình chỗ đó rồi nhấn Ctrl+V dán vào đây giúp CSKH nhé 📷',
        'Cảm ơn góp ý siêu hữu ích của bạn! CSKH đã ghi nhận cho bản cập nhật tới 💡'
    ]
};

const RC_FAQ_PRESETS = [];

export function getRuleChatConfig() {
    const cfg = state.appRuleChatConfig && typeof state.appRuleChatConfig === 'object' ? state.appRuleChatConfig : {};
    const flows = Array.isArray(cfg.flows) && cfg.flows.length > 0 ? cfg.flows : DEFAULT_AUTO_REPLY_CONFIG.flows;
    const quickReplies = Array.isArray(cfg.quickReplies) && cfg.quickReplies.length > 0 ? cfg.quickReplies : DEFAULT_AUTO_REPLY_CONFIG.quickReplies;
    return {
        enabled: cfg.enabled !== false,
        botTitle: (cfg.botTitle || DEFAULT_AUTO_REPLY_CONFIG.botTitle).trim(),
        botStatus: (cfg.botStatus || DEFAULT_AUTO_REPLY_CONFIG.botStatus).trim(),
        greetingText: (cfg.greetingText || DEFAULT_AUTO_REPLY_CONFIG.greetingText).trim(),
        greetingImageUrl: typeof cfg.greetingImageUrl === 'string' ? cfg.greetingImageUrl : '',
        autoReplyOnMessage: cfg.autoReplyOnMessage !== false,
        autoReplyCooldown: ['day', '30m', 'always'].includes(cfg.autoReplyCooldown) ? cfg.autoReplyCooldown : 'day',
        autoReplyText: typeof cfg.autoReplyText === 'string' ? cfg.autoReplyText : DEFAULT_AUTO_REPLY_CONFIG.autoReplyText,
        autoReplyImageUrl: typeof cfg.autoReplyImageUrl === 'string' ? cfg.autoReplyImageUrl : '',
        flows,
        quickReplies
    };
}

export function canEditAutoReplyConfig(user = state.currentUser) {
    return isAdminUser(user) || hasPerm('content', user);
}

export async function saveRuleChatConfigDoc(cfgObj) {
    if (!canEditAutoReplyConfig()) return;
    setSaveStatus('saving');
    state.appRuleChatConfig = {
        ...cfgObj,
        updatedBy: state.currentUser?.displayName || state.currentUser?.username || 'Admin',
        updatedAt: new Date().toISOString()
    };
    safeStorage.set(LS_KEYS.RULE_CHAT_CONFIG, state.appRuleChatConfig);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chat_config', 'default');
            await setDoc(ref, state.appRuleChatConfig, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveRuleChatConfigDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

const ruleChatState = {
    isOpen: false,
    isExpanded: true,
    showContextBar: false,
    showSuggestions: false,
    suggestionsTab: 'flows',
    expandedFaqId: null,
    showEmoji: false,
    showPlusMenu: false,
    emojiTab: 'emoji',
    showThemeDrawer: false,
    showMsgSearch: false,
    msgSearchQuery: '',
    soundEnabled: true,
    autoSendImage: (safeStorage.get('vocaflow_chat_auto_send_img_v1') !== false),
    selectedRuleId: '',
    selectedTopicId: '',
    category: 'suggestion',
    activeFlowId: null,
    isBotTyping: false,
    adminActiveThreadId: null,
    adminFilter: 'all',
    showStaffNote: false,
    replyTo: { popup: null, admin: null },
    editingMsg: { popup: null, admin: null },
    pendingImage: { popup: '', admin: '' },
    uploadTarget: 'popup',
    localBotNotices: []
};

let autoReplyDraft = null;
let lastTypingEmitAt = 0;
let typingStopTimer = null;
let remoteTypingRefreshTimer = null;

export function isRuleChatStaff(user = state.currentUser) {
    return isAdminUser(user) || hasPerm('content', user) || hasPerm('moderation', user);
}

export function getThreadMeta(threadUserId) {
    const raw = (state.appRuleChatMeta && state.appRuleChatMeta[threadUserId]) || {};
    return {
        status: raw.status || 'open',
        pinned: Boolean(raw.pinned),
        rating: Number(raw.rating) || 0,
        ratedAt: raw.ratedAt || '',
        theme: RC_THEMES[raw.theme] ? raw.theme : 'messenger',
        pinnedMessageId: raw.pinnedMessageId || '',
        staffNote: raw.staffNote || '',
        typingUserAt: Number(raw.typingUserAt) || 0,
        typingStaffAt: Number(raw.typingStaffAt) || 0,
        typingStaffName: raw.typingStaffName || '',
        updatedBy: raw.updatedBy || '',
        updatedAt: raw.updatedAt || ''
    };
}

export async function saveRuleChatMetaDoc(threadUserId, patchObj) {
    if (!threadUserId) return;
    setSaveStatus('saving');
    const merged = {
        ...getThreadMeta(threadUserId),
        ...patchObj,
        threadUserId,
        updatedAt: new Date().toISOString()
    };
    state.appRuleChatMeta[threadUserId] = merged;
    safeStorage.set(LS_KEYS.RULE_CHAT_META, state.appRuleChatMeta);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chat_meta', threadUserId);
            await setDoc(ref, merged, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveRuleChatMetaDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function saveRuleChatMessageDoc(msgObj) {
    setSaveStatus('saving');
    const idx = state.appRuleChats.findIndex(m => m.id === msgObj.id);
    if (idx >= 0) state.appRuleChats[idx] = msgObj;
    else state.appRuleChats.push(msgObj);
    state.appRuleChats.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    safeStorage.set(LS_KEYS.RULE_CHATS, state.appRuleChats);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chats', msgObj.id);
            await setDoc(ref, msgObj, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveRuleChatMessageDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function deleteRuleChatMessageDoc(msgId) {
    setSaveStatus('saving');
    state.appRuleChats = state.appRuleChats.filter(m => m.id !== msgId);
    safeStorage.set(LS_KEYS.RULE_CHATS, state.appRuleChats);

    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chats', msgId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteRuleChatMessageDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export function canStaffViewThread(threadObj, user = state.currentUser) {
    if (!user || !threadObj) return false;
    if (isAdminUser(user)) return true;
    const canContent = hasPerm('content', user);
    const canMod = hasPerm('moderation', user);
    if (canContent && canMod) return true;
    if (canContent) return true;
    if (canMod) return threadObj.hasAbuseReport;
    return false;
}

export function getRuleChatThreads(respectRoleFilter = true) {
    const map = new Map();
    state.appRuleChats.forEach(m => {
        if (!m || !m.threadUserId) return;
        let th = map.get(m.threadUserId);
        if (!th) {
            const liveU = state.appUsers.find(u => u.id === m.threadUserId);
            const meta = getThreadMeta(m.threadUserId);
            th = {
                threadUserId: m.threadUserId,
                displayName: liveU?.displayName || m.threadUserName || 'Học viên',
                username: liveU?.username || m.threadUsername || '',
                avatarUrl: liveU?.avatarUrl || '',
                messages: [],
                unreadForStaff: 0,
                unreadForUser: 0,
                hasAbuseReport: false,
                status: meta.status,
                pinned: meta.pinned,
                rating: meta.rating,
                staffNote: meta.staffNote,
                lastMsg: null
            };
            map.set(m.threadUserId, th);
        }
        th.messages.push(m);
        th.lastMsg = m;
        if (m.category === 'abuse' || m.routeTo === 'moderation' || m.topicId) th.hasAbuseReport = true;
        if (!m.isStaff && !m.isAutoBot && !m.readByStaff) th.unreadForStaff++;
        if (m.isStaff && !m.isAutoBot && !m.readByUser) th.unreadForUser++;
    });

    let list = Array.from(map.values());
    if (respectRoleFilter && isRuleChatStaff()) list = list.filter(th => canStaffViewThread(th));

    return list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.lastMsg?.createdAt || 0).getTime() - new Date(a.lastMsg?.createdAt || 0).getTime();
    });
}

export function getRuleChatUnreadCountForCurrentUser() {
    if (!state.currentUser) return 0;
    if (isRuleChatStaff()) return getRuleChatThreads(true).reduce((sum, th) => sum + th.unreadForStaff, 0);
    return state.appRuleChats.filter(m => m.threadUserId === state.currentUser.id && m.isStaff && !m.isAutoBot && !m.readByUser).length;
}

export function notifyIncomingRuleChat(msg) {
    if (!ruleChatState.soundEnabled) return;
    if (typeof playSfx === 'function') playSfx('tick', 2);
    const isStaff = isRuleChatStaff();
    if (isStaff || !ruleChatState.isOpen) {
        const who = (!isStaff && msg.isStaff) ? 'CSKH' : (msg.senderName || (msg.isStaff ? 'CSKH' : 'Học viên'));
        const snippet = (msg.sticker ? `${msg.sticker.emoji} ${msg.sticker.label}` : (msg.text || (msg.imageUrl ? 'Đã gửi hình ảnh 📷' : ''))).slice(0, 60);
        showToast(`💬 ${who}: ${snippet}`, 'info');
    }
}

window.toggleRuleChatSound = function() {
    ruleChatState.soundEnabled = !ruleChatState.soundEnabled;
    safeStorage.set(LS_KEYS.CHAT_SOUND, ruleChatState.soundEnabled);
    updateRuleChatSoundIcon();
    showToast(ruleChatState.soundEnabled ? 'Đã bật tiếng báo tin nhắn mới.' : 'Đã tắt tiếng báo tin nhắn.', 'info');
};

export function updateRuleChatSoundIcon() {
    const ic = document.getElementById('rc-sound-icon');
    if (ic) ic.className = ruleChatState.soundEnabled ? 'fa-solid fa-bell text-xs' : 'fa-solid fa-bell-slash text-xs opacity-60';
    const pIc = document.getElementById('rc-plus-sound-icon');
    const pLbl = document.getElementById('rc-plus-sound-label');
    if (pIc) pIc.className = ruleChatState.soundEnabled ? 'fa-solid fa-bell' : 'fa-solid fa-bell-slash opacity-60';
    if (pLbl) pLbl.textContent = ruleChatState.soundEnabled ? 'Âm báo tin nhắn: Bật' : 'Âm báo tin nhắn: Tắt';
}

window.toggleRuleChatPlusMenu = function(forceVal = null) {
    ruleChatState.showPlusMenu = (typeof forceVal === 'boolean') ? forceVal : !ruleChatState.showPlusMenu;
    const menu = document.getElementById('rc-plus-menu');
    const btn = document.getElementById('rc-plus-btn');
    if (menu) menu.classList.toggle('hidden', !ruleChatState.showPlusMenu);
    if (btn) btn.classList.toggle('is-open', ruleChatState.showPlusMenu);
    if (ruleChatState.showPlusMenu) {
        updateRuleChatSoundIcon();
        ruleChatState.showEmoji = false;
        document.getElementById('rc-emoji-drawer')?.classList.add('hidden');
    }
};

window.runRuleChatPlusTool = function(toolKey) {
    toggleRuleChatPlusMenu(false);
    if (toolKey === 'image') {
        triggerRuleChatImageUpload('popup');
    } else if (toolKey === 'sticker') {
        ensureRuleChatEmojiGrid();
        switchRuleChatEmojiTab('sticker');
        toggleRuleChatEmoji(true);
    } else if (toolKey === 'suggest') {
        toggleRuleChatSuggestions(true);
    } else if (toolKey === 'attach') {
        toggleRuleChatContextEditor(true);
    } else if (toolKey === 'theme') {
        toggleRuleChatThemeDrawer();
    } else if (toolKey === 'search') {
        toggleRuleChatMsgSearch(true);
    } else if (toolKey === 'sound') {
        toggleRuleChatSound();
    }
};

window.toggleRuleChatAutoSendImage = function() {
    ruleChatState.autoSendImage = !ruleChatState.autoSendImage;
    safeStorage.set('vocaflow_chat_auto_send_img_v1', ruleChatState.autoSendImage);
    updateAutoSendImageUI();
    showToast(
        ruleChatState.autoSendImage
            ? 'Đã bật Tự động gửi ảnh (chọn/dán/thả ảnh là gửi luôn)!'
            : 'Đã tắt Tự động gửi ảnh (xem trước ảnh rồi bấm gửi).',
        'info'
    );
};

export function updateAutoSendImageUI() {
    const isOn = ruleChatState.autoSendImage !== false;
    document.querySelectorAll('.rc-autoimg-toggle').forEach(btn => {
        btn.classList.toggle('is-on', isOn);
        const lbl = btn.querySelector('.rc-autoimg-label');
        if (lbl) lbl.textContent = isOn ? 'Tự gửi ảnh: Bật' : 'Tự gửi ảnh: Tắt';
    });
}

export async function processAndSendChatImages(filesList, surface = 'popup') {
    const imgFiles = Array.from(filesList || []).filter(f => f && f.type && f.type.startsWith('image/')).slice(0, 6);
    if (imgFiles.length === 0) {
        showToast('Vui lòng chọn tệp ảnh hợp lệ (PNG, JPG, WEBP...)', 'error');
        return;
    }

    const tgt = surface === 'admin' ? 'admin' : 'popup';
    const isAuto = (tgt === 'admin') && (ruleChatState.autoSendImage !== false);

    if (!isAuto) {
        try {
            const dataUrl = await compressChatImageFile(imgFiles[0], 820);
            ruleChatState.pendingImage[tgt] = dataUrl;
            syncRuleChatAttachmentPreview(tgt);
            showToast('Đã đính kèm ảnh! Bấm gửi để gửi tin nhắn.', 'success');
        } catch (err) {
            showToast(err?.message || 'Không thể xử lý ảnh này!', 'error');
        }
        return;
    }

    // Chế độ Tự động gửi ảnh: nén & gửi thẳng ngay lập tức (hỗ trợ nhiều ảnh!)
    if (imgFiles.length > 1) {
        showToast(`Đang tự động gửi ${imgFiles.length} ảnh...`, 'info');
    }
    let sentCount = 0;
    for (const file of imgFiles) {
        try {
            const dataUrl = await compressChatImageFile(file, 820);
            ruleChatState.pendingImage[tgt] = dataUrl;
            if (tgt === 'admin') {
                await window.handleAdminRuleChatSend(null);
            } else {
                await window.handleRuleChatPopupSend(null);
            }
            sentCount++;
        } catch (err) {
            console.warn('Auto-send image error:', err);
        }
    }
    if (sentCount > 0) {
        showToast(sentCount > 1 ? `Đã tự động gửi ${sentCount} ảnh!` : 'Đã tự động gửi ảnh!', 'success');
    }
}

// ---- THEME, TYPING, PIN MESSAGE, COPY, EDIT, DRAG & DROP, EXPORT ----
export function applyRuleChatThemeVars(containerId, themeKey) {
    const el = document.getElementById(containerId);
    const th = RC_THEMES[themeKey] || RC_THEMES.messenger;
    if (!el) return;
    el.style.setProperty('--msg-primary', th.primary);
    el.style.setProperty('--msg-bubble', th.bubble);
    el.style.setProperty('--msg-avatar', th.avatar);
}

window.toggleRuleChatThemeDrawer = function(forceVal = null) {
    ruleChatState.showThemeDrawer = (typeof forceVal === 'boolean') ? forceVal : !ruleChatState.showThemeDrawer;
    const drawer = document.getElementById('rc-theme-drawer');
    if (drawer) drawer.classList.toggle('hidden', !ruleChatState.showThemeDrawer);
    if (ruleChatState.showThemeDrawer) renderRuleChatThemeDots();
};

export function renderRuleChatThemeDots() {
    const wrap = document.getElementById('rc-theme-dots');
    if (!wrap || !state.currentUser) return;
    const curTheme = getThreadMeta(state.currentUser.id).theme;
    wrap.innerHTML = Object.entries(RC_THEMES).map(([key, th]) => `
        <button type="button" onclick="setRuleChatTheme('${key}')" title="${th.label}"
            class="rc-theme-dot ${curTheme === key ? 'is-active' : ''}" style="background:${th.avatar}"></button>
    `).join('');
}

window.setRuleChatTheme = async function(themeKey) {
    if (!state.currentUser || !RC_THEMES[themeKey]) return;
    const tid = isRuleChatStaff() ? ruleChatState.adminActiveThreadId : state.currentUser.id;
    if (!tid) return;
    await saveRuleChatMetaDoc(tid, { theme: themeKey });
    renderRuleChatThemeDots();
    refreshRuleChatUI(false);
    showToast(`Đã đổi chủ đề chat sang "${RC_THEMES[themeKey].label}"!`, 'success');
};

window.emitRuleChatTyping = function(surface = 'popup') {
    if (!state.currentUser || !state.useFirebase || !state.db) return;
    const isAdm = surface === 'admin';
    const tid = isAdm ? ruleChatState.adminActiveThreadId : state.currentUser.id;
    if (!tid) return;

    const now = Date.now();
    if (now - lastTypingEmitAt >= 3200) {
        lastTypingEmitAt = now;
        const patch = isAdm
            ? { typingStaffAt: now, typingStaffName: state.currentUser.displayName || 'Admin' }
            : { typingUserAt: now };
        const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chat_meta', tid);
        setDoc(ref, patch, { merge: true }).catch(() => {});
    }

    clearTimeout(typingStopTimer);
    typingStopTimer = setTimeout(() => {
        const clearPatch = isAdm ? { typingStaffAt: 0 } : { typingUserAt: 0 };
        const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chat_meta', tid);
        setDoc(ref, clearPatch, { merge: true }).catch(() => {});
    }, 4500);
};

export function isRemoteTypingActive(meta, side) {
    const ts = side === 'staff' ? meta.typingStaffAt : meta.typingUserAt;
    return ts > 0 && (Date.now() - ts) < 6000;
}

export function renderPinnedMessageBar(barId, threadUserId, surface) {
    const bar = document.getElementById(barId);
    if (!bar) return;
    const meta = getThreadMeta(threadUserId);
    const pinnedMsg = meta.pinnedMessageId ? state.appRuleChats.find(m => m.id === meta.pinnedMessageId) : null;
    if (!pinnedMsg) {
        bar.classList.add('hidden');
        bar.innerHTML = '';
        return;
    }
    const preview = pinnedMsg.sticker
        ? `${pinnedMsg.sticker.emoji} ${pinnedMsg.sticker.label}`
        : (pinnedMsg.text || '[Hình ảnh]');
    bar.classList.remove('hidden');
    bar.innerHTML = `
        <button type="button" onclick="scrollToChatMessage('${escapeJs(pinnedMsg.id)}', '${surface}')"
            class="flex items-center gap-2 min-w-0 flex-1 text-left hover:opacity-80 transition-opacity">
            <i class="fa-solid fa-thumbtack text-brand-600 shrink-0"></i>
            <span class="font-bold text-brand-700 shrink-0">Ghim:</span>
            <span class="truncate text-slate-700">${escapeHtml(preview)}</span>
        </button>
        <button type="button" onclick="unpinRuleChatMessage('${escapeJs(threadUserId)}')" class="text-slate-400 hover:text-rose-500 p-0.5 shrink-0" title="Bỏ ghim tin nhắn">
            <i class="fa-solid fa-xmark text-xs"></i>
        </button>
    `;
}

window.togglePinRuleChatMessage = async function(msgId) {
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg) return;
    const meta = getThreadMeta(msg.threadUserId);
    const nextPin = meta.pinnedMessageId === msgId ? '' : msgId;
    await saveRuleChatMetaDoc(msg.threadUserId, { pinnedMessageId: nextPin });
    showToast(nextPin ? 'Đã ghim tin nhắn lên đầu khung chat!' : 'Đã bỏ ghim tin nhắn.', 'info');
    refreshRuleChatUI(false);
};

window.unpinRuleChatMessage = async function(threadUserId) {
    if (!threadUserId) return;
    await saveRuleChatMetaDoc(threadUserId, { pinnedMessageId: '' });
    refreshRuleChatUI(false);
};

window.scrollToChatMessage = function(msgId, surface = 'popup') {
    const el = document.getElementById(`rc-msg-${surface}-${msgId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('rc-msg-flash');
    void el.offsetWidth;
    el.classList.add('rc-msg-flash');
};

window.copyRuleChatMessage = function(msgId) {
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg || !msg.text) return;
    navigator.clipboard?.writeText(msg.text).catch(() => {});
    showToast('Đã sao chép nội dung tin nhắn!', 'success');
};

window.startEditRuleChatMessage = function(msgId, surface = 'popup') {
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg || !state.currentUser || msg.senderId !== state.currentUser.id) return;
    clearRuleChatReplyTo(surface);
    ruleChatState.editingMsg[surface] = { id: msg.id, originalText: msg.text || '' };
    syncRuleChatEditPreview(surface);
    const inp = document.getElementById(surface === 'admin' ? 'admin-rc-reply-input' : 'rc-input');
    if (inp) {
        inp.value = msg.text || '';
        onRuleChatPopupInput(inp);
        inp.focus();
    }
};

export function syncRuleChatEditPreview(surface = 'popup') {
    const isAdm = surface === 'admin';
    const box = document.getElementById(isAdm ? 'admin-rc-edit-preview' : 'rc-edit-preview');
    const txtEl = document.getElementById(isAdm ? 'admin-rc-edit-text' : 'rc-edit-text');
    const info = ruleChatState.editingMsg[surface];
    if (!box) return;
    if (!info) {
        box.classList.add('hidden');
        return;
    }
    if (txtEl) txtEl.textContent = info.originalText;
    box.classList.remove('hidden');
}

window.cancelEditRuleChatMessage = function(surface = 'popup') {
    ruleChatState.editingMsg[surface] = null;
    syncRuleChatEditPreview(surface);
    const inp = document.getElementById(surface === 'admin' ? 'admin-rc-reply-input' : 'rc-input');
    if (inp) {
        inp.value = '';
        inp.style.height = 'auto';
        if (surface === 'popup') updateMessengerSendButtonUI();
    }
};

window.handleRuleChatDragOver = function(e, surface = 'popup') {
    e.preventDefault();
    if (surface === 'popup') {
        document.getElementById('rc-drop-overlay')?.classList.remove('hidden');
    } else {
        document.getElementById('admin-rc-messages')?.classList.add('rc-drag-active');
    }
};

window.handleRuleChatDragLeave = function(e, surface = 'popup') {
    if (surface === 'popup') {
        if (!e.currentTarget.contains(e.relatedTarget)) {
            document.getElementById('rc-drop-overlay')?.classList.add('hidden');
        }
    } else {
        document.getElementById('admin-rc-messages')?.classList.remove('rc-drag-active');
    }
};

window.handleRuleChatDrop = async function(e, surface = 'popup') {
    e.preventDefault();
    document.getElementById('rc-drop-overlay')?.classList.add('hidden');
    document.getElementById('admin-rc-messages')?.classList.remove('rc-drag-active');
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    await processAndSendChatImages(files, surface);
};

window.toggleAdminStaffNoteBar = function() {
    ruleChatState.showStaffNote = !ruleChatState.showStaffNote;
    renderAdminRuleChatPanel(false);
    if (ruleChatState.showStaffNote) {
        setTimeout(() => document.getElementById('admin-rc-staff-note-input')?.focus(), 50);
    }
};

window.saveActiveThreadStaffNote = async function() {
    if (!isRuleChatStaff() || !ruleChatState.adminActiveThreadId) return;
    const inp = document.getElementById('admin-rc-staff-note-input');
    const note = (inp?.value || '').trim().slice(0, 300);
    await saveRuleChatMetaDoc(ruleChatState.adminActiveThreadId, { staffNote: note });
    showToast(note ? 'Đã lưu ghi chú nội bộ!' : 'Đã xóa ghi chú nội bộ.', 'success');
    renderAdminRuleChatPanel(false);
};

window.exportRuleChatThreadTxt = function(threadUserId) {
    const th = getRuleChatThreads(false).find(t => t.threadUserId === threadUserId);
    if (!th || th.messages.length === 0) return;
    const lines = [
        `=== LỊCH SỬ HỖ TRỢ VOCAFLOW ===`,
        `Học viên: ${th.displayName} (@${th.username || 'hocvien'})`,
        `Trạng thái: ${(RC_TICKET_STATUS_META[th.status] || RC_TICKET_STATUS_META.open).label}`,
        `Xuất lúc: ${new Date().toLocaleString('vi-VN')}`,
        `----------------------------------------`,
        ...th.messages.map(m => {
            const t = formatFeedbackTime(m.createdAt);
            const who = m.isAutoBot ? '[Tự động]' : (m.senderName || 'Người dùng');
            const body = m.sticker ? `[Sticker ${m.sticker.emoji} ${m.sticker.label}]` : (m.text || '') + (m.imageUrl ? ' [Đính kèm hình ảnh]' : '');
            return `[${t}] ${who}: ${body}`;
        })
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocaflow-chat-${th.username || th.threadUserId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tải xuống lịch sử hội thoại (.txt)!', 'success');
};

export async function markRuleChatThreadAsRead(threadUserId, byStaff) {
    if (!threadUserId) return;
    const toUpdate = state.appRuleChats.filter(m => {
        if (m.threadUserId !== threadUserId) return false;
        if (byStaff) return !m.isStaff && !m.readByStaff;
        return m.isStaff && !m.readByUser;
    });
    if (toUpdate.length === 0) return;

    toUpdate.forEach(m => {
        if (byStaff) m.readByStaff = true;
        else m.readByUser = true;
    });
    safeStorage.set(LS_KEYS.RULE_CHATS, state.appRuleChats);
    updateRuleChatUnreadBadges();
    updateAdminFeedbackBadge();

    if (state.useFirebase && state.db) {
        await Promise.all(toUpdate.map(m => {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_chats', m.id);
            return setDoc(ref, byStaff ? { readByStaff: true } : { readByUser: true }, { merge: true }).catch(() => {});
        }));
    }
}

export function resetRuleChatOnLogout() {
    ruleChatState.isOpen = false;
    ruleChatState.isExpanded = true;
    ruleChatState.showSuggestions = false;
    ruleChatState.showEmoji = false;
    ruleChatState.showPlusMenu = false;
    document.getElementById('rc-plus-menu')?.classList.add('hidden');
    document.getElementById('rc-plus-btn')?.classList.remove('is-open');
    ruleChatState.showThemeDrawer = false;
    ruleChatState.showContextBar = false;
    ruleChatState.showMsgSearch = false;
    ruleChatState.msgSearchQuery = '';
    ruleChatState.activeFlowId = null;
    ruleChatState.isBotTyping = false;
    ruleChatState.adminActiveThreadId = null;
    ruleChatState.replyTo = { popup: null, admin: null };
    ruleChatState.editingMsg = { popup: null, admin: null };
    ruleChatState.pendingImage = { popup: '', admin: '' };
    ruleChatState.localBotNotices = [];
    autoReplyDraft = null;
    document.getElementById('rule-chat-widget')?.classList.add('hidden');
    document.getElementById('rule-chat-popup')?.classList.add('hidden');
}

export function updateRuleChatWidgetVisibility() {
    const widget = document.getElementById('rule-chat-widget');
    const popup = document.getElementById('rule-chat-popup');
    if (!widget) return;

    if (!state.currentUser || isRuleChatStaff()) {
        ruleChatState.isOpen = false;
        widget.classList.add('hidden');
        popup?.classList.add('hidden');
        updateAdminFeedbackBadge();
        return;
    }

    widget.classList.remove('hidden');
    updateRuleChatSoundIcon();

    if (state.currentView === 'rules' && state.activeRuleId && !ruleChatState.selectedRuleId) {
        ruleChatState.selectedRuleId = state.activeRuleId;
    }
    if (state.currentView === 'topic-detail' && currentTopicId && !ruleChatState.selectedTopicId) {
        ruleChatState.selectedTopicId = currentTopicId;
    }

    updateRuleChatUnreadBadges();
    if (ruleChatState.isOpen) renderRuleChatPopup(false);
}

export function updateRuleChatUnreadBadges() {
    const badge = document.getElementById('rc-unread-badge');
    const pulse = document.getElementById('rc-fab-pulse');
    const count = getRuleChatUnreadCountForCurrentUser();
    if (badge) {
        badge.textContent = count > 99 ? '99+' : count;
        badge.classList.toggle('hidden', count === 0);
    }
    if (pulse) pulse.classList.toggle('hidden', count === 0 || ruleChatState.isOpen);
}

export function syncRuleChatActiveRule(ruleId) {
    if (!ruleId || isRuleChatStaff()) return;
    const inp = document.getElementById('rc-input');
    if (!inp || !inp.value.trim()) ruleChatState.selectedRuleId = ruleId;
    if (ruleChatState.isOpen) {
        populateRuleChatSelectOptions();
        updateRuleChatContextSummary();
    }
}

export function populateRuleChatSelectOptions() {
    const sel = document.getElementById('rc-rule-select');
    if (sel) {
        const currentChoice = ruleChatState.selectedRuleId || '';
        sel.innerHTML = `
            <option value="">-- Không chọn bài Quy tắc --</option>
            ${state.appRules.map(r => `<option value="${escapeHtml(r.id)}">Bài ${escapeHtml(r.num || '')} · ${escapeHtml(r.title)}</option>`).join('')}
        `;
        sel.value = state.appRules.some(r => r.id === currentChoice) ? currentChoice : '';
        ruleChatState.selectedRuleId = sel.value;
    }

    const tSel = document.getElementById('rc-topic-select');
    if (tSel) {
        const topicsList = state.appTopics.filter(t => t.isPublic || (state.currentUser && t.ownerId === state.currentUser.id) || t.id === currentTopicId);
        const curTopic = ruleChatState.selectedTopicId || '';
        tSel.innerHTML = `
            <option value="">-- Chọn chủ đề cần báo cáo --</option>
            ${topicsList.map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)} (${escapeHtml(t.shareCode || 'N/A')})</option>`).join('')}
        `;
        tSel.value = topicsList.some(t => t.id === curTopic) ? curTopic : '';
        ruleChatState.selectedTopicId = tSel.value;
    }

    const isAbuse = ruleChatState.category === 'abuse';
    document.getElementById('rc-rule-select-row')?.classList.toggle('hidden', isAbuse);
    document.getElementById('rc-topic-select-row')?.classList.toggle('hidden', !isAbuse);
    updateRuleChatContextSummary();
}

export function updateRuleChatContextSummary() {
    const bar = document.getElementById('rc-attached-pill-bar');
    const el = document.getElementById('rc-context-summary');
    const tagBtn = document.getElementById('rc-btn-tag');
    if (!bar || !el) return;

    const isAbuse = ruleChatState.category === 'abuse';
    const r = !isAbuse && ruleChatState.selectedRuleId ? state.appRules.find(x => x.id === ruleChatState.selectedRuleId) : null;
    const t = isAbuse && ruleChatState.selectedTopicId ? state.appTopics.find(x => x.id === ruleChatState.selectedTopicId) : null;

    // Chỉ hiện thanh đính kèm khi học viên thực sự chọn 1 bài Quy tắc hoặc 1 Chủ đề cụ thể
    const hasExplicitTarget = Boolean(r || t);
    bar.classList.toggle('hidden', !hasExplicitTarget);
    if (tagBtn) tagBtn.classList.toggle('is-active', ruleChatState.showContextBar || hasExplicitTarget);
    if (!hasExplicitTarget) return;

    const targetTxt = t
        ? `Đính kèm chủ đề: ${t.title}`
        : `Đính kèm Bài ${r.num || ''} · ${r.category || r.title}`;
    const iconCls = t ? 'fa-folder-open text-slate-500' : 'fa-book-bookmark text-[#0084ff]';

    el.innerHTML = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200/90 text-[11px] font-semibold text-slate-700 min-w-0 max-w-full">
            <i class="fa-solid ${iconCls} text-[10px] shrink-0"></i>
            <span class="truncate">${escapeHtml(targetTxt)}</span>
        </span>
    `;
}

window.clearRuleChatAttachmentTag = function() {
    ruleChatState.selectedRuleId = '';
    ruleChatState.selectedTopicId = '';
    ruleChatState.category = 'suggestion';
    ruleChatState.showContextBar = false;
    document.getElementById('rc-context-bar')?.classList.add('hidden');
    syncRuleChatCategoryPills();
};

window.toggleRuleChatContextEditor = function(forceVal = null) {
    const bar = document.getElementById('rc-context-bar');
    if (!bar) return;
    ruleChatState.showContextBar = (typeof forceVal === 'boolean') ? forceVal : !ruleChatState.showContextBar;
    bar.classList.toggle('hidden', !ruleChatState.showContextBar);
    if (ruleChatState.showContextBar) populateRuleChatSelectOptions();
    updateRuleChatContextSummary();
};

export function syncRuleChatCategoryPills() {
    const wrap = document.getElementById('rc-cat-pills');
    if (!wrap) return;
    wrap.querySelectorAll('.rc-cat-pill').forEach(btn => {
        const key = btn.dataset.rccat;
        const active = key === ruleChatState.category;
        if (active) {
            const activeColors = {
                bug: 'bg-rose-600 text-white border-rose-600',
                abuse: 'bg-slate-700 text-white border-slate-700',
                suggestion: 'bg-[#0084ff] text-white border-[#0084ff]',
                question: 'bg-sky-600 text-white border-sky-600'
            };
            btn.className = `rc-cat-pill px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${activeColors[key] || activeColors.suggestion}`;
        } else {
            btn.className = 'rc-cat-pill px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-white text-slate-600 border-slate-200 hover:bg-slate-100 transition-all';
        }
    });
    populateRuleChatSelectOptions();
}

window.setRuleChatCategory = function(catKey) {
    ruleChatState.category = catKey || 'suggestion';
    syncRuleChatCategoryPills();
};

window.onRuleChatSelectRule = function(ruleId) {
    ruleChatState.selectedRuleId = ruleId || '';
    updateRuleChatContextSummary();
};

window.onRuleChatSelectTopic = function(topicId) {
    ruleChatState.selectedTopicId = topicId || '';
    updateRuleChatContextSummary();
};

window.toggleRuleChatExpanded = function() {
    ruleChatState.isExpanded = !ruleChatState.isExpanded;
    document.getElementById('rule-chat-popup')?.classList.toggle('is-expanded', ruleChatState.isExpanded);
    const icon = document.getElementById('rc-expand-icon');
    if (icon) {
        icon.className = ruleChatState.isExpanded
            ? 'fa-solid fa-down-left-and-up-right-to-center text-xs'
            : 'fa-solid fa-up-right-and-down-left-from-center text-xs';
    }
};

window.toggleRuleChatMsgSearch = function(forceVal = null) {
    ruleChatState.showMsgSearch = (typeof forceVal === 'boolean') ? forceVal : !ruleChatState.showMsgSearch;
    const bar = document.getElementById('rc-msg-search-bar');
    const inp = document.getElementById('rc-msg-search-input');
    if (bar) bar.classList.toggle('hidden', !ruleChatState.showMsgSearch);
    if (!ruleChatState.showMsgSearch) {
        ruleChatState.msgSearchQuery = '';
        if (inp) inp.value = '';
        renderRuleChatPopup(false);
    } else {
        setTimeout(() => inp?.focus(), 40);
    }
};

window.onRuleChatMsgSearchInput = function(val) {
    ruleChatState.msgSearchQuery = String(val || '').trim();
    renderRuleChatPopup(false);
};

window.openRuleChatWidget = function(preferredRuleId = null) {
    if (!state.currentUser) return;
    if (isRuleChatStaff()) {
        state.currentAdminTab = 'feedbacks';
        state.currentAdminFbSubtab = 'rulechat';
        navigateTo('admin');
        return;
    }
    if (preferredRuleId) {
        ruleChatState.selectedRuleId = preferredRuleId;
        ruleChatState.category = 'bug';
        ruleChatState.showContextBar = true;
    } else if (!ruleChatState.selectedRuleId && state.currentView === 'rules' && state.activeRuleId) {
        ruleChatState.selectedRuleId = state.activeRuleId;
    }
    toggleRuleChatWidget(true);
};

window.toggleRuleChatWidget = function(forceOpen = null) {
    if (!state.currentUser || isRuleChatStaff()) return;
    const popup = document.getElementById('rule-chat-popup');
    const fabIcon = document.getElementById('rc-fab-icon');
    if (!popup) return;

    const nextOpen = (typeof forceOpen === 'boolean') ? forceOpen : !ruleChatState.isOpen;
    ruleChatState.isOpen = nextOpen;
    popup.classList.toggle('hidden', !nextOpen);

    if (fabIcon) {
        fabIcon.className = nextOpen
            ? 'fa-solid fa-xmark text-2xl transition-transform duration-200'
            : 'fa-brands fa-facebook-messenger text-[28px] transition-transform duration-200 group-hover:scale-110';
    }

    if (!nextOpen) toggleRuleChatPlusMenu(false);
    if (nextOpen) {
        toggleRuleChatPlusMenu(false);
        ensureRuleChatEmojiGrid();
        renderRuleChatPopup(true);
        markRuleChatThreadAsRead(state.currentUser.id, false);
        setTimeout(() => document.getElementById('rc-input')?.focus(), 100);
    }
    updateRuleChatUnreadBadges();
};

export function updateMessengerSendButtonUI() {
    const inp = document.getElementById('rc-input');
    const btn = document.getElementById('rc-send-btn');
    const icon = document.getElementById('rc-send-icon');
    if (!btn || !icon) return;
    const isEditing = Boolean(ruleChatState.editingMsg.popup);
    const hasContent = Boolean((inp?.value || '').trim() || ruleChatState.pendingImage.popup);
    if (isEditing) {
        icon.className = 'fa-solid fa-check text-[16px]';
        btn.title = 'Lưu tin nhắn đã sửa';
    } else if (hasContent) {
        icon.className = 'fa-solid fa-paper-plane text-[15px]';
        btn.title = 'Gửi tin nhắn (Enter)';
    } else {
        icon.className = 'fa-solid fa-thumbs-up text-[17px]';
        btn.title = 'Gửi biểu tượng Thích 👍';
    }
}

window.onRuleChatPopupInput = function(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(82, el.scrollHeight) + 'px';
    if (el.id === 'rc-input') updateMessengerSendButtonUI();
};

window.handleRuleChatTextareaKeydown = function(e, target) {
    if (e.key === 'Escape' && ruleChatState.editingMsg[target]) {
        cancelEditRuleChatMessage(target);
        return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (target === 'popup') handleRuleChatPopupSend(e);
        else handleAdminRuleChatSend(e);
    }
};

window.handleRuleChatPaste = async function(e, target = 'popup') {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imgFiles = [];
    for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) imgFiles.push(file);
        }
    }
    if (imgFiles.length > 0) {
        e.preventDefault();
        await processAndSendChatImages(imgFiles, target);
    }
};

// ---------------- KỊCH BẢN GỢI Ý CÂU HỎI & GIAO TIẾP TỰ ĐỘNG (MULTI-BUBBLE + ẢNH) ----------------
let flowImageUploadIdx = -1;
let activeScriptTimers = [];

export function clearActiveScriptTimers() {
    activeScriptTimers.forEach(t => clearTimeout(t));
    activeScriptTimers = [];
}

export function splitAutoReplyScriptParts(rawText) {
    return String(rawText || '')
        .split(/\n\s*---\s*\n|^---$/m)
        .map(s => s.trim())
        .filter(Boolean);
}

export function playCskhScriptSequence(threadUserId, flow, isKeywordTriggered = false) {
    if (!state.currentUser || state.currentUser.id !== threadUserId || !flow) return;
    const cfg = getRuleChatConfig();
    if (!cfg.enabled) return;

    const userName = state.currentUser.displayName || state.currentUser.username || 'bạn';
    const parts = splitAutoReplyScriptParts(flow.autoBotReply || '');
    const imgUrl = (flow.autoBotImageUrl || '').trim();
    if (parts.length === 0 && !imgUrl) return;

    // Nếu không có chữ nhưng có ảnh -> vẫn gửi 1 bong bóng ảnh
    const bubbles = parts.length > 0 ? parts : [''];
    clearActiveScriptTimers();

    const sendStep = (stepIdx) => {
        if (!state.currentUser || state.currentUser.id !== threadUserId) {
            ruleChatState.isBotTyping = false;
            return;
        }
        ruleChatState.isBotTyping = true;
        renderRuleChatPopup(true);

        const delayMs = stepIdx === 0 ? 560 : 820;
        const tid = setTimeout(async () => {
            if (!state.currentUser || state.currentUser.id !== threadUserId) {
                ruleChatState.isBotTyping = false;
                return;
            }
            const isLast = stepIdx === bubbles.length - 1;
            if (isLast) ruleChatState.isBotTyping = false;

            const stepText = (bubbles[stepIdx] || '').replace(/\{name\}/gi, userName);
            await saveRuleChatMessageDoc({
                id: 'rchat_bot_' + Date.now() + '_' + stepIdx + '_' + Math.random().toString(36).slice(2, 5),
                threadUserId,
                threadUserName: state.currentUser.displayName || state.currentUser.username,
                threadUsername: state.currentUser.username || '',
                senderId: 'system_support_bot',
                senderName: 'CSKH',
                senderRole: flow.routeTo === 'moderation' ? 'moderation' : 'content',
                isStaff: true,
                isAutoBot: true,
                isKeywordAutoReply: Boolean(isKeywordTriggered),
                flowPromptId: flow.id,
                attachMode: isLast ? (flow.attachMode || 'none') : 'none',
                routeTo: flow.routeTo || 'content',
                ruleId: '', ruleTitle: '', topicId: '', topicTitle: '',
                category: 'chat',
                text: stepText,
                imageUrl: isLast ? imgUrl : '',
                replyTo: null,
                reactions: {},
                readByStaff: true,
                readByUser: true,
                createdAt: new Date().toISOString()
            });

            if (typeof playSfx === 'function') playSfx('tick', isLast ? 3 : 2);
            renderRuleChatPopup(true);

            if (!isLast) {
                sendStep(stepIdx + 1);
            } else {
                const inp = document.getElementById('rc-input');
                if (inp) {
                    inp.placeholder = 'Nhắn tin...';
                    inp.focus();
                }
            }
        }, delayMs);
        activeScriptTimers.push(tid);
    };

    sendStep(0);
}

window.startGuidedChatFlow = async function(flowId) {
    if (!state.currentUser || isRuleChatStaff()) return;
    const cfg = getRuleChatConfig();
    const flow = cfg.flows.find(f => f.id === flowId);
    if (!flow) return;

    ruleChatState.activeFlowId = flowId;
    ruleChatState.category = flow.category || 'suggestion';
    ruleChatState.showSuggestions = false;
    ruleChatState.showEmoji = false;
    document.getElementById('rc-emoji-drawer')?.classList.add('hidden');

    // Tự động nhận diện & đính kèm bài Quy tắc hoặc Chủ đề học viên đang mở!
    let ruleId = '', ruleTitle = '', topicId = '', topicTitle = '';
    if (flow.attachMode === 'rule') {
        ruleId = ruleChatState.selectedRuleId || (state.currentView === 'rules' ? state.activeRuleId : '') || '';
        const r = ruleId ? state.appRules.find(x => x.id === ruleId) : null;
        if (r) ruleTitle = `Bài ${r.num || ''} · ${r.title}`;
    } else if (flow.attachMode === 'topic') {
        topicId = ruleChatState.selectedTopicId || (state.currentView === 'topic-detail' ? currentTopicId : '') || '';
        const t = topicId ? state.appTopics.find(x => x.id === topicId) : null;
        if (t) topicTitle = `${t.title}${t.shareCode ? ' (' + t.shareCode + ')' : ''}`;
    }

    syncRuleChatCategoryPills();

    const userMsg = {
        id: 'rchat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        threadUserId: state.currentUser.id,
        threadUserName: state.currentUser.displayName || state.currentUser.username,
        threadUsername: state.currentUser.username || '',
        senderId: state.currentUser.id,
        senderName: state.currentUser.displayName || state.currentUser.username,
        senderRole: 'user',
        isStaff: false,
        isAutoBot: false,
        routeTo: flow.routeTo || 'content',
        flowId: flow.id,
        ruleId, ruleTitle, topicId, topicTitle,
        category: flow.category || 'suggestion',
        text: flow.autoUserText || flow.title,
        imageUrl: '',
        replyTo: null,
        reactions: {},
        readByStaff: false,
        readByUser: true,
        createdAt: new Date().toISOString()
    };

    if (getThreadMeta(state.currentUser.id).status === 'resolved') {
        await saveRuleChatMetaDoc(state.currentUser.id, { status: 'open', rating: 0 });
    }

    await saveRuleChatMessageDoc(userMsg);
    if (typeof playSfx === 'function') playSfx('correct');
    renderRuleChatPopup(true);

    playCskhScriptSequence(state.currentUser.id, flow, false);
};

window.quickPickRuleForFlow = function(ruleId) {
    const r = state.appRules.find(x => x.id === ruleId);
    if (!r) return;
    ruleChatState.selectedRuleId = r.id;
    ruleChatState.category = 'bug';
    syncRuleChatCategoryPills();
    const inp = document.getElementById('rc-input');
    if (inp) {
        const prefix = `Bài ${r.num || ''} (${r.category || r.title}): `;
        if (!inp.value.trim()) inp.value = prefix;
        onRuleChatPopupInput(inp);
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
    }
};

window.quickPickTopicForFlow = function(topicId) {
    const t = state.appTopics.find(x => x.id === topicId);
    if (!t) return;
    ruleChatState.selectedTopicId = t.id;
    ruleChatState.category = 'abuse';
    syncRuleChatCategoryPills();
    const inp = document.getElementById('rc-input');
    if (inp) {
        const prefix = `Chủ đề "${t.title}" (${t.shareCode || 'N/A'}) có từ vi phạm: `;
        if (!inp.value.trim()) inp.value = prefix;
        onRuleChatPopupInput(inp);
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
    }
};

// ---------------- TICKET STATUS, PIN & RATING ----------------
window.setRuleChatTicketStatus = async function(threadUserId, nextStatus) {
    if (!isRuleChatStaff() || !threadUserId || !RC_TICKET_STATUS_META[nextStatus]) return;

    await saveRuleChatMetaDoc(threadUserId, {
        status: nextStatus,
        updatedBy: state.currentUser.displayName || state.currentUser.username
    });

    if (nextStatus === 'resolved') {
        const thUser = state.appUsers.find(u => u.id === threadUserId);
        await saveRuleChatMessageDoc({
            id: 'rchat_res_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
            threadUserId,
            threadUserName: thUser?.displayName || 'Học viên',
            threadUsername: thUser?.username || '',
            senderId: state.currentUser.id,
            senderName: state.currentUser.displayName || state.currentUser.username,
            senderRole: isAdminUser() ? 'admin' : (hasPerm('content') ? 'content' : 'moderation'),
            isStaff: true,
            isAutoBot: true,
            isStatusNotice: true,
            category: 'chat',
            text: `✅ **CSKH** đã đánh dấu hỗ trợ này là **Đã giải quyết**. Cảm ơn bạn đã góp ý!`,
            imageUrl: '',
            replyTo: null,
            reactions: {},
            readByStaff: true,
            readByUser: false,
            createdAt: new Date().toISOString()
        });
    }

    showToast(`Đã chuyển trạng thái thành "${RC_TICKET_STATUS_META[nextStatus].label}"`, 'success');
    refreshRuleChatUI(false);
    renderAdminRuleChatPanel(true);
};

window.toggleRuleChatPinThread = async function(threadUserId) {
    if (!isRuleChatStaff() || !threadUserId) return;
    const cur = getThreadMeta(threadUserId);
    await saveRuleChatMetaDoc(threadUserId, { pinned: !cur.pinned });
    showToast(!cur.pinned ? 'Đã ghim cuộc trò chuyện lên đầu!' : 'Đã bỏ ghim.', 'info');
    renderAdminRuleChatPanel(false);
};

window.rateRuleChatSupport = async function(stars) {
    if (!state.currentUser || isRuleChatStaff()) return;
    const score = Math.max(1, Math.min(5, Number(stars) || 5));
    await saveRuleChatMetaDoc(state.currentUser.id, { rating: score, ratedAt: new Date().toISOString() });
    if (typeof playSfx === 'function') playSfx('correct');
    showToast(`Cảm ơn bạn đã đánh giá ${score}/5 sao! ⭐`, 'success');
    renderRuleChatPopup(true);
};

// ---------------- SUGGESTIONS, EMOJI & STICKER ----------------
window.toggleRuleChatSuggestions = function(forceVal = null) {
    ruleChatState.showSuggestions = (typeof forceVal === 'boolean') ? forceVal : !ruleChatState.showSuggestions;
    if (ruleChatState.showSuggestions) ruleChatState.showEmoji = false;
    renderRuleChatSuggestionsDrawer();
    document.getElementById('rc-emoji-drawer')?.classList.toggle('hidden', !ruleChatState.showEmoji);
};

export function getFlowVisualMeta(fl) {
    const cat = fl?.category || 'suggestion';
    if (cat === 'bug') return { icon: 'fa-bug', bg: 'bg-rose-50 text-rose-600 border border-rose-200/70', danger: false };
    if (cat === 'abuse') return { icon: 'fa-shield-halved', bg: 'bg-amber-50 text-amber-600 border border-amber-200/70', danger: false };
    if (cat === 'question') return { icon: 'fa-circle-question', bg: 'bg-sky-50 text-sky-600 border border-sky-200/70', danger: false };
    return { icon: 'fa-lightbulb', bg: 'bg-amber-50 text-amber-600 border border-amber-200/70', danger: false };
}

export function renderSuggestedQuestionsListHtml(flows) {
    const list = (flows || []).filter(f => f && f.enabled !== false && (f.title || '').trim());
    if (list.length === 0) {
        return `<div class="p-4 rounded-2xl bg-white border border-slate-200 text-center text-xs text-slate-400">Hiện chưa có gợi ý câu hỏi nào. Bạn cứ nhắn trực tiếp cho CSKH nhé!</div>`;
    }
    return `
        <div class="rc-q-list">
            ${list.map(fl => {
                const vm = getFlowVisualMeta(fl);
                const hasImg = Boolean(fl.autoBotImageUrl && fl.autoBotImageUrl.startsWith('data:image/'));
                return `
                    <button type="button" onclick="startGuidedChatFlow('${escapeJs(fl.id)}')" class="rc-q-row ${vm.danger ? 'is-danger' : ''}">
                        <span class="rc-q-row-icon ${vm.bg}">
                            <i class="fa-solid ${vm.icon}"></i>
                        </span>
                        <span class="min-w-0 flex-1 text-[13px] font-semibold leading-snug">
                            ${escapeHtml(fl.title)}
                        </span>
                        ${hasImg ? '<i class="fa-regular fa-image text-[11px] text-[#0084ff] shrink-0" title="Có ảnh minh họa tự động"></i>' : ''}
                        <i class="fa-solid fa-chevron-right text-[10px] text-slate-400 shrink-0"></i>
                    </button>
                `;
            }).join('')}
        </div>
    `;
}

export function renderRuleChatSuggestionsDrawer() {
    const drawer = document.getElementById('rc-suggestions-drawer');
    const btn = document.getElementById('rc-btn-suggest');
    if (!drawer) return;

    if (btn) btn.classList.toggle('ring-2', ruleChatState.showSuggestions);
    if (!ruleChatState.showSuggestions) {
        drawer.classList.add('hidden');
        return;
    }

    const cfg = getRuleChatConfig();
    const activeFlows = cfg.flows.filter(f => f.enabled !== false);

    drawer.classList.remove('hidden');
    drawer.innerHTML = `
        <div class="flex items-center justify-between gap-2 pb-1">
            <div class="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <i class="fa-solid fa-wand-magic-sparkles text-[#0084ff]"></i> Gợi ý câu hỏi CSKH
            </div>
            <button type="button" onclick="toggleRuleChatSuggestions(false)" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-600 inline-flex items-center gap-1">
                <i class="fa-solid fa-arrow-left text-[10px]"></i> Quay lại chat
            </button>
        </div>
        <p class="text-xs text-slate-500 px-0.5">Chọn một câu hỏi bên dưới — CSKH sẽ tự động phản hồi hướng dẫn ngay:</p>
        ${renderSuggestedQuestionsListHtml(activeFlows)}
    `;
}

window.triggerRuleChatFaq = function(faqId) {
    const faq = RC_FAQ_PRESETS.find(f => f.id === faqId);
    if (!faq) return;
    ruleChatState.localBotNotices.push({
        id: 'bot_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        question: faq.question,
        answerHtml: faq.answer,
        createdAt: new Date().toISOString()
    });
    ruleChatState.showSuggestions = false;
    if (typeof playSfx === 'function') playSfx('tick');
    renderRuleChatPopup(true);
};

window.clearRuleChatBotNotices = function() {
    ruleChatState.localBotNotices = [];
    renderRuleChatPopup(false);
};

window.focusRuleChatToAdmin = function(prefill = '') {
    const inp = document.getElementById('rc-input');
    if (!inp) return;
    if (prefill) {
        inp.value = prefill;
        onRuleChatPopupInput(inp);
    }
    inp.focus();
};

window.applyStaffQuickReply = function(target, idx) {
    const cfg = getRuleChatConfig();
    const txt = cfg.quickReplies[idx];
    if (!txt) return;
    const inp = document.getElementById('admin-rc-reply-input');
    if (!inp) return;
    inp.value = txt;
    onRuleChatPopupInput(inp);
    inp.focus();
};

export function ensureRuleChatEmojiGrid() {
    const grid = document.getElementById('rc-emoji-grid');
    if (grid && grid.childElementCount === 0) {
        grid.innerHTML = RC_EMOJIS.map(em => `
            <button type="button" onclick="insertRuleChatEmoji('${em}')"
                class="h-8 rounded-lg hover:bg-slate-100 text-lg flex items-center justify-center transition-transform hover:scale-110">
                ${em}
            </button>
        `).join('');
    }
    const stGrid = document.getElementById('rc-sticker-grid');
    if (stGrid && stGrid.childElementCount === 0) {
        stGrid.innerHTML = RC_STICKERS.map(st => `
            <button type="button" onclick="sendRuleChatSticker('${st.id}')"
                class="p-2 rounded-xl border border-slate-200 hover:border-brand-400 hover:bg-brand-50 flex flex-col items-center gap-0.5 transition-all">
                <span class="text-2xl leading-none">${st.emoji}</span>
                <span class="text-[10px] font-bold text-slate-600 truncate max-w-full">${escapeHtml(st.label)}</span>
            </button>
        `).join('');
    }
}

window.switchRuleChatEmojiTab = function(tab) {
    ruleChatState.emojiTab = tab === 'sticker' ? 'sticker' : 'emoji';
    const isSt = ruleChatState.emojiTab === 'sticker';
    document.getElementById('rc-emoji-grid')?.classList.toggle('hidden', isSt);
    document.getElementById('rc-sticker-grid')?.classList.toggle('hidden', !isSt);
    const btnEm = document.getElementById('rc-emoji-tab-emoji');
    const btnSt = document.getElementById('rc-emoji-tab-sticker');
    if (btnEm) btnEm.className = !isSt ? 'px-2.5 py-1 rounded-md bg-white text-slate-800 shadow-2xs' : 'px-2.5 py-1 rounded-md text-slate-500 hover:text-slate-800';
    if (btnSt) btnSt.className = isSt ? 'px-2.5 py-1 rounded-md bg-white text-slate-800 shadow-2xs' : 'px-2.5 py-1 rounded-md text-slate-500 hover:text-slate-800';
};

window.toggleRuleChatEmoji = function(forceVal = null) {
    ensureRuleChatEmojiGrid();
    ruleChatState.showEmoji = (typeof forceVal === 'boolean') ? forceVal : !ruleChatState.showEmoji;
    if (ruleChatState.showEmoji) {
        ruleChatState.showSuggestions = false;
        renderRuleChatSuggestionsDrawer();
    }
    document.getElementById('rc-emoji-drawer')?.classList.toggle('hidden', !ruleChatState.showEmoji);
};

window.insertRuleChatEmoji = function(em) {
    const inp = document.getElementById('rc-input');
    if (!inp) return;
    const start = inp.selectionStart ?? inp.value.length;
    const end = inp.selectionEnd ?? inp.value.length;
    inp.value = inp.value.slice(0, start) + em + inp.value.slice(end);
    const nextPos = start + em.length;
    inp.focus();
    inp.setSelectionRange(nextPos, nextPos);
    onRuleChatPopupInput(inp);
};

window.sendRuleChatSticker = async function(stickerId) {
    if (!state.currentUser || isRuleChatStaff()) return;
    const st = RC_STICKERS.find(s => s.id === stickerId);
    if (!st) return;

    ruleChatState.showEmoji = false;
    document.getElementById('rc-emoji-drawer')?.classList.add('hidden');

    if (getThreadMeta(state.currentUser.id).status === 'resolved') {
        await saveRuleChatMetaDoc(state.currentUser.id, { status: 'open', rating: 0 });
    }

    await saveRuleChatMessageDoc({
        id: 'rchat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        threadUserId: state.currentUser.id,
        threadUserName: state.currentUser.displayName || state.currentUser.username,
        threadUsername: state.currentUser.username || '',
        senderId: state.currentUser.id,
        senderName: state.currentUser.displayName || state.currentUser.username,
        senderRole: 'user',
        isStaff: false,
        isAutoBot: false,
        routeTo: 'content',
        category: 'chat',
        text: '',
        sticker: { emoji: st.emoji, label: st.label },
        imageUrl: '',
        replyTo: null,
        reactions: {},
        readByStaff: false,
        readByUser: true,
        createdAt: new Date().toISOString()
    });
    if (typeof playSfx === 'function') playSfx('correct');
    refreshRuleChatUI(true);
};

export function compressChatImageFile(file, maxDim = 820) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
        reader.onload = (e) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Tệp ảnh không hợp lệ.'));
            img.onload = () => {
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.width * scale));
                canvas.height = Math.max(1, Math.round(img.height * scale));
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.76));
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

window.triggerRuleChatImageUpload = function(target = 'popup') {
    ruleChatState.uploadTarget = target;
    const inp = document.getElementById('rc-image-file-input');
    if (inp) { inp.value = ''; inp.click(); }
};

window.handleRuleChatImageChange = async function(event) {
    const files = event.target?.files;
    if (!files || files.length === 0) return;
    const tgt = ruleChatState.uploadTarget === 'admin' ? 'admin' : 'popup';
    await processAndSendChatImages(files, tgt);
};

export function syncRuleChatAttachmentPreview(target = 'popup') {
    const isAdm = target === 'admin';
    const wrap = document.getElementById(isAdm ? 'admin-rc-img-preview' : 'rc-img-preview');
    const thumb = document.getElementById(isAdm ? 'admin-rc-img-thumb' : 'rc-img-thumb');
    const dataUrl = ruleChatState.pendingImage[target] || '';
    if (wrap && thumb) {
        thumb.src = dataUrl;
        wrap.classList.toggle('hidden', !dataUrl);
    }
    if (!isAdm) updateMessengerSendButtonUI();
}

window.clearRuleChatImage = function(target = 'popup') {
    ruleChatState.pendingImage[target] = '';
    syncRuleChatAttachmentPreview(target);
};

window.openRuleChatLightbox = function(imgUrl) {
    const box = document.getElementById('rc-lightbox');
    const img = document.getElementById('rc-lightbox-img');
    if (!box || !img || !imgUrl) return;
    img.src = imgUrl;
    box.classList.remove('hidden');
};

window.closeRuleChatLightbox = function() {
    document.getElementById('rc-lightbox')?.classList.add('hidden');
};

window.setRuleChatReplyTo = function(msgId, target = 'popup') {
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg) return;
    cancelEditRuleChatMessage(target);
    const liveSender = state.appUsers.find(u => u.id === msg.senderId);
    const maskedName = (target === 'popup' && msg.isStaff)
        ? 'CSKH'
        : (liveSender?.displayName || msg.senderName || 'Người dùng');
    ruleChatState.replyTo[target] = {
        id: msg.id,
        isStaff: Boolean(msg.isStaff),
        senderName: maskedName,
        text: msg.sticker ? `${msg.sticker.emoji} ${msg.sticker.label}` : (msg.text || (msg.imageUrl ? '[Hình ảnh]' : ''))
    };
    syncRuleChatReplyPreview(target);
    document.getElementById(target === 'admin' ? 'admin-rc-reply-input' : 'rc-input')?.focus();
};

export function syncRuleChatReplyPreview(target = 'popup') {
    const isAdm = target === 'admin';
    const box = document.getElementById(isAdm ? 'admin-rc-reply-preview' : 'rc-reply-preview');
    const nameEl = document.getElementById(isAdm ? 'admin-rc-reply-to-name' : 'rc-reply-to-name');
    const textEl = document.getElementById(isAdm ? 'admin-rc-reply-to-text' : 'rc-reply-to-text');
    const info = ruleChatState.replyTo[target];
    if (!box) return;
    if (!info) { box.classList.add('hidden'); return; }
    if (nameEl) nameEl.textContent = info.senderName;
    if (textEl) textEl.textContent = info.text;
    box.classList.remove('hidden');
}

window.clearRuleChatReplyTo = function(target = 'popup') {
    ruleChatState.replyTo[target] = null;
    syncRuleChatReplyPreview(target);
};

window.toggleRuleChatReaction = async function(msgId, emoji) {
    if (!state.currentUser) return;
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg) return;

    const reactions = { ...(msg.reactions || {}) };
    const users = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
    const pos = users.indexOf(state.currentUser.id);
    if (pos >= 0) users.splice(pos, 1);
    else users.push(state.currentUser.id);

    if (users.length > 0) reactions[emoji] = users;
    else delete reactions[emoji];

    await saveRuleChatMessageDoc({ ...msg, reactions });
    refreshRuleChatUI(false);
};

export function formatChatRichTextHtml(rawText, searchQuery = '') {
    let safe = escapeHtml(rawText || '');
    safe = safe.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    safe = safe.replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-black/10 font-mono text-[11px]">$1</code>');
    if (searchQuery) {
        const escQ = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        try { safe = safe.replace(new RegExp(`(${escQ})`, 'gi'), '<mark class="rc-chat-hl">$1</mark>'); } catch (e) {}
    }
    return safe;
}

export function formatChatDateDividerLabel(isoStr) {
    const d = new Date(isoStr || 0);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const msgDayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((todayStart - msgDayStart) / 86400000);
    if (diffDays === 0) return 'Hôm nay';
    if (diffDays === 1) return 'Hôm qua';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function renderMessengerGreetingHtml(hasHistory = false) {
    const cfg = getRuleChatConfig();
    const userName = state.currentUser?.displayName || state.currentUser?.username || 'bạn';
    const greetingBody = (cfg.greetingText || DEFAULT_AUTO_REPLY_CONFIG.greetingText).replace(/\{name\}/gi, userName);
    const activeFlows = cfg.flows.filter(f => f.enabled !== false);
    const greetImgHtml = (cfg.greetingImageUrl && cfg.greetingImageUrl.startsWith('data:image/'))
        ? `<div class="mt-2"><img src="${escapeHtml(cfg.greetingImageUrl)}" alt="Ảnh CSKH" onclick="openRuleChatLightbox('${escapeJs(cfg.greetingImageUrl)}')" class="max-h-44 w-auto rounded-xl border border-slate-200 cursor-zoom-in object-cover hover:opacity-95 transition-opacity"></div>`
        : '';

    if (hasHistory) {
        return `
            <div class="text-center pt-1 pb-3 border-b border-slate-200/70 mb-2">
                <div class="w-12 h-12 rounded-full msg-avatar-grad text-white flex items-center justify-center text-lg mx-auto shadow-sm">
                    <i class="fa-solid fa-headset"></i>
                </div>
                <div class="text-[14px] font-extrabold text-slate-900 mt-1.5">CSKH VocaFlow</div>
                <div class="text-[11.5px] text-slate-500 mt-0.5">Bấm nút <b>+</b> ở góc dưới để mở gợi ý câu hỏi & công cụ</div>
            </div>
        `;
    }

    return `
        <div class="pt-1 pb-2 space-y-3.5">
            <div class="text-center px-3">
                <div class="w-14 h-14 rounded-full msg-avatar-grad text-white flex items-center justify-center text-2xl mx-auto shadow-md shadow-blue-500/25">
                    <i class="fa-solid fa-headset"></i>
                </div>
                <div class="text-[15px] font-extrabold text-slate-900 mt-2">CSKH VocaFlow</div>
                <div class="text-xs text-slate-500 mt-0.5">Hỗ trợ học viên · Phản hồi tự động & trực tiếp</div>
            </div>

            ${cfg.enabled ? `
                <div class="flex items-end gap-2">
                    <div class="w-7 h-7 rounded-full msg-avatar-grad text-white text-[11px] flex items-center justify-center shrink-0">
                        <i class="fa-solid fa-headset"></i>
                    </div>
                    <div class="max-w-[86%]">
                        <div class="text-[10.5px] font-bold text-slate-500 mb-1 px-1 flex items-center gap-1.5">
                            <span>CSKH</span>
                            <span class="px-1.5 py-0.5 rounded bg-blue-50 text-[#0084ff] text-[9px] font-bold leading-none">Tự động</span>
                        </div>
                        <div class="msg-bubble-other px-3.5 py-2.5 text-[13.5px] leading-relaxed">
                            <div class="whitespace-pre-line">${formatChatRichTextHtml(greetingBody)}</div>
                            ${greetImgHtml}
                        </div>
                    </div>
                </div>

                ${activeFlows.length > 0 ? `
                    <div class="space-y-1.5">
                        <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 px-0.5">Gợi ý câu hỏi</div>
                        ${renderSuggestedQuestionsListHtml(activeFlows)}
                    </div>
                ` : ''}
            ` : ''}
        </div>
    `;
}

export function renderInlineAttachHelpersForFlow() {
    return '';
}

export function renderChatMessagesListHtml(messages, isStaffViewer, surface = 'popup', searchQuery = '', threadMeta = null) {
    let htmlParts = [];
    if (!isStaffViewer && !searchQuery) htmlParts.push(renderMessengerGreetingHtml((messages || []).length > 0));

    const filteredMessages = searchQuery
        ? (messages || []).filter(m =>
            (m.text || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (m.ruleTitle || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (m.topicTitle || '').toLowerCase().includes(searchQuery.toLowerCase())
        )
        : (messages || []);

    if (searchQuery && filteredMessages.length === 0) {
        htmlParts.push(`<div class="py-10 text-center text-xs text-slate-400">Không tìm thấy tin nhắn nào khớp với "<b>${escapeHtml(searchQuery)}</b>".</div>`);
    }

    let lastDateKey = '';
    const lastMsgIndex = filteredMessages.length - 1;
    const pinnedId = threadMeta?.pinnedMessageId || '';

    filteredMessages.forEach((m, idx) => {
        const dateLbl = formatChatDateDividerLabel(m.createdAt);
        if (dateLbl && dateLbl !== lastDateKey) {
            lastDateKey = dateLbl;
            htmlParts.push(`<div class="flex items-center justify-center my-1.5"><span class="text-[11px] font-semibold text-slate-400">${escapeHtml(dateLbl)}</span></div>`);
        }

        if (m.isStatusNotice) {
            const noticeText = !isStaffViewer
                ? String(m.text || '').replace(/^✅\s*[^\s].*?\s+đã đánh dấu/, '✅ **CSKH** đã đánh dấu')
                : (m.text || '');
            htmlParts.push(`
                <div class="my-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200/80 text-center text-xs text-emerald-800 leading-relaxed">
                    ${formatChatRichTextHtml(noticeText, searchQuery)}
                </div>
            `);
            return;
        }

        const isMine = isStaffViewer ? m.isStaff : !m.isStaff;
        const canEdit = Boolean(state.currentUser && m.senderId === state.currentUser.id && m.text && !m.isAutoBot && !m.sticker);
        const canDel = state.currentUser && (m.senderId === state.currentUser.id || isRuleChatStaff());
        const isPinnedMsg = pinnedId === m.id;
        const liveSender = m.isAutoBot ? null : state.appUsers.find(u => u.id === m.senderId);
        const maskAsCskh = !isStaffViewer && m.isStaff;
        const senderName = maskAsCskh
            ? 'CSKH'
            : (liveSender?.displayName || m.senderName || (m.isStaff ? 'CSKH' : 'Học viên'));
        const senderAvatar = maskAsCskh ? '' : (liveSender?.avatarUrl || '');
        const roleTag = maskAsCskh
            ? (m.isAutoBot
                ? '<span class="px-1.5 py-0.5 rounded bg-blue-50 text-[#0084ff] text-[9px] font-bold">Tự động</span>'
                : '<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[9px] font-bold"><i class="fa-solid fa-headset mr-0.5"></i>Hỗ trợ</span>')
            : (m.isAutoBot
                ? '<span class="px-1.5 py-0.5 rounded bg-blue-50 text-[#0084ff] text-[9px] font-bold">Tự động</span>'
                : (m.senderRole === 'admin'
                    ? '<span class="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">Admin</span>'
                    : (m.senderRole === 'content'
                        ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold">Nội dung</span>'
                        : (m.senderRole === 'moderation'
                            ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[9px] font-bold">Kiểm duyệt</span>'
                            : ''))));

        const ruleBadgeHtml = m.ruleId ? `
            <div class="mb-1 flex flex-wrap items-center gap-1">
                <button type="button" onclick="openFeedbackTarget('rule', '${escapeJs(m.ruleId)}')"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors text-left ${isMine ? 'bg-white/20 hover:bg-white/30 text-white' : 'bg-white hover:bg-blue-50 text-[#0084ff] border border-blue-200/70'}">
                    <i class="fa-solid fa-bookmark text-[9px]"></i>
                    <span class="truncate max-w-[180px]">${escapeHtml(m.ruleTitle || m.ruleId)}</span>
                </button>
                ${(isStaffViewer && hasPerm('content')) ? `
                    <button type="button" onclick="openRuleEditorModal('${escapeJs(m.ruleId)}')"
                        class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isMine ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-700 border border-amber-200/70'}" title="Sửa bài quy tắc này">
                        <i class="fa-solid fa-pen text-[9px]"></i>
                    </button>
                ` : ''}
            </div>
        ` : '';

        const topicBadgeHtml = m.topicId ? `
            <div class="mb-1 flex flex-wrap items-center gap-1">
                <button type="button" onclick="openTopicDetail('${escapeJs(m.topicId)}')"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors text-left ${isMine ? 'bg-white/20 hover:bg-white/30 text-white' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80'}">
                    <i class="fa-solid fa-flag text-[9px]"></i>
                    <span class="truncate max-w-[185px]">${escapeHtml(m.topicTitle || m.topicId)}</span>
                </button>
            </div>
        ` : '';

        const repliedOrig = m.replyTo?.id ? state.appRuleChats.find(x => x.id === m.replyTo.id) : null;
        const replySenderDisplay = (!isStaffViewer && (m.replyTo?.isStaff || repliedOrig?.isStaff))
            ? 'CSKH'
            : (m.replyTo?.senderName || 'Trả lời');
        const replyQuoteHtml = m.replyTo?.text ? `
            <div class="mb-1 px-2.5 py-1 rounded-xl text-[11px] border-l-2 ${isMine ? 'bg-white/15 border-white/75 text-blue-50' : 'bg-black/5 border-[#0084ff] text-slate-600'}">
                <div class="font-bold text-[10px] opacity-90">${escapeHtml(replySenderDisplay)}</div>
                <div class="line-clamp-2 opacity-90">${escapeHtml(m.replyTo.text)}</div>
            </div>
        ` : '';

        const imageHtml = (m.imageUrl && m.imageUrl.startsWith('data:image/')) ? `
            <div class="${m.text ? 'mt-1.5' : ''}">
                <img src="${escapeHtml(m.imageUrl)}" alt="Ảnh đính kèm" onclick="openRuleChatLightbox('${escapeJs(m.imageUrl)}')"
                    class="max-h-44 w-auto rounded-2xl cursor-zoom-in border ${isMine ? 'border-white/25' : 'border-slate-200'} object-cover hover:opacity-95 transition-opacity">
            </div>
        ` : '';

        const inlineHelperHtml = '';

        const reactionsEntries = Object.entries(m.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
        const reactionsHtml = reactionsEntries.length > 0 ? `
            <div class="flex flex-wrap items-center gap-1 -mt-1.5 relative z-10 ${isMine ? 'justify-end pr-1.5' : 'justify-start pl-1.5'}">
                ${reactionsEntries.map(([em, arr]) => {
                    const reacted = state.currentUser && arr.includes(state.currentUser.id);
                    return `<button type="button" onclick="toggleRuleChatReaction('${escapeJs(m.id)}', '${em}')" class="rc-react-pill shadow-xs ${reacted ? 'is-mine' : ''}">${em}${arr.length > 1 ? `<span>${arr.length}</span>` : ''}</button>`;
                }).join('')}
            </div>
        ` : '';

        const actionsHtml = `
            <div class="rc-msg-actions ${isMine ? 'is-mine' : 'is-other'} inline-flex items-center gap-0.5 bg-white border border-slate-200/90 rounded-full px-1.5 py-0.5 shadow-md">
                ${RC_QUICK_REACTIONS.map(em => `
                    <button type="button" onclick="toggleRuleChatReaction('${escapeJs(m.id)}', '${em}')" class="w-6 h-6 rounded-full hover:bg-slate-100 text-xs flex items-center justify-center transition-transform hover:scale-125" title="Thả ${em}">${em}</button>
                `).join('')}
                <span class="w-px h-3.5 bg-slate-200 mx-0.5"></span>
                <button type="button" onclick="setRuleChatReplyTo('${escapeJs(m.id)}', '${surface}')" class="w-6 h-6 rounded-full hover:bg-blue-50 text-slate-500 hover:text-[#0084ff] text-[10px] flex items-center justify-center" title="Trả lời">
                    <i class="fa-solid fa-reply"></i>
                </button>
                <button type="button" onclick="togglePinRuleChatMessage('${escapeJs(m.id)}')" class="w-6 h-6 rounded-full hover:bg-amber-50 ${isPinnedMsg ? 'text-amber-500' : 'text-slate-500 hover:text-amber-500'} text-[10px] flex items-center justify-center" title="${isPinnedMsg ? 'Bỏ ghim' : 'Ghim tin nhắn'}">
                    <i class="fa-solid fa-thumbtack"></i>
                </button>
                ${m.text ? `
                    <button type="button" onclick="copyRuleChatMessage('${escapeJs(m.id)}')" class="w-6 h-6 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-[10px] flex items-center justify-center" title="Sao chép">
                        <i class="fa-regular fa-copy"></i>
                    </button>
                ` : ''}
                ${canEdit ? `
                    <button type="button" onclick="startEditRuleChatMessage('${escapeJs(m.id)}', '${surface}')" class="w-6 h-6 rounded-full hover:bg-amber-50 text-slate-500 hover:text-amber-600 text-[10px] flex items-center justify-center" title="Chỉnh sửa">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                ` : ''}
                ${canDel ? `
                    <button type="button" onclick="confirmDeleteRuleChatMessage('${escapeJs(m.id)}')" class="w-6 h-6 rounded-full hover:bg-rose-50 text-slate-500 hover:text-rose-500 text-[10px] flex items-center justify-center" title="Gỡ tin nhắn">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                ` : ''}
            </div>
        `;

        const isOnlyThumb = m.text === '👍' && !m.imageUrl && !m.ruleId && !m.topicId && !m.replyTo && !m.sticker;
        const editedSpan = m.editedAt ? '<span class="text-[9.5px] opacity-75 italic ml-1">(đã sửa)</span>' : '';
        const contentInner = m.sticker
            ? `<div class="rc-sticker-card"><span class="text-4xl leading-none">${m.sticker.emoji}</span><span class="text-[11px] font-bold text-slate-600">${escapeHtml(m.sticker.label)}</span></div>`
            : (isOnlyThumb
                ? `<div class="text-3xl leading-none py-0.5 select-none">👍</div>`
                : `<div class="${isMine ? 'msg-bubble-me' : 'msg-bubble-other'} px-3.5 py-2.5 text-[13.5px] leading-relaxed break-words">
                    ${ruleBadgeHtml}${topicBadgeHtml}${replyQuoteHtml}
                    ${m.text ? `<div class="whitespace-pre-line">${formatChatRichTextHtml(m.text, searchQuery)}${editedSpan}</div>` : ''}
                    ${imageHtml}${inlineHelperHtml}
                </div>`);

        if (isMine) {
            htmlParts.push(`
                <div id="rc-msg-${surface}-${escapeHtml(m.id)}" class="rc-msg-row flex justify-end transition-colors">
                    <div class="rc-bubble-wrap flex flex-col items-end">
                        ${actionsHtml}
                        ${isStaffViewer ? `<div class="text-[10.5px] font-semibold text-slate-500 mb-1 px-1 flex items-center gap-1.5">${escapeHtml(senderName)} ${roleTag}</div>` : ''}
                        ${contentInner}
                        ${reactionsHtml}
                        ${idx === lastMsgIndex ? `
                            <div class="text-[10.5px] text-slate-400 mt-1 px-1 flex items-center gap-1">
                                <span>${formatChatTimeShort(m.createdAt)}</span>
                                ${(!m.isStaff && m.readByStaff) ? '· Đã xem' : ''}
                                ${(m.isStaff && !m.isAutoBot && m.readByUser) ? '· Đã xem' : ''}
                            </div>
                        ` : ''}
                    </div>
                </div>
            `);
        } else {
            htmlParts.push(`
                <div id="rc-msg-${surface}-${escapeHtml(m.id)}" class="rc-msg-row flex items-end gap-2 transition-colors">
                    <div class="w-7 h-7 rounded-full ${m.isStaff ? 'msg-avatar-grad text-white' : 'bg-blue-100 text-[#0084ff]'} text-[11px] font-extrabold flex items-center justify-center overflow-hidden shrink-0 mb-0.5">
                        ${(maskAsCskh || m.isAutoBot)
                            ? '<i class="fa-solid fa-headset text-xs"></i>'
                            : (senderAvatar ? `<img src="${escapeHtml(senderAvatar)}" alt="Avatar" class="w-full h-full object-cover">` : escapeHtml(senderName.charAt(0).toUpperCase()))}
                    </div>
                    <div class="rc-bubble-wrap flex flex-col items-start">
                        ${actionsHtml}
                        <div class="text-[10.5px] font-bold text-slate-500 mb-1 px-1 flex items-center gap-1.5">
                            <span>${escapeHtml(senderName)}</span>${roleTag}
                        </div>
                        ${contentInner}
                        ${reactionsHtml}
                    </div>
                </div>
            `);
        }
    });

    // Realtime typing bubble
    const showRemoteTyping = threadMeta
        ? (isStaffViewer ? isRemoteTypingActive(threadMeta, 'user') : isRemoteTypingActive(threadMeta, 'staff'))
        : false;
    if ((!isStaffViewer && ruleChatState.isBotTyping) || showRemoteTyping) {
        const typingLbl = !isStaffViewer
            ? 'CSKH đang nhập'
            : (showRemoteTyping ? 'Học viên đang nhập' : '');
        htmlParts.push(`
            <div class="flex items-end gap-2 animate-fade-in">
                <div class="w-7 h-7 rounded-full msg-avatar-grad text-white text-xs flex items-center justify-center shrink-0">
                    <i class="fa-solid fa-headset"></i>
                </div>
                <div class="msg-bubble-other px-3.5 py-2 flex items-center gap-2">
                    <span class="rc-typing-dots"><span></span><span></span><span></span></span>
                    ${typingLbl ? `<span class="text-[11.5px] text-slate-500 font-semibold">${typingLbl}…</span>` : ''}
                </div>
            </div>
        `);
        if (showRemoteTyping) {
            clearTimeout(remoteTypingRefreshTimer);
            remoteTypingRefreshTimer = setTimeout(() => refreshRuleChatUI(false), 6200);
        }
    }

    if (!isStaffViewer && !searchQuery && state.currentUser) {
        const myMeta = threadMeta || getThreadMeta(state.currentUser.id);
        if (myMeta.status === 'resolved') {
            htmlParts.push(`
                <div class="p-3 rounded-2xl bg-[#f0f2f5] text-center space-y-1.5 mt-2">
                    <div class="text-xs font-bold text-slate-700">
                        ${myMeta.rating > 0 ? `Cảm ơn bạn đã đánh giá ${myMeta.rating}/5 sao! ⭐` : 'Bạn thấy hỗ trợ vừa rồi thế nào?'}
                    </div>
                    <div class="flex items-center justify-center gap-1.5 text-lg">
                        ${[1, 2, 3, 4, 5].map(n => `
                            <button type="button" onclick="rateRuleChatSupport(${n})" class="fb-star-btn ${n <= myMeta.rating ? 'is-active' : ''}" title="${n} sao">
                                <i class="fa-solid fa-star"></i>
                            </button>
                        `).join('')}
                    </div>
                </div>
            `);
        }
    }

    if (!isStaffViewer && !searchQuery && ruleChatState.localBotNotices.length > 0) {
        ruleChatState.localBotNotices.forEach(bot => {
            htmlParts.push(`
                <div class="space-y-2 pt-1">
                    <div class="flex justify-end">
                        <div class="msg-bubble-me px-3.5 py-2 text-[13.5px] max-w-[82%] leading-snug">${escapeHtml(bot.question)}</div>
                    </div>
                    <div class="flex items-end gap-2">
                        <div class="w-7 h-7 rounded-full msg-avatar-grad text-white text-xs flex items-center justify-center shrink-0">
                            <i class="fa-solid fa-headset"></i>
                        </div>
                        <div class="msg-bubble-other px-4 py-3 text-[13.5px] leading-relaxed max-w-[85%] space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0084ff]">
                                    <i class="fa-solid fa-bolt text-amber-500"></i> CSKH · Trả lời nhanh
                                </span>
                                <button type="button" onclick="clearRuleChatBotNotices()" class="text-xs text-slate-400 hover:text-rose-500" title="Đóng"><i class="fa-solid fa-xmark"></i></button>
                            </div>
                            <div class="whitespace-pre-line">${bot.answerHtml}</div>
                            <div class="pt-1.5 border-t border-black/10">
                                <button type="button" onclick="focusRuleChatToAdmin()" class="text-xs font-bold text-[#0084ff] hover:underline">
                                    Cần hỏi thêm? Nhắn trực tiếp cho CSKH →
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `);
        });
    }

    return htmlParts.join('');
}

export function renderRuleChatPopup(scrollToBottom = false) {
    if (!state.currentUser || isRuleChatStaff()) return;
    const popup = document.getElementById('rule-chat-popup');
    const body = document.getElementById('rc-body');
    const titleEl = document.getElementById('rc-header-title');
    const subEl = document.getElementById('rc-header-sub');
    const ctxBar = document.getElementById('rc-context-bar');
    const statusBar = document.getElementById('rc-ticket-status-bar');
    const searchCntEl = document.getElementById('rc-msg-search-count');
    if (!popup || !body) return;

    const cfg = getRuleChatConfig();
    const myMeta = getThreadMeta(state.currentUser.id);
    applyRuleChatThemeVars('rule-chat-popup', myMeta.theme);
    const displayTitle = (!cfg.botTitle || /admin|nội dung/i.test(cfg.botTitle)) ? 'CSKH' : cfg.botTitle;
    if (titleEl) titleEl.textContent = displayTitle;
    if (subEl) subEl.textContent = isRemoteTypingActive(myMeta, 'staff') ? 'CSKH đang nhập…' : cfg.botStatus;

    ctxBar?.classList.toggle('hidden', !ruleChatState.showContextBar);
    populateRuleChatSelectOptions();
    syncRuleChatCategoryPills();
    syncRuleChatReplyPreview('popup');
    syncRuleChatEditPreview('popup');
    syncRuleChatAttachmentPreview('popup');
    renderRuleChatSuggestionsDrawer();
    renderPinnedMessageBar('rc-pinned-bar', state.currentUser.id, 'popup');
    if (ruleChatState.showThemeDrawer) renderRuleChatThemeDots();
    updateMessengerSendButtonUI();
    updateAutoSendImageUI();

    if (statusBar) {
        const stMeta = RC_TICKET_STATUS_META[myMeta.status] || RC_TICKET_STATUS_META.open;
        const showSt = myMeta.status !== 'open';
        statusBar.classList.toggle('hidden', !showSt);
        if (showSt) {
            statusBar.innerHTML = `
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${stMeta.cls}">
                    <i class="fa-solid ${stMeta.icon} text-[10px]"></i> ${stMeta.label}
                </span>
                ${myMeta.rating > 0 ? `<span class="text-[11px] font-bold text-amber-600"><i class="fa-solid fa-star text-amber-400 mr-0.5"></i>${myMeta.rating}/5</span>` : ''}
            `;
        }
    }

    const q = ruleChatState.showMsgSearch ? ruleChatState.msgSearchQuery : '';
    const myMsgs = state.appRuleChats.filter(m => m.threadUserId === state.currentUser.id);
    if (searchCntEl) {
        const matchNum = q ? myMsgs.filter(m => (m.text || '').toLowerCase().includes(q.toLowerCase())).length : 0;
        searchCntEl.textContent = q ? `${matchNum} kết quả` : '';
    }
    body.innerHTML = renderChatMessagesListHtml(myMsgs, false, 'popup', q, myMeta);
    if (scrollToBottom) body.scrollTop = body.scrollHeight;
}

window.handleRuleChatPopupSend = async function(e) {
    if (e) e.preventDefault();
    if (!state.currentUser || isRuleChatStaff()) return;
    const inp = document.getElementById('rc-input');
    let text = (inp?.value || '').trim();

    if (ruleChatState.editingMsg.popup) {
        const editId = ruleChatState.editingMsg.popup.id;
        const targetMsg = state.appRuleChats.find(m => m.id === editId);
        if (targetMsg && text) {
            await saveRuleChatMessageDoc({ ...targetMsg, text: text.slice(0, 1000), editedAt: new Date().toISOString() });
            showToast('Đã chỉnh sửa tin nhắn!', 'success');
        }
        cancelEditRuleChatMessage('popup');
        refreshRuleChatUI(false);
        return;
    }

    const imageUrl = ruleChatState.pendingImage.popup || '';
    if (!text && !imageUrl) text = '👍';

    let ruleId = '', ruleTitle = '', topicId = '', topicTitle = '';
    const category = ruleChatState.category || 'suggestion';
    const routeTo = category === 'abuse' ? 'moderation' : 'content';

    if (category === 'abuse') {
        topicId = ruleChatState.selectedTopicId || '';
        const t = topicId ? state.appTopics.find(x => x.id === topicId) : null;
        topicTitle = t ? `${t.title}${t.shareCode ? ' (' + t.shareCode + ')' : ''}` : '';
    } else {
        ruleId = ruleChatState.selectedRuleId || '';
        const r = ruleId ? state.appRules.find(x => x.id === ruleId) : null;
        ruleTitle = r ? `Bài ${r.num || ''} · ${r.title}` : '';
    }

    const metaPatch = { typingUserAt: 0 };
    if (getThreadMeta(state.currentUser.id).status === 'resolved') {
        metaPatch.status = 'open';
        metaPatch.rating = 0;
    }
    await saveRuleChatMetaDoc(state.currentUser.id, metaPatch);

    const msgObj = {
        id: 'rchat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        threadUserId: state.currentUser.id,
        threadUserName: state.currentUser.displayName || state.currentUser.username,
        threadUsername: state.currentUser.username || '',
        senderId: state.currentUser.id,
        senderName: state.currentUser.displayName || state.currentUser.username,
        senderRole: 'user',
        isStaff: false,
        isAutoBot: false,
        routeTo, ruleId, ruleTitle, topicId, topicTitle, category,
        text: text.slice(0, 1000),
        imageUrl,
        replyTo: ruleChatState.replyTo.popup ? { ...ruleChatState.replyTo.popup } : null,
        reactions: {},
        readByStaff: false,
        readByUser: true,
        createdAt: new Date().toISOString()
    };

    if (inp) { inp.value = ''; inp.style.height = 'auto'; }
    clearRuleChatImage('popup');
    clearRuleChatReplyTo('popup');
    ruleChatState.showEmoji = false;
    document.getElementById('rc-emoji-drawer')?.classList.add('hidden');
    updateMessengerSendButtonUI();

    await saveRuleChatMessageDoc(msgObj);
    if (typeof playSfx === 'function') playSfx('correct');
    refreshRuleChatUI(true);
    maybeTriggerAutoReplyWithImage(state.currentUser.id, msgObj.text || '');
};

export function findMatchingKeywordFlow(userText, cfg) {
    const low = String(userText || '').trim().toLowerCase();
    if (!low || low === '👍' || low.length < 2) return null;
    const activeFlows = (cfg.flows || []).filter(f => f && f.enabled !== false && (f.keywords || '').trim());
    for (const fl of activeFlows) {
        const kwList = String(fl.keywords || '')
            .split(/[,;\n]+/)
            .map(k => k.trim().toLowerCase())
            .filter(k => k.length >= 2);
        if (kwList.some(kw => low.includes(kw))) {
            return fl;
        }
    }
    return null;
}

export function maybeTriggerAutoReplyWithImage(threadUserId, latestUserText = '') {
    if (!state.currentUser || isRuleChatStaff() || !threadUserId) return;
    const cfg = getRuleChatConfig();
    if (!cfg.enabled) return;

    const existingMsgs = state.appRuleChats.filter(m => m.threadUserId === threadUserId);

    // 1. Ưu tiên nhận diện từ khóa khớp với một Gợi ý câu hỏi CSKH
    const matchedFlow = findMatchingKeywordFlow(latestUserText, cfg);
    if (matchedFlow) {
        const recentSameFlow = [...existingMsgs].reverse().find(m => m.isAutoBot && m.flowPromptId === matchedFlow.id);
        const withinCooldown = recentSameFlow && (Date.now() - new Date(recentSameFlow.createdAt || 0).getTime()) < 10 * 60 * 1000;
        if (!withinCooldown) {
            playCskhScriptSequence(threadUserId, matchedFlow, true);
            return;
        }
    }

    // 2. Nếu không khớp từ khóa riêng -> chạy Phản hồi chung + Ảnh tự động (theo tần suất đã cài)
    if (!cfg.autoReplyOnMessage) return;
    const replyText = (cfg.autoReplyText || '').trim();
    const replyImg = (cfg.autoReplyImageUrl || '').trim();
    if (!replyText && !replyImg) return;

    const lastBotAuto = [...existingMsgs].reverse().find(m => m.isAutoBot && m.isGeneralAutoReply);
    if (lastBotAuto && cfg.autoReplyCooldown !== 'always') {
        const lastTs = new Date(lastBotAuto.createdAt || 0).getTime();
        const now = Date.now();
        if (cfg.autoReplyCooldown === '30m' && (now - lastTs) < 30 * 60 * 1000) return;
        if (cfg.autoReplyCooldown === 'day') {
            const d1 = new Date(lastTs);
            const d2 = new Date(now);
            if (d1.getDate() === d2.getDate() && d1.getMonth() === d2.getMonth() && d1.getFullYear() === d2.getFullYear()) return;
        }
    }

    ruleChatState.isBotTyping = true;
    renderRuleChatPopup(true);

    setTimeout(async () => {
        ruleChatState.isBotTyping = false;
        if (!state.currentUser || state.currentUser.id !== threadUserId) return;
        const userName = state.currentUser.displayName || state.currentUser.username || 'bạn';
        await saveRuleChatMessageDoc({
            id: 'rchat_auto_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            threadUserId,
            threadUserName: state.currentUser.displayName || state.currentUser.username,
            threadUsername: state.currentUser.username || '',
            senderId: 'system_support_bot',
            senderName: 'CSKH',
            senderRole: 'content',
            isStaff: true,
            isAutoBot: true,
            isGeneralAutoReply: true,
            routeTo: 'content',
            ruleId: '', ruleTitle: '', topicId: '', topicTitle: '',
            category: 'chat',
            text: replyText.replace(/\{name\}/gi, userName),
            imageUrl: replyImg,
            replyTo: null,
            reactions: {},
            readByStaff: true,
            readByUser: true,
            createdAt: new Date().toISOString()
        });
        if (typeof playSfx === 'function') playSfx('tick', 3);
        refreshRuleChatUI(true);
    }, 680);
}

window.confirmDeleteRuleChatMessage = function(msgId) {
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg || !state.currentUser) return;
    if (msg.senderId !== state.currentUser.id && !isRuleChatStaff()) return;

    openConfirmModal(
        'Xóa tin nhắn?',
        'Bạn có chắc chắn muốn gỡ tin nhắn này?',
        async () => {
            await deleteRuleChatMessageDoc(msgId);
            refreshRuleChatUI(false);
            showToast('Đã gỡ tin nhắn.', 'info');
        }
    );
};

window.confirmDeleteRuleChatThread = function(threadUserId, displayName) {
    if (!isRuleChatStaff()) return;
    const msgs = state.appRuleChats.filter(m => m.threadUserId === threadUserId);
    if (msgs.length === 0) return;

    openConfirmModal(
        'Xóa cuộc trò chuyện?',
        `Xóa toàn bộ ${msgs.length} tin nhắn với "${displayName}"?`,
        async () => {
            await Promise.all(msgs.map(m => deleteRuleChatMessageDoc(m.id)));
            if (ruleChatState.adminActiveThreadId === threadUserId) ruleChatState.adminActiveThreadId = null;
            refreshRuleChatUI(false);
            showToast('Đã xóa cuộc trò chuyện.', 'success');
        }
    );
};

export function refreshRuleChatUI(scrollToBottom = false) {
    updateRuleChatWidgetVisibility();
    updateAdminFeedbackBadge();
    if (!isRuleChatStaff() && ruleChatState.isOpen && state.currentUser) {
        renderRuleChatPopup(scrollToBottom);
        markRuleChatThreadAsRead(state.currentUser.id, false);
    }
    if (state.currentView === 'admin' && state.currentAdminTab === 'feedbacks' && state.currentAdminFbSubtab === 'rulechat') {
        renderAdminRuleChatPanel(scrollToBottom);
    }
}

// ---------------- ADMIN FEEDBACK SUB-TABS, 2-COLUMN INBOX & AUTO-REPLY EDITOR ----------------
export function updateAdminFeedbackBadge() {
    if (!state.currentUser) return;
    const canTopic = isAdminUser() || hasPerm('moderation');
    const canRule = isRuleChatStaff();

    const topicOpen = canTopic ? state.appFeedbacks.filter(fb => fb.targetType === 'topic' && fb.status !== 'resolved').length : 0;
    const ruleUnread = canRule ? getRuleChatThreads(true).reduce((sum, th) => sum + th.unreadForStaff, 0) : 0;
    const totalPending = topicOpen + ruleUnread;

    const badgeTxt = totalPending > 99 ? '99+' : totalPending;
    ['admin-fb-pending-badge', 'nav-admin-badge', 'mnav-admin-badge'].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.textContent = badgeTxt; el.classList.toggle('hidden', totalPending === 0); }
    });

    const topicBadge = document.getElementById('admin-fb-topic-badge');
    if (topicBadge) { topicBadge.textContent = topicOpen; topicBadge.classList.toggle('hidden', topicOpen === 0); }
    const rcBadge = document.getElementById('admin-fb-rulechat-badge');
    if (rcBadge) { rcBadge.textContent = ruleUnread; rcBadge.classList.toggle('hidden', ruleUnread === 0); }
}

window.switchAdminFeedbackSubtab = function(subtab) {
    const canTopic = isAdminUser() || hasPerm('moderation');
    const canRule = isRuleChatStaff();
    const canAuto = canEditAutoReplyConfig();

    if (subtab === 'topic' && !canTopic) subtab = 'rulechat';
    if (subtab === 'rulechat' && !canRule) subtab = 'topic';
    if (subtab === 'autoreply' && !canAuto) subtab = canRule ? 'rulechat' : 'topic';
    state.currentAdminFbSubtab = subtab;

    const btnTopic = document.getElementById('admin-fb-subtab-topic');
    const btnRc = document.getElementById('admin-fb-subtab-rulechat');
    const btnAr = document.getElementById('admin-fb-subtab-autoreply');
    const paneTopic = document.getElementById('admin-fb-pane-topic');
    const paneRc = document.getElementById('admin-fb-pane-rulechat');
    const paneAr = document.getElementById('admin-fb-pane-autoreply');

    const actCls = 'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-1.5 bg-white text-brand-700 shadow-xs';
    const inactCls = 'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900';

    if (btnTopic) btnTopic.className = (subtab === 'topic' ? actCls : inactCls) + (canTopic ? '' : ' hidden');
    if (btnRc) btnRc.className = (subtab === 'rulechat' ? actCls : inactCls) + (canRule ? '' : ' hidden');
    if (btnAr) btnAr.className = (subtab === 'autoreply' ? actCls : inactCls) + (canAuto ? '' : ' hidden');

    if (paneTopic) paneTopic.classList.toggle('hidden', subtab !== 'topic' || !canTopic);
    if (paneRc) paneRc.classList.toggle('hidden', subtab !== 'rulechat' || !canRule);
    if (paneAr) paneAr.classList.toggle('hidden', subtab !== 'autoreply' || !canAuto);

    if (subtab === 'rulechat' && canRule) renderAdminRuleChatPanel(true);
    else if (subtab === 'autoreply' && canAuto) renderAdminAutoReplyEditor(true);
};

window.renderAdminFeedbacks = function() {
    updateAdminFeedbackBadge();
    const canTopic = isAdminUser() || hasPerm('moderation');
    const canRule = isRuleChatStaff();

    if (state.currentAdminFbSubtab === 'topic' && !canTopic && canRule) state.currentAdminFbSubtab = 'rulechat';
    else if (state.currentAdminFbSubtab === 'rulechat' && !canRule && canTopic) state.currentAdminFbSubtab = 'topic';
    switchAdminFeedbackSubtab(state.currentAdminFbSubtab);

    const statsBar = document.getElementById('admin-fb-stats-bar');
    if (statsBar && canTopic) {
        const allTopicFbs = state.appFeedbacks.filter(fb => fb.targetType === 'topic');
        const openCnt = allTopicFbs.filter(fb => fb.status !== 'resolved').length;
        const fiveStarCnt = allTopicFbs.filter(fb => (Number(fb.rating) || 5) === 5).length;
        const avgAll = allTopicFbs.length > 0
            ? (allTopicFbs.reduce((s, f) => s + (Number(f.rating) || 5), 0) / allTopicFbs.length).toFixed(1)
            : '—';
        statsBar.innerHTML = `
            <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0"><i class="fa-regular fa-comments"></i></div>
                <div><div class="text-[10px] font-bold text-slate-400 uppercase">Tổng bình luận</div><div class="text-lg font-black text-slate-900">${allTopicFbs.length}</div></div>
            </div>
            <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-hourglass-half"></i></div>
                <div><div class="text-[10px] font-bold text-slate-400 uppercase">Chờ xử lý</div><div class="text-lg font-black text-amber-600">${openCnt}</div></div>
            </div>
            <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-award"></i></div>
                <div><div class="text-[10px] font-bold text-slate-400 uppercase">Đánh giá 5★</div><div class="text-lg font-black text-amber-600">${fiveStarCnt}</div></div>
            </div>
            <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-star text-amber-400"></i></div>
                <div><div class="text-[10px] font-bold text-slate-400 uppercase">Điểm TB</div><div class="text-lg font-black text-slate-900">${avgAll}${allTopicFbs.length ? '<span class="text-xs font-bold text-slate-400">/5</span>' : ''}</div></div>
            </div>
        `;
    }

    const listEl = document.getElementById('admin-feedbacks-list');
    if (listEl && canTopic) {
        const statusFilter = document.getElementById('admin-fb-status-filter')?.value || 'all';
        const starFilterVal = document.getElementById('admin-fb-cat-filter')?.value || 'all';
        const kw = (document.getElementById('admin-fb-search')?.value || '').trim().toLowerCase();

        const items = state.appFeedbacks.filter(fb => {
            if (fb.targetType !== 'topic') return false;
            if (statusFilter === 'open' && fb.status === 'resolved') return false;
            if (statusFilter === 'resolved' && fb.status !== 'resolved') return false;
            if (starFilterVal !== 'all' && String(Number(fb.rating) || 5) !== starFilterVal) return false;
            if (kw) {
                const hay = `${fb.content || ''} ${fb.displayName || ''} ${fb.targetTitle || ''} ${(fb.tags || []).join(' ')} ${fb.wordRef?.en || ''} ${fb.wordRef?.vi || ''}`.toLowerCase();
                if (!hay.includes(kw)) return false;
            }
            return true;
        });

        items.sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
        });

        listEl.innerHTML = items.length === 0
            ? `<div class="p-10 text-center text-sm text-slate-400">Không có góp ý chủ đề nào khớp với bộ lọc hiện tại.</div>`
            : items.map(fb => renderFeedbackItemHtml(fb, true)).join('');
    }

    if (canRule && state.currentAdminFbSubtab === 'rulechat') renderAdminRuleChatPanel(false);
};

// ---- SOẠN GỢI Ý CÂU HỎI CSKH, KỊCH BẢN GIAO TIẾP & ẢNH TỰ ĐỘNG ----
export function renderAutoReplyImagePreviewBox(containerId, imgUrl, kind) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (imgUrl && imgUrl.startsWith('data:image/')) {
        el.innerHTML = `
            <div class="relative inline-block">
                <img src="${escapeHtml(imgUrl)}" alt="Ảnh tự động" onclick="openRuleChatLightbox('${escapeJs(imgUrl)}')"
                    class="max-h-36 w-auto rounded-2xl border border-slate-200 cursor-zoom-in object-cover shadow-2xs">
                <button type="button" onclick="clearAutoReplyImage('${kind}')" title="Xóa ảnh này"
                    class="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs flex items-center justify-center shadow-md">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        `;
    } else {
        el.innerHTML = `
            <button type="button" onclick="triggerAutoReplyImageUpload('${kind}')"
                class="w-full py-3.5 px-3 rounded-2xl border-2 border-dashed border-slate-200 hover:border-[#0084ff] bg-slate-50/60 hover:bg-blue-50/40 text-slate-500 hover:text-[#0084ff] transition-all flex items-center justify-center gap-2 text-xs font-semibold">
                <i class="fa-regular fa-image text-base opacity-75"></i>
                <span>Tải ảnh lên (hoặc Ctrl+V vào ô chữ)</span>
            </button>
        `;
    }
}

export function renderAdminAutoReplyEditor(reloadDraft = false) {
    if (!canEditAutoReplyConfig()) return;
    if (reloadDraft || !autoReplyDraft) autoReplyDraft = structuredClone(getRuleChatConfig());

    const enabledEl = document.getElementById('ar-enabled-toggle');
    const titleEl = document.getElementById('ar-bot-title');
    const statusEl = document.getElementById('ar-bot-status');
    const greetEl = document.getElementById('ar-greeting-text');
    const onMsgEl = document.getElementById('ar-autoreply-onmsg-toggle');
    const coolEl = document.getElementById('ar-autoreply-cooldown');
    const replyEl = document.getElementById('ar-reply-text');

    if (enabledEl) enabledEl.checked = autoReplyDraft.enabled !== false;
    if (titleEl && document.activeElement !== titleEl) titleEl.value = autoReplyDraft.botTitle || '';
    if (statusEl && document.activeElement !== statusEl) statusEl.value = autoReplyDraft.botStatus || '';
    if (greetEl && document.activeElement !== greetEl) greetEl.value = autoReplyDraft.greetingText || '';
    if (onMsgEl) onMsgEl.checked = autoReplyDraft.autoReplyOnMessage !== false;
    if (coolEl) coolEl.value = autoReplyDraft.autoReplyCooldown || 'day';
    if (replyEl && document.activeElement !== replyEl) replyEl.value = autoReplyDraft.autoReplyText || '';

    renderAutoReplyImagePreviewBox('ar-greeting-img-preview', autoReplyDraft.greetingImageUrl || '', 'greeting');
    renderAutoReplyImagePreviewBox('ar-reply-img-preview', autoReplyDraft.autoReplyImageUrl || '', 'reply');

    const qrEl = document.getElementById('ar-quick-replies-list');
    if (qrEl) {
        const qList = autoReplyDraft.quickReplies || [];
        qrEl.innerHTML = qList.length === 0
            ? '<div class="text-xs text-slate-400 italic">Chưa có mẫu trả lời nhanh nào.</div>'
            : qList.map((txt, idx) => `
                <div class="flex items-center gap-2">
                    <input type="text" value="${escapeHtml(txt)}" oninput="updateAutoReplyQuickTemplate(${idx}, this.value)"
                        placeholder="Nhập câu trả lời nhanh..."
                        class="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#0084ff]">
                    <button type="button" onclick="removeAutoReplyQuickTemplate(${idx})" class="w-8 h-8 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-500 flex items-center justify-center shrink-0" title="Xóa mẫu">
                        <i class="fa-solid fa-trash-can text-xs"></i>
                    </button>
                </div>
            `).join('');
    }

    const countEl = document.getElementById('ar-flows-count');
    const flowsEl = document.getElementById('ar-flows-editor-list');
    const flows = autoReplyDraft.flows || [];
    if (countEl) countEl.textContent = flows.length;
    if (flowsEl) {
        flowsEl.innerHTML = flows.length === 0
            ? '<div class="p-8 text-center text-xs text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl">Chưa có gợi ý câu hỏi nào. Bấm <b>"+ Thêm gợi ý câu hỏi"</b> để soạn câu giao tiếp tự động cho CSKH.</div>'
            : flows.map((fl, idx) => {
                const presetType = fl.category === 'abuse' ? 'abuse' : (fl.category === 'bug' ? 'rule_bug' : (fl.category === 'question' ? 'question' : 'general'));
                const hasImg = Boolean(fl.autoBotImageUrl && fl.autoBotImageUrl.startsWith('data:image/'));
                const bubbleCount = Math.max(1, splitAutoReplyScriptParts(fl.autoBotReply || '').length);
                return `
                    <div class="p-4 rounded-2xl bg-slate-50/85 border border-slate-200/85 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-2">
                                <span class="w-6 h-6 rounded-lg bg-[#0084ff] text-white text-[11px] font-extrabold flex items-center justify-center">${idx + 1}</span>
                                <label class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                                    <input type="checkbox" ${fl.enabled !== false ? 'checked' : ''} onchange="updateAutoReplyFlowField(${idx}, 'enabled', this.checked)" class="accent-[#0084ff]">
                                    <span>Hiển thị</span>
                                </label>
                                <span class="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-500">${bubbleCount} tin nhắn</span>
                            </div>
                            <div class="flex flex-wrap items-center gap-1">
                                <select onchange="updateAutoReplyFlowPreset(${idx}, this.value)" class="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 outline-none">
                                    <option value="rule_bug" ${presetType === 'rule_bug' ? 'selected' : ''}>Phát hiện lỗi (tự gắn bài Quy tắc)</option>
                                    <option value="abuse" ${presetType === 'abuse' ? 'selected' : ''}>Báo vi phạm (tới Kiểm duyệt)</option>
                                    <option value="question" ${presetType === 'question' ? 'selected' : ''}>Thắc mắc / Hướng dẫn</option>
                                    <option value="general" ${presetType === 'general' ? 'selected' : ''}>Góp ý / Chung</option>
                                </select>
                                <button type="button" onclick="previewAutoReplyFlowTest(${idx})" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold inline-flex items-center gap-1" title="Xem mô phỏng CSKH gửi tin nhắn tự động">
                                    <i class="fa-solid fa-play text-[9px]"></i> Test thử
                                </button>
                                <button type="button" onclick="moveAutoReplyFlow(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-35 text-slate-600 text-[10px]"><i class="fa-solid fa-arrow-up"></i></button>
                                <button type="button" onclick="moveAutoReplyFlow(${idx}, 1)" ${idx === flows.length - 1 ? 'disabled' : ''} class="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-35 text-slate-600 text-[10px]"><i class="fa-solid fa-arrow-down"></i></button>
                                <button type="button" onclick="removeAutoReplyFlow(${idx})" class="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10px]"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Câu hỏi gợi ý hiển thị cho học viên *</label>
                                <input type="text" value="${escapeHtml(fl.title || '')}" oninput="updateAutoReplyFlowField(${idx}, 'title', this.value)"
                                    placeholder="VD: Phát hiện lỗi bài học / từ vựng"
                                    class="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#0084ff]">
                            </div>
                            <div>
                                <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Từ khóa tự kích hoạt (ngăn cách dấu phẩy)</label>
                                <input type="text" value="${escapeHtml(fl.keywords || '')}" oninput="updateAutoReplyFlowField(${idx}, 'keywords', this.value)"
                                    placeholder="VD: lỗi, sai, bug, đáp án"
                                    class="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-[#0084ff]">
                            </div>
                        </div>

                        <div>
                            <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Câu tự gửi thay học viên khi bấm vào gợi ý</label>
                            <input type="text" value="${escapeHtml(fl.autoUserText || '')}" oninput="updateAutoReplyFlowField(${idx}, 'autoUserText', this.value)"
                                placeholder="VD: Chào CSKH, mình phát hiện có lỗi ạ!"
                                class="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-[#0084ff]">
                        </div>

                        <div>
                            <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                                <label class="text-[10px] font-bold text-slate-500 uppercase">Câu giao tiếp CSKH tự động gửi (hỗ trợ **in đậm**, {name})</label>
                                <div class="flex items-center gap-1">
                                    <button type="button" onclick="insertFlowReplySnippet(${idx}, 'name')" class="px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-[#0084ff] text-[10px] font-bold">+ {name}</button>
                                    <button type="button" onclick="insertFlowReplySnippet(${idx}, 'sep')" class="px-2 py-0.5 rounded-md bg-violet-50 hover:bg-violet-100 text-violet-700 text-[10px] font-bold" title="Tách thành 2 bong bóng tin nhắn liên tiếp">+ Tách bong bóng (---)</button>
                                </div>
                            </div>
                            <textarea id="ar-flow-reply-${idx}" rows="3" oninput="updateAutoReplyFlowField(${idx}, 'autoBotReply', this.value)"
                                onpaste="handleAutoReplyFlowImagePaste(event, ${idx})"
                                placeholder="Chào {name}, cảm ơn bạn đã báo cho CSKH nhé!&#10;---&#10;Bạn mô tả chi tiết giúp CSKH nha..."
                                class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs leading-relaxed outline-none focus:border-[#0084ff] resize-y">${escapeHtml(fl.autoBotReply || '')}</textarea>
                        </div>

                        <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                            ${hasImg ? `
                                <div class="flex items-center gap-2.5">
                                    <div class="relative inline-block">
                                        <img src="${escapeHtml(fl.autoBotImageUrl)}" alt="Ảnh kịch bản" onclick="openRuleChatLightbox('${escapeJs(fl.autoBotImageUrl)}')"
                                            class="h-14 w-auto rounded-xl border border-slate-200 cursor-zoom-in object-cover">
                                        <button type="button" onclick="clearAutoReplyFlowImage(${idx})" class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center shadow-sm"><i class="fa-solid fa-xmark"></i></button>
                                    </div>
                                    <span class="text-[11px] font-semibold text-emerald-700"><i class="fa-solid fa-check mr-1"></i>Tự gửi kèm ảnh này</span>
                                </div>
                            ` : `
                                <span class="text-[11px] text-slate-400"><i class="fa-regular fa-image mr-1"></i>Chưa gắn ảnh minh họa (hoặc nhấn Ctrl+V trong ô trên)</span>
                            `}
                            <button type="button" onclick="triggerAutoReplyFlowImageUpload(${idx})" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0084ff] hover:text-[#0084ff] text-slate-600 text-[11px] font-bold inline-flex items-center gap-1 transition-colors">
                                <i class="fa-regular fa-image"></i> ${hasImg ? 'Đổi ảnh' : 'Gắn ảnh tự động'}
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
    }
}

window.onAutoReplyFieldChange = function() {
    if (!autoReplyDraft) autoReplyDraft = structuredClone(getRuleChatConfig());
    autoReplyDraft.enabled = Boolean(document.getElementById('ar-enabled-toggle')?.checked);
    autoReplyDraft.botTitle = document.getElementById('ar-bot-title')?.value || '';
    autoReplyDraft.botStatus = document.getElementById('ar-bot-status')?.value || '';
    autoReplyDraft.greetingText = document.getElementById('ar-greeting-text')?.value || '';
    autoReplyDraft.autoReplyOnMessage = Boolean(document.getElementById('ar-autoreply-onmsg-toggle')?.checked);
    autoReplyDraft.autoReplyCooldown = document.getElementById('ar-autoreply-cooldown')?.value || 'day';
    autoReplyDraft.autoReplyText = document.getElementById('ar-reply-text')?.value || '';
};

window.triggerAutoReplyImageUpload = function(kind = 'reply') {
    const inp = document.getElementById(kind === 'greeting' ? 'ar-greeting-img-input' : 'ar-reply-img-input');
    if (inp) { inp.value = ''; inp.click(); }
};

window.handleAutoReplyImageUpload = async function(event, kind = 'reply') {
    const file = event.target?.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    if (!autoReplyDraft) autoReplyDraft = structuredClone(getRuleChatConfig());
    try {
        const dataUrl = await compressChatImageFile(file, 760);
        if (kind === 'greeting') autoReplyDraft.greetingImageUrl = dataUrl;
        else autoReplyDraft.autoReplyImageUrl = dataUrl;
        renderAdminAutoReplyEditor(false);
        showToast('Đã tải ảnh tự động! Nhớ bấm "Lưu cấu hình" để áp dụng.', 'success');
    } catch (err) {
        showToast('Không thể xử lý ảnh này!', 'error');
    }
};

window.handleAutoReplyImagePaste = async function(e, kind = 'reply') {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
            e.preventDefault();
            const file = item.getAsFile();
            if (!file) return;
            if (!autoReplyDraft) autoReplyDraft = structuredClone(getRuleChatConfig());
            try {
                const dataUrl = await compressChatImageFile(file, 760);
                if (kind === 'greeting') autoReplyDraft.greetingImageUrl = dataUrl;
                else autoReplyDraft.autoReplyImageUrl = dataUrl;
                renderAdminAutoReplyEditor(false);
                showToast('Đã dán ảnh tự động! Nhớ bấm "Lưu cấu hình".', 'success');
            } catch (err) {
                showToast('Không thể dán ảnh này.', 'error');
            }
            return;
        }
    }
};

window.clearAutoReplyImage = function(kind = 'reply') {
    if (!autoReplyDraft) autoReplyDraft = structuredClone(getRuleChatConfig());
    if (kind === 'greeting') autoReplyDraft.greetingImageUrl = '';
    else autoReplyDraft.autoReplyImageUrl = '';
    renderAdminAutoReplyEditor(false);
};

window.triggerAutoReplyFlowImageUpload = function(idx) {
    flowImageUploadIdx = idx;
    const inp = document.getElementById('ar-flow-img-input');
    if (inp) { inp.value = ''; inp.click(); }
};

window.handleAutoReplyFlowImageChange = async function(event) {
    const file = event.target?.files?.[0];
    if (!file || !file.type.startsWith('image/') || flowImageUploadIdx < 0) return;
    if (!autoReplyDraft?.flows?.[flowImageUploadIdx]) return;
    try {
        autoReplyDraft.flows[flowImageUploadIdx].autoBotImageUrl = await compressChatImageFile(file, 760);
        renderAdminAutoReplyEditor(false);
        showToast('Đã gắn ảnh tự động cho câu hỏi gợi ý! Nhớ bấm "Lưu cấu hình".', 'success');
    } catch (err) {
        showToast('Không thể xử lý ảnh này!', 'error');
    }
};

window.handleAutoReplyFlowImagePaste = async function(e, idx) {
    const items = e.clipboardData?.items;
    if (!items || !autoReplyDraft?.flows?.[idx]) return;
    for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
            e.preventDefault();
            const file = item.getAsFile();
            if (!file) return;
            try {
                autoReplyDraft.flows[idx].autoBotImageUrl = await compressChatImageFile(file, 760);
                renderAdminAutoReplyEditor(false);
                showToast('Đã dán ảnh tự động cho gợi ý câu hỏi!', 'success');
            } catch (err) {
                showToast('Không thể dán ảnh này.', 'error');
            }
            return;
        }
    }
};

window.clearAutoReplyFlowImage = function(idx) {
    if (!autoReplyDraft?.flows?.[idx]) return;
    autoReplyDraft.flows[idx].autoBotImageUrl = '';
    renderAdminAutoReplyEditor(false);
};

window.insertFlowReplySnippet = function(idx, kind) {
    const el = document.getElementById(`ar-flow-reply-${idx}`);
    if (!el || !autoReplyDraft?.flows?.[idx]) return;
    const snippet = kind === 'sep' ? '\n---\n' : (kind === 'name' ? '{name}' : String(kind || ''));
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, start) + snippet + el.value.slice(end);
    autoReplyDraft.flows[idx].autoBotReply = el.value;
    el.focus();
    el.setSelectionRange(start + snippet.length, start + snippet.length);
};

window.insertNameTokenInGreeting = function() {
    const el = document.getElementById('ar-greeting-text');
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, start) + '{name}' + el.value.slice(end);
    el.focus();
    el.setSelectionRange(start + 6, start + 6);
    onAutoReplyFieldChange();
};

window.updateAutoReplyQuickTemplate = function(idx, val) { if (autoReplyDraft) autoReplyDraft.quickReplies[idx] = val; };
window.addAutoReplyQuickTemplate = function() {
    if (!autoReplyDraft) autoReplyDraft = structuredClone(getRuleChatConfig());
    autoReplyDraft.quickReplies.push('');
    renderAdminAutoReplyEditor(false);
};
window.removeAutoReplyQuickTemplate = function(idx) {
    if (!autoReplyDraft) return;
    autoReplyDraft.quickReplies.splice(idx, 1);
    renderAdminAutoReplyEditor(false);
};

window.addAutoReplyFlowDraft = function() {
    if (!autoReplyDraft) autoReplyDraft = structuredClone(getRuleChatConfig());
    if (!Array.isArray(autoReplyDraft.flows)) autoReplyDraft.flows = [];
    autoReplyDraft.flows.push({
        id: 'flow_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        enabled: true,
        title: 'Gợi ý câu hỏi mới',
        category: 'suggestion',
        routeTo: 'content',
        attachMode: 'none',
        keywords: '',
        autoUserText: 'Chào CSKH, mình cần hỗ trợ về...',
        autoBotReply: 'Chào {name}! CSKH đã nhận được yêu cầu của bạn rồi nè 😊\n---\nBạn chia sẻ thêm chi tiết bên dưới để tụi mình hỗ trợ nhanh nhất nha!',
        autoBotImageUrl: '',
        placeholder: 'Nhập nội dung của bạn...'
    });
    renderAdminAutoReplyEditor(false);
};

window.updateAutoReplyFlowField = function(idx, field, val) {
    if (autoReplyDraft?.flows?.[idx]) autoReplyDraft.flows[idx][field] = val;
};

window.updateAutoReplyFlowPreset = function(idx, presetType) {
    const fl = autoReplyDraft?.flows?.[idx];
    if (!fl) return;
    if (presetType === 'rule_bug') { fl.category = 'bug'; fl.routeTo = 'content'; fl.attachMode = 'rule'; }
    else if (presetType === 'abuse') { fl.category = 'abuse'; fl.routeTo = 'moderation'; fl.attachMode = 'topic'; }
    else if (presetType === 'question') { fl.category = 'question'; fl.routeTo = 'content'; fl.attachMode = 'rule'; }
    else { fl.category = 'suggestion'; fl.routeTo = 'content'; fl.attachMode = 'none'; }
};

window.moveAutoReplyFlow = function(idx, dir) {
    if (!autoReplyDraft?.flows) return;
    const target = idx + dir;
    if (target < 0 || target >= autoReplyDraft.flows.length) return;
    [autoReplyDraft.flows[idx], autoReplyDraft.flows[target]] = [autoReplyDraft.flows[target], autoReplyDraft.flows[idx]];
    renderAdminAutoReplyEditor(false);
};

window.removeAutoReplyFlow = function(idx) {
    if (!autoReplyDraft?.flows) return;
    autoReplyDraft.flows.splice(idx, 1);
    renderAdminAutoReplyEditor(false);
};

let arTestTimers = [];
window.previewAutoReplyFlowTest = function(idx) {
    const fl = autoReplyDraft?.flows?.[idx];
    const modal = document.getElementById('ar-test-modal');
    const body = document.getElementById('ar-test-body');
    const sub = document.getElementById('ar-test-subtitle');
    if (!fl || !modal || !body) return;

    arTestTimers.forEach(t => clearTimeout(t));
    arTestTimers = [];

    const sampleName = state.currentUser?.displayName || 'Minh Anh';
    if (sub) sub.textContent = `Khi học viên chọn: "${fl.title || 'Gợi ý'}"`;

    const parts = splitAutoReplyScriptParts(fl.autoBotReply || '');
    const imgUrl = (fl.autoBotImageUrl || '').trim();
    const bubbles = parts.length > 0 ? parts : (imgUrl ? [''] : ['(Chưa nhập nội dung trả lời)']);

    body.innerHTML = `
        <div class="flex justify-end animate-fade-in">
            <div class="msg-bubble-me px-3.5 py-2 text-[13px] max-w-[82%]">
                ${escapeHtml(fl.autoUserText || fl.title || '')}
            </div>
        </div>
    `;
    modal.classList.remove('hidden');

    const appendTyping = () => {
        const div = document.createElement('div');
        div.id = 'ar-test-typing-row';
        div.className = 'flex items-end gap-2 animate-fade-in';
        div.innerHTML = `
            <div class="w-7 h-7 rounded-full msg-avatar-grad text-white text-xs flex items-center justify-center shrink-0"><i class="fa-solid fa-headset"></i></div>
            <div class="msg-bubble-other px-3.5 py-2 flex items-center gap-2"><span class="rc-typing-dots"><span></span><span></span><span></span></span><span class="text-[11px] text-slate-500 font-semibold">CSKH đang nhập…</span></div>
        `;
        body.appendChild(div);
        body.scrollTop = body.scrollHeight;
    };

    const runStep = (i) => {
        appendTyping();
        const t = setTimeout(() => {
            document.getElementById('ar-test-typing-row')?.remove();
            const isLast = i === bubbles.length - 1;
            const textHtml = (bubbles[i] || '').replace(/\{name\}/gi, sampleName);
            const imgHtml = (isLast && imgUrl && imgUrl.startsWith('data:image/'))
                ? `<div class="${textHtml ? 'mt-2' : ''}"><img src="${escapeHtml(imgUrl)}" alt="Ảnh minh họa" class="max-h-40 w-auto rounded-xl border border-slate-200 object-cover"></div>`
                : '';

            const row = document.createElement('div');
            row.className = 'flex items-end gap-2 animate-fade-in';
            row.innerHTML = `
                <div class="w-7 h-7 rounded-full msg-avatar-grad text-white text-xs flex items-center justify-center shrink-0"><i class="fa-solid fa-headset"></i></div>
                <div class="max-w-[84%]">
                    ${i === 0 ? '<div class="text-[10px] font-bold text-slate-500 mb-0.5 px-1">CSKH <span class="px-1.5 py-0.5 rounded bg-blue-50 text-[#0084ff] text-[9px]">Tự động</span></div>' : ''}
                    <div class="msg-bubble-other px-3.5 py-2 text-[13px] leading-relaxed">
                        ${textHtml ? `<div class="whitespace-pre-line">${formatChatRichTextHtml(textHtml)}</div>` : ''}
                        ${imgHtml}
                    </div>
                </div>
            `;
            body.appendChild(row);
            body.scrollTop = body.scrollHeight;
            if (!isLast) runStep(i + 1);
        }, i === 0 ? 520 : 760);
        arTestTimers.push(t);
    };
    runStep(0);
};

window.saveAutoReplyConfigFromEditor = async function() {
    if (!canEditAutoReplyConfig()) return;
    onAutoReplyFieldChange();
    const cleanFlows = (autoReplyDraft.flows || [])
        .map(f => ({
            ...f,
            title: String(f.title || '').trim(),
            keywords: String(f.keywords || '').trim(),
            autoUserText: String(f.autoUserText || f.title || '').trim(),
            autoBotReply: String(f.autoBotReply || '').trim(),
            autoBotImageUrl: typeof f.autoBotImageUrl === 'string' ? f.autoBotImageUrl : ''
        }))
        .filter(f => f.title.length > 0);
    const cleanQuick = (autoReplyDraft.quickReplies || []).map(s => String(s || '').trim()).filter(Boolean);

    const payload = {
        enabled: autoReplyDraft.enabled !== false,
        botTitle: (autoReplyDraft.botTitle || DEFAULT_AUTO_REPLY_CONFIG.botTitle).trim(),
        botStatus: (autoReplyDraft.botStatus || DEFAULT_AUTO_REPLY_CONFIG.botStatus).trim(),
        greetingText: (autoReplyDraft.greetingText || DEFAULT_AUTO_REPLY_CONFIG.greetingText).trim(),
        greetingImageUrl: autoReplyDraft.greetingImageUrl || '',
        autoReplyOnMessage: autoReplyDraft.autoReplyOnMessage !== false,
        autoReplyCooldown: autoReplyDraft.autoReplyCooldown || 'day',
        autoReplyText: (autoReplyDraft.autoReplyText || '').trim(),
        autoReplyImageUrl: autoReplyDraft.autoReplyImageUrl || '',
        flows: cleanFlows,
        quickReplies: cleanQuick.length > 0 ? cleanQuick : DEFAULT_AUTO_REPLY_CONFIG.quickReplies
    };

    await saveRuleChatConfigDoc(payload);
    autoReplyDraft = structuredClone(payload);
    renderAdminAutoReplyEditor(true);
    showToast('Đã lưu & đồng bộ Gợi ý câu hỏi + Kịch bản CSKH!', 'success');
};

window.resetAutoReplyConfigToDefault = function() {
    if (!canEditAutoReplyConfig()) return;
    openConfirmModal(
        'Khôi phục kịch bản CSKH mặc định?',
        'Lời chào, các gợi ý câu hỏi và ảnh tự động sẽ quay về bộ mẫu ban đầu.',
        async () => {
            const def = structuredClone(DEFAULT_AUTO_REPLY_CONFIG);
            await saveRuleChatConfigDoc(def);
            autoReplyDraft = structuredClone(def);
            renderAdminAutoReplyEditor(true);
            showToast('Đã khôi phục cấu hình CSKH mặc định!', 'success');
        }
    );
};

// ---- HỘP THƯ 2 CỘT CHO ADMIN / NỘI DUNG / KIỂM DUYỆT ----
window.setAdminRuleChatFilter = function(filterKey) {
    ruleChatState.adminFilter = filterKey || 'all';
    document.querySelectorAll('#admin-rc-filter-pills .arc-filter-pill').forEach(btn => {
        const act = btn.dataset.arcf === ruleChatState.adminFilter;
        btn.className = act
            ? 'arc-filter-pill px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#0084ff] text-white whitespace-nowrap'
            : 'arc-filter-pill px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap';
    });
    renderAdminRuleChatPanel(false);
};

window.selectAdminRuleChatThread = function(threadUserId) {
    ruleChatState.adminActiveThreadId = threadUserId;
    clearRuleChatReplyTo('admin');
    cancelEditRuleChatMessage('admin');
    clearRuleChatImage('admin');
    markRuleChatThreadAsRead(threadUserId, true);
    renderAdminRuleChatPanel(true);
    setTimeout(() => document.getElementById('admin-rc-reply-input')?.focus(), 60);
};

window.renderAdminRuleChatPanel = function(scrollToBottom = false) {
    if (!isRuleChatStaff()) return;
    const threadsListEl = document.getElementById('admin-rc-threads-list');
    const headerEl = document.getElementById('admin-rc-chat-header');
    const msgsEl = document.getElementById('admin-rc-messages');
    const compWrap = document.getElementById('admin-rc-composer-wrap');
    const quickBar = document.getElementById('admin-rc-quick-replies');
    const noteBar = document.getElementById('admin-rc-staff-note-bar');
    const noteInput = document.getElementById('admin-rc-staff-note-input');
    if (!threadsListEl || !headerEl || !msgsEl || !compWrap) return;

    const cfg = getRuleChatConfig();
    if (quickBar) {
        quickBar.innerHTML = `
            <span class="text-[10px] font-bold text-slate-400 uppercase shrink-0 mr-1"><i class="fa-solid fa-bolt text-amber-500"></i> Nhanh:</span>
            ${cfg.quickReplies.map((txt, idx) => `
                <button type="button" onclick="applyStaffQuickReply('admin', ${idx})"
                    class="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#0084ff] text-[11px] font-semibold whitespace-nowrap transition-colors shrink-0">
                    ${escapeHtml(txt.slice(0, 38))}${txt.length > 38 ? '…' : ''}
                </button>
            `).join('')}
        `;
    }

    const keyword = (document.getElementById('admin-rc-search')?.value || '').trim().toLowerCase();
    const allThreads = getRuleChatThreads(true);
    const filteredThreads = allThreads.filter(th => {
        if (ruleChatState.adminFilter === 'unread' && th.unreadForStaff === 0) return false;
        if (ruleChatState.adminFilter === 'abuse' && !th.hasAbuseReport) return false;
        if (ruleChatState.adminFilter === 'open' && th.status === 'resolved') return false;
        if (ruleChatState.adminFilter === 'resolved' && th.status !== 'resolved') return false;
        if (!keyword) return true;
        return th.displayName.toLowerCase().includes(keyword) ||
            th.username.toLowerCase().includes(keyword) ||
            th.messages.some(m =>
                (m.text || '').toLowerCase().includes(keyword) ||
                (m.ruleTitle || '').toLowerCase().includes(keyword) ||
                (m.topicTitle || '').toLowerCase().includes(keyword)
            );
    });

    if (allThreads.length > 0 && (!ruleChatState.adminActiveThreadId || !allThreads.some(t => t.threadUserId === ruleChatState.adminActiveThreadId))) {
        ruleChatState.adminActiveThreadId = allThreads[0].threadUserId;
    }

    threadsListEl.innerHTML = filteredThreads.length === 0
        ? `<div class="p-8 text-center text-xs text-slate-400">${allThreads.length === 0 ? 'Chưa có tin nhắn góp ý nào từ học viên.' : 'Không tìm thấy cuộc trò chuyện phù hợp.'}</div>`
        : filteredThreads.map(th => {
            const isAct = th.threadUserId === ruleChatState.adminActiveThreadId;
            const last = th.lastMsg;
            const preview = last ? ((last.isStaff ? (last.isAutoBot ? '🤖 ' : 'Bạn: ') : '') + (last.sticker ? `${last.sticker.emoji} ${last.sticker.label}` : (last.text || (last.imageUrl ? '📷 Hình ảnh' : '')))) : '';
            const stMeta = RC_TICKET_STATUS_META[th.status] || RC_TICKET_STATUS_META.open;
            return `
                <button type="button" onclick="selectAdminRuleChatThread('${escapeJs(th.threadUserId)}')"
                    class="w-full p-3.5 text-left flex items-center gap-3 transition-colors ${isAct ? 'bg-blue-50/90 border-l-4 border-[#0084ff]' : 'hover:bg-white'}">
                    <div class="relative w-10 h-10 rounded-full bg-blue-100 text-[#0084ff] font-extrabold text-xs flex items-center justify-center overflow-hidden shrink-0">
                        ${th.avatarUrl ? `<img src="${escapeHtml(th.avatarUrl)}" alt="Avatar" class="w-full h-full object-cover">` : escapeHtml(th.displayName.charAt(0).toUpperCase())}
                        ${th.unreadForStaff > 0 ? '<span class="absolute top-0 right-0 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white"></span>' : ''}
                    </div>
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-xs sm:text-sm font-extrabold text-slate-900 truncate flex items-center gap-1">
                                ${th.pinned ? '<i class="fa-solid fa-thumbtack text-amber-500 text-[10px]"></i>' : ''}
                                ${escapeHtml(th.displayName)}
                            </span>
                            <span class="text-[10px] text-slate-400 shrink-0">${formatChatTimeShort(last?.createdAt)}</span>
                        </div>
                        <div class="flex items-center justify-between gap-2 mt-0.5">
                            <span class="text-xs ${th.unreadForStaff > 0 ? 'font-bold text-slate-800' : 'text-slate-500'} truncate">${escapeHtml(preview)}</span>
                            ${th.unreadForStaff > 0 ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shrink-0">${th.unreadForStaff}</span>` : ''}
                        </div>
                        <div class="flex items-center gap-1.5 mt-1">
                            <span class="px-1.5 py-0.5 rounded-md border text-[9px] font-bold ${stMeta.cls}">${stMeta.label}</span>
                            ${th.hasAbuseReport ? '<span class="px-1.5 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200/80 text-[9px] font-bold"><i class="fa-solid fa-flag mr-0.5"></i>Vi phạm</span>' : ''}
                            ${th.staffNote ? '<span class="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-bold"><i class="fa-solid fa-note-sticky mr-0.5"></i>Ghi chú</span>' : ''}
                            ${th.rating > 0 ? `<span class="text-[9px] font-bold text-amber-600"><i class="fa-solid fa-star text-amber-400"></i> ${th.rating}</span>` : ''}
                        </div>
                    </div>
                </button>
            `;
        }).join('');

    const activeThread = allThreads.find(t => t.threadUserId === ruleChatState.adminActiveThreadId);
    if (!activeThread) {
        headerEl.innerHTML = '<div class="text-xs text-slate-400 font-medium">Chưa có cuộc trò chuyện nào được chọn.</div>';
        msgsEl.innerHTML = `
            <div class="h-full flex flex-col items-center justify-center text-center py-12 text-slate-400">
                <i class="fa-brands fa-facebook-messenger text-3xl mb-2 opacity-40 text-[#0084ff]"></i>
                <p class="text-sm font-semibold">Tin nhắn từ bong bóng Messenger của học viên sẽ hiển thị tại đây.</p>
            </div>
        `;
        document.getElementById('admin-rc-pinned-bar')?.classList.add('hidden');
        noteBar?.classList.add('hidden');
        compWrap.classList.add('hidden');
        return;
    }

    if (activeThread.unreadForStaff > 0) markRuleChatThreadAsRead(activeThread.threadUserId, true);

    const activeMeta = getThreadMeta(activeThread.threadUserId);
    applyRuleChatThemeVars('admin-fb-pane-rulechat', activeMeta.theme);
    renderPinnedMessageBar('admin-rc-pinned-bar', activeThread.threadUserId, 'admin');

    if (noteBar) {
        const showNote = ruleChatState.showStaffNote || Boolean(activeMeta.staffNote);
        noteBar.classList.toggle('hidden', !showNote);
        if (noteInput && document.activeElement !== noteInput) noteInput.value = activeMeta.staffNote || '';
    }

    const stMeta = RC_TICKET_STATUS_META[activeThread.status] || RC_TICKET_STATUS_META.open;
    headerEl.innerHTML = `
        <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 rounded-full bg-blue-100 text-[#0084ff] font-extrabold text-xs flex items-center justify-center overflow-hidden shrink-0">
                ${activeThread.avatarUrl ? `<img src="${escapeHtml(activeThread.avatarUrl)}" alt="Avatar" class="w-full h-full object-cover">` : escapeHtml(activeThread.displayName.charAt(0).toUpperCase())}
            </div>
            <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                    <button type="button" onclick="openAuthorProfile('${escapeJs(activeThread.threadUserId)}', '${escapeJs(activeThread.displayName)}')" class="text-sm font-extrabold text-slate-900 hover:text-[#0084ff] hover:underline truncate">
                        ${escapeHtml(activeThread.displayName)}
                    </button>
                    <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${stMeta.cls}">${stMeta.label}</span>
                    ${activeThread.rating > 0 ? `<span class="text-[11px] font-bold text-amber-600"><i class="fa-solid fa-star text-amber-400 mr-0.5"></i>${activeThread.rating}/5</span>` : ''}
                </div>
                <div class="text-[11px] font-mono text-slate-500">@${escapeHtml(activeThread.username || 'hocvien')} · ${activeThread.messages.length} tin nhắn</div>
            </div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            <button type="button" onclick="toggleAdminStaffNoteBar()"
                class="px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-colors ${(ruleChatState.showStaffNote || activeMeta.staffNote) ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'}" title="Ghi chú nội bộ (học viên không thấy)">
                <i class="fa-solid fa-note-sticky"></i>
            </button>
            <button type="button" onclick="exportRuleChatThreadTxt('${escapeJs(activeThread.threadUserId)}')"
                class="px-2.5 py-1.5 rounded-xl bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 text-xs font-bold transition-colors" title="Xuất lịch sử hội thoại (.txt)">
                <i class="fa-solid fa-download"></i>
            </button>
            <button type="button" onclick="toggleRuleChatPinThread('${escapeJs(activeThread.threadUserId)}')"
                class="px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-colors ${activeThread.pinned ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'}" title="${activeThread.pinned ? 'Bỏ ghim' : 'Ghim hội thoại'}">
                <i class="fa-solid fa-thumbtack"></i>
            </button>
            ${activeThread.status !== 'processing' ? `
                <button type="button" onclick="setRuleChatTicketStatus('${escapeJs(activeThread.threadUserId)}', 'processing')"
                    class="px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80 text-xs font-bold">
                    Đang xử lý
                </button>
            ` : ''}
            ${activeThread.status !== 'resolved' ? `
                <button type="button" onclick="setRuleChatTicketStatus('${escapeJs(activeThread.threadUserId)}', 'resolved')"
                    class="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
                    <i class="fa-solid fa-check mr-1"></i>Đã xong
                </button>
            ` : `
                <button type="button" onclick="setRuleChatTicketStatus('${escapeJs(activeThread.threadUserId)}', 'open')"
                    class="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200/80 text-xs font-bold">
                    Mở lại
                </button>
            `}
            <button type="button" onclick="confirmDeleteRuleChatThread('${escapeJs(activeThread.threadUserId)}', '${escapeJs(activeThread.displayName)}')"
                class="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold transition-colors" title="Xóa toàn bộ cuộc trò chuyện này">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `;
    msgsEl.innerHTML = renderChatMessagesListHtml(activeThread.messages, true, 'admin', '', activeMeta);
    compWrap.classList.remove('hidden');
    syncRuleChatReplyPreview('admin');
    syncRuleChatEditPreview('admin');
    syncRuleChatAttachmentPreview('admin');
    updateAutoSendImageUI();
    if (scrollToBottom) msgsEl.scrollTop = msgsEl.scrollHeight;
};

window.handleAdminRuleChatSend = async function(e) {
    if (e) e.preventDefault();
    if (!state.currentUser || !isRuleChatStaff() || !ruleChatState.adminActiveThreadId) return;
    const inp = document.getElementById('admin-rc-reply-input');
    const text = (inp?.value || '').trim();

    if (ruleChatState.editingMsg.admin) {
        const editId = ruleChatState.editingMsg.admin.id;
        const targetMsg = state.appRuleChats.find(m => m.id === editId);
        if (targetMsg && text) {
            await saveRuleChatMessageDoc({ ...targetMsg, text: text.slice(0, 1000), editedAt: new Date().toISOString() });
            showToast('Đã chỉnh sửa tin nhắn!', 'success');
        }
        cancelEditRuleChatMessage('admin');
        renderAdminRuleChatPanel(false);
        return;
    }

    const imageUrl = ruleChatState.pendingImage.admin || '';
    if (!text && !imageUrl) return;

    const threadUserId = ruleChatState.adminActiveThreadId;
    const thUser = state.appUsers.find(u => u.id === threadUserId);
    const prevMsg = state.appRuleChats.find(m => m.threadUserId === threadUserId);

    await saveRuleChatMetaDoc(threadUserId, { typingStaffAt: 0 });

    const msgObj = {
        id: 'rchat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        threadUserId,
        threadUserName: thUser?.displayName || prevMsg?.threadUserName || 'Học viên',
        threadUsername: thUser?.username || prevMsg?.threadUsername || '',
        senderId: state.currentUser.id,
        senderName: state.currentUser.displayName || state.currentUser.username,
        senderRole: isAdminUser() ? 'admin' : (hasPerm('content') ? 'content' : 'moderation'),
        isStaff: true,
        isAutoBot: false,
        routeTo: 'all',
        ruleId: '', ruleTitle: '', topicId: '', topicTitle: '',
        category: 'chat',
        text: text.slice(0, 1000),
        imageUrl,
        replyTo: ruleChatState.replyTo.admin ? { ...ruleChatState.replyTo.admin } : null,
        reactions: {},
        readByStaff: true,
        readByUser: false,
        createdAt: new Date().toISOString()
    };

    if (inp) { inp.value = ''; inp.style.height = 'auto'; }
    clearRuleChatImage('admin');
    clearRuleChatReplyTo('admin');
    await saveRuleChatMessageDoc(msgObj);
    if (typeof playSfx === 'function') playSfx('correct');
    renderAdminRuleChatPanel(true);
    updateAdminFeedbackBadge();
};

// ---------------- ADMIN XÓA TOP BXH (TỪNG NGƯỜI HOẶC XÓA SẠCH BXH) ----------------
export async function deleteReviewHistoryDoc(entryId) {
    setSaveStatus('saving');
    state.appReviewHistory = state.appReviewHistory.filter(h => h.id !== entryId);
    safeStorage.set(LS_KEYS.HISTORY, state.appReviewHistory);

    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'review_history', entryId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteReviewHistoryDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export function matchLeaderboardFilter(entry, filter) {
    if (!entry) return false;
    const rec = getNormalizedHistoryRecord(entry);
    if (rec.modeKey === 'flashcard' || rec.modeKey === 'other') return false;
    if (rec.isFullRun === false) return false;
    if (filter.scope === 'topic' && filter.topicId && rec.topicId !== filter.topicId) return false;
    if (filter.modeFilter && filter.modeFilter !== 'all' && rec.modeKey !== filter.modeFilter) return false;
    if (!matchesPeriodFilter(rec.completedAt, filter.period || 'all')) return false;
    return rec.total > 0;
}

export function renderAdminDeleteRankBtn(userId, displayName, ctx, isPodium = false) {
    if (!isAdminUser()) return '';
    const posCls = isPodium ? 'absolute top-2 right-2 z-10' : 'shrink-0';
    return `<button type="button" onclick="event.stopPropagation(); confirmDeleteLeaderboardUser('${escapeJs(userId)}', '${escapeJs(displayName)}', '${escapeJs(ctx.scope || 'global')}', '${escapeJs(ctx.topicId || '')}', '${escapeJs(ctx.modeFilter || 'all')}', '${escapeJs(ctx.period || 'all')}')" class="lb-admin-del-btn ${posCls}" title="Admin: Xóa người này khỏi Top BXH"><i class="fa-solid fa-trash-can"></i></button>`;
}

window.confirmDeleteLeaderboardUser = function(userId, displayName, scope = 'global', topicId = '', modeFilter = 'all', period = 'all') {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền xóa Top BXH!', 'error');
        return;
    }
    const filter = { scope, topicId, modeFilter, period };
    const matched = state.appReviewHistory.filter(h => h.userId === userId && matchLeaderboardFilter(h, filter));
    if (matched.length === 0) {
        showToast('Không tìm thấy dữ liệu xếp hạng cần xóa!', 'info');
        return;
    }

    const scopeText = scope === 'topic' ? 'chủ đề này' : 'toàn hệ thống';
    openConfirmModal(
        'Xóa khỏi Top BXH?',
        `Bạn có chắc muốn xóa "${displayName}" khỏi BXH ${scopeText}? Hệ thống sẽ xóa ${matched.length} lượt ôn tập tương ứng của tài khoản này.`,
        async () => {
            await Promise.all(matched.map(item => deleteReviewHistoryDoc(item.id)));
            refreshVisibleLeaderboards();
            if (state.currentView === 'admin') renderAdminHistory();
            showToast(`Đã xóa "${displayName}" khỏi Top BXH!`, 'success');
        }
    );
};

window.confirmClearCurrentLeaderboard = function() {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền xóa Top BXH!', 'error');
        return;
    }
    const filter = {
        scope: (state.lbModalState.scope === 'topic' && state.lbModalState.topicId) ? 'topic' : 'global',
        topicId: state.lbModalState.topicId || '',
        modeFilter: state.lbModalState.modeFilter || 'all',
        period: state.lbModalState.period || 'all'
    };
    const matched = state.appReviewHistory.filter(h => matchLeaderboardFilter(h, filter));
    if (matched.length === 0) {
        showToast('BXH hiện tại đã trống!', 'info');
        return;
    }

    const scopeText = filter.scope === 'topic' ? 'chủ đề đang xem' : 'toàn hệ thống';
    openConfirmModal(
        'Xóa sạch Top BXH này?',
        `Thao tác này sẽ xóa toàn bộ ${matched.length} bản ghi xếp hạng trong ${scopeText} theo bộ lọc hiện tại. Tiếp tục?`,
        async () => {
            await Promise.all(matched.map(item => deleteReviewHistoryDoc(item.id)));
            refreshVisibleLeaderboards();
            if (state.currentView === 'admin') renderAdminHistory();
            showToast(`Đã xóa sạch ${matched.length} bản ghi khỏi BXH!`, 'success');
        }
    );
};


// Expose shared app hooks on window for cross-module communication
window.refreshCurrentView = refreshCurrentView;
window.renderAvatarElement = renderAvatarElement;
window.duckChillMusic = duckChillMusic;
window.inferReviewModeKey = inferReviewModeKey;
window.refreshVisibleLeaderboards = refreshVisibleLeaderboards;
window.renderInlineTopicLeaderboard = renderInlineTopicLeaderboard;
window.updateAdminFeedbackBadge = updateAdminFeedbackBadge;
window.updateRuleChatWidgetVisibility = updateRuleChatWidgetVisibility;
window.syncRuleChatActiveRule = syncRuleChatActiveRule;

// Start App (an toàn cho cả trường hợp DOM đã tải xong trước khi ES module chạy)
export function bootVocaFlowApp() {
    initTheme();
    loadMusicPrefs();
    loadSfxPrefs();
    autoStartChillMusicIfEnabled();
    initApp();
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootVocaFlowApp);
} else {
    bootVocaFlowApp();
}
