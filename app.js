import {
    state, initializeApp, getAuth, signInAnonymously, signInWithCustomToken,
    getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot,
    appId, PERM_META, SEED_USERS, SEED_TOPICS, LS_KEYS, safeStorage,
    syncToLocalStorage, setSaveStatus, hideLoading,
    isAdminUser, getUserPerms, hasPerm, hasAnySubPerm, isPrivilegedUser,
    canCreateTopics, canUseFeedbackBubble, canAccessAdminPanel, getDefaultHomeView,
    getUserRoleSummaryText, renderUserPermBadgesHtml, syncRoleNavigationAndGuards,
    saveUserDoc, deleteUserDoc, saveDeletedUserDoc, deleteDeletedUserDoc, saveLockRequestDoc, deleteLockRequestDoc,
    saveTopicDoc, deleteTopicDoc, saveProgressDoc,
    getLocalDateKey, isPrivilegedHistoryEntry, computeUserStreakStats, recordStudyActivity, recordAdminAuditLog, clearAllAuditLogsDoc,
    loadUserRuleQuizState, computeReviewPoints,
    playSfx, updateSfxUI, loadSfxPrefs, cancelReviewIntro, stopReviewTimer, formatDurationShort,
    closeModal, openConfirmModal, showToast, escapeHtml, escapeJs
} from './state.js';

import {
    renderMyTopics, renderCommunityTopics, renderAuthorProfile,
    renderTopicDetail, clearFillAutoNextTimer, clearDictationAutoNextTimer, stopPronunciationMic, renderWrongWordsNotebook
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
    const cachedBannedCfg = safeStorage.get('vocaflow_banned_keywords_v1');
    if (cachedBannedCfg && typeof cachedBannedCfg === 'object') {
        state.appBannedKeywordsCfg = {
            enabled: cachedBannedCfg.enabled !== false,
            keywords: Array.isArray(cachedBannedCfg.keywords) ? cachedBannedCfg.keywords : []
        };
    } else {
        state.appBannedKeywordsCfg = { enabled: true, keywords: [] };
    }
    const cachedBannedLogs = safeStorage.get('vocaflow_banned_logs_v1');
    state.appBannedLogs = Array.isArray(cachedBannedLogs) ? cachedBannedLogs : [];
    const cachedLockRequests = safeStorage.get(LS_KEYS.LOCK_REQUESTS);
    state.appLockRequests = Array.isArray(cachedLockRequests) ? cachedLockRequests : [];
    const cachedDeletedUsers = safeStorage.get(LS_KEYS.DELETED_USERS);
    state.appDeletedUsers = Array.isArray(cachedDeletedUsers) ? cachedDeletedUsers : [];
    const cachedAuditLogs = safeStorage.get(LS_KEYS.AUDIT_LOGS);
    state.appAuditLogs = Array.isArray(cachedAuditLogs) ? cachedAuditLogs : [];
    const cachedStudyActivity = safeStorage.get(LS_KEYS.STUDY_ACTIVITY);
    state.appStudyActivity = (cachedStudyActivity && typeof cachedStudyActivity === 'object') ? cachedStudyActivity : {};
    const cachedMasteredWrong = safeStorage.get(LS_KEYS.MASTERED_WRONG);
    state.appMasteredWrongWords = (cachedMasteredWrong && typeof cachedMasteredWrong === 'object') ? cachedMasteredWrong : {};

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
        let selfDocSeenOnce = false;
        unsubscribeSelfUserDoc = onSnapshot(selfRef, (snap) => {
            if (!state.currentUser) return;
            if (!snap.exists()) {
                if (selfDocSeenOnce) {
                    handleLogout(true, 'Tài khoản của bạn đã bị quản trị viên xóa khỏi hệ thống.');
                }
                return;
            }
            selfDocSeenOnce = true;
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
            if (state.currentView === 'my-topics') renderWrongWordsNotebook();
            if (state.currentView === 'profile') renderProfileStreakHeatmap();
            updateNavbarStreakUI();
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
                    (isRuleChatStaff() ? !m.isStaff : (canUseFeedbackBubble() && m.threadUserId === state.currentUser.id && m.isStaff))
                );
                if (incoming.length > 0 && typeof notifyIncomingRuleChat === 'function') {
                    const visibleThreads = isRuleChatStaff() ? new Set(getRuleChatThreads(true).map(t => t.threadUserId)) : null;
                    const allowedIncoming = visibleThreads ? incoming.filter(m => visibleThreads.has(m.threadUserId)) : incoming;
                    if (allowedIncoming.length > 0) {
                        notifyIncomingRuleChat(allowedIncoming[allowedIncoming.length - 1]);
                    }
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

        const bannedKwRef = doc(state.db, 'artifacts', appId, 'public', 'data', 'moderation_config', 'banned_keywords');
        onSnapshot(bannedKwRef, (snap) => {
            if (snap.exists()) {
                const d = snap.data() || {};
                state.appBannedKeywordsCfg = {
                    enabled: d.enabled !== false,
                    keywords: Array.isArray(d.keywords) ? d.keywords : []
                };
                safeStorage.set('vocaflow_banned_keywords_v1', state.appBannedKeywordsCfg);
                if (state.currentView === 'admin' && state.currentAdminTab === 'feedbacks' && state.currentAdminFbSubtab === 'topic') {
                    renderAdminBannedKeywordsUI();
        renderAdminBannedLogsUI();
                }
            }
        }, (err) => console.warn('Banned keywords snapshot error:', err));

        const bannedLogsCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'banned_logs');
        onSnapshot(bannedLogsCol, (snap) => {
            const remoteLogs = [];
            snap.forEach(d => remoteLogs.push(d.data()));
            remoteLogs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            state.appBannedLogs = remoteLogs;
            safeStorage.set('vocaflow_banned_logs_v1', state.appBannedLogs);
            if (state.currentView === 'admin' && state.currentAdminTab === 'feedbacks' && state.currentAdminFbSubtab === 'topic') {
                renderAdminBannedLogsUI();
            }
        }, (err) => console.warn('Banned logs snapshot error:', err));

        const lockReqsCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'lock_requests');
        onSnapshot(lockReqsCol, (snap) => {
            const remoteReqs = [];
            snap.forEach(d => remoteReqs.push(d.data()));
            remoteReqs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            state.appLockRequests = remoteReqs;
            safeStorage.set(LS_KEYS.LOCK_REQUESTS, state.appLockRequests);
            updateAdminFeedbackBadge();
            if (state.currentView === 'admin' && state.currentAdminTab === 'users') {
                renderAdminDashboard();
            }
        }, (err) => console.warn('Lock requests snapshot error:', err));

        const deletedUsersCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'deleted_users');
        onSnapshot(deletedUsersCol, (snap) => {
            const remoteDeleted = [];
            snap.forEach(d => remoteDeleted.push(d.data()));
            remoteDeleted.sort((a, b) => new Date(b.deletedAt || 0) - new Date(a.deletedAt || 0));
            state.appDeletedUsers = remoteDeleted;
            safeStorage.set(LS_KEYS.DELETED_USERS, state.appDeletedUsers);
            if (state.currentView === 'admin' && state.currentAdminTab === 'users') {
                renderAdminDeletedUsers();
            }
        }, (err) => console.warn('Deleted users snapshot error:', err));

        const auditLogsCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'audit_logs');
        onSnapshot(auditLogsCol, (snap) => {
            const remoteAudit = [];
            snap.forEach(d => remoteAudit.push(d.data()));
            remoteAudit.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            state.appAuditLogs = remoteAudit;
            safeStorage.set(LS_KEYS.AUDIT_LOGS, state.appAuditLogs);
            if (state.currentView === 'admin' && state.currentAdminTab === 'audit') {
                renderAdminAuditLogs();
            }
        }, (err) => console.warn('Audit logs snapshot error:', err));

        const studyActCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'study_activity');
        onSnapshot(studyActCol, (snap) => {
            const remoteAct = {};
            snap.forEach(d => {
                const data = d.data();
                if (data && data.days && typeof data.days === 'object') {
                    remoteAct[d.id] = data.days;
                }
            });
            if (Object.keys(remoteAct).length > 0) {
                state.appStudyActivity = { ...state.appStudyActivity, ...remoteAct };
                safeStorage.set(LS_KEYS.STUDY_ACTIVITY, state.appStudyActivity);
                updateNavbarStreakUI();
                if (state.currentView === 'profile') renderProfileStreakHeatmap();
            }
        }, (err) => console.warn('Study activity snapshot error:', err));

        const masteredCol = collection(state.db, 'artifacts', appId, 'public', 'data', 'mastered_wrong');
        onSnapshot(masteredCol, (snap) => {
            const remoteMastered = {};
            snap.forEach(d => {
                const data = d.data();
                if (data && data.words && typeof data.words === 'object') {
                    remoteMastered[d.id] = data.words;
                }
            });
            if (Object.keys(remoteMastered).length > 0) {
                state.appMasteredWrongWords = { ...state.appMasteredWrongWords, ...remoteMastered };
                safeStorage.set(LS_KEYS.MASTERED_WRONG, state.appMasteredWrongWords);
                if (state.currentView === 'my-topics') renderWrongWordsNotebook();
            }
        }, (err) => console.warn('Mastered wrong snapshot error:', err));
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
        permissions: { accounts: false, moderation: false, content: false, cskh: false },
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
    state.currentAdminUsersSubtab = 'active';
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

    syncRoleNavigationAndGuards(false);

    const defaultView = getDefaultHomeView(state.currentUser);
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
    updateNavbarStreakUI();
}

window.goHome = function() {
    if (!state.currentUser) return;
    navigateTo(getDefaultHomeView(state.currentUser));
};

window.navigateTo = function(viewName) {
    if (!state.currentUser) return;
    if (typeof cancelReviewIntro === 'function') cancelReviewIntro();
    if (viewName !== 'fill' && typeof clearFillAutoNextTimer === 'function') {
        clearFillAutoNextTimer();
    }
    if (viewName !== 'dictation' && typeof clearDictationAutoNextTimer === 'function') {
        clearDictationAutoNextTimer();
    }
    if (viewName !== 'pronunciation' && typeof stopPronunciationMic === 'function') {
        stopPronunciationMic();
    }
    if (!['matching', 'fill', 'dictation', 'pronunciation'].includes(viewName) && typeof stopReviewTimer === 'function') {
        stopReviewTimer();
    }
    if (viewName === 'admin' && !canAccessAdminPanel(state.currentUser)) {
        showToast('Bạn không có quyền truy cập khu vực này!', 'error');
        viewName = getDefaultHomeView(state.currentUser);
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
    if (viewName === 'my-topics' && !canCreateTopics(state.currentUser)) {
        viewName = getDefaultHomeView(state.currentUser);
    }
    const practiceViews = ['flashcard', 'matching', 'fill', 'dictation', 'pronunciation'];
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

    renderProfileStreakHeatmap();
    applyThemeUI(document.documentElement.classList.contains('dark'));
    updateMusicUI();
    updateSfxUI();
}

// ---------------- DAILY STREAK 🔥 & 16-WEEK STUDY HEATMAP ----------------
export function updateNavbarStreakUI() {
    const pill = document.getElementById('nav-streak-pill');
    const numEl = document.getElementById('nav-streak-count');
    if (!pill || !numEl) return;
    if (!state.currentUser || isPrivilegedUser(state.currentUser)) {
        pill.classList.add('hidden');
        return;
    }
    const st = computeUserStreakStats(state.currentUser.id);
    pill.classList.remove('hidden');
    numEl.textContent = st.currentStreak;
    if (st.studiedToday) {
        pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-100 hover:to-orange-100 border border-orange-200/90 text-orange-600 text-xs font-extrabold transition-all shadow-2xs';
        pill.title = `Chuỗi ${st.currentStreak} ngày liên tiếp! Hôm nay bạn đã hoàn thành ${st.todayCount} hoạt động học.`;
    } else if (st.currentStreak > 0) {
        pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50/70 hover:bg-amber-100 border border-amber-200 text-amber-700 text-xs font-extrabold transition-all';
        pill.title = `Đang giữ chuỗi ${st.currentStreak} ngày — hoàn thành 1 lượt ôn tập hôm nay để giữ lửa nhé!`;
    } else {
        pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-amber-50 border border-slate-200/80 text-slate-500 hover:text-orange-600 text-xs font-bold transition-all';
        pill.title = 'Chưa có chuỗi ngày học — ôn tập ngay để bắt đầu chuỗi ngày 1!';
    }
}

export function renderProfileStreakHeatmap() {
    const box = document.getElementById('profile-streak-heatmap-card');
    if (!box || !state.currentUser) return;
    if (isPrivilegedUser(state.currentUser)) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }
    box.classList.remove('hidden');

    const st = computeUserStreakStats(state.currentUser.id);
    const numWeeks = 16;
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    // Căn cột cuối kết thúc ở Chủ nhật của tuần hiện tại (hoặc thứ 7) -> dùng Thứ 2..Chủ nhật
    const dayOfWeekMon0 = (today.getDay() + 6) % 7; // Mon=0 ... Sun=6
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - dayOfWeekMon0 - (numWeeks - 1) * 7);

    const weeks = [];
    const monthLabels = [];
    let lastMonth = -1;

    for (let w = 0; w < numWeeks; w++) {
        const col = [];
        for (let d = 0; d < 7; d++) {
            const cellDate = new Date(startDate);
            cellDate.setDate(startDate.getDate() + w * 7 + d);
            const isFuture = cellDate.getTime() > today.getTime();
            const dk = getLocalDateKey(cellDate);
            const count = isFuture ? 0 : (st.activeMap[dk] || 0);
            const level = isFuture ? -1 : (count === 0 ? 0 : (count <= 2 ? 1 : (count <= 5 ? 2 : (count <= 9 ? 3 : 4))));
            if (d === 0) {
                const m = cellDate.getMonth();
                if (m !== lastMonth) {
                    monthLabels.push({ weekIdx: w, label: `Th${m + 1}` });
                    lastMonth = m;
                }
            }
            col.push({
                dk,
                dateStr: cellDate.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }),
                count,
                level,
                isToday: dk === getLocalDateKey(today),
                isFuture
            });
        }
        weeks.push(col);
    }

    const monthHeaderCells = Array.from({ length: numWeeks }, (_, wi) => {
        const found = monthLabels.find(m => m.weekIdx === wi);
        return `<div class="hm-month-cell">${found ? found.label : ''}</div>`;
    }).join('');

    box.innerHTML = `
        <div class="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm mb-6 animate-fade-in">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                <div class="flex items-center gap-3.5">
                    <div class="w-12 h-12 rounded-2xl ${st.studiedToday ? 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/25' : 'bg-amber-50 border border-amber-200 text-amber-600'} flex items-center justify-center text-2xl shrink-0">
                        <i class="fa-solid fa-fire"></i>
                    </div>
                    <div>
                        <div class="flex flex-wrap items-center gap-2">
                            <h3 class="text-base sm:text-lg font-extrabold text-slate-900">Chuỗi ngày học & Bản đồ chăm chỉ</h3>
                            ${st.studiedToday
                                ? '<span class="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold"><i class="fa-solid fa-check mr-1"></i>Đã giữ lửa hôm nay</span>'
                                : '<span class="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">Hôm nay chưa học</span>'}
                        </div>
                        <p class="text-xs text-slate-500 mt-0.5">Mỗi lượt ôn tập, nghe chép, đọc Micro hoặc làm bài tập Quy tắc đều được ghi nhận trên biểu đồ 16 tuần gần nhất.</p>
                    </div>
                </div>

                <div class="grid grid-cols-3 gap-2.5 shrink-0">
                    <div class="px-3.5 py-2.5 rounded-2xl bg-orange-50/90 border border-orange-200/80 text-center">
                        <div class="text-[10px] font-bold uppercase text-orange-600">Chuỗi hiện tại</div>
                        <div class="text-lg sm:text-xl font-black text-orange-600 leading-tight mt-0.5">${st.currentStreak} <span class="text-xs font-bold">ngày</span></div>
                    </div>
                    <div class="px-3.5 py-2.5 rounded-2xl bg-amber-50/90 border border-amber-200/80 text-center">
                        <div class="text-[10px] font-bold uppercase text-amber-700">Kỷ lục</div>
                        <div class="text-lg sm:text-xl font-black text-amber-700 leading-tight mt-0.5">${st.longestStreak} <span class="text-xs font-bold">ngày</span></div>
                    </div>
                    <div class="px-3.5 py-2.5 rounded-2xl bg-emerald-50/90 border border-emerald-200/80 text-center">
                        <div class="text-[10px] font-bold uppercase text-emerald-700">Tổng ngày học</div>
                        <div class="text-lg sm:text-xl font-black text-emerald-700 leading-tight mt-0.5">${st.totalActiveDays}</div>
                    </div>
                </div>
            </div>

            <div class="pt-5 overflow-x-auto">
                <div class="inline-flex flex-col gap-1.5 min-w-[540px]">
                    <div class="flex items-center gap-1 pl-8">
                        ${monthHeaderCells}
                    </div>
                    <div class="flex gap-1.5">
                        <div class="flex flex-col justify-between py-0.5 text-[10px] font-bold text-slate-400 w-6 shrink-0 select-none">
                            <span>T2</span>
                            <span>T4</span>
                            <span>T6</span>
                            <span>CN</span>
                        </div>
                        <div class="flex gap-1">
                            ${weeks.map(col => `
                                <div class="flex flex-col gap-1">
                                    ${col.map(cell => {
                                        if (cell.isFuture) {
                                            return '<div class="hm-cell hm-future"></div>';
                                        }
                                        const tip = `${cell.dateStr}: ${cell.count > 0 ? `${cell.count} hoạt động học` : 'Chưa có hoạt động'}`;
                                        return `<div class="hm-cell hm-lvl-${cell.level} ${cell.isToday ? 'hm-today' : ''}" title="${escapeHtml(tip)}"></div>`;
                                    }).join('')}
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </div>

            <div class="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Tổng cộng <b class="text-slate-800">${st.totalActivities}</b> lượt hoạt động học tập đã ghi nhận.</span>
                <div class="flex items-center gap-1.5">
                    <span>Ít</span>
                    <span class="hm-cell hm-lvl-0"></span>
                    <span class="hm-cell hm-lvl-1"></span>
                    <span class="hm-cell hm-lvl-2"></span>
                    <span class="hm-cell hm-lvl-3"></span>
                    <span class="hm-cell hm-lvl-4"></span>
                    <span>Nhiều</span>
                </div>
            </div>
        </div>
    `;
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
    return isAdminUser(user) || hasPerm('cskh', user);
}

export function getAllowedAdminTabs() {
    const tabs = [];
    if (hasPerm('accounts')) tabs.push('users');
    if (hasPerm('moderation')) tabs.push('topics');
    if (isAdminUser()) tabs.push('history');
    if (canAccessAdminFeedbacksTab()) tabs.push('feedbacks');
    if (isAdminUser()) tabs.push('audit');
    return tabs;
}

window.switchAdminTab = function(tab) {
    const allowed = getAllowedAdminTabs();
    if (allowed.length === 0) {
        navigateTo(getDefaultHomeView(state.currentUser));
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
    const auditPanel = document.getElementById('admin-panel-audit');
    const usersTab = document.getElementById('admin-tab-users');
    const topicsTab = document.getElementById('admin-tab-topics');
    const historyTab = document.getElementById('admin-tab-history');
    const feedbacksTab = document.getElementById('admin-tab-feedbacks');
    const auditTab = document.getElementById('admin-tab-audit');

    const activeCls = 'px-4 py-2 rounded-xl text-sm font-semibold transition-all bg-brand-600 text-white shadow-sm';
    const inactiveCls = 'px-4 py-2 rounded-xl text-sm font-semibold transition-all bg-white text-slate-600 border border-slate-200 hover:bg-slate-50';
    const canFb = canAccessAdminFeedbacksTab();

    if (usersPanel) usersPanel.classList.toggle('hidden', tab !== 'users' || !hasPerm('accounts'));
    if (topicsPanel) topicsPanel.classList.toggle('hidden', tab !== 'topics' || !hasPerm('moderation'));
    if (historyPanel) historyPanel.classList.toggle('hidden', tab !== 'history' || !isAdminUser());
    if (feedbacksPanel) feedbacksPanel.classList.toggle('hidden', tab !== 'feedbacks' || !canFb);
    if (auditPanel) auditPanel.classList.toggle('hidden', tab !== 'audit' || !isAdminUser());

    if (usersTab) usersTab.className = (tab === 'users' ? activeCls : inactiveCls) + ' inline-flex items-center gap-1.5' + (hasPerm('accounts') ? '' : ' hidden');
    if (topicsTab) topicsTab.className = (tab === 'topics' ? activeCls : inactiveCls) + (hasPerm('moderation') ? '' : ' hidden');
    if (historyTab) historyTab.className = (tab === 'history' ? activeCls : inactiveCls) + (isAdminUser() ? '' : ' hidden');
    if (feedbacksTab) feedbacksTab.className = (tab === 'feedbacks' ? activeCls : inactiveCls) + ' inline-flex items-center gap-1.5' + (canFb ? '' : ' hidden');
    if (auditTab) auditTab.className = (tab === 'audit' ? activeCls : inactiveCls) + ' inline-flex items-center gap-1.5' + (isAdminUser() ? '' : ' hidden');

    if (tab === 'history' && isAdminUser()) renderAdminHistory();
    if (tab === 'feedbacks' && canFb) renderAdminFeedbacks();
    if (tab === 'audit' && isAdminUser()) renderAdminAuditLogs();
};

export function renderAdminDashboard() {
    const allowedTabs = getAllowedAdminTabs();
    if (allowedTabs.length === 0) {
        navigateTo(getDefaultHomeView(state.currentUser));
        return;
    }

    const isSuperAdmin = isAdminUser();
    const canAccounts = hasPerm('accounts');
    const canModeration = hasPerm('moderation');
    const canCskh = hasPerm('cskh');

    // Tiêu đề & mô tả theo đúng quyền hiện tại
    const titleEl = document.getElementById('admin-page-title');
    const subEl = document.getElementById('admin-page-subtitle');
    if (titleEl && subEl) {
        if (isSuperAdmin) {
            titleEl.innerHTML = '<i class="fa-solid fa-shield-halved text-brand-600"></i> Bảng Điều Khiển Quản Trị (Toàn quyền)';
            subEl.textContent = 'Toàn quyền quản lý tài khoản, phân quyền / cắt chức, kiểm duyệt chủ đề, góp ý và Bảng xếp hạng.';
        } else if (canCskh && !canAccounts && !canModeration) {
            titleEl.innerHTML = '<i class="fa-solid fa-headset text-violet-600"></i> Trung tâm Chăm sóc khách hàng (CSKH)';
            subEl.textContent = 'Xem và phản hồi Góp ý Chủ đề, Hộp thư Hỗ trợ và cài đặt Tin nhắn tự động.';
        } else if (canAccounts && canModeration && canCskh) {
            titleEl.innerHTML = '<i class="fa-solid fa-shield-halved text-brand-600"></i> Quản lý Tài khoản, Kiểm duyệt & CSKH';
            subEl.textContent = 'Bạn được cấp quyền xem danh sách tài khoản, kiểm duyệt chủ đề và xử lý phản hồi khách hàng.';
        } else if (canAccounts && canModeration) {
            titleEl.innerHTML = '<i class="fa-solid fa-shield-halved text-brand-600"></i> Quản lý Tài khoản & Kiểm duyệt';
            subEl.textContent = 'Bạn được cấp quyền xem danh sách tài khoản và kiểm duyệt chủ đề.';
        } else if (canAccounts && canCskh) {
            titleEl.innerHTML = '<i class="fa-solid fa-user-gear text-brand-600"></i> Quản lý Tài khoản & CSKH';
            subEl.textContent = 'Bạn được cấp quyền xem danh sách tài khoản và xử lý phản hồi, hỗ trợ học viên.';
        } else if (canModeration && canCskh) {
            titleEl.innerHTML = '<i class="fa-solid fa-gavel text-amber-600"></i> Kiểm duyệt Chủ đề & CSKH';
            subEl.textContent = 'Bạn được cấp quyền kiểm duyệt chủ đề và xử lý phản hồi, hỗ trợ học viên.';
        } else if (canAccounts) {
            titleEl.innerHTML = '<i class="fa-solid fa-user-gear text-brand-600"></i> Quản lý Tài khoản';
            subEl.textContent = 'Xem danh sách tài khoản, khóa trực tiếp tài khoản thường và gửi báo cáo xin Admin duyệt khóa tài khoản phân quyền.';
        } else if (canModeration) {
            titleEl.innerHTML = '<i class="fa-solid fa-gavel text-amber-600"></i> Kiểm duyệt Chủ đề';
            subEl.textContent = 'Bạn được cấp quyền kiểm duyệt, xóa chủ đề vi phạm và xóa các từ bên trong chủ đề.';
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

    // 1. Render bảng Tài khoản & khu vực Yêu cầu khóa tài khoản phân quyền (Chỉ khi có quyền accounts)
    const usersTbody = document.getElementById('admin-users-tbody');
    const readonlyBanner = document.getElementById('admin-users-readonly-banner');
    const thPwd = document.getElementById('admin-th-pwd');
    const thActions = document.getElementById('admin-th-actions');

    if (readonlyBanner) readonlyBanner.classList.toggle('hidden', isSuperAdmin || !canAccounts);
    if (thPwd) thPwd.classList.toggle('hidden', !isSuperAdmin);
    if (thActions) thActions.classList.toggle('hidden', !(isSuperAdmin || canAccounts));

    if (canAccounts) {
        renderAdminLockRequestsSection();
        switchAdminUsersSubtab(isSuperAdmin ? (state.currentAdminUsersSubtab || 'active') : 'active');
    } else {
        document.getElementById('admin-lock-requests-section')?.classList.add('hidden');
        document.getElementById('admin-users-subtabs')?.classList.add('hidden');
        document.getElementById('admin-users-deleted-card')?.classList.add('hidden');
    }

    if (canAccounts && usersTbody) {
        usersTbody.innerHTML = state.appUsers.map(u => {
            const isSelf = state.currentUser && u.id === state.currentUser.id;
            const isTargetAdmin = u.role === 'admin';
            const targetHasSubPerms = !isTargetAdmin && hasAnySubPerm(u);
            const targetHasPerms = isTargetAdmin || targetHasSubPerms;
            const hasPendingLockReq = (state.appLockRequests || []).some(r => r.targetUserId === u.id && r.status === 'pending');
            const ipDisplay = u.lastIp || 'Chưa ghi nhận';

            let actionsHtml = '';
            if (isSuperAdmin) {
                actionsHtml = isSelf ? '<span class="text-xs text-slate-400 italic">Tài khoản hiện tại</span>' : `
                    <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button onclick="openPermModal('${escapeJs(u.id)}')" class="px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200/70 text-xs font-bold transition-all flex items-center gap-1" title="Phân 4 quyền hoặc lên Admin">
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
                `;
            } else {
                // Quyền Quản lý tài khoản (accounts): khóa trực tiếp tài khoản thường; báo cáo lý do chờ Admin duyệt với tài khoản phân quyền
                if (isSelf) {
                    actionsHtml = '<span class="text-xs text-slate-400 italic">Tài khoản hiện tại</span>';
                } else if (isTargetAdmin) {
                    actionsHtml = '<span class="text-xs text-indigo-500 font-semibold">Quản trị viên</span>';
                } else if (!targetHasSubPerms) {
                    actionsHtml = `
                        <button onclick="adminToggleLock('${escapeJs(u.id)}')" class="px-2.5 py-1.5 rounded-lg ${u.locked ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700' : 'bg-amber-50 hover:bg-amber-100 text-amber-700'} text-xs font-semibold transition-all">
                            ${u.locked ? 'Mở khóa' : 'Khóa'}
                        </button>
                    `;
                } else if (u.locked) {
                    actionsHtml = '<span class="text-xs text-rose-500 font-semibold">Đã khóa (Admin mở)</span>';
                } else if (hasPendingLockReq) {
                    actionsHtml = '<span class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/80 text-xs font-bold"><i class="fa-solid fa-hourglass-half text-[10px]"></i> Chờ Admin duyệt</span>';
                } else {
                    actionsHtml = `
                        <button onclick="openLockRequestModal('${escapeJs(u.id)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-xs font-bold transition-all inline-flex items-center gap-1" title="Gửi báo cáo lý do muốn khóa tài khoản được phân quyền lên Admin duyệt">
                            <i class="fa-solid fa-flag text-[10px]"></i> Yêu cầu khóa
                        </button>
                    `;
                }
            }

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
                    <td class="py-3.5 px-5 text-right">
                        ${actionsHtml}
                    </td>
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
    // 5. Nhật ký hoạt động quản trị (Chỉ dành cho Admin)
    if (isSuperAdmin && state.currentAdminTab === 'audit') {
        renderAdminAuditLogs();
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
    document.getElementById('perm-chk-cskh').checked = isTargetAdmin || perms.cskh;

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
        document.getElementById('perm-chk-cskh').checked = true;
    }
};

window.setAllModalPerms = function(val) {
    if (!isAdminUser()) return;
    document.getElementById('perm-chk-admin').checked = false;
    document.getElementById('perm-chk-accounts').checked = Boolean(val);
    document.getElementById('perm-chk-moderation').checked = Boolean(val);
    document.getElementById('perm-chk-content').checked = Boolean(val);
    document.getElementById('perm-chk-cskh').checked = Boolean(val);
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
        ? { accounts: true, moderation: true, content: true, cskh: true }
        : {
            accounts: document.getElementById('perm-chk-accounts').checked,
            moderation: document.getElementById('perm-chk-moderation').checked,
            content: document.getElementById('perm-chk-content').checked,
            cskh: document.getElementById('perm-chk-cskh').checked
        };

    const updatedUser = {
        ...u,
        role: makeAdmin ? 'admin' : 'user',
        permissions: newPerms
    };

    await saveUserDoc(updatedUser);
    await recordAdminAuditLog('perm_change', `${u.displayName} (@${u.username})`, `Quyền mới: ${getUserRoleSummaryText(updatedUser)}`);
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
                permissions: { accounts: false, moderation: false, content: false, cskh: false }
            });
            await recordAdminAuditLog('perm_revoke', `${u.displayName} (@${u.username})`, `Thu hồi quyền cũ: ${getUserRoleSummaryText(u)}`);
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
        ? { accounts: true, moderation: true, content: true, cskh: true }
        : { accounts: false, moderation: false, content: false, cskh: false };
    await saveUserDoc({ ...u, role: newRole, permissions: newPerms });
    renderAdminDashboard();
    showToast(`Đã đổi vai trò của ${u.displayName} thành ${newRole === 'admin' ? 'Quản trị viên' : 'Học viên'}.`, 'success');
};

window.adminToggleLock = async function(userId) {
    const isSuper = isAdminUser();
    const canAcc = hasPerm('accounts');
    if (!isSuper && !canAcc) {
        showToast('Bạn không có quyền khóa/mở khóa tài khoản!', 'error');
        return;
    }
    const u = state.appUsers.find(x => x.id === userId);
    if (!u || (state.currentUser && u.id === state.currentUser.id)) return;

    if (!isSuper) {
        if (u.role === 'admin') {
            showToast('Không thể khóa tài khoản Admin!', 'error');
            return;
        }
        if (hasAnySubPerm(u)) {
            if (!u.locked) {
                openLockRequestModal(userId);
            } else {
                showToast('Chỉ tài khoản Admin mới có quyền mở khóa tài khoản được phân quyền!', 'error');
            }
            return;
        }
    }

    const nextLocked = !u.locked;
    await saveUserDoc({ ...u, locked: nextLocked });
    await recordAdminAuditLog(
        nextLocked ? 'user_lock' : 'user_unlock',
        `${u.displayName} (@${u.username})`,
        nextLocked ? 'Khóa trực tiếp tài khoản' : 'Mở khóa tài khoản'
    );

    // Nếu Admin trực tiếp khóa 1 tài khoản đang có yêu cầu chờ duyệt -> tự đánh dấu đã duyệt
    if (isSuper && nextLocked) {
        const pendingForTarget = (state.appLockRequests || []).filter(r => r.targetUserId === u.id && r.status === 'pending');
        for (const req of pendingForTarget) {
            await saveLockRequestDoc({
                ...req,
                status: 'approved',
                reviewedBy: state.currentUser.displayName || state.currentUser.username,
                reviewedAt: new Date().toISOString()
            });
        }
    }

    updateAdminFeedbackBadge();
    renderAdminDashboard();
    showToast(u.locked ? `Đã mở khóa tài khoản ${u.displayName}.` : `Đã khóa tài khoản ${u.displayName}.`, 'info');
};

window.openLockRequestModal = function(userId) {
    if (!hasPerm('accounts') || isAdminUser()) return;
    const u = state.appUsers.find(x => x.id === userId);
    if (!u || (state.currentUser && u.id === state.currentUser.id)) return;
    if (u.role === 'admin') {
        showToast('Không thể gửi yêu cầu khóa tài khoản Admin!', 'error');
        return;
    }
    if (!hasAnySubPerm(u)) {
        showToast('Đây là tài khoản thường, bạn có thể khóa trực tiếp ngay trên bảng!', 'info');
        return;
    }
    if (u.locked) {
        showToast('Tài khoản này đã bị khóa rồi.', 'info');
        return;
    }
    const existingPending = (state.appLockRequests || []).find(r => r.targetUserId === u.id && r.status === 'pending');
    if (existingPending) {
        showToast('Đã có báo cáo yêu cầu khóa tài khoản này đang chờ Admin duyệt!', 'info');
        return;
    }

    document.getElementById('lock-req-uid').value = u.id;
    renderAvatarElement(document.getElementById('lock-req-avatar'), u);
    document.getElementById('lock-req-name').textContent = u.displayName || u.username;
    document.getElementById('lock-req-username').textContent = '@' + (u.username || '');
    const permsEl = document.getElementById('lock-req-perms');
    if (permsEl) permsEl.innerHTML = renderUserPermBadgesHtml(u);
    const reasonEl = document.getElementById('lock-req-reason');
    if (reasonEl) reasonEl.value = '';
    document.getElementById('lock-request-modal')?.classList.remove('hidden');
    setTimeout(() => reasonEl?.focus(), 60);
};

window.handleSubmitLockRequest = async function(e) {
    e.preventDefault();
    if (!hasPerm('accounts') || isAdminUser() || !state.currentUser) return;
    const uid = (document.getElementById('lock-req-uid')?.value || '').trim();
    const reason = (document.getElementById('lock-req-reason')?.value || '').trim().slice(0, 600);
    const u = state.appUsers.find(x => x.id === uid);
    if (!u || !reason) {
        showToast('Vui lòng nhập đầy đủ lý do muốn khóa tài khoản!', 'error');
        return;
    }
    if (u.role === 'admin' || !hasAnySubPerm(u) || u.locked) {
        closeModal('lock-request-modal');
        return;
    }
    const existingPending = (state.appLockRequests || []).find(r => r.targetUserId === u.id && r.status === 'pending');
    if (existingPending) {
        closeModal('lock-request-modal');
        showToast('Tài khoản này đã có yêu cầu khóa đang chờ Admin duyệt!', 'info');
        return;
    }

    const reqObj = {
        id: 'lreq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        targetUserId: u.id,
        targetUsername: u.username || '',
        targetDisplayName: u.displayName || u.username || '',
        targetPerms: getUserPerms(u),
        requesterId: state.currentUser.id,
        requesterUsername: state.currentUser.username || '',
        requesterDisplayName: state.currentUser.displayName || state.currentUser.username || '',
        reason,
        status: 'pending',
        reviewedBy: '',
        reviewedAt: '',
        createdAt: new Date().toISOString()
    };

    await saveLockRequestDoc(reqObj);
    await recordAdminAuditLog('lock_req_create', `${u.displayName} (@${u.username})`, `Lý do đề xuất khóa: ${reason}`);
    closeModal('lock-request-modal');
    updateAdminFeedbackBadge();
    renderAdminDashboard();
    showToast(`Đã gửi báo cáo yêu cầu khóa "${u.displayName}" lên Admin chờ duyệt!`, 'success');
};

window.approveLockRequest = function(reqId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền duyệt khóa tài khoản phân quyền!', 'error');
        return;
    }
    const req = (state.appLockRequests || []).find(r => r.id === reqId);
    if (!req) return;
    const targetUser = state.appUsers.find(u => u.id === req.targetUserId);
    const targetName = targetUser?.displayName || req.targetDisplayName || req.targetUsername;

    openConfirmModal(
        'Duyệt & Khóa tài khoản?',
        `Xác nhận duyệt báo cáo và khóa tài khoản được phân quyền "${targetName}" (@${req.targetUsername}) ngay lập tức?`,
        async () => {
            if (targetUser && targetUser.role !== 'admin') {
                await saveUserDoc({ ...targetUser, locked: true });
            }
            const nowIso = new Date().toISOString();
            const reviewer = state.currentUser.displayName || state.currentUser.username;
            const samePending = (state.appLockRequests || []).filter(r => r.targetUserId === req.targetUserId && r.status === 'pending');
            for (const item of samePending) {
                await saveLockRequestDoc({
                    ...item,
                    status: 'approved',
                    reviewedBy: reviewer,
                    reviewedAt: nowIso
                });
            }
            await recordAdminAuditLog('lock_req_approve', `${targetName} (@${req.targetUsername})`, `Duyệt báo cáo của ${req.requesterDisplayName}: ${req.reason}`);
            updateAdminFeedbackBadge();
            renderAdminDashboard();
            showToast(`Đã duyệt và khóa tài khoản ${targetName}!`, 'success');
        }
    );
};

window.rejectLockRequest = function(reqId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền từ chối yêu cầu này!', 'error');
        return;
    }
    const req = (state.appLockRequests || []).find(r => r.id === reqId);
    if (!req) return;
    openConfirmModal(
        'Từ chối yêu cầu khóa?',
        `Từ chối báo cáo yêu cầu khóa tài khoản "${req.targetDisplayName}" (@${req.targetUsername})? Tài khoản này sẽ tiếp tục hoạt động bình thường.`,
        async () => {
            await saveLockRequestDoc({
                ...req,
                status: 'rejected',
                reviewedBy: state.currentUser.displayName || state.currentUser.username,
                reviewedAt: new Date().toISOString()
            });
            await recordAdminAuditLog('lock_req_reject', `${req.targetDisplayName} (@${req.targetUsername})`, `Từ chối báo cáo của ${req.requesterDisplayName}`);
            updateAdminFeedbackBadge();
            renderAdminDashboard();
            showToast(`Đã từ chối yêu cầu khóa tài khoản ${req.targetDisplayName}.`, 'info');
        }
    );
};

window.deleteLockRequestEntry = function(reqId) {
    const req = (state.appLockRequests || []).find(r => r.id === reqId);
    if (!req || !state.currentUser) return;
    const isOwnPending = req.requesterId === state.currentUser.id && req.status === 'pending';
    if (!isAdminUser() && !isOwnPending) return;

    openConfirmModal(
        isOwnPending && !isAdminUser() ? 'Hủy yêu cầu khóa?' : 'Xóa báo cáo này?',
        isOwnPending && !isAdminUser()
            ? `Hủy báo cáo yêu cầu khóa tài khoản "${req.targetDisplayName}" đang chờ Admin duyệt?`
            : `Xóa bản ghi yêu cầu khóa tài khoản "${req.targetDisplayName}" khỏi danh sách?`,
        async () => {
            await deleteLockRequestDoc(reqId);
            updateAdminFeedbackBadge();
            renderAdminDashboard();
            showToast(isOwnPending && !isAdminUser() ? 'Đã hủy yêu cầu khóa.' : 'Đã xóa bản ghi yêu cầu khóa.', 'info');
        }
    );
};

export function renderAdminLockRequestsSection() {
    const box = document.getElementById('admin-lock-requests-section');
    if (!box || !state.currentUser) return;

    const isSuper = isAdminUser();
    const allReqs = Array.isArray(state.appLockRequests) ? state.appLockRequests : [];
    const visibleReqs = isSuper
        ? allReqs
        : allReqs.filter(r => r.requesterId === state.currentUser.id);

    if (visibleReqs.length === 0) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }

    const pendingCount = visibleReqs.filter(r => r.status === 'pending').length;
    box.classList.remove('hidden');

    const statusBadge = (st) => {
        if (st === 'approved') return '<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-bold"><i class="fa-solid fa-circle-check mr-1"></i>Đã duyệt khóa</span>';
        if (st === 'rejected') return '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10.5px] font-bold"><i class="fa-solid fa-circle-xmark mr-1"></i>Đã từ chối</span>';
        return '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10.5px] font-bold"><i class="fa-solid fa-hourglass-half mr-1"></i>Chờ Admin duyệt</span>';
    };

    box.innerHTML = `
        <div class="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
                <span class="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <i class="fa-solid fa-user-lock text-sm"></i>
                </span>
                <div>
                    <div class="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                        <span>${isSuper ? 'Báo cáo yêu cầu khóa tài khoản được phân quyền' : 'Báo cáo yêu cầu khóa bạn đã gửi'}</span>
                        ${pendingCount > 0 ? `<span class="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10.5px] font-black">${pendingCount} chờ duyệt</span>` : ''}
                    </div>
                    <div class="text-[11px] text-slate-500">
                        ${isSuper ? 'Kiểm tra lý do từ Quản lý tài khoản và quyết định duyệt khóa hoặc từ chối.' : 'Theo dõi trạng thái Admin phê duyệt các yêu cầu khóa tài khoản phân quyền.'}
                    </div>
                </div>
            </div>
        </div>
        <div class="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
            ${visibleReqs.map(req => {
                const liveTarget = state.appUsers.find(u => u.id === req.targetUserId);
                const liveReqUser = state.appUsers.find(u => u.id === req.requesterId);
                const tName = liveTarget?.displayName || req.targetDisplayName || req.targetUsername;
                const tPermsHtml = renderUserPermBadgesHtml(liveTarget || { role: 'user', permissions: req.targetPerms || {} });
                const rName = liveReqUser?.displayName || req.requesterDisplayName || req.requesterUsername;
                const timeStr = formatFeedbackTime(req.createdAt);
                const isPending = req.status === 'pending';

                return `
                    <div class="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${isPending ? 'bg-amber-50/25' : 'bg-white'}">
                        <div class="space-y-1.5 min-w-0 flex-1">
                            <div class="flex flex-wrap items-center gap-2 text-xs">
                                ${statusBadge(req.status)}
                                <span class="font-extrabold text-slate-900">${escapeHtml(tName)}</span>
                                <span class="font-mono text-[11px] text-slate-400">@${escapeHtml(req.targetUsername)}</span>
                                <div class="inline-flex">${tPermsHtml}</div>
                            </div>
                            <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                                <span class="font-bold text-slate-500">Lý do: </span>${escapeHtml(req.reason)}
                            </div>
                            <div class="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                                <span><i class="fa-solid fa-user-gear mr-1"></i>Người báo cáo: <b class="text-slate-600">${escapeHtml(rName)}</b></span>
                                <span>·</span>
                                <span><i class="fa-regular fa-clock mr-1"></i>${escapeHtml(timeStr)}</span>
                                ${req.reviewedBy ? `<span>·</span><span>Xử lý bởi <b class="text-slate-600">${escapeHtml(req.reviewedBy)}</b> (${escapeHtml(formatFeedbackTime(req.reviewedAt))})</span>` : ''}
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                            ${(isSuper && isPending) ? `
                                <button type="button" onclick="approveLockRequest('${escapeJs(req.id)}')" class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1">
                                    <i class="fa-solid fa-lock text-[10px]"></i> Duyệt & Khóa
                                </button>
                                <button type="button" onclick="rejectLockRequest('${escapeJs(req.id)}')" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all">
                                    Từ chối
                                </button>
                            ` : ''}
                            ${(!isSuper && isPending) ? `
                                <button type="button" onclick="deleteLockRequestEntry('${escapeJs(req.id)}')" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-xs font-bold transition-all">
                                    Hủy yêu cầu
                                </button>
                            ` : ''}
                            ${(isSuper && !isPending) ? `
                                <button type="button" onclick="deleteLockRequestEntry('${escapeJs(req.id)}')" class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center transition-all" title="Xóa lịch sử yêu cầu này">
                                    <i class="fa-solid fa-trash-can text-xs"></i>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

window.switchAdminUsersSubtab = function(subtab = 'active') {
    const isSuper = isAdminUser();
    const resolved = (isSuper && subtab === 'deleted') ? 'deleted' : 'active';
    state.currentAdminUsersSubtab = resolved;

    const subtabsWrap = document.getElementById('admin-users-subtabs');
    const btnActive = document.getElementById('admin-users-subtab-active');
    const btnDeleted = document.getElementById('admin-users-subtab-deleted');
    const activeCard = document.getElementById('admin-users-active-card');
    const deletedCard = document.getElementById('admin-users-deleted-card');
    const activeCntEl = document.getElementById('admin-users-active-count');
    const deletedCntEl = document.getElementById('admin-users-deleted-count');

    if (subtabsWrap) subtabsWrap.classList.toggle('hidden', !isSuper);
    if (activeCntEl) activeCntEl.textContent = state.appUsers.length;
    const myDeletedCount = (state.appDeletedUsers || []).filter(d => !d.deletedById || d.deletedById === state.currentUser?.id).length;
    const totalDeletedCount = (state.appDeletedUsers || []).length;
    const scopeVal = document.getElementById('admin-deleted-users-scope')?.value || 'mine';
    const badgeNum = scopeVal === 'mine' ? myDeletedCount : totalDeletedCount;
    if (deletedCntEl) {
        deletedCntEl.textContent = totalDeletedCount > 99 ? '99+' : totalDeletedCount;
        deletedCntEl.classList.toggle('hidden', totalDeletedCount === 0);
    }

    const actCls = 'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-1.5 bg-white text-brand-700 shadow-xs';
    const inactCls = 'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900';
    if (btnActive) btnActive.className = resolved === 'active' ? actCls : inactCls;
    if (btnDeleted) btnDeleted.className = resolved === 'deleted' ? actCls : inactCls;

    if (activeCard) activeCard.classList.toggle('hidden', resolved !== 'active');
    if (deletedCard) deletedCard.classList.toggle('hidden', resolved !== 'deleted' || !isSuper);

    if (isSuper && resolved === 'deleted') {
        renderAdminDeletedUsers();
    }
};

window.renderAdminDeletedUsers = function() {
    if (!isAdminUser()) return;
    const tbody = document.getElementById('admin-deleted-users-tbody');
    const deletedCntEl = document.getElementById('admin-users-deleted-count');
    const activeCntEl = document.getElementById('admin-users-active-count');
    const allDeleted = Array.isArray(state.appDeletedUsers) ? state.appDeletedUsers : [];

    if (activeCntEl) activeCntEl.textContent = state.appUsers.length;
    if (deletedCntEl) {
        deletedCntEl.textContent = allDeleted.length > 99 ? '99+' : allDeleted.length;
        deletedCntEl.classList.toggle('hidden', allDeleted.length === 0);
    }
    if (!tbody) return;

    const kw = (document.getElementById('admin-deleted-users-search')?.value || '').trim().toLowerCase();
    const scope = document.getElementById('admin-deleted-users-scope')?.value || 'mine';

    const filtered = allDeleted.filter(u => {
        if (scope === 'mine' && state.currentUser && u.deletedById && u.deletedById !== state.currentUser.id) {
            return false;
        }
        if (kw) {
            const hay = `${u.displayName || ''} ${u.username || ''} ${u.deletedBy || ''} ${u.lastIp || ''}`.toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="py-12 px-5 text-center text-sm text-slate-400">
                    <div class="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-lg mx-auto mb-2.5">
                        <i class="fa-solid fa-trash-arrow-up"></i>
                    </div>
                    ${allDeleted.length === 0
                        ? 'Chưa có tài khoản nào bị xóa.'
                        : (scope === 'mine'
                            ? 'Không tìm thấy tài khoản nào do bạn xóa khớp với bộ lọc. Thử chuyển sang "Tất cả tài khoản đã xóa".'
                            : 'Không tìm thấy tài khoản đã xóa nào khớp với từ khóa tìm kiếm.')}
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(u => {
        const isDeletedByMe = state.currentUser && (!u.deletedById || u.deletedById === state.currentUser.id);
        const delTime = u.deletedAt ? formatFeedbackTime(u.deletedAt) : '—';
        const isTargetAdmin = u.role === 'admin';
        return `
            <tr class="hover:bg-slate-50/70 transition-colors">
                <td class="py-3.5 px-5">
                    <div class="flex items-center gap-3">
                        <div class="w-8 h-8 rounded-lg ${isTargetAdmin ? 'bg-indigo-100 text-indigo-700' : 'bg-rose-100 text-rose-700'} font-bold text-xs flex items-center justify-center overflow-hidden shrink-0">
                            ${(u.avatarUrl && (u.avatarUrl.startsWith('data:image/') || u.avatarUrl.startsWith('https://')))
                                ? `<img src="${escapeHtml(u.avatarUrl)}" alt="Avatar" class="w-full h-full object-cover">`
                                : escapeHtml((u.displayName || 'U').charAt(0).toUpperCase())}
                        </div>
                        <div class="min-w-0">
                            <div class="font-bold text-slate-800">${escapeHtml(u.displayName || u.username)}</div>
                            ${u.lastIp ? `<div class="text-[10.5px] font-mono text-slate-400">IP: ${escapeHtml(u.lastIp)}</div>` : ''}
                        </div>
                    </div>
                </td>
                <td class="py-3.5 px-5 font-mono text-xs text-slate-700">@${escapeHtml(u.username || '')}</td>
                <td class="py-3.5 px-5">
                    ${renderUserPermBadgesHtml(u)}
                </td>
                <td class="py-3.5 px-5">
                    <div class="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <span>${escapeHtml(u.deletedBy || 'Admin')}</span>
                        ${isDeletedByMe ? '<span class="px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 text-[10px] font-bold">Bạn xóa</span>' : ''}
                    </div>
                    <div class="text-[11px] font-mono text-slate-400 mt-0.5">${escapeHtml(delTime)}</div>
                </td>
                <td class="py-3.5 px-5 text-right">
                    <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button type="button" onclick="adminRestoreDeletedUser('${escapeJs(u.id)}')"
                            class="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-bold transition-all inline-flex items-center gap-1"
                            title="Khôi phục tài khoản này về danh sách hoạt động">
                            <i class="fa-solid fa-rotate-left text-[11px]"></i> Khôi phục
                        </button>
                        <button type="button" onclick="adminPermanentDeleteUser('${escapeJs(u.id)}')"
                            class="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-all"
                            title="Xóa vĩnh viễn khỏi thùng rác">
                            <i class="fa-solid fa-trash text-xs"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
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
        `Tài khoản "${u.displayName}" (@${u.username}) sẽ bị đăng xuất và chuyển vào mục "Tài khoản đã xóa". Bạn vẫn có thể khôi phục lại bất cứ lúc nào.`,
        async () => {
            const archivedUser = {
                ...u,
                activeSessionId: '',
                deletedAt: new Date().toISOString(),
                deletedBy: state.currentUser?.displayName || state.currentUser?.username || 'Admin',
                deletedById: state.currentUser?.id || ''
            };
            await saveDeletedUserDoc(archivedUser);
            await deleteUserDoc(userId);
            await recordAdminAuditLog('user_delete', `${u.displayName} (@${u.username})`, `Chuyển vào mục Tài khoản đã xóa (Quyền cũ: ${getUserRoleSummaryText(u)})`);
            renderAdminDashboard();
            renderAdminDeletedUsers();
            showToast(`Đã xóa "${u.displayName}" — bạn có thể xem & khôi phục ở mục Tài khoản đã xóa.`, 'success');
        }
    );
};

window.adminRestoreDeletedUser = function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền khôi phục tài khoản!', 'error');
        return;
    }
    const du = (state.appDeletedUsers || []).find(x => x.id === userId);
    if (!du) return;

    const normUser = (du.username || '').trim().toLowerCase();
    const normName = (du.displayName || '').trim().replace(/\s+/g, ' ').toLowerCase();

    const conflictUser = state.appUsers.find(u => (u.username || '').trim().toLowerCase() === normUser);
    if (conflictUser) {
        showToast(`Không thể khôi phục: Tên đăng nhập "@${du.username}" đang được tài khoản khác sử dụng!`, 'error');
        return;
    }
    const conflictName = state.appUsers.find(u => (u.displayName || '').trim().replace(/\s+/g, ' ').toLowerCase() === normName);
    if (conflictName) {
        showToast(`Không thể khôi phục: Tên hiển thị "${du.displayName}" đang được tài khoản khác sử dụng!`, 'error');
        return;
    }

    openConfirmModal(
        'Khôi phục tài khoản?',
        `Khôi phục tài khoản "${du.displayName}" (@${du.username}) trở lại hệ thống với đầy đủ mật khẩu, hồ sơ và quyền hạn cũ?`,
        async () => {
            const restored = { ...du };
            delete restored.deletedAt;
            delete restored.deletedBy;
            delete restored.deletedById;
            restored.activeSessionId = '';
            restored.restoredAt = new Date().toISOString();
            restored.restoredBy = state.currentUser?.displayName || state.currentUser?.username || 'Admin';

            await saveUserDoc(restored);
            await deleteDeletedUserDoc(userId);
            await recordAdminAuditLog('user_restore', `${restored.displayName} (@${restored.username})`, `Khôi phục từ mục Tài khoản đã xóa`);
            renderAdminDashboard();
            renderAdminDeletedUsers();
            showToast(`Đã khôi phục thành công tài khoản "${restored.displayName}"!`, 'success');
        }
    );
};

window.adminPermanentDeleteUser = function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền xóa vĩnh viễn!', 'error');
        return;
    }
    const du = (state.appDeletedUsers || []).find(x => x.id === userId);
    if (!du) return;

    openConfirmModal(
        'Xóa vĩnh viễn tài khoản?',
        `Xóa vĩnh viễn "${du.displayName}" (@${du.username}) khỏi danh sách đã xóa? Thao tác này KHÔNG thể khôi phục lại!`,
        async () => {
            await deleteDeletedUserDoc(userId);
            await recordAdminAuditLog('user_perm_delete', `${du.displayName} (@${du.username})`, `Xóa vĩnh viễn khỏi thùng rác`);
            renderAdminDeletedUsers();
            showToast(`Đã xóa vĩnh viễn tài khoản "${du.displayName}".`, 'info');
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
    await recordAdminAuditLog('topic_visibility', t.title || topicId, t.isPublic ? 'Chuyển sang Riêng tư' : 'Chuyển sang Công khai');
    renderAdminDashboard();
    showToast(t.isPublic ? 'Đã chuyển chủ đề sang Riêng tư.' : 'Đã bật Công khai cho chủ đề.', 'success');
};



// ---------------- NHẬT KÝ HOẠT ĐỘNG QUẢN TRỊ (AUDIT LOG - ADMIN ONLY) ----------------
const AUDIT_ACTION_META = {
    perm_change:      { label: 'Phân quyền',         cat: 'perm',   icon: 'fa-user-shield',      cls: 'bg-indigo-50 text-indigo-700 border-indigo-200/80' },
    perm_revoke:      { label: 'Cắt chức',           cat: 'perm',   icon: 'fa-user-slash',       cls: 'bg-rose-50 text-rose-700 border-rose-200/80' },
    user_lock:        { label: 'Khóa tài khoản',     cat: 'lock',   icon: 'fa-lock',             cls: 'bg-amber-50 text-amber-800 border-amber-200/80' },
    user_unlock:      { label: 'Mở khóa tài khoản',  cat: 'lock',   icon: 'fa-lock-open',        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
    lock_req_create:  { label: 'Báo cáo xin khóa',   cat: 'lock',   icon: 'fa-flag',             cls: 'bg-orange-50 text-orange-700 border-orange-200/80' },
    lock_req_approve: { label: 'Duyệt khóa TK',      cat: 'lock',   icon: 'fa-circle-check',     cls: 'bg-rose-50 text-rose-700 border-rose-200/80' },
    lock_req_reject:  { label: 'Từ chối xin khóa',   cat: 'lock',   icon: 'fa-circle-xmark',     cls: 'bg-slate-100 text-slate-600 border-slate-200' },
    user_delete:      { label: 'Xóa tài khoản',      cat: 'user',   icon: 'fa-user-minus',       cls: 'bg-rose-50 text-rose-700 border-rose-200/80' },
    user_restore:     { label: 'Khôi phục TK',       cat: 'user',   icon: 'fa-trash-arrow-up',   cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
    user_perm_delete: { label: 'Xóa vĩnh viễn TK',   cat: 'user',   icon: 'fa-skull-crossbones', cls: 'bg-red-100 text-red-800 border-red-200' },
    topic_delete:     { label: 'Xóa chủ đề',         cat: 'topic',  icon: 'fa-folder-minus',     cls: 'bg-rose-50 text-rose-700 border-rose-200/80' },
    topic_visibility: { label: 'Đổi chế độ chủ đề',  cat: 'topic',  icon: 'fa-globe',            cls: 'bg-sky-50 text-sky-700 border-sky-200/80' },
    word_delete:      { label: 'Xóa từ vựng',        cat: 'topic',  icon: 'fa-eraser',           cls: 'bg-amber-50 text-amber-700 border-amber-200/80' },
    rule_create:      { label: 'Thêm Quy tắc',       cat: 'rule',   icon: 'fa-book-medical',     cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
    rule_edit:        { label: 'Sửa Quy tắc',        cat: 'rule',   icon: 'fa-pen-to-square',    cls: 'bg-blue-50 text-brand-700 border-blue-200/80' },
    rule_delete:      { label: 'Xóa Quy tắc',        cat: 'rule',   icon: 'fa-book-skull',       cls: 'bg-rose-50 text-rose-700 border-rose-200/80' }
};

window.renderAdminAuditLogs = function() {
    if (!isAdminUser()) return;
    const tbody = document.getElementById('admin-audit-tbody');
    const countEl = document.getElementById('admin-audit-total-count');
    if (!tbody) return;

    const logs = Array.isArray(state.appAuditLogs) ? state.appAuditLogs : [];
    const catFilter = document.getElementById('admin-audit-cat-filter')?.value || 'all';
    const kw = (document.getElementById('admin-audit-search')?.value || '').trim().toLowerCase();

    const filtered = logs.filter(item => {
        const meta = AUDIT_ACTION_META[item.actionKey] || { label: item.actionKey, cat: 'other' };
        if (catFilter !== 'all' && meta.cat !== catFilter) return false;
        if (kw) {
            const hay = `${item.actorName || ''} ${item.actorUsername || ''} ${item.actorRole || ''} ${meta.label} ${item.targetLabel || ''} ${item.detail || ''}`.toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });

    if (countEl) countEl.textContent = filtered.length;

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="py-12 px-5 text-center text-sm text-slate-400">
                    <div class="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-lg mx-auto mb-2">
                        <i class="fa-solid fa-clipboard-list"></i>
                    </div>
                    ${logs.length === 0
                        ? 'Chưa có hoạt động quản trị nào được ghi nhận.'
                        : 'Không tìm thấy dòng nhật ký nào khớp với bộ lọc hiện tại.'}
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(item => {
        const meta = AUDIT_ACTION_META[item.actionKey] || { label: item.actionKey || 'Thao tác', icon: 'fa-bolt', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
        const timeStr = item.createdAt ? new Date(item.createdAt).toLocaleString('vi-VN') : '—';
        return `
            <tr class="hover:bg-slate-50/70 transition-colors">
                <td class="py-3.5 px-5 text-xs font-mono text-slate-500 whitespace-nowrap">${escapeHtml(timeStr)}</td>
                <td class="py-3.5 px-5">
                    <div class="font-bold text-slate-800 text-xs sm:text-sm">${escapeHtml(item.actorName || 'Quản trị')}</div>
                    <div class="text-[11px] text-slate-400 flex flex-wrap items-center gap-1 mt-0.5">
                        ${item.actorUsername ? `<span class="font-mono">@${escapeHtml(item.actorUsername)}</span>` : ''}
                        <span class="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">${escapeHtml(item.actorRole || '')}</span>
                    </div>
                </td>
                <td class="py-3.5 px-5 whitespace-nowrap">
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold ${meta.cls}">
                        <i class="fa-solid ${meta.icon} text-[10px]"></i>
                        <span>${escapeHtml(meta.label)}</span>
                    </span>
                </td>
                <td class="py-3.5 px-5 font-bold text-slate-800 text-xs sm:text-sm max-w-[220px] truncate" title="${escapeHtml(item.targetLabel || '')}">
                    ${escapeHtml(item.targetLabel || '—')}
                </td>
                <td class="py-3.5 px-5 text-xs text-slate-600 max-w-sm break-words leading-relaxed">
                    ${escapeHtml(item.detail || '—')}
                </td>
            </tr>
        `;
    }).join('');
};

window.confirmClearAdminAuditLogs = function() {
    if (!isAdminUser()) return;
    if (!state.appAuditLogs || state.appAuditLogs.length === 0) {
        showToast('Nhật ký hoạt động quản trị hiện đang trống.', 'info');
        return;
    }
    openConfirmModal(
        'Xóa nhật ký quản trị?',
        `Bạn có chắc chắn muốn xóa toàn bộ ${state.appAuditLogs.length} bản ghi nhật ký hoạt động quản trị?`,
        async () => {
            await clearAllAuditLogsDoc();
            renderAdminAuditLogs();
            showToast('Đã xóa sạch nhật ký hoạt động quản trị.', 'success');
        }
    );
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

let chillMusicMicMuted = false;

export function setChillMusicMicMute(muted) {
    chillMusicMicMuted = Boolean(muted);
    if (!chillMusic.ctx || !chillMusic.duckGain) return;
    const now = chillMusic.ctx.currentTime;
    clearTimeout(chillMusic.duckTimer);
    chillMusic.duckGain.gain.cancelScheduledValues(now);
    if (chillMusicMicMuted) {
        chillMusic.duckGain.gain.setTargetAtTime(0.0001, now, 0.02);
    } else if (chillMusic.isPlaying) {
        chillMusic.duckGain.gain.setTargetAtTime(1.0, now, 0.25);
    }
}

export function duckChillMusic(durationMs = 1800) {
    if (chillMusicMicMuted || !chillMusic.isPlaying || !chillMusic.ctx || !chillMusic.duckGain) return;
    const now = chillMusic.ctx.currentTime;
    chillMusic.duckGain.gain.cancelScheduledValues(now);
    chillMusic.duckGain.gain.setTargetAtTime(0.18, now, 0.06);
    clearTimeout(chillMusic.duckTimer);
    chillMusic.duckTimer = setTimeout(() => {
        if (chillMusicMicMuted || !chillMusic.ctx || !chillMusic.duckGain) return;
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




// ---------------- TOPIC-ONLY LEADERBOARD ENGINE (PODIUM + YOUR RANK + FILTERS) ----------------
state.lbModalState = {
    scope: 'topic',
    topicId: null,
    modeFilter: 'all', // 'all' | 'matching' | 'fill' | 'fill-meaning' | 'dictation' | 'pronunciation'
    period: 'all'      // 'all' | 'week' | 'today'
};

export function inferReviewModeKey(modeStr) {
    const s = String(modeStr || '').toLowerCase();
    if (s.includes('chọn nghĩa') || s.includes('matching')) return 'matching';
    if (s.includes('điền nghĩa') || s.includes('fill-meaning')) return 'fill-meaning';
    if (s.includes('điền từ') || s.includes('fill')) return 'fill';
    if (s.includes('nghe chép') || s.includes('chính tả') || s.includes('dictation')) return 'dictation';
    if (s.includes('phát âm') || s.includes('micro') || s.includes('pronunciation')) return 'pronunciation';
    if (s.includes('luyện gõ') || s.includes('typing')) return 'typing';
    if (s.includes('flashcard')) return 'flashcard';
    return 'other';
}

export function getReviewModeShortLabel(modeKey, rawMode = '') {
    if (modeKey === 'matching') return 'Chọn nghĩa';
    if (modeKey === 'fill') return 'Điền từ';
    if (modeKey === 'fill-meaning') return 'Điền nghĩa';
    if (modeKey === 'dictation') return 'Nghe chép';
    if (modeKey === 'pronunciation') return 'Phát âm';
    if (modeKey === 'typing') return 'Luyện gõ';
    return rawMode || 'Ôn tập';
}

export function getReviewModeBadgeStyle(modeKey) {
    if (modeKey === 'matching') return 'bg-violet-50 text-violet-700 border-violet-200/80';
    if (modeKey === 'fill') return 'bg-amber-50 text-amber-700 border-amber-200/80';
    if (modeKey === 'fill-meaning') return 'bg-brand-50 text-brand-700 border-brand-200/80';
    if (modeKey === 'dictation') return 'bg-sky-50 text-sky-700 border-sky-200/80';
    if (modeKey === 'pronunciation') return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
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
            if (isPrivilegedHistoryEntry(item)) return false;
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
        scope: 'topic',
        topicId: currentTopicId || '',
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
    if (!box) return;
    if (!topicId || topicId === '__wrong_notebook__') {
        box.innerHTML = '';
        return;
    }

    const ranked = computeTopicLeaderboard(topicId, modeKey, 'all');
    const noteBadge = isPrivilegedUser(state.currentUser)
        ? `<span class="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[11px] font-semibold">Tài khoản Admin / Phân quyền không tính vào BXH</span>`
        : ((latestEntry && latestEntry.isFullRun === false)
            ? `<span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 text-[11px] font-semibold">Lượt ôn từ sai không ghi đè kỷ lục</span>`
            : '');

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

window.openLeaderboardModal = function(scope = 'topic', topicId = null, modeFilter = 'all') {
    const resolvedTopicId = topicId || currentTopicId || null;
    if (!resolvedTopicId || resolvedTopicId === '__wrong_notebook__') {
        showToast('Bảng xếp hạng chỉ áp dụng bên trong từng chủ đề cụ thể!', 'info');
        return;
    }
    state.lbModalState = {
        scope: 'topic',
        topicId: resolvedTopicId,
        modeFilter: modeFilter || 'all',
        period: state.lbModalState.period || 'all'
    };
    const modal = document.getElementById('leaderboard-modal');
    if (modal) modal.classList.remove('hidden');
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
    if (!body) return;

    const topicId = state.lbModalState.topicId || '';
    if (!topicId || topicId === '__wrong_notebook__') {
        closeModal('leaderboard-modal');
        return;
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

    const currentCtx = {
        scope: 'topic',
        topicId,
        modeFilter: state.lbModalState.modeFilter || 'all',
        period: state.lbModalState.period || 'all'
    };

    const topic = state.appTopics.find(t => t.id === topicId);
    if (titleEl) titleEl.textContent = `BXH · ${topic ? topic.title : 'Chủ đề'}`;
    if (subEl) subEl.textContent = 'Điểm = 100đ/câu đúng + Thưởng chính xác (100đ) + Thưởng tốc độ (150đ)';
    const ranked = computeTopicLeaderboard(topicId, state.lbModalState.modeFilter, state.lbModalState.period);
    body.innerHTML = renderLeaderboardRowsHtml(ranked, false, 25, false, currentCtx);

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
    } else if (state.currentView === 'dictation' && !document.getElementById('dt-summary-container')?.classList.contains('hidden')) {
        if (!state.dtState?.isVirtualNotebook) {
            renderInlineTopicLeaderboard('dt-leaderboard-box', currentTopicId, 'dictation');
        }
    } else if (state.currentView === 'pronunciation' && !document.getElementById('pr-summary-container')?.classList.contains('hidden')) {
        if (!state.prState?.isVirtualNotebook) {
            renderInlineTopicLeaderboard('pr-leaderboard-box', currentTopicId, 'pronunciation');
        }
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
        collapsedBranches: {},
        activeReplyBox: null, // { fbId, targetCommentId, parentId, replyToName, text }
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

// ---------------- BỘ LỌC TỪ KHÓA BỊ CẤM (ADMIN THÊM + TỰ ĐỘNG XÓA ĐÁNH GIÁ & BÌNH LUẬN) ----------------
const BANNED_KW_LS_KEY = 'vocaflow_banned_keywords_v1';
const BANNED_LOGS_LS_KEY = 'vocaflow_banned_logs_v1';
const ANTISPAM_LS_KEY = 'vocaflow_antispam_v1';

const adminFbViewState = {
    selectedTopicId: null,
    topicFilter: 'all', // 'all' | 'open' | 'low'
    showBannedPanel: false,
    showBannedLogPanel: false
};

// ---------------- HỆ THỐNG CHẶN SPAM (BONG BÓNG CHAT CSKH & ĐÁNH GIÁ/BÌNH LUẬN CHỦ ĐỀ) ----------------
let rcSpamBannerTimer = null;

export function loadAntiSpamStore() {
    const raw = safeStorage.get(ANTISPAM_LS_KEY);
    return (raw && typeof raw === 'object') ? raw : {};
}

export function saveAntiSpamStore(store) {
    safeStorage.set(ANTISPAM_LS_KEY, store);
}

export function hasExcessiveRepeatChars(text) {
    const clean = String(text || '').replace(/\s+/g, '');
    if (clean.length < 12) return false;
    return /(.)\1{11,}/u.test(clean);
}

export function checkAntiSpamLimit(channel, payloadText = '', scopeKey = '') {
    const uid = state.currentUser?.id || 'guest';
    const now = Date.now();
    const store = loadAntiSpamStore();
    const bucketKey = `${uid}_${channel}`;
    const rec = store[bucketKey] || { times: [], recentTexts: [], blockedUntil: 0, scopeTimes: {} };

    // 1. Đang bị tạm khóa do spam trước đó
    if (rec.blockedUntil && rec.blockedUntil > now) {
        const waitSec = Math.max(1, Math.ceil((rec.blockedUntil - now) / 1000));
        return {
            allowed: false,
            waitSec,
            reason: `Bạn thao tác quá nhanh! Vui lòng đợi ${waitSec} giây rồi thử lại.`
        };
    }

    const normText = String(payloadText || '').trim().replace(/\s+/g, ' ').toLowerCase();

    // 2. Chống spam lặp 1 ký tự kéo dài (VD: aaaaaaaaaaaa...)
    if (normText && hasExcessiveRepeatChars(normText)) {
        return {
            allowed: false,
            waitSec: 0,
            reason: 'Nội dung có quá nhiều ký tự lặp lại liên tiếp (nghi spam). Vui lòng nhập nội dung rõ ràng hơn!'
        };
    }

    // Cấu hình riêng cho từng kênh
    const cfgMap = {
        chat: {
            minGapMs: 2500,
            windowMs: 30000,
            maxInWindow: 5,
            lockoutMs: 20000,
            dupWindowMs: 45000,
            maxSameInDupWindow: 2
        },
        topic_review: {
            minGapMs: 45000,
            windowMs: 600000,
            maxInWindow: 3,
            lockoutMs: 60000,
            dupWindowMs: 600000,
            maxSameInDupWindow: 1,
            maxPerScopeMs: 600000,
            maxPerScope: 2
        },
        topic_comment: {
            minGapMs: 5000,
            windowMs: 60000,
            maxInWindow: 4,
            lockoutMs: 30000,
            dupWindowMs: 90000,
            maxSameInDupWindow: 1
        }
    };
    const cfg = cfgMap[channel] || cfgMap.chat;

    // Lọc lại mốc thời gian còn trong cửa sổ
    rec.times = (Array.isArray(rec.times) ? rec.times : []).filter(t => now - t < cfg.windowMs);
    rec.recentTexts = (Array.isArray(rec.recentTexts) ? rec.recentTexts : []).filter(x => x && (now - x.t) < cfg.dupWindowMs);

    // 3. Cooldown giữa 2 lần gửi liên tiếp
    const lastTs = rec.times.length > 0 ? rec.times[rec.times.length - 1] : 0;
    if (lastTs && (now - lastTs) < cfg.minGapMs) {
        const waitSec = Math.max(1, Math.ceil((cfg.minGapMs - (now - lastTs)) / 1000));
        return {
            allowed: false,
            waitSec,
            reason: channel === 'topic_review'
                ? `Vui lòng đợi ${waitSec} giây trước khi đăng thêm đánh giá mới!`
                : `Bạn gửi hơi nhanh! Vui lòng đợi ${waitSec} giây.`
        };
    }

    // 4. Chặn gửi lặp nội dung y hệt
    if (normText) {
        const sameCount = rec.recentTexts.filter(x => x.txt === normText).length;
        if (sameCount >= cfg.maxSameInDupWindow) {
            return {
                allowed: false,
                waitSec: 0,
                reason: 'Bạn vừa gửi nội dung giống hệt trước đó. Vui lòng không spam lặp lại!'
            };
        }
    }

    // 5. Giới hạn trên cùng 1 chủ đề (chống spam nhiều đánh giá cùng 1 chủ đề)
    if (scopeKey && cfg.maxPerScope) {
        const scMap = rec.scopeTimes && typeof rec.scopeTimes === 'object' ? rec.scopeTimes : {};
        const scList = (Array.isArray(scMap[scopeKey]) ? scMap[scopeKey] : []).filter(t => now - t < cfg.maxPerScopeMs);
        if (scList.length >= cfg.maxPerScope) {
            return {
                allowed: false,
                waitSec: 0,
                reason: 'Bạn đã gửi nhiều đánh giá cho chủ đề này trong thời gian ngắn. Hãy bấm nút ⋮ để chỉnh sửa bài đánh giá cũ thay vì đăng thêm!'
            };
        }
    }

    // 6. Burst limit (gửi dồn quá nhiều trong thời gian ngắn -> tạm khóa)
    if (rec.times.length >= cfg.maxInWindow) {
        rec.blockedUntil = now + cfg.lockoutMs;
        store[bucketKey] = rec;
        saveAntiSpamStore(store);
        const lockSec = Math.ceil(cfg.lockoutMs / 1000);
        return {
            allowed: false,
            waitSec: lockSec,
            reason: `Phát hiện gửi liên tục (chống spam)! Tạm khóa gửi trong ${lockSec} giây.`
        };
    }

    return { allowed: true, waitSec: 0, reason: '' };
}

export function recordAntiSpamEvent(channel, payloadText = '', scopeKey = '') {
    const uid = state.currentUser?.id || 'guest';
    const now = Date.now();
    const store = loadAntiSpamStore();
    const bucketKey = `${uid}_${channel}`;
    const rec = store[bucketKey] || { times: [], recentTexts: [], blockedUntil: 0, scopeTimes: {} };

    rec.times = (Array.isArray(rec.times) ? rec.times : []).filter(t => now - t < 600000);
    rec.times.push(now);

    const normText = String(payloadText || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (normText) {
        rec.recentTexts = (Array.isArray(rec.recentTexts) ? rec.recentTexts : []).filter(x => x && (now - x.t) < 600000);
        rec.recentTexts.push({ txt: normText, t: now });
    }

    if (scopeKey) {
        if (!rec.scopeTimes || typeof rec.scopeTimes !== 'object') rec.scopeTimes = {};
        const scList = (Array.isArray(rec.scopeTimes[scopeKey]) ? rec.scopeTimes[scopeKey] : []).filter(t => now - t < 600000);
        scList.push(now);
        rec.scopeTimes[scopeKey] = scList;
    }

    store[bucketKey] = rec;
    saveAntiSpamStore(store);
}

export function showRuleChatSpamBanner(message, waitSec = 0) {
    const banner = document.getElementById('rc-spam-banner');
    const txtEl = document.getElementById('rc-spam-banner-text');
    if (!banner || !txtEl) return;

    clearInterval(rcSpamBannerTimer);
    banner.classList.remove('hidden');

    if (waitSec > 0) {
        let left = waitSec;
        const renderTick = () => {
            txtEl.textContent = `Chống spam: vui lòng đợi ${left} giây trước khi gửi tiếp...`;
        };
        renderTick();
        rcSpamBannerTimer = setInterval(() => {
            left--;
            if (left <= 0) {
                clearInterval(rcSpamBannerTimer);
                banner.classList.add('hidden');
            } else {
                renderTick();
            }
        }, 1000);
    } else {
        txtEl.textContent = message || 'Vui lòng không gửi lặp lại nội dung spam!';
        rcSpamBannerTimer = setTimeout(() => {
            banner.classList.add('hidden');
        }, 4200);
    }
}

// ---------------- NHẬT KÝ VI PHẠM TỪ KHÓA BỊ CẤM (ADMIN XEM AI ĐỊNH ĐĂNG & NỘI DUNG GÌ) ----------------
const BANNED_ACTION_META = {
    review:        { label: 'Đánh giá chủ đề',    cls: 'bg-rose-50 text-rose-700 border-rose-200/80' },
    edit_review:   { label: 'Sửa đánh giá',       cls: 'bg-orange-50 text-orange-700 border-orange-200/80' },
    comment:       { label: 'Bình luận đánh giá', cls: 'bg-amber-50 text-amber-800 border-amber-200/80' },
    purge_review:  { label: 'Quét xóa đánh giá',  cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    purge_comment: { label: 'Quét xóa bình luận', cls: 'bg-slate-100 text-slate-700 border-slate-200' }
};

export async function logBannedViolation({ user, actionType, targetType = 'topic', targetId = '', targetTitle = '', matchedKeyword = '', content = '' }) {
    const entry = {
        id: 'blog_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        userId: user?.id || '',
        username: user?.username || '',
        displayName: user?.displayName || user?.username || 'Học viên',
        avatarUrl: user?.avatarUrl || '',
        actionType: actionType || 'review',
        targetType,
        targetId,
        targetTitle: targetTitle || 'Chủ đề',
        matchedKeyword: String(matchedKeyword || ''),
        content: String(content || '').slice(0, 800),
        createdAt: new Date().toISOString()
    };

    if (!Array.isArray(state.appBannedLogs)) state.appBannedLogs = [];
    state.appBannedLogs.unshift(entry);
    if (state.appBannedLogs.length > 200) state.appBannedLogs = state.appBannedLogs.slice(0, 200);
    safeStorage.set(BANNED_LOGS_LS_KEY, state.appBannedLogs);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'banned_logs', entry.id);
            await setDoc(ref, entry);
        } catch (err) {
            console.warn('logBannedViolation Firestore error:', err);
        }
    }

    if (state.currentView === 'admin' && state.currentAdminTab === 'feedbacks' && state.currentAdminFbSubtab === 'topic') {
        renderAdminBannedLogsUI();
    }
}

export async function deleteBannedLogDoc(logId) {
    if (!isAdminUser()) return;
    state.appBannedLogs = (state.appBannedLogs || []).filter(x => x.id !== logId);
    safeStorage.set(BANNED_LOGS_LS_KEY, state.appBannedLogs);
    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'banned_logs', logId));
        } catch (err) {
            console.warn('deleteBannedLogDoc Firestore error:', err);
        }
    }
}

window.toggleAdminBannedLogsPanel = function(forceVal = null) {
    if (!isAdminUser()) return;
    adminFbViewState.showBannedLogPanel = (typeof forceVal === 'boolean') ? forceVal : !adminFbViewState.showBannedLogPanel;
    if (adminFbViewState.showBannedLogPanel) adminFbViewState.showBannedPanel = false;
    renderAdminBannedKeywordsUI();
    renderAdminBannedLogsUI();
};

export function highlightBannedKeywordHtml(rawText, matchedKw) {
    const safe = escapeHtml(rawText || '');
    const kw = String(matchedKw || '').trim();
    if (!kw) return safe;
    const escKw = escapeHtml(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
        return safe.replace(new RegExp(`(${escKw})`, 'gi'), '<mark class="admin-banned-hl">$1</mark>');
    } catch (e) {
        return safe;
    }
}

export function renderAdminBannedLogsUI() {
    const toggleBtn = document.getElementById('admin-banned-log-toggle-btn');
    const panel = document.getElementById('admin-banned-log-panel');
    const countPill = document.getElementById('admin-banned-log-count-pill');
    const listEl = document.getElementById('admin-banned-log-list');
    const clearBtn = document.getElementById('admin-banned-log-clear-btn');

    const isAdm = isAdminUser();
    if (toggleBtn) toggleBtn.classList.toggle('hidden', !isAdm);
    if (!isAdm) {
        if (panel) panel.classList.add('hidden');
        return;
    }

    const logs = Array.isArray(state.appBannedLogs) ? state.appBannedLogs : [];
    if (countPill) countPill.textContent = logs.length;
    if (panel) panel.classList.toggle('hidden', !adminFbViewState.showBannedLogPanel);
    if (clearBtn) clearBtn.classList.toggle('hidden', logs.length === 0);

    if (!listEl || !adminFbViewState.showBannedLogPanel) return;

    const kwSearch = (document.getElementById('admin-banned-log-search')?.value || '').trim().toLowerCase();
    const filtered = logs.filter(item => {
        if (!kwSearch) return true;
        const hay = `${item.displayName || ''} ${item.username || ''} ${item.matchedKeyword || ''} ${item.content || ''} ${item.targetTitle || ''}`.toLowerCase();
        return hay.includes(kwSearch);
    });

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="p-6 text-center text-xs text-slate-400 bg-white/80 rounded-2xl border border-dashed border-amber-200">${logs.length === 0 ? 'Chưa có lượt vi phạm từ khóa bị cấm nào được ghi nhận.' : 'Không tìm thấy dòng nhật ký nào khớp với từ khóa tìm kiếm.'}</div>`;
        return;
    }

    listEl.innerHTML = filtered.map(item => {
        const actMeta = BANNED_ACTION_META[item.actionType] || BANNED_ACTION_META.review;
        const liveU = state.appUsers.find(u => u.id === item.userId);
        const name = liveU?.displayName || item.displayName || 'Học viên';
        const uname = liveU?.username || item.username || '';
        const av = liveU?.avatarUrl || item.avatarUrl || '';
        const isSelf = state.currentUser && item.userId === state.currentUser.id;
        const isLocked = Boolean(liveU?.locked);
        return `
            <div class="p-3.5 rounded-2xl bg-white border border-amber-200/80 shadow-2xs space-y-2">
                <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <button type="button" onclick="openAuthorProfile('${escapeJs(item.userId)}', '${escapeJs(name)}')"
                            class="w-8 h-8 rounded-full bg-rose-100 text-rose-700 font-extrabold text-xs flex items-center justify-center overflow-hidden shrink-0">
                            ${av ? `<img src="${escapeHtml(av)}" alt="Av" class="w-full h-full object-cover">` : escapeHtml(name.charAt(0).toUpperCase())}
                        </button>
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-1.5 text-xs">
                                <button type="button" onclick="openAuthorProfile('${escapeJs(item.userId)}', '${escapeJs(name)}')" class="font-extrabold text-slate-900 hover:text-brand-600 hover:underline">${escapeHtml(name)}</button>
                                ${uname ? `<span class="font-mono text-[11px] text-slate-400">@${escapeHtml(uname)}</span>` : ''}
                                <span class="px-2 py-0.5 rounded-md border text-[10px] font-bold ${actMeta.cls}">${actMeta.label}</span>
                                <span class="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold">Từ cấm: "${escapeHtml(item.matchedKeyword)}"</span>
                            </div>
                            <div class="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span><i class="fa-regular fa-clock mr-0.5"></i>${escapeHtml(formatFeedbackTime(item.createdAt))}</span>
                                <span>·</span>
                                <button type="button" onclick="openFeedbackTarget('${escapeJs(item.targetType || 'topic')}', '${escapeJs(item.targetId)}')" class="font-bold text-brand-600 hover:underline">
                                    Chủ đề: ${escapeHtml(item.targetTitle || item.targetId)}
                                </button>
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${(liveU && !isSelf && liveU.role !== 'admin') ? `
                            <button type="button" onclick="adminToggleLock('${escapeJs(liveU.id)}'); setTimeout(() => renderAdminBannedLogsUI(), 60);"
                                class="px-2.5 py-1 rounded-lg text-[11px] font-bold ${isLocked ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700' : 'bg-rose-50 hover:bg-rose-100 text-rose-600'}" title="${isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản vi phạm'}">
                                <i class="fa-solid fa-${isLocked ? 'lock-open' : 'user-lock'} mr-1"></i>${isLocked ? 'Mở khóa' : 'Khóa TK'}
                            </button>
                        ` : ''}
                        <button type="button" onclick="removeBannedLogEntry('${escapeJs(item.id)}')" class="w-7 h-7 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center" title="Xóa dòng nhật ký này">
                            <i class="fa-solid fa-xmark text-xs"></i>
                        </button>
                    </div>
                </div>
                <div class="px-3 py-2 rounded-xl bg-rose-50/70 border border-rose-200/70 text-xs text-slate-800 whitespace-pre-line leading-relaxed break-words">
                    <span class="text-[10px] font-bold uppercase text-rose-600 block mb-0.5">Nội dung người dùng định đăng (đã tự động xóa):</span>
                    ${highlightBannedKeywordHtml(item.content || '(Trống)', item.matchedKeyword)}
                </div>
            </div>
        `;
    }).join('');
}

window.removeBannedLogEntry = async function(logId) {
    if (!isAdminUser()) return;
    await deleteBannedLogDoc(logId);
    renderAdminBannedLogsUI();
    showToast('Đã xóa 1 dòng nhật ký vi phạm.', 'info');
};

window.confirmClearAllBannedLogs = function() {
    if (!isAdminUser()) return;
    const logs = Array.isArray(state.appBannedLogs) ? [...state.appBannedLogs] : [];
    if (logs.length === 0) return;
    openConfirmModal(
        'Xóa sạch nhật ký vi phạm?',
        `Bạn có chắc muốn xóa toàn bộ ${logs.length} bản ghi vi phạm từ khóa bị cấm?`,
        async () => {
            await Promise.all(logs.map(x => deleteBannedLogDoc(x.id)));
            renderAdminBannedLogsUI();
            showToast('Đã xóa sạch nhật ký vi phạm.', 'success');
        }
    );
};

export function getBannedKeywordsConfig() {
    const raw = state.appBannedKeywordsCfg;
    if (raw && typeof raw === 'object') {
        return {
            enabled: raw.enabled !== false,
            keywords: Array.isArray(raw.keywords) ? raw.keywords.map(k => String(k || '').trim()).filter(Boolean) : []
        };
    }
    return { enabled: true, keywords: [] };
}

export async function saveBannedKeywordsConfig(cfgObj) {
    if (!isAdminUser()) return;
    setSaveStatus('saving');
    const cleanList = Array.from(new Set(
        (cfgObj.keywords || [])
            .map(k => String(k || '').trim().replace(/\s+/g, ' ').toLowerCase())
            .filter(Boolean)
    ));
    state.appBannedKeywordsCfg = {
        enabled: cfgObj.enabled !== false,
        keywords: cleanList,
        updatedBy: state.currentUser?.displayName || state.currentUser?.username || 'Admin',
        updatedAt: new Date().toISOString()
    };
    safeStorage.set(BANNED_KW_LS_KEY, state.appBannedKeywordsCfg);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'moderation_config', 'banned_keywords');
            await setDoc(ref, state.appBannedKeywordsCfg, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveBannedKeywordsConfig Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export function findBannedKeywordMatch(rawText) {
    const cfg = getBannedKeywordsConfig();
    if (!cfg.enabled || cfg.keywords.length === 0) return null;
    const normalized = String(rawText || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (!normalized) return null;

    for (const kw of cfg.keywords) {
        const cleanKw = String(kw || '').trim().replace(/\s+/g, ' ').toLowerCase();
        if (!cleanKw) continue;
        const escaped = cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        try {
            const rx = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}(?=$|[^\\p{L}\\p{N}_])`, 'iu');
            if (rx.test(normalized)) return cleanKw;
        } catch (err) {
            if (normalized.includes(cleanKw)) return cleanKw;
        }
    }
    return null;
}

window.toggleAdminBannedKeywordsPanel = function(forceVal = null) {
    if (!isAdminUser()) return;
    adminFbViewState.showBannedPanel = (typeof forceVal === 'boolean') ? forceVal : !adminFbViewState.showBannedPanel;
    if (adminFbViewState.showBannedPanel) adminFbViewState.showBannedLogPanel = false;
    renderAdminBannedKeywordsUI();
    renderAdminBannedLogsUI();
    if (adminFbViewState.showBannedPanel) {
        setTimeout(() => document.getElementById('admin-banned-kw-input')?.focus(), 50);
    }
};

export function renderAdminBannedKeywordsUI() {
    const toggleBtn = document.getElementById('admin-banned-kw-toggle-btn');
    const panel = document.getElementById('admin-banned-kw-panel');
    const countPill = document.getElementById('admin-banned-kw-count-pill');
    const enabledChk = document.getElementById('admin-banned-kw-enabled');
    const listEl = document.getElementById('admin-banned-kw-list');
    const clearBtn = document.getElementById('admin-banned-kw-clear-btn');

    const isAdm = isAdminUser();
    if (toggleBtn) toggleBtn.classList.toggle('hidden', !isAdm);
    if (!isAdm) {
        if (panel) panel.classList.add('hidden');
        return;
    }

    const cfg = getBannedKeywordsConfig();
    if (countPill) countPill.textContent = cfg.keywords.length;
    if (panel) panel.classList.toggle('hidden', !adminFbViewState.showBannedPanel);
    if (enabledChk) enabledChk.checked = cfg.enabled !== false;
    if (clearBtn) clearBtn.classList.toggle('hidden', cfg.keywords.length === 0);

    if (listEl) {
        if (cfg.keywords.length === 0) {
            listEl.innerHTML = `<span class="text-xs text-slate-400 italic">Chưa có từ khóa bị cấm nào. Thêm từ ở ô phía trên để tự động lọc và xóa đánh giá/bình luận vi phạm.</span>`;
        } else {
            listEl.innerHTML = cfg.keywords.map(kw => `
                <span class="admin-banned-chip">
                    <span>${escapeHtml(kw)}</span>
                    <button type="button" onclick="removeBannedKeyword('${escapeJs(kw)}')" title="Xóa từ khóa này"
                        class="w-4 h-4 rounded-full hover:bg-rose-200/80 text-rose-500 hover:text-rose-800 inline-flex items-center justify-center transition-colors">
                        <i class="fa-solid fa-xmark text-[10px]"></i>
                    </button>
                </span>
            `).join('');
        }
    }
}

window.toggleBannedKeywordsEnabled = async function(isEnabled) {
    if (!isAdminUser()) return;
    const cfg = getBannedKeywordsConfig();
    await saveBannedKeywordsConfig({ ...cfg, enabled: Boolean(isEnabled) });
    renderAdminBannedKeywordsUI();
    showToast(isEnabled ? 'Đã bật tự động xóa khi phát hiện từ khóa cấm!' : 'Đã tạm tắt bộ lọc từ khóa bị cấm.', 'info');
};

window.handleAddBannedKeywords = async function(e) {
    if (e) e.preventDefault();
    if (!isAdminUser()) return;
    const inp = document.getElementById('admin-banned-kw-input');
    const raw = (inp?.value || '').trim();
    if (!raw) return;

    const incoming = raw
        .split(/[,;\n]+/)
        .map(s => s.trim().replace(/\s+/g, ' ').toLowerCase())
        .filter(Boolean);
    if (incoming.length === 0) return;

    const cfg = getBannedKeywordsConfig();
    const beforeSet = new Set(cfg.keywords);
    const added = incoming.filter(k => !beforeSet.has(k));
    const merged = Array.from(new Set([...cfg.keywords, ...incoming]));

    await saveBannedKeywordsConfig({ ...cfg, keywords: merged });
    if (inp) inp.value = '';
    renderAdminBannedKeywordsUI();

    const shouldAutoPurge = Boolean(document.getElementById('admin-banned-kw-autopurge')?.checked);
    if (shouldAutoPurge && cfg.enabled !== false) {
        const res = await window.scanAndPurgeBannedFeedbacks(true);
        const purgeMsg = (res.deletedReviews > 0 || res.deletedComments > 0)
            ? ` · Đã tự động xóa ${res.deletedReviews} đánh giá & ${res.deletedComments} bình luận vi phạm!`
            : '';
        showToast(
            added.length > 0
                ? `Đã thêm ${added.length} từ khóa cấm!${purgeMsg}`
                : `Từ khóa đã có trong danh sách.${purgeMsg}`,
            'success'
        );
    } else {
        showToast(added.length > 0 ? `Đã thêm ${added.length} từ khóa cấm!` : 'Từ khóa này đã có trong danh sách.', 'success');
    }
};

window.removeBannedKeyword = async function(kw) {
    if (!isAdminUser()) return;
    const cfg = getBannedKeywordsConfig();
    const nextList = cfg.keywords.filter(k => k !== kw);
    await saveBannedKeywordsConfig({ ...cfg, keywords: nextList });
    renderAdminBannedKeywordsUI();
    showToast(`Đã gỡ từ khóa "${kw}" khỏi danh sách cấm.`, 'info');
};

window.confirmClearAllBannedKeywords = function() {
    if (!isAdminUser()) return;
    const cfg = getBannedKeywordsConfig();
    if (cfg.keywords.length === 0) return;
    openConfirmModal(
        'Xóa toàn bộ từ khóa cấm?',
        `Bạn có chắc chắn muốn xóa toàn bộ ${cfg.keywords.length} từ khóa khỏi bộ lọc tự động?`,
        async () => {
            await saveBannedKeywordsConfig({ ...cfg, keywords: [] });
            renderAdminBannedKeywordsUI();
            showToast('Đã xóa toàn bộ danh sách từ khóa cấm.', 'info');
        }
    );
};

window.scanAndPurgeBannedFeedbacks = async function(silent = false) {
    const cfg = getBannedKeywordsConfig();
    if (!cfg.enabled || cfg.keywords.length === 0) {
        if (!silent) showToast('Chưa có từ khóa bị cấm nào đang bật để quét.', 'info');
        return { deletedReviews: 0, deletedComments: 0 };
    }

    const topicFbs = state.appFeedbacks.filter(f => f.targetType === 'topic');
    let deletedReviews = 0;
    let deletedComments = 0;

    for (const fb of [...topicFbs]) {
        const reviewCheckText = `${fb.content || ''} ${(fb.tags || []).join(' ')}`;
        const hitReview = findBannedKeywordMatch(reviewCheckText);
        if (hitReview) {
            await logBannedViolation({
                user: { id: fb.userId, username: fb.username, displayName: fb.displayName, avatarUrl: fb.avatarUrl },
                actionType: 'purge_review',
                targetType: 'topic',
                targetId: fb.targetId,
                targetTitle: fb.targetTitle,
                matchedKeyword: hitReview,
                content: reviewCheckText.trim()
            });
            await deleteFeedbackDoc(fb.id);
            deletedReviews++;
            continue;
        }
        if (Array.isArray(fb.comments) && fb.comments.length > 0) {
            const badIds = new Set();
            for (const c of fb.comments) {
                const hitCmt = findBannedKeywordMatch(c.text || '');
                if (hitCmt) {
                    badIds.add(c.id);
                    const cLiveU = state.appUsers.find(u => u.id === c.userId);
                    await logBannedViolation({
                        user: { id: c.userId, username: cLiveU?.username || '', displayName: cLiveU?.displayName || c.displayName, avatarUrl: cLiveU?.avatarUrl || c.avatarUrl },
                        actionType: 'purge_comment',
                        targetType: 'topic',
                        targetId: fb.targetId,
                        targetTitle: fb.targetTitle,
                        matchedKeyword: hitCmt,
                        content: c.text || ''
                    });
                }
            }
            if (badIds.size > 0) {
                // Xóa cả các nhánh con của bình luận bị xóa
                let changed = true;
                while (changed) {
                    changed = false;
                    fb.comments.forEach(c => {
                        if (c.parentId && badIds.has(c.parentId) && !badIds.has(c.id)) {
                            badIds.add(c.id);
                            changed = true;
                        }
                    });
                }
                const remaining = fb.comments.filter(c => !badIds.has(c.id));
                deletedComments += (fb.comments.length - remaining.length);
                await saveFeedbackDoc({ ...fb, comments: remaining });
            }
        }
    }

    if (deletedReviews > 0 || deletedComments > 0) {
        refreshFeedbackViews();
    }
    if (!silent) {
        if (deletedReviews > 0 || deletedComments > 0) {
            showToast(`Đã tự động xóa ${deletedReviews} đánh giá và ${deletedComments} bình luận chứa từ khóa cấm!`, 'success');
        } else {
            showToast('Không phát hiện đánh giá hay bình luận nào chứa từ khóa bị cấm.', 'info');
        }
    }
    return { deletedReviews, deletedComments };
};

export function canManageFeedback(fb) {
    if (!state.currentUser || !fb) return false;
    if (isAdminUser() || hasPerm('cskh')) return true;
    if (fb.targetType === 'topic') {
        const topic = state.appTopics.find(t => t.id === fb.targetId);
        return Boolean(topic && topic.ownerId === state.currentUser.id);
    }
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

// Community discussion replies (Threaded: Review A -> Comment B -> Reply C -> Reply D)
window.toggleFeedbackRepliesList = function(fbId) {
    const map = fbDraftState.topic.openReplies;
    map[fbId] = !map[fbId];
    refreshFeedbackViews();
};

window.toggleCommentBranch = function(commentId) {
    const map = fbDraftState.topic.collapsedBranches;
    map[commentId] = !map[commentId];
    refreshFeedbackViews();
};

window.openInlineFeedbackReply = function(fbId, mentionName = '', targetCommentId = '') {
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb) return;
    if (!canUserReplyToFeedback(fb)) {
        showToast('Hoàn thành ít nhất 1 lượt ôn tập chủ đề này để bình luận phản hồi!', 'info');
        return;
    }

    let parentId = '';
    let replyToName = '';
    let replyToText = '';
    if (targetCommentId && Array.isArray(fb.comments)) {
        const clicked = fb.comments.find(c => c.id === targetCommentId);
        if (clicked) {
            parentId = clicked.id;
            const liveU = state.appUsers.find(u => u.id === clicked.userId);
            replyToName = liveU?.displayName || clicked.displayName || mentionName || 'Học viên';
            replyToText = (clicked.text || '').slice(0, 90);
            // Tự mở nhánh đang được trả lời
            delete fbDraftState.topic.collapsedBranches[clicked.id];
            if (clicked.parentId) delete fbDraftState.topic.collapsedBranches[clicked.parentId];
        }
    }

    fbDraftState.topic.activeReplyBox = {
        fbId,
        targetCommentId: parentId,
        parentId,
        replyToName,
        replyToText,
        text: ''
    };
    fbDraftState.topic.replyDraftText = '';
    fbDraftState.topic.openReplies[fbId] = true;
    refreshFeedbackViews();

    const inputId = parentId ? `fb-cmt-input-${fbId}-${parentId}` : `fb-cmt-input-${fbId}`;
    setTimeout(() => {
        const inp = document.getElementById(inputId);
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

window.onInlineReplyInput = function(el, fbId, targetCommentId = '') {
    if (!el) return;
    fbDraftState.topic.replyDraftText = el.value;
    if (fbDraftState.topic.activeReplyBox && fbDraftState.topic.activeReplyBox.fbId === fbId) {
        fbDraftState.topic.activeReplyBox.text = el.value;
    }
    const btnId = targetCommentId ? `fb-cmt-submit-${fbId}-${targetCommentId}` : `fb-cmt-submit-${fbId}`;
    const btn = document.getElementById(btnId);
    if (btn) btn.disabled = !el.value.trim();
};

window.handleSubmitFeedbackComment = async function(e, fbId, targetCommentId = '') {
    e.preventDefault();
    if (!state.currentUser) return;
    const fb = state.appFeedbacks.find(f => f.id === fbId);
    if (!fb || !canUserReplyToFeedback(fb)) return;

    const inputId = targetCommentId ? `fb-cmt-input-${fbId}-${targetCommentId}` : `fb-cmt-input-${fbId}`;
    const inp = document.getElementById(inputId);
    const text = (inp?.value || '').trim().slice(0, 450);
    if (!text) return;

    // 1. Chặn spam bình luận đánh giá
    const spamCheck = checkAntiSpamLimit('topic_comment', text, fbId);
    if (!spamCheck.allowed) {
        if (typeof playSfx === 'function') playSfx('wrong');
        showToast(`⏳ ${spamCheck.reason}`, 'error');
        return;
    }

    // 2. Kiểm tra từ khóa bị cấm trong bình luận -> ghi nhật ký cho Admin & tự động xóa ngay
    const bannedHit = findBannedKeywordMatch(text);
    if (bannedHit) {
        const liveT = state.appTopics.find(t => t.id === fb.targetId);
        await logBannedViolation({
            user: state.currentUser,
            actionType: 'comment',
            targetType: 'topic',
            targetId: fb.targetId,
            targetTitle: liveT?.title || fb.targetTitle || 'Chủ đề',
            matchedKeyword: bannedHit,
            content: text
        });
        recordAntiSpamEvent('topic_comment', text, fbId);
        if (inp) inp.value = '';
        fbDraftState.topic.activeReplyBox = null;
        fbDraftState.topic.replyDraftText = '';
        if (typeof playSfx === 'function') playSfx('wrong');
        showToast(`🚫 Bình luận chứa từ khóa bị cấm ("${bannedHit}") và đã bị hệ thống tự động xóa!`, 'error');
        refreshFeedbackViews();
        return;
    }
    recordAntiSpamEvent('topic_comment', text, fbId);

    const box = fbDraftState.topic.activeReplyBox;
    const resolvedParentId = targetCommentId || (box && box.fbId === fbId ? (box.parentId || '') : '');
    let replyToName = '';
    if (resolvedParentId && Array.isArray(fb.comments)) {
        const pObj = fb.comments.find(c => c.id === resolvedParentId);
        if (pObj) {
            const pUser = state.appUsers.find(u => u.id === pObj.userId);
            replyToName = pUser?.displayName || pObj.displayName || '';
        }
    }

    const topic = state.appTopics.find(t => t.id === fb.targetId);
    const isOwner = Boolean(topic && topic.ownerId === state.currentUser.id);
    const comments = Array.isArray(fb.comments) ? [...fb.comments] : [];
    comments.push({
        id: 'fbcmt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        parentId: resolvedParentId,
        replyToName,
        userId: state.currentUser.id,
        displayName: state.currentUser.displayName || state.currentUser.username,
        avatarUrl: state.currentUser.avatarUrl || '',
        isAdmin: isAdminUser() || hasPerm('cskh'),
        isOwner,
        likes: [],
        dislikes: [],
        text,
        createdAt: new Date().toISOString()
    });
    fbDraftState.topic.openReplies[fbId] = true;
    if (resolvedParentId) delete fbDraftState.topic.collapsedBranches[resolvedParentId];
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

    // Thu thập bình luận này cùng toàn bộ bình luận con cháu bên trong nhánh của nó
    const toRemove = new Set([commentId]);
    let changed = true;
    while (changed) {
        changed = false;
        fb.comments.forEach(c => {
            if (c.parentId && toRemove.has(c.parentId) && !toRemove.has(c.id)) {
                toRemove.add(c.id);
                changed = true;
            }
        });
    }
    const comments = fb.comments.filter(c => !toRemove.has(c.id));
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

    if (hasExcessiveRepeatChars(content)) {
        if (typeof playSfx === 'function') playSfx('wrong');
        showToast('⏳ Nội dung chỉnh sửa có quá nhiều ký tự lặp lại liên tiếp (nghi spam)!', 'error');
        return;
    }

    const bannedHit = findBannedKeywordMatch(content);
    if (bannedHit) {
        const liveT = state.appTopics.find(t => t.id === fb.targetId);
        await logBannedViolation({
            user: state.currentUser,
            actionType: 'edit_review',
            targetType: 'topic',
            targetId: fb.targetId,
            targetTitle: liveT?.title || fb.targetTitle || 'Chủ đề',
            matchedKeyword: bannedHit,
            content
        });
        await deleteFeedbackDoc(fb.id);
        closeModal('fb-edit-modal');
        if (typeof playSfx === 'function') playSfx('wrong');
        showToast(`🚫 Nội dung chỉnh sửa chứa từ khóa bị cấm ("${bannedHit}") nên bài đánh giá đã bị tự động xóa!`, 'error');
        refreshFeedbackViews();
        return;
    }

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

    // 1. Chặn spam đánh giá chủ đề
    const reviewSpamCheck = checkAntiSpamLimit('topic_review', content, resolvedTopicId);
    if (!reviewSpamCheck.allowed) {
        if (typeof playSfx === 'function') playSfx('wrong');
        showToast(`⏳ ${reviewSpamCheck.reason}`, 'error');
        return;
    }

    // 2. Kiểm tra từ khóa bị cấm -> ghi nhật ký cho Admin & tự động xóa ngay
    const reviewFullCheck = `${content} ${tags.join(' ')}`.trim();
    const bannedHit = findBannedKeywordMatch(reviewFullCheck);
    if (bannedHit) {
        const liveT = state.appTopics.find(x => x.id === resolvedTopicId);
        await logBannedViolation({
            user: state.currentUser,
            actionType: 'review',
            targetType: 'topic',
            targetId: resolvedTopicId,
            targetTitle: liveT ? liveT.title : 'Chủ đề',
            matchedKeyword: bannedHit,
            content: reviewFullCheck
        });
        recordAntiSpamEvent('topic_review', content, resolvedTopicId);
        if (fbDraftState[targetType]) {
            fbDraftState[targetType].rating = 0;
            fbDraftState[targetType].text = '';
            fbDraftState[targetType].tags = [];
            fbDraftState[targetType].images = [];
            fbDraftState[targetType].wordId = '';
        }
        if (input) input.value = '';
        closeChPlayWriteModal();
        if (typeof playSfx === 'function') playSfx('wrong');
        showToast(`🚫 Đánh giá chứa từ khóa bị cấm ("${bannedHit}") và đã bị hệ thống tự động xóa!`, 'error');
        renderTopicFeedbackBox(resolvedTopicId);
        return;
    }
    recordAntiSpamEvent('topic_review', content, resolvedTopicId);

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

export function renderThreadedReviewCommentsHtml(fbId, allComments, canManage) {
    const idSet = new Set(allComments.map(c => c.id));
    const childrenMap = new Map();
    const roots = [];

    allComments.forEach(c => {
        if (c.parentId && idSet.has(c.parentId)) {
            const arr = childrenMap.get(c.parentId) || [];
            arr.push(c);
            childrenMap.set(c.parentId, arr);
        } else {
            roots.push(c);
        }
    });

    const countDescendants = (cid) => {
        const direct = childrenMap.get(cid) || [];
        return direct.reduce((sum, ch) => sum + 1 + countDescendants(ch.id), 0);
    };

    const activeBox = fbDraftState.topic.activeReplyBox;

    const renderNode = (c, depth) => {
        const cUser = state.appUsers.find(u => u.id === c.userId);
        const cName = cUser?.displayName || c.displayName || 'Học viên';
        const cAv = cUser?.avatarUrl || c.avatarUrl || '';
        const cLikes = Array.isArray(c.likes) ? c.likes : [];
        const cDislikes = Array.isArray(c.dislikes) ? c.dislikes : [];
        const cLiked = Boolean(state.currentUser && cLikes.includes(state.currentUser.id));
        const cDisliked = Boolean(state.currentUser && cDislikes.includes(state.currentUser.id));
        const canDelCmt = state.currentUser && (c.userId === state.currentUser.id || canManage);
        const directChildren = childrenMap.get(c.id) || [];
        const totalSub = countDescendants(c.id);
        const isCollapsed = Boolean(fbDraftState.topic.collapsedBranches[c.id]);
        const isReplyingHere = Boolean(activeBox && activeBox.fbId === fbId && activeBox.targetCommentId === c.id);

        const avatarSize = depth === 0 ? 'w-7 h-7 text-[10px]' : 'w-6 h-6 text-[9.5px]';
        const cardTone = depth === 0
            ? 'bg-slate-50 border-slate-200/80'
            : 'bg-white border-slate-200/80 shadow-2xs';

        // Giới hạn thụt lề tối đa 2 cấp sâu để điện thoại không bị ép hẹp, nhưng vẫn nối nhánh rõ ràng
        const branchIndentCls = depth < 2
            ? 'mt-2 ml-5 sm:ml-8 pl-3 border-l-2 border-brand-200/80 space-y-2'
            : 'mt-2 space-y-2';

        return `
            <div class="fb-cmt-node">
                <div class="p-3 rounded-2xl border ${cardTone} flex items-start justify-between gap-2">
                    <div class="flex items-start gap-2.5 min-w-0 flex-1">
                        <div class="${avatarSize} rounded-full bg-brand-100 text-brand-700 font-extrabold flex items-center justify-center overflow-hidden shrink-0 mt-0.5">
                            ${cAv ? `<img src="${escapeHtml(cAv)}" alt="Av" class="w-full h-full object-cover">` : escapeHtml(cName.charAt(0).toUpperCase())}
                        </div>
                        <div class="min-w-0 flex-1">
                            <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span class="font-bold text-slate-800">${escapeHtml(cName)}</span>
                                ${c.isOwner ? '<span class="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">Tác giả</span>' : ''}
                                ${c.isAdmin && !c.isOwner ? '<span class="px-1.5 py-0.2 rounded bg-blue-100 text-brand-700 text-[9px] font-bold">Quản trị</span>' : ''}
                                <span class="text-slate-400">· ${formatChPlayDate(c.createdAt)}</span>
                            </div>
                            <p class="text-xs text-slate-700 mt-1 whitespace-pre-line leading-relaxed break-words">
                                ${c.replyToName ? `<span class="inline-block px-1.5 py-0.2 mr-1 rounded-md bg-brand-50 text-brand-700 font-bold text-[11px]">@${escapeHtml(c.replyToName)}</span>` : ''}${escapeHtml(c.text)}
                            </p>
                            <div class="flex flex-wrap items-center gap-1.5 mt-1.5 -ml-1">
                                <button type="button" onclick="toggleFeedbackCommentLike('${escapeJs(fbId)}', '${escapeJs(c.id)}')"
                                    class="gp-cmt-vote-btn ${cLiked ? 'is-liked' : ''}" title="Thích bình luận">
                                    <i class="fa-${cLiked ? 'solid' : 'regular'} fa-thumbs-up"></i>
                                    ${cLikes.length > 0 ? `<span>${cLikes.length}</span>` : ''}
                                </button>
                                <button type="button" onclick="toggleFeedbackCommentDislike('${escapeJs(fbId)}', '${escapeJs(c.id)}')"
                                    class="gp-cmt-vote-btn ${cDisliked ? 'is-disliked' : ''}" title="Không thích bình luận">
                                    <i class="fa-${cDisliked ? 'solid' : 'regular'} fa-thumbs-down"></i>
                                    ${cDislikes.length > 0 ? `<span>${cDislikes.length}</span>` : ''}
                                </button>
                                <button type="button" onclick="openInlineFeedbackReply('${escapeJs(fbId)}', '${escapeJs(cName)}', '${escapeJs(c.id)}')"
                                    class="gp-cmt-vote-btn">
                                    Trả lời
                                </button>
                                ${totalSub > 0 ? `
                                    <button type="button" onclick="toggleCommentBranch('${escapeJs(c.id)}')"
                                        class="gp-cmt-vote-btn text-brand-600 font-extrabold">
                                        <i class="fa-solid fa-chevron-${isCollapsed ? 'down' : 'up'} text-[9px]"></i>
                                        <span>${isCollapsed ? `Xem ${totalSub} phản hồi` : `Ẩn ${totalSub} phản hồi`}</span>
                                    </button>
                                ` : ''}
                            </div>
                        </div>
                    </div>
                    ${canDelCmt ? `
                        <button type="button" onclick="deleteFeedbackComment('${escapeJs(fbId)}', '${escapeJs(c.id)}')" class="text-slate-400 hover:text-rose-500 p-1 shrink-0" title="Xóa bình luận">
                            <i class="fa-solid fa-xmark text-[11px]"></i>
                        </button>
                    ` : ''}
                </div>

                ${isReplyingHere ? `
                    <form onsubmit="handleSubmitFeedbackComment(event, '${escapeJs(fbId)}', '${escapeJs(c.id)}')" class="mt-2 ml-5 sm:ml-8 p-2.5 rounded-2xl bg-brand-50/50 border border-brand-200/80 space-y-2 animate-fade-in">
                        <div class="text-[11px] font-bold text-brand-700 flex items-center justify-between gap-2">
                            <span><i class="fa-solid fa-reply mr-1"></i>Đang trả lời ${escapeHtml(cName)}</span>
                            <button type="button" onclick="cancelInlineFeedbackReply()" class="text-slate-400 hover:text-rose-500"><i class="fa-solid fa-xmark"></i></button>
                        </div>
                        <input id="fb-cmt-input-${escapeHtml(fbId)}-${escapeHtml(c.id)}" type="text" maxlength="450" required
                            value="${escapeHtml(activeBox?.text || '')}"
                            oninput="onInlineReplyInput(this, '${escapeJs(fbId)}', '${escapeJs(c.id)}')"
                            placeholder="Nhập câu trả lời cho ${escapeHtml(cName)}..."
                            class="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-brand-600">
                        <div class="flex items-center justify-end gap-2">
                            <button type="button" onclick="cancelInlineFeedbackReply()" class="px-3 py-1 rounded-full text-[11px] font-bold text-slate-500 hover:bg-slate-200/70">Hủy</button>
                            <button type="submit" id="fb-cmt-submit-${escapeHtml(fbId)}-${escapeHtml(c.id)}" ${(activeBox?.text || '').trim() ? '' : 'disabled'}
                                class="px-3.5 py-1 rounded-full bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white text-[11px] font-bold">
                                Gửi phản hồi
                            </button>
                        </div>
                    </form>
                ` : ''}

                ${(directChildren.length > 0 && !isCollapsed) ? `
                    <div class="${branchIndentCls}">
                        ${directChildren.map(ch => renderNode(ch, depth + 1)).join('')}
                    </div>
                ` : ''}
            </div>
        `;
    };

    return roots.map(r => renderNode(r, 0)).join('');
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
    const activeReplyBox = fbDraftState.topic.activeReplyBox;
    const isReplyingToRoot = Boolean(activeReplyBox && activeReplyBox.fbId === fb.id && !activeReplyBox.targetCommentId);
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
                    <button type="button" onclick="openInlineFeedbackReply('${escapeJs(fb.id)}', '', '')"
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

            <!-- Inline Comment Composer cho bài đánh giá A (tạo bình luận gốc B) -->
            ${isReplyingToRoot ? `
                <form onsubmit="handleSubmitFeedbackComment(event, '${escapeJs(fb.id)}', '')" class="mt-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 animate-fade-in">
                    <input id="fb-cmt-input-${escapeHtml(fb.id)}" type="text" maxlength="450" required
                        value="${escapeHtml(activeReplyBox?.text || '')}"
                        oninput="onInlineReplyInput(this, '${escapeJs(fb.id)}', '')"
                        placeholder="Viết bình luận cho đánh giá này..."
                        class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-brand-600">
                    <div class="flex items-center justify-end gap-2">
                        <button type="button" onclick="cancelInlineFeedbackReply()" class="px-3 py-1 rounded-full text-xs font-bold text-slate-500 hover:bg-slate-200/70">Hủy</button>
                        <button type="submit" id="fb-cmt-submit-${escapeHtml(fb.id)}" ${(activeReplyBox?.text || '').trim() ? '' : 'disabled'}
                            class="px-4 py-1 rounded-full bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white text-xs font-bold">
                            Gửi
                        </button>
                    </div>
                </form>
            ` : ''}

            <!-- Threaded Discussion Comments (A -> B -> C -> D phân nhánh rõ ràng) -->
            ${(isRepliesOpen && nestedComments.length > 0) ? `
                <div class="mt-3.5 pt-3 border-t border-slate-100 space-y-3 animate-fade-in">
                    ${renderThreadedReviewCommentsHtml(fb.id, nestedComments, canManage)}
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

const RC_QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '😡'];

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
    otherRouteTo: 'both', // 'both' | 'content' | 'moderation'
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
        },
        {
            id: 'account_support',
            enabled: true,
            title: 'Hỗ trợ tài khoản / mật khẩu / đăng nhập',
            category: 'account',
            routeTo: 'accounts',
            attachMode: 'none',
            keywords: 'tài khoản, mật khẩu, đăng nhập, quên pass, bị khóa, đổi tên',
            autoUserText: 'Chào CSKH, mình cần hỗ trợ về tài khoản / đăng nhập ạ!',
            autoBotReply: 'Chào {name}, bộ phận **Quản lý tài khoản** đã tiếp nhận yêu cầu của bạn! 🔐\n---\nBạn cho tụi mình biết **tên đăng nhập (@username)** và vấn đề bạn đang gặp phải (quên mật khẩu, đổi tên, lỗi đăng nhập...) để hỗ trợ nhanh nhé!',
            autoBotImageUrl: '',
            placeholder: 'Nhập tên đăng nhập và vấn đề tài khoản của bạn...'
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
const VALID_ROUTE_KEYS = ['content', 'moderation', 'accounts', 'both', 'all'];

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
        otherRouteTo: VALID_ROUTE_KEYS.includes(cfg.otherRouteTo) ? cfg.otherRouteTo : 'both',
        autoReplyText: typeof cfg.autoReplyText === 'string' ? cfg.autoReplyText : DEFAULT_AUTO_REPLY_CONFIG.autoReplyText,
        autoReplyImageUrl: typeof cfg.autoReplyImageUrl === 'string' ? cfg.autoReplyImageUrl : '',
        flows,
        quickReplies
    };
}

export function canEditAutoReplyConfig(user = state.currentUser) {
    return isAdminUser(user) || hasPerm('cskh', user);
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
    manualAttachment: false,
    dismissedContextKey: '',
    lastContextKey: '',
    category: 'suggestion',
    activeFlowId: null,
    isBotTyping: false,
    adminActiveThreadId: null,
    adminFilter: 'all',
    adminFlowFilter: 'all', // 'all' | 'flow:<id>' | 'other'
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
    return isAdminUser(user) || hasPerm('cskh', user);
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

const RC_ROUTE_META = {
    content:    { label: 'Nhóm Nội dung',         short: 'Nội dung',     icon: 'fa-book-open',   cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
    moderation: { label: 'Nhóm Kiểm duyệt',       short: 'Kiểm duyệt',   icon: 'fa-gavel',       cls: 'bg-amber-50 text-amber-700 border-amber-200/80' },
    accounts:   { label: 'Nhóm QL tài khoản',     short: 'QL tài khoản', icon: 'fa-user-gear',   cls: 'bg-sky-50 text-sky-700 border-sky-200/80' },
    both:       { label: 'Nội dung & Kiểm duyệt', short: 'ND & KD',      icon: 'fa-users',       cls: 'bg-blue-50 text-[#0084ff] border-blue-200/80' },
    all:        { label: 'Tất cả 3 nhóm',         short: 'Cả 3 nhóm',    icon: 'fa-layer-group', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200/80' }
};

export function normalizeFlowRouteTo(fl) {
    if (!fl) return 'content';
    if (VALID_ROUTE_KEYS.includes(fl.routeTo)) return fl.routeTo;
    if (fl.category === 'abuse') return 'moderation';
    if (fl.category === 'account') return 'accounts';
    return 'content';
}

export function canStaffViewRoute(routeTo, user = state.currentUser) {
    if (!user) return false;
    return isAdminUser(user) || hasPerm('cskh', user);
}

export function canStaffViewFlow(flowObj, user = state.currentUser) {
    return canStaffViewRoute(normalizeFlowRouteTo(flowObj), user);
}

export function canStaffViewOtherCategory(cfg = getRuleChatConfig(), user = state.currentUser) {
    return canStaffViewRoute(cfg.otherRouteTo || 'both', user);
}

export function getInboxCategoryFlows(cfg = getRuleChatConfig(), user = state.currentUser) {
    const enabledFlows = (cfg.flows || []).filter(f => f && f.enabled !== false && String(f.title || '').trim());
    return enabledFlows.filter(f => canStaffViewFlow(f, user));
}

export function classifyThreadSuggestedFlows(messages, cfg = getRuleChatConfig()) {
    const activeFlows = (cfg.flows || []).filter(f => f && f.enabled !== false && String(f.title || '').trim());
    const validFlowIds = new Set(activeFlows.map(f => f.id));
    const list = Array.isArray(messages) ? messages : [];

    // Nếu hội thoại có tin nhắn mới sau mốc "Đã giải quyết" gần nhất -> phân loại theo phiên hiện tại
    let sliceStart = 0;
    for (let i = list.length - 1; i >= 0; i--) {
        if (list[i]?.isStatusNotice) {
            const hasNewerUserMsg = list.slice(i + 1).some(m => !m.isStaff && !m.isAutoBot && !m.recalled);
            if (hasNewerUserMsg) sliceStart = i + 1;
            break;
        }
    }
    const activeSlice = list.slice(sliceStart);

    const matchedFlowIds = new Set();
    let primaryFlowId = '';
    const activeUserRoutes = new Set();

    activeSlice.forEach(m => {
        if (!m || m.recalled) return;
        if (!m.isStaff && !m.isAutoBot) {
            if (m.category === 'abuse' || m.routeTo === 'moderation') activeUserRoutes.add('moderation');
            else if (m.category === 'account' || m.routeTo === 'accounts') activeUserRoutes.add('accounts');
            else activeUserRoutes.add('content');
        }
        if (m.flowId && validFlowIds.has(m.flowId)) {
            matchedFlowIds.add(m.flowId);
            primaryFlowId = m.flowId;
            return;
        }
        if (m.flowPromptId && validFlowIds.has(m.flowPromptId)) {
            matchedFlowIds.add(m.flowPromptId);
            primaryFlowId = m.flowPromptId;
            return;
        }
        if (!m.isStaff && !m.isAutoBot && m.text) {
            const kwHit = findMatchingKeywordFlow(m.text, { flows: activeFlows });
            if (kwHit && validFlowIds.has(kwHit.id)) {
                matchedFlowIds.add(kwHit.id);
                primaryFlowId = kwHit.id;
            }
        }
    });

    const primaryFlow = primaryFlowId ? activeFlows.find(f => f.id === primaryFlowId) : null;
    const isOtherCategory = matchedFlowIds.size === 0;
    const primaryRouteTo = primaryFlow
        ? normalizeFlowRouteTo(primaryFlow)
        : (activeUserRoutes.size === 1 && activeUserRoutes.has('moderation')
            ? 'moderation'
            : (activeUserRoutes.size === 1 && activeUserRoutes.has('accounts')
                ? 'accounts'
                : (cfg.otherRouteTo || 'both')));

    return {
        matchedFlowIds,
        primaryFlowId,
        primaryFlowTitle: primaryFlow ? primaryFlow.title : '',
        primaryRouteTo,
        isOtherCategory
    };
}

export function canStaffViewThread(threadObj, user = state.currentUser) {
    if (!user || !threadObj) return false;
    return isAdminUser(user) || hasPerm('cskh', user);
}

export function getRuleChatThreads(respectRoleFilter = true) {
    const cfg = getRuleChatConfig();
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

    let list = Array.from(map.values()).map(th => {
        const cls = classifyThreadSuggestedFlows(th.messages, cfg);
        return {
            ...th,
            matchedFlowIds: cls.matchedFlowIds,
            primaryFlowId: cls.primaryFlowId,
            primaryFlowTitle: cls.primaryFlowTitle,
            primaryRouteTo: cls.primaryRouteTo,
            isOtherCategory: cls.isOtherCategory
        };
    });
    if (respectRoleFilter && isRuleChatStaff()) list = list.filter(th => canStaffViewThread(th));

    return list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.lastMsg?.createdAt || 0).getTime() - new Date(a.lastMsg?.createdAt || 0).getTime();
    });
}

export function getRuleChatUnreadCountForCurrentUser() {
    if (!state.currentUser) return 0;
    if (isRuleChatStaff()) return getRuleChatThreads(true).reduce((sum, th) => sum + th.unreadForStaff, 0);
    if (!canUseFeedbackBubble()) return 0;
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
    ruleChatState.selectedRuleId = '';
    ruleChatState.selectedTopicId = '';
    ruleChatState.manualAttachment = false;
    ruleChatState.dismissedContextKey = '';
    ruleChatState.lastContextKey = '';
    ruleChatState.isBotTyping = false;
    ruleChatState.adminActiveThreadId = null;
    ruleChatState.adminFlowFilter = 'all';
    ruleChatState.replyTo = { popup: null, admin: null };
    ruleChatState.editingMsg = { popup: null, admin: null };
    ruleChatState.pendingImage = { popup: '', admin: '' };
    ruleChatState.localBotNotices = [];
    autoReplyDraft = null;
    document.getElementById('rule-chat-widget')?.classList.add('hidden');
    document.getElementById('rule-chat-popup')?.classList.add('hidden');
}

export function getCurrentPageChatContext(forceRuleId = null) {
    if (state.currentView === 'rules') {
        const isSearching = Boolean((state.rulesSearchQuery || '').trim());
        const isCheatsheet = state.rulesDisplayMode === 'cheatsheet';
        const rid = forceRuleId || state.activeRuleId || '';
        if (!isSearching && !isCheatsheet && rid) {
            return { type: 'rule', id: rid, key: `rule:${rid}` };
        }
        return { type: 'none', id: '', key: `none:rules:${isCheatsheet ? 'cs' : 'search'}` };
    }
    if (['topic-detail', 'flashcard', 'matching', 'fill'].includes(state.currentView) && window.currentTopicId) {
        return { type: 'topic', id: window.currentTopicId, key: `topic:${window.currentTopicId}` };
    }
    // Các tab như Cộng đồng, Chủ đề của tôi, Hồ sơ, Trang tác giả... -> KHÔNG gợi ý đính kèm gì!
    return { type: 'none', id: '', key: `none:${state.currentView || 'home'}` };
}

export function syncRuleChatContextFromView(forceRuleId = null) {
    if (!canUseFeedbackBubble()) return;
    const ctx = getCurrentPageChatContext(forceRuleId);

    if (ctx.key !== ruleChatState.lastContextKey) {
        ruleChatState.lastContextKey = ctx.key;
        ruleChatState.manualAttachment = false;
        ruleChatState.dismissedContextKey = '';
    }

    if (ruleChatState.manualAttachment || ruleChatState.dismissedContextKey === ctx.key) {
        return;
    }

    if (ctx.type === 'rule') {
        ruleChatState.selectedRuleId = ctx.id;
        ruleChatState.selectedTopicId = '';
        if (ruleChatState.category === 'abuse') ruleChatState.category = 'suggestion';
    } else if (ctx.type === 'topic') {
        ruleChatState.selectedRuleId = '';
        ruleChatState.selectedTopicId = ctx.id;
    } else {
        ruleChatState.selectedRuleId = '';
        ruleChatState.selectedTopicId = '';
    }
}

export function updateRuleChatWidgetVisibility() {
    const widget = document.getElementById('rule-chat-widget');
    const popup = document.getElementById('rule-chat-popup');
    if (!widget) return;

    if (!state.currentUser || !canUseFeedbackBubble()) {
        ruleChatState.isOpen = false;
        widget.classList.add('hidden');
        popup?.classList.add('hidden');
        updateAdminFeedbackBadge();
        return;
    }

    widget.classList.remove('hidden');
    updateRuleChatSoundIcon();
    syncRuleChatContextFromView();

    updateRuleChatUnreadBadges();
    if (ruleChatState.isOpen) {
        populateRuleChatSelectOptions();
        updateRuleChatContextSummary();
        renderRuleChatPopup(false);
    }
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
    if (!canUseFeedbackBubble()) return;
    syncRuleChatContextFromView(ruleId || null);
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

    const r = ruleChatState.selectedRuleId ? state.appRules.find(x => x.id === ruleChatState.selectedRuleId) : null;
    const t = (!r && ruleChatState.selectedTopicId) ? state.appTopics.find(x => x.id === ruleChatState.selectedTopicId) : null;

    // Chỉ hiện thanh gợi ý đính kèm khi đang ở bài Quy tắc / Chủ đề cụ thể (hoặc đã chọn thủ công)
    const hasExplicitTarget = Boolean(r || t);
    bar.classList.toggle('hidden', !hasExplicitTarget);
    if (tagBtn) tagBtn.classList.toggle('is-active', ruleChatState.showContextBar || hasExplicitTarget);
    if (!hasExplicitTarget) {
        el.innerHTML = '';
        return;
    }

    const targetTxt = t
        ? `Đính kèm Chủ đề: ${t.title}`
        : `Đính kèm Bài ${r.num || ''} · ${r.category || r.title}`;
    const iconCls = t ? 'fa-folder-open text-emerald-600' : 'fa-book-bookmark text-[#0084ff]';

    el.innerHTML = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200/90 text-[11px] font-semibold text-slate-700 min-w-0 max-w-full">
            <i class="fa-solid ${iconCls} text-[10px] shrink-0"></i>
            <span class="truncate">${escapeHtml(targetTxt)}</span>
        </span>
    `;
}

window.clearRuleChatAttachmentTag = function() {
    const ctx = getCurrentPageChatContext();
    ruleChatState.dismissedContextKey = ctx.key;
    ruleChatState.manualAttachment = false;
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
    if (ruleChatState.selectedRuleId) {
        ruleChatState.selectedTopicId = '';
        ruleChatState.manualAttachment = true;
    } else {
        ruleChatState.manualAttachment = false;
        ruleChatState.dismissedContextKey = getCurrentPageChatContext().key;
    }
    updateRuleChatContextSummary();
};

window.onRuleChatSelectTopic = function(topicId) {
    ruleChatState.selectedTopicId = topicId || '';
    if (ruleChatState.selectedTopicId) {
        ruleChatState.selectedRuleId = '';
        ruleChatState.manualAttachment = true;
    } else {
        ruleChatState.manualAttachment = false;
        ruleChatState.dismissedContextKey = getCurrentPageChatContext().key;
    }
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
    if (!canUseFeedbackBubble()) return;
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
    if (!state.currentUser || !canUseFeedbackBubble()) return;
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
        syncRuleChatContextFromView();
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
                senderRole: flow.routeTo === 'moderation' ? 'moderation' : (flow.routeTo === 'accounts' ? 'accounts' : 'content'),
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
    if (!state.currentUser || !canUseFeedbackBubble()) return;
    const cfg = getRuleChatConfig();
    const flow = cfg.flows.find(f => f.id === flowId);
    if (!flow) return;

    const flowSpam = checkAntiSpamLimit('chat', `flow:${flow.id}`);
    if (!flowSpam.allowed) {
        if (typeof playSfx === 'function') playSfx('wrong');
        showRuleChatSpamBanner(flowSpam.reason, flowSpam.waitSec);
        showToast(`⏳ ${flowSpam.reason}`, 'error');
        return;
    }
    recordAntiSpamEvent('chat', `flow:${flow.id}`);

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
            senderRole: isAdminUser() ? 'admin' : 'cskh',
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
    if (!state.currentUser || !canUseFeedbackBubble()) return;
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
    if (cat === 'account' || fl?.routeTo === 'accounts') return { icon: 'fa-user-gear', bg: 'bg-sky-50 text-sky-600 border border-sky-200/70', danger: false };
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
    if (!state.currentUser || !canUseFeedbackBubble()) return;
    const st = RC_STICKERS.find(s => s.id === stickerId);
    if (!st) return;

    const stickerSpam = checkAntiSpamLimit('chat', `sticker:${st.id}`);
    if (!stickerSpam.allowed) {
        if (typeof playSfx === 'function') playSfx('wrong');
        showRuleChatSpamBanner(stickerSpam.reason, stickerSpam.waitSec);
        showToast(`⏳ ${stickerSpam.reason}`, 'error');
        return;
    }
    recordAntiSpamEvent('chat', `sticker:${st.id}`);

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

// ---------------- ZALO-STYLE REACTIONS & CONTEXT MENU FOR CHAT BUBBLE ----------------
let zlChatLongPressTimer = null;
let zlChatLongPressStart = { x: 0, y: 0 };
let zlChatLongPressFired = false;

window.closeZaloChatContextMenu = function() {
    const menu = document.getElementById('zl-chat-context-menu');
    if (menu) {
        menu.classList.add('hidden');
        menu.innerHTML = '';
    }
    document.querySelectorAll('.zl-msg-shell.is-pressing').forEach(el => el.classList.remove('is-pressing'));
};

if (typeof document !== 'undefined' && !window.__zlChatCtxGlobalBound) {
    window.__zlChatCtxGlobalBound = true;
    document.addEventListener('click', () => window.closeZaloChatContextMenu());
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') window.closeZaloChatContextMenu();
    });
    document.addEventListener('scroll', () => window.closeZaloChatContextMenu(), true);
}

window.toggleRuleChatReaction = async function(msgId, emoji) {
    if (!state.currentUser) return;
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg || msg.recalled) return;

    const uid = state.currentUser.id;
    const reactions = {};
    Object.entries(msg.reactions || {}).forEach(([k, arr]) => {
        if (Array.isArray(arr) && arr.length > 0) reactions[k] = [...arr];
    });

    const alreadyHadSame = Array.isArray(reactions[emoji]) && reactions[emoji].includes(uid);
    // Mỗi người thả 1 biểu cảm giống Zalo (bấm lại cùng icon để bỏ, bấm icon khác để đổi)
    Object.keys(reactions).forEach(k => {
        reactions[k] = reactions[k].filter(id => id !== uid);
        if (reactions[k].length === 0) delete reactions[k];
    });
    if (!alreadyHadSame) {
        reactions[emoji] = [...(reactions[emoji] || []), uid];
    }

    window.closeZaloChatContextMenu();
    await saveRuleChatMessageDoc({ ...msg, reactions });
    refreshRuleChatUI(false);
};

window.positionZaloHoverPicker = function(anchorEl) {
    if (!anchorEl) return;
    const picker = anchorEl.querySelector('.zl-hover-picker');
    if (!picker) return;
    const scroller = anchorEl.closest('#rc-body, #admin-rc-messages') || document.documentElement;
    const contRect = scroller.getBoundingClientRect();
    const anchRect = anchorEl.getBoundingClientRect();
    const pickerW = picker.offsetWidth || 206;
    const pad = 8;

    // Căn giữa phía trên nút Like rồi kẹp gọn trong khung chat để không bao giờ bị cắt mép
    let targetLeft = anchRect.left + (anchRect.width / 2) - (pickerW / 2);
    const minLeft = contRect.left + pad;
    const maxLeft = contRect.right - pickerW - pad;
    if (targetLeft < minLeft) targetLeft = minLeft;
    if (targetLeft > maxLeft) targetLeft = maxLeft;

    picker.style.right = 'auto';
    picker.style.left = `${Math.round(targetLeft - anchRect.left)}px`;
};

window.toggleZaloChatQuickLike = async function(e, msgId) {
    if (e) e.stopPropagation();
    if (!state.currentUser) return;
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg || msg.recalled) return;

    const uid = state.currentUser.id;
    const curReactions = msg.reactions || {};
    const myExisting = Object.entries(curReactions).find(([, arr]) => Array.isArray(arr) && arr.includes(uid))?.[0] || '';
    if (myExisting) {
        // Nếu đã thả cảm xúc bất kỳ -> bấm nút góc để bỏ cảm xúc đó
        return window.toggleRuleChatReaction(msgId, myExisting);
    }
    // Chưa thả -> bấm nhanh nút góc sẽ thả Like 👍
    return window.toggleRuleChatReaction(msgId, '👍');
};

window.recallRuleChatMessage = function(msgId) {
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg || !state.currentUser || msg.recalled) return;
    if (msg.senderId !== state.currentUser.id) return;

    window.closeZaloChatContextMenu();
    openConfirmModal(
        'Thu hồi tin nhắn?',
        'Tin nhắn này sẽ được thu hồi với cả hai phía và hiển thị là "Tin nhắn đã được thu hồi".',
        async () => {
            await saveRuleChatMessageDoc({
                ...msg,
                recalled: true,
                recalledAt: new Date().toISOString(),
                text: '',
                imageUrl: '',
                sticker: null,
                reactions: {}
            });
            refreshRuleChatUI(false);
            showToast('Đã thu hồi tin nhắn.', 'info');
        }
    );
};

window.openZaloChatContextMenu = function(e, msgId, surface = 'popup') {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    const msg = state.appRuleChats.find(m => m.id === msgId);
    if (!msg || !state.currentUser) return;

    const menu = document.getElementById('zl-chat-context-menu');
    if (!menu) return;

    const isRecalled = Boolean(msg.recalled);
    const isOwn = msg.senderId === state.currentUser.id;
    const canEdit = Boolean(isOwn && msg.text && !msg.isAutoBot && !msg.sticker && !isRecalled);
    const canRecall = Boolean(isOwn && !msg.isAutoBot && !isRecalled);
    const canDel = Boolean(isOwn || isRuleChatStaff());
    const meta = getThreadMeta(msg.threadUserId);
    const isPinnedMsg = meta.pinnedMessageId === msg.id;

    const myPicked = Object.entries(msg.reactions || {}).find(([, arr]) => Array.isArray(arr) && arr.includes(state.currentUser.id))?.[0] || '';

    const parts = [];
    if (!isRecalled) {
        parts.push(`
            <div class="flex items-center justify-between gap-1 px-1.5 py-1.5 mb-1 border-b border-slate-100">
                ${RC_QUICK_REACTIONS.map(em => `
                    <button type="button" onclick="toggleRuleChatReaction('${escapeJs(msg.id)}', '${em}')"
                        class="zl-ctx-emoji-btn ${myPicked === em ? 'is-picked' : ''}" title="Thả ${em}">${em}</button>
                `).join('')}
            </div>
        `);
        parts.push(`
            <button type="button" onclick="closeZaloChatContextMenu(); setRuleChatReplyTo('${escapeJs(msg.id)}', '${surface}')" class="zl-ctx-item">
                <i class="fa-solid fa-reply text-[#0068ff] w-4 text-center"></i>
                <span>Trả lời</span>
            </button>
        `);
        if (msg.text) {
            parts.push(`
                <button type="button" onclick="closeZaloChatContextMenu(); copyRuleChatMessage('${escapeJs(msg.id)}')" class="zl-ctx-item">
                    <i class="fa-regular fa-copy text-slate-600 w-4 text-center"></i>
                    <span>Sao chép</span>
                </button>
            `);
        }
        parts.push(`
            <button type="button" onclick="closeZaloChatContextMenu(); togglePinRuleChatMessage('${escapeJs(msg.id)}')" class="zl-ctx-item">
                <i class="fa-solid fa-thumbtack ${isPinnedMsg ? 'text-amber-500' : 'text-slate-500'} w-4 text-center"></i>
                <span>${isPinnedMsg ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'}</span>
            </button>
        `);
        if (canEdit) {
            parts.push(`
                <button type="button" onclick="closeZaloChatContextMenu(); startEditRuleChatMessage('${escapeJs(msg.id)}', '${surface}')" class="zl-ctx-item">
                    <i class="fa-solid fa-pen text-amber-600 w-4 text-center"></i>
                    <span>Chỉnh sửa</span>
                </button>
            `);
        }
        if (canRecall) {
            parts.push(`
                <button type="button" onclick="recallRuleChatMessage('${escapeJs(msg.id)}')" class="zl-ctx-item">
                    <i class="fa-solid fa-rotate-left text-rose-500 w-4 text-center"></i>
                    <span>Thu hồi</span>
                </button>
            `);
        }
    }
    if (canDel) {
        parts.push(`
            <button type="button" onclick="closeZaloChatContextMenu(); confirmDeleteRuleChatMessage('${escapeJs(msg.id)}')" class="zl-ctx-item is-danger">
                <i class="fa-regular fa-trash-can w-4 text-center"></i>
                <span>Xóa tin nhắn</span>
            </button>
        `);
    }

    if (parts.length === 0) return;

    menu.innerHTML = parts.join('');
    menu.classList.remove('hidden');

    const rawX = e.clientX ?? e.touches?.[0]?.clientX ?? e.changedTouches?.[0]?.clientX ?? (window.innerWidth / 2);
    const rawY = e.clientY ?? e.touches?.[0]?.clientY ?? e.changedTouches?.[0]?.clientY ?? (window.innerHeight / 2);

    const rect = menu.getBoundingClientRect();
    const mw = Math.max(225, rect.width || 225);
    const mh = Math.max(120, rect.height || 240);
    const left = Math.max(10, Math.min(window.innerWidth - mw - 10, rawX));
    const top = Math.max(10, Math.min(window.innerHeight - mh - 10, rawY));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
};

window.onZaloChatTouchStart = function(e, msgId, surface = 'popup') {
    if (e.target.closest('button')) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    zlChatLongPressFired = false;
    zlChatLongPressStart = { x: touch.clientX, y: touch.clientY };
    clearTimeout(zlChatLongPressTimer);
    const el = e.currentTarget;
    el.classList.add('is-pressing');
    zlChatLongPressTimer = setTimeout(() => {
        zlChatLongPressFired = true;
        el.classList.remove('is-pressing');
        if (navigator.vibrate) {
            try { navigator.vibrate(22); } catch (err) {}
        }
        window.openZaloChatContextMenu({
            preventDefault: () => {},
            stopPropagation: () => {},
            clientX: zlChatLongPressStart.x,
            clientY: zlChatLongPressStart.y
        }, msgId, surface);
    }, 450);
};

window.onZaloChatTouchMove = function(e) {
    if (!zlChatLongPressTimer) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    if (Math.hypot(touch.clientX - zlChatLongPressStart.x, touch.clientY - zlChatLongPressStart.y) > 10) {
        clearTimeout(zlChatLongPressTimer);
        zlChatLongPressTimer = null;
        e.currentTarget?.classList.remove('is-pressing');
    }
};

window.onZaloChatTouchEnd = function(e) {
    clearTimeout(zlChatLongPressTimer);
    zlChatLongPressTimer = null;
    e.currentTarget?.classList.remove('is-pressing');
    if (zlChatLongPressFired) {
        e.preventDefault();
        setTimeout(() => { zlChatLongPressFired = false; }, 80);
    }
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
                    : (m.senderRole === 'cskh'
                        ? '<span class="px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[9px] font-bold">CSKH</span>'
                        : (m.senderRole === 'content'
                        ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold">Nội dung</span>'
                        : (m.senderRole === 'moderation'
                            ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[9px] font-bold">Kiểm duyệt</span>'
                            : (m.senderRole === 'accounts'
                                ? '<span class="px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 text-[9px] font-bold">QL tài khoản</span>'
                                : ''))))));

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

        const isRecalled = Boolean(m.recalled);
        const reactionsEntries = isRecalled
            ? []
            : Object.entries(m.reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
        const totalReactCount = reactionsEntries.reduce((sum, [, arr]) => sum + arr.length, 0);
        const myPickedReact = (!isRecalled && state.currentUser)
            ? (reactionsEntries.find(([, arr]) => arr.includes(state.currentUser.id))?.[0] || '')
            : '';

        // Thanh biểu cảm & nút Like góc dưới phải giống Zalo
        const zaloFooterHtml = !isRecalled ? `
            <div class="zl-corner-dock ${isMine ? 'is-mine' : 'is-other'}">
                ${totalReactCount > 0 ? `
                    <button type="button" onclick="toggleZaloChatQuickLike(event, '${escapeJs(m.id)}')"
                        class="zl-react-count-pill ${myPickedReact ? 'is-mine' : ''}" title="Bấm để bỏ / thả biểu cảm">
                        <span class="inline-flex items-center -space-x-0.5">${reactionsEntries.slice(0, 3).map(([em]) => `<span>${em}</span>`).join('')}</span>
                        <span>${totalReactCount}</span>
                    </button>
                ` : ''}
                <div class="zl-like-anchor" onmouseenter="positionZaloHoverPicker(this)">
                    <div class="zl-hover-picker ${isMine ? 'is-mine' : 'is-other'}" onclick="event.stopPropagation()">
                        ${RC_QUICK_REACTIONS.map(em => `
                            <button type="button" onclick="toggleRuleChatReaction('${escapeJs(m.id)}', '${em}')"
                                class="zl-hover-emoji ${myPickedReact === em ? 'is-picked' : ''}" title="Thả ${em}">${em}</button>
                        `).join('')}
                    </div>
                    <button type="button" onclick="toggleZaloChatQuickLike(event, '${escapeJs(m.id)}')"
                        class="zl-like-btn ${myPickedReact ? 'is-active' : ''}" title="Bấm để Thích · Rê chuột để chọn icon">
                        ${myPickedReact && myPickedReact !== '👍'
                            ? `<span class="text-[12px] leading-none">${myPickedReact}</span>`
                            : `<i class="fa-${myPickedReact === '👍' ? 'solid' : 'regular'} fa-thumbs-up text-[11px]"></i>`}
                    </button>
                </div>
            </div>
        ` : '';

        const isOnlyThumb = !isRecalled && m.text === '👍' && !m.imageUrl && !m.ruleId && !m.topicId && !m.replyTo && !m.sticker;
        const editedSpan = m.editedAt ? '<span class="text-[9.5px] opacity-75 italic ml-1">(đã sửa)</span>' : '';

        const bubbleInner = isRecalled
            ? `<div class="zl-recalled-bubble px-3.5 py-2 text-xs italic text-slate-400">Tin nhắn đã được thu hồi</div>`
            : (m.sticker
                ? `<div class="rc-sticker-card pb-4"><span class="text-4xl leading-none">${m.sticker.emoji}</span><span class="text-[11px] font-bold text-slate-600">${escapeHtml(m.sticker.label)}</span></div>`
                : (isOnlyThumb
                    ? `<div class="px-2 pt-0.5 pb-3 text-3xl leading-none select-none">👍</div>`
                    : `<div class="${isMine ? 'msg-bubble-me' : 'msg-bubble-other'} px-3.5 pt-2.5 pb-3.5 text-[13.5px] leading-relaxed break-words">
                        ${ruleBadgeHtml}${topicBadgeHtml}${replyQuoteHtml}
                        ${m.text ? `<div class="whitespace-pre-line">${formatChatRichTextHtml(m.text, searchQuery)}${editedSpan}</div>` : ''}
                        ${imageHtml}${inlineHelperHtml}
                    </div>`));

        const shellEvents = `oncontextmenu="openZaloChatContextMenu(event, '${escapeJs(m.id)}', '${surface}')" ontouchstart="onZaloChatTouchStart(event, '${escapeJs(m.id)}', '${surface}')" ontouchmove="onZaloChatTouchMove(event)" ontouchend="onZaloChatTouchEnd(event)" ontouchcancel="onZaloChatTouchEnd(event)"`;

        const contentInner = `
            <div class="zl-msg-shell ${isRecalled ? 'is-recalled' : ''}" ${shellEvents}>
                ${bubbleInner}
                ${zaloFooterHtml}
            </div>
        `;

        if (isMine) {
            htmlParts.push(`
                <div id="rc-msg-${surface}-${escapeHtml(m.id)}" class="rc-msg-row flex justify-end transition-colors ${isRecalled ? '' : 'mb-2'}">
                    <div class="rc-bubble-wrap flex flex-col items-end">
                        ${isStaffViewer ? `<div class="text-[10.5px] font-semibold text-slate-500 mb-1 px-1 flex items-center gap-1.5">${escapeHtml(senderName)} ${roleTag}</div>` : ''}
                        ${contentInner}
                        ${idx === lastMsgIndex ? `
                            <div class="text-[10.5px] text-slate-400 mt-2.5 px-1 flex items-center gap-1">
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
                <div id="rc-msg-${surface}-${escapeHtml(m.id)}" class="rc-msg-row flex items-end gap-2 transition-colors ${isRecalled ? '' : 'mb-2'}">
                    <div class="w-7 h-7 rounded-full ${m.isStaff ? 'msg-avatar-grad text-white' : 'bg-blue-100 text-[#0084ff]'} text-[11px] font-extrabold flex items-center justify-center overflow-hidden shrink-0 mb-1">
                        ${(maskAsCskh || m.isAutoBot)
                            ? '<i class="fa-solid fa-headset text-xs"></i>'
                            : (senderAvatar ? `<img src="${escapeHtml(senderAvatar)}" alt="Avatar" class="w-full h-full object-cover">` : escapeHtml(senderName.charAt(0).toUpperCase()))}
                    </div>
                    <div class="rc-bubble-wrap flex flex-col items-start">
                        <div class="text-[10.5px] font-bold text-slate-500 mb-1 px-1 flex items-center gap-1.5">
                            <span>${escapeHtml(senderName)}</span>${roleTag}
                        </div>
                        ${contentInner}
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
    if (!state.currentUser || !canUseFeedbackBubble()) return;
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
    if (!state.currentUser || !canUseFeedbackBubble()) return;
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

    // Chặn spam cho bong bóng chat CSKH
    const chatSpam = checkAntiSpamLimit('chat', imageUrl && !text ? '' : text);
    if (!chatSpam.allowed) {
        if (typeof playSfx === 'function') playSfx('wrong');
        showRuleChatSpamBanner(chatSpam.reason, chatSpam.waitSec);
        showToast(`⏳ ${chatSpam.reason}`, 'error');
        return;
    }
    recordAntiSpamEvent('chat', imageUrl && !text ? '' : text);

    let ruleId = '', ruleTitle = '', topicId = '', topicTitle = '';
    const category = ruleChatState.category || 'suggestion';
    const routeTo = category === 'abuse' ? 'moderation' : 'content';

    if (ruleChatState.selectedRuleId) {
        ruleId = ruleChatState.selectedRuleId;
        const r = state.appRules.find(x => x.id === ruleId);
        ruleTitle = r ? `Bài ${r.num || ''} · ${r.title}` : '';
    } else if (ruleChatState.selectedTopicId) {
        topicId = ruleChatState.selectedTopicId;
        const t = state.appTopics.find(x => x.id === topicId);
        topicTitle = t ? `${t.title}${t.shareCode ? ' (' + t.shareCode + ')' : ''}` : '';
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
    if (!state.currentUser || !canUseFeedbackBubble() || !threadUserId) return;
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
    if (canUseFeedbackBubble() && ruleChatState.isOpen && state.currentUser) {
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
    const isSuper = isAdminUser();
    const canFb = isSuper || hasPerm('cskh');

    const topicOpen = canFb ? state.appFeedbacks.filter(fb => fb.targetType === 'topic' && fb.status !== 'resolved').length : 0;
    const ruleUnread = canFb ? getRuleChatThreads(true).reduce((sum, th) => sum + th.unreadForStaff, 0) : 0;
    const fbPending = topicOpen + ruleUnread;
    const lockReqPending = isSuper ? (state.appLockRequests || []).filter(r => r.status === 'pending').length : 0;
    const navTotal = fbPending + lockReqPending;

    const fbBadgeEl = document.getElementById('admin-fb-pending-badge');
    if (fbBadgeEl) {
        fbBadgeEl.textContent = fbPending > 99 ? '99+' : fbPending;
        fbBadgeEl.classList.toggle('hidden', fbPending === 0);
    }
    const usersBadgeEl = document.getElementById('admin-users-pending-badge');
    if (usersBadgeEl) {
        usersBadgeEl.textContent = lockReqPending > 99 ? '99+' : lockReqPending;
        usersBadgeEl.classList.toggle('hidden', lockReqPending === 0);
    }

    const navTxt = navTotal > 99 ? '99+' : navTotal;
    ['nav-admin-badge', 'mnav-admin-badge'].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.textContent = navTxt; el.classList.toggle('hidden', navTotal === 0); }
    });

    const topicBadge = document.getElementById('admin-fb-topic-badge');
    if (topicBadge) { topicBadge.textContent = topicOpen; topicBadge.classList.toggle('hidden', topicOpen === 0); }
    const rcBadge = document.getElementById('admin-fb-rulechat-badge');
    if (rcBadge) { rcBadge.textContent = ruleUnread; rcBadge.classList.toggle('hidden', ruleUnread === 0); }
}

window.switchAdminFeedbackSubtab = function(subtab) {
    const canTopic = isAdminUser() || hasPerm('cskh');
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

window.setAdminFbTopicFilter = function(filterKey) {
    adminFbViewState.topicFilter = filterKey || 'all';
    document.querySelectorAll('#admin-fb-topic-filter-pills .afbt-pill').forEach(btn => {
        const act = btn.dataset.afbtf === adminFbViewState.topicFilter;
        btn.className = act
            ? 'afbt-pill px-2.5 py-1 rounded-lg text-[11px] font-bold bg-brand-600 text-white whitespace-nowrap'
            : 'afbt-pill px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap';
    });
    renderAdminFeedbacks();
};

window.selectAdminFbTopic = function(topicId) {
    adminFbViewState.selectedTopicId = topicId;
    renderAdminFeedbacks();
};

window.markAllTopicFeedbacksResolved = async function(topicId) {
    if (!topicId) return;
    const targets = state.appFeedbacks.filter(fb => fb.targetType === 'topic' && fb.targetId === topicId && fb.status !== 'resolved' && canManageFeedback(fb));
    if (targets.length === 0) return;
    for (const fb of targets) {
        await saveFeedbackDoc({ ...fb, status: 'resolved' });
    }
    showToast(`Đã đánh dấu xử lý xong ${targets.length} đánh giá của chủ đề này!`, 'success');
    refreshFeedbackViews();
};

export function buildAdminFeedbackTopicGroups() {
    const map = new Map();
    state.appFeedbacks.forEach(fb => {
        if (!fb || fb.targetType !== 'topic') return;
        const tid = fb.targetId || 'unknown';
        let grp = map.get(tid);
        if (!grp) {
            const liveTopic = state.appTopics.find(t => t.id === tid);
            grp = {
                topicId: tid,
                title: liveTopic?.title || fb.targetTitle || 'Chủ đề đã xóa',
                shareCode: liveTopic?.shareCode || '',
                ownerName: liveTopic?.ownerName || '',
                exists: Boolean(liveTopic),
                reviews: [],
                openCount: 0,
                commentCount: 0,
                ratingSum: 0,
                lowCount: 0,
                latestAt: ''
            };
            map.set(tid, grp);
        }
        grp.reviews.push(fb);
        const r = Number(fb.rating) || 5;
        grp.ratingSum += r;
        if (r <= 3) grp.lowCount++;
        if (fb.status !== 'resolved') grp.openCount++;
        grp.commentCount += Array.isArray(fb.comments) ? fb.comments.length : 0;
        if (!grp.latestAt || new Date(fb.createdAt || 0) > new Date(grp.latestAt || 0)) {
            grp.latestAt = fb.createdAt || '';
        }
    });

    return Array.from(map.values()).map(g => ({
        ...g,
        avgRating: g.reviews.length > 0 ? (g.ratingSum / g.reviews.length) : 0
    })).sort((a, b) => {
        if ((b.openCount > 0) !== (a.openCount > 0)) return b.openCount > 0 ? 1 : -1;
        return new Date(b.latestAt || 0) - new Date(a.latestAt || 0);
    });
}

window.renderAdminFeedbacks = function() {
    updateAdminFeedbackBadge();
    const canTopic = isAdminUser() || hasPerm('cskh');
    const canRule = isRuleChatStaff();

    if (state.currentAdminFbSubtab === 'topic' && !canTopic && canRule) state.currentAdminFbSubtab = 'rulechat';
    else if (state.currentAdminFbSubtab === 'rulechat' && !canRule && canTopic) state.currentAdminFbSubtab = 'topic';
    switchAdminFeedbackSubtab(state.currentAdminFbSubtab);

    if (canTopic) {
        renderAdminBannedKeywordsUI();

        const allTopicFbs = state.appFeedbacks.filter(fb => fb.targetType === 'topic');
        const allGroups = buildAdminFeedbackTopicGroups();

        // 1. Stats Bar
        const statsBar = document.getElementById('admin-fb-stats-bar');
        if (statsBar) {
            const openCnt = allTopicFbs.filter(fb => fb.status !== 'resolved').length;
            const totalComments = allTopicFbs.reduce((s, f) => s + (Array.isArray(f.comments) ? f.comments.length : 0), 0);
            const avgAll = allTopicFbs.length > 0
                ? (allTopicFbs.reduce((s, f) => s + (Number(f.rating) || 5), 0) / allTopicFbs.length).toFixed(1)
                : '—';
            statsBar.innerHTML = `
                <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-folder-open"></i></div>
                    <div><div class="text-[10px] font-bold text-slate-400 uppercase">Chủ đề có góp ý</div><div class="text-lg font-black text-slate-900">${allGroups.length}</div></div>
                </div>
                <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><i class="fa-regular fa-comments"></i></div>
                    <div><div class="text-[10px] font-bold text-slate-400 uppercase">Đánh giá · Bình luận</div><div class="text-lg font-black text-slate-900">${allTopicFbs.length}<span class="text-xs font-bold text-slate-400 ml-1">· ${totalComments} BL</span></div></div>
                </div>
                <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-hourglass-half"></i></div>
                    <div><div class="text-[10px] font-bold text-slate-400 uppercase">Chờ xử lý</div><div class="text-lg font-black text-amber-600">${openCnt}</div></div>
                </div>
                <div class="p-3 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0"><i class="fa-solid fa-star text-amber-400"></i></div>
                    <div><div class="text-[10px] font-bold text-slate-400 uppercase">Điểm TB</div><div class="text-lg font-black text-slate-900">${avgAll}${allTopicFbs.length ? '<span class="text-xs font-bold text-slate-400">/5</span>' : ''}</div></div>
                </div>
            `;
        }

        // 2. Left Column: Topics list
        const topicKw = (document.getElementById('admin-fb-topic-search')?.value || '').trim().toLowerCase();
        const filteredGroups = allGroups.filter(g => {
            if (adminFbViewState.topicFilter === 'open' && g.openCount === 0) return false;
            if (adminFbViewState.topicFilter === 'low' && g.lowCount === 0) return false;
            if (topicKw) {
                const hay = `${g.title} ${g.shareCode} ${g.ownerName}`.toLowerCase();
                if (!hay.includes(topicKw)) return false;
            }
            return true;
        });

        const topicsCountEl = document.getElementById('admin-fb-topics-count');
        if (topicsCountEl) topicsCountEl.textContent = filteredGroups.length;

        if (filteredGroups.length > 0 && (!adminFbViewState.selectedTopicId || !filteredGroups.some(g => g.topicId === adminFbViewState.selectedTopicId))) {
            adminFbViewState.selectedTopicId = filteredGroups[0].topicId;
        } else if (filteredGroups.length === 0) {
            adminFbViewState.selectedTopicId = null;
        }

        const topicsListEl = document.getElementById('admin-fb-topics-list');
        if (topicsListEl) {
            topicsListEl.innerHTML = filteredGroups.length === 0
                ? `<div class="p-8 text-center text-xs text-slate-400">${allGroups.length === 0 ? 'Chưa có chủ đề nào nhận được đánh giá.' : 'Không tìm thấy chủ đề phù hợp.'}</div>`
                : filteredGroups.map(g => {
                    const isAct = g.topicId === adminFbViewState.selectedTopicId;
                    const avgStr = g.avgRating.toFixed(1);
                    const avgBadgeCls = g.avgRating >= 4
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                        : (g.avgRating >= 3 ? 'bg-amber-50 text-amber-700 border-amber-200/80' : 'bg-rose-50 text-rose-700 border-rose-200/80');
                    return `
                        <button type="button" onclick="selectAdminFbTopic('${escapeJs(g.topicId)}')"
                            class="w-full p-3.5 text-left transition-colors flex flex-col gap-1.5 ${isAct ? 'bg-blue-50/90 border-l-4 border-brand-600' : 'hover:bg-white'}">
                            <div class="flex items-start justify-between gap-2">
                                <span class="text-xs sm:text-sm font-extrabold text-slate-900 line-clamp-1">${escapeHtml(g.title)}</span>
                                ${g.openCount > 0 ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shrink-0">${g.openCount} mới</span>` : ''}
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span class="px-1.5 py-0.5 rounded-md border font-bold ${avgBadgeCls}"><i class="fa-solid fa-star text-amber-400 text-[9px] mr-0.5"></i>${avgStr}</span>
                                <span class="text-slate-500 font-semibold">${g.reviews.length} đánh giá</span>
                                ${g.commentCount > 0 ? `<span class="text-slate-400">· ${g.commentCount} BL</span>` : ''}
                                ${g.shareCode ? `<span class="font-mono text-[10px] text-slate-400 ml-auto">${escapeHtml(g.shareCode)}</span>` : ''}
                            </div>
                        </button>
                    `;
                }).join('');
        }

        // 3. Right Column: Selected Topic Header + Filtered Reviews
        const selectedHeaderEl = document.getElementById('admin-fb-selected-header');
        const listEl = document.getElementById('admin-feedbacks-list');
        const activeGroup = filteredGroups.find(g => g.topicId === adminFbViewState.selectedTopicId) || null;

        if (!activeGroup) {
            if (selectedHeaderEl) {
                selectedHeaderEl.innerHTML = `<div class="text-xs text-slate-400 font-medium">Chưa có chủ đề nào được chọn.</div>`;
            }
            if (listEl) {
                listEl.innerHTML = `
                    <div class="py-12 text-center text-slate-400">
                        <i class="fa-regular fa-star text-3xl mb-2 opacity-40"></i>
                        <p class="text-sm font-semibold">Chưa có đánh giá chủ đề nào hiển thị.</p>
                    </div>
                `;
            }
        } else {
            if (selectedHeaderEl) {
                selectedHeaderEl.innerHTML = `
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <h4 class="text-sm sm:text-base font-extrabold text-slate-900 truncate">${escapeHtml(activeGroup.title)}</h4>
                            <span class="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-700 text-[11px] font-extrabold">
                                <i class="fa-solid fa-star text-amber-400 mr-0.5"></i>${activeGroup.avgRating.toFixed(1)}/5
                            </span>
                        </div>
                        <div class="text-[11px] text-slate-500 mt-0.5">
                            ${activeGroup.ownerName ? `Tác giả: <b>${escapeHtml(activeGroup.ownerName)}</b> · ` : ''}${activeGroup.reviews.length} đánh giá · ${activeGroup.commentCount} bình luận
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                        ${activeGroup.openCount > 0 ? `
                            <button type="button" onclick="markAllTopicFeedbacksResolved('${escapeJs(activeGroup.topicId)}')"
                                class="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-bold transition-colors">
                                <i class="fa-solid fa-check-double mr-1"></i>Xử lý hết (${activeGroup.openCount})
                            </button>
                        ` : ''}
                        ${activeGroup.exists ? `
                            <button type="button" onclick="openTopicDetail('${escapeJs(activeGroup.topicId)}')"
                                class="px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200/80 text-xs font-bold transition-colors">
                                Mở chủ đề <i class="fa-solid fa-arrow-up-right-from-square text-[10px] ml-1"></i>
                            </button>
                        ` : ''}
                    </div>
                `;
            }

            if (listEl) {
                const statusFilter = document.getElementById('admin-fb-status-filter')?.value || 'all';
                const starFilterVal = document.getElementById('admin-fb-cat-filter')?.value || 'all';
                const kw = (document.getElementById('admin-fb-search')?.value || '').trim().toLowerCase();

                const items = activeGroup.reviews.filter(fb => {
                    if (statusFilter === 'open' && fb.status === 'resolved') return false;
                    if (statusFilter === 'resolved' && fb.status !== 'resolved') return false;
                    if (starFilterVal !== 'all' && String(Number(fb.rating) || 5) !== starFilterVal) return false;
                    if (kw) {
                        const cmtsTxt = (fb.comments || []).map(c => `${c.text || ''} ${c.displayName || ''}`).join(' ');
                        const hay = `${fb.content || ''} ${fb.displayName || ''} ${(fb.tags || []).join(' ')} ${fb.wordRef?.en || ''} ${fb.wordRef?.vi || ''} ${cmtsTxt}`.toLowerCase();
                        if (!hay.includes(kw)) return false;
                    }
                    return true;
                });

                items.sort((a, b) => {
                    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
                    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
                });

                listEl.innerHTML = items.length === 0
                    ? `<div class="p-10 text-center text-sm text-slate-400">Không có đánh giá nào trong chủ đề này khớp với bộ lọc hiện tại.</div>`
                    : items.map(fb => renderFeedbackItemHtml(fb, false)).join('');
            }
        }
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
    const otherRouteEl = document.getElementById('ar-other-route-to');
    if (onMsgEl) onMsgEl.checked = autoReplyDraft.autoReplyOnMessage !== false;
    if (coolEl) coolEl.value = autoReplyDraft.autoReplyCooldown || 'day';
    if (otherRouteEl) otherRouteEl.value = VALID_ROUTE_KEYS.includes(autoReplyDraft.otherRouteTo) ? autoReplyDraft.otherRouteTo : 'both';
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
                const presetType = fl.category === 'account' ? 'account' : (fl.category === 'abuse' ? 'abuse' : (fl.category === 'bug' ? 'rule_bug' : (fl.category === 'question' ? 'question' : 'general')));
                const routeKey = normalizeFlowRouteTo(fl);
                const routeMeta = RC_ROUTE_META[routeKey] || RC_ROUTE_META.content;
                const hasImg = Boolean(fl.autoBotImageUrl && fl.autoBotImageUrl.startsWith('data:image/'));
                const bubbleCount = Math.max(1, splitAutoReplyScriptParts(fl.autoBotReply || '').length);
                return `
                    <div class="p-4 rounded-2xl bg-slate-50/85 border border-slate-200/85 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="w-6 h-6 rounded-lg bg-[#0084ff] text-white text-[11px] font-extrabold flex items-center justify-center">${idx + 1}</span>
                                <label class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                                    <input type="checkbox" ${fl.enabled !== false ? 'checked' : ''} onchange="updateAutoReplyFlowField(${idx}, 'enabled', this.checked)" class="accent-[#0084ff]">
                                    <span>Hiển thị</span>
                                </label>
                                <span class="px-2 py-0.5 rounded-full border text-[10px] font-extrabold inline-flex items-center gap-1 ${routeMeta.cls}">
                                    <i class="fa-solid ${routeMeta.icon} text-[9px]"></i> ${routeMeta.label}
                                </span>
                                <span class="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-500">${bubbleCount} tin nhắn</span>
                            </div>
                            <div class="flex flex-wrap items-center gap-1">
                                <select onchange="updateAutoReplyFlowPreset(${idx}, this.value)" class="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 outline-none" title="Kiểu gợi ý & tự động đính kèm">
                                    <option value="rule_bug" ${presetType === 'rule_bug' ? 'selected' : ''}>Phát hiện lỗi (gắn Quy tắc)</option>
                                    <option value="abuse" ${presetType === 'abuse' ? 'selected' : ''}>Báo vi phạm (gắn Chủ đề)</option>
                                    <option value="account" ${presetType === 'account' ? 'selected' : ''}>Hỗ trợ Tài khoản / Đăng nhập</option>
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

                        <div class="p-2.5 rounded-xl bg-white border border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                            <span class="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                                <i class="fa-solid fa-user-shield text-[#0084ff]"></i>
                                <span>Phân quyền hiển thị trong Hộp thư Hỗ trợ:</span>
                            </span>
                            <div class="flex flex-wrap items-center gap-1">
                                ${[
                                    ['content', 'Nội dung', 'fa-book-open', 'bg-emerald-600 text-white border-emerald-600', 'hover:bg-emerald-50 text-emerald-700 border-emerald-200'],
                                    ['moderation', 'Kiểm duyệt', 'fa-gavel', 'bg-amber-600 text-white border-amber-600', 'hover:bg-amber-50 text-amber-700 border-amber-200'],
                                    ['accounts', 'QL tài khoản', 'fa-user-gear', 'bg-sky-600 text-white border-sky-600', 'hover:bg-sky-50 text-sky-700 border-sky-200'],
                                    ['both', 'ND & KD', 'fa-users', 'bg-[#0084ff] text-white border-[#0084ff]', 'hover:bg-blue-50 text-[#0084ff] border-blue-200'],
                                    ['all', 'Cả 3 nhóm', 'fa-layer-group', 'bg-indigo-600 text-white border-indigo-600', 'hover:bg-indigo-50 text-indigo-700 border-indigo-200']
                                ].map(([rk, rlbl, rico, actCls, inactCls]) => `
                                    <button type="button" onclick="updateAutoReplyFlowRoute(${idx}, '${rk}')"
                                        class="px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all inline-flex items-center gap-1 ${routeKey === rk ? actCls : 'bg-white ' + inactCls}">
                                        <i class="fa-solid ${rico} text-[9.5px]"></i> ${rlbl}
                                    </button>
                                `).join('')}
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
    autoReplyDraft.otherRouteTo = document.getElementById('ar-other-route-to')?.value || 'both';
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

window.updateAutoReplyFlowRoute = function(idx, routeTo) {
    const fl = autoReplyDraft?.flows?.[idx];
    if (!fl) return;
    fl.routeTo = VALID_ROUTE_KEYS.includes(routeTo) ? routeTo : 'content';
    renderAdminAutoReplyEditor(false);
};

window.updateAutoReplyFlowPreset = function(idx, presetType) {
    const fl = autoReplyDraft?.flows?.[idx];
    if (!fl) return;
    if (presetType === 'rule_bug') { fl.category = 'bug'; fl.routeTo = 'content'; fl.attachMode = 'rule'; }
    else if (presetType === 'abuse') { fl.category = 'abuse'; fl.routeTo = 'moderation'; fl.attachMode = 'topic'; }
    else if (presetType === 'account') { fl.category = 'account'; fl.routeTo = 'accounts'; fl.attachMode = 'none'; }
    else if (presetType === 'question') { fl.category = 'question'; fl.routeTo = 'content'; fl.attachMode = 'rule'; }
    else { fl.category = 'suggestion'; fl.routeTo = 'content'; fl.attachMode = 'none'; }
    renderAdminAutoReplyEditor(false);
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
            routeTo: normalizeFlowRouteTo(f),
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
        otherRouteTo: VALID_ROUTE_KEYS.includes(autoReplyDraft.otherRouteTo) ? autoReplyDraft.otherRouteTo : 'both',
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
window.setAdminRuleChatFlowFilter = function(flowFilterKey) {
    ruleChatState.adminFlowFilter = flowFilterKey || 'all';
    renderAdminRuleChatPanel(false);
};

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
    const catFlows = getInboxCategoryFlows(cfg);
    const canSeeOther = canStaffViewOtherCategory(cfg);
    const isSuper = isAdminUser();
    const canCskh = hasPerm('cskh');
    const showGroupBadges = isSuper;

    // Cập nhật nhãn quyền đang xem Hộp thư (Chỉ Admin và CSKH)
    const roleScopeEl = document.getElementById('admin-rc-role-scope-label');
    if (roleScopeEl) {
        if (isSuper) {
            roleScopeEl.textContent = 'Admin (Toàn quyền)';
            roleScopeEl.className = 'px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10.5px] font-bold';
        } else {
            roleScopeEl.textContent = 'CSKH';
            roleScopeEl.className = 'px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200/80 text-[10.5px] font-bold';
        }
    }

    const abuseFilterBtn = document.querySelector('#admin-rc-filter-pills [data-arcf="abuse"]');
    if (abuseFilterBtn) {
        const allowAbuseFilter = isSuper || canCskh;
        abuseFilterBtn.classList.toggle('hidden', !allowAbuseFilter);
        if (!allowAbuseFilter && ruleChatState.adminFilter === 'abuse') {
            ruleChatState.adminFilter = 'all';
        }
    }

    // Đảm bảo bộ lọc danh mục hiện tại vẫn hợp lệ theo quyền của tài khoản
    const validCatKeys = new Set(['all', ...catFlows.map(f => `flow:${f.id}`)]);
    if (canSeeOther) validCatKeys.add('other');
    if (!validCatKeys.has(ruleChatState.adminFlowFilter)) {
        ruleChatState.adminFlowFilter = 'all';
    }

    // Render thanh cột lọc động theo từng Gợi ý câu hỏi (đã lọc theo quyền) + Nội dung khác
    const manageFlowsBtn = document.getElementById('admin-rc-manage-flows-btn');
    if (manageFlowsBtn) manageFlowsBtn.classList.toggle('hidden', !canEditAutoReplyConfig());

    const catBar = document.getElementById('admin-rc-category-bar');
    const activeCatLbl = document.getElementById('admin-rc-cat-active-label');
    const catItems = [
        {
            key: 'all',
            title: 'Tất cả hộp thư',
            icon: 'fa-inbox',
            iconCls: 'bg-blue-50 text-[#0084ff]',
            routeTag: '',
            count: allThreads.length,
            unread: allThreads.reduce((s, t) => s + t.unreadForStaff, 0)
        },
        ...catFlows.map(fl => {
            const vm = getFlowVisualMeta(fl);
            const rk = normalizeFlowRouteTo(fl);
            const rm = RC_ROUTE_META[rk] || RC_ROUTE_META.content;
            const matched = allThreads.filter(t => t.matchedFlowIds && t.matchedFlowIds.has(fl.id));
            return {
                key: `flow:${fl.id}`,
                title: fl.title,
                icon: vm.icon,
                iconCls: vm.bg,
                routeTag: showGroupBadges ? rm.short : '',
                count: matched.length,
                unread: matched.reduce((s, t) => s + t.unreadForStaff, 0)
            };
        })
    ];

    if (canSeeOther) {
        const others = allThreads.filter(t => t.isOtherCategory);
        const otherRm = RC_ROUTE_META[cfg.otherRouteTo || 'both'] || RC_ROUTE_META.both;
        catItems.push({
            key: 'other',
            title: 'Nội dung khác',
            icon: 'fa-comment-dots',
            iconCls: 'bg-slate-100 text-slate-600 border border-slate-200/80',
            routeTag: showGroupBadges ? otherRm.short : '',
            count: others.length,
            unread: others.reduce((s, t) => s + t.unreadForStaff, 0)
        });
    }

    const curCatObj = catItems.find(c => c.key === ruleChatState.adminFlowFilter) || catItems[0];
    if (activeCatLbl) {
        activeCatLbl.textContent = `Đang xem: ${curCatObj.title} (${curCatObj.count})`;
    }
    if (catBar) {
        catBar.innerHTML = catItems.map(c => {
            const isAct = c.key === ruleChatState.adminFlowFilter;
            return `
                <button type="button" onclick="setAdminRuleChatFlowFilter('${escapeJs(c.key)}')"
                    class="arc-cat-col ${isAct ? 'is-active' : ''}" title="${escapeHtml(c.title)}${c.routeTag ? ' · ' + c.routeTag : ''}">
                    <span class="arc-cat-ico ${isAct ? 'bg-white/20 text-white' : c.iconCls}">
                        <i class="fa-solid ${c.icon}"></i>
                    </span>
                    <span class="min-w-0 flex-1 text-left">
                        <span class="block text-xs font-extrabold truncate max-w-[165px]">${escapeHtml(c.title)}</span>
                        <span class="flex items-center gap-1.5 text-[10px] font-semibold ${isAct ? 'text-blue-100' : 'text-slate-400'}">
                            <span>${c.count} hội thoại</span>
                            ${c.routeTag ? `<span class="px-1.5 py-0.2 rounded ${isAct ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'} text-[9px] font-bold">${escapeHtml(c.routeTag)}</span>` : ''}
                        </span>
                    </span>
                    ${c.unread > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${isAct ? 'bg-white text-[#0084ff]' : 'bg-rose-500 text-white'}">${c.unread}</span>` : ''}
                </button>
            `;
        }).join('');
    }

    const filteredThreads = allThreads.filter(th => {
        // 1. Lọc theo cột Gợi ý câu hỏi / Nội dung khác
        if (ruleChatState.adminFlowFilter === 'other') {
            if (!th.isOtherCategory) return false;
        } else if (ruleChatState.adminFlowFilter && ruleChatState.adminFlowFilter.startsWith('flow:')) {
            const targetFid = ruleChatState.adminFlowFilter.slice(5);
            if (!th.matchedFlowIds || !th.matchedFlowIds.has(targetFid)) return false;
        }

        // 2. Lọc theo trạng thái (Tất cả / Chưa đọc / Vi phạm / Chưa xong / Đã xong)
        if (ruleChatState.adminFilter === 'unread' && th.unreadForStaff === 0) return false;
        if (ruleChatState.adminFilter === 'abuse' && !th.hasAbuseReport) return false;
        if (ruleChatState.adminFilter === 'open' && th.status === 'resolved') return false;
        if (ruleChatState.adminFilter === 'resolved' && th.status !== 'resolved') return false;

        // 3. Lọc theo từ khóa tìm kiếm
        if (!keyword) return true;
        return th.displayName.toLowerCase().includes(keyword) ||
            th.username.toLowerCase().includes(keyword) ||
            (th.primaryFlowTitle || '').toLowerCase().includes(keyword) ||
            th.messages.some(m =>
                (m.text || '').toLowerCase().includes(keyword) ||
                (m.ruleTitle || '').toLowerCase().includes(keyword) ||
                (m.topicTitle || '').toLowerCase().includes(keyword)
            );
    });

    if (filteredThreads.length > 0 && (!ruleChatState.adminActiveThreadId || !filteredThreads.some(t => t.threadUserId === ruleChatState.adminActiveThreadId))) {
        ruleChatState.adminActiveThreadId = filteredThreads[0].threadUserId;
    } else if (filteredThreads.length === 0) {
        ruleChatState.adminActiveThreadId = null;
    }

    threadsListEl.innerHTML = filteredThreads.length === 0
        ? `<div class="p-8 text-center text-xs text-slate-400">${allThreads.length === 0 ? 'Chưa có tin nhắn góp ý nào từ học viên.' : `Chưa có cuộc trò chuyện nào trong mục "${escapeHtml(curCatObj.title)}".`}</div>`
        : filteredThreads.map(th => {
            const isAct = th.threadUserId === ruleChatState.adminActiveThreadId;
            const last = th.lastMsg;
            const preview = last ? ((last.isStaff ? (last.isAutoBot ? '🤖 ' : 'Bạn: ') : '') + (last.recalled ? 'Tin nhắn đã thu hồi' : (last.sticker ? `${last.sticker.emoji} ${last.sticker.label}` : (last.text || (last.imageUrl ? '📷 Hình ảnh' : ''))))) : '';
            const stMeta = RC_TICKET_STATUS_META[th.status] || RC_TICKET_STATUS_META.open;
            const flowTagLabel = th.primaryFlowTitle ? th.primaryFlowTitle : 'Nội dung khác';
            const flowTagCls = th.primaryFlowTitle
                ? 'bg-blue-50 text-[#0084ff] border-blue-200/80'
                : 'bg-slate-100 text-slate-600 border-slate-200/80';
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
                        <div class="flex flex-wrap items-center gap-1 mt-1.5">
                            <span class="px-1.5 py-0.5 rounded-md border text-[9px] font-bold truncate max-w-[155px] ${flowTagCls}" title="${escapeHtml(flowTagLabel)}">${escapeHtml(flowTagLabel)}</span>
                            <span class="px-1.5 py-0.5 rounded-md border text-[9px] font-bold ${stMeta.cls}">${stMeta.label}</span>
                            ${th.staffNote ? '<span class="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-bold"><i class="fa-solid fa-note-sticky mr-0.5"></i>Ghi chú</span>' : ''}
                            ${th.rating > 0 ? `<span class="text-[9px] font-bold text-amber-600"><i class="fa-solid fa-star text-amber-400"></i> ${th.rating}</span>` : ''}
                        </div>
                    </div>
                </button>
            `;
        }).join('');

    const activeThread = filteredThreads.find(t => t.threadUserId === ruleChatState.adminActiveThreadId);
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
                    <span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${activeThread.primaryFlowTitle ? 'bg-blue-50 text-[#0084ff] border-blue-200/80' : 'bg-slate-100 text-slate-600 border-slate-200'}">${escapeHtml(activeThread.primaryFlowTitle || 'Nội dung khác')}</span>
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
        senderRole: isAdminUser() ? 'admin' : 'cskh',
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
    if (!entry || !filter?.topicId) return false;
    const rec = getNormalizedHistoryRecord(entry);
    if (rec.topicId !== filter.topicId) return false;
    if (rec.modeKey === 'flashcard' || rec.modeKey === 'other') return false;
    if (rec.isFullRun === false) return false;
    if (filter.modeFilter && filter.modeFilter !== 'all' && rec.modeKey !== filter.modeFilter) return false;
    if (!matchesPeriodFilter(rec.completedAt, filter.period || 'all')) return false;
    return rec.total > 0;
}

export function renderAdminDeleteRankBtn(userId, displayName, ctx, isPodium = false) {
    if (!isAdminUser()) return '';
    const posCls = isPodium ? 'absolute top-2 right-2 z-10' : 'shrink-0';
    return `<button type="button" onclick="event.stopPropagation(); confirmDeleteLeaderboardUser('${escapeJs(userId)}', '${escapeJs(displayName)}', 'topic', '${escapeJs(ctx.topicId || '')}', '${escapeJs(ctx.modeFilter || 'all')}', '${escapeJs(ctx.period || 'all')}')" class="lb-admin-del-btn ${posCls}" title="Admin: Xóa người này khỏi Top BXH"><i class="fa-solid fa-trash-can"></i></button>`;
}

window.confirmDeleteLeaderboardUser = function(userId, displayName, scope = 'topic', topicId = '', modeFilter = 'all', period = 'all') {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền xóa Top BXH!', 'error');
        return;
    }
    const filter = { scope: 'topic', topicId, modeFilter, period };
    const matched = state.appReviewHistory.filter(h => h.userId === userId && matchLeaderboardFilter(h, filter));
    if (matched.length === 0) {
        showToast('Không tìm thấy dữ liệu xếp hạng cần xóa!', 'info');
        return;
    }

    openConfirmModal(
        'Xóa khỏi Top BXH?',
        `Bạn có chắc muốn xóa "${displayName}" khỏi BXH chủ đề này? Hệ thống sẽ xóa ${matched.length} lượt ôn tập tương ứng của tài khoản này.`,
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
        scope: 'topic',
        topicId: state.lbModalState.topicId || '',
        modeFilter: state.lbModalState.modeFilter || 'all',
        period: state.lbModalState.period || 'all'
    };
    const matched = state.appReviewHistory.filter(h => matchLeaderboardFilter(h, filter));
    if (matched.length === 0) {
        showToast('BXH hiện tại đã trống!', 'info');
        return;
    }

    openConfirmModal(
        'Xóa sạch Top BXH chủ đề này?',
        `Thao tác này sẽ xóa toàn bộ ${matched.length} bản ghi xếp hạng trong chủ đề đang xem theo bộ lọc hiện tại. Tiếp tục?`,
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
window.setChillMusicMicMute = setChillMusicMicMute;
window.inferReviewModeKey = inferReviewModeKey;
window.refreshVisibleLeaderboards = refreshVisibleLeaderboards;
window.renderInlineTopicLeaderboard = renderInlineTopicLeaderboard;
window.updateAdminFeedbackBadge = updateAdminFeedbackBadge;
window.updateRuleChatWidgetVisibility = updateRuleChatWidgetVisibility;
window.syncRuleChatActiveRule = syncRuleChatActiveRule;
window.updateNavbarStreakUI = updateNavbarStreakUI;
window.renderProfileStreakHeatmap = renderProfileStreakHeatmap;

// Start App (an toàn cho cả trường hợp DOM đã tải xong trước khi ES module chạy)
export function bindRulesContextHooks() {
    if (typeof window.setRulesDisplayMode === 'function' && !window.setRulesDisplayMode.__rcWrapped) {
        const origSetMode = window.setRulesDisplayMode;
        const wrapped = function(mode) {
            const res = origSetMode.apply(this, arguments);
            syncRuleChatContextFromView();
            if (ruleChatState.isOpen) {
                populateRuleChatSelectOptions();
                updateRuleChatContextSummary();
            }
            return res;
        };
        wrapped.__rcWrapped = true;
        window.setRulesDisplayMode = wrapped;
    }
    if (typeof window.quickSearchRule === 'function' && !window.quickSearchRule.__rcWrapped) {
        const origSearch = window.quickSearchRule;
        const wrappedSearch = function(kw) {
            const res = origSearch.apply(this, arguments);
            syncRuleChatContextFromView();
            if (ruleChatState.isOpen) {
                populateRuleChatSelectOptions();
                updateRuleChatContextSummary();
            }
            return res;
        };
        wrappedSearch.__rcWrapped = true;
        window.quickSearchRule = wrappedSearch;
    }
}

export function bootVocaFlowApp() {
    initTheme();
    loadMusicPrefs();
    loadSfxPrefs();
    autoStartChillMusicIfEnabled();
    setTimeout(bindRulesContextHooks, 150);
    initApp();
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootVocaFlowApp);
} else {
    bootVocaFlowApp();
}
