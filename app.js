import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// ============================================================
// 1. GLOBAL STATE & DEFAULT SEED DATA
// ============================================================
let db = null;
let auth = null;
let fbUser = null;
let useFirebase = false;
const appId = typeof __app_id !== 'undefined' ? __app_id : 'vocaflow-default';

// In-memory mirrored data (synced with Firestore & localStorage)
let appUsers = [];
let appTopics = [];
let appProgress = {}; // { `${userId}_${topicId}`: { wordId: 'known' | 'review' } }
let appReviewHistory = []; // Lịch sử ôn tập của người dùng
let currentUser = null;
let currentView = 'my-topics';
let previousView = 'my-topics';
let currentAdminTab = 'users';

// ============================================================
// ROLE & GRANULAR PERMISSION HELPERS (RBAC)
// 3 quyền tách biệt: accounts (Quản lý tài khoản), moderation (Kiểm duyệt), content (Nội dung)
// Chỉ Admin mới có toàn quyền & quyền phân quyền / cắt chức cho tài khoản khác.
// ============================================================
const PERM_META = {
    accounts:   { label: 'Quản lý tài khoản', short: 'QL tài khoản', icon: 'fa-user-gear',  cls: 'bg-blue-50 text-blue-700 border-blue-200/80' },
    moderation: { label: 'Kiểm duyệt',        short: 'Kiểm duyệt',   icon: 'fa-gavel',      cls: 'bg-amber-50 text-amber-700 border-amber-200/80' },
    content:    { label: 'Nội dung',          short: 'Nội dung',     icon: 'fa-book-open',  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' }
};

function isAdminUser(user = currentUser) {
    return Boolean(user && user.role === 'admin');
}

function getUserPerms(user = currentUser) {
    return {
        accounts: Boolean(user?.permissions?.accounts),
        moderation: Boolean(user?.permissions?.moderation),
        content: Boolean(user?.permissions?.content)
    };
}

function hasPerm(permKey, user = currentUser) {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return Boolean(user.permissions && user.permissions[permKey] === true);
}

function hasAnySubPerm(user = currentUser) {
    const p = getUserPerms(user);
    return p.accounts || p.moderation || p.content;
}

function canAccessAdminPanel(user = currentUser) {
    return isAdminUser(user) || hasPerm('accounts', user) || hasPerm('moderation', user);
}

function getUserRoleSummaryText(user = currentUser) {
    if (!user) return 'Học viên';
    if (user.role === 'admin') return 'Quản trị viên';
    const p = getUserPerms(user);
    const active = [];
    if (p.accounts) active.push(PERM_META.accounts.short);
    if (p.moderation) active.push(PERM_META.moderation.short);
    if (p.content) active.push(PERM_META.content.short);
    return active.length > 0 ? active.join(' · ') : 'Học viên';
}

function renderUserPermBadgesHtml(user) {
    if (!user) return '';
    if (user.role === 'admin') {
        return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/80"><i class="fa-solid fa-crown text-[10px]"></i>Admin (Toàn quyền)</span>`;
    }
    const p = getUserPerms(user);
    const pills = [];
    ['accounts', 'moderation', 'content'].forEach(k => {
        if (p[k]) {
            const m = PERM_META[k];
            pills.push(`<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${m.cls}"><i class="fa-solid ${m.icon} text-[9px]"></i>${m.label}</span>`);
        }
    });
    if (pills.length === 0) {
        return `<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600">Học viên</span>`;
    }
    return `<div class="flex flex-wrap gap-1">${pills.join('')}</div>`;
}

function syncRoleNavigationAndGuards(notifyRevoked = false) {
    if (!currentUser) return;
    const isAdmin = isAdminUser(currentUser);
    const canPanel = canAccessAdminPanel(currentUser);
    const adminNavDesktop = document.getElementById('nav-admin');
    const adminNavMobile = document.getElementById('mnav-admin');
    const myTopicsNavDesktop = document.getElementById('nav-my-topics');
    const myTopicsNavMobile = document.getElementById('mnav-my-topics');

    if (adminNavDesktop) {
        adminNavDesktop.classList.toggle('hidden', !canPanel);
        let navLbl = 'Quản trị';
        if (!isAdmin) {
            const p = getUserPerms(currentUser);
            if (p.accounts && !p.moderation) navLbl = 'Quản lý TK';
            else if (!p.accounts && p.moderation) navLbl = 'Kiểm duyệt';
        }
        adminNavDesktop.innerHTML = `<i class="fa-solid fa-shield-halved"></i> ${navLbl}`;
    }
    if (adminNavMobile) {
        adminNavMobile.classList.toggle('hidden', !canPanel);
        let mLbl = 'Quản trị';
        if (!isAdmin) {
            const p = getUserPerms(currentUser);
            if (p.accounts && !p.moderation) mLbl = 'Tài khoản';
            else if (!p.accounts && p.moderation) mLbl = 'Kiểm duyệt';
        }
        adminNavMobile.innerHTML = `<i class="fa-solid fa-shield-halved text-sm"></i> ${mLbl}`;
    }
    if (myTopicsNavDesktop) myTopicsNavDesktop.classList.toggle('hidden', isAdmin);
    if (myTopicsNavMobile) myTopicsNavMobile.classList.toggle('hidden', isAdmin);

    // Cắt quyền ngay lập tức nếu đang đứng ở trang không còn quyền truy cập
    if (currentView === 'admin' && !canPanel) {
        if (notifyRevoked) showToast('Quyền quản trị của bạn đã bị thu hồi.', 'info');
        navigateTo('my-topics');
        return;
    }
    if (currentView === 'rule-editor' && !hasPerm('content')) {
        if (notifyRevoked) showToast('Bạn không còn quyền chỉnh sửa Nội dung quy tắc.', 'info');
        navigateTo('rules');
        return;
    }
    if (currentView === 'my-topics' && isAdmin) {
        navigateTo('admin');
        return;
    }
}
window.currentTopicId = null;
window.currentAuthorId = null;
let currentAuthorFallbackName = '';
let shareModalTopicId = null;
let confirmCallback = null;

// Debounce timers & Audio player for Dictionary API
let newWordDebounceTimer = null;
let editWordDebounceTimer = null;
let isNewViManuallyEdited = false;
let isNewPhoneticManuallyEdited = false;
let isNewPosManuallyEdited = false;
let activeAudioPlayer = null;
let currentClientIp = null;
let currentSessionToken = null;
let isKickedByNewSession = false;
let unsubscribeSelfUserDoc = null;
let unsubscribeSelfRuleQuizDoc = null;
let sessionChannel = null;

// Flashcard State
let fcState = {
    words: [],
    filteredIndices: [],
    currentIndex: 0,
    isFlipped: false,
    direction: 'en-to-vi', // 'en-to-vi' | 'vi-to-en'
    statuses: {}, // { wordId: 'known' | 'review' }
    reviewOnly: false
};

// Matching / Select Meaning Review State
let mtState = {
    words: [],
    enOrder: [],
    viChoices: [],
    started: false,
    activeIndex: -1,
    matchedIds: {},
    failedIds: {},
    wrongIds: {},
    score: 0,
    lockedTurn: false
};

// Fill In The Word State
let fwState = {
    queue: [],
    started: false,
    currentIndex: 0,
    score: 0,
    wrongWords: [],
    answered: false,
    revealedCount: 0
};

// Default Seed Accounts
const SEED_USERS = [
    {
        id: 'user_admin_default',
        username: 'admin',
        displayName: 'Quản trị viên',
        password: 'admin123',
        role: 'admin',
        locked: false,
        lastIp: 'Chưa ghi nhận',
        createdAt: new Date().toISOString()
    },
    {
        id: 'user_demo_student',
        username: 'hocvien',
        displayName: 'Minh Anh',
        password: '123456',
        role: 'user',
        permissions: { accounts: false, moderation: false, content: false },
        locked: false,
        lastIp: 'Chưa ghi nhận',
        createdAt: new Date().toISOString()
    }
];

// Default Seed Public Topics (Thuộc về tài khoản học viên thường)
const SEED_TOPICS = [
    {
        id: 'topic_seed_comm',
        title: 'Tiếng Anh Giao Tiếp Cơ Bản',
        description: 'Những từ vựng và cụm từ thiết yếu dùng hàng ngày trong giao tiếp công sở và đời sống.',
        ownerId: 'user_demo_student',
        ownerName: 'Minh Anh',
        isPublic: true,
        shareCode: 'VOC-101',
        createdAt: new Date().toISOString(),
        words: [
            { id: 'w1', en: 'Appreciate', vi: 'Đánh giá cao, cảm kích', phonetic: '/əˈpriːʃieɪt/' },
            { id: 'w2', en: 'Schedule', vi: 'Lịch trình', phonetic: '/ˈskedʒuːl/' },
            { id: 'w3', en: 'Colleague', vi: 'Đồng nghiệp', phonetic: '/ˈkɒliːɡ/' },
            { id: 'w4', en: 'Opportunity', vi: 'Cơ hội', phonetic: '/ˌɒpəˈtjuːnəti/' },
            { id: 'w5', en: 'Recommend', vi: 'Đề xuất, giới thiệu', phonetic: '/ˌrekəˈmend/' },
            { id: 'w6', en: 'Convenient', vi: 'Thuận tiện', phonetic: '/kənˈviːniənt/' },
            { id: 'w7', en: 'Experience', vi: 'Kinh nghiệm, trải nghiệm', phonetic: '/ɪkˈspɪəriəns/' },
            { id: 'w8', en: 'Confidence', vi: 'Sự tự tin', phonetic: '/ˈkɒnfɪdəns/' }
        ]
    },
    {
        id: 'topic_seed_it',
        title: 'Từ Vựng IT & Mạng Máy Tính',
        description: 'Thuật ngữ chuyên ngành công nghệ thông tin, lập trình và quản trị hệ thống mạng.',
        ownerId: 'user_demo_student',
        ownerName: 'Minh Anh',
        isPublic: true,
        shareCode: 'VOC-202',
        createdAt: new Date().toISOString(),
        words: [
            { id: 'it1', en: 'Algorithm', vi: 'Thuật toán', phonetic: '/ˈælɡərɪðəm/' },
            { id: 'it2', en: 'Database', vi: 'Cơ sở dữ liệu', phonetic: '/ˈdeɪtəbeɪs/' },
            { id: 'it3', en: 'Bandwidth', vi: 'Băng thông', phonetic: '/ˈbændwɪdθ/' },
            { id: 'it4', en: 'Firewall', vi: 'Tường lửa', phonetic: '/ˈfaɪəwɔːl/' },
            { id: 'it5', en: 'Encryption', vi: 'Mã hóa', phonetic: '/ɪnˈkrɪpʃn/' },
            { id: 'it6', en: 'Server', vi: 'Máy chủ', phonetic: '/ˈsɜːvər/' },
            { id: 'it7', en: 'Repository', vi: 'Kho lưu trữ mã nguồn', phonetic: '/rɪˈpɒzətəri/' },
            { id: 'it8', en: 'Latency', vi: 'Độ trễ', phonetic: '/ˈleɪtənsi/' }
        ]
    }
];

// Safe localStorage wrapper (prevents errors in restricted iframes)
const LS_KEYS = {
    USERS: 'vocaflow_users_v2',
    TOPICS: 'vocaflow_topics_v2',
    PROGRESS: 'vocaflow_progress_v2',
    HISTORY: 'vocaflow_review_history_v2',
    RULE_QUIZ: 'vocaflow_rule_quiz_v2',
    RULES: 'vocaflow_rules_v2',
    THEME: 'vocaflow_theme_v2',
    MUSIC: 'vocaflow_music_prefs_v2',
    SFX: 'vocaflow_sfx_enabled_v2',
    SESSION: 'vocaflow_session_uid_v2'
};

const safeStorage = {
    get(key) {
        try {
            const raw = window.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    },
    set(key, val) {
        try {
            window.localStorage.setItem(key, JSON.stringify(val));
        } catch (e) { /* ignore storage quota/iframe restrictions */ }
    },
    remove(key) {
        try {
            window.localStorage.removeItem(key);
        } catch (e) { /* ignore */ }
    }
};

function syncToLocalStorage() {
    safeStorage.set(LS_KEYS.USERS, appUsers);
    safeStorage.set(LS_KEYS.TOPICS, appTopics);
    safeStorage.set(LS_KEYS.PROGRESS, appProgress);
    safeStorage.set(LS_KEYS.HISTORY, appReviewHistory);
}

function setSaveStatus(state = 'saved') {
    const badge = document.getElementById('save-status-badge');
    if (!badge) return;
    if (state === 'saving') {
        badge.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-brand-50 border border-brand-200/80 text-brand-700 text-[11px] font-semibold transition-all';
        badge.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-brand-600"></i><span>Đang lưu...</span>';
    } else if (state === 'offline') {
        badge.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-700 text-[11px] font-semibold transition-all';
        badge.innerHTML = '<i class="fa-solid fa-hard-drive text-amber-600"></i><span>Đã lưu cục bộ</span>';
    } else {
        badge.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[11px] font-semibold transition-all';
        badge.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-600"></i><span>Đã lưu tự động</span>';
    }
}

function hideLoading() {
    const el = document.getElementById('loading-overlay');
    el.classList.add('opacity-0');
    setTimeout(() => el.classList.add('hidden'), 300);
}

// ============================================================
// 2. INITIALIZATION & FIREBASE + LOCALSTORAGE SYNC
// ============================================================
async function initApp() {
    const syncLabel = document.getElementById('auth-sync-status');

    // Load cached localStorage data first for instant availability
    const cachedUsers = safeStorage.get(LS_KEYS.USERS);
    const cachedTopics = safeStorage.get(LS_KEYS.TOPICS);
    const cachedProgress = safeStorage.get(LS_KEYS.PROGRESS);
    const cachedHistory = safeStorage.get(LS_KEYS.HISTORY);

    appUsers = (Array.isArray(cachedUsers) && cachedUsers.length > 0) ? cachedUsers : structuredClone(SEED_USERS);
    appTopics = (Array.isArray(cachedTopics) && cachedTopics.length > 0) ? cachedTopics : structuredClone(SEED_TOPICS);
    appProgress = (cachedProgress && typeof cachedProgress === 'object') ? cachedProgress : {};
    appReviewHistory = Array.isArray(cachedHistory) ? cachedHistory : [];

    // Lấy địa chỉ IP hiện tại của thiết bị
    fetchClientIp().then(ip => {
        if (ip) {
            currentClientIp = ip;
            if (currentUser && currentUser.lastIp !== ip) {
                currentUser = { ...currentUser, lastIp: ip };
                saveUserDoc(currentUser);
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
            auth = getAuth(app);
            db = getFirestore(app);
            useFirebase = true;

            if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                await signInWithCustomToken(auth, __initial_auth_token);
            } else {
                await signInAnonymously(auth);
            }
            fbUser = auth.currentUser;

            if (syncLabel) {
                syncLabel.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-500"></span> Đã kết nối Firebase Cloud';
            }
            setSaveStatus('saved');
            startFirestoreListeners();
        } else {
            useFirebase = false;
            if (syncLabel) {
                syncLabel.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span> Chế độ lưu cục bộ (LocalStorage)';
            }
            setSaveStatus('offline');
        }
    } catch (err) {
        console.warn('Firebase init fallback to localStorage:', err);
        useFirebase = false;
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
        const foundUser = appUsers.find(u => u.id === savedUid && !u.locked);
        if (foundUser) {
            if (savedToken && foundUser.activeSessionId && foundUser.activeSessionId !== savedToken) {
                safeStorage.remove(LS_KEYS.SESSION);
            } else {
                currentSessionToken = savedToken || foundUser.activeSessionId || generateSessionToken();
                currentUser = {
                    ...foundUser,
                    activeSessionId: currentSessionToken,
                    lastIp: currentClientIp || foundUser.lastIp || 'Chưa ghi nhận'
                };
                safeStorage.set(LS_KEYS.SESSION, { userId: currentUser.id, sessionToken: currentSessionToken });
                saveUserDoc(currentUser);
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

function generateSessionToken() {
    return 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
}

function broadcastSessionUpdate(userId, sessionToken) {
    try {
        if (sessionChannel) {
            sessionChannel.postMessage({ type: 'NEW_SESSION', userId, sessionToken });
        }
    } catch (e) { /* ignore */ }
}

function initSessionBroadcastChannel() {
    try {
        if ('BroadcastChannel' in window && !sessionChannel) {
            sessionChannel = new BroadcastChannel('vocaflow_session_channel_v2');
            sessionChannel.onmessage = (event) => {
                const msg = event?.data;
                if (!msg || msg.type !== 'NEW_SESSION' || !currentUser) return;
                if (msg.userId === currentUser.id && msg.sessionToken && msg.sessionToken !== currentSessionToken) {
                    enforceSingleActiveSession({
                        ...currentUser,
                        activeSessionId: msg.sessionToken
                    });
                }
            };
        }
    } catch (e) { /* ignore */ }
}

function subscribeToCurrentUserSession() {
    if (unsubscribeSelfUserDoc) {
        try { unsubscribeSelfUserDoc(); } catch (e) { /* ignore */ }
        unsubscribeSelfUserDoc = null;
    }
    if (!useFirebase || !db || !currentUser) return;

    try {
        const selfRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', currentUser.id);
        unsubscribeSelfUserDoc = onSnapshot(selfRef, (snap) => {
            if (!snap.exists() || !currentUser) return;
            const remoteSelf = snap.data();
            const idx = appUsers.findIndex(u => u.id === remoteSelf.id);
            if (idx >= 0) appUsers[idx] = remoteSelf;
            else appUsers.push(remoteSelf);
            safeStorage.set(LS_KEYS.USERS, appUsers);

            if (remoteSelf.locked) {
                handleLogout(true, 'Tài khoản của bạn đã bị khóa bởi quản trị viên.');
                return;
            }
            if (enforceSingleActiveSession(remoteSelf)) {
                return;
            }
            const prevPermSig = JSON.stringify({ r: currentUser.role, p: getUserPerms(currentUser) });
            currentUser = { ...currentUser, ...remoteSelf };
            const nextPermSig = JSON.stringify({ r: currentUser.role, p: getUserPerms(currentUser) });
            updateNavbarUser();
            syncRoleNavigationAndGuards(prevPermSig !== nextPermSig);
            if (prevPermSig !== nextPermSig) {
                refreshCurrentView();
            } else if (currentView === 'profile') {
                renderProfileView();
            }
        }, (err) => console.warn('Self user snapshot error:', err));

        if (unsubscribeSelfRuleQuizDoc) {
            try { unsubscribeSelfRuleQuizDoc(); } catch (e) { /* ignore */ }
            unsubscribeSelfRuleQuizDoc = null;
        }
        const ruleQuizRef = doc(db, 'artifacts', appId, 'public', 'data', 'rule_quiz', currentUser.id);
        unsubscribeSelfRuleQuizDoc = onSnapshot(ruleQuizRef, (snap) => {
            if (!snap.exists() || !currentUser) return;
            const data = snap.data();
            if (data && data.state && typeof data.state === 'object') {
                ruleQuizState = data.state;
                const allSaved = safeStorage.get(LS_KEYS.RULE_QUIZ) || {};
                allSaved[currentUser.id] = ruleQuizState;
                safeStorage.set(LS_KEYS.RULE_QUIZ, allSaved);
                if (currentView === 'rules') renderEnglishRules();
            }
        }, (err) => console.warn('Self rule quiz snapshot error:', err));
    } catch (err) {
        console.warn('subscribeToCurrentUserSession error:', err);
    }
}

function enforceSingleActiveSession(userRecord) {
    if (!currentUser || !userRecord || userRecord.id !== currentUser.id) return false;
    if (isKickedByNewSession) return true;
    if (userRecord.activeSessionId && currentSessionToken && userRecord.activeSessionId !== currentSessionToken) {
        isKickedByNewSession = true;
        handleLogout(true, 'Tài khoản của bạn vừa được đăng nhập ở một nơi khác!');
        return true;
    }
    return false;
}

function startFirestoreListeners() {
    if (!useFirebase || !db) return;

    try {
        const usersCol = collection(db, 'artifacts', appId, 'public', 'data', 'users');
        onSnapshot(usersCol, (snap) => {
            const remoteUsers = [];
            snap.forEach(d => remoteUsers.push(d.data()));
            if (remoteUsers.length > 0) {
                appUsers = remoteUsers;
                safeStorage.set(LS_KEYS.USERS, appUsers);
                if (currentUser) {
                    const updatedSelf = appUsers.find(u => u.id === currentUser.id);
                    if (updatedSelf) {
                        if (updatedSelf.locked) {
                            handleLogout(true, 'Tài khoản của bạn đã bị khóa bởi quản trị viên.');
                            return;
                        }
                        if (enforceSingleActiveSession(updatedSelf)) {
                            return;
                        }
                        const prevSig = JSON.stringify({ r: currentUser.role, p: getUserPerms(currentUser) });
                        currentUser = { ...currentUser, ...updatedSelf };
                        const nextSig = JSON.stringify({ r: currentUser.role, p: getUserPerms(currentUser) });
                        updateNavbarUser();
                        syncRoleNavigationAndGuards(prevSig !== nextSig);
                        if (prevSig !== nextSig) refreshCurrentView();
                    }
                }
                if (currentView === 'admin') renderAdminDashboard();
            }
        }, (err) => console.warn('Users snapshot error:', err));

        const topicsCol = collection(db, 'artifacts', appId, 'public', 'data', 'topics');
        onSnapshot(topicsCol, (snap) => {
            const remoteTopics = [];
            snap.forEach(d => remoteTopics.push(d.data()));
            if (remoteTopics.length > 0) {
                appTopics = remoteTopics;
                safeStorage.set(LS_KEYS.TOPICS, appTopics);
                refreshCurrentView();
            }
        }, (err) => console.warn('Topics snapshot error:', err));

        const historyCol = collection(db, 'artifacts', appId, 'public', 'data', 'review_history');
        onSnapshot(historyCol, (snap) => {
            const remoteHistory = [];
            snap.forEach(d => remoteHistory.push(d.data()));
            remoteHistory.sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0));
            appReviewHistory = remoteHistory;
            safeStorage.set(LS_KEYS.HISTORY, appReviewHistory);
            if (currentView === 'admin') renderAdminHistory();
            refreshVisibleLeaderboards();
        }, (err) => console.warn('Review history snapshot error:', err));

        const progressCol = collection(db, 'artifacts', appId, 'public', 'data', 'progress');
        onSnapshot(progressCol, (snap) => {
            const remoteProgress = {};
            snap.forEach(d => {
                const data = d.data();
                if (data && data.statuses) {
                    remoteProgress[d.id] = data.statuses;
                }
            });
            if (Object.keys(remoteProgress).length > 0) {
                appProgress = { ...appProgress, ...remoteProgress };
                safeStorage.set(LS_KEYS.PROGRESS, appProgress);
                if (currentView === 'my-topics') renderMyTopics();
            }
        }, (err) => console.warn('Progress snapshot error:', err));

        const rulesCol = collection(db, 'artifacts', appId, 'public', 'data', 'rules');
        onSnapshot(rulesCol, (snap) => {
            const remoteRules = [];
            snap.forEach(d => remoteRules.push(d.data()));
            if (remoteRules.length > 0) {
                mergeRemoteRules(remoteRules);
                if (currentView === 'rules') renderEnglishRules();
                if (currentView === 'profile') renderProfileView();
            }
        }, (err) => console.warn('Rules snapshot error:', err));
    } catch (err) {
        console.warn('startFirestoreListeners error:', err);
    }
}

async function saveUserDoc(userObj) {
    setSaveStatus('saving');
    const idx = appUsers.findIndex(u => u.id === userObj.id);
    if (idx >= 0) appUsers[idx] = userObj;
    else appUsers.push(userObj);
    safeStorage.set(LS_KEYS.USERS, appUsers);

    if (useFirebase && db) {
        try {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'users', userObj.id);
            await setDoc(ref, userObj, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveUserDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

async function deleteUserDoc(userId) {
    setSaveStatus('saving');
    appUsers = appUsers.filter(u => u.id !== userId);
    safeStorage.set(LS_KEYS.USERS, appUsers);

    if (useFirebase && db) {
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', userId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteUserDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

async function saveTopicDoc(topicObj) {
    setSaveStatus('saving');
    const idx = appTopics.findIndex(t => t.id === topicObj.id);
    if (idx >= 0) appTopics[idx] = topicObj;
    else appTopics.unshift(topicObj);
    safeStorage.set(LS_KEYS.TOPICS, appTopics);

    if (useFirebase && db) {
        try {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'topics', topicObj.id);
            await setDoc(ref, topicObj);
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveTopicDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

async function deleteTopicDoc(topicId) {
    setSaveStatus('saving');
    appTopics = appTopics.filter(t => t.id !== topicId);
    safeStorage.set(LS_KEYS.TOPICS, appTopics);

    if (useFirebase && db) {
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'topics', topicId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteTopicDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

async function saveProgressDoc(topicId, statusesObj) {
    if (!currentUser) return;
    const key = `${currentUser.id}_${topicId}`;
    appProgress[key] = statusesObj;
    safeStorage.set(LS_KEYS.PROGRESS, appProgress);

    if (useFirebase && db) {
        try {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'progress', key);
            await setDoc(ref, {
                userId: currentUser.id,
                topicId,
                statuses: statusesObj,
                updatedAt: new Date().toISOString()
            });
        } catch (err) {
            console.warn('saveProgressDoc Firestore error:', err);
        }
    }
}

function loadUserRuleQuizState() {
    if (!currentUser) {
        ruleQuizState = {};
        return;
    }
    const allSaved = safeStorage.get(LS_KEYS.RULE_QUIZ) || {};
    ruleQuizState = (allSaved[currentUser.id] && typeof allSaved[currentUser.id] === 'object')
        ? allSaved[currentUser.id]
        : {};
}

async function saveUserRuleQuizState() {
    if (!currentUser) return;
    const allSaved = safeStorage.get(LS_KEYS.RULE_QUIZ) || {};
    allSaved[currentUser.id] = ruleQuizState;
    safeStorage.set(LS_KEYS.RULE_QUIZ, allSaved);

    if (useFirebase && db) {
        try {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'rule_quiz', currentUser.id);
            await setDoc(ref, {
                userId: currentUser.id,
                state: ruleQuizState,
                updatedAt: new Date().toISOString()
            });
        } catch (err) {
            console.warn('saveUserRuleQuizState Firestore error:', err);
        }
    }
}

window.openProfileModal = function() {
    navigateTo('profile');
};

function renderAvatarElement(el, userObj) {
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

function compressAvatarFile(file, targetSize = 180) {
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
    if (!file || !currentUser) return;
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
        currentUser = { ...currentUser, avatarUrl: avatarDataUrl };
        await saveUserDoc(currentUser);
        updateNavbarUser();
        renderProfileView();
        showToast('Đã cập nhật ảnh đại diện!', 'success');
    } catch (err) {
        showToast(err?.message || 'Không thể xử lý ảnh này, vui lòng thử ảnh khác.', 'error');
    }
};

window.handleRemoveAvatar = async function() {
    if (!currentUser || !currentUser.avatarUrl) return;
    currentUser = { ...currentUser, avatarUrl: '' };
    await saveUserDoc(currentUser);
    updateNavbarUser();
    renderProfileView();
    showToast('Đã xóa ảnh đại diện.', 'info');
};

function renderProfileView() {
    if (!currentUser) return;
    const isAdmin = currentUser.role === 'admin';

    const heroAvatar = document.getElementById('profile-hero-avatar');
    const heroName = document.getElementById('profile-hero-name');
    const heroUser = document.getElementById('profile-hero-username');
    const heroRole = document.getElementById('profile-hero-role');
    const removeBtn = document.getElementById('btn-remove-avatar');
    renderAvatarElement(heroAvatar, currentUser);
    if (removeBtn) removeBtn.classList.toggle('hidden', !currentUser.avatarUrl);
    if (heroName) heroName.textContent = currentUser.displayName || currentUser.username;
    if (heroUser) heroUser.textContent = '@' + (currentUser.username || '');
    if (heroRole) heroRole.textContent = isAdmin ? 'Quản trị viên (Toàn quyền)' : (hasAnySubPerm(currentUser) ? 'Tài khoản được phân quyền' : 'Học viên');
    const heroPermsEl = document.getElementById('profile-hero-perms');
    if (heroPermsEl) {
        if (!isAdmin && hasAnySubPerm(currentUser)) {
            heroPermsEl.innerHTML = renderUserPermBadgesHtml(currentUser);
            heroPermsEl.classList.remove('hidden');
        } else {
            heroPermsEl.innerHTML = '';
            heroPermsEl.classList.add('hidden');
        }
    }

    const userInput = document.getElementById('profile-username');
    const nameInput = document.getElementById('profile-displayname');
    if (userInput) userInput.value = currentUser.username || '';
    if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = currentUser.displayName || '';
    }
    const bioText = (currentUser.bio || '').trim();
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
    const myTopics = appTopics.filter(t => t.ownerId === currentUser.id);
    const totalWords = myTopics.reduce((sum, t) => sum + ((t.words || []).length), 0);
    let knownWords = 0;
    const userPrefix = `${currentUser.id}_`;
    Object.entries(appProgress || {}).forEach(([k, statuses]) => {
        if (k.startsWith(userPrefix) && statuses && typeof statuses === 'object') {
            knownWords += Object.values(statuses).filter(v => v === 'known').length;
        }
    });
    let ruleCorrect = 0;
    const activeRulesList = (typeof appRules !== 'undefined' && appRules.length) ? appRules : (typeof ENGLISH_RULES_DATA !== 'undefined' ? ENGLISH_RULES_DATA : []);
    if (activeRulesList.length) {
        activeRulesList.forEach(rule => {
            const st = ruleQuizState[rule.id];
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
    if (!currentUser) return;

    const newName = document.getElementById('profile-displayname').value.trim().replace(/\s+/g, ' ');
    const newBio = (document.getElementById('profile-bio')?.value || '').trim().slice(0, 160);
    const oldPwd = document.getElementById('profile-old-pwd').value;
    const newPwd = document.getElementById('profile-new-pwd').value;

    if (!newName) return;

    const duplicateName = appUsers.some(u =>
        u.id !== currentUser.id &&
        (u.displayName || '').trim().replace(/\s+/g, ' ').toLowerCase() === newName.toLowerCase()
    );
    if (duplicateName) {
        showToast('Tên hiển thị này đã có người dùng khác sử dụng!', 'error');
        return;
    }

    let finalPassword = currentUser.password;
    if (newPwd) {
        if (oldPwd !== currentUser.password) {
            showToast('Mật khẩu hiện tại chưa chính xác!', 'error');
            return;
        }
        if (newPwd.length < 4) {
            showToast('Mật khẩu mới cần tối thiểu 4 ký tự!', 'error');
            return;
        }
        finalPassword = newPwd;
    }

    const nameChanged = newName !== currentUser.displayName;
    currentUser = { ...currentUser, displayName: newName, bio: newBio, password: finalPassword };
    await saveUserDoc(currentUser);

    if (nameChanged) {
        const ownedTopics = appTopics.filter(t => t.ownerId === currentUser.id);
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
function computeReviewPoints(score, total, durationSec = 0) {
    if (!score || score <= 0 || !total || total <= 0) return 0;
    const ratio = Math.min(1, score / total);
    const basePoints = score * 100;
    const accBonus = Math.round(ratio * 100);
    let speedBonus = 0;
    if (durationSec > 0) {
        const secPerWord = durationSec / total;
        speedBonus = Math.max(0, Math.min(150, Math.round((8.5 - secPerWord) * 20 * ratio)));
    }
    return basePoints + accBonus + speedBonus;
}

async function recordReviewHistory(modeLabel, score, total, wrongWords = [], meta = {}) {
    if (!currentUser || !currentTopicId) return null;
    const topic = appTopics.find(t => t.id === currentTopicId);
    const acc = total > 0 ? Math.round((score / total) * 100) : 0;
    const durationSec = typeof meta.durationSec === 'number' && meta.durationSec >= 0
        ? Math.round(meta.durationSec * 10) / 10
        : 0;
    const modeKey = meta.modeKey || inferReviewModeKey(modeLabel);
    const isFullRun = meta.isFullRun !== false;
    const points = typeof meta.points === 'number'
        ? meta.points
        : computeReviewPoints(score, total, durationSec);

    const cleanWrongWords = Array.isArray(wrongWords)
        ? wrongWords.map(w => ({
            en: String(w?.en || '').trim(),
            vi: String(w?.vi || '').trim()
        })).filter(w => w.en || w.vi)
        : [];
    const entry = {
        id: 'hist_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        userId: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.displayName,
        userRole: currentUser.role || 'user',
        topicId: currentTopicId,
        topicTitle: topic ? topic.title : 'Chủ đề đã xóa',
        mode: modeLabel,
        modeKey,
        score,
        total,
        accuracy: acc,
        durationSec,
        points,
        isFullRun,
        wrongWords: cleanWrongWords,
        completedAt: new Date().toISOString()
    };

    appReviewHistory.unshift(entry);
    if (appReviewHistory.length > 500) appReviewHistory.length = 500;
    safeStorage.set(LS_KEYS.HISTORY, appReviewHistory);
    refreshVisibleLeaderboards();

    if (useFirebase && db) {
        try {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'review_history', entry.id);
            await setDoc(ref, entry);
        } catch (err) {
            console.warn('recordReviewHistory Firestore error:', err);
        }
    }
    return entry;
}

// ============================================================
// 3. AUTHENTICATION & NAVIGATION
// ============================================================
function showSessionAlertBanner(message) {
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

function showAuthScreen() {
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

    const found = appUsers.find(u => u.username.toLowerCase() === username && u.password === password);
    if (!found) {
        showToast('Sai tên đăng nhập hoặc mật khẩu!', 'error');
        return;
    }
    if (found.locked) {
        showToast('Tài khoản này đang bị khóa bởi quản trị viên.', 'error');
        return;
    }

    isKickedByNewSession = false;
    currentSessionToken = generateSessionToken();
    hideSessionAlertBanner();

    currentUser = {
        ...found,
        activeSessionId: currentSessionToken,
        lastIp: currentClientIp || found.lastIp || 'Chưa ghi nhận',
        lastLoginAt: new Date().toISOString()
    };
    safeStorage.set(LS_KEYS.SESSION, { userId: currentUser.id, sessionToken: currentSessionToken });
    saveUserDoc(currentUser);
    broadcastSessionUpdate(currentUser.id, currentSessionToken);
    subscribeToCurrentUserSession();

    if (!currentClientIp) {
        fetchClientIp().then(ip => {
            if (ip && currentUser && currentUser.id === found.id) {
                currentClientIp = ip;
                currentUser = { ...currentUser, lastIp: ip };
                saveUserDoc(currentUser);
            }
        });
    }

    enterMainApp();
    showToast(`Chào mừng ${currentUser.displayName} quay trở lại!`, 'success');
};

window.handleRegister = async function(e) {
    e.preventDefault();
    const displayName = document.getElementById('reg-displayname').value.trim().replace(/\s+/g, ' ');
    const username = document.getElementById('reg-username').value.trim().toLowerCase();
    const password = document.getElementById('reg-password').value;

    if (appUsers.some(u => (u.username || '').trim().toLowerCase() === username)) {
        showToast('Tên tài khoản này đã được sử dụng, vui lòng chọn tên khác!', 'error');
        return;
    }

    if (appUsers.some(u => (u.displayName || '').trim().replace(/\s+/g, ' ').toLowerCase() === displayName.toLowerCase())) {
        showToast('Tên hiển thị này đã tồn tại, vui lòng chọn tên hiển thị khác!', 'error');
        return;
    }

    const detectedIp = currentClientIp || (await fetchClientIp()) || 'Chưa ghi nhận';
    if (detectedIp && detectedIp !== 'Chưa ghi nhận') currentClientIp = detectedIp;

    isKickedByNewSession = false;
    currentSessionToken = generateSessionToken();
    const newUser = {
        id: 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        username,
        displayName,
        password,
        role: 'user',
        permissions: { accounts: false, moderation: false, content: false },
        locked: false,
        activeSessionId: currentSessionToken,
        lastIp: detectedIp,
        createdAt: new Date().toISOString()
    };

    await saveUserDoc(newUser);
    currentUser = newUser;
    safeStorage.set(LS_KEYS.SESSION, { userId: currentUser.id, sessionToken: currentSessionToken });
    broadcastSessionUpdate(currentUser.id, currentSessionToken);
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
    ruleQuizState = {};
    currentUser = null;
    window.currentTopicId = null;
    currentSessionToken = null;
    if (!kicked) {
        isKickedByNewSession = false;
        safeStorage.remove(LS_KEYS.SESSION);
    }
    document.getElementById('login-form').reset();
    showAuthScreen();
    if (kicked && reason) {
        showSessionAlertBanner(reason);
        showToast(reason, 'error');
    }
};

function syncSessionAcrossTabs() {
    if (!currentUser || isKickedByNewSession) return;
    const latestUser = appUsers.find(u => u.id === currentUser.id);
    if (latestUser) {
        enforceSingleActiveSession(latestUser);
    }
}

window.addEventListener('storage', (e) => {
    if (e.key === LS_KEYS.USERS || e.key === LS_KEYS.SESSION) {
        const latestUsers = safeStorage.get(LS_KEYS.USERS);
        if (Array.isArray(latestUsers) && latestUsers.length > 0) {
            appUsers = latestUsers;
        }
        syncSessionAcrossTabs();
    }
});

setInterval(syncSessionAcrossTabs, 2000);

function enterMainApp() {
    document.getElementById('auth-screen').classList.add('hidden');
    const shell = document.getElementById('app-shell');
    shell.classList.remove('hidden');
    shell.classList.add('flex');
    updateNavbarUser();
    loadUserRuleQuizState();

    const isAdmin = isAdminUser(currentUser);
    syncRoleNavigationAndGuards(false);

    const defaultView = isAdmin ? 'admin' : 'my-topics';
    navigateTo(defaultView);
    autoStartChillMusicIfEnabled();

    // Mở nhanh chủ đề nếu link có tham số ?share=CODE
    try {
        const params = new URLSearchParams(window.location.search);
        const shareCode = (params.get('share') || '').trim().toUpperCase();
        if (shareCode) {
            const matched = appTopics.find(t => (t.shareCode || '').toUpperCase() === shareCode);
            if (matched) {
                openTopicDetail(matched.id);
            }
        }
    } catch (err) {
        console.warn('Share query check error:', err);
    }
}

function updateNavbarUser() {
    if (!currentUser) return;
    const avatarEl = document.getElementById('user-avatar');
    const nameEl = document.getElementById('user-display-name');
    const roleEl = document.getElementById('user-role-badge');
    renderAvatarElement(avatarEl, currentUser);
    if (nameEl) nameEl.textContent = currentUser.displayName || currentUser.username;
    if (roleEl) {
        roleEl.textContent = getUserRoleSummaryText(currentUser);
    }
}

window.goHome = function() {
    if (!currentUser) return;
    navigateTo(currentUser.role === 'admin' ? 'admin' : 'my-topics');
};

window.navigateTo = function(viewName) {
    if (!currentUser) return;
    if (typeof cancelReviewIntro === 'function') cancelReviewIntro();
    if (viewName !== 'fill' && typeof clearFillAutoNextTimer === 'function') {
        clearFillAutoNextTimer();
    }
    if (!['matching', 'fill'].includes(viewName) && typeof stopReviewTimer === 'function') {
        stopReviewTimer();
    }
    if (viewName === 'admin' && !canAccessAdminPanel(currentUser)) {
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
    if (viewName === 'my-topics' && currentUser.role === 'admin') {
        viewName = 'admin';
    }
    const practiceViews = ['flashcard', 'matching', 'fill'];
    if (currentView !== viewName && !practiceViews.includes(currentView)) {
        previousView = currentView;
    }
    currentView = viewName;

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
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

function refreshCurrentView() {
    if (!currentUser) return;
    if (currentView === 'my-topics') renderMyTopics();
    else if (currentView === 'community') renderCommunityTopics();
    else if (currentView === 'author-profile' && window.currentAuthorId) renderAuthorProfile(window.currentAuthorId, currentAuthorFallbackName);
    else if (currentView === 'rules') renderEnglishRules();
    else if (currentView === 'profile') renderProfileView();
    else if (currentView === 'topic-detail' && currentTopicId) renderTopicDetail(currentTopicId);
    else if (currentView === 'admin') renderAdminDashboard();
}

// ============================================================
// 4. MY TOPICS & TOPIC CRUD
// ============================================================
window.renderMyTopics = function renderMyTopics() {
    const grid = document.getElementById('my-topics-grid');
    if (!grid || !currentUser) return;

    const keyword = (document.getElementById('my-topics-search')?.value || '').trim().toLowerCase();
    const mine = appTopics.filter(t => {
        if (t.ownerId !== currentUser.id) return false;
        if (!keyword) return true;
        return (t.title || '').toLowerCase().includes(keyword) ||
            (t.description || '').toLowerCase().includes(keyword) ||
            (t.shareCode || '').toLowerCase().includes(keyword);
    });

    if (mine.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full bg-white rounded-3xl p-10 border border-dashed border-slate-300 text-center">
                <div class="w-14 h-14 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center text-2xl mx-auto mb-3">
                    <i class="fa-solid fa-folder-plus"></i>
                </div>
                <h3 class="text-base font-bold text-slate-800">Chưa có chủ đề nào</h3>
                <p class="text-sm text-slate-500 mt-1 mb-4">Hãy tạo bộ từ vựng đầu tiên của bạn để bắt đầu học Flashcard, Ôn tập & Điền từ.</p>
                <button onclick="openTopicModal()" class="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all">
                    <i class="fa-solid fa-plus mr-1.5"></i> Tạo chủ đề mới
                </button>
            </div>
        `;
        return;
    }

    grid.innerHTML = mine.map(t => renderTopicCard(t, true)).join('');
}

function renderTopicCard(topic, isOwnerView) {
    const wordCount = (topic.words || []).length;
    const progressKey = currentUser ? `${currentUser.id}_${topic.id}` : '';
    const statuses = (progressKey && appProgress[progressKey]) ? appProgress[progressKey] : {};
    const knownCount = Object.values(statuses).filter(s => s === 'known').length;
    const pct = wordCount > 0 ? Math.round((knownCount / wordCount) * 100) : 0;

    return `
        <div class="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-brand-200 transition-all flex flex-col justify-between">
            <div>
                <div class="flex items-start justify-between gap-2 mb-3">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="px-2.5 py-1 rounded-lg text-[11px] font-bold ${topic.isPublic ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}">
                            <i class="fa-solid ${topic.isPublic ? 'fa-globe' : 'fa-lock'} mr-1"></i>${topic.isPublic ? 'Công khai' : 'Riêng tư'}
                        </span>
                        ${topic.shareCode ? `<span class="px-2 py-1 rounded-lg text-[11px] font-mono font-semibold bg-brand-50 text-brand-700">${escapeHtml(topic.shareCode)}</span>` : ''}
                    </div>
                    ${isOwnerView ? `
                        <div class="flex items-center gap-1">
                            <button onclick="openShareModal('${topic.id}')" class="p-2 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-brand-50 transition-colors" title="Chia sẻ">
                                <i class="fa-solid fa-share-nodes text-xs"></i>
                            </button>
                            <button onclick="openTopicModal('${topic.id}')" class="p-2 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors" title="Sửa chủ đề">
                                <i class="fa-solid fa-pen text-xs"></i>
                            </button>
                            <button onclick="confirmDeleteTopic('${topic.id}')" class="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors" title="Xóa chủ đề">
                                <i class="fa-solid fa-trash text-xs"></i>
                            </button>
                        </div>
                    ` : (hasPerm('moderation') ? `
                        <div class="flex items-center gap-1">
                            <button onclick="confirmDeleteTopic('${topic.id}')" class="p-2 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors" title="Kiểm duyệt: Xóa chủ đề">
                                <i class="fa-solid fa-trash text-xs"></i>
                            </button>
                        </div>
                    ` : '')}
                </div>

                <h3 onclick="openTopicDetail('${topic.id}')" class="text-lg font-extrabold text-slate-900 hover:text-brand-600 cursor-pointer transition-colors line-clamp-1">
                    ${escapeHtml(topic.title)}
                </h3>
                <p class="text-xs text-slate-500 mt-1 line-clamp-2 min-h-[2rem]">
                    ${escapeHtml(topic.description || 'Chưa có mô tả cho chủ đề này.')}
                </p>

                <div class="flex items-center justify-between text-xs font-semibold text-slate-500 mt-4 mb-1.5">
                    <span><i class="fa-solid fa-layer-group text-brand-500 mr-1"></i>${wordCount} từ vựng</span>
                    <span>${isOwnerView? `Đã thuộc: ${pct}%`: `Tác giả: <button type="button" onclick="openAuthorProfile('${escapeJs(topic.ownerId || '')}', '${escapeJs(topic.ownerName || 'Ẩn danh')}')" class="text-brand-600 hover:text-brand-700 hover:underline font-bold transition-colors">${escapeHtml(topic.ownerName || 'Ẩn danh')}</button>`}</span>
                </div>
                ${isOwnerView ? `
                    <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-4">
                        <div class="h-full bg-emerald-500 transition-all duration-300" style="width: ${pct}%"></div>
                    </div>
                ` : '<div class="mb-4"></div>'}
            </div>

            <div class="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                <button onclick="openTopicDetail('${topic.id}')" class="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5">
                    <i class="fa-solid fa-list"></i> Từ vựng
                </button>
                <button onclick="startFlashcard('${topic.id}')" class="py-2 px-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5">
                    <i class="fa-solid fa-clone"></i> Flashcard
                </button>
                <button onclick="startMatchingReview('${topic.id}')" class="py-2 px-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5">
                    <i class="fa-solid fa-list-check"></i> Ôn tập
                </button>
                <button onclick="startFillWordMode('${topic.id}')" class="py-2 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5">
                    <i class="fa-solid fa-pen-to-square"></i> Điền từ
                </button>
            </div>
        </div>
    `;
}

window.openTopicModal = function(topicId = null) {
    if (!topicId && currentUser && currentUser.role === 'admin') {
        showToast('Tài khoản Admin không được tạo chủ đề. Chỉ tài khoản thường mới có quyền tạo chủ đề!', 'error');
        return;
    }
    const modal = document.getElementById('topic-modal');
    const titleEl = document.getElementById('topic-modal-title');
    const idInput = document.getElementById('topic-modal-id');
    const nameInput = document.getElementById('topic-modal-name');
    const descInput = document.getElementById('topic-modal-desc');
    const pubInput = document.getElementById('topic-modal-public');

    if (topicId) {
        const topic = appTopics.find(t => t.id === topicId);
        if (!topic) return;
        if (topic.ownerId !== currentUser?.id && !isAdminUser()) {
            showToast('Bạn không có quyền chỉnh sửa chủ đề này!', 'error');
            return;
        }
        titleEl.textContent = 'Chỉnh sửa chủ đề';
        idInput.value = topic.id;
        nameInput.value = topic.title || '';
        descInput.value = topic.description || '';
        pubInput.checked = !!topic.isPublic;
    } else {
        titleEl.textContent = 'Tạo chủ đề mới';
        idInput.value = '';
        nameInput.value = '';
        descInput.value = '';
        pubInput.checked = false;
    }

    modal.classList.remove('hidden');
    nameInput.focus();
};

window.handleSaveTopic = async function(e) {
    e.preventDefault();
    if (!currentUser) return;

    const idVal = document.getElementById('topic-modal-id').value.trim();
    const title = document.getElementById('topic-modal-name').value.trim();
    const description = document.getElementById('topic-modal-desc').value.trim();
    const isPublic = document.getElementById('topic-modal-public').checked;

    if (!title) return;

    if (idVal) {
        const existing = appTopics.find(t => t.id === idVal);
        if (!existing) return;
        if (existing.ownerId !== currentUser.id && !isAdminUser()) {
            showToast('Bạn không có quyền sửa chủ đề này!', 'error');
            return;
        }
        await saveTopicDoc({
            ...existing,
            title,
            description,
            isPublic
        });
        showToast('Đã cập nhật chủ đề!', 'success');
    } else {
        if (currentUser.role === 'admin') {
            showToast('Tài khoản Admin không được tạo chủ đề mới!', 'error');
            closeModal('topic-modal');
            return;
        }
        const newTopic = {
            id: 'topic_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            title,
            description,
            ownerId: currentUser.id,
            ownerName: currentUser.displayName,
            isPublic,
            shareCode: 'VOC-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
            createdAt: new Date().toISOString(),
            words: []
        };
        await saveTopicDoc(newTopic);
        showToast(`Đã tạo chủ đề "${title}"!`, 'success');
    }

    closeModal('topic-modal');
    refreshCurrentView();
};

window.confirmDeleteTopic = function(topicId) {
    const topic = appTopics.find(t => t.id === topicId);
    if (!topic) return;
    const isOwner = currentUser && topic.ownerId === currentUser.id;
    if (!isOwner && !hasPerm('moderation')) {
        showToast('Bạn không có quyền Kiểm duyệt để xóa chủ đề này!', 'error');
        return;
    }
    openConfirmModal(
        'Xóa chủ đề?',
        `Bạn có chắc chắn muốn xóa chủ đề "${topic.title}" cùng toàn bộ ${((topic.words || []).length)} từ vựng bên trong?`,
        async () => {
            await deleteTopicDoc(topicId);
            if (currentTopicId === topicId && currentView === 'topic-detail') {
                navigateTo(previousView || 'my-topics');
            } else {
                refreshCurrentView();
            }
            showToast('Đã xóa chủ đề.', 'success');
        }
    );
};

// ============================================================
// 5. COMMUNITY TOPICS & SHARE CODE
// ============================================================
window.renderCommunityTopics = function renderCommunityTopics() {
    const grid = document.getElementById('community-grid');
    if (!grid) return;

    const keyword = (document.getElementById('community-search')?.value || '').trim().toLowerCase();
    const publicTopics = appTopics.filter(t => {
        if (!t.isPublic) return false;
        if (!keyword) return true;
        return (t.title || '').toLowerCase().includes(keyword) ||
            (t.description || '').toLowerCase().includes(keyword) ||
            (t.ownerName || '').toLowerCase().includes(keyword) ||
            (t.shareCode || '').toLowerCase().includes(keyword);
    });

    if (publicTopics.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full bg-white rounded-3xl p-10 border border-slate-200/80 text-center">
                <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl mx-auto mb-3">
                    <i class="fa-solid fa-globe"></i>
                </div>
                <p class="text-sm font-semibold text-slate-600">Không tìm thấy chủ đề công khai phù hợp.</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = publicTopics.map(t => renderTopicCard(t, false)).join('');
}
window.openAuthorProfile = function(authorId, fallbackName = 'Ẩn danh') {
    if (!authorId) {
        showToast('Không tìm thấy thông tin tác giả này!', 'info');
        return;
    }
    window.currentAuthorId = authorId;
    currentAuthorFallbackName = fallbackName || 'Ẩn danh';
    navigateTo('author-profile');
};

function renderAuthorProfile(authorId, fallbackName = 'Ẩn danh') {
    const authorUser = appUsers.find(u => u.id === authorId) || null;
    const displayName = authorUser?.displayName || fallbackName || 'Ẩn danh';
    const isAdmin = authorUser?.role === 'admin';
    const isSelf = Boolean(currentUser && authorId === currentUser.id);

    renderAvatarElement(document.getElementById('author-profile-avatar'), authorUser || { displayName });
    document.getElementById('author-profile-name').textContent = displayName;
    document.getElementById('author-profile-role').textContent = authorUser ? getUserRoleSummaryText(authorUser) : 'Học viên';
    document.getElementById('author-topics-heading-name').textContent = displayName;

    const authorBio = (authorUser?.bio || '').trim();
    const authorBioEl = document.getElementById('author-profile-bio');
    if (authorBioEl) {
        authorBioEl.textContent = authorBio ? `“${authorBio}”` : '';
        authorBioEl.classList.toggle('hidden', !authorBio);
    }
    const editSelfBtn = document.getElementById('btn-author-edit-self');
    if (editSelfBtn) editSelfBtn.classList.toggle('hidden', !isSelf);

    const publicTopics = appTopics.filter(t => t.ownerId === authorId && t.isPublic);
    const totalWords = publicTopics.reduce((sum, t) => sum + ((t.words || []).length), 0);

    document.getElementById('author-stat-topics').textContent = publicTopics.length;
    document.getElementById('author-stat-words').textContent = totalWords;

    let joinedText = '—';
    if (authorUser?.createdAt) {
        const d = new Date(authorUser.createdAt);
        if (!isNaN(d.getTime())) {
            joinedText = d.toLocaleDateString('vi-VN');
        }
    }
    document.getElementById('author-stat-joined').textContent = joinedText;

    const grid = document.getElementById('author-topics-grid');
    if (!grid) return;

    if (publicTopics.length === 0) {
        grid.innerHTML = `
            <div class="col-span-full bg-white rounded-3xl p-10 border border-slate-200/80 text-center">
                <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl mx-auto mb-3">
                    <i class="fa-solid fa-folder-open"></i>
                </div>
                <p class="text-sm font-semibold text-slate-600">Tác giả này chưa chia sẻ chủ đề công khai nào.</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = publicTopics.map(t => renderTopicCard(t, false)).join('');
}

window.handleOpenByShareCode = function(e) {
    e.preventDefault();
    const input = document.getElementById('share-code-input');
    const code = (input?.value || '').trim().toUpperCase();
    if (!code) {
        showToast('Vui lòng nhập mã chia sẻ!', 'info');
        return;
    }
    const found = appTopics.find(t => (t.shareCode || '').toUpperCase() === code);
    if (!found) {
        showToast(`Không tìm thấy chủ đề nào với mã "${code}"!`, 'error');
        return;
    }
    openTopicDetail(found.id);
};

// ============================================================
// 6. TOPIC DETAIL, WORDS CRUD & DICTIONARY IPA
// ============================================================
window.openTopicDetail = function(topicId) {
    const topic = appTopics.find(t => t.id === topicId);
    if (!topic) {
        showToast('Không tìm thấy chủ đề!', 'error');
        return;
    }
    window.currentTopicId = topicId;
    const searchEl = document.getElementById('detail-word-search');
    if (searchEl) searchEl.value = '';
    const bulkBox = document.getElementById('bulk-add-box');
    if (bulkBox) bulkBox.classList.add('hidden');
    navigateTo('topic-detail');
};

window.goBackFromDetail = function() {
    const target = (previousView && previousView !== 'topic-detail') ? previousView : (currentUser?.role === 'admin' ? 'admin' : 'my-topics');
    navigateTo(target);
};

window.renderTopicDetail = function(topicId) {
    const topic = appTopics.find(t => t.id === topicId);
    if (!topic || !currentUser) return;

    const isOwner = topic.ownerId === currentUser.id;
    const isAdmin = isAdminUser();
    const canModerate = hasPerm('moderation');
    const canEdit = isOwner || isAdmin;
    const canDeleteTopic = isOwner || canModerate;
    const canDeleteWord = isOwner || canModerate;

    const visBadge = document.getElementById('detail-visibility-badge');
    visBadge.className = `px-2.5 py-1 rounded-lg text-xs font-bold ${topic.isPublic ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`;
    visBadge.innerHTML = `<i class="fa-solid ${topic.isPublic ? 'fa-globe' : 'fa-lock'} mr-1"></i>${topic.isPublic ? 'Công khai' : 'Riêng tư'}`;

    document.getElementById('detail-code-badge').textContent = `Mã: ${topic.shareCode || 'N/A'}`;
    document.getElementById('detail-author-badge').innerHTML = `Tác giả: <button type="button" onclick="openAuthorProfile('${escapeJs(topic.ownerId || '')}', '${escapeJs(topic.ownerName || 'Ẩn danh')}')" class="text-brand-600 hover:text-brand-700 hover:underline font-bold transition-colors">${escapeHtml(topic.ownerName || 'Ẩn danh')}</button>`;
    document.getElementById('detail-title').textContent = topic.title || '';
    document.getElementById('detail-desc').textContent = topic.description || 'Chưa có mô tả cho chủ đề này.';

    document.getElementById('detail-share-btn').classList.toggle('hidden', !canEdit);
    document.getElementById('detail-edit-topic-btn').classList.toggle('hidden', !canEdit);
    const delTopicBtn = document.getElementById('detail-delete-topic-btn');
    if (delTopicBtn) delTopicBtn.classList.toggle('hidden', !canDeleteTopic);
    document.getElementById('detail-clone-btn').classList.toggle('hidden', isOwner || isAdmin);
    document.getElementById('add-word-panel').classList.toggle('hidden', !canEdit);

    const allWords = topic.words || [];
    const keyword = (document.getElementById('detail-word-search')?.value || '').trim().toLowerCase();
    const words = keyword
        ? allWords.filter(w =>
            (w.en || '').toLowerCase().includes(keyword) ||
            (w.vi || '').toLowerCase().includes(keyword) ||
            (w.pos || '').toLowerCase().includes(keyword)
        )
        : allWords;

    document.getElementById('detail-word-count').textContent = keyword ? `${words.length}/${allWords.length}` : allWords.length;

    const bulkBtn = document.getElementById('btn-bulk-ipa');
    const missingCount = allWords.filter(w => !w.phonetic?.trim() || !w.pos?.trim()).length;
    if (canEdit && missingCount > 0) {
        bulkBtn.classList.remove('hidden');
        document.getElementById('btn-bulk-ipa-text').textContent = `Tự điền IPA & Từ loại (${missingCount} từ thiếu)`;
    } else {
        bulkBtn.classList.add('hidden');
    }

    const listEl = document.getElementById('detail-words-list');
    if (words.length === 0) {
        listEl.innerHTML = `
            <div class="p-10 text-center text-sm text-slate-400">
                ${keyword
                    ? `Không tìm thấy từ nào khớp với "${escapeHtml(keyword)}".`
                    : `Chưa có từ vựng nào trong chủ đề này.${canEdit ? ' Hãy thêm từ mới ở khung phía trên nhé!' : ''}`}
            </div>
        `;
        return;
    }

    listEl.innerHTML = words.map((w, idx) => `
        <div class="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
            <div class="flex items-start sm:items-center gap-3.5 min-w-0">
                <span class="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                    ${idx + 1}
                </span>
                <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="font-extrabold text-slate-900 text-base">${escapeHtml(w.en)}</span>
                        ${w.pos ? `<span class="text-[11px] font-bold text-violet-700 bg-violet-50 border border-violet-200/70 px-2 py-0.5 rounded-md">${escapeHtml(w.pos)}</span>` : ''}
                        ${w.phonetic ? `<span class="font-mono text-xs text-brand-600 bg-brand-50 px-2 py-0.5 rounded-md">${escapeHtml(w.phonetic)}</span>` : ''}
                    </div>
                    <div class="text-sm text-slate-600 mt-0.5">${escapeHtml(w.vi)}</div>
                </div>
            </div>

            <div class="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                <button onclick="speakWordById('${w.id}')" class="p-2 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-600 transition-colors" title="Nghe phát âm">
                    <i class="fa-solid fa-volume-high text-xs"></i>
                </button>
                ${canEdit ? `
                    <button onclick="openEditWordModal('${w.id}')" class="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors" title="Sửa từ">
                        <i class="fa-solid fa-pen text-xs"></i>
                    </button>
                ` : ''}
                ${canDeleteWord ? `
                    <button onclick="deleteWord('${w.id}')" class="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors" title="Xóa từ">
                        <i class="fa-solid fa-trash text-xs"></i>
                    </button>
                ` : ''}
            </div>
        </div>
    `).join('');
};

window.cloneTopic = async function(topicId) {
    if (!currentUser) return;
    if (currentUser.role === 'admin') {
        showToast('Tài khoản Admin không thể lưu bản sao để tạo chủ đề cá nhân!', 'error');
        return;
    }
    const src = appTopics.find(t => t.id === topicId);
    if (!src) return;

    const copied = {
        id: 'topic_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title: `${src.title} (Bản sao)`,
        description: src.description || '',
        ownerId: currentUser.id,
        ownerName: currentUser.displayName,
        isPublic: false,
        shareCode: 'VOC-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
        createdAt: new Date().toISOString(),
        words: (src.words || []).map(w => ({
            ...w,
            id: 'w_' + Math.random().toString(36).slice(2, 8)
        }))
    };

    await saveTopicDoc(copied);
    showToast(`Đã lưu bản sao "${copied.title}" vào Chủ đề của tôi!`, 'success');
};

const POS_VI_MAP = {
    noun: 'Danh từ (n)',
    n: 'Danh từ (n)',
    verb: 'Động từ (v)',
    v: 'Động từ (v)',
    adjective: 'Tính từ (adj)',
    adj: 'Tính từ (adj)',
    adverb: 'Trạng từ (adv)',
    adv: 'Trạng từ (adv)',
    preposition: 'Giới từ (prep)',
    conjunction: 'Liên từ (conj)',
    pronoun: 'Đại từ (pron)',
    interjection: 'Thán từ (interj)',
    determiner: 'Từ hạn định (det)',
    exclamation: 'Thán từ (interj)'
};

function formatPosList(posKeys) {
    const mapped = [];
    for (const key of posKeys) {
        const label = POS_VI_MAP[String(key || '').toLowerCase()];
        if (label && !mapped.includes(label)) mapped.push(label);
        if (mapped.length >= 2) break;
    }
    return mapped.join(', ');
}

async function lookupSingleWordIPA(cleanWord) {
    let phonetic = '';
    let audio = '';
    const posSet = [];

    // 1) Nguồn chính: Free Dictionary API (có cả IPA, từ loại và file audio chuẩn)
    try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 4000);
        const res = await fetch(
            `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`,
            { signal: controller.signal }
        );
        clearTimeout(tid);
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
                for (const entry of data) {
                    if (!phonetic && entry.phonetic) phonetic = String(entry.phonetic).trim();
                    if (Array.isArray(entry.phonetics)) {
                        for (const p of entry.phonetics) {
                            if (!phonetic && p.text) phonetic = String(p.text).trim();
                            if (!audio && p.audio) audio = String(p.audio).trim();
                        }
                    }
                    if (Array.isArray(entry.meanings)) {
                        for (const m of entry.meanings) {
                            if (m && m.partOfSpeech) posSet.push(m.partOfSpeech);
                        }
                    }
                }
            }
        }
    } catch (err) {
        // Thử nguồn dự phòng bên dưới
    }

    // 2) Nguồn dự phòng: Datamuse CMUdict (có cả IPA và từ loại n/v/adj/adv)
    if (!phonetic || posSet.length === 0) {
        try {
            const controller = new AbortController();
            const tid = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(
                `https://api.datamuse.com/words?sp=${encodeURIComponent(cleanWord)}&md=pr&ipa=1&max=1`,
                { signal: controller.signal }
            );
            clearTimeout(tid);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data) && data.length > 0 && Array.isArray(data[0].tags)) {
                    const matchedWord = String(data[0].word || '').toLowerCase();
                    if (matchedWord === cleanWord) {
                        if (!phonetic) {
                            const ipaTag = data[0].tags.find(t => typeof t === 'string' && t.startsWith('ipa_pron:'));
                            if (ipaTag) {
                                const rawIpa = ipaTag.slice('ipa_pron:'.length).trim();
                                if (rawIpa) phonetic = `/${rawIpa}/`;
                            }
                        }
                        if (posSet.length === 0) {
                            for (const tag of data[0].tags) {
                                if (POS_VI_MAP[tag]) posSet.push(tag);
                            }
                        }
                    }
                }
            }
        } catch (err) {
            // Bỏ qua nếu không kết nối được
        }
    }

    if (phonetic && !phonetic.startsWith('/') && !phonetic.startsWith('[')) {
        phonetic = `/${phonetic}/`;
    }

    const pos = formatPosList(posSet);
    return {
        found: Boolean(phonetic || audio || pos),
        phonetic,
        audio,
        pos
    };
}

async function lookupDictionaryIPA(rawWord) {
    const tokens = String(rawWord || '')
        .trim()
        .split(/\s+/)
        .map(t => t.replace(/^[^a-zA-Z'-]+|[^a-zA-Z'-]+$/g, '').toLowerCase())
        .filter(Boolean)
        .slice(0, 6);

    if (tokens.length === 0) return { found: false, phonetic: '', audio: '', pos: '' };

    if (tokens.length === 1) {
        return await lookupSingleWordIPA(tokens[0]);
    }

    // Hỗ trợ cụm từ nhiều chữ (VD: pick up, job interview...)
    const results = await Promise.all(tokens.map(t => lookupSingleWordIPA(t)));
    const ipaParts = results
        .map(r => (r.phonetic || '').replace(/^\/+|\/+$/g, '').replace(/^\[|\]$/g, '').trim())
        .filter(Boolean);

    const combinedPhonetic = ipaParts.length > 0 ? `/${ipaParts.join(' ')}/` : '';
    return {
        found: Boolean(combinedPhonetic),
        phonetic: combinedPhonetic,
        audio: '',
        pos: 'Cụm từ (phrase)'
    };
}

function setIpaStatusUI(elId, type, message) {
    const el = document.getElementById(elId);
    if (!el) return;
    if (!type || !message) {
        el.className = 'hidden mt-2 text-xs font-medium flex items-center gap-1.5';
        el.textContent = '';
        return;
    }
    const styles = {
        loading: 'text-brand-600',
        success: 'text-emerald-600',
        warn: 'text-amber-600'
    };
    const icons = {
        loading: '<i class="fa-solid fa-spinner fa-spin"></i>',
        success: '<i class="fa-solid fa-circle-check"></i>',
        warn: '<i class="fa-solid fa-circle-info"></i>'
    };
    el.className = `mt-2 text-xs font-medium flex items-center gap-1.5 ${styles[type] || 'text-slate-500'}`;
    el.innerHTML = `${icons[type] || ''}<span>${escapeHtml(message)}</span>`;
}

async function lookupVietnameseMeaning(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return '';

    const formatVi = (str) => {
        const cleaned = String(str || '').trim().replace(/\s+/g, ' ');
        if (!cleaned) return '';
        return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    };

    // 1) Google Translate public endpoint (nhanh, chuẩn cho cả từ đơn & cụm từ)
    try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 4500);
        const res = await fetch(
            `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(text)}`,
            { signal: controller.signal }
        );
        clearTimeout(tid);
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && Array.isArray(data[0])) {
                const translated = data[0].map(item => (Array.isArray(item) ? item[0] : '')).join('').trim();
                if (translated) return formatVi(translated);
            }
        }
    } catch (err) {
        // Thử nguồn dự phòng bên dưới
    }

    // 2) Fallback: MyMemory API
    try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 4500);
        const res = await fetch(
            `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|vi`,
            { signal: controller.signal }
        );
        clearTimeout(tid);
        if (res.ok) {
            const data = await res.json();
            const translated = data?.responseData?.translatedText || '';
            if (translated && !translated.toUpperCase().includes('MYMEMORY WARNING')) {
                return formatVi(translated);
            }
        }
    } catch (err) {
        // Bỏ qua nếu mất mạng
    }

    return '';
}

window.onNewViManualInput = function() {
    const viVal = document.getElementById('new-word-vi').value.trim();
    isNewViManuallyEdited = viVal.length > 0;
};

window.onNewPhoneticManualInput = function() {
    const phonVal = document.getElementById('new-word-phonetic').value.trim();
    isNewPhoneticManuallyEdited = phonVal.length > 0;
};

window.onNewPosManualInput = function() {
    const posVal = document.getElementById('new-word-pos').value.trim();
    isNewPosManuallyEdited = posVal.length > 0;
};

window.onNewWordInput = function() {
    clearTimeout(newWordDebounceTimer);
    const word = document.getElementById('new-word-en').value.trim();
    if (!word) {
        setIpaStatusUI('new-ipa-status', null);
        if (!isNewViManuallyEdited) document.getElementById('new-word-vi').value = '';
        if (!isNewPhoneticManuallyEdited) document.getElementById('new-word-phonetic').value = '';
        if (!isNewPosManuallyEdited) document.getElementById('new-word-pos').value = '';
        document.getElementById('new-word-audio').value = '';
        return;
    }
    newWordDebounceTimer = setTimeout(() => {
        fetchNewWordIPA(true);
    }, 500);
};

window.fetchNewWordIPA = async function(isAuto = false) {
    const word = document.getElementById('new-word-en').value.trim();
    if (!word) {
        if (!isAuto) showToast('Vui lòng nhập từ tiếng Anh trước!', 'info');
        return;
    }
    setIpaStatusUI('new-ipa-status', 'loading', `Đang tự động dịch nghĩa, từ loại & phiên âm cho "${word}"...`);

    const [ipaResult, viMeaning] = await Promise.all([
        lookupDictionaryIPA(word),
        lookupVietnameseMeaning(word)
    ]);

    if (document.getElementById('new-word-en').value.trim() !== word) return;

    const viInput = document.getElementById('new-word-vi');
    const phonInput = document.getElementById('new-word-phonetic');
    const posInput = document.getElementById('new-word-pos');
    let filledVi = false;
    let filledIpa = false;
    let filledPos = false;

    if (viMeaning && (!isAuto || !isNewViManuallyEdited || !viInput.value.trim())) {
        viInput.value = viMeaning;
        isNewViManuallyEdited = false;
        filledVi = true;
    }

    if (ipaResult.pos && (!isAuto || !isNewPosManuallyEdited || !posInput.value.trim())) {
        posInput.value = ipaResult.pos;
        isNewPosManuallyEdited = false;
        filledPos = true;
    } else if (!ipaResult.pos && !isNewPosManuallyEdited) {
        posInput.value = '';
    }

    if (ipaResult.found && ipaResult.phonetic) {
        if (!isAuto || !isNewPhoneticManuallyEdited || !phonInput.value.trim()) {
            phonInput.value = ipaResult.phonetic;
            isNewPhoneticManuallyEdited = false;
            filledIpa = true;
        }
        document.getElementById('new-word-audio').value = ipaResult.audio || '';
    } else {
        if (!isNewPhoneticManuallyEdited) {
            phonInput.value = '';
        }
        document.getElementById('new-word-audio').value = ipaResult.audio || '';
    }

    if (filledVi || filledIpa || filledPos) {
        const parts = [];
        if (filledPos) parts.push(`từ loại "${ipaResult.pos}"`);
        if (filledVi) parts.push(`nghĩa "${viMeaning}"`);
        if (filledIpa) parts.push(`IPA ${ipaResult.phonetic}`);
        if (ipaResult.audio) parts.push('âm thanh chuẩn');
        setIpaStatusUI('new-ipa-status', 'success', `Đã tự động điền ${parts.join(', ')}!`);
    } else {
        setIpaStatusUI('new-ipa-status', 'warn', 'Không tra được tự động — bạn có thể tự nhập nghĩa, từ loại và phiên âm bình thường.');
    }
};

window.onEditWordInput = function() {
    clearTimeout(editWordDebounceTimer);
    const word = document.getElementById('edit-word-en').value.trim();
    if (!word) return;
    editWordDebounceTimer = setTimeout(() => {
        fetchEditWordIPA(true);
    }, 600);
};

window.fetchEditWordIPA = async function(isAuto = false) {
    const word = document.getElementById('edit-word-en').value.trim();
    if (!word) {
        if (!isAuto) showToast('Vui lòng nhập từ tiếng Anh!', 'info');
        return;
    }
    setIpaStatusUI('edit-ipa-status', 'loading', `Đang tra phiên âm cho "${word}"...`);
    const result = await lookupDictionaryIPA(word);
    if (document.getElementById('edit-word-en').value.trim() !== word) return;

    if (result.found) {
        if (result.phonetic) document.getElementById('edit-word-phonetic').value = result.phonetic;
        if (result.pos) document.getElementById('edit-word-pos').value = result.pos;
        document.getElementById('edit-word-audio').value = result.audio || '';
        setIpaStatusUI('edit-ipa-status', 'success', `Đã cập nhật ${result.pos ? result.pos + ', ' : ''}phiên âm ${result.phonetic || ''}${result.audio ? ' & âm thanh chuẩn' : ''}!`);
    } else {
        setIpaStatusUI('edit-ipa-status', 'warn', 'Không tìm thấy trong từ điển — bạn vẫn có thể tự nhập phiên âm.');
    }
};

window.bulkFillMissingIPA = async function() {
    const topic = appTopics.find(t => t.id === currentTopicId);
    if (!topic || !topic.words) return;

    const btn = document.getElementById('btn-bulk-ipa');
    const btnText = document.getElementById('btn-bulk-ipa-text');
    const missingIndices = topic.words
        .map((w, idx) => (!w.phonetic?.trim() || !w.pos?.trim()) ? idx : -1)
        .filter(idx => idx !== -1);

    if (missingIndices.length === 0) {
        showToast('Tất cả các từ trong chủ đề đều đã đủ IPA và Từ loại!', 'info');
        return;
    }

    btn.disabled = true;
    btn.classList.add('opacity-70', 'cursor-wait');

    const updatedWords = [...topic.words];
    let filledCount = 0;

    for (let i = 0; i < missingIndices.length; i++) {
        const idx = missingIndices[i];
        const w = updatedWords[idx];
        btnText.textContent = `Đang tra cứu ${i + 1}/${missingIndices.length}...`;
        const res = await lookupDictionaryIPA(w.en);
        if (res.found && (res.phonetic || res.audio || res.pos)) {
            const hadChange = (!w.phonetic?.trim() && res.phonetic) || (!w.pos?.trim() && res.pos);
            updatedWords[idx] = {
                ...w,
                pos: w.pos?.trim() || res.pos || '',
                phonetic: w.phonetic?.trim() || res.phonetic || '',
                audio: w.audio?.trim() || res.audio || ''
            };
            if (hadChange) filledCount++;
        }
    }

    await saveTopicDoc({ ...topic, words: updatedWords });
    btn.disabled = false;
    btn.classList.remove('opacity-70', 'cursor-wait');
    renderTopicDetail(currentTopicId);

    showToast(
        filledCount > 0
            ? `Đã tự động bổ sung IPA & Từ loại cho ${filledCount}/${missingIndices.length} từ!`
            : 'Không tìm thấy thêm dữ liệu mới cho các từ còn thiếu.',
        filledCount > 0 ? 'success' : 'info'
    );
};

window.toggleBulkAddPanel = function() {
    const box = document.getElementById('bulk-add-box');
    if (!box) return;
    box.classList.toggle('hidden');
    if (!box.classList.contains('hidden')) {
        document.getElementById('bulk-words-textarea')?.focus();
    }
};

window.handleBulkAddWords = async function() {
    const topic = appTopics.find(t => t.id === currentTopicId);
    if (topic && topic.ownerId !== currentUser?.id && !isAdminUser()) {
        showToast('Bạn không có quyền thêm từ vào chủ đề này!', 'error');
        return;
    }
    const textarea = document.getElementById('bulk-words-textarea');
    const progressEl = document.getElementById('bulk-add-progress');
    const submitBtn = document.getElementById('btn-submit-bulk-add');
    if (!topic || !textarea) return;

    const lines = textarea.value
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);

    if (lines.length === 0) {
        showToast('Hãy dán ít nhất 1 từ tiếng Anh vào ô trước!', 'info');
        return;
    }

    submitBtn.disabled = true;
    submitBtn.classList.add('opacity-70', 'cursor-wait');
    const addedWords = [];

    for (let i = 0; i < lines.length; i++) {
        progressEl.textContent = `Đang tra cứu từ ${i + 1}/${lines.length}...`;
        const parts = lines[i].split(/\s*[-:|]\s*/);
        const en = (parts[0] || '').trim();
        const vi = parts.slice(1).join(' - ').trim();
        if (!en) continue;

        const [ipaRes, autoVi] = await Promise.all([
            lookupDictionaryIPA(en),
            vi ? Promise.resolve(vi) : lookupVietnameseMeaning(en)
        ]);

        addedWords.push({
            id: 'w_' + Date.now() + '_' + i + '_' + Math.random().toString(36).slice(2, 5),
            en,
            pos: ipaRes.pos || '',
            vi: vi || autoVi || '(chưa có nghĩa)',
            phonetic: ipaRes.phonetic || '',
            audio: ipaRes.audio || ''
        });
    }

    if (addedWords.length > 0) {
        await saveTopicDoc({ ...topic, words: [...(topic.words || []), ...addedWords] });
    }

    textarea.value = '';
    progressEl.textContent = '';
    submitBtn.disabled = false;
    submitBtn.classList.remove('opacity-70', 'cursor-wait');
    document.getElementById('bulk-add-box').classList.add('hidden');
    renderTopicDetail(currentTopicId);
    showToast(`Đã thêm nhanh ${addedWords.length} từ vựng vào chủ đề!`, 'success');
};

window.handleAddWord = async function(e) {
    e.preventDefault();
    const topic = appTopics.find(t => t.id === currentTopicId);
    if (!topic) return;
    if (topic.ownerId !== currentUser?.id && !isAdminUser()) {
        showToast('Bạn không có quyền thêm từ vào chủ đề này!', 'error');
        return;
    }

    const en = document.getElementById('new-word-en').value.trim();
    const pos = document.getElementById('new-word-pos').value.trim();
    const vi = document.getElementById('new-word-vi').value.trim();
    const phonetic = document.getElementById('new-word-phonetic').value.trim();
    const audio = document.getElementById('new-word-audio').value.trim();

    const newWord = {
        id: 'w_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        en,
        pos,
        vi,
        phonetic,
        audio
    };

    const updated = { ...topic, words: [...(topic.words || []), newWord] };
    await saveTopicDoc(updated);

    document.getElementById('new-word-en').value = '';
    document.getElementById('new-word-pos').value = '';
    document.getElementById('new-word-vi').value = '';
    document.getElementById('new-word-phonetic').value = '';
    document.getElementById('new-word-audio').value = '';
    isNewViManuallyEdited = false;
    isNewPhoneticManuallyEdited = false;
    isNewPosManuallyEdited = false;
    setIpaStatusUI('new-ipa-status', null);
    document.getElementById('new-word-en').focus();

    renderTopicDetail(currentTopicId);
    showToast(`Đã thêm từ "${en}"!`, 'success');
};

window.openEditWordModal = function(wordId) {
    const topic = appTopics.find(t => t.id === currentTopicId);
    if (!topic || (topic.ownerId !== currentUser?.id && !isAdminUser())) {
        showToast('Bạn không có quyền sửa từ trong chủ đề này!', 'error');
        return;
    }
    const word = (topic?.words || []).find(w => w.id === wordId);
    if (!word) return;

    document.getElementById('edit-word-id').value = word.id;
    document.getElementById('edit-word-en').value = word.en;
    document.getElementById('edit-word-pos').value = word.pos || '';
    document.getElementById('edit-word-vi').value = word.vi;
    document.getElementById('edit-word-phonetic').value = word.phonetic || '';
    document.getElementById('edit-word-audio').value = word.audio || '';
    setIpaStatusUI('edit-ipa-status', null);
    document.getElementById('word-modal').classList.remove('hidden');
};

window.handleUpdateWord = async function(e) {
    e.preventDefault();
    const topic = appTopics.find(t => t.id === currentTopicId);
    if (!topic) return;
    if (topic.ownerId !== currentUser?.id && !isAdminUser()) {
        showToast('Bạn không có quyền sửa từ trong chủ đề này!', 'error');
        return;
    }

    const wordId = document.getElementById('edit-word-id').value;
    const en = document.getElementById('edit-word-en').value.trim();
    const pos = document.getElementById('edit-word-pos').value.trim();
    const vi = document.getElementById('edit-word-vi').value.trim();
    const phonetic = document.getElementById('edit-word-phonetic').value.trim();
    const audio = document.getElementById('edit-word-audio').value.trim();

    const updatedWords = (topic.words || []).map(w => w.id === wordId ? { ...w, en, pos, vi, phonetic, audio } : w);
    await saveTopicDoc({ ...topic, words: updatedWords });
    closeModal('word-modal');
    renderTopicDetail(currentTopicId);
    showToast('Đã cập nhật từ vựng!', 'success');
};

window.deleteWord = async function(wordId) {
    const topic = appTopics.find(t => t.id === currentTopicId);
    if (!topic) return;
    const isOwner = currentUser && topic.ownerId === currentUser.id;
    if (!isOwner && !hasPerm('moderation')) {
        showToast('Bạn không có quyền Kiểm duyệt để xóa từ trong chủ đề này!', 'error');
        return;
    }
    const updatedWords = (topic.words || []).filter(w => w.id !== wordId);
    await saveTopicDoc({ ...topic, words: updatedWords });
    renderTopicDetail(currentTopicId);
    showToast('Đã xóa từ vựng.', 'info');
};

// ============================================================
// 7. SHARE MODAL & CLIPBOARD
// ============================================================
window.openShareModal = function(topicId) {
    const topic = appTopics.find(t => t.id === topicId);
    if (!topic) return;
    shareModalTopicId = topicId;

    document.getElementById('share-modal-public-toggle').checked = !!topic.isPublic;
    document.getElementById('share-modal-code').value = topic.shareCode || '';
    const baseUrl = window.location.origin + window.location.pathname;
    document.getElementById('share-modal-link').value = `${baseUrl}?share=${topic.shareCode}`;
    document.getElementById('share-modal').classList.remove('hidden');
};

window.toggleShareModalPublic = async function() {
    const topic = appTopics.find(t => t.id === shareModalTopicId);
    if (!topic) return;
    const isPublic = document.getElementById('share-modal-public-toggle').checked;
    await saveTopicDoc({ ...topic, isPublic });
    refreshCurrentView();
    showToast(isPublic ? 'Đã bật chia sẻ công khai lên Cộng đồng!' : 'Đã chuyển chủ đề sang Riêng tư.', 'success');
};

window.copyShareCode = function() {
    const code = document.getElementById('share-modal-code').value;
    copyToClipboard(code);
    showToast(`Đã sao chép mã chia sẻ: ${code}`, 'success');
};

window.copyShareLink = function() {
    const link = document.getElementById('share-modal-link').value;
    copyToClipboard(link);
    showToast('Đã sao chép đường dẫn chia sẻ!', 'success');
};

function copyToClipboard(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
        document.execCommand('copy');
    } catch (err) {
        console.error('Copy failed', err);
    }
    document.body.removeChild(textarea);
}

// ============================================================
// 8. FLASHCARD STUDY MODE (3D FLIP + SPEECH)
// ============================================================
window.startFlashcard = function(topicId) {
    const topic = appTopics.find(t => t.id === topicId);
    if (!topic || !topic.words || topic.words.length === 0) {
        showToast('Chủ đề này chưa có từ vựng để học Flashcard!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    const progressKey = currentUser ? `${currentUser.id}_${topicId}` : '';
    const savedStatuses = (progressKey && appProgress[progressKey]) ? { ...appProgress[progressKey] } : {};

    fcState = {
        words: [...topic.words],
        filteredIndices: topic.words.map((_, i) => i),
        currentIndex: 0,
        isFlipped: false,
        direction: 'en-to-vi',
        statuses: savedStatuses,
        reviewOnly: false
    };

    document.getElementById('fc-topic-title').textContent = topic.title;
    navigateTo('flashcard');
    renderFlashcard();
};

function renderFlashcard() {
    const indices = fcState.filteredIndices;
    if (indices.length === 0) return;

    const word = fcState.words[indices[fcState.currentIndex]];
    const cardInner = document.getElementById('fc-card-inner');
    cardInner.classList.toggle('is-flipped', fcState.isFlipped);

    const isEnFirst = fcState.direction === 'en-to-vi';
    document.getElementById('fc-dir-label').textContent = isEnFirst ? 'Anh → Việt' : 'Việt → Anh';

    // Front Face
    document.getElementById('fc-front-lang').textContent = isEnFirst ? 'Tiếng Anh' : 'Nghĩa tiếng Việt';
    document.getElementById('fc-front-text').textContent = isEnFirst ? word.en : word.vi;
    document.getElementById('fc-front-phonetic').textContent = isEnFirst ? (word.phonetic || '') : '';
    document.getElementById('fc-front-speak').classList.toggle('hidden', !isEnFirst);

    // Back Face
    document.getElementById('fc-back-lang').textContent = isEnFirst ? 'Nghĩa tiếng Việt' : 'Tiếng Anh';
    document.getElementById('fc-back-text').textContent = isEnFirst ? word.vi : word.en;
    document.getElementById('fc-back-phonetic').textContent = !isEnFirst ? (word.phonetic || '') : '';
    document.getElementById('fc-back-speak').classList.toggle('hidden', isEnFirst);

    const frontPosEl = document.getElementById('fc-front-pos');
    const backPosEl = document.getElementById('fc-back-pos');
    if (frontPosEl) {
        frontPosEl.textContent = word.pos || '';
        frontPosEl.classList.toggle('hidden', !(isEnFirst && word.pos));
    }
    if (backPosEl) {
        backPosEl.textContent = word.pos || '';
        backPosEl.classList.toggle('hidden', !(!isEnFirst && word.pos));
    }

    // Status Pill
    const status = fcState.statuses[word.id];
    const pill = document.getElementById('fc-status-pill');
    if (status === 'known') {
        pill.className = 'absolute top-5 right-6 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700';
        pill.innerHTML = '<i class="fa-solid fa-check mr-1"></i>Đã thuộc';
    } else if (status === 'review') {
        pill.className = 'absolute top-5 right-6 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700';
        pill.innerHTML = '<i class="fa-solid fa-rotate-right mr-1"></i>Cần ôn';
    } else {
        pill.className = 'hidden';
    }

    // Progress & Counters
    const knownCount = Object.values(fcState.statuses).filter(s => s === 'known').length;
    const reviewCount = Object.values(fcState.statuses).filter(s => s === 'review').length;

    document.getElementById('fc-current-idx').textContent = fcState.currentIndex + 1;
    document.getElementById('fc-total-count').textContent = indices.length;
    document.getElementById('fc-known-count').textContent = knownCount;
    document.getElementById('fc-review-count').textContent = reviewCount;

    const pct = Math.round(((fcState.currentIndex + 1) / indices.length) * 100);
    document.getElementById('fc-progress-bar').style.width = pct + '%';

    const filterBtn = document.getElementById('fc-filter-review-btn');
    if (reviewCount > 0 || fcState.reviewOnly) {
        filterBtn.classList.remove('hidden');
        filterBtn.textContent = fcState.reviewOnly ? 'Hiện tất cả thẻ' : `Chỉ ôn ${reviewCount} thẻ cần ôn`;
    } else {
        filterBtn.classList.add('hidden');
    }
}

window.flipCard = function() {
    fcState.isFlipped = !fcState.isFlipped;
    document.getElementById('fc-card-inner').classList.toggle('is-flipped', fcState.isFlipped);
};

window.nextCard = function() {
    if (fcState.currentIndex < fcState.filteredIndices.length - 1) {
        fcState.currentIndex++;
    } else {
        fcState.currentIndex = 0;
        showToast('Đã quay lại thẻ đầu tiên!', 'info');
    }
    fcState.isFlipped = false;
    renderFlashcard();
};

window.prevCard = function() {
    if (fcState.currentIndex > 0) {
        fcState.currentIndex--;
    } else {
        fcState.currentIndex = fcState.filteredIndices.length - 1;
    }
    fcState.isFlipped = false;
    renderFlashcard();
};

window.toggleFlashcardDirection = function() {
    fcState.direction = fcState.direction === 'en-to-vi' ? 'vi-to-en' : 'en-to-vi';
    fcState.isFlipped = false;
    renderFlashcard();
};

window.shuffleFlashcards = function() {
    for (let i = fcState.filteredIndices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [fcState.filteredIndices[i], fcState.filteredIndices[j]] = [fcState.filteredIndices[j], fcState.filteredIndices[i]];
    }
    fcState.currentIndex = 0;
    fcState.isFlipped = false;
    renderFlashcard();
    showToast('Đã xáo trộn thứ tự thẻ!', 'info');
};

window.markCardStatus = async function(status) {
    const word = fcState.words[fcState.filteredIndices[fcState.currentIndex]];
    fcState.statuses[word.id] = status;
    playSfx(status === 'known' ? 'correct' : 'tick');
    await saveProgressDoc(currentTopicId, fcState.statuses);
    const knownCount = Object.values(fcState.statuses).filter(s => s === 'known').length;
    if (status === 'known' && knownCount === fcState.words.length) {
        recordReviewHistory('Flashcard (Thuộc hết)', knownCount, fcState.words.length);
    }
    if (fcState.currentIndex < fcState.filteredIndices.length - 1) {
        fcState.currentIndex++;
        fcState.isFlipped = false;
    }
    renderFlashcard();
};

window.toggleReviewOnlyFilter = function() {
    fcState.reviewOnly = !fcState.reviewOnly;
    if (fcState.reviewOnly) {
        const reviewIndices = fcState.words
            .map((w, i) => fcState.statuses[w.id] === 'review' ? i : -1)
            .filter(i => i !== -1);
        if (reviewIndices.length === 0) {
            fcState.reviewOnly = false;
            showToast('Không có thẻ nào đánh dấu Cần ôn!', 'info');
            return;
        }
        fcState.filteredIndices = reviewIndices;
    } else {
        fcState.filteredIndices = fcState.words.map((_, i) => i);
    }
    fcState.currentIndex = 0;
    fcState.isFlipped = false;
    renderFlashcard();
};

window.speakCurrentCard = function(e, face) {
    e.stopPropagation();
    const word = fcState.words[fcState.filteredIndices[fcState.currentIndex]];
    if (word) speakWord(word);
};

// Keyboard shortcuts for Flashcard
document.addEventListener('keydown', (e) => {
    if (currentView !== 'flashcard') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.code === 'Space') {
        e.preventDefault();
        flipCard();
    } else if (e.code === 'ArrowRight') {
        nextCard();
    } else if (e.code === 'ArrowLeft') {
        prevCard();
    }
});

// ============================================================
function normalizeAnswer(str) {
    return (str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// ============================================================
// 9B. MATCHING / SELECT MEANING REVIEW MODE (CHIA VÒNG TỐI ĐA 8 TỪ)
// ============================================================
function buildBalancedRounds(wordsList, maxPerRound = 8) {
    if (wordsList.length <= maxPerRound) return [wordsList];
    const numRounds = Math.ceil(wordsList.length / maxPerRound);
    const size = Math.ceil(wordsList.length / numRounds);
    const rounds = [];
    for (let i = 0; i < wordsList.length; i += size) {
        rounds.push(wordsList.slice(i, i + size));
    }
    return rounds;
}

window.startMatchingReview = function(topicId, customWords = null) {
    const topic = appTopics.find(t => t.id === topicId);
    const sourceWords = customWords || topic?.words || [];
    if (!topic || sourceWords.length < 2) {
        showToast('Cần ít nhất 2 từ vựng để ôn tập chọn nghĩa!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    document.getElementById('mt-topic-title').textContent = topic.title;

    const allWords = [...sourceWords];
    const rounds = buildBalancedRounds(allWords, 8);
    const firstRound = rounds[0];

    mtState = {
        allWords,
        rounds,
        roundIndex: 0,
        words: [...firstRound],
        enOrder: firstRound.map((_, i) => i),
        viChoices: [...firstRound].sort(() => Math.random() - 0.5),
        started: false,
        activeIndex: -1,
        matchedIds: {},
        failedIds: {},
        wrongIds: {},
        score: 0,
        totalScore: 0,
        totalAnswered: 0,
        allFailedWords: [],
        lockedTurn: false,
        isFullRun: !customWords
    };

    document.getElementById('mt-start-label').textContent = 'Làm lại';
    document.getElementById('mt-summary-box').classList.add('hidden');
    navigateTo('matching');
    updateSfxUI();
    resetReviewTimerUI('mt-timer');
    renderMatchingBoard();
    beginMatchingSession();
};

window.beginMatchingSession = function() {
    if (!mtState.allWords || mtState.allWords.length < 2) return;
    const topic = appTopics.find(t => t.id === currentTopicId);
    const shuffledAll = [...mtState.allWords].sort(() => Math.random() - 0.5);
    mtState.rounds = buildBalancedRounds(shuffledAll, 8);
    mtState.roundIndex = 0;
    mtState.totalScore = 0;
    mtState.totalAnswered = 0;
    mtState.allFailedWords = [];
    mtState.started = false;

    document.getElementById('mt-start-label').textContent = 'Làm lại';
    document.getElementById('mt-summary-box').classList.add('hidden');
    resetReviewTimerUI('mt-timer');

    runReviewCountdownIntro({
        modeLabel: `Ôn tập chọn nghĩa · ${shuffledAll.length} từ`,
        topicTitle: topic ? topic.title : 'Ôn tập từ vựng',
        onComplete: () => {
            if (currentView !== 'matching') return;
            mtState.started = true;
            startReviewTimer('mt-timer');
            loadMatchingRound(0);
        }
    });
};

function loadMatchingRound(rIdx) {
    const roundWords = mtState.rounds[rIdx] || [];
    mtState.roundIndex = rIdx;
    mtState.words = [...roundWords];
    mtState.enOrder = roundWords.map((_, i) => i);
    mtState.viChoices = [...roundWords].sort(() => Math.random() - 0.5);
    mtState.activeIndex = 0;
    mtState.matchedIds = {};
    mtState.failedIds = {};
    mtState.wrongIds = {};
    mtState.score = 0;
    mtState.lockedTurn = false;
    renderMatchingBoard();

    const activeWord = mtState.words[mtState.enOrder[0]];
    if (activeWord) speakWord(activeWord);
}

function findNextUnmatchedEnIndex(fromIdx = 0) {
    const total = mtState.enOrder.length;
    for (let offset = 0; offset < total; offset++) {
        const candidate = (fromIdx + offset) % total;
        const w = mtState.words[mtState.enOrder[candidate]];
        if (w && !mtState.matchedIds[w.id] && !mtState.failedIds[w.id]) return candidate;
    }
    return -1;
}

function renderMatchingBoard() {
    const totalAll = mtState.allWords.length;
    const totalRounds = mtState.rounds.length;
    const roundTag = totalRounds > 1 ? `Vòng ${mtState.roundIndex + 1}/${totalRounds} · ` : '';

    document.getElementById('mt-total-num').textContent = totalAll;
    document.getElementById('mt-score-num').textContent = mtState.totalScore;
    document.getElementById('mt-progress-bar').style.width = `${Math.round((mtState.totalAnswered / totalAll) * 100)}%`;

    if (!mtState.started) {
        document.getElementById('mt-progress-text').textContent = totalRounds > 1 ? `Chưa bắt đầu (${totalRounds} vòng)` : 'Chưa bắt đầu';
        document.getElementById('mt-active-hint').textContent = 'Bấm "Bắt đầu" để làm sáng từ tiếng Anh cần chọn nghĩa';
        document.getElementById('mt-status-msg').textContent = 'Danh sách nghĩa ở phía dưới';
    } else if (mtState.totalAnswered >= totalAll && !mtState.lockedTurn) {
        document.getElementById('mt-progress-text').textContent = `Hoàn thành (${totalAll}/${totalAll})`;
        document.getElementById('mt-active-hint').textContent = 'Đã hoàn thành tất cả các từ tiếng Anh!';
        document.getElementById('mt-status-msg').textContent = `Đúng ${mtState.totalScore}/${totalAll} từ`;
    } else if (!mtState.lockedTurn) {
        const activeWord = mtState.words[mtState.enOrder[mtState.activeIndex]];
        document.getElementById('mt-progress-text').textContent = `${roundTag}Đã làm ${mtState.totalAnswered}/${totalAll}`;
        document.getElementById('mt-active-hint').innerHTML = activeWord
            ? `Đang sáng từ: <b class="text-violet-700">${escapeHtml(activeWord.en)}</b>`
            : '';
        document.getElementById('mt-status-msg').textContent = 'Hãy bấm chọn nghĩa tiếng Việt đúng bên dưới';
    }

    const enContainer = document.getElementById('mt-en-list');
    enContainer.innerHTML = mtState.enOrder.map((wordIdx, posIdx) => {
        const w = mtState.words[wordIdx];
        const isMatched = !!mtState.matchedIds[w.id];
        const isFailed = !!mtState.failedIds[w.id];
        const isActive = mtState.started && !isMatched && !isFailed && posIdx === mtState.activeIndex;

        let cls = 'px-4 py-2.5 rounded-2xl border text-sm font-bold transition-all flex items-center gap-2 ';
        if (isMatched) cls += 'bg-emerald-50 border-emerald-200 text-emerald-700 opacity-75';
        else if (isFailed) cls += 'bg-rose-50 border-rose-200 text-rose-700 opacity-80';
        else if (isActive) cls += 'bg-violet-600 border-violet-600 text-white shadow-lg shadow-violet-600/30 ring-4 ring-violet-200 scale-[1.03]';
        else cls += 'bg-slate-50 border-slate-200 text-slate-700';

        return `
            <button type="button" onclick="selectEnWordAt(${posIdx})" class="${cls}">
                <span>${escapeHtml(w.en)}</span>
                ${isMatched ? '<i class="fa-solid fa-check text-xs text-emerald-600"></i>' : ''}
                ${isFailed ? '<i class="fa-solid fa-xmark text-xs text-rose-600"></i>' : ''}
            </button>
        `;
    }).join('');

    const viContainer = document.getElementById('mt-vi-grid');
    viContainer.innerHTML = mtState.viChoices.map(w => {
        const isMatched = !!mtState.matchedIds[w.id];
        const isWrong = !!mtState.wrongIds[w.id];

        let cls = 'p-4 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-2 ';
        if (isMatched) cls += 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-default';
        else if (isWrong) cls += 'bg-rose-50 border-rose-400 text-rose-800';
        else if (mtState.started) cls += 'bg-white border-slate-200 hover:border-violet-400 hover:bg-violet-50/40 text-slate-800 cursor-pointer shadow-2xs';
        else cls += 'bg-slate-50/70 border-slate-200/80 text-slate-600 cursor-not-allowed';

        return `
            <button type="button" ${(!mtState.started || isMatched || mtState.lockedTurn) ? 'disabled' : ''} onclick="chooseViMeaning('${w.id}')" class="${cls}">
                <span class="text-sm font-semibold leading-snug">${escapeHtml(w.vi)}</span>
                ${isMatched ? '<i class="fa-solid fa-circle-check text-emerald-600 shrink-0"></i>' : ''}
                ${isWrong ? '<i class="fa-solid fa-circle-xmark text-rose-600 shrink-0"></i>' : ''}
            </button>
        `;
    }).join('');
}

function advanceMatchingAfterTurn(fromPosIdx) {
    const nextIdx = findNextUnmatchedEnIndex(fromPosIdx + 1);
    if (nextIdx !== -1) {
        mtState.activeIndex = nextIdx;
        renderMatchingBoard();
        const nextWord = mtState.words[mtState.enOrder[nextIdx]];
        if (nextWord) speakWord(nextWord);
        return;
    }

    if (mtState.roundIndex < mtState.rounds.length - 1) {
        mtState.activeIndex = -1;
        mtState.lockedTurn = true;
        renderMatchingBoard();
        showToast(`Xong Vòng ${mtState.roundIndex + 1}/${mtState.rounds.length}! Sang vòng tiếp theo...`, 'success');
        setTimeout(() => loadMatchingRound(mtState.roundIndex + 1), 650);
    } else {
        mtState.activeIndex = -1;
        renderMatchingBoard();
        showMatchingSummary();
    }
}

window.selectEnWordAt = function(posIdx) {
    if (!mtState.started || mtState.lockedTurn) return;
    const w = mtState.words[mtState.enOrder[posIdx]];
    if (!w || mtState.matchedIds[w.id] || mtState.failedIds[w.id]) return;
    mtState.activeIndex = posIdx;
    mtState.wrongIds = {};
    renderMatchingBoard();
    speakWord(w);
};

window.chooseViMeaning = function(chosenWordId) {
    if (!mtState.started || mtState.lockedTurn) return;
    const activeWord = mtState.words[mtState.enOrder[mtState.activeIndex]];
    if (!activeWord || mtState.matchedIds[activeWord.id] || mtState.failedIds[activeWord.id]) return;

    if (chosenWordId === activeWord.id) {
        playSfx('correct');
        mtState.matchedIds[activeWord.id] = true;
        mtState.wrongIds = {};
        mtState.score++;
        mtState.totalScore++;
        mtState.totalAnswered++;
        setTimeout(() => speakWord(activeWord), 180);
        advanceMatchingAfterTurn(mtState.activeIndex);
    } else {
        playSfx('wrong');
        mtState.failedIds[activeWord.id] = true;
        mtState.allFailedWords.push(activeWord);
        mtState.totalAnswered++;
        mtState.wrongIds = { [chosenWordId]: true };
        mtState.lockedTurn = true;
        document.getElementById('mt-status-msg').innerHTML = `<span class="text-rose-600">Sai rồi! Nghĩa của "${escapeHtml(activeWord.en)}" là "<b>${escapeHtml(activeWord.vi)}</b>" — đang chuyển sang từ mới...</span>`;
        renderMatchingBoard();

        const currentPos = mtState.activeIndex;
        setTimeout(() => {
            mtState.wrongIds = {};
            mtState.lockedTurn = false;
            advanceMatchingAfterTurn(currentPos);
        }, 900);
    }
};

function showMatchingSummary() {
    const durationSec = stopReviewTimer();
    const total = mtState.allWords.length;
    const acc = total > 0 ? Math.round((mtState.totalScore / total) * 100) : 0;
    const points = computeReviewPoints(mtState.totalScore, total, durationSec);
    playSfx('victory', acc >= 80 ? 'high' : 'normal');

    recordReviewHistory('Ôn tập chọn nghĩa', mtState.totalScore, total, mtState.allFailedWords, {
        durationSec,
        points,
        modeKey: 'matching',
        isFullRun: mtState.isFullRun !== false
    }).then((savedEntry) => {
        renderInlineTopicLeaderboard('mt-leaderboard-box', currentTopicId, 'matching', savedEntry);
    });

    document.getElementById('mt-summary-box').classList.remove('hidden');
    document.getElementById('mt-summary-detail').textContent = `Bạn đã chọn đúng ${mtState.totalScore}/${total} từ tiếng Anh với nghĩa tiếng Việt.`;
    const accEl = document.getElementById('mt-sum-acc');
    const timeEl = document.getElementById('mt-sum-time');
    const ptsEl = document.getElementById('mt-sum-points');
    if (accEl) accEl.textContent = acc + '%';
    if (timeEl) timeEl.textContent = formatDurationShort(durationSec);
    if (ptsEl) ptsEl.textContent = points.toLocaleString('vi-VN') + ' đ';

    const wrongSec = document.getElementById('mt-wrong-section');
    const retryBtn = document.getElementById('mt-retry-wrong-btn');
    if (mtState.allFailedWords.length > 0) {
        wrongSec.classList.remove('hidden');
        retryBtn.classList.toggle('hidden', mtState.allFailedWords.length < 2);
        document.getElementById('mt-wrong-list').innerHTML = mtState.allFailedWords.map(w => `
            <div class="p-3 rounded-xl bg-rose-50/70 border border-rose-100 flex items-center justify-between text-sm">
                <div>
                    <span class="font-bold text-slate-900">${escapeHtml(w.en)}</span>
                    <span class="text-slate-400 mx-1.5">—</span>
                    <span class="text-slate-700">${escapeHtml(w.vi)}</span>
                </div>
                <button onclick="speakText('${escapeJs(w.en)}')" class="text-brand-600 hover:text-brand-700 p-1">
                    <i class="fa-solid fa-volume-high text-xs"></i>
                </button>
            </div>
        `).join('');
    } else {
        wrongSec.classList.add('hidden');
        retryBtn.classList.add('hidden');
    }
}

window.retryWrongMatching = function() {
    if (mtState.allFailedWords.length >= 2) {
        startMatchingReview(currentTopicId, [...mtState.allFailedWords]);
    }
};

// ============================================================
// 9C. FILL IN THE WORD / MEANING MODE (2 CHẾ ĐỘ: ĐIỀN TỪ & ĐIỀN NGHĨA + INTRO 5-1)
// ============================================================
const FILL_AUTO_NEXT_MS = 3500;
let fwAutoNextTimeout = null;
let fwAutoNextInterval = null;

function clearFillAutoNextTimer() {
    if (fwAutoNextTimeout) {
        clearTimeout(fwAutoNextTimeout);
        fwAutoNextTimeout = null;
    }
    if (fwAutoNextInterval) {
        clearInterval(fwAutoNextInterval);
        fwAutoNextInterval = null;
    }
    const bar = document.getElementById('fw-auto-bar');
    if (bar) {
        bar.classList.remove('fw-auto-progress-run');
        bar.style.width = '0%';
    }
}

function scheduleFillAutoNext() {
    clearFillAutoNextTimer();
    const isLast = fwState.currentIndex >= fwState.queue.length - 1;
    const baseText = isLast ? 'Xem kết quả' : 'Câu tiếp theo';
    const iconHtml = isLast ? '<i class="fa-solid fa-flag-checkered ml-1.5"></i>' : '<i class="fa-solid fa-arrow-right ml-1.5"></i>';
    const labelEl = document.getElementById('fw-next-btn-label');
    const barEl = document.getElementById('fw-auto-bar');

    const startedAt = performance.now();
    const updateLabel = () => {
        if (!labelEl) return;
        const leftMs = Math.max(0, FILL_AUTO_NEXT_MS - (performance.now() - startedAt));
        const leftSec = Math.max(1, Math.ceil(leftMs / 1000));
        labelEl.innerHTML = `${baseText} <span class="opacity-80 text-xs font-normal">(tự chuyển sau ${leftSec}s)</span> ${iconHtml}`;
    };

    updateLabel();
    if (barEl) {
        barEl.classList.remove('fw-auto-progress-run');
        void barEl.offsetWidth;
        barEl.classList.add('fw-auto-progress-run');
    }

    fwAutoNextInterval = setInterval(updateLabel, 250);
    fwAutoNextTimeout = setTimeout(() => {
        if (currentView !== 'fill' || !fwState.started || !fwState.answered) {
            clearFillAutoNextTimer();
            return;
        }
        nextFillWordQuestion();
    }, FILL_AUTO_NEXT_MS);
}

window.startFillWordMode = function(topicId, customWords = null, forcedMode = null) {
    const topic = appTopics.find(t => t.id === topicId);
    const sourceWords = customWords || topic?.words || [];
    if (!topic || sourceWords.length === 0) {
        showToast('Chủ đề này chưa có từ vựng để điền từ!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    document.getElementById('fw-topic-title').textContent = topic.title;
    const countEl = document.getElementById('fw-picker-word-count');
    if (countEl) countEl.textContent = `${sourceWords.length} từ vựng`;

    fwState = {
        mode: forcedMode || fwState.mode || 'vi-to-en',
        queue: [...sourceWords],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        answered: false,
        revealedCount: 0,
        isFullRun: !customWords
    };

    if (customWords) {
        fwState.queue.sort(() => Math.random() - 0.5);
    }

    navigateTo('fill');
    updateSfxUI();
    resetReviewTimerUI('fw-timer');

    if (customWords) {
        // Ôn lại các từ sai -> giữ nguyên chế độ hiện tại và vào thẳng intro 5-4-3-2-1
        launchFillSessionWithIntro(topic.title, true);
    } else {
        // Mở màn chọn 2 chế độ: Điền từ / Điền nghĩa
        showFillModePicker();
    }
};

window.showFillModePicker = function() {
    clearFillAutoNextTimer();
    cancelReviewIntro();
    stopReviewTimer();
    fwState.started = false;
    document.getElementById('fw-mode-picker')?.classList.remove('hidden');
    document.getElementById('fw-progress-card')?.classList.add('hidden');
    document.getElementById('fw-card-container')?.classList.add('hidden');
    document.getElementById('fw-summary-container')?.classList.add('hidden');
    document.getElementById('fw-switch-mode-btn')?.classList.add('hidden');
    document.getElementById('fw-start-btn')?.classList.add('hidden');
};

window.selectFillModeAndStart = function(mode) {
    const topic = appTopics.find(t => t.id === currentTopicId);
    if (!topic || !topic.words || topic.words.length === 0) return;

    fwState = {
        mode: mode === 'en-to-vi' ? 'en-to-vi' : 'vi-to-en',
        queue: [...topic.words].sort(() => Math.random() - 0.5),
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        answered: false,
        revealedCount: 0,
        isFullRun: true
    };
    launchFillSessionWithIntro(topic.title, false);
};

window.beginFillWordSession = function() {
    selectFillModeAndStart(fwState.mode || 'vi-to-en');
};

function launchFillSessionWithIntro(topicTitle, isRetryWrong = false) {
    const isEnToVi = fwState.mode === 'en-to-vi';
    const modeName = isEnToVi ? 'Điền nghĩa (Anh → Việt)' : 'Điền từ (Việt → Anh)';

    document.getElementById('fw-mode-picker')?.classList.add('hidden');
    document.getElementById('fw-progress-card')?.classList.remove('hidden');
    document.getElementById('fw-card-container')?.classList.remove('hidden');
    document.getElementById('fw-summary-container')?.classList.add('hidden');
    document.getElementById('fw-switch-mode-btn')?.classList.remove('hidden');
    document.getElementById('fw-start-btn')?.classList.remove('hidden');

    const pillEl = document.getElementById('fw-active-mode-pill');
    if (pillEl) {
        pillEl.textContent = isEnToVi ? 'Điền nghĩa' : 'Điền từ';
        pillEl.className = isEnToVi
            ? 'px-2 py-0.5 rounded-md bg-brand-50 text-brand-700 text-[11px] font-bold'
            : 'px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[11px] font-bold';
    }

    resetReviewTimerUI('fw-timer');
    renderFillWordQuestion();

    runReviewCountdownIntro({
        modeLabel: `${modeName}${isRetryWrong ? ' · Ôn từ sai' : ''} · ${fwState.queue.length} từ`,
        topicTitle,
        onComplete: () => {
            if (currentView !== 'fill') return;
            fwState.started = true;
            startReviewTimer('fw-timer');
            renderFillWordQuestion();
            if (isEnToVi && fwState.queue[0]) {
                speakWord(fwState.queue[0]);
            }
        }
    });
}

function renderFillWordQuestion() {
    clearFillAutoNextTimer();
    const total = fwState.queue.length;
    const isEnToVi = fwState.mode === 'en-to-vi';
    document.getElementById('fw-total-num').textContent = total;
    document.getElementById('fw-score-num').textContent = fwState.score;

    const input = document.getElementById('fw-word-input');
    const hintBtn = document.getElementById('fw-hint-btn');
    const submitBtn = document.getElementById('fw-submit-btn');
    const nextBtn = document.getElementById('fw-next-btn');
    const fb = document.getElementById('fw-feedback');
    const posBadge = document.getElementById('fw-pos-badge');
    const promptBadge = document.getElementById('fw-prompt-badge');
    const speakBtn = document.getElementById('fw-speak-btn');
    const phoneticEl = document.getElementById('fw-phonetic-display');

    fb.classList.add('hidden');
    nextBtn.classList.add('hidden');

    if (promptBadge) {
        promptBadge.textContent = isEnToVi ? 'Từ tiếng Anh → Điền nghĩa tiếng Việt' : 'Nghĩa tiếng Việt → Điền từ tiếng Anh';
        promptBadge.className = isEnToVi
            ? 'inline-block px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-xs font-bold uppercase tracking-wider mb-3'
            : 'inline-block px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold uppercase tracking-wider mb-3';
    }

    if (!fwState.started) {
        document.getElementById('fw-current-num').textContent = 0;
        document.getElementById('fw-progress-bar').style.width = '0%';
        document.getElementById('fw-meaning-display').textContent = 'Đang chuẩn bị...';
        document.getElementById('fw-pattern-hint').textContent = '';
        if (posBadge) posBadge.classList.add('hidden');
        if (speakBtn) speakBtn.classList.add('hidden');
        if (phoneticEl) phoneticEl.classList.add('hidden');
        input.value = '';
        input.disabled = true;
        hintBtn.disabled = true;
        submitBtn.disabled = true;
        submitBtn.classList.remove('hidden');
        return;
    }

    const word = fwState.queue[fwState.currentIndex];
    const targetAnswer = isEnToVi ? word.vi : word.en;

    document.getElementById('fw-current-num').textContent = fwState.currentIndex + 1;
    document.getElementById('fw-progress-bar').style.width = `${Math.round((fwState.currentIndex / total) * 100)}%`;
    document.getElementById('fw-meaning-display').textContent = isEnToVi ? word.en : word.vi;

    if (speakBtn) speakBtn.classList.toggle('hidden', !isEnToVi);
    if (phoneticEl) {
        phoneticEl.textContent = isEnToVi ? (word.phonetic || '') : '';
        phoneticEl.classList.toggle('hidden', !(isEnToVi && word.phonetic));
    }
    if (posBadge) {
        posBadge.textContent = word.pos || '';
        posBadge.classList.toggle('hidden', !word.pos);
    }

    updateFillPatternHint(targetAnswer, 0, isEnToVi);

    input.value = '';
    input.disabled = false;
    input.className = isEnToVi
        ? 'w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 outline-none text-base font-medium text-center transition-all'
        : 'w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/15 outline-none text-base font-medium text-center transition-all';
    input.placeholder = isEnToVi ? 'Điền nghĩa tiếng Việt tương ứng...' : 'Điền từ tiếng Anh tương ứng...';
    input.focus();

    hintBtn.disabled = false;
    hintBtn.classList.remove('hidden');
    submitBtn.disabled = false;
    submitBtn.classList.remove('hidden');
    submitBtn.textContent = isEnToVi ? 'Kiểm tra nghĩa' : 'Kiểm tra từ';
    submitBtn.className = isEnToVi
        ? 'flex-1 py-3 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-xl shadow-md shadow-brand-600/20 transition-all'
        : 'flex-1 py-3 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-semibold rounded-xl shadow-md shadow-amber-600/20 transition-all';

    fwState.answered = false;
    fwState.revealedCount = 0;
}

window.speakFillPrompt = function() {
    const word = fwState.queue[fwState.currentIndex];
    if (word) speakWord(word);
};

function updateFillPatternHint(targetText, revealCount, isMeaning = false) {
    const firstVariant = String(targetText || '').split(/[,;/]/)[0].trim() || String(targetText || '');
    const chars = firstVariant.split('');
    const pattern = chars.map((ch, idx) => {
        if (ch === ' ') return '  ';
        if (idx < revealCount) return ch;
        return '_';
    }).join(' ');
    const prefix = isMeaning ? 'Gợi ý nghĩa' : 'Khung từ';
    document.getElementById('fw-pattern-hint').textContent = `${prefix} (${chars.length} ký tự): ${pattern}`;
}

window.revealFillLetterHint = function() {
    if (!fwState.started || fwState.answered) return;
    const word = fwState.queue[fwState.currentIndex];
    if (!word) return;
    const isEnToVi = fwState.mode === 'en-to-vi';
    const targetText = isEnToVi ? word.vi : word.en;
    const firstVariant = String(targetText || '').split(/[,;/]/)[0].trim() || String(targetText || '');
    fwState.revealedCount = Math.min(fwState.revealedCount + 1, Math.max(1, firstVariant.length - 1));
    updateFillPatternHint(targetText, fwState.revealedCount, isEnToVi);
    document.getElementById('fw-word-input').focus();
};

window.handleFillWordSubmit = function(e) {
    e.preventDefault();
    if (!fwState.started || fwState.answered) return;

    const input = document.getElementById('fw-word-input');
    const userAns = normalizeAnswer(input.value);
    if (!userAns) return;

    const word = fwState.queue[fwState.currentIndex];
    const isEnToVi = fwState.mode === 'en-to-vi';
    const expectedRaw = isEnToVi ? word.vi : word.en;

    const validAnswers = String(expectedRaw || '').split(/[,;/]/).map(s => normalizeAnswer(s)).filter(Boolean);
    validAnswers.push(normalizeAnswer(expectedRaw));

    const isCorrect = validAnswers.includes(userAns);
    fwState.answered = true;
    input.disabled = true;

    const fb = document.getElementById('fw-feedback');
    fb.classList.remove('hidden');

    if (isCorrect) {
        fwState.score++;
        playSfx('correct');
        document.getElementById('fw-score-num').textContent = fwState.score;
        input.classList.add('border-emerald-500', 'bg-emerald-50/50', 'text-emerald-800');
        fb.className = 'p-4 rounded-2xl text-sm font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
        fb.innerHTML = isEnToVi
            ? `<i class="fa-solid fa-circle-check mr-2"></i>Chính xác! Nghĩa tiếng Việt là: <b>${escapeHtml(word.vi)}</b>`
            : `<i class="fa-solid fa-circle-check mr-2"></i>Chính xác! Từ tiếng Anh là: <b>${escapeHtml(word.en)}</b> ${word.phonetic ? `<span class="font-mono text-xs ml-1">${escapeHtml(word.phonetic)}</span>` : ''}`;
        if (!isEnToVi) setTimeout(() => speakWord(word), 200);
    } else {
        playSfx('wrong');
        fwState.wrongWords.push(word);
        input.classList.add('border-rose-500', 'bg-rose-50/50', 'text-rose-800');
        fb.className = 'p-4 rounded-2xl text-sm font-medium bg-rose-50 text-rose-700 border border-rose-200';
        fb.innerHTML = isEnToVi
            ? `<div class="font-bold"><i class="fa-solid fa-circle-xmark mr-1.5"></i>Chưa đúng!</div><div class="mt-1">Nghĩa chuẩn: <b class="text-slate-900">${escapeHtml(word.vi)}</b></div>`
            : `<div class="font-bold"><i class="fa-solid fa-circle-xmark mr-1.5"></i>Chưa đúng!</div><div class="mt-1">Đáp án đúng: <b class="text-slate-900">${escapeHtml(word.en)}</b> ${word.phonetic ? `<span class="font-mono text-xs text-slate-500">(${escapeHtml(word.phonetic)})</span>` : ''}</div>`;
    }

    document.getElementById('fw-hint-btn').classList.add('hidden');
    document.getElementById('fw-submit-btn').classList.add('hidden');
    const nextBtn = document.getElementById('fw-next-btn');
    nextBtn.classList.remove('hidden');
    nextBtn.focus();
    scheduleFillAutoNext();
};

window.nextFillWordQuestion = function() {
    clearFillAutoNextTimer();
    if (fwState.currentIndex < fwState.queue.length - 1) {
        fwState.currentIndex++;
        renderFillWordQuestion();
        if (fwState.mode === 'en-to-vi' && fwState.queue[fwState.currentIndex]) {
            speakWord(fwState.queue[fwState.currentIndex]);
        }
    } else {
        const durationSec = stopReviewTimer();
        const isEnToVi = fwState.mode === 'en-to-vi';
        const modeKey = isEnToVi ? 'fill-meaning' : 'fill';
        const modeLabel = isEnToVi ? 'Điền nghĩa' : 'Điền từ';

        document.getElementById('fw-progress-bar').style.width = '100%';
        document.getElementById('fw-card-container').classList.add('hidden');
        document.getElementById('fw-summary-container').classList.remove('hidden');
        const total = fwState.queue.length;
        const acc = total > 0 ? Math.round((fwState.score / total) * 100) : 0;
        const points = computeReviewPoints(fwState.score, total, durationSec);
        playSfx('victory', acc >= 80 ? 'high' : 'normal');

        recordReviewHistory(modeLabel, fwState.score, total, fwState.wrongWords, {
            durationSec,
            points,
            modeKey,
            isFullRun: fwState.isFullRun !== false
        }).then((savedEntry) => {
            renderInlineTopicLeaderboard('fw-leaderboard-box', currentTopicId, modeKey, savedEntry);
        });

        const titleEl = document.getElementById('fw-summary-title');
        if (titleEl) titleEl.textContent = isEnToVi ? 'Hoàn thành phần điền nghĩa!' : 'Hoàn thành phần điền từ!';
        document.getElementById('fw-summary-msg').textContent = isEnToVi
            ? `Bạn đã điền đúng nghĩa cho ${fwState.score}/${total} từ vựng!`
            : `Bạn đã điền đúng ${fwState.score}/${total} từ tiếng Anh!`;

        const accEl = document.getElementById('fw-sum-acc');
        const timeEl = document.getElementById('fw-sum-time');
        const ptsEl = document.getElementById('fw-sum-points');
        if (accEl) accEl.textContent = acc + '%';
        if (timeEl) timeEl.textContent = formatDurationShort(durationSec);
        if (ptsEl) ptsEl.textContent = points.toLocaleString('vi-VN') + ' đ';

        const wrongSec = document.getElementById('fw-wrong-section');
        const retryBtn = document.getElementById('fw-retry-wrong-btn');
        if (fwState.wrongWords.length > 0) {
            wrongSec.classList.remove('hidden');
            retryBtn.classList.remove('hidden');
            document.getElementById('fw-wrong-list').innerHTML = fwState.wrongWords.map(w => `
                <div class="p-3 rounded-xl bg-rose-50/70 border border-rose-100 flex items-center justify-between text-sm">
                    <div>
                        <span class="font-bold text-slate-900">${escapeHtml(w.en)}</span>
                        <span class="text-slate-400 mx-1.5">—</span>
                        <span class="text-slate-700">${escapeHtml(w.vi)}</span>
                    </div>
                    <button onclick="speakText('${escapeJs(w.en)}')" class="text-brand-600 hover:text-brand-700 p-1">
                        <i class="fa-solid fa-volume-high text-xs"></i>
                    </button>
                </div>
            `).join('');
        } else {
            wrongSec.classList.add('hidden');
            retryBtn.classList.add('hidden');
        }
    }
};

window.retryWrongFillWords = function() {
    if (fwState.wrongWords.length > 0) {
        startFillWordMode(currentTopicId, [...fwState.wrongWords], fwState.mode);
    }
};

// ============================================================
// 9D. ENGLISH GRAMMAR & PRONUNCIATION RULES
// ============================================================
let activeRuleId = 'am-tiet';       // Luôn mở sẵn 1 bài để xem ngay bên cạnh mục lục
let activeRuleGroupFilter = 'all';  // Lọc nhóm nhanh trên mobile
let activeRuleDetailTab = 'theory'; // 'theory' | 'quiz'
let ruleQuizViewMode = 'single';    // 'single' | 'all'
let rulesSearchQuery = '';
let rulesDisplayMode = 'lesson';    // 'lesson' | 'cheatsheet'
let ruleQuizState = {};             // { [ruleId]: { answers: { [qIdx]: optIdx }, currentIdx: 0 } }

const ENGLISH_RULES_DATA = [
    {
"id": "am-tiet",
"num": "01",
"category": "Âm tiết & Trọng âm",
"group": "Phát âm",
"icon": "fa-wave-square",
"accent": "blue",
"shortDesc": "Cách đếm âm tiết và quy tắc nhấn trọng âm từ 2 âm tiết & hậu tố",
"title": "Âm tiết",
"formula": "Danh từ / Tính từ 2 âm tiết – thường nhấn âm 1. | Động từ 2 âm tiết – thường nhấn âm 2. | Gặp đuôi -ic, -ial, -ion, -age, -ity – nhấn ngay âm trước đuôi. | Gặp đuôi -ee, -eer, -ese, -ique, -aire – nhấn ngay chính đuôi đó.",
"summary": "Âm tiết là trong tiếng anh là bộ phận tạo nên từ, chứa âm thanh. Thực tế, một từ có thể chứa một hoặc nhiều âm tiết.",
"points": [
    {
        "heading": "Cách đếm âm tiết cực nhanh",
        "bullets": [
            "Đọc 1 từ phát ra bao nhiêu chữ thì bấy nhiêu âm tiết → (restaurant - res-tau-rant - có 3 âm tiết).",
            "Chữ \"e\" đứng cuối từ thường là âm câm → KHÔNG tính là 1 âm tiết (VD: make = 1 âm tiết).",
            "Mỗi âm tiết luôn chứa ít nhất 1 nguyên âm phát ra thành tiếng."
        ],
        "examples": [
            {
                "text": "Meal",
                "sub": "Meal",
                "speak": "meal",
                "note": "1 âm tiết"
            },
            {
                "text": "Order",
                "sub": "Or-der",
                "speak": "order",
                "note": "2 âm tiết"
            },
            {
                "text": "Restaurant",
                "sub": "Res-tau-rant",
                "speak": "restaurant",
                "note": "3 âm tiết"
            },
            {
                "text": "Reservation",
                "sub": "Re-ser-va-tion",
                "speak": "reservation",
                "note": "4 âm tiết"
            },
            {
                "text": "Recommendation",
                "sub": "Re-com-men-da-tion",
                "speak": "recommendation",
                "note": "5 âm tiết"
            }
        ]
    },
    {
        "heading": "Bảng quy tắc phát âm & Hậu tố hay gặp",
        "rows": [
            {
                "rule": "Danh từ & Tính từ (2 âm)",
                "detail": "Thường nhấn âm 1",
                "example": "order (OR-der) • table (TA-ble) • special (SPE-cial) • happy (HAP-py)"
            },
            {
                "rule": "Động từ (2 âm)",
                "detail": "Thường nhấn âm 2",
                "example": "begin (be-GIN) • invite (in-VITE) • decide (de-CIDE) • review (re-VIEW)"
            },
            {
                "rule": "Nhấn ngay trước đuôi",
                "detail": "-ic, -ial, -ion, -age, -ity",
                "example": "nation (NA-tion) • location (lo-CA-tion) • economic (e-co-NOM-ic) • ability (a-BI-li-ty)"
            },
            {
                "rule": "Nhấn cách 2 âm từ đuôi lên",
                "detail": "-y, -cy, -ty, -phy, -gy, -al, -ate",
                "example": "family (FAM-i-ly) • photography (pho-TOG-ra-phy) • biology (bi-OL-o-gy)"
            },
            {
                "rule": "Nhấn ngay chính đuôi đó",
                "detail": "-ee, -eer, -ese, -ique, -aire",
                "example": "employee (em-ploy-EE) • engineer (en-gi-NEER) • Vietnamese (Viet-nam-ESE)"
            }
        ]
    }
],
"tip": "Danh – Tính từ 2 âm tiết nhấn âm 1, Động từ 2 âm tiết nhấn âm 2 (áp dụng đúng cho khoảng 80% từ 2 âm tiết thông dụng).",
"quiz": [
    {
        "q": "Bài tập 1: Từ \"Review\" có bao nhiêu âm tiết?",
        "options": [
            "1 âm tiết",
            "2 âm tiết",
            "3 âm tiết",
            "4 âm tiết"
        ],
        "answer": 1,
        "explain": "Review tách thành 2 âm tiết: re-view."
    },
    {
        "q": "Bài tập 2: Từ \"Chef\" có bao nhiêu âm tiết?",
        "options": [
            "1 âm tiết",
            "2 âm tiết",
            "3 âm tiết",
            "4 âm tiết"
        ],
        "answer": 0,
        "explain": "Chef chỉ có 1 âm tiết (/ʃef/)."
    },
    {
        "q": "Bài tập 3: Từ \"Ingredient\" có bao nhiêu âm tiết?",
        "options": [
            "2 âm tiết",
            "3 âm tiết",
            "4 âm tiết",
            "5 âm tiết"
        ],
        "answer": 2,
        "explain": "Ingredient tách thành 4 âm tiết: in-gre-di-ent."
    },
    {
        "q": "Bài tập 4: Từ \"Recommend\" có bao nhiêu âm tiết?",
        "options": [
            "2 âm tiết",
            "3 âm tiết",
            "4 âm tiết",
            "5 âm tiết"
        ],
        "answer": 1,
        "explain": "Recommend tách thành 3 âm tiết: re-com-mend."
    },
    {
        "q": "Bài tập 5: Từ \"Appetizer\" có bao nhiêu âm tiết?",
        "options": [
            "2 âm tiết",
            "3 âm tiết",
            "4 âm tiết",
            "5 âm tiết"
        ],
        "answer": 2,
        "explain": "Appetizer tách thành 4 âm tiết: ap-pe-ti-zer."
    },
    {
        "q": "Trọng âm: Động từ 2 âm tiết \"invite\" nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1 (IN-vite)",
            "Âm 2 (in-VITE)",
            "Không có trọng âm",
            "Nhấn cả 2 âm"
        ],
        "answer": 1,
        "explain": "Động từ có 2 âm tiết thường nhấn vào âm tiết thứ 2: in-VITE."
    },
    {
        "q": "Trọng âm: Từ \"location\" (đuôi -ion) nhấn trọng âm ở âm tiết nào?",
        "options": [
            "Âm 1 (LO-ca-tion)",
            "Âm 2 (lo-CA-tion)",
            "Âm 3 (lo-ca-TION)",
            "Tùy câu"
        ],
        "answer": 1,
        "explain": "Gặp đuôi -ion thì nhấn ngay âm đứng trước nó: lo-CA-tion."
    },
    {
        "q": "Trọng âm: Danh từ \"dessert\" (món tráng miệng) nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1 (DES-sert)",
            "Âm 2 (des-SERT)",
            "Không nhấn",
            "Cả 2 âm"
        ],
        "answer": 1,
        "explain": "\"dessert\" là ngoại lệ quan trọng, nhấn âm 2: /dɪˈzɜːrt/ (khác với \"desert\" sa mạc nhấn âm 1)."
    },
    {
        "q": "Trọng âm: Tính từ 2 âm tiết \"special\" nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1 (SPE-cial)",
            "Âm 2 (spe-CIAL)",
            "Âm 3",
            "Không nhấn"
        ],
        "answer": 0,
        "explain": "Tính từ 2 âm tiết thường nhấn âm 1: SPE-cial."
    },
    {
        "q": "Trọng âm: Tính từ 2 âm tiết \"friendly\" nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1 (FRIEND-ly)",
            "Âm 2 (friend-LY)",
            "Không nhấn",
            "Tùy câu"
        ],
        "answer": 0,
        "explain": "Tính từ 2 âm tiết nhấn âm 1: FRIEND-ly."
    },
    {
        "q": "Trọng âm: Động từ 2 âm tiết \"decide\" nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1 (DE-cide)",
            "Âm 2 (de-CIDE)",
            "Không nhấn",
            "Cả 2 âm"
        ],
        "answer": 1,
        "explain": "Động từ 2 âm tiết thường nhấn âm 2: de-CIDE."
    },
    {
        "q": "Trọng âm: Động từ 2 âm tiết \"reserve\" (đặt trước) nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1 (RE-serve)",
            "Âm 2 (re-SERVE)",
            "Không nhấn",
            "Cả 2 âm"
        ],
        "answer": 1,
        "explain": "Động từ 2 âm tiết nhấn âm 2: re-SERVE."
    },
    {
        "q": "Trọng âm: Danh từ \"reservation\" (đuôi -ion) nhấn trọng âm ở âm tiết nào?",
        "options": [
            "Âm 1",
            "Âm 2",
            "Âm 3 (re-ser-VA-tion)",
            "Âm 4"
        ],
        "answer": 2,
        "explain": "Gặp đuôi -ion thì nhấn ngay âm đứng trước nó: re-ser-VA-tion (âm 3)."
    },
    {
        "q": "Trọng âm: Danh từ \"customer\" có mấy âm tiết và nhấn âm mấy?",
        "options": [
            "2 âm tiết - nhấn âm 1",
            "3 âm tiết - nhấn âm 1 (CUS-to-mer)",
            "3 âm tiết - nhấn âm 2",
            "3 âm tiết - nhấn âm 3"
        ],
        "answer": 1,
        "explain": "Customer có 3 âm tiết và nhấn âm 1: CUS-to-mer."
    },
    {
        "q": "Trọng âm: Từ \"basic\" (đuôi -ic) nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1 (BA-sic)",
            "Âm 2 (ba-SIC)",
            "Không nhấn",
            "Cả 2 âm"
        ],
        "answer": 0,
        "explain": "Gặp đuôi -ic thì nhấn ngay âm đứng trước nó: BA-sic (âm 1)."
    },
    {
        "q": "Trọng âm: Từ \"employee\" (đuôi -ee) nhấn trọng âm ở âm tiết nào?",
        "options": [
            "Âm 1 (EM-ploy-ee)",
            "Âm 2 (em-PLOY-ee)",
            "Âm 3 (em-ploy-EE)",
            "Không nhấn"
        ],
        "answer": 2,
        "explain": "Các đuôi -ee, -eer, -ese, -ique, -aire luôn nhấn chính nó: em-ploy-EE."
    },
    {
        "q": "Trọng âm: Từ \"Vietnamese\" (đuôi -ese) nhấn trọng âm ở đâu?",
        "options": [
            "Âm 1",
            "Âm 2",
            "Âm 3 (chính đuôi -ese)",
            "Không nhấn"
        ],
        "answer": 2,
        "explain": "Đuôi -ese nhấn ngay chính nó: Viet-nam-ESE."
    },
    {
        "q": "Trọng âm: Từ \"family\" (đuôi -y) nhấn trọng âm ở âm tiết nào?",
        "options": [
            "Âm 1 (FAM-i-ly)",
            "Âm 2 (fam-I-ly)",
            "Âm 3 (fam-i-LY)",
            "Cả 3 âm"
        ],
        "answer": 0,
        "explain": "Đuôi -y, -phy, -gy, -al thường nhấn cách 2 âm tính từ đuôi lên: FAM-i-ly."
    }
]
    },
    {
"id": "phat-am",
"num": "02",
"category": "Âm đuôi",
"group": "Phát âm",
"icon": "fa-volume-high",
"accent": "indigo",
"shortDesc": "Bật rõ âm cuối t, k, s, z, ch, sh để không bị nhầm nghĩa từ",
"title": "Âm đuôi",
"formula": "Luôn đọc rõ phụ âm cuối để không bị nhầm nghĩa. | 4 âm đuôi hay gặp nhất cần bật rõ: t, k, s, z. | 6 âm bật hơi cuối từ cần bật nhẹ: p, t, k, b, d, g.",
"summary": "Âm đuôi là một yếu tố quan trọng, ảnh hưởng trực tiếp đến khả năng nghe-hiểu và hiện tượng nối âm.",
"points": [
    {
        "heading": "4 nhóm âm đuôi dễ nhầm cần phân biệt rõ",
        "rows": [
            {
                "rule": "t – k – f",
                "detail": "Đọc cùng vần đầu, chỉ khác âm cuối cùng",
                "example": "light (t) • like (k) • life (f)"
            },
            {
                "rule": "s – t – st",
                "detail": "Xì nhẹ chữ s và bật rõ chữ t ở cuối",
                "example": "miss (s) • meet (t) • mist (st)"
            },
            {
                "rule": "t – ch – sh",
                "detail": "Phân biệt rõ 3 đuôi: t, ch và sh",
                "example": "what (t) • watch (ch) • wash (sh)"
            },
            {
                "rule": "Âm bật hơi",
                "detail": "Bật nhẹ rõ ràng 6 âm cuối: p, t, k, b, d, g",
                "example": "stop (p) • cat (t) • book (k) • job (b) • good (d) • bag (g)"
            }
        ]
    },
    {
        "heading": "Luyện nghe & bật rõ âm cuối từng từ",
        "examples": [
            {
                "text": "light",
                "note": "đuôi t • ánh sáng"
            },
            {
                "text": "like",
                "note": "đuôi k • thích"
            },
            {
                "text": "life",
                "note": "đuôi f • cuộc sống"
            },
            {
                "text": "miss",
                "note": "đuôi s • nhớ, lỡ"
            },
            {
                "text": "meet",
                "note": "đuôi t • gặp"
            },
            {
                "text": "mist",
                "note": "đuôi st • sương mù"
            },
            {
                "text": "what",
                "note": "đuôi t • cái gì"
            },
            {
                "text": "watch",
                "note": "đuôi ch • xem"
            },
            {
                "text": "wash",
                "note": "đuôi sh • rửa"
            }
        ]
    }
],
"tip": "Nếu bỏ quên âm cuối, người nghe sẽ không phân biệt được \"light / like / life\" hay \"watch / wash\". Hãy đọc chậm và bật rõ âm cuối trước khi nói nhanh.",
"quiz": [
    {
        "q": "Từ nào sau đây có âm đuôi là k?",
        "options": [
            "light",
            "like",
            "life",
            "miss"
        ],
        "answer": 1,
        "explain": "\"like\" kết thúc bằng âm k, còn light (t), life (f), miss (s)."
    },
    {
        "q": "Cặp từ \"watch\" và \"wash\" khác nhau ở đuôi nào?",
        "options": [
            "t và s",
            "ch và sh",
            "k và f",
            "s và z"
        ],
        "answer": 1,
        "explain": "\"watch\" có đuôi ch, còn \"wash\" có đuôi sh."
    },
    {
        "q": "4 âm đuôi quan trọng nhất cần bật rõ khi đọc tiếng Anh là gì?",
        "options": [
            "m, n, l, r",
            "t, k, s, z",
            "b, d, g, v",
            "p, f, h, w"
        ],
        "answer": 1,
        "explain": "4 âm đuôi t, k, s, z xuất hiện rất nhiều và quyết định nghĩa của từ."
    },
    {
        "q": "Từ nào sau đây có âm đuôi là f?",
        "options": [
            "light",
            "like",
            "life",
            "line"
        ],
        "answer": 2,
        "explain": "\"life\" có âm đuôi là f."
    },
    {
        "q": "Từ nào sau đây có âm đuôi là s?",
        "options": [
            "meet",
            "miss",
            "mist",
            "milk"
        ],
        "answer": 1,
        "explain": "\"miss\" kết thúc bằng âm gió s."
    },
    {
        "q": "Từ \"mist\" (sương mù) có cụm âm đuôi là gì?",
        "options": [
            "s",
            "t",
            "st",
            "z"
        ],
        "answer": 2,
        "explain": "\"mist\" kết thúc bằng cụm st, cần xì s rồi bật t."
    },
    {
        "q": "Từ nào sau đây có đuôi là sh?",
        "options": [
            "what",
            "watch",
            "wash",
            "wait"
        ],
        "answer": 2,
        "explain": "\"wash\" kết thúc bằng đuôi sh (tròn môi thổi gió)."
    },
    {
        "q": "Từ nào sau đây có đuôi là ch?",
        "options": [
            "wash",
            "watch",
            "what",
            "wish"
        ],
        "answer": 1,
        "explain": "\"watch\" kết thúc bằng đuôi ch."
    },
    {
        "q": "Tại sao không được bỏ quên âm đuôi khi nói tiếng Anh?",
        "options": [
            "Để nói chậm hơn",
            "Để phân biệt nghĩa từ và nối âm mượt mà",
            "Chỉ để cho đẹp",
            "Không quan trọng"
        ],
        "answer": 1,
        "explain": "Âm đuôi quyết định trực tiếp nghĩa của từ (light/like/life) và giúp nối âm tự nhiên."
    },
    {
        "q": "Cặp từ \"meet\" và \"miss\" khác nhau ở âm đuôi nào?",
        "options": [
            "t và s",
            "k và f",
            "ch và sh",
            "d và z"
        ],
        "answer": 0,
        "explain": "\"meet\" có âm đuôi t, còn \"miss\" có âm đuôi s."
    }
]
    },
    {
"id": "duoi-ed",
"num": "03",
"category": "Phát âm đuôi -ed",
"group": "Phát âm",
"icon": "fa-clock-rotate-left",
"accent": "violet",
"shortDesc": "Chỉ cần nhìn chữ cuối: /id/ (Tiền Đô), /t/ (Khi Sang Sông...), còn lại /d/",
"title": "Quy tắc phát âm đuôi -ed",
"formula": "Đọc /id/ khi từ tận cùng là: t, d. (Mẹo: Tiền Đô) | Đọc /t/ khi từ tận cùng là: k, s, sh, p, ch, th, f (Mẹo: Khi Sang Sông Phải Chờ Thu Phí). | Đọc /d/: các chữ cái còn lại.",
"summary": "Chỉ cần nhìn chữ cái cuối của động từ gốc (trước khi thêm -ed) là biết ngay cách đọc chuẩn.",
"points": [
    {
        "heading": "Bảng 3 cách đọc đuôi -ed (chỉ cần nhớ dấu hiệu chữ cuối)",
        "rows": [
            {
                "rule": "1. Đọc là /id/",
                "detail": "Tận cùng là: t, d | Mẹo: \"Tiền Đô\"",
                "example": "wanted • needed • decided"
            },
            {
                "rule": "2. Đọc là /t/",
                "detail": "Tận cùng là: k, s, sh, p, ch, th, f | Mẹo: \"Khi Sang Sông Phải Chờ Thu Phí\"",
                "example": "cooked • kissed • washed • stopped • watched • fixed • danced • laughed"
            },
            {
                "rule": "3. Đọc là /d/",
                "detail": "Tất cả các chữ cái còn lại",
                "example": "cleaned • played • loved • used"
            }
        ]
    },
    {
        "heading": "Ví dụ bấm nghe so sánh 3 nhóm",
        "examples": [
            {
                "text": "wanted",
                "note": "tận cùng t → đọc /id/"
            },
            {
                "text": "needed",
                "note": "tận cùng d → đọc /id/"
            },
            {
                "text": "cooked",
                "note": "tận cùng k → đọc /t/"
            },
            {
                "text": "kissed",
                "note": "tận cùng s → đọc /t/"
            },
            {
                "text": "washed",
                "note": "tận cùng sh → đọc /t/"
            },
            {
                "text": "stopped",
                "note": "tận cùng p → đọc /t/"
            },
            {
                "text": "watched",
                "note": "tận cùng ch → đọc /t/"
            },
            {
                "text": "cleaned",
                "note": "chữ còn lại → đọc /d/"
            },
            {
                "text": "played",
                "note": "chữ còn lại → đọc /d/"
            }
        ]
    }
],
"tip": "Thuộc đúng 2 câu thần chú trong 5 giây: /id/ = \"Tiền Đô\" (t, d)  |  /t/ = \"Khi Sang Sông Phải Chờ Thu Phí\" (k, s, sh, p, ch, th, f)  |  Không nằm trong 2 nhóm trên thì đọc /d/!",
"quiz": [
    {
        "q": "Đuôi -ed trong từ \"needed\" được đọc là gì?",
        "options": [
            "/t/",
            "/d/",
            "/id/",
            "Không đọc"
        ],
        "answer": 2,
        "explain": "\"need\" tận cùng là d → đọc /id/."
    },
    {
        "q": "Từ nào sau đây có đuôi -ed đọc là /t/?",
        "options": [
            "wanted",
            "washed",
            "cleaned",
            "played"
        ],
        "answer": 1,
        "explain": "\"wash\" tận cùng là sh → đọc /t/."
    },
    {
        "q": "Đuôi -ed trong từ \"cleaned\" được đọc là gì?",
        "options": [
            "/id/",
            "/t/",
            "/d/",
            "/s/"
        ],
        "answer": 2,
        "explain": "\"clean\" tận cùng là n (nhóm còn lại) → đọc /d/."
    },
    {
        "q": "Đuôi -ed trong từ \"wanted\" được đọc là gì?",
        "options": [
            "/t/",
            "/d/",
            "/id/",
            "Không đọc"
        ],
        "answer": 2,
        "explain": "\"want\" tận cùng là t → đọc /id/."
    },
    {
        "q": "Đuôi -ed trong từ \"decided\" được đọc là gì?",
        "options": [
            "/t/",
            "/d/",
            "/id/",
            "/s/"
        ],
        "answer": 2,
        "explain": "\"decide\" kết thúc bằng chữ d (chữ e câm) → đọc /id/."
    },
    {
        "q": "Đuôi -ed trong từ \"cooked\" được đọc là gì?",
        "options": [
            "/id/",
            "/t/",
            "/d/",
            "/k/"
        ],
        "answer": 1,
        "explain": "\"cook\" tận cùng là k → đọc /t/."
    },
    {
        "q": "Đuôi -ed trong từ \"stopped\" được đọc là gì?",
        "options": [
            "/id/",
            "/t/",
            "/d/",
            "/p/"
        ],
        "answer": 1,
        "explain": "\"stop\" tận cùng là p → đọc /t/."
    },
    {
        "q": "Đuôi -ed trong từ \"watched\" được đọc là gì?",
        "options": [
            "/id/",
            "/t/",
            "/d/",
            "/ch/"
        ],
        "answer": 1,
        "explain": "\"watch\" tận cùng là ch → đọc /t/."
    },
    {
        "q": "Đuôi -ed trong từ \"kissed\" được đọc là gì?",
        "options": [
            "/id/",
            "/t/",
            "/d/",
            "/s/"
        ],
        "answer": 1,
        "explain": "\"kiss\" tận cùng là s (thuộc nhóm k, s, sh, p, ch, th, f) → đọc /t/."
    },
    {
        "q": "Đuôi -ed trong từ \"played\" được đọc là gì?",
        "options": [
            "/id/",
            "/t/",
            "/d/",
            "/z/"
        ],
        "answer": 2,
        "explain": "\"play\" tận cùng là y (nhóm còn lại) → đọc /d/."
    },
    {
        "q": "Đuôi -ed trong từ \"loved\" được đọc là gì?",
        "options": [
            "/id/",
            "/t/",
            "/d/",
            "/v/"
        ],
        "answer": 2,
        "explain": "\"love\" thuộc nhóm còn lại → đọc /d/."
    },
    {
        "q": "Từ nào có đuôi -ed đọc KHÁC với các từ còn lại?",
        "options": [
            "cooked",
            "washed",
            "stopped",
            "needed"
        ],
        "answer": 3,
        "explain": "cooked (k), washed (sh), stopped (p) đều đọc /t/; chỉ có \"needed\" (d) đọc /id/."
    }
]
    },
    {
"id": "noi-am",
"num": "04",
"category": "Quy tắc Nối âm",
"group": "Phát âm",
"icon": "fa-link",
"accent": "cyan",
"shortDesc": "Ghép phụ âm cuối + nguyên âm đầu (u, e, o, a, i) cho câu đọc mượt mà",
"title": "Quy tắc Nối âm",
"formula": "5 nguyên âm cần nhớ: u, e, o, a, i (Mẹo: uể oải). | Từ trước kết thúc bằng phụ âm + từ sau bắt đầu bằng nguyên âm → ghép đọc liền nhau. | Hai phụ âm giống nhau đứng cạnh nhau → đọc gộp thành 1 âm.",
"summary": "Nối âm giúp nói tiếng Anh trôi chảy, đỡ tốn hơi và nghe hiểu người bản xứ dễ dàng hơn.",
"points": [
    {
        "heading": "Nền tảng cần nhớ: 5 Nguyên âm & 21 Phụ âm",
        "bullets": [
            "5 chữ cái Nguyên âm: u, e, o, a, i (mẹo nhớ: \"uể oải\").",
            "21 chữ cái Phụ âm còn lại: p, b, k, l, m, n, t, d, s, r..."
        ]
    },
    {
        "heading": "3 Quy tắc Nối âm chuẩn dễ áp dụng",
        "rows": [
            {
                "rule": "1. Phụ âm + Nguyên âm",
                "detail": "Lấy phụ âm cuối từ trước ghép sang nguyên âm đầu từ sau",
                "example": "an apple (a-napple) • turn off (tur-noff) • pick up (pi-kup)"
            },
            {
                "rule": "2. Nguyên âm + Nguyên âm",
                "detail": "Môi tròn (u, ô, ao) → chèn nhẹ âm \"w\" | Môi dẹt (i, ê, ai) → chèn nhẹ âm \"d / y\"",
                "example": "go out (go-w-out) • see it (see-y-it) • I am (I-y-am)"
            },
            {
                "rule": "3. Hai phụ âm giống nhau",
                "detail": "Giữ hơi 1 nhịp rồi đọc gộp thành 1 âm rõ ràng",
                "example": "black cat (blac-kat) • bus stop (bu-stop)"
            }
        ]
    },
    {
        "heading": "Thực hành 10 cụm Nối âm thông dụng (Bấm nghe)",
        "examples": [
            {
                "text": "take a seat",
                "note": "ta-ka seat • ngồi xuống đi"
            },
            {
                "text": "glass of water",
                "note": "glas-sof water • ly nước"
            },
            {
                "text": "sit at the table",
                "note": "si-tat the table • ngồi vào bàn"
            },
            {
                "text": "pick it up now",
                "note": "pi-ki-tup now • nhặt lên ngay"
            },
            {
                "text": "ask her again",
                "note": "ask-he-ragain • hỏi lại cô ấy"
            },
            {
                "text": "order a dessert",
                "note": "orde-ra dessert • gọi tráng miệng"
            },
            {
                "text": "serve it with rice",
                "note": "ser-vit with rice • ăn cùng cơm"
            },
            {
                "text": "call in an order",
                "note": "cal-li-na-norder • gọi đặt món"
            },
            {
                "text": "have a look at",
                "note": "ha-va loo-kat • nhìn vào"
            },
            {
                "text": "clean up the table",
                "note": "clea-nup the table • dọn bàn"
            }
        ]
    }
],
"tip": "Không cần cố ép nối âm: chỉ cần bạn đọc ĐÚNG phụ âm cuối của từ trước, khi nói liền câu miệng sẽ tự động nối sang từ sau rất tự nhiên.",
"quiz": [
    {
        "q": "5 nguyên âm trong tiếng Anh gồm những chữ nào?",
        "options": [
            "a, b, c, d, e",
            "u, e, o, a, i",
            "p, b, k, l, m",
            "u, e, o, y, h"
        ],
        "answer": 1,
        "explain": "5 nguyên âm là u, e, o, a, i (mẹo nhớ: \"uể oải\")."
    },
    {
        "q": "Cụm từ \"turn off\" khi nối âm sẽ đọc mượt như thế nào?",
        "options": [
            "tur-noff",
            "turn-poff",
            "tu-roff",
            "Không nối âm được"
        ],
        "answer": 0,
        "explain": "Phụ âm cuối /n/ của \"turn\" nối sang nguyên âm đầu của \"off\" thành \"tur-noff\"."
    },
    {
        "q": "Khi nối \"go out\" (nguyên âm tròn môi + nguyên âm), ta thêm âm đệm nào ở giữa?",
        "options": [
            "Âm /j/ (y)",
            "Âm /w/",
            "Âm /t/",
            "Âm /s/"
        ],
        "answer": 1,
        "explain": "Nguyên âm tròn môi (/oʊ/, /uː/) nối sang nguyên âm sau thêm /w/: go-(w)-out."
    },
    {
        "q": "Cụm \"take a seat\" (ngồi xuống đi) nối âm ở vị trí nào?",
        "options": [
            "take + a (ta-ka seat)",
            "a + seat",
            "Không nối âm",
            "take + seat"
        ],
        "answer": 0,
        "explain": "Âm cuối /k/ của \"take\" nối sang nguyên âm \"a\" thành \"ta-ka seat\"."
    },
    {
        "q": "Cụm \"glass of water\" (ly nước) nối âm như thế nào?",
        "options": [
            "glas-sof water",
            "glass-wo-ter",
            "of-water",
            "Không nối âm"
        ],
        "answer": 0,
        "explain": "Phụ âm cuối /s/ của \"glass\" nối sang nguyên âm đầu của \"of\" thành \"glas-sof water\"."
    },
    {
        "q": "Cụm \"sit at the table\" nối âm ở đâu?",
        "options": [
            "sit + at (si-tat)",
            "at + the",
            "the + table",
            "Không nối âm"
        ],
        "answer": 0,
        "explain": "Phụ âm /t/ của \"sit\" nối sang \"at\" thành \"si-tat the table\"."
    },
    {
        "q": "Cụm \"pick it up now\" có bao nhiêu chỗ nối Phụ âm + Nguyên âm?",
        "options": [
            "1 chỗ",
            "2 chỗ (pick-it và it-up)",
            "3 chỗ",
            "Không có"
        ],
        "answer": 1,
        "explain": "Nối 2 chỗ liên tiếp: pick + it → pi-kit, it + up → i-tup (đọc liền: pi-ki-tup now)."
    },
    {
        "q": "Cụm \"order a dessert\" nối âm ở vị trí nào?",
        "options": [
            "order + a (orde-ra)",
            "a + dessert",
            "Không nối âm",
            "order + dessert"
        ],
        "answer": 0,
        "explain": "Âm /r/ cuối của \"order\" nối sang \"a\" thành \"orde-ra dessert\"."
    },
    {
        "q": "Cụm \"serve it with rice\" nối âm ở đâu?",
        "options": [
            "serve + it (ser-vit)",
            "it + with",
            "with + rice",
            "Không nối âm"
        ],
        "answer": 0,
        "explain": "Âm cuối /v/ của \"serve\" nối sang \"it\" thành \"ser-vit with rice\"."
    },
    {
        "q": "Cụm \"clean up the table\" nối âm như thế nào?",
        "options": [
            "clea-nup the table",
            "up-the table",
            "the-table",
            "Không nối âm"
        ],
        "answer": 0,
        "explain": "Phụ âm cuối /n/ của \"clean\" nối sang nguyên âm đầu của \"up\" thành \"clea-nup\"."
    }
]
    },
    {
"id": "danh-tu",
"num": "05",
"category": "Danh từ & Mạo từ",
"group": "Từ loại",
"icon": "fa-cube",
"accent": "emerald",
"shortDesc": "Phân biệt đếm được / không đếm được, mạo từ a/an/the và đuôi nhận biết",
"title": "Danh từ (Nouns) & Mạo từ a / an / the",
"formula": "Danh từ đếm được số ít (1 cái): thêm a hoặc an phía trước (dùng an trước âm u, e, o, a, i hoặc h câm). | Danh từ đếm được số nhiều (từ 2 cái trở lên): thêm -s (tận cùng o, s, z, ch, x, sh thêm -es). | Danh từ không đếm được (water, time, information...): KHÔNG dùng a/an và KHÔNG thêm s/es.",
"summary": "Danh từ (N) chỉ người, vật, địa điểm, sự việc, khái niệm. Thường làm Chủ ngữ, Tân ngữ, hoặc đứng sau mạo từ (a/an/the) và tính từ.",
"points": [
    {
        "heading": "Phân biệt Danh từ Đếm được & Không đếm được",
        "rows": [
            {
                "rule": "Đếm được — Số ít",
                "detail": "Bắt buộc dùng a / an phía trước | Dùng \"an\" trước âm nguyên âm (u, e, o, a, i) hoặc \"h\" câm",
                "example": "a bus • an applicant • an hour • a university"
            },
            {
                "rule": "Đếm được — Số nhiều (cơ bản)",
                "detail": "Thêm -s / -es vào cuối từ | Tận cùng o, s, z, ch, x, sh → thêm -es",
                "example": "buses • applicants • watches"
            },
            {
                "rule": "Số nhiều đuôi -y & -f / -fe",
                "detail": "Phụ âm + y → đổi y thành -ies (nguyên âm + y chỉ thêm -s) | Đuôi -f / -fe → đổi thành -ves",
                "example": "city → cities • company → companies • day → days • leaf → leaves • knife → knives"
            },
            {
                "rule": "Không đếm được",
                "detail": "KHÔNG dùng a / an | KHÔNG thêm s / es",
                "example": "information • equipment • water • time • patience"
            },
            {
                "rule": "Mạo từ \"The\"",
                "detail": "Dùng cho cả đếm được & không đếm được khi đối tượng đã xác định, đã nhắc trước đó, là vật duy nhất hoặc so sánh nhất",
                "example": "the book • the water • the sun • the moon • the best"
            }
        ]
    },
    {
        "heading": "Dấu hiệu nhận biết Danh từ qua Đuôi phổ biến",
        "rows": [
            {
                "rule": "Đuôi chỉ người (đếm được)",
                "detail": "-or, -er",
                "example": "doctor • director • teacher"
            },
            {
                "rule": "Đuôi chỉ sự vật sự việc (thường không đếm được)",
                "detail": "-ment, -tion",
                "example": "information • decision • movement"
            }
        ]
    }
],
"tip": "Bẫy hay gặp: \"an\" xét theo ÂM ĐỌC chứ không chỉ mặt chữ → \"an hour\" (chữ h câm), nhưng \"a university\" (đọc như \"du-ni-vơ-si-ti\").",
"quiz": [
    {
        "q": "Chọn mạo từ đúng: \"I need ___ pen to write.\"",
        "options": [
            "a",
            "an",
            "Ø (không dùng)",
            "the"
        ],
        "answer": 0,
        "explain": "\"pen\" là danh từ đếm được số ít, bắt đầu bằng phụ âm /p/ → dùng \"a\"."
    },
    {
        "q": "Chọn mạo từ đúng: \"He has ___ book about job interviews.\"",
        "options": [
            "a",
            "an",
            "Ø (không dùng)",
            "books"
        ],
        "answer": 0,
        "explain": "\"book\" là danh từ đếm được số ít, bắt đầu bằng phụ âm /b/ → dùng \"a\"."
    },
    {
        "q": "Chọn mạo từ đúng: \"They don't have ___ time to finish the work.\"",
        "options": [
            "a",
            "an",
            "Ø (không dùng)",
            "times"
        ],
        "answer": 2,
        "explain": "\"time\" (thời gian nói chung) là danh từ không đếm được → không dùng a/an (Ø)."
    },
    {
        "q": "Chọn mạo từ đúng: \"___ water is essential for life.\"",
        "options": [
            "A",
            "An",
            "Ø (không dùng)",
            "Waters"
        ],
        "answer": 2,
        "explain": "\"water\" là danh từ không đếm được → không dùng a/an và không thêm s (Ø)."
    },
    {
        "q": "Chọn mạo từ đúng: \"He wants to be ___ engineer.\"",
        "options": [
            "a",
            "an",
            "Ø (không dùng)",
            "engineers"
        ],
        "answer": 1,
        "explain": "\"engineer\" là danh từ đếm được số ít, bắt đầu bằng âm nguyên âm /e/ → dùng \"an\"."
    },
    {
        "q": "Chọn mạo từ đúng: \"It took me ___ hour to get there.\"",
        "options": [
            "a",
            "an",
            "Ø (không dùng)",
            "hours"
        ],
        "answer": 1,
        "explain": "\"hour\" có chữ \"h\" câm, bắt đầu bằng âm nguyên âm /aʊ/ → dùng \"an hour\"."
    },
    {
        "q": "Chọn mạo từ đúng: \"They are launching ___ new product next month.\"",
        "options": [
            "a",
            "an",
            "Ø (không dùng)",
            "products"
        ],
        "answer": 0,
        "explain": "\"new product\" là cụm danh từ đếm được số ít, bắt đầu bằng phụ âm /n/ → dùng \"a\"."
    },
    {
        "q": "Chọn mạo từ đúng: \"___ patience is a key to handle customer complaints.\"",
        "options": [
            "A",
            "An",
            "Ø (không dùng)",
            "Patiences"
        ],
        "answer": 2,
        "explain": "\"patience\" (sự kiên nhẫn) là danh từ không đếm được → không dùng a/an (Ø)."
    },
    {
        "q": "Chọn mạo từ đúng: \"He accepted ___ offer to join ___ international project.\"",
        "options": [
            "a / a",
            "an / an",
            "a / Ø",
            "an / Ø"
        ],
        "answer": 1,
        "explain": "Cả \"offer\" và \"international project\" đều là số ít và bắt đầu bằng âm nguyên âm → an / an."
    },
    {
        "q": "Chọn mạo từ đúng: \"The assistant arranged ___ meeting with ___ overseas partners.\"",
        "options": [
            "a / a",
            "an / Ø",
            "a / Ø",
            "Ø / Ø"
        ],
        "answer": 2,
        "explain": "\"meeting\" là số ít → dùng \"a\"; \"overseas partners\" là số nhiều → không dùng a/an (Ø)."
    },
    {
        "q": "Chọn đáp án đúng: \"Lee finally became a ___ of the movie.\"",
        "options": [
            "deliver",
            "manage",
            "director",
            "restaurant"
        ],
        "answer": 2,
        "explain": "Sau \"a\" cần danh từ chỉ người (đuôi -or): director (đạo diễn)."
    },
    {
        "q": "Chọn đáp án đúng: \"We need more ___ about the new company policy.\"",
        "options": [
            "recipes",
            "actors",
            "information",
            "singers"
        ],
        "answer": 2,
        "explain": "\"information\" (thông tin) là danh từ không đếm được, phù hợp nghĩa câu."
    },
    {
        "q": "Chọn đáp án đúng: \"She made a quick ___ after reading the email.\"",
        "options": [
            "decision",
            "waiter",
            "teacher",
            "singer"
        ],
        "answer": 0,
        "explain": "Cụm \"make a decision\" (đưa ra quyết định), đuôi -ion là danh từ."
    },
    {
        "q": "Chọn đáp án đúng: \"The ___ is responsible for managing the team.\"",
        "options": [
            "movement",
            "manager",
            "decision",
            "shipment"
        ],
        "answer": 1,
        "explain": "Chịu trách nhiệm quản lý đội nhóm là người → manager (đuôi -er chỉ người)."
    },
    {
        "q": "Chọn đáp án đúng: \"We saw a nice performance by a famous ___.\"",
        "options": [
            "singer",
            "action",
            "movement",
            "decision"
        ],
        "answer": 0,
        "explain": "Buổi biểu diễn của một ca sĩ nổi tiếng → singer (đuôi -er chỉ người)."
    },
    {
        "q": "Chọn đáp án đúng: \"She's applying for a marketing ___ at a large company.\"",
        "options": [
            "profile",
            "position",
            "hire",
            "ability"
        ],
        "answer": 1,
        "explain": "\"apply for a position\" = ứng tuyển vào một vị trí công việc."
    },
    {
        "q": "Chọn đáp án đúng: \"He isn't the best ___ for this position because he can't speak English.\"",
        "options": [
            "candidate",
            "actor",
            "job",
            "internship"
        ],
        "answer": 0,
        "explain": "\"candidate\" = ứng viên phù hợp nhất cho vị trí này."
    },
    {
        "q": "Chọn đáp án đúng: \"A good leader has the ___ to inspire the team.\"",
        "options": [
            "recruit",
            "profile",
            "résumé",
            "ability"
        ],
        "answer": 3,
        "explain": "\"the ability to + V\" = khả năng làm gì (truyền cảm hứng cho đội nhóm)."
    }
]
    },
    {
"id": "tinh-tu",
"num": "06",
"category": "Tính từ",
"group": "Từ loại",
"icon": "fa-sparkles",
"accent": "teal",
"shortDesc": "Vị trí đặt tính từ trước danh từ / sau to be và các đuôi tính từ hay gặp",
"title": "Tính từ (Adjectives)",
"formula": "Đứng TRƯỚC danh từ (ngược với tiếng Việt) – A good job (một công việc tốt). | Đứng sau động từ To be (am / is / are) hoặc động từ nối – She is friendly (Cô ấy thân thiện). | Đi với danh từ không đếm được thì bỏ a/an – Useful information (thông tin hữu ích).",
"summary": "Tính từ (Adj) là những từ chỉ đặc điểm, tính chất của sự vật, sự việc. Luôn đặt Tính từ đứng trước Danh từ.",
"points": [
    {
        "heading": "Vị trí chuẩn của Tính từ trong câu",
        "rows": [
            {
                "rule": "Đứng trước Danh từ",
                "detail": "a / an + Tính từ + Danh từ đếm được số ít",
                "example": "a beautiful girl • a handsome boy • a new car"
            },
            {
                "rule": "Trước Danh từ không đếm được",
                "detail": "Tính từ + Danh từ (BỎ a / an)",
                "example": "useful information • relevant information"
            },
            {
                "rule": "Đứng sau động từ nối",
                "detail": "Sau: To be (am / is / are) và các động từ nối look, feel, seem, become, very,...",
                "example": "She looks confident • It is useful"
            }
        ]
    },
    {
        "heading": "Dấu hiệu nhận biết Tính từ qua Đuôi phổ biến",
        "rows": [
            {
                "rule": "-ful / -less",
                "detail": "-ful (đầy, có ích) | -less (không có, thiếu)",
                "example": "useful • helpful • beautiful • careless"
            },
            {
                "rule": "-ous / -ive / -able",
                "detail": "Miêu tả tính chất, đặc điểm, khả năng",
                "example": "famous • active • creative • suitable • comfortable"
            },
            {
                "rule": "-al / -ic / -y",
                "detail": "Rất phổ biến trong giao tiếp và bài thi",
                "example": "professional • basic • economic • friendly • happy"
            },
            {
                "rule": "-ing / -ed (Cảm xúc)",
                "detail": "-ing: mô tả bản chất sự vật/người gây ra cảm giác | -ed: mô tả cảm xúc của người bị tác động",
                "example": "interesting / interested • boring / bored • tiring / tired"
            }
        ]
    }
],
"tip": "Bẫy hay gặp nhất: Luôn kiểm tra Danh từ phía sau có đếm được không. Với \"information\" (không đếm được), viết \"useful information\" — KHÔNG viết \"a useful information\".",
"quiz": [
    {
        "q": "Chọn cụm Tính từ + Danh từ ĐÚNG (nghĩa: một công việc tốt):",
        "options": [
            "a job good",
            "a good job",
            "good a job",
            "an good job"
        ],
        "answer": 1,
        "explain": "Tiếng Anh đặt Tính từ trước Danh từ: a + good + job."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một ứng viên phù hợp):",
        "options": [
            "a candidate suitable",
            "suitable a candidate",
            "a suitable candidate",
            "an suitable candidate"
        ],
        "answer": 2,
        "explain": "Đặt tính từ \"suitable\" trước danh từ \"candidate\": a suitable candidate."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: thông tin hữu ích):",
        "options": [
            "a useful information",
            "an useful information",
            "useful information",
            "useful informations"
        ],
        "answer": 2,
        "explain": "\"information\" là danh từ KHÔNG đếm được → bỏ a/an và không thêm s: useful information."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một cơ hội mới):",
        "options": [
            "a new opportunity",
            "an new opportunity",
            "a opportunity new",
            "new a opportunity"
        ],
        "answer": 0,
        "explain": "\"new\" bắt đầu bằng phụ âm /n/ nên dùng \"a\": a new opportunity."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một hồ sơ chuyên nghiệp):",
        "options": [
            "a profile professional",
            "a professional profile",
            "professional a profile",
            "an professional profile"
        ],
        "answer": 1,
        "explain": "Tính từ \"professional\" đứng trước danh từ \"profile\": a professional profile."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một khả năng mạnh mẽ):",
        "options": [
            "a ability strong",
            "an strong ability",
            "a strong ability",
            "strong a ability"
        ],
        "answer": 2,
        "explain": "\"strong\" bắt đầu bằng phụ âm /s/ và đứng trước \"ability\": a strong ability."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một kỳ thực tập hữu ích):",
        "options": [
            "a useful internship",
            "an useful internship",
            "a internship useful",
            "useful a internship"
        ],
        "answer": 0,
        "explain": "\"useful\" đọc là /ˈjuːsfl/ (bắt đầu bằng âm phụ âm /j/) nên dùng \"a\": a useful internship."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một đợt tuyển dụng khó khăn):",
        "options": [
            "a recruitment difficult",
            "a difficult recruitment",
            "difficult a recruitment",
            "an difficult recruitment"
        ],
        "answer": 1,
        "explain": "Tính từ \"difficult\" đứng trước danh từ \"recruitment\": a difficult recruitment."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một vị trí phù hợp):",
        "options": [
            "a position suitable",
            "an suitable position",
            "a suitable position",
            "suitable a position"
        ],
        "answer": 2,
        "explain": "Tính từ \"suitable\" đứng trước danh từ \"position\": a suitable position."
    },
    {
        "q": "Chọn cụm ĐÚNG (nghĩa: một bằng cấp cơ bản):",
        "options": [
            "a qualification basic",
            "basic a qualification",
            "an basic qualification",
            "a basic qualification"
        ],
        "answer": 3,
        "explain": "Tính từ \"basic\" đứng trước danh từ \"qualification\": a basic qualification."
    },
    {
        "q": "Chọn tính từ đúng: \"The professor asked us to include only ___ information in our research paper.\"",
        "options": [
            "relevant",
            "require",
            "confidence",
            "apply"
        ],
        "answer": 0,
        "explain": "Trước danh từ \"information\" cần tính từ → relevant (liên quan, phù hợp)."
    },
    {
        "q": "Chọn tính từ đúng: \"She is ___ to apply for the scholarship because she meets all the requirements.\"",
        "options": [
            "recruitment",
            "eligible",
            "hire",
            "attend"
        ],
        "answer": 1,
        "explain": "Sau to be \"is\" cần tính từ → eligible (đủ điều kiện)."
    }
]
    },
    {
"id": "dong-tu",
"num": "07",
"category": "Động từ",
"group": "Từ loại",
"icon": "fa-bolt",
"accent": "amber",
"shortDesc": "3 nhóm chia động từ Vo, To-V, V-ing và các đuôi động từ phổ biến",
"title": "Động từ (Vo / To-V / V-ing)",
"formula": "Nhóm 1 (can, could, will, should, must) → đi với động từ nguyên mẫu Vo. | Nhóm 2 (want, need, plan, decide, would like) → đi với to + Vo. | Nhóm 3 (enjoy, love, like, finish, suggest) → đi với V-ing.",
"summary": "Động từ (V) là từ chỉ hành động, những gì bạn có thể làm. Đứng sau Chủ ngữ trong câu cơ bản (S + V + O).",
"points": [
    {
        "heading": "Bảng 3 nhóm chia Động từ bắt buộc thuộc",
        "headers": [
            "Nhóm từ khóa",
            "Cấu trúc theo sau",
            "Ví dụ (Bấm nghe)"
        ],
        "rows": [
            {
                "rule": "1. Nguyên mẫu (Vo)",
                "leftList": [
                    {
                        "word": "can",
                        "vi": "có thể"
                    },
                    {
                        "word": "could",
                        "vi": "có thể (lịch sự / quá khứ)"
                    },
                    {
                        "word": "will",
                        "vi": "sẽ"
                    },
                    {
                        "word": "should",
                        "vi": "nên"
                    },
                    {
                        "word": "must",
                        "vi": "phải"
                    }
                ],
                "targetBadge": " Vo",
                "example": "We will hire • You should apply • I can help"
            },
            {
                "rule": "2. Động từ To-V",
                "leftList": [
                    {
                        "word": "want",
                        "vi": "muốn"
                    },
                    {
                        "word": "need",
                        "vi": "cần"
                    },
                    {
                        "word": "plan",
                        "vi": "dự định"
                    },
                    {
                        "word": "decide",
                        "vi": "quyết định"
                    },
                    {
                        "word": "would like",
                        "vi": "muốn (lịch sự)"
                    }
                ],
                "targetBadge": " To + Vo",
                "example": "I want to eat • We plan to visit • They need to offer"
            },
            {
                "rule": "3. Động từ V-ing",
                "leftList": [
                    {
                        "word": "enjoy",
                        "vi": "thích thú"
                    },
                    {
                        "word": "love",
                        "vi": "yêu thích"
                    },
                    {
                        "word": "like",
                        "vi": "thích"
                    },
                    {
                        "word": "finish",
                        "vi": "hoàn thành"
                    },
                    {
                        "word": "suggest",
                        "vi": "đề xuất"
                    }
                ],
                "targetBadge": " V-ing",
                "example": "I enjoy sleeping • Tom finishes doing • He suggests buying"
            }
        ]
    },
    {
        "heading": "Dấu hiệu nhận biết Động từ qua Đuôi phổ biến",
        "rows": [
            {
                "rule": "-ize / -ise",
                "detail": "Tổ chức, chuyên môn hóa, nhận ra...",
                "example": "organize • specialize • realize"
            },
            {
                "rule": "-ate / -en / -ify",
                "detail": "Tạo ra, vận hành, làm cho trở nên...",
                "example": "create • operate • widen • simplify • clarify"
            }
        ]
    },
    {
        "heading": "Cấu trúc mở rộng hay gặp trong giao tiếp & bài thi",
        "rows": [
            {
                "rule": "let / make + O + Vo",
                "detail": "Để ai làm gì (let) / Bắt, khiến ai làm gì (make) → động từ theo sau giữ nguyên Vo",
                "example": "let me go • make him laugh"
            },
            {
                "rule": "stop + V-ing ≠ stop + to V",
                "detail": "stop + V-ing: dừng hẳn việc đang làm | stop + to V: dừng lại để làm việc khác",
                "example": "stop smoking (bỏ thuốc) • stop to buy water (dừng lại để mua nước)"
            },
            {
                "rule": "remember / forget",
                "detail": "+ V-ing: nhớ/quên việc ĐÃ làm | + to V: nhớ/quên PHẢI làm việc gì",
                "example": "remember locking the door (nhớ đã khóa) • remember to lock the door (nhớ phải khóa)"
            }
        ]
    }
],
"tip": "Chỉ cần nhớ đúng 3 nhóm 5 từ khóa: can/could/will/should/must + Vo | want/need/plan/decide/would like + to V | enjoy/love/like/finish/suggest + V-ing.",
"quiz": [
    {
        "q": "Câu 1: \"I want ___ (be) a chef in the future.\"",
        "options": [
            "be",
            "to be",
            "being",
            "been"
        ],
        "answer": 1,
        "explain": "Sau \"want\" luôn dùng to V: want to be."
    },
    {
        "q": "Câu 2: \"She enjoys ___ (work) as a candidate at the company.\"",
        "options": [
            "work",
            "to work",
            "working",
            "worked"
        ],
        "answer": 2,
        "explain": "Sau \"enjoy\" luôn dùng V-ing: enjoys working."
    },
    {
        "q": "Câu 3: \"We plan ___ (visit) Da Lat next month.\"",
        "options": [
            "visit",
            "to visit",
            "visiting",
            "visited"
        ],
        "answer": 1,
        "explain": "Sau \"plan\" luôn dùng to V: plan to visit."
    },
    {
        "q": "Câu 4: \"They need ___ (offer) the position to the best candidate.\"",
        "options": [
            "offer",
            "to offer",
            "offering",
            "offered"
        ],
        "answer": 1,
        "explain": "Sau \"need\" luôn dùng to V: need to offer."
    },
    {
        "q": "Câu 5: \"We will ___ (hire) the new employees next month.\"",
        "options": [
            "hire",
            "to hire",
            "hiring",
            "hired"
        ],
        "answer": 0,
        "explain": "Sau động từ khuyết thiếu \"will\" luôn giữ nguyên Vo: will hire."
    },
    {
        "q": "Câu 6: \"My mom loves ___ (assist) the neighbors.\"",
        "options": [
            "assist",
            "assisting",
            "assisted",
            "assists"
        ],
        "answer": 1,
        "explain": "Theo quy tắc nhóm 3, sau \"love\" dùng V-ing: loves assisting."
    },
    {
        "q": "Câu 7: \"Do you want ___ (drink) coffee or tea?\"",
        "options": [
            "drink",
            "to drink",
            "drinking",
            "drank"
        ],
        "answer": 1,
        "explain": "Sau \"want\" luôn dùng to V: want to drink."
    },
    {
        "q": "Câu 8: \"You should ___ (apply) for the job before the deadline.\"",
        "options": [
            "apply",
            "to apply",
            "applying",
            "applied"
        ],
        "answer": 0,
        "explain": "Sau động từ khuyết thiếu \"should\" luôn dùng Vo: should apply."
    },
    {
        "q": "Câu 9: \"We need ___ (get) up early tomorrow.\"",
        "options": [
            "get",
            "to get",
            "getting",
            "got"
        ],
        "answer": 1,
        "explain": "Sau \"need\" luôn dùng to V: need to get up."
    },
    {
        "q": "Câu 10: \"Tom finishes ___ (do) his homework at 9 PM.\"",
        "options": [
            "do",
            "to do",
            "doing",
            "did"
        ],
        "answer": 2,
        "explain": "Sau \"finish\" luôn dùng V-ing: finishes doing."
    },
    {
        "q": "Câu 11: \"I enjoy ___ (watch) cartoons on weekends.\"",
        "options": [
            "watch",
            "to watch",
            "watching",
            "watched"
        ],
        "answer": 2,
        "explain": "Sau \"enjoy\" luôn dùng V-ing: enjoy watching."
    },
    {
        "q": "Câu 12: \"They will ___ (pick up) customers from Korea.\"",
        "options": [
            "pick up",
            "to pick up",
            "picking up",
            "picked up"
        ],
        "answer": 0,
        "explain": "Sau \"will\" luôn dùng Vo: will pick up."
    },
    {
        "q": "Câu 13: \"She starts ___ (cook) at 5 PM.\"",
        "options": [
            "cook",
            "cooking",
            "cooked",
            "cooks"
        ],
        "answer": 1,
        "explain": "Sau \"start\" dùng V-ing (hoặc to V): starts cooking."
    },
    {
        "q": "Câu 14: \"He suggests ___ (buy) a new phone.\"",
        "options": [
            "buy",
            "to buy",
            "buying",
            "bought"
        ],
        "answer": 2,
        "explain": "Sau \"suggest\" luôn dùng V-ing: suggests buying."
    },
    {
        "q": "Câu 15: \"We love ___ (go) to the beach.\"",
        "options": [
            "go",
            "going",
            "went",
            "gone"
        ],
        "answer": 1,
        "explain": "Sau \"love\" dùng V-ing: love going."
    },
    {
        "q": "Tìm & sửa lỗi sai: \"He enjoys to read books every day.\"",
        "options": [
            "enjoys → enjoy",
            "to read → reading",
            "books → book",
            "Câu đã đúng"
        ],
        "answer": 1,
        "explain": "Sau \"enjoy\" luôn dùng V-ing → sửa \"to read\" thành \"reading\"."
    },
    {
        "q": "Tìm & sửa lỗi sai: \"I finish do my homework before dinner.\"",
        "options": [
            "finish → finishes",
            "do → doing",
            "homework → homeworks",
            "Câu đã đúng"
        ],
        "answer": 1,
        "explain": "Sau \"finish\" luôn dùng V-ing → sửa \"do\" thành \"doing\"."
    },
    {
        "q": "Tìm & sửa lỗi sai: \"She decided helping me with the project.\"",
        "options": [
            "decided → decide",
            "helping → to help",
            "with → for",
            "Câu đã đúng"
        ],
        "answer": 1,
        "explain": "Sau \"decide\" luôn dùng to V → sửa \"helping\" thành \"to help\"."
    },
    {
        "q": "Tìm & sửa lỗi sai: \"They can't waiting for a long time.\"",
        "options": [
            "can't → don't can",
            "waiting → wait",
            "for → to",
            "Câu đã đúng"
        ],
        "answer": 1,
        "explain": "Sau động từ khuyết thiếu \"can't\" luôn dùng Vo → sửa \"waiting\" thành \"wait\"."
    },
    {
        "q": "Tìm & sửa lỗi sai: \"I suggest to go home after the meeting.\"",
        "options": [
            "suggest → suggests",
            "to go → going",
            "after → before",
            "Câu đã đúng"
        ],
        "answer": 1,
        "explain": "Sau \"suggest\" luôn dùng V-ing → sửa \"to go\" thành \"going\"."
    }
]
    },
    {
"id": "dai-tu",
"num": "08",
"category": "Đại từ",
"group": "Từ loại",
"icon": "fa-people-arrows",
"accent": "rose",
"shortDesc": "Bảng 7 cặp đại từ Chủ ngữ – Tân ngữ và cách chọn vị trí trong câu",
"title": "Đại từ",
"formula": "Đứng trước động từ → dùng Đại từ Chủ ngữ: I, you, we, they, he, she, it. | Đứng sau động từ hoặc giới từ → dùng Đại từ Tân ngữ: me, you, us, them, him, her, it.",
"summary": "Đại từ (Pron) là những từ dùng để thay thế cho danh từ hoặc cụm danh từ khác, tránh để lặp từ.",
"points": [
    {
        "heading": "Bảng 7 cặp Đại từ Chủ ngữ (S) & Đại từ Tân ngữ (O)",
        "tableType": "pronoun",
        "rows": [
            {
                "subject": "I",
                "object": "Me",
                "meaning": "Tôi / Tớ / Mình",
                "example": "I like this hotel • The staff helped me"
            },
            {
                "subject": "You",
                "object": "You",
                "meaning": "Bạn / Các bạn",
                "example": "You are friendly • We will meet you tomorrow"
            },
            {
                "subject": "We",
                "object": "Us",
                "meaning": "Chúng tôi / Chúng ta",
                "example": "We love to travel • Please help us"
            },
            {
                "subject": "They",
                "object": "Them",
                "meaning": "Họ / Bọn họ / Chúng nó",
                "example": "They invited us • Everyone respects them"
            },
            {
                "subject": "He",
                "object": "Him",
                "meaning": "Anh ấy / Ông ấy",
                "example": "He works at the station • I saw him yesterday"
            },
            {
                "subject": "She",
                "object": "Her",
                "meaning": "Cô ấy / Bà ấy",
                "example": "She is going to the station • Everyone likes her"
            },
            {
                "subject": "It",
                "object": "It",
                "meaning": "Nó (vật, con vật, ý niệm,...)",
                "example": "It is a new system • I love it"
            }
        ]
    },
    {
        "heading": "Quy tắc chọn vị trí Đại từ",
        "bullets": [
            "Đứng trước động từ → Chọn Đại từ Chủ ngữ (I, you, we, they, he, she, it).",
            "Đứng sau động từ → Chọn Đại từ Tân ngữ (me, you, us, them, him, her, it).",
            "Đứng sau giới từ → Chọn Đại từ Tân ngữ (me, you, us, them, him, her, it)."
        ]
    }
],
"tip": "Mẹo nhìn 1 giây: Nhìn ngay phía trước chỗ trống — thấy động từ hoặc giới từ (to, with, of, at...) là CHẮC CHẮN chọn cột Tân ngữ (me, us, them, him, her). Đứng đầu câu trước động từ thì chọn Chủ ngữ!",
"quiz": [
    {
        "q": "Câu 1: \"___ (I / Me) like to travel by train.\"",
        "options": [
            "I",
            "Me",
            "We",
            "Us"
        ],
        "answer": 0,
        "explain": "Đứng trước động từ \"like\" làm chủ ngữ → dùng đại từ chủ ngữ \"I\"."
    },
    {
        "q": "Câu 2: \"___ (She / Her) is going to the railway station.\"",
        "options": [
            "Her",
            "She",
            "They",
            "Him"
        ],
        "answer": 1,
        "explain": "Đứng trước động từ \"is going\" làm chủ ngữ → dùng \"She\"."
    },
    {
        "q": "Câu 3: \"They invited ___ (we / us) to the party.\"",
        "options": [
            "we",
            "us",
            "them",
            "they"
        ],
        "answer": 1,
        "explain": "Đứng sau động từ \"invited\" làm tân ngữ → dùng \"us\"."
    },
    {
        "q": "Câu 4: \"Do you see ___ (they / them) at the station?\"",
        "options": [
            "they",
            "them",
            "we",
            "us"
        ],
        "answer": 1,
        "explain": "Đứng sau động từ \"see\" làm tân ngữ → dùng \"them\"."
    },
    {
        "q": "Câu 5: \"I saw ___ (he / him) at the train station yesterday.\"",
        "options": [
            "he",
            "him",
            "them",
            "she"
        ],
        "answer": 1,
        "explain": "Đứng sau động từ \"saw\" làm tân ngữ → dùng \"him\"."
    },
    {
        "q": "Câu 6: \"This is my friend. I know ___ (he / him) very well.\"",
        "options": [
            "he",
            "him",
            "her",
            "them"
        ],
        "answer": 1,
        "explain": "Đứng sau động từ \"know\" làm tân ngữ → dùng \"him\"."
    },
    {
        "q": "Câu 7: \"I'm going with ___ (they / them) to the railway station.\"",
        "options": [
            "they",
            "them",
            "we",
            "us"
        ],
        "answer": 1,
        "explain": "Đứng sau giới từ \"with\" → bắt buộc dùng đại từ tân ngữ \"them\"."
    },
    {
        "q": "Câu 8: \"The teacher is talking to ___ (she / her) right now.\"",
        "options": [
            "she",
            "her",
            "him",
            "they"
        ],
        "answer": 1,
        "explain": "Đứng sau giới từ \"to\" → dùng đại từ tân ngữ \"her\"."
    },
    {
        "q": "Câu 9: \"___ (We / Us) love to travel by train!\"",
        "options": [
            "Us",
            "We",
            "Them",
            "They"
        ],
        "answer": 1,
        "explain": "Đứng đầu câu trước động từ \"love\" làm chủ ngữ → dùng \"We\"."
    },
    {
        "q": "Câu 10: \"I don't know where ___ (he / him) is.\"",
        "options": [
            "him",
            "he",
            "his",
            "them"
        ],
        "answer": 1,
        "explain": "Đứng trước động từ \"is\" làm chủ ngữ của mệnh đề sau → dùng \"he\"."
    },
    {
        "q": "Câu 11 (Thay thế từ gạch chân): \"I met Anna and Peter at the hotel. → I met ___ at the hotel.\"",
        "options": [
            "they",
            "them",
            "us",
            "him"
        ],
        "answer": 1,
        "explain": "\"Anna and Peter\" (2 người, số nhiều) đứng sau động từ \"met\" → thay bằng \"them\"."
    },
    {
        "q": "Câu 12 (Thay thế): \"My mother and I booked a room. → ___ booked a room.\"",
        "options": [
            "Us",
            "They",
            "We",
            "Them"
        ],
        "answer": 2,
        "explain": "\"My mother and I\" (có tôi → chúng tôi) đứng đầu câu làm chủ ngữ → thay bằng \"We\"."
    },
    {
        "q": "Câu 13 (Thay thế): \"Look at Tom and me. Take a photo of ___.\"",
        "options": [
            "we",
            "us",
            "them",
            "me"
        ],
        "answer": 1,
        "explain": "\"Tom and me\" (chúng tôi) đứng sau giới từ \"of\" → dùng tân ngữ \"us\"."
    },
    {
        "q": "Câu 14 (Thay thế): \"My parents are kind. Everyone respects ___.\"",
        "options": [
            "they",
            "them",
            "us",
            "him"
        ],
        "answer": 1,
        "explain": "\"My parents\" (bố mẹ tôi — số nhiều) đứng sau động từ \"respects\" → dùng \"them\"."
    },
    {
        "q": "Câu 15 (Thay thế): \"This is the new train system. I love ___.\"",
        "options": [
            "them",
            "him",
            "it",
            "her"
        ],
        "answer": 2,
        "explain": "\"the new train system\" là sự vật số ít → thay bằng \"it\"."
    }
]
    },
    {
"id": "hien-tai-don",
"num": "09",
"category": "Hiện tại đơn",
"group": "Các thì",
"icon": "fa-calendar-check",
"accent": "blue",
"shortDesc": "Tách rõ 2 bảng Động từ thường & To be, quy tắc thêm -es và dấu hiệu",
"title": "Thì Hiện Tại Đơn (Present Simple)",
"formula": "Cấu trúc: S + V + O.| HTD dùng khi: diễn tả thói quen lặp lại (always, usually, often, sometimes, every day, in the morning,...)",
"summary": "HTD diễn tả thói quen lặp lại, sự thật hiển nhiên, chân lý, hoặc lịch trình cố định (tàu xe, thời khóa biểu).",
"points": [
    {
        "heading": "Bảng 1: Công thức với Động từ thường (V thường)",
        "rows": [
            {
                "rule": "Khẳng định (+)",
                "detail": "I / You / We / They / Số nhiều + Vo | He / She / It / Số ít + V(s/es)",
                "example": "I book a flight • He travels every week"
            },
            {
                "rule": "Phủ định (-)",
                "detail": "I / You / We / They + don't + Vo | He / She / It + doesn't + Vo",
                "example": "They don't arrive late • She doesn't book a room"
            },
            {
                "rule": "Câu hỏi (?)",
                "detail": "Do + I / you / we / they + Vo? | Does + he / she / it + Vo?",
                "example": "Do you pack your suitcase? • Does he fly often?"
            },
            {
                "rule": "Quy tắc thêm -es",
                "detail": "Tận cùng bằng: o, s, z, ch, x, sh → thêm -es | Các động từ còn lại → chỉ thêm -s",
                "example": "go → goes • buzz → buzzes • watch → watches • fix → fixes • wash → washes • pass → passes"
            },
            {
                "rule": "Quy tắc với đuôi -y",
                "detail": "Phụ âm + y → đổi y thành -ies | Nguyên âm + y → chỉ thêm -s",
                "example": "study → studies • fly → flies • try → tries • play → plays • buy → buys"
            }
        ]
    },
    {
        "heading": "Bảng 2: Công thức với Động từ To be (am / is / are)",
        "rows": [
            {
                "rule": "Khẳng định (+)",
                "detail": "S + Vbe (am / is / are) + n/adj",
                "example": "My mother is a cook • My mom is on the bus"
            },
            {
                "rule": "Phủ định (-)",
                "detail": "S + Vbe (am / is / are) + not + n/adj",
                "example": "They aren't Spanish • He isn't late"
            },
            {
                "rule": "Câu hỏi (?)",
                "detail": "Vbe (am / is / are) + S + n/adj?|Đảo To be ra đầu câu không mượn Do / Does",
                "example": "Are you ready? • Is she at the hotel?"
            },
            {
                "rule": "Cách chia To be",
                "detail": "I + am| He / She / It / Số ít + is| You / We / They / Số nhiều + are",
                "example": "I am a student • She is friendly • They are English"
            }
        ]
    },
    {
        "heading": "Dấu hiệu nhận biết Thì Hiện Tại Đơn",
        "bullets": [
            "Trạng từ tần suất: always (luôn luôn), usually (thường xuyên), often (thường), sometimes (thỉnh thoảng), rarely (hiếm khi), never (không bao giờ).",
            "Thời gian lặp lại: every day / week / month / year, once / twice a week, on Mondays / Tuesdays, in the morning / afternoon / evening."
        ]
    }
],
"tip": "Mẹo thêm -es: nhớ 6 đuôi o, s, z, ch, x, sh và một số từ có ss (pass → passes). Lưu ý: khi đã mượn don't / doesn't / Do / Does thì động từ chính luôn trở về nguyên mẫu Vo!",
"quiz": [
    {
        "q": "Câu 1: \"They ___ (take) the bus to work every day.\"",
        "options": [
            "take",
            "takes",
            "taking",
            "took"
        ],
        "answer": 0,
        "explain": "Chủ ngữ \"They\" (số nhiều) → giữ nguyên Vo: take."
    },
    {
        "q": "Câu 2: \"I ___ (not/like) the food at the restaurant.\"",
        "options": [
            "doesn't like",
            "don't like",
            "am not like",
            "not like"
        ],
        "answer": 1,
        "explain": "Chủ ngữ \"I\" dùng trợ động từ phủ định \"don't + Vo\": don't like."
    },
    {
        "q": "Câu 3: \"He ___ (go) to the office at 8 am.\"",
        "options": [
            "go",
            "gos",
            "goes",
            "going"
        ],
        "answer": 2,
        "explain": "Chủ ngữ \"He\" và động từ \"go\" kết thúc bằng \"o\" → thêm -es: goes."
    },
    {
        "q": "Câu 4: \"She ___ (work) at the reception desk.\"",
        "options": [
            "work",
            "works",
            "workes",
            "working"
        ],
        "answer": 1,
        "explain": "Chủ ngữ \"She\" (số ít) → thêm -s: works."
    },
    {
        "q": "Câu 5: \"My mom ___ (be) on the bus now. Don't call her.\"",
        "options": [
            "am",
            "is",
            "are",
            "be"
        ],
        "answer": 1,
        "explain": "\"My mom\" là chủ ngữ số ít → dùng to be \"is\"."
    },
    {
        "q": "Câu 6: \"___ (you/check in) at the hotel?\"",
        "options": [
            "Does you check in",
            "Are you check in",
            "Do you check in",
            "Do you checks in"
        ],
        "answer": 2,
        "explain": "Câu hỏi với động từ thường và chủ ngữ \"you\" → Do you + Vo: Do you check in?"
    },
    {
        "q": "Câu 7: \"We often ___ (watch) television in the evenings.\"",
        "options": [
            "watch",
            "watches",
            "watching",
            "watched"
        ],
        "answer": 0,
        "explain": "Chủ ngữ \"We\" → giữ nguyên Vo: watch."
    },
    {
        "q": "Câu 8: \"She ___ (read) a book every night.\"",
        "options": [
            "read",
            "reads",
            "reades",
            "reading"
        ],
        "answer": 1,
        "explain": "Chủ ngữ \"She\" (số ít) → thêm -s: reads."
    },
    {
        "q": "Câu 9: \"They ___ (not/be) Spanish. They ___ (be) English.\"",
        "options": [
            "isn't / is",
            "don't be / are",
            "aren't / are",
            "aren't / is"
        ],
        "answer": 2,
        "explain": "Chủ ngữ \"They\" đi với to be số nhiều: aren't / are."
    },
    {
        "q": "Câu 10: \"The company ___ (offer) a good pension plan.\"",
        "options": [
            "offer",
            "offers",
            "offeres",
            "offering"
        ],
        "answer": 1,
        "explain": "\"The company\" là danh từ số ít → thêm -s: offers."
    },
    {
        "q": "Câu 11: \"I ___ (prefer) traveling by plane.\"",
        "options": [
            "prefer",
            "prefers",
            "preferring",
            "preferred"
        ],
        "answer": 0,
        "explain": "Chủ ngữ \"I\" → giữ nguyên Vo: prefer."
    },
    {
        "q": "Câu 12: \"___ (she/confirm) your ticket?\"",
        "options": [
            "Do she confirm",
            "Does she confirms",
            "Does she confirm",
            "Is she confirm"
        ],
        "answer": 2,
        "explain": "Câu hỏi chủ ngữ \"she\" → Does she + Vo (bỏ s): Does she confirm?"
    },
    {
        "q": "Câu 13: \"The train usually ___ (leave) at 6pm.\"",
        "options": [
            "leave",
            "leaves",
            "leaving",
            "left"
        ],
        "answer": 1,
        "explain": "\"The train\" là số ít → thêm -s: leaves."
    },
    {
        "q": "Câu 14: \"She ___ (not/understand) the rules.\"",
        "options": [
            "don't understand",
            "doesn't understands",
            "doesn't understand",
            "isn't understand"
        ],
        "answer": 2,
        "explain": "Phủ định ngôi thứ 3 số ít → doesn't + Vo: doesn't understand."
    },
    {
        "q": "Câu 15: \"We never ___ (reserve) our tickets online.\"",
        "options": [
            "reserve",
            "reserves",
            "reserving",
            "reserved"
        ],
        "answer": 0,
        "explain": "Chủ ngữ \"We\" → giữ nguyên Vo: reserve."
    },
    {
        "q": "Sắp xếp câu đúng (SVO): (every year / a flight / I / book / to my hometown)",
        "options": [
            "I book a flight to my hometown every year.",
            "Every year book I a flight to my hometown.",
            "I to my hometown book a flight every year.",
            "A flight I book to my hometown every year."
        ],
        "answer": 0,
        "explain": "Cấu trúc chuẩn S + V + O + Nơi chốn + Thời gian: I book a flight to my hometown every year."
    },
    {
        "q": "Sắp xếp câu đúng (SVO): (the delay / They / announce / in the morning)",
        "options": [
            "The delay they announce in the morning.",
            "They announce the delay in the morning.",
            "In the morning announce they the delay.",
            "They the delay announce in the morning."
        ],
        "answer": 1,
        "explain": "Cấu trúc S + V + O + Thời gian: They announce the delay in the morning."
    },
    {
        "q": "Sắp xếp câu đúng (SVO): (We / carry / our luggage / often)",
        "options": [
            "We carry often our luggage.",
            "Often carry we our luggage.",
            "We often carry our luggage.",
            "Our luggage we often carry."
        ],
        "answer": 2,
        "explain": "Trạng từ tần suất \"often\" đứng trước động từ thường: We often carry our luggage."
    }
]
    },
    {
"id": "hien-tai-tiep-dien",
"num": "10",
"category": "Hiện tại tiếp diễn",
"group": "Các thì",
"icon": "fa-spinner",
"accent": "violet",
"shortDesc": "Công thức S + am/is/are + V-ing, dấu hiệu nhận biết và bẫy động từ trạng thái",
"title": "Thì Hiện Tại Tiếp Diễn (Present Continuous)",
"formula": "HTTD dùng khi: hành động đang xảy ra ngay lúc nói (now, right now, at the moment, Look!, Listen!,...). | Lưu ý: Động từ chỉ trạng thái (know, understand, want, need, love, hate...) KHÔNG chia tiếp diễn.",
"summary": "Diễn tả hành động đang xảy ra ngay lúc nói, hành động tạm thời quanh hiện tại, hoặc kế hoạch chắc chắn đã sắp xếp trong tương lai gần.",
"points": [
    {
        "heading": "Công thức Thì Hiện Tại Tiếp Diễn",
        "rows": [
            {
                "rule": "Khẳng định (+)",
                "detail": "I + am + V-ing | He / She / It / Số ít + is + V-ing | You / We / They / Số nhiều + are + V-ing",
                "example": "I am studying now • She is cooking dinner • They are working"
            },
            {
                "rule": "Phủ định (-)",
                "detail": "I + am not + V-ing | He / She / It + isn't + V-ing | You / We / They + aren't + V-ing",
                "example": "I am not sleeping • He isn't watching TV • We aren't going out"
            },
            {
                "rule": "Câu hỏi (?)",
                "detail": "Am / Is / Are + S + V-ing? | Đảo To be ra đầu câu",
                "example": "Are you listening? • Is she coming tomorrow?"
            }
        ]
    },
    {
        "heading": "Dấu hiệu nhận biết & Lưu ý tránh bẫy",
        "bullets": [
            "Từ chỉ ngay lúc nói: now (bây giờ), right now (ngay lúc này), at the moment, at present (hiện tại).",
            "Câu mệnh lệnh đầu câu: Look! (Nhìn kìa!), Listen! (Nghe kìa!), Be quiet! (Giữ im lặng!).",
            "LƯU Ý QUAN TRỌNG: KHÔNG dùng thì này với động từ chỉ trạng thái / tri giác: know (biết), understand (hiểu), love (yêu), hate (ghét), want (muốn), need (cần), seem (dường như), belong (thuộc về) → chia ở Hiện tại đơn."
        ]
    }
],
"tip": "Bẫy thi hay gặp nhất: Dù câu có chữ \"now\" nhưng gặp động từ trạng thái (know, understand, want, need, love, hate...) thì VẪN chia Hiện tại đơn! (VD: \"I understand now\" — KHÔNG viết \"I am understanding now\").",
"quiz": [
    {
        "q": "Câu 1: \"Listen! Someone ___ (knock) at the door.\"",
        "options": [
            "knocks",
            "is knocking",
            "are knocking",
            "knocking"
        ],
        "answer": 1,
        "explain": "Có dấu hiệu \"Listen!\" và chủ ngữ số ít \"Someone\" → is knocking."
    },
    {
        "q": "Câu 2: \"They ___ (watch) a movie at the moment.\"",
        "options": [
            "watch",
            "is watching",
            "are watching",
            "watches"
        ],
        "answer": 2,
        "explain": "Có \"at the moment\" và chủ ngữ \"They\" → are watching."
    },
    {
        "q": "Câu 3: \"Be quiet! The baby ___ (sleep).\"",
        "options": [
            "sleeps",
            "is sleeping",
            "are sleeping",
            "sleep"
        ],
        "answer": 1,
        "explain": "Có câu mệnh lệnh \"Be quiet!\" và \"The baby\" (số ít) → is sleeping."
    },
    {
        "q": "Câu 4: \"I ___ (not/work) right now. I'm taking a break.\"",
        "options": [
            "don't work",
            "am not working",
            "isn't working",
            "not working"
        ],
        "answer": 1,
        "explain": "Có \"right now\" và chủ ngữ \"I\" → am not working."
    },
    {
        "q": "Câu 5: \"___ (you/wait) for the bus?\"",
        "options": [
            "Do you wait",
            "Is you waiting",
            "Are you waiting",
            "You are waiting"
        ],
        "answer": 2,
        "explain": "Câu hỏi Hiện tại tiếp diễn chủ ngữ \"you\" → Are you + V-ing."
    },
    {
        "q": "Câu 6: \"My sister ___ (cook) dinner in the kitchen right now.\"",
        "options": [
            "cooks",
            "is cooking",
            "are cooking",
            "cooking"
        ],
        "answer": 1,
        "explain": "Có \"right now\" và chủ ngữ số ít \"My sister\" → is cooking."
    },
    {
        "q": "Câu 7: \"We ___ (study) English together at the moment.\"",
        "options": [
            "study",
            "is studying",
            "are studying",
            "studies"
        ],
        "answer": 2,
        "explain": "Có \"at the moment\" và chủ ngữ \"We\" → are studying."
    },
    {
        "q": "Câu 8: \"He ___ (not/listen) to music now; he is reading a book.\"",
        "options": [
            "doesn't listen",
            "isn't listening",
            "aren't listening",
            "not listening"
        ],
        "answer": 1,
        "explain": "Phủ định Hiện tại tiếp diễn chủ ngữ \"He\" → isn't listening."
    },
    {
        "q": "Câu 9: \"___ (they/work) on a new project at present?\"",
        "options": [
            "Do they work",
            "Is they working",
            "Are they working",
            "They are working"
        ],
        "answer": 2,
        "explain": "Có \"at present\" và chủ ngữ \"they\" → Are they working?"
    },
    {
        "q": "Câu 10: \"Look! It ___ (rain) heavily outside.\"",
        "options": [
            "rains",
            "is raining",
            "are raining",
            "rain"
        ],
        "answer": 1,
        "explain": "Có \"Look!\" và chủ ngữ \"It\" → is raining."
    },
    {
        "q": "Câu 11 (Bẫy động từ trạng thái): \"I ___ (understand) this rule now.\"",
        "options": [
            "am understanding",
            "understand",
            "is understanding",
            "understanding"
        ],
        "answer": 1,
        "explain": "\"understand\" là động từ chỉ tri giác/trạng thái → KHÔNG chia tiếp diễn, dùng Hiện tại đơn: understand."
    },
    {
        "q": "Câu 12 (Bẫy động từ trạng thái): \"She ___ (want) a cup of coffee right now.\"",
        "options": [
            "is wanting",
            "wants",
            "are wanting",
            "wanting"
        ],
        "answer": 1,
        "explain": "\"want\" là động từ trạng thái → KHÔNG chia tiếp diễn, dùng Hiện tại đơn: wants."
    },
    {
        "q": "Câu 13: \"We ___ (fly) to Da Nang tomorrow morning. We already bought the tickets.\"",
        "options": [
            "fly",
            "are flying",
            "is flying",
            "flies"
        ],
        "answer": 1,
        "explain": "Kế hoạch chắc chắn đã sắp xếp (đã mua vé) trong tương lai gần → dùng Hiện tại tiếp diễn: are flying."
    },
    {
        "q": "Câu 14: \"She ___ (sit) at the reception desk at present.\"",
        "options": [
            "sits",
            "is siting",
            "is sitting",
            "are sitting"
        ],
        "answer": 2,
        "explain": "Có \"at present\" và \"sit\" gấp đôi chữ t → is sitting."
    },
    {
        "q": "Câu 15: \"Why ___ (he/not/answer) the phone right now?\"",
        "options": [
            "doesn't he answer",
            "isn't he answering",
            "aren't he answering",
            "he isn't answering"
        ],
        "answer": 1,
        "explain": "Câu hỏi phủ định Hiện tại tiếp diễn chủ ngữ \"he\" → isn't he answering."
    }
]
    },
    {
"id": "them-ing",
"num": "11",
"category": "Quy tắc thêm -ing",
"group": "Thêm -ing",
"icon": "fa-plus",
"accent": "amber",
"shortDesc": "5 quy tắc thêm -ing, cách gấp đôi chữ cuối, ngoại lệ & cụm động từ (shut down)",
"title": "Quy tắc thêm đuôi -ing chuẩn xác",
"formula": "Động từ thông thường → thêm thẳng -ing vào cuối từ (work → working). | Tận cùng 1 chữ -e câm → bỏ e rồi thêm -ing (make → making); đuôi -ee giữ nguyên (see → seeing). | Tận cùng bằng -ie → đổi ie thành y rồi thêm -ing (lie → lying). | Từ 1 âm tiết kết thúc [1 nguyên âm + 1 phụ âm] → gấp đôi chữ cuối (run → running), trừ w, x, y. | Cụm động từ 2 từ (shut down, pick up...) → chỉ thêm -ing vào động từ đứng trước (shutting down,...).",
"summary": "Tổng hợp đầy đủ 5 quy tắc thêm đuôi -ing, cách nhận biết khi nào gấp đôi phụ âm cuối, 3 trường hợp không gấp đôi và cách chia cụm động từ.",
"points": [
    {
        "heading": "Bảng 1: 5 Quy tắc thêm đuôi -ing cơ bản",
        "rows": [
            {
                "rule": "1. Trường hợp thông thường",
                "detail": "Thêm thẳng -ing vào cuối động từ gốc",
                "example": "work → working • cook → cooking • watch → watching • help → helping"
            },
            {
                "rule": "2. Tận cùng 1 chữ -e câm",
                "detail": "Bỏ chữ e ở cuối rồi thêm -ing | Lưu ý: đuôi -ee thì giữ nguyên (không bỏ e)",
                "example": "make → making • write → writing • come → coming • take → taking • see → seeing"
            },
            {
                "rule": "3. Tận cùng bằng -ie",
                "detail": "Đổi ie → y rồi thêm -ing",
                "example": "lie → lying • die → dying • tie → tying"
            },
            {
                "rule": "4. Từ  có 1 âm tiết",
                "detail": "1 âm tiết, 2 chữ cuối là [1 nguyên âm (u,e,o,a,i) + 1 phụ âm] → gấp đôi chữ cuối rồi thêm -ing | Ví dụ: run (u + n) → running",
                "example": "run → running • sit → sitting • stop → stopping • swim → swimming • shut → shutting"
            },
            {
                "rule": "5. Cụm động từ",
                "detail": "[Động từ đầu + ing] + [Từ phía sau giữ nguyên]",
                "example": "shut down → shutting down • pick up → picking up • get up → getting up • turn off → turning off"
            },
            {
                "rule": "6. Từ có 2 âm tiết trở lên",
                "detail": "Kết thúc [1 nguyên âm + 1 phụ âm]: Trọng âm rơi vào âm CUỐI → gấp đôi chữ cuối | Trọng âm rơi vào âm ĐẦU → KHÔNG gấp đôi",
                "example": "begin → beginning • prefer → preferring • open → opening • listen → listening • visit → visiting"
            }
        ]
    },
    {
        "heading": "Bảng 2: 3 Trường hợp KHÔNG gấp đôi chữ cuối (dễ nhầm)",
        "rows": [
            {
                "rule": "1. Có 2 nguyên âm liền trước chữ cuối",
                "detail": "Trước chữ cuối có 2 chữ trong \"uể oải\" đứng cạnh nhau (ea, ee, ai...) → chỉ thêm -ing, KHÔNG gấp đôi",
                "example": "eat → eating • read → reading • sleep → sleeping • wait → waiting"
            },
            {
                "rule": "2. Có 2 phụ âm đứng cạnh nhau ở cuối",
                "detail": "Kết thúc bằng 2 phụ âm liền nhau (rk, lp, nd...) → chỉ thêm -ing",
                "example": "work → working • help → helping • send → sending • stand → standing"
            },
            {
                "rule": "3. Chữ cuối là w, x hoặc y",
                "detail": "Dù trước nó là 1 nguyên âm vẫn KHÔNG bao giờ gấp đôi 3 chữ w, x, y",
                "example": "play → playing • fix → fixing • snow → snowing • buy → buying"
            }
        ]
    }
],
"tip": "Mẹo kiểm tra trong 2 giây: Chỉ gấp đôi chữ cuối khi từ đọc đúng 1 tiếng, 2 chữ cuối là [1 chữ trong u-e-o-a-i] + [1 chữ cuối], và chữ cuối không phải w, x, y. Gặp cụm động từ như shut down / pick up thì chỉ chia chữ đầu tiên!",
"quiz": [
    {
        "q": "Câu 1: Động từ \"make\" khi thêm -ing viết đúng là gì?",
        "options": [
            "makeing",
            "making",
            "makking",
            "makying"
        ],
        "answer": 1,
        "explain": "\"make\" tận cùng bằng 1 chữ -e câm → bỏ e rồi thêm -ing: making."
    },
    {
        "q": "Câu 2: Động từ \"see\" (tận cùng -ee) khi thêm -ing viết đúng là gì?",
        "options": [
            "seing",
            "seeing",
            "seeying",
            "seening"
        ],
        "answer": 1,
        "explain": "Động từ tận cùng bằng -ee giữ nguyên cả hai chữ e rồi thêm -ing: seeing."
    },
    {
        "q": "Câu 3: Động từ \"lie\" (nằm / nói dối) khi thêm -ing viết đúng là gì?",
        "options": [
            "lieing",
            "liing",
            "lying",
            "lyeing"
        ],
        "answer": 2,
        "explain": "Tận cùng bằng -ie → đổi ie thành y rồi thêm -ing: lying."
    },
    {
        "q": "Câu 4: Động từ \"run\" khi thêm -ing viết đúng là gì?",
        "options": [
            "runing",
            "running",
            "runying",
            "runneing"
        ],
        "answer": 1,
        "explain": "\"run\" là từ 1 âm tiết kết thúc bằng u + n (1 nguyên âm + 1 phụ âm) → gấp đôi n: running."
    },
    {
        "q": "Câu 5: Động từ \"sit\" khi thêm -ing viết đúng là gì?",
        "options": [
            "siting",
            "sitting",
            "sitying",
            "siteing"
        ],
        "answer": 1,
        "explain": "\"sit\" là từ 1 âm tiết kết thúc bằng i + t → gấp đôi t: sitting."
    },
    {
        "q": "Câu 6: Động từ \"eat\" khi thêm -ing viết đúng là gì?",
        "options": [
            "eatting",
            "eating",
            "eateing",
            "eatying"
        ],
        "answer": 1,
        "explain": "\"eat\" có 2 nguyên âm đứng liền nhau (ea) trước chữ t → KHÔNG gấp đôi: eating."
    },
    {
        "q": "Câu 7: Động từ \"read\" khi thêm -ing viết đúng là gì?",
        "options": [
            "readding",
            "reading",
            "readeding",
            "readeying"
        ],
        "answer": 1,
        "explain": "\"read\" có 2 nguyên âm đứng liền (ea) → chỉ thêm thẳng -ing: reading."
    },
    {
        "q": "Câu 8: Động từ \"play\" khi thêm -ing viết đúng là gì?",
        "options": [
            "playying",
            "playing",
            "plaing",
            "playeing"
        ],
        "answer": 1,
        "explain": "Các từ kết thúc bằng w, x, y KHÔNG gấp đôi chữ cuối → playing."
    },
    {
        "q": "Câu 9: Động từ \"fix\" (sửa chữa) khi thêm -ing viết đúng là gì?",
        "options": [
            "fixxing",
            "fixing",
            "fixeing",
            "fixying"
        ],
        "answer": 1,
        "explain": "Chữ cuối là \"x\" thuộc nhóm ngoại lệ w, x, y → KHÔNG gấp đôi: fixing."
    },
    {
        "q": "Câu 10: Cụm động từ \"shut down\" (tắt máy) khi thêm -ing viết đúng là gì?",
        "options": [
            "shut downing",
            "shuting down",
            "shutting down",
            "shutting downing"
        ],
        "answer": 2,
        "explain": "Chỉ thêm -ing vào động từ đứng trước \"shut\" (1 âm tiết, u + t → gấp đôi t): shutting down."
    },
    {
        "q": "Câu 11: Cụm động từ \"pick up\" (nhặt lên / đón) khi thêm -ing viết đúng là gì?",
        "options": [
            "pick upping",
            "picking up",
            "pickking up",
            "picking upping"
        ],
        "answer": 1,
        "explain": "Chỉ thêm -ing vào động từ \"pick\" (kết thúc 2 phụ âm ck nên không gấp đôi) → picking up."
    },
    {
        "q": "Câu 12: Cụm động từ \"get up\" (thức dậy) khi thêm -ing viết đúng là gì?",
        "options": [
            "get upping",
            "geting up",
            "getting up",
            "getting upping"
        ],
        "answer": 2,
        "explain": "Thêm -ing vào động từ đứng trước \"get\" (1 âm tiết, e + t → gấp đôi t): getting up."
    }
]
    }
];

const RULE_GROUPS = [
    { id: 'Phát âm', title: 'Phần 1 · Phát âm', short: 'Phát âm', dot: 'bg-blue-500', pill: 'bg-blue-50 text-blue-700 border-blue-200/80' },
    { id: 'Từ loại', title: 'Phần 2 · Từ loại', short: 'Từ loại', dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
    { id: 'Các thì', title: 'Phần 3 · Các thì', short: 'Các thì', dot: 'bg-violet-500', pill: 'bg-violet-50 text-violet-700 border-violet-200/80' },
    { id: 'Thêm -ing', title: 'Phần 4 · Quy tắc thêm -ing', short: 'Thêm -ing', dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-700 border-amber-200/80' }
];

// ============================================================
// ADMIN DYNAMIC RULES ENGINE (FIREBASE + LOCALSTORAGE + WYSIWYG)
// ============================================================
let appRules = [];
let editorQuizDraft = [];

function initAppRules() {
    const cached = safeStorage.get(LS_KEYS.RULES);
    if (Array.isArray(cached) && cached.length > 0) {
        appRules = cached;
    } else {
        appRules = structuredClone(ENGLISH_RULES_DATA);
        safeStorage.set(LS_KEYS.RULES, appRules);
    }
}

function mergeRemoteRules(remoteList) {
    const byId = new Map();
    ENGLISH_RULES_DATA.forEach(r => byId.set(r.id, structuredClone(r)));
    remoteList.forEach(r => {
        if (r.deleted) byId.delete(r.id);
        else byId.set(r.id, r);
    });
    appRules = Array.from(byId.values()).sort((a, b) =>
        String(a.num || '99').localeCompare(String(b.num || '99'), undefined, { numeric: true })
    );
    safeStorage.set(LS_KEYS.RULES, appRules);
}

function getDynamicRuleGroups() {
    const groups = [...RULE_GROUPS];
    const extraStyles = [
        { dot: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200/80' },
        { dot: 'bg-cyan-500', pill: 'bg-cyan-50 text-cyan-700 border-cyan-200/80' },
        { dot: 'bg-indigo-500', pill: 'bg-indigo-50 text-indigo-700 border-indigo-200/80' },
        { dot: 'bg-teal-500', pill: 'bg-teal-50 text-teal-700 border-teal-200/80' }
    ];
    let extraIdx = 0;
    appRules.forEach(r => {
        const gName = (r.group || 'Ngữ pháp').trim();
        if (!groups.some(g => g.id === gName)) {
            const st = extraStyles[extraIdx % extraStyles.length];
            extraIdx++;
            groups.push({
                id: gName,
                title: `Phần ${groups.length + 1} · ${gName}`,
                short: gName,
                dot: st.dot,
                pill: st.pill
            });
        }
    });
    return groups;
}

async function saveRuleDoc(ruleObj) {
    if (!hasPerm('content')) return;
    setSaveStatus('saving');
    const idx = appRules.findIndex(r => r.id === ruleObj.id);
    if (idx >= 0) appRules[idx] = ruleObj;
    else appRules.push(ruleObj);
    appRules.sort((a, b) => String(a.num || '99').localeCompare(String(b.num || '99'), undefined, { numeric: true }));
    safeStorage.set(LS_KEYS.RULES, appRules);

    if (useFirebase && db) {
        try {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'rules', ruleObj.id);
            await setDoc(ref, ruleObj);
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveRuleDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

async function deleteRuleDoc(ruleId) {
    if (!hasPerm('content')) return;
    setSaveStatus('saving');
    appRules = appRules.filter(r => r.id !== ruleId);
    safeStorage.set(LS_KEYS.RULES, appRules);

    if (useFirebase && db) {
        try {
            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'rules', ruleId);
            const isBuiltIn = ENGLISH_RULES_DATA.some(r => r.id === ruleId);
            if (isBuiltIn) await setDoc(ref, { id: ruleId, deleted: true });
            else await deleteDoc(ref);
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteRuleDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

let ruleEditorLayout = 'split'; // 'split' | 'editor' | 'preview'
let ruleEditorBodyDirty = false;
let ruleEditorInitialHtml = '';
let ruleEditorHadCustomHtml = false;
let ruleEditorOriginalPoints = [];

function getCleanEditorHtml() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return '';
    const clone = editor.cloneNode(true);
    clone.querySelectorAll('.rule-ex-del-btn').forEach(btn => btn.remove());
    clone.querySelectorAll('.re-active-cell, .re-active-table, .re-warn-ph').forEach(el => {
        el.classList.remove('re-active-cell', 're-active-table', 're-warn-ph');
        if (!el.getAttribute('class')?.trim()) el.removeAttribute('class');
    });
    return clone.innerHTML;
}

function hydrateEditorInteractiveControls() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;

    // 1. Chuyển mọi nút <button class="rule-speak-chip"> cũ sang <span> có thể tô đen lại dễ dàng để bật/tắt
    editor.querySelectorAll('.rule-speak-chip').forEach(chip => {
        const labelText = (chip.querySelector('.rule-speak-label')?.textContent || chip.textContent || '').trim();
        const speakVal = chip.getAttribute('data-speak') || labelText.replace(/\([^)]*\)/g, '').replace(/.*→\s*/, '').trim() || labelText;
        if (chip.tagName === 'BUTTON' || !chip.querySelector('.rule-speak-label')) {
            const span = document.createElement('span');
            span.className = 'rule-speak-chip';
            span.setAttribute('data-speak', speakVal);
            span.setAttribute('title', 'Bấm để nghe phát âm');
            span.innerHTML = `<i class="fa-solid fa-volume-high" contenteditable="false"></i><span class="rule-speak-label">${escapeHtml(labelText)}</span>`;
            chip.replaceWith(span);
        } else {
            chip.removeAttribute('contenteditable');
            const icon = chip.querySelector('i');
            if (icon) icon.setAttribute('contenteditable', 'false');
        }
    });

    // 2. Gắn nút × đỏ để xóa từng Thẻ nghe 3 dòng ngay trong trình soạn thảo
    editor.querySelectorAll('.rule-example-card').forEach(card => {
        if (!card.querySelector('.rule-ex-del-btn')) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'rule-ex-del-btn';
            delBtn.setAttribute('contenteditable', 'false');
            delBtn.setAttribute('title', 'Xóa thẻ nghe 3 dòng này');
            delBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            card.appendChild(delBtn);
        }
    });

    // 3. Chuẩn hóa mọi .rule-warn-item cũ sang cấu trúc flex có icon không chỉnh sửa được
    editor.querySelectorAll('.rule-warn-item').forEach(box => {
        if (!box.querySelector('.rule-warn-body')) {
            const firstIcon = box.querySelector(':scope > i.fa-triangle-exclamation');
            if (firstIcon) firstIcon.remove();
            const inner = box.innerHTML.trim();
            box.innerHTML = `<span class="rule-warn-icon" contenteditable="false"><i class="fa-solid fa-triangle-exclamation"></i></span><div class="rule-warn-body">${inner}</div>`;
        } else {
            const iconWrap = box.querySelector(':scope > .rule-warn-icon');
            if (iconWrap) iconWrap.setAttribute('contenteditable', 'false');
        }
    });
}

function syncRuleEditorStickyOffset() {
    const headerEl = document.getElementById('re-sticky-header');
    const previewPane = document.getElementById('re-preview-pane');
    const livePreview = document.getElementById('re-live-preview');
    if (!headerEl || !previewPane) return;
    if (window.innerWidth >= 1280 && ruleEditorLayout === 'split') {
        const offsetTop = 68 + headerEl.offsetHeight + 16;
        previewPane.style.top = offsetTop + 'px';
        if (livePreview) {
            livePreview.style.maxHeight = `calc(100vh - ${offsetTop + 78}px)`;
        }
    } else {
        previewPane.style.top = '';
        if (livePreview) livePreview.style.maxHeight = '';
    }
}

window.addEventListener('resize', () => {
    if (currentView === 'rule-editor') syncRuleEditorStickyOffset();
});

function markRuleBodyDirtyIfChanged() {
    if (getCleanEditorHtml() !== ruleEditorInitialHtml) {
        ruleEditorBodyDirty = true;
    }
}

window.onRuleRichEditorInput = function() {
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

function buildSpeakChipHtml(labelText, speakValue = '') {
    const rawLabel = String(labelText || '').trim();
    const cleanSpeak = String(speakValue || rawLabel)
        .replace(/\([^)]*\)/g, '')
        .replace(/.*→\s*/, '')
        .trim() || rawLabel;
    return `<span class="rule-speak-chip" data-speak="${escapeHtml(cleanSpeak)}" title="Bấm để nghe phát âm"><i class="fa-solid fa-volume-high" contenteditable="false"></i><span class="rule-speak-label">${escapeHtml(rawLabel)}</span></span>`;
}

function formatExampleCellToChips(exampleStr) {
    const items = splitExamples(exampleStr);
    if (!items.length) return '';
    return items.map(item => buildSpeakChipHtml(item)).join(' ');
}

function convertLegacyPointsToHtml(rule, forceFromPoints = false) {
    if (!forceFromPoints && rule.customHtml) return rule.customHtml;
    let out = '';
    (rule.points || []).forEach(pt => {
        if (pt.heading) out += `<h3>${escapeHtml(pt.heading)}</h3>`;
        if (Array.isArray(pt.bullets) && pt.bullets.length) {
            const normalBullets = pt.bullets.filter(b => !b.toUpperCase().includes('LƯU Ý QUAN TRỌNG'));
            const warnBullets = pt.bullets.filter(b => b.toUpperCase().includes('LƯU Ý QUAN TRỌNG'));
            out += '<div class="rule-soft-box">';
            if (normalBullets.length) {
                out += '<ul>' + normalBullets.map(b => `<li>${formatCleanDetailLine(b)}</li>`).join('') + '</ul>';
            }
            warnBullets.forEach(wb => {
                out += `<div class="rule-warn-item"><span class="rule-warn-icon" contenteditable="false"><i class="fa-solid fa-triangle-exclamation"></i></span><div class="rule-warn-body">${formatCleanDetailLine(wb)}</div></div>`;
            });
            out += '</div>';
        }
        if (Array.isArray(pt.rows) && pt.rows.length) {
            if (pt.tableType === 'pronoun') {
                out += '<table><thead><tr><th>Chủ ngữ (S)</th><th>Tân ngữ (O)</th><th>Nghĩa</th><th>Ví dụ (Bấm nghe)</th></tr></thead><tbody>';
                pt.rows.forEach(r => {
                    out += `<tr><td><b>${escapeHtml(r.subject)}</b></td><td><b>${escapeHtml(r.object)}</b></td><td>${escapeHtml(r.meaning)}</td><td>${formatExampleCellToChips(r.example)}</td></tr>`;
                });
                out += '</tbody></table>';
            } else {
                const h = pt.headers || ['Quy tắc', 'Công thức / Dấu hiệu', 'Ví dụ (Bấm nghe)'];
                out += `<table><thead><tr><th>${escapeHtml(h[0])}</th><th>${escapeHtml(h[1])}</th><th>${escapeHtml(h[2])}</th></tr></thead><tbody>`;
                pt.rows.forEach(r => {
                    const detailText = r.leftList
                        ? r.leftList.map(i => `<b>${escapeHtml(i.word)}</b> (${escapeHtml(i.vi)})`).join(', ') + ` → <b>${escapeHtml(r.targetBadge || '')}</b>`
                        : escapeHtml(r.detail || '');
                    out += `<tr><td><b>${escapeHtml(r.rule || '')}</b></td><td>${detailText}</td><td>${formatExampleCellToChips(r.example)}</td></tr>`;
                });
                out += '</tbody></table>';
            }
        }
        if (Array.isArray(pt.examples) && pt.examples.length) {
            out += '<div class="rule-examples-grid">' + pt.examples.map(ex => {
                const speakVal = ex.speak || ex.text || '';
                return `<div class="rule-example-card" data-speak="${escapeHtml(speakVal)}">`
                    + `<span class="rule-ex-icon" contenteditable="false"><i class="fa-solid fa-volume-high"></i></span>`
                    + `<span class="rule-ex-body">`
                    + `<span class="rule-ex-main">${escapeHtml(ex.text)}</span>`
                    + (ex.sub ? `<span class="rule-ex-sub">${escapeHtml(ex.sub)}</span>` : '')
                    + (ex.note ? `<span class="rule-ex-note">${escapeHtml(ex.note)}</span>` : '')
                    + `</span></div>`;
            }).join('') + '</div>';
        }
    });
    return out || '<p>Nhập nội dung quy tắc tại đây...</p>';
}

// Click vào nút xóa thẻ 3 dòng, nút phát âm (.rule-speak-chip) hoặc thẻ ví dụ (.rule-example-card)
document.addEventListener('click', (e) => {
    // 1. Nút × đỏ xóa Thẻ nghe 3 dòng trong trình soạn thảo
    const delCardBtn = e.target?.closest?.('.rule-ex-del-btn');
    if (delCardBtn) {
        e.preventDefault();
        e.stopPropagation();
        const card = delCardBtn.closest('.rule-example-card');
        const grid = card?.closest('.rule-examples-grid');
        if (card) card.remove();
        if (grid && grid.querySelectorAll('.rule-example-card').length === 0) {
            grid.remove();
        }
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
        showToast('Đã xóa thẻ nghe 3 dòng.', 'info');
        return;
    }

    // 2. Nút phát âm (.rule-speak-chip)
    const chip = e.target?.closest?.('.rule-speak-chip');
    if (chip) {
        const insideEditor = Boolean(chip.closest('#re-rich-editor'));
        if (insideEditor) {
            // Trong trình soạn thảo: nếu người dùng đang bôi đen chữ thì KHÔNG phát âm; chỉ phát âm khi bấm trực tiếp vào icon loa
            const selStr = window.getSelection()?.toString()?.trim() || '';
            if (selStr.length > 0 || !e.target?.closest?.('i')) return;
        }
        const labelTxt = (chip.querySelector('.rule-speak-label')?.innerText || chip.innerText || '').trim();
        const raw = labelTxt || (chip.getAttribute('data-speak') || '').trim();
        const textToSpeak = raw.replace(/\([^)]*\)/g, '').replace(/.*→\s*/, '').trim() || raw;
        if (textToSpeak) {
            e.preventDefault();
            e.stopPropagation();
            speakText(textToSpeak);
        }
        return;
    }

    // 3. Thẻ nghe 3 dòng (.rule-example-card)
    const exCard = e.target?.closest?.('.rule-example-card');
    if (exCard) {
        const insideEditor = Boolean(exCard.closest('#re-rich-editor'));
        if (insideEditor && !e.target?.closest?.('.rule-ex-icon')) return;
        const mainTxt = exCard.querySelector('.rule-ex-main')?.innerText?.trim() || '';
        const textToSpeak = mainTxt || (exCard.getAttribute('data-speak') || '').trim();
        if (textToSpeak) {
            e.preventDefault();
            e.stopPropagation();
            speakText(textToSpeak);
        }
    }
});

window.setRuleEditorLayout = function(mode) {
    ruleEditorLayout = mode || 'split';
    const editorPane = document.getElementById('re-editor-pane');
    const previewPane = document.getElementById('re-preview-pane');
    const grid = document.getElementById('re-workspace-grid');
    const stickyToolbar = document.getElementById('re-sticky-toolbar');
    if (!editorPane || !previewPane || !grid) return;

    ['split', 'editor', 'preview'].forEach(m => {
        const btn = document.getElementById('re-layout-' + m);
        if (!btn) return;
        if (m === ruleEditorLayout) {
            btn.className = 'px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 bg-white text-brand-700 shadow-xs';
        } else {
            btn.className = 'px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 text-slate-600 hover:text-slate-900';
        }
    });

    if (stickyToolbar) {
        stickyToolbar.classList.toggle('hidden', ruleEditorLayout === 'preview');
    }

    if (ruleEditorLayout === 'split') {
        editorPane.className = 'xl:col-span-6 space-y-5';
        previewPane.className = 'xl:col-span-6 xl:sticky';
    } else if (ruleEditorLayout === 'editor') {
        editorPane.className = 'xl:col-span-12 max-w-5xl w-full mx-auto space-y-5';
        previewPane.className = 'hidden';
    } else {
        editorPane.className = 'hidden';
        previewPane.className = 'xl:col-span-12 max-w-5xl w-full mx-auto';
    }
    updateRuleEditorPreview();
    requestAnimationFrame(syncRuleEditorStickyOffset);
};

window.closeRuleEditorPage = function() {
    closeAllEditorPopovers();
    updateActiveTableContext(null);
    navigateTo('rules');
};

window.openRuleEditorModal = function(ruleId = null) {
    if (!hasPerm('content')) {
        showToast('Chỉ tài khoản có quyền Nội dung hoặc Admin mới được thêm/sửa quy tắc!', 'error');
        return;
    }
    const editor = document.getElementById('re-rich-editor');

    if (ruleId) {
        const rule = appRules.find(r => r.id === ruleId);
        if (!rule) return;
        document.getElementById('rule-editor-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square text-brand-600"></i> Chỉnh sửa Quy tắc';
        document.getElementById('re-id').value = rule.id;
        document.getElementById('re-num').value = rule.num || '';
        document.getElementById('re-group').value = rule.group || 'Ngữ pháp';
        document.getElementById('re-category').value = rule.category || '';
        document.getElementById('re-title').value = rule.title || '';
        document.getElementById('re-shortdesc').value = rule.shortDesc || '';
        document.getElementById('re-summary').value = rule.summary || '';
        document.getElementById('re-formula').value = splitFormulaParts(rule.formula || '').join('\n');
        document.getElementById('re-tip').value = rule.tip || '';
        ruleEditorHadCustomHtml = Boolean(rule.customHtml);
        ruleEditorOriginalPoints = structuredClone(rule.points || []);
        editor.innerHTML = convertLegacyPointsToHtml(rule);
        hydrateEditorInteractiveControls();
        ruleEditorInitialHtml = getCleanEditorHtml();
        ruleEditorBodyDirty = false;
        editorQuizDraft = structuredClone(rule.quiz || []);
    } else {
        document.getElementById('rule-editor-modal-title').innerHTML = '<i class="fa-solid fa-circle-plus text-brand-600"></i> Thêm Quy tắc Mới';
        document.getElementById('re-id').value = '';
        document.getElementById('re-num').value = String(appRules.length + 1).padStart(2, '0');
        document.getElementById('re-group').value = 'Ngữ pháp';
        document.getElementById('re-category').value = '';
        document.getElementById('re-title').value = '';
        document.getElementById('re-shortdesc').value = '';
        document.getElementById('re-summary').value = '';
        document.getElementById('re-formula').value = '';
        document.getElementById('re-tip').value = '';
        ruleEditorHadCustomHtml = true;
        ruleEditorOriginalPoints = [];
        editor.innerHTML = '<h3>Cách dùng & Công thức</h3><p>Nhập nội dung giải thích tại đây...</p>';
        hydrateEditorInteractiveControls();
        ruleEditorInitialHtml = getCleanEditorHtml();
        ruleEditorBodyDirty = true;
        editorQuizDraft = [];
    }

    const resetBtn = document.getElementById('re-btn-reset-default');
    if (resetBtn) {
        const isBuiltIn = Boolean(ruleId && ENGLISH_RULES_DATA.some(r => r.id === ruleId));
        resetBtn.classList.toggle('hidden', !isBuiltIn);
        resetBtn.classList.toggle('inline-flex', isBuiltIn);
    }

    initRuleEditorEnhancedTools();
    closeAllEditorPopovers();
    switchRuleRibbonTab('home');
    updateActiveTableContext(null);
    renderRuleEditorQuizList();
    navigateTo('rule-editor');
    setRuleEditorLayout(window.innerWidth >= 1280 ? 'split' : 'editor');
    updateRuleEditorPreview();
    setTimeout(syncRuleEditorStickyOffset, 60);
};

window.resetRuleEditorToDefault = function() {
    const currentId = document.getElementById('re-id')?.value.trim();
    const builtIn = ENGLISH_RULES_DATA.find(r => r.id === currentId);
    if (!builtIn) return;
    const editor = document.getElementById('re-rich-editor');
    document.getElementById('re-formula').value = splitFormulaParts(builtIn.formula || '').join('\n');
    document.getElementById('re-summary').value = builtIn.summary || '';
    document.getElementById('re-tip').value = builtIn.tip || '';
    ruleEditorHadCustomHtml = false;
    ruleEditorOriginalPoints = structuredClone(builtIn.points || []);
    if (editor) {
        editor.innerHTML = convertLegacyPointsToHtml(builtIn, true);
        hydrateEditorInteractiveControls();
        ruleEditorInitialHtml = getCleanEditorHtml();
    }
    ruleEditorBodyDirty = false;
    updateRuleEditorPreview();
    showToast('Đã khôi phục lại bố cục chuẩn ban đầu của bài này! Bấm "Lưu quy tắc" để áp dụng.', 'success');
};

window.updateRuleEditorPreview = function() {
    const previewEl = document.getElementById('re-live-preview');
    if (!previewEl) return;

    const useCustomBody = !ruleEditorOriginalPoints.length || ruleEditorHadCustomHtml || ruleEditorBodyDirty;
    const draftRule = {
        num: document.getElementById('re-num')?.value.trim() || '00',
        group: document.getElementById('re-group')?.value.trim() || 'Ngữ pháp',
        title: document.getElementById('re-title')?.value.trim() || '(Chưa nhập tiêu đề bài học)',
        summary: document.getElementById('re-summary')?.value.trim() || '',
        formula: document.getElementById('re-formula')?.value || '',
        tip: document.getElementById('re-tip')?.value.trim() || '',
        customHtml: useCustomBody ? getCleanEditorHtml() : '',
        points: ruleEditorOriginalPoints
    };
    const grpMeta = getGroupMeta(draftRule.group);
    const validQuizCount = editorQuizDraft.filter(q => q.q.trim() && q.options.some(o => o.trim())).length;
    const quizBadge = document.getElementById('re-preview-quiz-badge');
    if (quizBadge) quizBadge.textContent = `${validQuizCount} câu bài tập`;

    previewEl.innerHTML = `
        <article class="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div class="px-6 pt-6 pb-5 border-b border-slate-100">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="min-w-0">
                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-wider mb-2 ${grpMeta.pill}">
                            <span>Bài ${escapeHtml(draftRule.num)} · ${escapeHtml(draftRule.group)}</span>
                        </span>
                        <h3 class="text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">${escapeHtml(draftRule.title)}</h3>
                    </div>
                    <div class="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 text-xs font-bold shrink-0">
                        <span class="px-3 py-1.5 rounded-xl bg-brand-600 text-white"><i class="fa-solid fa-book-open mr-1"></i>Lý thuyết</span>
                        <span class="px-3 py-1.5 rounded-xl text-slate-600"><i class="fa-solid fa-pen-to-square mr-1"></i>Bài tập (${validQuizCount})</span>
                    </div>
                </div>
                ${draftRule.summary ? `<p class="text-sm sm:text-[15px] text-slate-500 leading-relaxed mt-3 w-full">${escapeHtml(draftRule.summary)}</p>` : ''}
            </div>
            <div class="p-6">
                ${buildRuleTheoryHtml(draftRule)}
            </div>
        </article>
    `;
};

window.execRuleCmd = function(cmd, val = null) {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;
    editor.focus();
    document.execCommand(cmd, false, val);
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.wrapSelectionWithSpeakChip = function() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
        showToast('Hãy tô đen từ hoặc câu tiếng Anh muốn bật/tắt phát âm trước!', 'info');
        return;
    }
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) {
        showToast('Hãy tô đen chữ bên trong khung soạn thảo nội dung!', 'info');
        return;
    }

    // Kiểm tra xem vùng đang chọn có nằm trong hoặc chạm vào bất kỳ nút .rule-speak-chip nào không → TẮT PHÁT ÂM
    const matchedChips = new Set();
    const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
    const endEl = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer;
    const c1 = startEl?.closest?.('.rule-speak-chip');
    const c2 = endEl?.closest?.('.rule-speak-chip');
    if (c1 && editor.contains(c1)) matchedChips.add(c1);
    if (c2 && editor.contains(c2)) matchedChips.add(c2);

    if (!range.collapsed) {
        editor.querySelectorAll('.rule-speak-chip').forEach(chip => {
            const chipRange = document.createRange();
            chipRange.selectNodeContents(chip);
            if (
                range.compareBoundaryPoints(Range.END_TO_START, chipRange) < 0 &&
                range.compareBoundaryPoints(Range.START_TO_END, chipRange) > 0
            ) {
                matchedChips.add(chip);
            }
        });
    }

    if (matchedChips.size > 0) {
        const removedLabels = [];
        let lastTextNode = null;
        matchedChips.forEach(chip => {
            const plainText = (chip.querySelector('.rule-speak-label')?.textContent || chip.textContent || chip.getAttribute('data-speak') || '').trim();
            removedLabels.push(plainText);
            const txtNode = document.createTextNode(plainText);
            chip.replaceWith(txtNode);
            lastTextNode = txtNode;
        });
        if (lastTextNode) {
            const newRange = document.createRange();
            newRange.selectNodeContents(lastTextNode);
            sel.removeAllRanges();
            sel.addRange(newRange);
        }
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
        showToast(`Đã tắt phát âm cho "${removedLabels.join(', ')}"!`, 'info');
        return;
    }

    const selectedText = sel.toString().trim();
    if (!selectedText) {
        showToast('Hãy tô đen từ hoặc câu muốn gắn loa nghe!', 'info');
        return;
    }

    const cleanSpeak = selectedText.replace(/\([^)]*\)/g, '').replace(/.*→\s*/, '').trim() || selectedText;

    // Tạo <span> trực tiếp bằng DOM Range API để giữ nguyên nút xanh đẹp và tô lại tắt được dễ dàng
    const chipSpan = document.createElement('span');
    chipSpan.className = 'rule-speak-chip';
    chipSpan.setAttribute('data-speak', cleanSpeak);
    chipSpan.setAttribute('title', 'Bấm để nghe phát âm');
    chipSpan.innerHTML = `<i class="fa-solid fa-volume-high" contenteditable="false"></i><span class="rule-speak-label">${escapeHtml(selectedText)}</span>`;

    const spaceNode = document.createTextNode(' ');
    range.deleteContents();
    range.insertNode(spaceNode);
    range.insertNode(chipSpan);

    const newRange = document.createRange();
    newRange.setStartAfter(spaceNode);
    newRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(newRange);

    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    speakText(cleanSpeak);
    showToast(`Đã gắn phát âm cho "${selectedText}"! (Tô lại rồi bấm Gắn phát âm để tắt)`, 'success');
};

let savedSpeakCardRange = null;
let savedSpeakCardGrid = null;

function buildSpeakCardElement(line1, line2 = '', line3 = '') {
    const card = document.createElement('div');
    card.className = 'rule-example-card';
    const cleanSpeak = String(line1 || '').replace(/\([^)]*\)/g, '').replace(/.*→\s*/, '').trim() || line1;
    card.setAttribute('data-speak', cleanSpeak);
    card.innerHTML =
        `<span class="rule-ex-icon" contenteditable="false"><i class="fa-solid fa-volume-high"></i></span>` +
        `<span class="rule-ex-body">` +
        `<span class="rule-ex-main">${escapeHtml(line1)}</span>` +
        (line2 ? `<span class="rule-ex-sub">${escapeHtml(line2)}</span>` : '') +
        (line3 ? `<span class="rule-ex-note">${escapeHtml(line3)}</span>` : '') +
        `</span>` +
        `<button type="button" class="rule-ex-del-btn" contenteditable="false" title="Xóa thẻ nghe 3 dòng này"><i class="fa-solid fa-xmark"></i></button>`;
    return card;
}

function insertSpeakCardIntoEditor(line1, line2 = '', line3 = '', targetRange = null, targetGrid = null) {
    const editor = document.getElementById('re-rich-editor');
    if (!editor || !line1) return;

    const card = buildSpeakCardElement(line1, line2, line3);

    // Nếu đang đặt chuột trong hoặc ngay cạnh 1 lưới thẻ có sẵn -> ghép vào chung lưới 3 cột
    let grid = targetGrid && editor.contains(targetGrid) ? targetGrid : null;
    if (!grid && targetRange) {
        const containerNode = targetRange.commonAncestorContainer.nodeType === 3
            ? targetRange.commonAncestorContainer.parentElement
            : targetRange.commonAncestorContainer;
        grid = containerNode?.closest?.('.rule-examples-grid') || null;
    }

    if (grid) {
        grid.appendChild(card);
        savedSpeakCardGrid = grid;
    } else {
        const newGrid = document.createElement('div');
        newGrid.className = 'rule-examples-grid';
        newGrid.appendChild(card);
        const afterP = document.createElement('p');
        afterP.innerHTML = '<br>';

        if (targetRange && editor.contains(targetRange.commonAncestorContainer)) {
            targetRange.deleteContents();
            // Đưa lên cấp con trực tiếp của editor để không bị lồng lưới vào trong thẻ <p>
            let anchorBlock = targetRange.commonAncestorContainer.nodeType === 3
                ? targetRange.commonAncestorContainer.parentElement
                : targetRange.commonAncestorContainer;
            while (anchorBlock && anchorBlock.parentElement && anchorBlock.parentElement !== editor) {
                anchorBlock = anchorBlock.parentElement;
            }
            if (anchorBlock && anchorBlock.parentElement === editor) {
                // Nếu ngay trước nó là 1 lưới thẻ sẵn có và block hiện tại trống -> gộp luôn vào lưới trên
                const prevEl = anchorBlock.previousElementSibling;
                if (prevEl && prevEl.classList?.contains('rule-examples-grid') && !anchorBlock.textContent.trim()) {
                    prevEl.appendChild(card);
                    savedSpeakCardGrid = prevEl;
                } else {
                    anchorBlock.after(newGrid, afterP);
                    if (!anchorBlock.textContent.trim() && !anchorBlock.querySelector('table, .rule-example-card, button')) {
                        anchorBlock.remove();
                    }
                    savedSpeakCardGrid = newGrid;
                }
            } else {
                editor.appendChild(newGrid);
                editor.appendChild(afterP);
                savedSpeakCardGrid = newGrid;
            }
        } else {
            const lastEl = editor.lastElementChild;
            if (lastEl && lastEl.classList?.contains('rule-examples-grid')) {
                lastEl.appendChild(card);
                savedSpeakCardGrid = lastEl;
            } else {
                editor.appendChild(newGrid);
                editor.appendChild(afterP);
                savedSpeakCardGrid = newGrid;
            }
        }
    }

    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    const speakVal = card.getAttribute('data-speak') || line1;
    speakText(speakVal);
}

window.openOrConvertSpeakCard = function() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;

    const sel = window.getSelection();
    let range = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0).cloneRange();
    }

    // Kiểm tra xem người dùng có đang tô đen 2-3 dòng không -> gộp ngay thành 1 thẻ nghe!
    const rawSelected = (range ? sel.toString() : '').trim();
    const lines = rawSelected
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean);

    if (lines.length >= 2 && range) {
        const l1 = lines[0];
        const l2 = lines.length >= 3 ? lines[1] : '';
        const l3 = lines.length >= 3 ? lines.slice(2).join(' · ') : lines[1];
        insertSpeakCardIntoEditor(l1, l2, l3, range, null);
        showToast(`Đã gộp ${lines.length} dòng thành thẻ nghe (chỉ đọc "${l1}")!`, 'success');
        return;
    }

    // Lưu vị trí con trỏ để mở hộp thoại nhập nhanh 3 dòng
    savedSpeakCardRange = range;
    savedSpeakCardGrid = null;
    if (range) {
        const node = range.commonAncestorContainer.nodeType === 3
            ? range.commonAncestorContainer.parentElement
            : range.commonAncestorContainer;
        savedSpeakCardGrid = node?.closest?.('.rule-examples-grid') || null;
    }

    document.getElementById('sc-line1').value = lines[0] || '';
    document.getElementById('sc-line2').value = '';
    document.getElementById('sc-line3').value = '';
    document.getElementById('speak-card-modal').classList.remove('hidden');
    setTimeout(() => document.getElementById('sc-line1')?.focus(), 50);
};

window.handleInsertSpeakCard = function(e, keepOpen = false) {
    if (e) e.preventDefault();
    const l1 = (document.getElementById('sc-line1')?.value || '').trim();
    const l2 = (document.getElementById('sc-line2')?.value || '').trim();
    const l3 = (document.getElementById('sc-line3')?.value || '').trim();

    if (!l1) {
        showToast('Vui lòng nhập Dòng 1 (Từ tiếng Anh cần đọc)!', 'error');
        document.getElementById('sc-line1')?.focus();
        return;
    }

    insertSpeakCardIntoEditor(l1, l2, l3, savedSpeakCardRange, savedSpeakCardGrid);
    savedSpeakCardRange = null; // Các thẻ tiếp theo khi bấm "Chèn & Tạo tiếp" sẽ tự nối vào chung lưới savedSpeakCardGrid

    if (keepOpen) {
        document.getElementById('sc-line1').value = '';
        document.getElementById('sc-line2').value = '';
        document.getElementById('sc-line3').value = '';
        document.getElementById('sc-line1').focus();
        showToast(`Đã thêm thẻ "${l1}"! Mời nhập thẻ tiếp theo.`, 'success');
    } else {
        closeModal('speak-card-modal');
        showToast(`Đã chèn thẻ nghe "${l1}"!`, 'success');
    }
};

window.toggleRuleSoftBox = function() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;

    const sel = window.getSelection();
    let range = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0);
    }

    // Nếu con trỏ đang nằm trong 1 khung mờ sẵn có -> gỡ bỏ khung mờ (giữ nguyên nội dung bên trong)
    if (range) {
        const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
        const existingBox = startEl?.closest?.('.rule-soft-box');
        if (existingBox && editor.contains(existingBox)) {
            while (existingBox.firstChild) {
                existingBox.before(existingBox.firstChild);
            }
            existingBox.remove();
            markRuleBodyDirtyIfChanged();
            updateRuleEditorPreview();
            showToast('Đã gỡ khung mờ (giữ nguyên chữ bên trong).', 'info');
            return;
        }
    }

    // Tạo khung mờ mới
    const box = document.createElement('div');
    box.className = 'rule-soft-box';
    const ul = document.createElement('ul');

    if (range && !range.collapsed) {
        // Nếu đang bôi đen một danh sách <ul> có sẵn -> bọc nguyên danh sách đó vào khung mờ
        const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
        const endEl = range.endContainer.nodeType === 3 ? range.endContainer.parentElement : range.endContainer;
        const startUl = startEl?.closest?.('ul');
        const endUl = endEl?.closest?.('ul');

        if (startUl && startUl === endUl && editor.contains(startUl) && !startUl.closest('.rule-soft-box')) {
            startUl.before(box);
            box.appendChild(startUl);
            if (!box.nextElementSibling) {
                const afterP = document.createElement('p');
                afterP.innerHTML = '<br>';
                box.after(afterP);
            }
            markRuleBodyDirtyIfChanged();
            updateRuleEditorPreview();
            showToast('Đã bọc danh sách vào khung mờ!', 'success');
            return;
        }

        // Bôi đen các dòng chữ thường -> gom thành từng dòng dấu tích xanh bên trong khung mờ
        const selectedLines = sel.toString()
            .split(/\r?\n/)
            .map(s => s.trim())
            .filter(Boolean);

        if (selectedLines.length > 0) {
            selectedLines.forEach(line => {
                const li = document.createElement('li');
                li.innerHTML = formatCleanDetailLine(line);
                ul.appendChild(li);
            });
            box.appendChild(ul);

            const afterP = document.createElement('p');
            afterP.innerHTML = '<br>';

            let anchorBlock = range.commonAncestorContainer.nodeType === 3
                ? range.commonAncestorContainer.parentElement
                : range.commonAncestorContainer;
            range.deleteContents();
            while (anchorBlock && anchorBlock.parentElement && anchorBlock.parentElement !== editor) {
                anchorBlock = anchorBlock.parentElement;
            }
            if (anchorBlock && anchorBlock.parentElement === editor) {
                anchorBlock.after(box, afterP);
                if (!anchorBlock.textContent.trim() && !anchorBlock.querySelector('table, .rule-example-card, button')) {
                    anchorBlock.remove();
                }
            } else {
                editor.appendChild(box);
                editor.appendChild(afterP);
            }

            markRuleBodyDirtyIfChanged();
            updateRuleEditorPreview();
            showToast('Đã bọc nội dung vào khung mờ! (Bấm lại Khung mờ trong khung để gỡ)', 'success');
            return;
        }
    }

    // Không bôi đen gì -> chèn 1 khung mờ mới sẵn sàng gõ
    const li = document.createElement('li');
    li.textContent = 'Nhập nội dung tại đây...';
    ul.appendChild(li);
    box.appendChild(ul);
    const afterP = document.createElement('p');
    afterP.innerHTML = '<br>';

    if (range && editor.contains(range.commonAncestorContainer)) {
        let anchorBlock = range.commonAncestorContainer.nodeType === 3
            ? range.commonAncestorContainer.parentElement
            : range.commonAncestorContainer;
        while (anchorBlock && anchorBlock.parentElement && anchorBlock.parentElement !== editor) {
            anchorBlock = anchorBlock.parentElement;
        }
        if (anchorBlock && anchorBlock.parentElement === editor) {
            anchorBlock.after(box, afterP);
        } else {
            editor.appendChild(box);
            editor.appendChild(afterP);
        }
    } else {
        editor.appendChild(box);
        editor.appendChild(afterP);
    }

    // Tự động chọn chữ mẫu để gõ đè luôn
    editor.focus();
    const newRange = document.createRange();
    newRange.selectNodeContents(li);
    sel.removeAllRanges();
    sel.addRange(newRange);

    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    showToast('Đã tạo khung mờ mới! Bấm Enter để xuống dòng dấu tích xanh.', 'success');
};

window.toggleRuleWarnBox = function() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;

    restoreEditorSelection();
    const sel = window.getSelection();
    let range = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0);
    }

    // 1. Nếu con trỏ đang nằm bên trong 1 Khung cảnh báo có sẵn -> gỡ khung (giữ nguyên chữ)
    if (range) {
        const startEl = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
        const existingWarn = startEl?.closest?.('.rule-warn-item');
        if (existingWarn && editor.contains(existingWarn)) {
            const bodyEl = existingWarn.querySelector('.rule-warn-body');
            const p = document.createElement('p');
            p.innerHTML = bodyEl ? bodyEl.innerHTML : existingWarn.innerHTML;
            existingWarn.replaceWith(p);

            const newRange = document.createRange();
            newRange.selectNodeContents(p);
            newRange.collapse(false);
            sel.removeAllRanges();
            sel.addRange(newRange);

            markRuleBodyDirtyIfChanged();
            updateRuleEditorPreview();
            showToast('Đã gỡ khung cảnh báo (giữ nguyên nội dung).', 'info');
            return;
        }
    }

    // 2. Tạo Khung cảnh báo chuẩn mẫu (nền hồng nhạt, viền đỏ mảnh bo góc, icon tam giác cảnh báo)
    const warnBox = document.createElement('div');
    warnBox.className = 'rule-warn-item';

    const iconWrap = document.createElement('span');
    iconWrap.className = 'rule-warn-icon';
    iconWrap.setAttribute('contenteditable', 'false');
    iconWrap.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';

    const bodyDiv = document.createElement('div');
    bodyDiv.className = 'rule-warn-body';

    let hasSelectionText = false;
    let placeholderSpan = null;

    if (range && !range.collapsed) {
        const selectedPlain = sel.toString().trim();
        if (selectedPlain) {
            hasSelectionText = true;
            const frag = range.cloneContents();
            const temp = document.createElement('div');
            temp.appendChild(frag);
            const hasRichTags = Boolean(temp.querySelector('b, strong, i, em, u, span, font, mark, a'));
            bodyDiv.innerHTML = hasRichTags ? temp.innerHTML : formatCleanDetailLine(selectedPlain);
            range.deleteContents();
        }
    }

    if (!hasSelectionText) {
        bodyDiv.innerHTML = '<span class="font-bold text-slate-900">LƯU Ý QUAN TRỌNG:</span> <span class="re-warn-ph">Nhập nội dung cảnh báo tại đây...</span>';
        placeholderSpan = bodyDiv.querySelector('.re-warn-ph');
    }

    warnBox.appendChild(iconWrap);
    warnBox.appendChild(bodyDiv);

    // 3. Chèn vào đúng vị trí: nếu đang ở trong Khung mờ (.rule-soft-box) thì đặt gọn bên trong Khung mờ
    const afterP = document.createElement('p');
    afterP.innerHTML = '<br>';

    if (range && editor.contains(range.commonAncestorContainer)) {
        const startEl = range.commonAncestorContainer.nodeType === 3
            ? range.commonAncestorContainer.parentElement
            : range.commonAncestorContainer;
        const softBox = startEl?.closest?.('.rule-soft-box');

        if (softBox && editor.contains(softBox)) {
            softBox.appendChild(warnBox);
        } else {
            let anchorBlock = startEl;
            while (anchorBlock && anchorBlock.parentElement && anchorBlock.parentElement !== editor) {
                anchorBlock = anchorBlock.parentElement;
            }
            if (anchorBlock && anchorBlock.parentElement === editor) {
                anchorBlock.after(warnBox, afterP);
                if (!anchorBlock.textContent.trim() && !anchorBlock.querySelector('table, .rule-example-card, .rule-warn-item, button, img')) {
                    anchorBlock.remove();
                }
            } else {
                editor.appendChild(warnBox);
                editor.appendChild(afterP);
            }
        }
    } else {
        editor.appendChild(warnBox);
        editor.appendChild(afterP);
    }

    // 4. Tự động chọn chữ mẫu để gõ đè ngay
    editor.focus();
    const newRange = document.createRange();
    if (placeholderSpan) {
        newRange.selectNodeContents(placeholderSpan);
    } else {
        newRange.selectNodeContents(bodyDiv);
        newRange.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(newRange);

    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    showToast(
        hasSelectionText
            ? 'Đã bọc nội dung vào Khung cảnh báo! (Bấm lại nút để gỡ)'
            : 'Đã tạo Khung cảnh báo mới! (Bấm lại nút khi chuột trong khung để gỡ)',
        'success'
    );
};

// ============================================================
// WORD-STYLE RIBBON & ADJACENT-COLUMN RESIZABLE TABLE ENGINE
// ============================================================
const RE_TEXT_COLORS = [
    '#0f172a', '#334155', '#64748b', '#94a3b8', '#dc2626', '#991b1b', '#ea580c', '#d97706',
    '#ca8a04', '#65a30d', '#16a34a', '#059669', '#0d9488', '#0284c7', '#2563eb', '#1d4ed8',
    '#4f46e5', '#7c3aed', '#9333ea', '#c026d3', '#db2777', '#e11d48', '#78350f', '#ffffff'
];

const RE_HILITE_COLORS = [
    '#fef08a', '#fde047', '#fed7aa', '#fecaca', '#fbcfe8', '#e9d5ff', '#ddd6fe', '#c7d2fe',
    '#bfdbfe', '#bae6fd', '#a5f3fc', '#99f6e4', '#bbf7d0', '#d9f99d', '#e2e8f0', '#f1f5f9'
];

const RE_CELL_BG_COLORS = [
    '#ffffff', '#f8fafc', '#f1f5f9', '#e2e8f0', '#eff6ff', '#dbeafe', '#ecfdf5', '#d1fae5',
    '#fffbeb', '#fef3c7', '#fff1f2', '#ffe4e6', '#f5f3ff', '#ede9fe', '#ecfeff', '#fce7f3'
];

const RE_SYMBOLS_BASIC = ['→', '←', '↔', '≠', '≈', '•', '✓', '✗', '★', '⚠️', '💡', '📌', '👉', '«', '»', '—'];
const RE_SYMBOLS_IPA = ['ˈ', 'ˌ', 'ː', '/ɪ/', '/iː/', '/e/', '/æ/', '/ə/', '/ɜː/', '/ʌ/', '/ɑː/', '/ɒ/', '/ɔː/', '/ʊ/', '/uː/', '/ʃ/', '/ʒ/', '/tʃ/', '/dʒ/', '/θ/', '/ð/', '/ŋ/'];

let activeRuleRibbonTab = 'home';
let isRuleRibbonCollapsed = false;
let savedEditorRange = null;
let activeEditorCell = null;
let activeEditorRow = null;
let activeEditorTable = null;
let ruleEditorToolsInitialized = false;

window.switchRuleRibbonTab = function(tabName = 'home') {
    activeRuleRibbonTab = tabName;
    closeAllEditorPopovers();

    // Nếu đang thu gọn thanh công cụ thì tự mở lại khi người dùng bấm chọn tab
    if (isRuleRibbonCollapsed) {
        isRuleRibbonCollapsed = false;
        const body = document.getElementById('re-ribbon-body');
        const btn = document.getElementById('re-ribbon-collapse-btn');
        if (body) body.classList.remove('hidden');
        if (btn) btn.innerHTML = '<i class="fa-solid fa-chevron-up text-[10px]"></i><span class="hidden sm:inline">Thu gọn</span>';
    }

    ['home', 'insert', 'table'].forEach(t => {
        const tabBtn = document.getElementById('re-rtab-' + t);
        const panel = document.getElementById('re-rpanel-' + t);
        if (tabBtn) tabBtn.classList.toggle('is-active', t === tabName);
        if (panel) {
            const isShow = t === tabName;
            panel.classList.toggle('hidden', !isShow);
            if (t !== 'table') panel.classList.toggle('flex', isShow);
        }
    });

    const tableHintPill = document.getElementById('re-table-active-hint');
    if (tableHintPill) {
        tableHintPill.classList.toggle('hidden', !activeEditorTable || tabName === 'table');
    }

    requestAnimationFrame(syncRuleEditorStickyOffset);
};

window.toggleRuleRibbonCollapse = function() {
    isRuleRibbonCollapsed = !isRuleRibbonCollapsed;
    const body = document.getElementById('re-ribbon-body');
    const btn = document.getElementById('re-ribbon-collapse-btn');
    if (body) body.classList.toggle('hidden', isRuleRibbonCollapsed);
    if (btn) {
        btn.innerHTML = isRuleRibbonCollapsed
            ? '<i class="fa-solid fa-chevron-down text-[10px]"></i><span class="hidden sm:inline">Mở rộng</span>'
            : '<i class="fa-solid fa-chevron-up text-[10px]"></i><span class="hidden sm:inline">Thu gọn</span>';
    }
    closeAllEditorPopovers();
    requestAnimationFrame(syncRuleEditorStickyOffset);
};

function saveCurrentEditorSelection() {
    const editor = document.getElementById('re-rich-editor');
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
        savedEditorRange = range.cloneRange();
    }
}

function restoreEditorSelection() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return false;
    editor.focus();
    if (savedEditorRange && editor.contains(savedEditorRange.commonAncestorContainer)) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedEditorRange);
        return true;
    }
    return false;
}

window.closeAllEditorPopovers = function() {
    document.querySelectorAll('.re-popover').forEach(p => p.classList.add('hidden'));
};

window.toggleEditorPopover = function(popId) {
    saveCurrentEditorSelection();
    const target = document.getElementById(popId);
    if (!target) return;
    const willOpen = target.classList.contains('hidden');
    closeAllEditorPopovers();
    if (willOpen) target.classList.remove('hidden');
};

function populateRuleEditorPalettes() {
    const foreGrid = document.getElementById('re-forecolor-grid');
    if (foreGrid && !foreGrid.childElementCount) {
        foreGrid.innerHTML = RE_TEXT_COLORS.map(c =>
            `<button type="button" onmousedown="event.preventDefault(); applyRuleTextColor('${c}')" class="re-color-swatch" style="background-color:${c}" title="${c}"></button>`
        ).join('');
    }
    const hiliteGrid = document.getElementById('re-hilite-grid');
    if (hiliteGrid && !hiliteGrid.childElementCount) {
        hiliteGrid.innerHTML = RE_HILITE_COLORS.map(c =>
            `<button type="button" onmousedown="event.preventDefault(); applyRuleHighlightColor('${c}')" class="re-color-swatch" style="background-color:${c}" title="${c}"></button>`
        ).join('');
    }
    const cellBgGrid = document.getElementById('re-cellbg-grid');
    if (cellBgGrid && !cellBgGrid.childElementCount) {
        cellBgGrid.innerHTML = RE_CELL_BG_COLORS.map(c =>
            `<button type="button" onmousedown="event.preventDefault(); applyRuleCellBg('${c}')" class="re-color-swatch" style="background-color:${c}" title="${c}"></button>`
        ).join('');
    }
    const symBasic = document.getElementById('re-symbol-basic');
    if (symBasic && !symBasic.childElementCount) {
        symBasic.innerHTML = RE_SYMBOLS_BASIC.map(s =>
            `<button type="button" onmousedown="event.preventDefault(); insertRuleSymbol('${escapeJs(s)}')" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-brand-100 text-slate-800 text-xs font-bold">${escapeHtml(s)}</button>`
        ).join('');
    }
    const symIpa = document.getElementById('re-symbol-ipa');
    if (symIpa && !symIpa.childElementCount) {
        symIpa.innerHTML = RE_SYMBOLS_IPA.map(s =>
            `<button type="button" onmousedown="event.preventDefault(); insertRuleSymbol('${escapeJs(s)}')" class="px-1.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-600 text-brand-700 hover:text-white text-xs font-mono font-bold">${escapeHtml(s)}</button>`
        ).join('');
    }

    // Visual Table Grid Picker (8 cột × 6 dòng giống MS Word)
    const tblGrid = document.getElementById('re-tbl-picker-grid');
    if (tblGrid && !tblGrid.childElementCount) {
        const maxRows = 6;
        const maxCols = 8;
        let cellsHtml = '';
        for (let r = 1; r <= maxRows; r++) {
            for (let c = 1; c <= maxCols; c++) {
                cellsHtml += `<div class="re-tbl-picker-cell" data-r="${r}" data-c="${c}"></div>`;
            }
        }
        tblGrid.innerHTML = cellsHtml;

        const updateHover = (hr, hc) => {
            const lbl = document.getElementById('re-tbl-picker-label');
            if (lbl) lbl.textContent = (hr && hc) ? `${hr} dòng × ${hc} cột` : 'Chọn kích thước';
            tblGrid.querySelectorAll('.re-tbl-picker-cell').forEach(el => {
                const er = Number(el.dataset.r);
                const ec = Number(el.dataset.c);
                el.classList.toggle('is-hover', er <= hr && ec <= hc);
            });
        };

        tblGrid.addEventListener('mouseover', (e) => {
            const cell = e.target.closest('.re-tbl-picker-cell');
            if (!cell) return;
            updateHover(Number(cell.dataset.r), Number(cell.dataset.c));
        });
        tblGrid.addEventListener('mouseleave', () => updateHover(0, 0));
        tblGrid.addEventListener('mousedown', (e) => {
            const cell = e.target.closest('.re-tbl-picker-cell');
            if (!cell) return;
            e.preventDefault();
            const r = Number(cell.dataset.r);
            const c = Number(cell.dataset.c);
            closeAllEditorPopovers();
            insertRuleTableWithSize(r, c);
        });
    }
}

window.applyRuleTextColor = function(color) {
    restoreEditorSelection();
    document.execCommand('foreColor', false, color);
    const ind = document.getElementById('re-forecolor-indicator');
    if (ind) ind.style.backgroundColor = color;
    closeAllEditorPopovers();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.applyRuleHighlightColor = function(color) {
    restoreEditorSelection();
    const ok = document.execCommand('hiliteColor', false, color);
    if (!ok) document.execCommand('backColor', false, color);
    const ind = document.getElementById('re-hilite-indicator');
    if (ind) ind.style.backgroundColor = color === 'transparent' ? '#ffffff' : color;
    closeAllEditorPopovers();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.applyRuleFontFamily = function(fontVal) {
    if (!fontVal) return;
    restoreEditorSelection();
    document.execCommand('fontName', false, fontVal);
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.applyRuleFontSizePx = function(pxVal) {
    if (!pxVal) return;
    restoreEditorSelection();
    const editor = document.getElementById('re-rich-editor');
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
        showToast('Hãy tô đen đoạn chữ cần đổi cỡ trước!', 'info');
        return;
    }
    document.execCommand('fontSize', false, '7');
    editor.querySelectorAll('font[size="7"]').forEach(f => {
        const span = document.createElement('span');
        span.style.fontSize = pxVal;
        span.innerHTML = f.innerHTML;
        f.replaceWith(span);
    });
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.applyRuleLineHeight = function(lhVal) {
    if (!lhVal) return;
    restoreEditorSelection();
    const editor = document.getElementById('re-rich-editor');
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode) return;
    const el = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
    const block = el?.closest('p, div, li, td, th, h3, h4, blockquote');
    if (block && block !== editor && editor.contains(block)) {
        block.style.lineHeight = lhVal;
    } else if (editor) {
        editor.style.lineHeight = lhVal;
    }
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.insertRuleSymbol = function(sym) {
    restoreEditorSelection();
    document.execCommand('insertText', false, sym);
    closeAllEditorPopovers();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.insertRuleBadge = function(colorKey = 'blue') {
    restoreEditorSelection();
    const sel = window.getSelection();
    const selectedText = sel?.toString()?.trim() || 'Từ khóa';
    const html = `<span class="rule-badge rule-badge-${colorKey}">${escapeHtml(selectedText)}</span>&nbsp;`;
    document.execCommand('insertHTML', false, html);
    closeAllEditorPopovers();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.insertRuleCalloutBox = function(variant = 'info') {
    restoreEditorSelection();
    const selText = window.getSelection()?.toString()?.trim();
    const defaults = {
        info: '<b>Ghi chú:</b> Nhập nội dung cần nhấn mạnh tại đây...',
        tip: '<b>💡 Mẹo nhớ nhanh:</b> Nhập mẹo học thuộc tại đây...',
        warn: '<b>⚠️ Cảnh báo bẫy hay gặp:</b> Nhập ngoại lệ hoặc lỗi dễ sai tại đây...',
        success: '<b>✓ Ví dụ chuẩn:</b> Nhập câu ví dụ mẫu tại đây...'
    };
    const cls = variant && variant !== 'info' ? `rule-callout-box is-${variant}` : 'rule-callout-box';
    const inner = selText ? escapeHtml(selText) : (defaults[variant] || defaults.info);
    document.execCommand('insertHTML', false, `<div class="${cls}">${inner}</div><p><br></p>`);
    closeAllEditorPopovers();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.insertRuleHr = function() {
    restoreEditorSelection();
    document.execCommand('insertHTML', false, '<hr><p><br></p>');
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.promptInsertRuleLink = function() {
    saveCurrentEditorSelection();
    const url = prompt('Nhập đường dẫn URL (VD: https://...):', 'https://');
    if (!url || !url.trim() || url.trim() === 'https://') return;
    restoreEditorSelection();
    const selText = window.getSelection()?.toString()?.trim();
    if (selText) {
        document.execCommand('createLink', false, url.trim());
    } else {
        document.execCommand('insertHTML', false, `<a href="${escapeHtml(url.trim())}" target="_blank" rel="noopener">${escapeHtml(url.trim())}</a> `);
    }
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.triggerRuleImageUpload = function() {
    saveCurrentEditorSelection();
    const inp = document.getElementById('re-img-upload-input');
    if (inp) {
        inp.value = '';
        inp.click();
    }
};

window.handleRuleImageFileChange = function(event) {
    const file = event.target?.files?.[0];
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
        showToast('Vui lòng chọn tệp ảnh hợp lệ!', 'error');
        return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
            const maxW = 900;
            const scale = img.width > maxW ? maxW / img.width : 1;
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            restoreEditorSelection();
            document.execCommand('insertHTML', false, `<p><img src="${dataUrl}" alt="Minh họa" style="max-width:100%; width:${Math.min(canvas.width, 520)}px;"></p><p><br></p>`);
            markRuleBodyDirtyIfChanged();
            updateRuleEditorPreview();
            showToast('Đã chèn hình ảnh vào bài!', 'success');
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
};

// ---------------- TABLE ENGINE: COLGROUP + ADJACENT SPLIT RESIZING ----------------
function getTableVisualColCount(table) {
    let maxCols = 0;
    Array.from(table.rows).forEach(r => {
        const sum = Array.from(r.cells).reduce((acc, c) => acc + (c.colSpan || 1), 0);
        if (sum > maxCols) maxCols = sum;
    });
    return maxCols;
}

function getVisualColIndex(cell) {
    let idx = 0;
    const row = cell.parentElement;
    for (const c of row.cells) {
        if (c === cell) return idx;
        idx += c.colSpan || 1;
    }
    return idx;
}

function getCellAtVisualCol(row, targetCol) {
    let idx = 0;
    for (const c of row.cells) {
        const span = c.colSpan || 1;
        if (targetCol >= idx && targetCol < idx + span) return c;
        idx += span;
    }
    return null;
}

// Đảm bảo bảng luôn có <colgroup> theo % tổng = 100% để kéo cột 1 -> cột 2 tự thu hẹp mượt mà
function ensureTableColgroup(table) {
    if (!table) return [];
    const colCount = getTableVisualColCount(table);
    if (colCount <= 0) return [];

    let cg = table.querySelector(':scope > colgroup');
    let cols = cg ? Array.from(cg.querySelectorAll('col')) : [];

    if (!cg || cols.length !== colCount || cols.some(c => !c.style.width || !c.style.width.endsWith('%'))) {
        const tableRectW = Math.max(1, table.getBoundingClientRect().width);
        const measuredPx = new Array(colCount).fill(0);

        // Đo chiều rộng thực tế của từng cột từ các ô đơn (colSpan === 1)
        Array.from(table.rows).forEach(r => {
            let vCol = 0;
            Array.from(r.cells).forEach(cell => {
                const span = cell.colSpan || 1;
                if (span === 1 && measuredPx[vCol] === 0) {
                    measuredPx[vCol] = Math.max(36, cell.getBoundingClientRect().width);
                }
                vCol += span;
            });
        });

        // Nếu cột nào chưa đo được thì chia phần còn lại
        const knownSum = measuredPx.reduce((a, b) => a + b, 0);
        const unknownCount = measuredPx.filter(v => v === 0).length;
        const fallbackW = unknownCount > 0 ? Math.max(48, (tableRectW - knownSum) / unknownCount) : 0;
        for (let i = 0; i < colCount; i++) {
            if (measuredPx[i] === 0) measuredPx[i] = fallbackW;
        }

        const totalMeasured = measuredPx.reduce((a, b) => a + b, 0) || 1;
        const pcts = measuredPx.map(w => (w / totalMeasured) * 100);

        if (cg) cg.remove();
        cg = document.createElement('colgroup');
        cols = pcts.map(p => {
            const col = document.createElement('col');
            col.style.width = p.toFixed(2) + '%';
            cg.appendChild(col);
            return col;
        });
        table.prepend(cg);

        // Xóa width inline cũ trên từng td/th để <colgroup> điều khiển chính xác 100%
        table.querySelectorAll('td, th').forEach(cell => {
            cell.style.width = '';
        });
    }

    if (!table.style.width) table.style.width = '100%';
    table.style.tableLayout = 'fixed';
    return cols;
}

function getColPercent(colEl, fallbackCount) {
    const v = parseFloat(colEl?.style?.width);
    return (!isNaN(v) && v > 0) ? v : (100 / Math.max(1, fallbackCount));
}

function normalizeColgroupSum(cols) {
    const total = cols.reduce((s, c) => s + (parseFloat(c.style.width) || 0), 0);
    if (total <= 0) {
        const eq = 100 / cols.length;
        cols.forEach(c => { c.style.width = eq.toFixed(2) + '%'; });
        return;
    }
    cols.forEach(c => {
        const cur = parseFloat(c.style.width) || 0;
        c.style.width = ((cur / total) * 100).toFixed(2) + '%';
    });
}

// Chỉnh cột vCol theo % mới và tự động bù trừ vào cột kế bên (giống MS Word)
function setAdjacentColumnPercent(table, vCol, targetPct) {
    const cols = ensureTableColgroup(table);
    if (cols.length < 2 || vCol < 0 || vCol >= cols.length) return;

    // Ưu tiên bù trừ vào cột bên phải (vCol + 1); nếu đang chọn cột cuối thì bù trừ vào cột bên trái (vCol - 1)
    const neighborIdx = (vCol < cols.length - 1) ? (vCol + 1) : (vCol - 1);
    const curA = getColPercent(cols[vCol], cols.length);
    const curB = getColPercent(cols[neighborIdx], cols.length);
    const combined = curA + curB;

    const tableW = Math.max(200, table.getBoundingClientRect().width);
    const minPct = Math.min(combined / 2, Math.max(5, (44 / tableW) * 100));

    const nextA = Math.max(minPct, Math.min(combined - minPct, targetPct));
    const nextB = combined - nextA;

    cols[vCol].style.width = nextA.toFixed(2) + '%';
    cols[neighborIdx].style.width = nextB.toFixed(2) + '%';
}

function clearActiveTableHighlight() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;
    editor.querySelectorAll('.re-active-cell').forEach(el => el.classList.remove('re-active-cell'));
    editor.querySelectorAll('.re-active-table').forEach(el => el.classList.remove('re-active-table'));
}

function updateActiveTableContext(targetNode = null) {
    const editor = document.getElementById('re-rich-editor');
    const bar = document.getElementById('re-table-toolbar');
    const emptyState = document.getElementById('re-table-empty-state');
    const tableTab = document.getElementById('re-rtab-table');
    const tableDot = document.getElementById('re-rtab-table-dot');
    const tableHintPill = document.getElementById('re-table-active-hint');
    if (!editor || !bar) return;

    let node = targetNode;
    if (!node) {
        const sel = window.getSelection();
        node = sel?.anchorNode || null;
    }
    if (node && node.nodeType === 3) node = node.parentElement;

    const cell = (node && editor.contains(node)) ? node.closest('td, th') : null;
    const table = cell ? cell.closest('table') : null;

    clearActiveTableHighlight();

    if (cell && table && editor.contains(table)) {
        activeEditorCell = cell;
        activeEditorRow = cell.closest('tr');
        activeEditorTable = table;
        cell.classList.add('re-active-cell');
        table.classList.add('re-active-table');

        bar.classList.remove('hidden');
        bar.classList.add('flex');
        if (emptyState) emptyState.classList.add('hidden');
        if (tableTab) tableTab.classList.add('is-context-ready');
        if (tableDot) tableDot.classList.remove('hidden');
        if (tableHintPill) tableHintPill.classList.toggle('hidden', activeRuleRibbonTab === 'table');

        syncTableToolbarInputs();
        requestAnimationFrame(syncRuleEditorStickyOffset);
    } else if (!targetNode || (node && editor.contains(node))) {
        activeEditorCell = null;
        activeEditorRow = null;
        activeEditorTable = null;

        bar.classList.add('hidden');
        bar.classList.remove('flex');
        if (emptyState) emptyState.classList.remove('hidden');
        if (tableTab) tableTab.classList.remove('is-context-ready');
        if (tableDot) tableDot.classList.add('hidden');
        if (tableHintPill) tableHintPill.classList.add('hidden');

        requestAnimationFrame(syncRuleEditorStickyOffset);
    }
}

function syncTableToolbarInputs() {
    if (!activeEditorTable || !activeEditorCell || !activeEditorRow) return;
    const tblW = document.getElementById('re-tbl-width');
    const tblH = document.getElementById('re-tbl-height');
    const colW = document.getElementById('re-col-width');
    const rowH = document.getElementById('re-row-height');

    if (tblW && document.activeElement !== tblW) {
        tblW.value = activeEditorTable.style.width || '100%';
    }
    if (tblH && document.activeElement !== tblH) {
        tblH.value = activeEditorTable.style.height || 'auto';
    }
    if (colW && document.activeElement !== colW) {
        const cgCols = activeEditorTable.querySelectorAll(':scope > colgroup > col');
        const vCol = getVisualColIndex(activeEditorCell);
        if (cgCols.length > vCol && cgCols[vCol].style.width) {
            colW.value = Math.round(parseFloat(cgCols[vCol].style.width)) + '%';
        } else {
            const pct = Math.round((activeEditorCell.getBoundingClientRect().width / Math.max(1, activeEditorTable.getBoundingClientRect().width)) * 100);
            colW.value = pct + '%';
        }
    }
    if (rowH && document.activeElement !== rowH) {
        rowH.value = activeEditorRow.style.height || `${Math.round(activeEditorRow.getBoundingClientRect().height)}px`;
    }
}

function normalizeCssSize(val, defaultUnit = 'px') {
    const s = String(val || '').trim().toLowerCase();
    if (!s || s === 'auto') return '';
    if (/^\d+(\.\d+)?$/.test(s)) return s + defaultUnit;
    if (/^\d+(\.\d+)?(px|%|rem|em|vw)$/.test(s)) return s;
    return null;
}

window.setRuleTableWidth = function(rawVal) {
    if (!activeEditorTable) return;
    const cssVal = normalizeCssSize(rawVal, '%');
    if (cssVal === null) {
        showToast('Nhập kích thước hợp lệ (VD: 80%, 100%, 500px hoặc auto)', 'info');
        return;
    }
    activeEditorTable.style.width = cssVal || '100%';
    syncTableToolbarInputs();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.setRuleTableHeight = function(rawVal) {
    if (!activeEditorTable) return;
    const cssVal = normalizeCssSize(rawVal, 'px');
    if (cssVal === null) {
        showToast('Nhập chiều cao hợp lệ (VD: 300px hoặc auto)', 'info');
        return;
    }
    activeEditorTable.style.height = cssVal;
    syncTableToolbarInputs();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.setRuleColWidth = function(rawVal) {
    if (!activeEditorTable || !activeEditorCell) return;
    const s = String(rawVal || '').trim().toLowerCase();
    if (!s || s === 'auto') {
        resetRuleTableSizes();
        return;
    }
    const vCol = getVisualColIndex(activeEditorCell);
    const tableW = Math.max(200, activeEditorTable.getBoundingClientRect().width);
    let targetPct = null;

    if (s.endsWith('%')) {
        targetPct = parseFloat(s);
    } else if (s.endsWith('px')) {
        targetPct = (parseFloat(s) / tableW) * 100;
    } else if (/^\d+(\.\d+)?$/.test(s)) {
        // Nếu người dùng nhập số trần (VD: 40) -> hiểu là % nếu <= 95, còn > 95 hiểu là px
        const num = parseFloat(s);
        targetPct = num <= 95 ? num : (num / tableW) * 100;
    }

    if (targetPct === null || isNaN(targetPct) || targetPct <= 0) {
        showToast('Nhập độ rộng cột hợp lệ (VD: 35% hoặc 180px)', 'info');
        return;
    }

    setAdjacentColumnPercent(activeEditorTable, vCol, targetPct);
    syncTableToolbarInputs();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.nudgeRuleColWidth = function(deltaPct) {
    if (!activeEditorTable || !activeEditorCell) return;
    const cols = ensureTableColgroup(activeEditorTable);
    const vCol = getVisualColIndex(activeEditorCell);
    if (cols.length < 2 || vCol >= cols.length) return;
    const curPct = getColPercent(cols[vCol], cols.length);
    setAdjacentColumnPercent(activeEditorTable, vCol, curPct + deltaPct);
    syncTableToolbarInputs();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.setRuleRowHeight = function(rawVal) {
    if (!activeEditorRow) return;
    const cssVal = normalizeCssSize(rawVal, 'px');
    if (cssVal === null) {
        showToast('Nhập chiều cao hàng hợp lệ (VD: 60px hoặc auto)', 'info');
        return;
    }
    activeEditorRow.style.height = cssVal;
    Array.from(activeEditorRow.cells).forEach(c => {
        c.style.height = cssVal;
    });
    syncTableToolbarInputs();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.nudgeRuleRowHeight = function(delta) {
    if (!activeEditorRow) return;
    const cur = Math.round(activeEditorRow.getBoundingClientRect().height);
    const next = Math.max(32, cur + delta);
    setRuleRowHeight(next + 'px');
};

window.alignRuleTable = function(align) {
    if (!activeEditorTable) return;
    if (align === 'center') {
        activeEditorTable.style.marginLeft = 'auto';
        activeEditorTable.style.marginRight = 'auto';
    } else if (align === 'right') {
        activeEditorTable.style.marginLeft = 'auto';
        activeEditorTable.style.marginRight = '0';
    } else {
        activeEditorTable.style.marginLeft = '0';
        activeEditorTable.style.marginRight = 'auto';
    }
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.setRuleCellVAlign = function(valign) {
    if (!activeEditorCell) return;
    activeEditorCell.style.verticalAlign = valign;
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.applyRuleCellBg = function(color) {
    if (!activeEditorCell || !activeEditorRow) return;
    const wholeRow = document.getElementById('re-cellbg-wholerow')?.checked;
    const targets = wholeRow ? Array.from(activeEditorRow.cells) : [activeEditorCell];
    targets.forEach(c => {
        c.style.backgroundColor = color || '';
    });
    closeAllEditorPopovers();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.toggleRuleCellHeader = function() {
    if (!activeEditorCell) return;
    const newTag = activeEditorCell.tagName === 'TH' ? 'td' : 'th';
    const replacement = document.createElement(newTag);
    replacement.innerHTML = activeEditorCell.innerHTML;
    if (activeEditorCell.colSpan > 1) replacement.colSpan = activeEditorCell.colSpan;
    if (activeEditorCell.rowSpan > 1) replacement.rowSpan = activeEditorCell.rowSpan;
    if (activeEditorCell.getAttribute('style')) replacement.setAttribute('style', activeEditorCell.getAttribute('style'));
    activeEditorCell.replaceWith(replacement);
    updateActiveTableContext(replacement);
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

window.resetRuleTableSizes = function() {
    if (!activeEditorTable) return;
    activeEditorTable.style.width = '100%';
    activeEditorTable.style.height = '';
    activeEditorTable.style.tableLayout = '';
    activeEditorTable.style.marginLeft = '';
    activeEditorTable.style.marginRight = '';
    const cg = activeEditorTable.querySelector(':scope > colgroup');
    if (cg) cg.remove();
    activeEditorTable.querySelectorAll('tr, td, th').forEach(el => {
        el.style.width = '';
        el.style.height = '';
    });
    syncTableToolbarInputs();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    showToast('Đã chia đều lại kích thước bảng, cột và hàng!', 'success');
};

function insertRuleTableWithSize(rows, cols) {
    if (!rows || !cols || rows < 1 || cols < 1 || rows > 25 || cols > 12) return;
    const colPct = (100 / cols).toFixed(2) + '%';
    let tblHtml = '<table style="width: 100%; table-layout: fixed;"><colgroup>';
    for (let c = 0; c < cols; c++) tblHtml += `<col style="width: ${colPct};">`;
    tblHtml += '</colgroup><thead><tr>';
    for (let c = 1; c <= cols; c++) tblHtml += `<th>Cột ${c}</th>`;
    tblHtml += '</tr></thead><tbody>';
    for (let r = 1; r < rows; r++) {
        tblHtml += '<tr>';
        for (let c = 1; c <= cols; c++) tblHtml += '<td>Nội dung...</td>';
        tblHtml += '</tr>';
    }
    tblHtml += '</tbody></table><p><br></p>';

    restoreEditorSelection();
    document.execCommand('insertHTML', false, tblHtml);
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    showToast(`Đã tạo bảng ${rows} dòng × ${cols} cột!`, 'success');
}

window.promptInsertRuleTable = function() {
    saveCurrentEditorSelection();
    const rows = parseInt(prompt('Nhập số dòng (bao gồm dòng tiêu đề):', '3'), 10);
    const cols = parseInt(prompt('Nhập số cột:', '3'), 10);
    if (!rows || !cols || rows < 1 || cols < 1 || rows > 25 || cols > 12) return;
    insertRuleTableWithSize(rows, cols);
};

window.modifyRuleTable = function(action) {
    let cell = activeEditorCell;
    if (!cell) {
        const sel = window.getSelection();
        const node = sel?.anchorNode ? (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode) : null;
        cell = node?.closest?.('td, th') || null;
    }
    const row = cell?.closest('tr');
    const table = cell?.closest('table');
    if (!cell || !row || !table) {
        showToast('Hãy đặt con trỏ chuột bên trong một ô của bảng trước!', 'info');
        return;
    }

    const colIdx = cell.cellIndex;
    const vCol = getVisualColIndex(cell);
    const totalCols = getTableVisualColCount(table);

    if (action === 'addRow' || action === 'addRowBefore') {
        const newRow = document.createElement('tr');
        for (let i = 0; i < totalCols; i++) {
            const td = document.createElement('td');
            td.innerHTML = 'Nội dung...';
            newRow.appendChild(td);
        }
        if (action === 'addRowBefore') row.before(newRow);
        else row.after(newRow);
    } else if (action === 'delRow') {
        if (table.rows.length <= 1) {
            table.remove();
            updateActiveTableContext(null);
        } else {
            row.remove();
            updateActiveTableContext(table.rows[0]?.cells[0] || null);
        }
    } else if (action === 'addCol' || action === 'addColBefore') {
        const cg = table.querySelector(':scope > colgroup');
        Array.from(table.rows).forEach((r, idx) => {
            const tag = (idx === 0 && r.parentElement?.tagName === 'THEAD') ? 'th' : 'td';
            const newCell = document.createElement(tag);
            newCell.innerHTML = tag === 'th' ? 'Cột mới' : 'Nội dung...';
            const refCell = r.cells[Math.min(colIdx, r.cells.length - 1)];
            if (refCell) {
                if (action === 'addColBefore') refCell.before(newCell);
                else refCell.after(newCell);
            } else {
                r.appendChild(newCell);
            }
        });
        if (cg) {
            const cols = Array.from(cg.querySelectorAll('col'));
            const newCol = document.createElement('col');
            newCol.style.width = (100 / (cols.length + 1)).toFixed(2) + '%';
            const refCol = cols[Math.min(vCol, cols.length - 1)];
            if (refCol) {
                if (action === 'addColBefore') refCol.before(newCol);
                else refCol.after(newCol);
            } else {
                cg.appendChild(newCol);
            }
            normalizeColgroupSum(Array.from(cg.querySelectorAll('col')));
        }
    } else if (action === 'delCol') {
        if (row.cells.length <= 1) {
            table.remove();
            updateActiveTableContext(null);
        } else {
            const cg = table.querySelector(':scope > colgroup');
            Array.from(table.rows).forEach(r => r.cells[colIdx]?.remove());
            if (cg) {
                const cols = Array.from(cg.querySelectorAll('col'));
                cols[vCol]?.remove();
                normalizeColgroupSum(Array.from(cg.querySelectorAll('col')));
            }
            updateActiveTableContext(row.cells[Math.max(0, colIdx - 1)] || null);
        }
    } else if (action === 'delTable') {
        table.remove();
        updateActiveTableContext(null);
    } else if (action === 'mergeRight') {
        const nextCell = cell.nextElementSibling;
        if (!nextCell) {
            showToast('Không có ô nào bên phải để gộp!', 'info');
            return;
        }
        if ((cell.rowSpan || 1) !== (nextCell.rowSpan || 1)) {
            showToast('Chỉ gộp được 2 ô cùng chiều cao hàng!', 'info');
            return;
        }
        const extra = nextCell.innerHTML.trim();
        if (extra && extra !== 'Nội dung...') {
            cell.innerHTML = cell.innerHTML.trim() ? `${cell.innerHTML} ${extra}` : extra;
        }
        cell.colSpan = (cell.colSpan || 1) + (nextCell.colSpan || 1);
        nextCell.remove();
    } else if (action === 'mergeDown') {
        const allRows = Array.from(table.rows);
        const rIdx = allRows.indexOf(row);
        const targetRow = allRows[rIdx + (cell.rowSpan || 1)];
        if (!targetRow) {
            showToast('Không có ô nào phía dưới để gộp!', 'info');
            return;
        }
        const belowCell = getCellAtVisualCol(targetRow, vCol);
        if (!belowCell || (belowCell.colSpan || 1) !== (cell.colSpan || 1)) {
            showToast('Không thể gộp dọc với ô phía dưới (khác độ rộng cột)!', 'info');
            return;
        }
        const extra = belowCell.innerHTML.trim();
        if (extra && extra !== 'Nội dung...') {
            cell.innerHTML = cell.innerHTML.trim() ? `${cell.innerHTML}<br>${extra}` : extra;
        }
        cell.rowSpan = (cell.rowSpan || 1) + (belowCell.rowSpan || 1);
        belowCell.remove();
    } else if (action === 'splitCell') {
        const cSpan = cell.colSpan || 1;
        const rSpan = cell.rowSpan || 1;
        if (cSpan === 1 && rSpan === 1) {
            showToast('Ô này chưa được gộp.', 'info');
            return;
        }
        const tag = cell.tagName.toLowerCase();
        cell.colSpan = 1;
        cell.rowSpan = 1;
        for (let i = 1; i < cSpan; i++) {
            const td = document.createElement(tag);
            td.innerHTML = '';
            cell.after(td);
        }
        if (rSpan > 1) {
            const allRows = Array.from(table.rows);
            const rIdx = allRows.indexOf(row);
            for (let rOff = 1; rOff < rSpan; rOff++) {
                const tr = allRows[rIdx + rOff];
                if (!tr) continue;
                for (let i = 0; i < cSpan; i++) {
                    const td = document.createElement('td');
                    td.innerHTML = '';
                    tr.appendChild(td);
                }
            }
        }
    }

    syncTableToolbarInputs();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

// ---------------- INTERACTIVE DRAG-TO-RESIZE (KÉO CỘT 1 -> CỘT 2 THU HẸP & NGƯỢC LẠI) ----------------
function initRuleEditorEnhancedTools() {
    populateRuleEditorPalettes();
    if (ruleEditorToolsInitialized) return;
    ruleEditorToolsInitialized = true;

    const editor = document.getElementById('re-rich-editor');
    const tooltip = document.getElementById('re-resize-tooltip');
    const guide = document.getElementById('re-resize-guide');
    if (!editor) return;

    let dragState = null;

    const showResizeTip = (x, y, text) => {
        if (!tooltip) return;
        tooltip.textContent = text;
        tooltip.style.left = Math.min(window.innerWidth - 210, x + 14) + 'px';
        tooltip.style.top = Math.max(8, y - 32) + 'px';
        tooltip.classList.remove('hidden');
    };
    const showGuideLine = (orientation, pos, rect) => {
        if (!guide) return;
        guide.classList.remove('hidden');
        if (orientation === 'v') {
            guide.style.left = pos + 'px';
            guide.style.top = rect.top + 'px';
            guide.style.width = '2px';
            guide.style.height = rect.height + 'px';
        } else {
            guide.style.left = rect.left + 'px';
            guide.style.top = pos + 'px';
            guide.style.width = rect.width + 'px';
            guide.style.height = '2px';
        }
    };
    const hideResizeOverlays = () => {
        tooltip?.classList.add('hidden');
        guide?.classList.add('hidden');
    };

    // Đổi con trỏ chuột khi rê sát mép cột / mép hàng / mép bảng
    editor.addEventListener('mousemove', (e) => {
        if (dragState) return;
        const cell = e.target?.closest?.('td, th');
        if (!cell || !editor.contains(cell)) {
            editor.style.cursor = '';
            return;
        }
        const rect = cell.getBoundingClientRect();
        const nearRight = Math.abs(rect.right - e.clientX) <= 7;
        const nearBottom = Math.abs(rect.bottom - e.clientY) <= 7;

        if (nearRight) {
            editor.style.cursor = 'col-resize';
        } else if (nearBottom) {
            editor.style.cursor = 'row-resize';
        } else {
            editor.style.cursor = '';
        }
    });

    // Bắt đầu kéo chỉnh kích thước
    editor.addEventListener('mousedown', (e) => {
        const cell = e.target?.closest?.('td, th');
        if (!cell || !editor.contains(cell)) return;
        const table = cell.closest('table');
        const row = cell.closest('tr');
        if (!table || !row) return;

        const rect = cell.getBoundingClientRect();
        const nearRight = Math.abs(rect.right - e.clientX) <= 7;
        const nearBottom = Math.abs(rect.bottom - e.clientY) <= 7;
        if (!nearRight && !nearBottom) return;

        e.preventDefault();
        updateActiveTableContext(cell);

        const tableRect = table.getBoundingClientRect();
        const vCol = getVisualColIndex(cell);
        const colRightIdx = vCol + (cell.colSpan || 1) - 1;
        const totalCols = getTableVisualColCount(table);
        const isLastCol = colRightIdx >= totalCols - 1;

        if (nearRight && isLastCol) {
            // Kéo mép phải ngoài cùng của bảng -> chỉnh độ rộng tổng thể của BẢNG (theo %)
            const editorStyle = window.getComputedStyle(editor);
            const padX = (parseFloat(editorStyle.paddingLeft) || 0) + (parseFloat(editorStyle.paddingRight) || 0);
            const containerInnerW = Math.max(260, editor.clientWidth - padX);
            dragState = {
                mode: 'table-width',
                table,
                cell,
                row,
                startX: e.clientX,
                startWidth: tableRect.width,
                containerInnerW,
                tableRect
            };
        } else if (nearRight) {
            // Kéo mép giữa Cột A (colRightIdx) và Cột B (colRightIdx + 1):
            // Mở rộng cột A bao nhiêu thì cột B tự thu hẹp bấy nhiêu (và ngược lại)
            const cols = ensureTableColgroup(table);
            const idxA = colRightIdx;
            const idxB = colRightIdx + 1;
            if (!cols[idxA] || !cols[idxB]) return;

            const startPctA = getColPercent(cols[idxA], cols.length);
            const startPctB = getColPercent(cols[idxB], cols.length);
            const combinedPct = startPctA + startPctB;
            const tableWidthPx = Math.max(200, table.getBoundingClientRect().width);
            const minPct = Math.min(combinedPct / 2, Math.max(5, (44 / tableWidthPx) * 100));

            dragState = {
                mode: 'split-col',
                table,
                cell,
                row,
                colA: cols[idxA],
                colB: cols[idxB],
                idxA,
                idxB,
                startX: e.clientX,
                startPctA,
                combinedPct,
                minPct,
                tableWidthPx,
                tableRect
            };
        } else {
            // Kéo mép dưới hàng -> chỉnh chiều cao HÀNG
            dragState = {
                mode: 'row-height',
                table,
                cell,
                row,
                startY: e.clientY,
                startHeight: row.getBoundingClientRect().height,
                tableRect
            };
        }

        document.body.style.userSelect = 'none';
    });

    document.addEventListener('mousemove', (e) => {
        if (!dragState) return;
        const liveRect = dragState.table.getBoundingClientRect();

        if (dragState.mode === 'table-width') {
            const newW = Math.max(220, Math.min(dragState.containerInnerW, Math.round(dragState.startWidth + (e.clientX - dragState.startX))));
            const pct = Math.max(25, Math.min(100, Math.round((newW / dragState.containerInnerW) * 100)));
            dragState.table.style.width = pct + '%';
            showGuideLine('v', liveRect.right, liveRect);
            showResizeTip(e.clientX, e.clientY, `Rộng bảng: ${pct}% (${newW}px)`);
        } else if (dragState.mode === 'split-col') {
            const deltaPx = e.clientX - dragState.startX;
            const deltaPct = (deltaPx / dragState.tableWidthPx) * 100;
            const newPctA = Math.max(dragState.minPct, Math.min(dragState.combinedPct - dragState.minPct, dragState.startPctA + deltaPct));
            const newPctB = dragState.combinedPct - newPctA;

            dragState.colA.style.width = newPctA.toFixed(2) + '%';
            dragState.colB.style.width = newPctB.toFixed(2) + '%';

            const pxA = Math.round((newPctA / 100) * dragState.tableWidthPx);
            const pxB = Math.round((newPctB / 100) * dragState.tableWidthPx);
            const guideX = Math.max(liveRect.left + 20, Math.min(liveRect.right - 20, e.clientX));
            showGuideLine('v', guideX, liveRect);
            showResizeTip(e.clientX, e.clientY, `Cột ${dragState.idxA + 1}: ${Math.round(newPctA)}% (${pxA}px)  ⇄  Cột ${dragState.idxB + 1}: ${Math.round(newPctB)}% (${pxB}px)`);
        } else if (dragState.mode === 'row-height') {
            const newH = Math.max(32, Math.round(dragState.startHeight + (e.clientY - dragState.startY)));
            dragState.row.style.height = newH + 'px';
            Array.from(dragState.row.cells).forEach(c => { c.style.height = newH + 'px'; });
            const rowRect = dragState.row.getBoundingClientRect();
            showGuideLine('h', rowRect.bottom, liveRect);
            showResizeTip(e.clientX, e.clientY, `Cao hàng: ${newH}px`);
        }
        syncTableToolbarInputs();
    });

    document.addEventListener('mouseup', () => {
        if (!dragState) return;
        dragState = null;
        document.body.style.userSelect = '';
        editor.style.cursor = '';
        hideResizeOverlays();
        syncTableToolbarInputs();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });

    // Lưu vùng chọn & cập nhật trạng thái bảng mỗi khi click / gõ trong khung soạn thảo
    const syncCaretAndTable = (e) => {
        saveCurrentEditorSelection();
        updateActiveTableContext(e?.target || null);
    };
    editor.addEventListener('mouseup', syncCaretAndTable);
    editor.addEventListener('keyup', syncCaretAndTable);
    editor.addEventListener('focus', syncCaretAndTable);

    // Đóng các bảng màu / popover khi bấm ra ngoài
    document.addEventListener('click', (e) => {
        if (!e.target?.closest?.('.re-pop-wrap')) {
            closeAllEditorPopovers();
        }
    });
}

function renderRuleEditorQuizList() {
    const container = document.getElementById('re-quiz-list');
    document.getElementById('re-quiz-count').textContent = editorQuizDraft.length;
    if (editorQuizDraft.length === 0) {
        container.innerHTML = '<div class="text-xs text-slate-400 italic">Chưa có câu hỏi trắc nghiệm nào.</div>';
        updateRuleEditorPreview();
        return;
    }
    container.innerHTML = editorQuizDraft.map((q, idx) => `
        <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
            <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-brand-700">Câu ${idx + 1}</span>
                <button type="button" onclick="removeRuleEditorQuizItem(${idx})" class="text-xs text-rose-600 hover:underline font-semibold">Xóa câu</button>
            </div>
            <input type="text" value="${escapeHtml(q.q)}" oninput="updateRuleQuizField(${idx}, 'q', this.value)" placeholder="Nhập câu hỏi..." class="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                ${[0, 1, 2, 3].map(oIdx => `
                    <div class="flex items-center gap-1.5">
                        <input type="radio" name="re-ans-${idx}" ${q.answer === oIdx ? 'checked' : ''} onchange="updateRuleQuizField(${idx}, 'answer', ${oIdx})" title="Chọn làm đáp án đúng">
                        <input type="text" value="${escapeHtml(q.options?.[oIdx] || '')}" oninput="updateRuleQuizOption(${idx}, ${oIdx}, this.value)" placeholder="Đáp án ${String.fromCharCode(65 + oIdx)}" class="flex-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs">
                    </div>
                `).join('')}
            </div>
            <input type="text" value="${escapeHtml(q.explain || '')}" oninput="updateRuleQuizField(${idx}, 'explain', this.value)" placeholder="Giải thích đáp án..." class="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs">
        </div>
    `).join('');
    updateRuleEditorPreview();
}

window.addRuleEditorQuizItem = function() {
    editorQuizDraft.push({ q: '', options: ['', '', '', ''], answer: 0, explain: '' });
    renderRuleEditorQuizList();
};

window.removeRuleEditorQuizItem = function(idx) {
    editorQuizDraft.splice(idx, 1);
    renderRuleEditorQuizList();
};

window.updateRuleQuizField = function(idx, field, value) {
    if (editorQuizDraft[idx]) editorQuizDraft[idx][field] = value;
    updateRuleEditorPreview();
};

window.updateRuleQuizOption = function(idx, optIdx, value) {
    if (editorQuizDraft[idx]) editorQuizDraft[idx].options[optIdx] = value;
    updateRuleEditorPreview();
};

window.handleSaveRule = async function(e) {
    e.preventDefault();
    if (!hasPerm('content')) {
        showToast('Bạn không có quyền Nội dung để lưu quy tắc!', 'error');
        return;
    }

    const existingId = document.getElementById('re-id').value.trim();
    const existing = existingId ? appRules.find(r => r.id === existingId) : null;
    const cleanQuiz = editorQuizDraft.filter(q => q.q.trim() && q.options.some(o => o.trim()));

    markRuleBodyDirtyIfChanged();
    const shouldSaveCustomHtml = !existing || !ruleEditorOriginalPoints.length || ruleEditorHadCustomHtml || ruleEditorBodyDirty;
    const ruleObj = {
        id: existingId || ('rule_' + Date.now()),
        num: document.getElementById('re-num').value.trim() || String(appRules.length + 1).padStart(2, '0'),
        group: document.getElementById('re-group').value.trim() || 'Ngữ pháp',
        category: document.getElementById('re-category').value.trim(),
        title: document.getElementById('re-title').value.trim(),
        shortDesc: document.getElementById('re-shortdesc').value.trim(),
        summary: document.getElementById('re-summary').value.trim(),
        formula: document.getElementById('re-formula').value.trim(),
        tip: document.getElementById('re-tip').value.trim(),
        icon: existing?.icon || 'fa-book-open',
        accent: existing?.accent || 'blue',
        customHtml: shouldSaveCustomHtml ? getCleanEditorHtml() : '',
        points: ruleEditorOriginalPoints.length ? ruleEditorOriginalPoints : (existing?.points || []),
        quiz: cleanQuiz,
        updatedAt: new Date().toISOString()
    };

    await saveRuleDoc(ruleObj);
    activeRuleId = ruleObj.id;
    activeRuleGroupFilter = 'all';
    rulesDisplayMode = 'lesson';
    activeRuleDetailTab = 'theory';
    navigateTo('rules');
    showToast(existingId ? 'Đã cập nhật quy tắc!' : 'Đã thêm quy tắc mới!', 'success');
};

window.confirmDeleteRule = function(ruleId) {
    if (!hasPerm('content')) {
        showToast('Bạn không có quyền Nội dung để xóa quy tắc!', 'error');
        return;
    }
    const rule = appRules.find(r => r.id === ruleId);
    if (!rule) return;
    openConfirmModal(
        'Xóa quy tắc?',
        `Bạn có chắc chắn muốn xóa quy tắc "${rule.title}" không?`,
        async () => {
            await deleteRuleDoc(ruleId);
            activeRuleId = appRules[0]?.id || null;
            renderEnglishRules();
            showToast('Đã xóa quy tắc.', 'success');
        }
    );
};

initAppRules();

const RULE_QUICK_CHIPS = [
    { label: 'Trọng âm', query: 'trọng âm' },
    { label: 'Đuôi -ed', query: 'đuôi -ed' },
    { label: 'Nối âm', query: 'nối âm' },
    { label: 'a / an / the', query: 'mạo từ' },
    { label: 'Số nhiều bất quy tắc', query: 'bất quy tắc' },
    { label: 'Tính từ -ing / -ed', query: 'cảm xúc' },
    { label: 'Vo / to-V / V-ing', query: 'Vo' },
    { label: 'Đại từ S / O', query: 'đại từ' },
    { label: 'Hiện tại đơn', query: 'hiện tại đơn' },
    { label: 'have / has', query: 'have' },
    { label: 'To be', query: 'to be' },
    { label: 'Thêm -ing', query: 'thêm -ing' }
];

function normalizeViSearch(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/đ/g, 'd')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function textMatchesSearch(text, rawQuery) {
    const nq = normalizeViSearch(rawQuery);
    if (!nq) return false;
    const nt = normalizeViSearch(text);
    if (nt.includes(nq)) return true;
    const tokens = nq.split(' ').filter(t => t.length >= 2);
    return tokens.length > 1 && tokens.every(t => nt.includes(t));
}

function highlightTextHtml(plainText, rawQuery = '') {
    const str = String(plainText || '');
    const nq = normalizeViSearch(rawQuery);
    if (!nq) return escapeHtml(str);

    // Build normalized char stream mapped back to original string indices
    const normChars = [];
    const origIndices = [];
    for (let i = 0; i < str.length; i++) {
        const ch = str[i].toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        for (let j = 0; j < ch.length; j++) {
            normChars.push(ch[j]);
            origIndices.push(i);
        }
    }
    const normStr = normChars.join('');
    const terms = normStr.includes(nq)
        ? [nq]
        : nq.split(' ').filter(t => t.length >= 2);

    const ranges = [];
    terms.forEach(term => {
        if (!term) return;
        let pos = 0;
        while ((pos = normStr.indexOf(term, pos)) !== -1) {
            const startOrig = origIndices[pos];
            const endOrig = origIndices[pos + term.length - 1] + 1;
            ranges.push([startOrig, endOrig]);
            pos += term.length;
        }
    });

    if (ranges.length === 0) return escapeHtml(str);
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
        const prev = merged[merged.length - 1];
        if (ranges[i][0] <= prev[1]) {
            prev[1] = Math.max(prev[1], ranges[i][1]);
        } else {
            merged.push(ranges[i]);
        }
    }

    let out = '';
    let cursor = 0;
    merged.forEach(([s, e]) => {
        if (s > cursor) out += escapeHtml(str.slice(cursor, s));
        out += `<mark class="rule-hl">${escapeHtml(str.slice(s, e))}</mark>`;
        cursor = e;
    });
    if (cursor < str.length) out += escapeHtml(str.slice(cursor));
    return out;
}

function getGroupMeta(groupId) {
    const dynGroups = getDynamicRuleGroups();
    return dynGroups.find(g => g.id === groupId) || dynGroups[0];
}

function getRuleQuizState(ruleId) {
    if (!ruleQuizState[ruleId]) {
        ruleQuizState[ruleId] = { answers: {}, currentIdx: 0 };
    }
    if (typeof ruleQuizState[ruleId].currentIdx !== 'number') {
        ruleQuizState[ruleId].currentIdx = 0;
    }
    return ruleQuizState[ruleId];
}

function getRuleStats(rule) {
    const quiz = rule.quiz || [];
    const st = getRuleQuizState(rule.id);
    const answered = Object.keys(st.answers).length;
    let correct = 0;
    quiz.forEach((q, idx) => {
        if (st.answers[idx] === q.answer) correct++;
    });
    return { total: quiz.length, answered, correct };
}

function splitExamples(exampleStr) {
    return String(exampleStr || '')
        .split(/\s*•\s*/)
        .map(s => s.trim())
        .filter(Boolean);
}

function splitFormulaParts(formulaStr) {
    return String(formulaStr || '')
        .split(/\r?\n|\s*\|\s*/)
        .map(s => s.trim())
        .filter(Boolean);
}

function formatCleanDetailLine(line, highlightQuery = '') {
    let safe = highlightQuery ? highlightTextHtml(line, highlightQuery) : escapeHtml(line);
    safe = safe.replace(/^(Mẹo:|Lưu ý:|Ví dụ:|Và các chữ đọc giống:|Gặp các đuôi:|Tận cùng là:|Sau:|Phân biệt:|LƯU Ý QUAN TRỌNG:)/,
        '<span class="font-bold text-slate-900">$1</span>');
    safe = safe.replace(/\b(KHÔNG|Bắt buộc)\b/g, '<span class="font-extrabold text-rose-600">$1</span>');
    safe = safe.replace(/→/g, '<span class="text-brand-600 font-extrabold mx-1">→</span>');
    return safe;
}

function renderRuleLabelCell(ruleLabel, highlightQuery = '') {
    const text = String(ruleLabel || '');
    let dotHtml = '';
    if (text.includes('(+)')) {
        dotHtml = '<span class="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0 mt-1.5"></span>';
    } else if (text.includes('(-)')) {
        dotHtml = '<span class="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0 mt-1.5"></span>';
    } else if (text.includes('(?)')) {
        dotHtml = '<span class="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0 mt-1.5"></span>';
    }
    const labelHtml = highlightQuery ? highlightTextHtml(text, highlightQuery) : escapeHtml(text);
    return `<div class="flex items-start gap-2">${dotHtml}<span>${labelHtml}</span></div>`;
}

function renderFormulaCardsHtml(formulaStr, highlightQuery = '') {
    const formulaParts = splitFormulaParts(formulaStr);
    if (!formulaParts.length) return '';
    return `
        <div class="rounded-2xl bg-brand-50/70 border border-brand-200/70 px-5 py-4">
            <div class="text-xs font-extrabold uppercase tracking-wider text-brand-700 mb-2.5 flex items-center gap-1.5">
                <i class="fa-solid fa-bookmark"></i> Tóm tắt nhanh
            </div>
            <ul class="space-y-2 text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                ${formulaParts.map(part => {
                    let head = '';
                    let body = part;
                    if (part.includes('→')) {
                        const segs = part.split('→');
                        head = segs[0].trim();
                        body = segs.slice(1).join('→').trim();
                    } else if (part.includes(':')) {
                        const cIdx = part.indexOf(':');
                        if (cIdx > 0 && cIdx < 55) {
                            head = part.slice(0, cIdx).trim();
                            body = part.slice(cIdx + 1).trim();
                        }
                    } else if (part.includes(' – ')) {
                        const segs = part.split(' – ');
                        head = segs[0].trim();
                        body = segs.slice(1).join(' – ').trim();
                    }

                    return `
                        <li class="flex items-start gap-2.5">
                            <span class="w-1.5 h-1.5 rounded-full bg-brand-600 shrink-0 mt-2"></span>
                            <span>
                                ${head
                                    ? `<span class="font-bold text-slate-900">${formatCleanDetailLine(head, highlightQuery)}</span> <span class="text-brand-600 font-bold mx-0.5">→</span> <span>${formatCleanDetailLine(body, highlightQuery)}</span>`
                                    : formatCleanDetailLine(body, highlightQuery)}
                            </span>
                        </li>
                    `;
                }).join('')}
            </ul>
        </div>
    `;
}

function renderRuleTableHtml(pt, rowsToRender, highlightQuery = '') {
    if (!rowsToRender || !rowsToRender.length) return '';

    // Bảng chuyên biệt 4 cột cho bài Đại từ (Chủ ngữ | Tân ngữ | Nghĩa | Ví dụ)
    if (pt.tableType === 'pronoun') {
        return `
            <div class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table class="w-full min-w-[640px] text-left border-collapse">
                    <thead>
                        <tr class="bg-slate-100/80 border-b border-slate-200 text-xs font-extrabold text-slate-700">
                            <th class="py-3.5 px-4 w-[19%] border-r border-slate-200/80">
                                <div>Đại từ Chủ ngữ (S)</div>
                                <div class="text-[11px] font-medium text-brand-600 mt-0.5">Đứng trước động từ</div>
                            </th>
                            <th class="py-3.5 px-4 w-[19%] border-r border-slate-200/80">
                                <div>Đại từ Tân ngữ (O)</div>
                                <div class="text-[11px] font-medium text-violet-600 mt-0.5">Đứng sau V / giới từ</div>
                            </th>
                            <th class="py-3.5 px-4 w-[22%] border-r border-slate-200/80">Nghĩa tiếng Việt</th>
                            <th class="py-3.5 px-4 w-[40%]">Ví dụ (Bấm nghe)</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-200/80 text-sm sm:text-[15px]">
                        ${rowsToRender.map((row, rIdx) => {
                            const exItems = splitExamples(row.example);
                            const rowBg = rIdx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white';
                            return `
                                <tr class="${rowBg} hover:bg-brand-50/20 transition-colors">
                                    <td class="py-3.5 px-4 align-middle border-r border-slate-200/70">
                                        <span class="inline-flex items-center justify-center min-w-[3.25rem] px-3 py-1 rounded-xl bg-brand-50 border border-brand-200 text-brand-700 font-extrabold text-sm sm:text-base">
                                            ${highlightQuery ? highlightTextHtml(row.subject, highlightQuery) : escapeHtml(row.subject)}
                                        </span>
                                    </td>
                                    <td class="py-3.5 px-4 align-middle border-r border-slate-200/70">
                                        <span class="inline-flex items-center justify-center min-w-[3.25rem] px-3 py-1 rounded-xl bg-violet-50 border border-violet-200/80 text-violet-700 font-extrabold text-sm sm:text-base">
                                            ${highlightQuery ? highlightTextHtml(row.object, highlightQuery) : escapeHtml(row.object)}
                                        </span>
                                    </td>
                                    <td class="py-3.5 px-4 align-middle font-semibold text-slate-700 border-r border-slate-200/70">
                                        ${highlightQuery ? highlightTextHtml(row.meaning, highlightQuery) : escapeHtml(row.meaning)}
                                    </td>
                                    <td class="py-3.5 px-4 align-middle">
                                        <div class="flex flex-wrap gap-1.5">
                                            ${exItems.map(item => {
                                                const cleanSpeak = item.replace(/\([^)]*\)/g, '').replace(/.*→\s*/, '').trim();
                                                return `
                                                    <button type="button" onclick="speakText('${escapeJs(cleanSpeak || item)}')" title="Bấm để nghe phát âm"
                                                        class="group inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-600 text-brand-700 hover:text-white text-xs sm:text-[13px] font-semibold transition-colors text-left">
                                                        <i class="fa-solid fa-volume-high text-[10px] text-brand-500 group-hover:text-white shrink-0"></i>
                                                        <span>${highlightQuery ? highlightTextHtml(item, highlightQuery) : escapeHtml(item)}</span>
                                                    </button>
                                                `;
                                            }).join('')}
                                        </div>
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    return `
        <div class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table class="w-full min-w-[600px] text-left border-collapse">
                <thead>
                    <tr class="bg-slate-100/80 border-b border-slate-200 text-xs font-extrabold text-slate-700">
                        <th class="py-3.5 px-4 ${(pt.headers && pt.headers.length) ? 'w-[34%]' : 'w-[24%]'} border-r border-slate-200/80">${escapeHtml((pt.headers && pt.headers[0]) || 'Quy tắc')}</th>
                        <th class="py-3.5 px-4 ${(pt.headers && pt.headers.length) ? 'w-[30%]' : 'w-[42%]'} border-r border-slate-200/80">${escapeHtml((pt.headers && pt.headers[1]) || 'Công thức / Dấu hiệu')}</th>
                        <th class="py-3.5 px-4 ${(pt.headers && pt.headers.length) ? 'w-[36%]' : 'w-[34%]'}">${escapeHtml((pt.headers && pt.headers[2]) || 'Ví dụ (Bấm nghe)')}</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-200/80 text-sm sm:text-[15px]">
                    ${rowsToRender.map((row, rIdx) => {
                        const exItems = splitExamples(row.example);
                        const detailLines = String(row.detail || '')
                            .split(/\s*\|\s*|\n/)
                            .map(l => l.trim())
                            .filter(Boolean);
                        const rowBg = rIdx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white';

                        return `
                            <tr class="${rowBg} hover:bg-brand-50/20 transition-colors">
                                <td class="py-4 px-4 font-bold text-slate-900 align-top border-r border-slate-200/70">
                                    ${(row.leftList && row.leftList.length) ? `
                                        <div class="space-y-1.5">
                                            ${row.leftList.map(g => `
                                                <div class="flex flex-wrap items-baseline gap-1.5 leading-snug">
                                                    <span class="font-extrabold text-slate-900">${highlightQuery ? highlightTextHtml(g.word, highlightQuery) : escapeHtml(g.word)}</span>
                                                    ${g.vi ? `<span class="text-xs font-normal text-slate-500">(${highlightQuery ? highlightTextHtml(g.vi, highlightQuery) : escapeHtml(g.vi)})</span>` : ''}
                                                </div>
                                            `).join('')}
                                        </div>
                                    ` : renderRuleLabelCell(row.rule, highlightQuery)}
                                </td>
                                <td class="py-4 px-4 text-slate-700 leading-relaxed ${(row.targetBadge) ? 'align-middle' : 'align-top'} border-r border-slate-200/70">
                                    ${row.targetBadge ? `
                                        <div class="space-y-2">
                                            <div>
                                                <span class="inline-flex items-center px-3.5 py-1.5 rounded-xl bg-brand-50 border border-brand-200 text-brand-700 font-extrabold text-sm">
                                                    ${highlightQuery ? highlightTextHtml(row.targetBadge, highlightQuery) : escapeHtml(row.targetBadge)}
                                                </span>
                                            </div>
                                            <div class="text-xs sm:text-sm text-slate-600 leading-relaxed">
                                                ${detailLines.map(line => `<div>${formatCleanDetailLine(line, highlightQuery)}</div>`).join('')}
                                            </div>
                                        </div>
                                    ` : `
                                        <div class="space-y-1.5">
                                            ${detailLines.map(line => `<div>${formatCleanDetailLine(line, highlightQuery)}</div>`).join('')}
                                        </div>
                                    `}
                                </td>
                                <td class="py-4 px-4 align-top">
                                    <div class="flex flex-wrap gap-1.5">
                                        ${exItems.map(item => {
                                            const cleanSpeak = item.replace(/\([^)]*\)/g, '').replace(/.*→\s*/, '').trim();
                                            return `
                                                <button type="button" onclick="speakText('${escapeJs(cleanSpeak || item)}')" title="Bấm để nghe phát âm"
                                                    class="group inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-600 text-brand-700 hover:text-white text-xs sm:text-[13px] font-semibold transition-colors text-left">
                                                    <i class="fa-solid fa-volume-high text-[10px] text-brand-500 group-hover:text-white shrink-0"></i>
                                                    <span>${highlightQuery ? highlightTextHtml(item, highlightQuery) : escapeHtml(item)}</span>
                                                </button>
                                            `;
                                        }).join('')}
                                    </div>
                                </td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
}

function buildRuleTheoryHtml(rule, highlightQuery = '') {
    // 1. Tóm tắt 3 giây dạng thẻ trực quan
    const formulaHtml = renderFormulaCardsHtml(rule.formula, highlightQuery);

    const tipHtml = rule.tip ? `
        <div class="rounded-2xl bg-amber-50/80 border border-amber-200/80 px-5 py-4 flex items-start gap-3 text-sm text-amber-900">
            <i class="fa-solid fa-lightbulb text-amber-500 mt-0.5 shrink-0 text-base"></i>
            <div><span class="font-extrabold">Mẹo nhớ nhanh: </span>${highlightQuery ? highlightTextHtml(rule.tip, highlightQuery) : escapeHtml(rule.tip)}</div>
        </div>
    ` : '';

    // Nếu Admin đã chỉnh sửa trực tiếp bằng trình soạn thảo WYSIWYG
    if (rule.customHtml) {
        return `
            <div class="space-y-6 animate-fade-in">
                ${formulaHtml}
                <div class="rule-rich-content overflow-x-auto">
                    ${rule.customHtml}
                </div>
                ${tipHtml}
            </div>
        `;
    }

    // 2. Các phần lý thuyết chính (dữ liệu chuẩn mặc định)
    const sectionsHtml = (rule.points || []).map((pt, pIdx) => {
        const bulletsHtml = (pt.bullets && pt.bullets.length) ? `
            <div class="rounded-2xl bg-slate-50/80 border border-slate-200/70 p-4 sm:p-5 space-y-2.5">
                ${pt.bullets.map(b => {
                    const isWarn = b.toUpperCase().includes('LƯU Ý QUAN TRỌNG');
                    if (isWarn) {
                        return `
                            <div class="p-3.5 rounded-xl bg-rose-50/90 border border-rose-200/80 text-sm sm:text-[15px] text-rose-900 leading-relaxed flex items-start gap-2.5">
                                <i class="fa-solid fa-triangle-exclamation text-rose-500 mt-1 shrink-0"></i>
                                <span>${formatCleanDetailLine(b, highlightQuery)}</span>
                            </div>
                        `;
                    }
                    return `
                        <div class="flex items-start gap-2.5 text-sm sm:text-[15px] text-slate-700 leading-relaxed">
                            <i class="fa-solid fa-check text-brand-500 text-xs mt-1.5 shrink-0"></i>
                            <span>${formatCleanDetailLine(b, highlightQuery)}</span>
                        </div>
                    `;
                }).join('')}
            </div>
        ` : '';

        const rowsHtml = renderRuleTableHtml(pt, pt.rows, highlightQuery);

        const examplesHtml = (pt.examples && pt.examples.length) ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                ${pt.examples.map(ex => {
                    const speakVal = ex.speak || ex.text;
                    return `
                        <button type="button" onclick="speakText('${escapeJs(speakVal)}')" title="Bấm để nghe phát âm"
                            class="group flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-slate-50/70 hover:bg-brand-50 border border-slate-200/80 hover:border-brand-300 text-left transition-all">
                            <span class="w-8 h-8 rounded-xl bg-white group-hover:bg-brand-600 border border-slate-200 group-hover:border-brand-600 text-brand-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                                <i class="fa-solid fa-volume-high text-xs"></i>
                            </span>
                            <span class="min-w-0">
                                <span class="block font-extrabold text-slate-900 text-sm sm:text-[15px] leading-snug truncate">${highlightQuery ? highlightTextHtml(ex.text, highlightQuery) : escapeHtml(ex.text)}</span>
                                ${ex.sub ? `<span class="block font-mono text-xs font-semibold text-brand-600 mt-0.5 truncate">${highlightQuery ? highlightTextHtml(ex.sub, highlightQuery) : escapeHtml(ex.sub)}</span>` : ''}
                                ${ex.note ? `<span class="block text-xs text-slate-500 mt-0.5 truncate">${highlightQuery ? highlightTextHtml(ex.note, highlightQuery) : escapeHtml(ex.note)}</span>` : ''}
                            </span>
                        </button>
                    `;
                }).join('')}
            </div>
        ` : '';

        return `
            <div class="space-y-3">
                <h4 class="text-base font-extrabold text-slate-900 flex items-center gap-2.5">
                    <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-brand-600 text-white text-xs font-extrabold shrink-0">${pIdx + 1}</span>
                    <span>${highlightQuery ? highlightTextHtml(pt.heading, highlightQuery) : escapeHtml(pt.heading)}</span>
                </h4>
                ${bulletsHtml}
                ${rowsHtml}
                ${examplesHtml}
            </div>
        `;
    }).join('');

    return `<div class="space-y-6 animate-fade-in">${formulaHtml}${sectionsHtml}</div>`;
}

function buildCheatSheetHtml() {
    const filtered = appRules.filter(r => activeRuleGroupFilter === 'all' || r.group === activeRuleGroupFilter);
    return `
        <div class="space-y-8 animate-fade-in">
            ${getDynamicRuleGroups().map(grp => {
                const items = filtered.filter(r => r.group === grp.id);
                if (!items.length) return '';
                return `
                    <div class="space-y-3.5">
                        <div class="flex items-center gap-2.5">
                            <span class="w-2.5 h-2.5 rounded-full ${grp.dot}"></span>
                            <h3 class="text-base sm:text-lg font-extrabold text-slate-900">${escapeHtml(grp.title)}</h3>
                            <span class="text-xs font-bold text-slate-400">(${items.length} bài)</span>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            ${items.map(r => {
                                const st = getRuleStats(r);
                                const parts = splitFormulaParts(r.formula);
                                return `
                                    <div class="bg-white rounded-3xl border border-slate-200/80 shadow-sm hover:shadow-md hover:border-brand-300 transition-all p-5 flex flex-col justify-between gap-4">
                                        <div class="space-y-3">
                                            <div class="flex items-start justify-between gap-2">
                                                <div>
                                                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${grp.pill}">Bài ${escapeHtml(r.num)}</span>
                                                    <h4 class="text-base sm:text-lg font-extrabold text-slate-900 mt-1.5 leading-snug">${escapeHtml(r.title)}</h4>
                                                </div>
                                                <button type="button" onclick="openRuleLessonFromSearch('${escapeJs(r.id)}', 'theory')" title="Mở bài chi tiết"
                                                    class="w-9 h-9 rounded-xl bg-brand-50 hover:bg-brand-600 text-brand-600 hover:text-white flex items-center justify-center shrink-0 transition-colors">
                                                    <i class="fa-solid fa-arrow-up-right-from-square text-xs"></i>
                                                </button>
                                            </div>

                                            <div class="space-y-1.5">
                                                ${parts.map(p => `
                                                    <div class="text-xs sm:text-sm text-slate-700 bg-slate-50/90 border border-slate-200/70 rounded-xl px-3 py-2 leading-relaxed">
                                                        ${formatCleanDetailLine(p)}
                                                    </div>
                                                `).join('')}
                                            </div>


                                        </div>

                                        <div class="flex items-center gap-2 pt-3 border-t border-slate-100">
                                            <button type="button" onclick="openRuleLessonFromSearch('${escapeJs(r.id)}', 'theory')"
                                                class="flex-1 py-2 px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5">
                                                <i class="fa-solid fa-book-open text-[11px]"></i> Xem chi tiết
                                            </button>
                                            <button type="button" onclick="openRuleLessonFromSearch('${escapeJs(r.id)}', 'quiz')"
                                                class="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-700 hover:text-brand-700 text-xs font-bold transition-all flex items-center justify-center gap-1.5">
                                                <i class="fa-solid fa-pen-to-square text-[11px]"></i> Bài tập (${st.answered > 0 ? `${st.correct}/${st.total}` : st.total})
                                            </button>
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function buildInstantSearchResultsHtml(matchedRules, query) {
    return `
        <div class="space-y-5 animate-fade-in">
            <div class="px-4 py-3 rounded-2xl bg-brand-50/90 border border-brand-200/80 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-brand-900">
                <div class="flex items-center gap-2">
                    <i class="fa-solid fa-magnifying-glass text-brand-600"></i>
                    <span>Tìm thấy <b>${matchedRules.length}</b> quy tắc khớp với "<span class="font-extrabold">${escapeHtml(query)}</span>" — hiển thị đầy đủ nội dung ngay bên dưới:</span>
                </div>
                <button type="button" onclick="clearRulesSearch()" class="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-brand-200 text-brand-700 text-xs font-bold transition-all">
                    <i class="fa-solid fa-xmark mr-1"></i> Xóa tìm kiếm
                </button>
            </div>

            ${matchedRules.map(rule => {
                const grpMeta = getGroupMeta(rule.group);
                const stats = getRuleStats(rule);
                return `
                    <article class="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
                        <div class="px-5 sm:px-7 py-4 sm:py-5 border-b border-slate-100 bg-slate-50/60">
                            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div class="min-w-0">
                                    <div class="flex flex-wrap items-center gap-2 mb-1">
                                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-lg border text-[11px] font-bold uppercase tracking-wider ${grpMeta.pill}">
                                            Bài ${escapeHtml(rule.num)} · ${escapeHtml(grpMeta.short)}
                                        </span>
                                    </div>
                                    <h3 class="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">${highlightTextHtml(rule.title, query)}</h3>
                                </div>
                                <div class="flex items-center gap-2 shrink-0">
                                    <button type="button" onclick="openRuleLessonFromSearch('${escapeJs(rule.id)}', 'theory')"
                                        class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5">
                                        <i class="fa-solid fa-expand text-[11px]"></i> Mở riêng bài này
                                    </button>
                                    <button type="button" onclick="openRuleLessonFromSearch('${escapeJs(rule.id)}', 'quiz')"
                                        class="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-xs transition-all flex items-center gap-1.5">
                                        <i class="fa-solid fa-pen-to-square text-[11px]"></i> Làm ${stats.total} câu
                                    </button>
                                </div>
                            </div>
                            ${rule.summary ? `<p class="text-xs sm:text-sm text-slate-500 mt-2.5 w-full leading-relaxed">${highlightTextHtml(rule.summary, query)}</p>` : ''}
                        </div>
                        <div class="p-5 sm:p-7">
                            ${buildRuleTheoryHtml(rule, query)}
                        </div>
                    </article>
                `;
            }).join('')}
        </div>
    `;
}

function renderSingleQuizCardHtml(rule, item, qIdx, state, showInlineNext = false) {
    const chosen = state.answers[qIdx];
    const hasAnswered = chosen !== undefined;
    const isRight = hasAnswered && chosen === item.answer;
    const totalQ = (rule.quiz || []).length;

    return `
        <div class="p-5 sm:p-6 rounded-2xl bg-slate-50/70 border border-slate-200/90">
            <div class="text-base sm:text-lg font-bold text-slate-900 leading-relaxed mb-4 flex items-start gap-2.5">
                <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-brand-600 text-white text-xs font-extrabold shrink-0 mt-0.5">Câu ${qIdx + 1}</span>
                <span>${escapeHtml(item.q)}</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${item.options.map((opt, optIdx) => {
                    const letter = String.fromCharCode(65 + optIdx);
                    let btnCls = 'w-full text-left px-4 py-3.5 rounded-xl border-2 text-sm sm:text-[15px] font-semibold transition-all flex items-center justify-between gap-3 ';
                    let letterCls = 'bg-slate-100 text-slate-700';
                    let iconHtml = '';

                    if (!hasAnswered) {
                        btnCls += 'bg-white hover:bg-brand-50/70 border-slate-200 hover:border-brand-400 text-slate-800 cursor-pointer';
                    } else if (optIdx === item.answer) {
                        btnCls += 'bg-emerald-50 border-emerald-500 text-emerald-900';
                        letterCls = 'bg-emerald-600 text-white';
                        iconHtml = '<i class="fa-solid fa-circle-check text-emerald-600 text-base shrink-0"></i>';
                    } else if (optIdx === chosen) {
                        btnCls += 'bg-rose-50 border-rose-500 text-rose-900';
                        letterCls = 'bg-rose-600 text-white';
                        iconHtml = '<i class="fa-solid fa-circle-xmark text-rose-600 text-base shrink-0"></i>';
                    } else {
                        btnCls += 'bg-white/60 border-slate-200/60 text-slate-400';
                        letterCls = 'bg-slate-100 text-slate-400';
                    }

                    return `
                        <button type="button" ${hasAnswered ? 'disabled' : ''} onclick="answerRuleQuiz('${escapeJs(rule.id)}', ${qIdx}, ${optIdx})" class="${btnCls}">
                            <span class="flex items-center gap-3 min-w-0">
                                <span class="inline-flex items-center justify-center w-7 h-7 rounded-lg ${letterCls} text-xs font-extrabold shrink-0">${letter}</span>
                                <span class="leading-snug">${escapeHtml(opt)}</span>
                            </span>
                            ${iconHtml}
                        </button>
                    `;
                }).join('')}
            </div>
            ${hasAnswered ? `
                <div class="mt-4 px-4 py-3.5 rounded-xl text-sm leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isRight ? 'bg-emerald-50 text-emerald-900 border border-emerald-200' : 'bg-rose-50 text-rose-900 border border-rose-200'}">
                    <div class="flex items-start gap-2.5">
                        <i class="fa-solid ${isRight ? 'fa-circle-check text-emerald-600' : 'fa-circle-info text-rose-600'} mt-0.5 shrink-0"></i>
                        <span><b>${isRight ? 'Chính xác!' : 'Chưa đúng.'}</b> ${escapeHtml(item.explain || '')}</span>
                    </div>
                    ${showInlineNext && qIdx < totalQ - 1 ? `
                        <button type="button" onclick="jumpRuleQuizQuestion('${escapeJs(rule.id)}', ${qIdx + 1})"
                            class="self-end sm:self-center px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5">
                            <span>Câu tiếp</span>
                            <i class="fa-solid fa-arrow-right text-[10px]"></i>
                        </button>
                    ` : ''}
                </div>
            ` : ''}
        </div>
    `;
}

function buildRuleQuizTabHtml(rule) {
    const quiz = rule.quiz || [];
    if (quiz.length === 0) return '';

    const state = getRuleQuizState(rule.id);
    if (state.currentIdx >= quiz.length) state.currentIdx = 0;

    const stats = getRuleStats(rule);
    const isFinished = stats.answered === quiz.length;
    const pct = quiz.length > 0 ? Math.round((stats.answered / quiz.length) * 100) : 0;

    const modeBtnCls = (isAct) => isAct
        ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-brand-700 shadow-2xs'
        : 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700';

    let bodyContent = '';
    if (ruleQuizViewMode === 'single') {
        const curIdx = state.currentIdx;
        const curItem = quiz[curIdx];
        bodyContent = `
            <div class="flex flex-wrap gap-1.5">
                ${quiz.map((q, idx) => {
                    const ans = state.answers[idx];
                    const isCur = idx === curIdx;
                    let dotCls = 'w-8 h-8 rounded-lg text-xs font-bold border transition-all ';
                    if (isCur) {
                        dotCls += 'bg-brand-600 border-brand-600 text-white shadow-xs';
                    } else if (ans === q.answer) {
                        dotCls += 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100';
                    } else if (ans !== undefined) {
                        dotCls += 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100';
                    } else {
                        dotCls += 'bg-white border-slate-200 text-slate-600 hover:border-brand-300';
                    }
                    return `<button type="button" onclick="jumpRuleQuizQuestion('${escapeJs(rule.id)}', ${idx})" class="${dotCls}">${idx + 1}</button>`;
                }).join('')}
            </div>

            ${renderSingleQuizCardHtml(rule, curItem, curIdx, state, true)}

            <div class="flex items-center justify-between gap-3 pt-1">
                <button type="button" ${curIdx === 0 ? 'disabled' : ''} onclick="jumpRuleQuizQuestion('${escapeJs(rule.id)}', ${curIdx - 1})"
                    class="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-40 border border-slate-200 text-slate-700 text-sm font-semibold transition-all flex items-center gap-2">
                    <i class="fa-solid fa-chevron-left text-xs"></i> Câu trước
                </button>
                <span class="text-xs font-bold text-slate-400">Câu ${curIdx + 1} / ${quiz.length}</span>
                <button type="button" ${curIdx >= quiz.length - 1 ? 'disabled' : ''} onclick="jumpRuleQuizQuestion('${escapeJs(rule.id)}', ${curIdx + 1})"
                    class="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white text-sm font-semibold shadow-xs transition-all flex items-center gap-2">
                    Câu tiếp <i class="fa-solid fa-chevron-right text-xs"></i>
                </button>
            </div>
        `;
    } else {
        bodyContent = `
            <div class="space-y-4">
                ${quiz.map((item, qIdx) => renderSingleQuizCardHtml(rule, item, qIdx, state, false)).join('')}
            </div>
        `;
    }

    return `
        <div class="space-y-5 animate-fade-in">
            <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between text-xs font-bold mb-1.5">
                        <span class="text-slate-600">Tiến độ: <span class="text-brand-600">${stats.answered}/${quiz.length}</span> câu</span>
                        <span class="text-emerald-600">Đúng: ${stats.correct}/${quiz.length}</span>
                    </div>
                    <div class="w-full h-2 bg-slate-200/80 rounded-full overflow-hidden">
                        <div class="h-full bg-gradient-to-r from-brand-500 to-emerald-500 transition-all duration-300" style="width: ${pct}%"></div>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 shrink-0">
                    <div class="inline-flex p-1 rounded-xl bg-slate-200/70">
                        <button type="button" onclick="setRuleQuizViewMode('single')" class="${modeBtnCls(ruleQuizViewMode === 'single')}">Từng câu</button>
                        <button type="button" onclick="setRuleQuizViewMode('all')" class="${modeBtnCls(ruleQuizViewMode === 'all')}">Tất cả</button>
                    </div>
                    ${stats.answered > 0 ? `
                        <button type="button" onclick="resetRuleQuiz('${escapeJs(rule.id)}')"
                            class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5">
                            <i class="fa-solid fa-rotate-right"></i> Làm lại
                        </button>
                    ` : ''}
                </div>
            </div>

            ${bodyContent}

            ${isFinished ? `
                <div class="p-4 sm:p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-sm font-semibold ${stats.correct === quiz.length ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}">
                    <span>
                        <i class="fa-solid ${stats.correct === quiz.length ? 'fa-trophy text-emerald-600' : 'fa-star-half-stroke text-amber-600'} mr-2"></i>
                        ${stats.correct === quiz.length
                            ? `Xuất sắc! Bạn trả lời đúng cả ${stats.correct}/${quiz.length} câu!`
                            : `Hoàn thành! Bạn trả lời đúng ${stats.correct}/${quiz.length} câu.`}
                    </span>
                    <button type="button" onclick="resetRuleQuiz('${escapeJs(rule.id)}')" class="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-bold transition-all">
                        <i class="fa-solid fa-rotate-right mr-1.5"></i> Làm lại bài này
                    </button>
                </div>
            ` : ''}
        </div>
    `;
}

function getFilteredRules(ignoreGroupWhenSearching = false) {
    const rawKw = rulesSearchQuery.trim();
    return appRules.filter(rule => {
        if (!(ignoreGroupWhenSearching && rawKw) && activeRuleGroupFilter !== 'all' && rule.group !== activeRuleGroupFilter) {
            return false;
        }
        if (!rawKw) return true;
        const customPlain = rule.customHtml ? String(rule.customHtml).replace(/<[^>]+>/g, ' ') : '';
        const haystack = [
            rule.num,
            `bai ${rule.num}`,
            rule.title,
            rule.category,
            rule.group,
            rule.shortDesc,
            rule.formula,
            rule.summary,
            rule.tip,
            customPlain,
            ...(rule.points || []).flatMap(p => [
                p.heading,
                ...(p.bullets || []),
                ...(p.rows || []).map(r => `${r.rule || ''} ${r.subject || ''} ${r.object || ''} ${r.meaning || ''} ${r.targetBadge || ''} ${(r.leftList || []).map(x => `${x.word} ${x.vi}`).join(' ')} ${r.detail || ''} ${r.example || ''}`),
                ...(p.examples || []).map(ex => `${ex.text || ''} ${ex.sub || ''} ${ex.note || ''}`)
            ])
        ].join(' ');
        return textMatchesSearch(haystack, rawKw);
    });
}

window.openRuleLesson = function(ruleId) {
    if (!ruleId) return;
    activeRuleId = ruleId;
    rulesDisplayMode = 'lesson';
    activeRuleDetailTab = 'theory';
    renderEnglishRules();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.openRuleLessonFromSearch = function(ruleId, tabName = 'theory') {
    if (!ruleId) return;
    rulesSearchQuery = '';
    activeRuleGroupFilter = 'all';
    activeRuleId = ruleId;
    rulesDisplayMode = 'lesson';
    activeRuleDetailTab = tabName;
    renderEnglishRules();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.setRulesDisplayMode = function(mode) {
    rulesDisplayMode = mode === 'cheatsheet' ? 'cheatsheet' : 'lesson';
    rulesSearchQuery = '';
    renderEnglishRules();
};

window.quickSearchRule = function(kw) {
    rulesSearchQuery = kw || '';
    renderEnglishRules();
    const inp = document.getElementById('rules-search');
    if (inp) inp.focus();
};

window.setRuleGroupFilter = function(grp) {
    activeRuleGroupFilter = grp;
    renderEnglishRules();
};

window.onRulesSearchInput = function(val) {
    rulesSearchQuery = val || '';
    const prevFocus = document.activeElement && document.activeElement.id === 'rules-search';
    const selStart = prevFocus ? document.activeElement.selectionStart : null;
    renderEnglishRules();
    if (prevFocus) {
        const inp = document.getElementById('rules-search');
        if (inp) {
            inp.focus();
            if (typeof selStart === 'number') inp.setSelectionRange(selStart, selStart);
        }
    }
};

window.clearRulesSearch = function() {
    rulesSearchQuery = '';
    activeRuleGroupFilter = 'all';
    renderEnglishRules();
};

window.switchRuleDetailTab = function(tabName) {
    activeRuleDetailTab = tabName;
    renderEnglishRules();
};

window.setRuleQuizViewMode = function(mode) {
    ruleQuizViewMode = mode;
    renderEnglishRules();
};

window.jumpRuleQuizQuestion = function(ruleId, targetIdx) {
    const rule = appRules.find(r => r.id === ruleId);
    if (!rule || !rule.quiz) return;
    const state = getRuleQuizState(ruleId);
    state.currentIdx = Math.max(0, Math.min(targetIdx, rule.quiz.length - 1));
    renderEnglishRules();
};

window.answerRuleQuiz = function(ruleId, qIdx, optIdx) {
    const state = getRuleQuizState(ruleId);
    if (state.answers[qIdx] !== undefined) return;
    state.answers[qIdx] = optIdx;
    const rule = appRules.find(r => r.id === ruleId);
    const qItem = rule?.quiz?.[qIdx];
    if (qItem) {
        playSfx(optIdx === qItem.answer ? 'correct' : 'wrong');
    }
    saveUserRuleQuizState();
    renderEnglishRules();
};

window.resetRuleQuiz = function(ruleId) {
    const state = getRuleQuizState(ruleId);
    state.answers = {};
    state.currentIdx = 0;
    saveUserRuleQuizState();
    renderEnglishRules();
};

window.setRuleCategoryFilter = function(catId) {
    if (catId && catId !== 'all') openRuleLesson(catId);
};

window.renderEnglishRules = function() {
    const root = document.getElementById('rules-root');
    if (!root) return;

    const isAdmin = hasPerm('content');
    const dynGroups = getDynamicRuleGroups();
    const isSearching = rulesSearchQuery.trim().length > 0;
    const matchedRules = getFilteredRules(true);
    const totalAllQuiz = appRules.reduce((sum, r) => sum + (r.quiz || []).length, 0);

    if (matchedRules.length > 0 && !matchedRules.some(r => r.id === activeRuleId)) {
        activeRuleId = matchedRules[0].id;
    }

    const filterChips = [
        { id: 'all', label: `Tất cả (${appRules.length})` },
        ...dynGroups.map(g => ({
            id: g.id,
            label: `${g.short} (${appRules.filter(r => r.group === g.id).length})`
        }))
    ];

    const viewSwitchBtn = (mode, icon, label) => {
        const isAct = !isSearching && rulesDisplayMode === mode;
        return `
            <button type="button" onclick="setRulesDisplayMode('${mode}')"
                class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${isAct ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-slate-900'}">
                <i class="fa-solid ${icon} text-xs"></i>
                <span>${label}</span>
            </button>
        `;
    };

    // Thanh tiêu đề + Chuyển chế độ xem + Ô tra cứu lớn + Từ khóa gợi ý 1 chạm
    const headerHtml = `
        <div class="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6 mb-5 space-y-4">
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <h2 class="text-2xl font-extrabold text-slate-900 flex items-center gap-2.5">
                        <i class="fa-solid fa-book-bookmark text-brand-600"></i>
                        <span>Quy tắc Tiếng Anh</span>
                    </h2>
                    <p class="text-sm text-slate-500 mt-0.5">${appRules.length} quy tắc trọng tâm · ${totalAllQuiz} câu trắc nghiệm — gõ không dấu vẫn tìm ra ngay đầy đủ nội dung.</p>
                </div>
                <div class="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                    ${isAdmin ? `
                        <button type="button" onclick="openRuleEditorModal()" class="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-1.5">
                            <i class="fa-solid fa-plus"></i> Thêm quy tắc mới
                        </button>
                    ` : ''}
                    <div class="inline-flex p-1 rounded-2xl bg-slate-100">
                        ${viewSwitchBtn('lesson', 'fa-book-open', 'Học từng bài')}
                        ${viewSwitchBtn('cheatsheet', 'fa-table-cells-large', `Tra nhanh ${appRules.length} bài`)}
                    </div>
                </div>
            </div>

            <div class="relative">
                <i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-brand-500 text-sm"></i>
                <input id="rules-search" type="text" value="${escapeHtml(rulesSearchQuery)}" oninput="onRulesSearchInput(this.value)"
                    placeholder="Tìm nhanh bất kỳ quy tắc nào (VD: duoi ed, them ing, hien tai don, have has, to be, noi am, trong am...)"
                    class="w-full pl-11 pr-10 py-3 bg-slate-50/70 focus:bg-white rounded-2xl border-2 border-slate-200 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 outline-none text-sm font-medium transition-all">
                ${isSearching ? `
                    <button type="button" onclick="clearRulesSearch()" title="Xóa từ khóa"
                        class="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-200/80 hover:bg-rose-100 text-slate-600 hover:text-rose-600 flex items-center justify-center text-xs transition-colors">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                ` : ''}
            </div>

            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1">Tìm nhanh:</span>
                ${RULE_QUICK_CHIPS.map(chip => {
                    const isSelected = normalizeViSearch(rulesSearchQuery) === normalizeViSearch(chip.query);
                    return `
                        <button type="button" onclick="quickSearchRule('${escapeJs(chip.query)}')"
                            class="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap border transition-all ${isSelected ? 'bg-brand-600 text-white border-brand-600 shadow-2xs' : 'bg-slate-50 hover:bg-brand-50 text-slate-600 hover:text-brand-700 border-slate-200/80 hover:border-brand-200'}">
                            ${escapeHtml(chip.label)}
                        </button>
                    `;
                }).join('')}
            </div>
        </div>
    `;

    // Nếu đang tìm kiếm: hiển thị ngay kết quả đầy đủ có tô sáng vàng!
    if (isSearching) {
        if (matchedRules.length === 0) {
            root.innerHTML = `
                ${headerHtml}
                <div class="bg-white rounded-3xl p-12 border border-slate-200/80 text-center shadow-sm">
                    <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl mx-auto mb-3">
                        <i class="fa-solid fa-magnifying-glass"></i>
                    </div>
                    <p class="text-sm font-semibold text-slate-700">Không tìm thấy quy tắc phù hợp với "${escapeHtml(rulesSearchQuery)}".</p>
                    <p class="text-xs text-slate-400 mt-1">Thử gõ ngắn gọn hơn như: ed, ing, to be, have, nối âm, trọng âm...</p>
                    <button type="button" onclick="clearRulesSearch()" class="mt-4 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold transition-colors">
                        Xem lại tất cả ${appRules.length} quy tắc
                    </button>
                </div>
            `;
            return;
        }

        root.innerHTML = `
            ${headerHtml}
            ${buildInstantSearchResultsHtml(matchedRules, rulesSearchQuery.trim())}
        `;
        return;
    }

    // Nếu đang ở chế độ Bảng Tra Nhanh 11 bài (Cheat Sheet)
    if (rulesDisplayMode === 'cheatsheet') {
        const groupBarHtml = `
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-5">
                ${filterChips.map(c => {
                    const isAct = activeRuleGroupFilter === c.id;
                    return `
                        <button type="button" onclick="setRuleGroupFilter('${c.id}')"
                            class="px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${isAct ? 'bg-slate-900 text-white border-slate-900 shadow-2xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}">
                            ${escapeHtml(c.label)}
                        </button>
                    `;
                }).join('')}
            </div>
        `;
        root.innerHTML = `
            ${headerHtml}
            ${groupBarHtml}
            ${buildCheatSheetHtml()}
        `;
        return;
    }

    // Chế độ Học chi tiết từng bài (Desktop Sidebar + Mobile Pills)
    const mobileNavHtml = `
        <div class="lg:hidden space-y-2.5 mb-5">
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                ${filterChips.map(c => {
                    const isAct = activeRuleGroupFilter === c.id;
                    return `
                        <button type="button" onclick="setRuleGroupFilter('${c.id}')"
                            class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${isAct ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}">
                            ${escapeHtml(c.label)}
                        </button>
                    `;
                }).join('')}
            </div>
            ${matchedRules.length > 0 ? `
                <div class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    ${matchedRules.map(r => {
                        const isAct = r.id === activeRuleId;
                        return `
                            <button type="button" onclick="openRuleLesson('${escapeJs(r.id)}')"
                                class="px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all border flex items-center gap-1.5 ${isAct ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300'}">
                                <span class="font-mono opacity-80">${escapeHtml(r.num)}</span>
                                <span>${escapeHtml(r.category)}</span>
                            </button>
                        `;
                    }).join('')}
                </div>
            ` : ''}
        </div>
    `;

    const sidebarHtml = `
        <aside class="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-20 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-3.5 space-y-4">
            <div class="flex flex-wrap gap-1 p-1 bg-slate-100/80 rounded-xl">
                ${['all', ...dynGroups.map(grp => grp.id)].map(g => {
                    const isAct = activeRuleGroupFilter === g;
                    const lbl = g === 'all' ? 'Tất cả' : g;
                    return `
                        <button type="button" onclick="setRuleGroupFilter('${g}')"
                            class="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${isAct ? 'bg-white text-brand-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'}">
                            ${escapeHtml(lbl)}
                        </button>
                    `;
                }).join('')}
            </div>

            <div class="space-y-4">
                ${dynGroups.map(grp => {
                    const items = matchedRules.filter(r => r.group === grp.id);
                    if (items.length === 0) return '';
                    return `
                        <div>
                            <div class="px-2.5 pb-1.5 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                                <span class="w-2 h-2 rounded-full ${grp.dot}"></span>
                                <span>${escapeHtml(grp.title)}</span>
                            </div>
                            <div class="space-y-1">
                                ${items.map(r => {
                                    const isAct = r.id === activeRuleId;
                                    const st = getRuleStats(r);
                                    const badgeHtml = st.answered > 0
                                        ? `<span class="text-[11px] font-bold px-1.5 py-0.5 rounded-md ${isAct ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'}">${st.correct}/${st.total}</span>`
                                        : `<span class="text-[11px] font-semibold ${isAct ? 'text-blue-100' : 'text-slate-400'}">${st.total}</span>`;

                                    return `
                                        <button type="button" onclick="openRuleLesson('${escapeJs(r.id)}')"
                                            class="w-full text-left px-3 py-2.5 rounded-xl text-sm transition-all flex items-center justify-between gap-2 ${isAct ? 'bg-brand-600 text-white font-bold shadow-md shadow-brand-600/20' : 'text-slate-700 hover:bg-slate-100/80 font-medium'}">
                                            <span class="flex items-center gap-2.5 min-w-0">
                                                <span class="text-[11px] font-mono font-bold ${isAct ? 'text-blue-100' : 'text-slate-400'} shrink-0">${escapeHtml(r.num)}</span>
                                                <span class="truncate">${escapeHtml(r.category)}</span>
                                            </span>
                                            ${badgeHtml}
                                        </button>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </aside>
    `;

    if (matchedRules.length === 0) {
        root.innerHTML = `
            ${headerHtml}
            <div class="bg-white rounded-3xl p-12 border border-slate-200/80 text-center shadow-sm">
                <p class="text-sm font-semibold text-slate-600">Chưa có quy tắc nào trong mục này.</p>
                ${isAdmin ? `<button type="button" onclick="openRuleEditorModal()" class="mt-4 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold"><i class="fa-solid fa-plus mr-1"></i> Thêm quy tắc mới</button>` : ''}
            </div>
        `;
        return;
    }

    const ruleIdx = matchedRules.findIndex(r => r.id === activeRuleId);
    const rule = matchedRules[ruleIdx];
    const prevRule = ruleIdx > 0 ? matchedRules[ruleIdx - 1] : null;
    const nextRule = ruleIdx < matchedRules.length - 1 ? matchedRules[ruleIdx + 1] : null;
    const grpMeta = getGroupMeta(rule.group);
    const stats = getRuleStats(rule);

    const tabBtnCls = (isAct) => isAct
        ? 'flex-1 sm:flex-initial px-4 py-2 rounded-xl text-sm font-bold bg-brand-600 text-white shadow-xs transition-all flex items-center justify-center gap-2'
        : 'flex-1 sm:flex-initial px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-white transition-all flex items-center justify-center gap-2';

    const bodyHtml = activeRuleDetailTab === 'quiz'
        ? buildRuleQuizTabHtml(rule)
        : buildRuleTheoryHtml(rule);

    const mainPaneHtml = `
        <div class="lg:col-span-8 xl:col-span-9 min-w-0">
            <article class="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
                <div class="px-6 sm:px-8 pt-6 sm:pt-7 pb-5 border-b border-slate-100">
                    <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2 mb-2">
                                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-wider ${grpMeta.pill}">
                                    <span>Bài ${escapeHtml(rule.num)} · ${escapeHtml(grpMeta.short)}</span>
                                </span>
                                ${isAdmin ? `
                                    <button type="button" onclick="openRuleEditorModal('${escapeJs(rule.id)}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-[11px] font-bold transition-all">
                                        <i class="fa-solid fa-pen"></i> Sửa bài này
                                    </button>
                                    <button type="button" onclick="confirmDeleteRule('${escapeJs(rule.id)}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold transition-all">
                                        <i class="fa-solid fa-trash"></i> Xóa
                                    </button>
                                ` : ''}
                            </div>
                            <h3 class="text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">${escapeHtml(rule.title)}</h3>
                        </div>

                        <div class="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 shrink-0 w-full sm:w-auto self-start">
                            <button type="button" onclick="switchRuleDetailTab('theory')" class="${tabBtnCls(activeRuleDetailTab === 'theory')}">
                                <i class="fa-solid fa-book-open text-xs"></i>
                                <span>Lý thuyết</span>
                            </button>
                            <button type="button" onclick="switchRuleDetailTab('quiz')" class="${tabBtnCls(activeRuleDetailTab === 'quiz')}">
                                <i class="fa-solid fa-pen-to-square text-xs"></i>
                                <span>Bài tập (${stats.answered > 0 ? `${stats.correct}/${stats.total}` : stats.total})</span>
                            </button>
                        </div>
                    </div>
                    ${rule.summary ? `<p class="text-sm sm:text-[15px] text-slate-500 leading-relaxed mt-3 w-full">${escapeHtml(rule.summary)}</p>` : ''}
                </div>

                <div class="p-6 sm:p-8">
                    ${bodyHtml}

                    <div class="mt-8 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                        ${prevRule ? `
                            <button type="button" onclick="openRuleLesson('${escapeJs(prevRule.id)}')"
                                class="px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold transition-all flex items-center gap-2">
                                <i class="fa-solid fa-arrow-left text-xs"></i>
                                <span class="truncate max-w-[140px] sm:max-w-xs">${escapeHtml(prevRule.num)}. ${escapeHtml(prevRule.category)}</span>
                            </button>
                        ` : '<div></div>'}

                        <div class="flex items-center gap-2.5">
                            ${activeRuleDetailTab === 'theory' && stats.total > 0 ? `
                                <button type="button" onclick="switchRuleDetailTab('quiz')"
                                    class="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-all flex items-center gap-1.5">
                                    <span>Làm ${stats.total} câu bài tập</span>
                                    <i class="fa-solid fa-arrow-right text-[10px]"></i>
                                </button>
                            ` : ''}
                            ${nextRule ? `
                                <button type="button" onclick="openRuleLesson('${escapeJs(nextRule.id)}')"
                                    class="px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold transition-all flex items-center gap-2">
                                    <span class="truncate max-w-[140px] sm:max-w-xs">${escapeHtml(nextRule.num)}. ${escapeHtml(nextRule.category)}</span>
                                    <i class="fa-solid fa-arrow-right text-xs"></i>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                </div>
            </article>
        </div>
    `;

    root.innerHTML = `
        ${headerHtml}
        ${mobileNavHtml}
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            ${sidebarHtml}
            ${mainPaneHtml}
        </div>
    `;
};
// ============================================================
// 10. ADMIN DASHBOARD & GRANULAR PERMISSION MANAGEMENT
// ============================================================
function getAllowedAdminTabs() {
    const tabs = [];
    if (hasPerm('accounts')) tabs.push('users');
    if (hasPerm('moderation')) tabs.push('topics');
    if (isAdminUser()) tabs.push('history');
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
    currentAdminTab = tab;

    const usersPanel = document.getElementById('admin-panel-users');
    const topicsPanel = document.getElementById('admin-panel-topics');
    const historyPanel = document.getElementById('admin-panel-history');
    const usersTab = document.getElementById('admin-tab-users');
    const topicsTab = document.getElementById('admin-tab-topics');
    const historyTab = document.getElementById('admin-tab-history');

    const activeCls = 'px-4 py-2 rounded-xl text-sm font-semibold transition-all bg-brand-600 text-white shadow-sm';
    const inactiveCls = 'px-4 py-2 rounded-xl text-sm font-semibold transition-all bg-white text-slate-600 border border-slate-200 hover:bg-slate-50';

    if (usersPanel) usersPanel.classList.toggle('hidden', tab !== 'users' || !hasPerm('accounts'));
    if (topicsPanel) topicsPanel.classList.toggle('hidden', tab !== 'topics' || !hasPerm('moderation'));
    if (historyPanel) historyPanel.classList.toggle('hidden', tab !== 'history' || !isAdminUser());

    if (usersTab) usersTab.className = (tab === 'users' ? activeCls : inactiveCls) + (hasPerm('accounts') ? '' : ' hidden');
    if (topicsTab) topicsTab.className = (tab === 'topics' ? activeCls : inactiveCls) + (hasPerm('moderation') ? '' : ' hidden');
    if (historyTab) historyTab.className = (tab === 'history' ? activeCls : inactiveCls) + (isAdminUser() ? '' : ' hidden');

    if (tab === 'history' && isAdminUser()) renderAdminHistory();
};

function renderAdminDashboard() {
    const allowedTabs = getAllowedAdminTabs();
    if (allowedTabs.length === 0) {
        navigateTo('my-topics');
        return;
    }

    const isSuperAdmin = isAdminUser();
    const canAccounts = hasPerm('accounts');
    const canModeration = hasPerm('moderation');

    // Tiêu đề & mô tả theo đúng quyền hiện tại
    const titleEl = document.getElementById('admin-page-title');
    const subEl = document.getElementById('admin-page-subtitle');
    if (titleEl && subEl) {
        if (isSuperAdmin) {
            titleEl.innerHTML = '<i class="fa-solid fa-shield-halved text-brand-600"></i> Bảng Điều Khiển Quản Trị (Toàn quyền)';
            subEl.textContent = 'Toàn quyền quản lý tài khoản, phân quyền / cắt chức, kiểm duyệt chủ đề và nội dung hệ thống.';
        } else if (canAccounts && canModeration) {
            titleEl.innerHTML = '<i class="fa-solid fa-shield-halved text-brand-600"></i> Quản lý Tài khoản & Kiểm duyệt';
            subEl.textContent = 'Bạn được cấp quyền xem danh sách tài khoản và kiểm duyệt chủ đề / từ vựng.';
        } else if (canAccounts) {
            titleEl.innerHTML = '<i class="fa-solid fa-user-gear text-brand-600"></i> Quản lý Tài khoản';
            subEl.textContent = 'Bạn được cấp quyền xem danh sách tài khoản trên hệ thống.';
        } else {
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
        kpiGrid.className = `grid grid-cols-1 ${visibleKpis === 1 ? 'sm:grid-cols-1 max-w-sm' : (visibleKpis === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3')} gap-4 mb-6`;
    }

    if (canAccounts) {
        document.getElementById('admin-stat-users').textContent = appUsers.length;
    }
    if (canModeration) {
        const totalWords = appTopics.reduce((sum, t) => sum + ((t.words || []).length), 0);
        document.getElementById('admin-stat-topics').textContent = appTopics.length;
        document.getElementById('admin-stat-words').textContent = totalWords;
    }

    // Đảm bảo đang đứng ở 1 tab hợp lệ với quyền hiện tại
    if (!allowedTabs.includes(currentAdminTab)) {
        currentAdminTab = allowedTabs[0];
    }
    switchAdminTab(currentAdminTab);

    // 1. Render bảng Tài khoản (Chỉ khi có quyền accounts)
    const usersTbody = document.getElementById('admin-users-tbody');
    const readonlyBanner = document.getElementById('admin-users-readonly-banner');
    const thPwd = document.getElementById('admin-th-pwd');
    const thActions = document.getElementById('admin-th-actions');

    if (readonlyBanner) readonlyBanner.classList.toggle('hidden', isSuperAdmin || !canAccounts);
    if (thPwd) thPwd.classList.toggle('hidden', !isSuperAdmin);
    if (thActions) thActions.classList.toggle('hidden', !isSuperAdmin);

    if (canAccounts && usersTbody) {
        usersTbody.innerHTML = appUsers.map(u => {
            const isSelf = currentUser && u.id === currentUser.id;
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
        topicsTbody.innerHTML = appTopics.map(t => `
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
}

window.openPermModal = function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền phân quyền cho tài khoản khác!', 'error');
        return;
    }
    const u = appUsers.find(x => x.id === userId);
    if (!u) return;
    if (currentUser && u.id === currentUser.id) {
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
    const u = appUsers.find(x => x.id === uid);
    if (!u || (currentUser && u.id === currentUser.id)) return;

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
    const u = appUsers.find(x => x.id === userId);
    if (!u || (currentUser && u.id === currentUser.id)) return;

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
    const regularUsers = appUsers.filter(u => u.role !== 'admin');
    filterSelect.innerHTML = `
        <option value="all">Tất cả tài khoản thường (${regularUsers.length})</option>
        ${regularUsers.map(u => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.displayName)} (@${escapeHtml(u.username)})</option>`).join('')}
    `;
    if ([...filterSelect.options].some(o => o.value === currentFilter)) {
        filterSelect.value = currentFilter;
    }

    const selectedUid = filterSelect.value;
    const filtered = appReviewHistory.filter(item => {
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
    if (appReviewHistory.length === 0) {
        showToast('Lịch sử ôn tập hiện đang trống.', 'info');
        return;
    }
    openConfirmModal(
        'Xóa lịch sử ôn tập?',
        'Bạn có chắc chắn muốn xóa toàn bộ nhật ký ôn tập của học viên?',
        async () => {
            const toDelete = [...appReviewHistory];
            appReviewHistory = [];
            safeStorage.set(LS_KEYS.HISTORY, appReviewHistory);
            renderAdminHistory();
            if (useFirebase && db) {
                for (const item of toDelete) {
                    try {
                        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'review_history', item.id));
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
    const u = appUsers.find(x => x.id === userId);
    if (!u || (currentUser && u.id === currentUser.id)) return;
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
    const u = appUsers.find(x => x.id === userId);
    if (!u || (currentUser && u.id === currentUser.id)) return;
    await saveUserDoc({ ...u, locked: !u.locked });
    renderAdminDashboard();
    showToast(u.locked ? `Đã mở khóa tài khoản ${u.displayName}.` : `Đã khóa tài khoản ${u.displayName}.`, 'info');
};

window.adminDeleteUser = function(userId) {
    if (!isAdminUser()) {
        showToast('Chỉ tài khoản Admin mới có quyền xóa tài khoản!', 'error');
        return;
    }
    const u = appUsers.find(x => x.id === userId);
    if (!u || (currentUser && u.id === currentUser.id)) return;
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
    const t = appTopics.find(x => x.id === topicId);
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

async function fetchClientIp() {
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
// 11. SPEECH & UI UTILITIES
// ============================================================
window.speakWord = function(wordObj) {
    if (!wordObj) return;
    duckChillMusic(1800);
    if (wordObj.audio) {
        try {
            if (activeAudioPlayer) {
                activeAudioPlayer.pause();
                activeAudioPlayer = null;
            }
            activeAudioPlayer = new Audio(wordObj.audio);
            activeAudioPlayer.play().catch(() => speakText(wordObj.en));
            return;
        } catch (e) {
            // Fallback to SpeechSynthesis
        }
    }
    speakText(wordObj.en);
};

window.speakWordById = function(wordId) {
    const topic = appTopics.find(t => t.id === currentTopicId);
    const word = (topic?.words || []).find(w => w.id === wordId);
    if (word) speakWord(word);
};

window.speakText = function(text) {
    duckChillMusic(2000);
    if (!('speechSynthesis' in window)) {
        showToast('Trình duyệt không hỗ trợ phát âm tự động.', 'error');
        return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
};

window.closeModal = function(modalId) {
    document.getElementById(modalId).classList.add('hidden');
};

function openConfirmModal(title, message, onConfirm) {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    confirmCallback = onConfirm;
    document.getElementById('confirm-modal').classList.remove('hidden');
}

window.closeConfirmModal = function(confirmed) {
    document.getElementById('confirm-modal').classList.add('hidden');
    if (confirmed && typeof confirmCallback === 'function') {
        confirmCallback();
    }
    confirmCallback = null;
};

window.showToast = function(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const colors = {
        success: 'bg-emerald-600 text-white',
        error: 'bg-rose-600 text-white',
        info: 'bg-slate-800 text-white'
    };
    const icons = {
        success: 'fa-circle-check',
        error: 'fa-circle-exclamation',
        info: 'fa-circle-info'
    };

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto toast-enter flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-lg text-sm font-medium ${colors[type] || colors.info}`;
    toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.info}"></i><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('opacity-0', 'transition-opacity', 'duration-300');
        setTimeout(() => toast.remove(), 300);
    }, 3200);
};

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeJs(str) {
    return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}


// ============================================================
// 12. DARK / LIGHT MODE & AUTO-PLAY CHILL FOCUS MUSIC ENGINE
// ============================================================
function applyThemeUI(isDark) {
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

function initTheme() {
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

function loadMusicPrefs() {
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

function saveMusicPrefs() {
    safeStorage.set(LS_KEYS.MUSIC, {
        enabled: chillMusic.enabled,
        volume: chillMusic.volume,
        track: chillMusic.track
    });
}

function ensureAudioContext() {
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

function createNoiseBuffer(ctx, durationSec = 4, type = 'pink') {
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

function playWarmNote(freq, startTime, duration, peakGain = 0.10, wave = 'triangle') {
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

function playSoftPadChord(freqs, startTime, duration, peakGain = 0.042) {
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

function stopAmbientLayers() {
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

function removeAutoStartGestureListener() {
    if (chillMusic.gestureHandler) {
        document.removeEventListener('pointerdown', chillMusic.gestureHandler, true);
        document.removeEventListener('touchstart', chillMusic.gestureHandler, true);
        document.removeEventListener('click', chillMusic.gestureHandler, true);
        document.removeEventListener('keydown', chillMusic.gestureHandler, true);
        chillMusic.gestureHandler = null;
    }
    chillMusic.awaitingGesture = false;
}

function startAmbientNoiseLayer(mode) {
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

function startTrackLoop() {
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

function beginPlaybackNow(fromGesture = false) {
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

function armAutoStartOnFirstGesture() {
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

function autoStartChillMusicIfEnabled() {
    if (!chillMusic.enabled || chillMusic.isPlaying) {
        updateMusicUI();
        return;
    }
    beginPlaybackNow(false);
}

function stopChillMusicRuntime() {
    removeAutoStartGestureListener();
    chillMusic.isPlaying = false;
    stopAmbientLayers();
    if (chillMusic.masterGain && chillMusic.ctx) {
        chillMusic.masterGain.gain.setTargetAtTime(0.0001, chillMusic.ctx.currentTime, 0.08);
    }
    updateMusicUI();
}

function duckChillMusic(durationMs = 1800) {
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

function updateMusicUI() {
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


// ============================================================
// 13. SOUND EFFECTS (SFX), 5-4-3-2-1 COUNTDOWN INTRO, TIMER & REDESIGNED LEADERBOARD
// ============================================================
const sfxEngine = {
    ctx: null,
    enabled: true
};

function loadSfxPrefs() {
    const saved = safeStorage.get(LS_KEYS.SFX);
    if (typeof saved === 'boolean') {
        sfxEngine.enabled = saved;
    }
    updateSfxUI();
}

function getSfxContext() {
    if (!sfxEngine.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        sfxEngine.ctx = new AudioCtx();
    }
    if (sfxEngine.ctx.state === 'suspended') {
        sfxEngine.ctx.resume().catch(() => {});
    }
    return sfxEngine.ctx;
}

function playTone(ctx, freq, startOffset, duration, type = 'sine', peakGain = 0.18, endFreq = null) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
}

window.playSfx = function(type, variant = null) {
    if (!sfxEngine.enabled) return;
    const ctx = getSfxContext();
    if (!ctx) return;

    try {
        if (type === 'correct') {
            // Tiếng chuông sáng vui tai (C6 -> E6 -> G6)
            playTone(ctx, 1046.5, 0, 0.14, 'triangle', 0.20);
            playTone(ctx, 1318.5, 0.07, 0.18, 'sine', 0.22);
            playTone(ctx, 1568.0, 0.13, 0.26, 'sine', 0.16);
        } else if (type === 'wrong') {
            // Tiếng trầm 2 nhịp báo sai dịu tai
            playTone(ctx, 250, 0, 0.14, 'sawtooth', 0.11, 210);
            playTone(ctx, 195, 0.12, 0.22, 'sawtooth', 0.11, 155);
        } else if (type === 'tick') {
            // Nhịp đếm ngược 5 -> 4 -> 3 -> 2 -> 1 (tông cao dần tạo hứng khởi)
            const freqMap = { 5: 440, 4: 493.88, 3: 554.37, 2: 659.25, 1: 783.99 };
            const freq = freqMap[variant] || 523.25;
            playTone(ctx, freq, 0, 0.18, 'triangle', 0.22);
            playTone(ctx, freq * 2, 0.01, 0.10, 'sine', 0.07);
        } else if (type === 'go') {
            // Hợp âm rực rỡ lúc "BẮT ĐẦU!"
            if (typeof duckChillMusic === 'function') duckChillMusic(900);
            playTone(ctx, 523.25, 0, 0.35, 'triangle', 0.20);
            playTone(ctx, 659.25, 0.04, 0.35, 'triangle', 0.18);
            playTone(ctx, 783.99, 0.08, 0.38, 'sine', 0.20);
            playTone(ctx, 1046.5, 0.12, 0.50, 'sine', 0.25);
        } else if (type === 'victory') {
            if (typeof duckChillMusic === 'function') duckChillMusic(1500);
            if (variant === 'high') {
                playTone(ctx, 523.25, 0.00, 0.16, 'triangle', 0.20);
                playTone(ctx, 659.25, 0.11, 0.16, 'triangle', 0.20);
                playTone(ctx, 783.99, 0.22, 0.18, 'triangle', 0.22);
                playTone(ctx, 1046.5, 0.34, 0.55, 'sine', 0.25);
                playTone(ctx, 783.99, 0.34, 0.52, 'triangle', 0.14);
            } else {
                playTone(ctx, 523.25, 0.00, 0.18, 'sine', 0.18);
                playTone(ctx, 659.25, 0.13, 0.20, 'sine', 0.18);
                playTone(ctx, 783.99, 0.26, 0.34, 'sine', 0.20);
            }
        }
    } catch (err) {
        // Ignore audio errors
    }
};

window.toggleSfxEnabled = function() {
    sfxEngine.enabled = !sfxEngine.enabled;
    safeStorage.set(LS_KEYS.SFX, sfxEngine.enabled);
    updateSfxUI();
    if (sfxEngine.enabled) {
        playSfx('correct');
        showToast('Đã bật âm thanh hiệu ứng ôn tập!', 'success');
    } else {
        showToast('Đã tắt âm thanh hiệu ứng.', 'info');
    }
};

function updateSfxUI() {
    const isOn = sfxEngine.enabled;
    document.querySelectorAll('.sfx-toggle-icon').forEach(ic => {
        ic.classList.toggle('fa-volume-high', isOn);
        ic.classList.toggle('fa-volume-xmark', !isOn);
        ic.classList.toggle('text-rose-500', !isOn);
    });
    document.querySelectorAll('.sfx-toggle-label').forEach(lbl => {
        lbl.textContent = isOn ? 'Âm thanh' : 'Đã tắt';
    });
    const profBtn = document.getElementById('profile-sfx-switch');
    if (profBtn) {
        profBtn.textContent = isOn ? 'Đang bật · Tắt' : 'Đang tắt · Bật';
        profBtn.className = isOn
            ? 'px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all'
            : 'px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition-all';
    }
}

// ---------------- COUNTDOWN INTRO (5 - 4 - 3 - 2 - 1 - BẮT ĐẦU!) ----------------
let reviewIntroTimers = [];
let reviewIntroOnComplete = null;

function cancelReviewIntro() {
    reviewIntroTimers.forEach(id => clearTimeout(id));
    reviewIntroTimers = [];
    reviewIntroOnComplete = null;
    const overlay = document.getElementById('review-intro-overlay');
    if (overlay) overlay.classList.add('hidden');
}

window.skipReviewIntro = function() {
    const cb = reviewIntroOnComplete;
    cancelReviewIntro();
    if (typeof cb === 'function') cb();
};

function runReviewCountdownIntro({ modeLabel = 'Ôn tập từ vựng', topicTitle = '', onComplete }) {
    cancelReviewIntro();
    const overlay = document.getElementById('review-intro-overlay');
    const badgeEl = document.getElementById('ri-mode-badge');
    const topicEl = document.getElementById('ri-topic-name');
    const numEl = document.getElementById('ri-number');
    const circleEl = document.getElementById('ri-circle');
    const subEl = document.getElementById('ri-subtext');
    const dots = overlay ? Array.from(overlay.querySelectorAll('.ri-dot')) : [];

    if (!overlay || !numEl) {
        if (typeof onComplete === 'function') onComplete();
        return;
    }

    reviewIntroOnComplete = onComplete;
    if (badgeEl) badgeEl.textContent = modeLabel;
    if (topicEl) topicEl.textContent = topicTitle;
    overlay.classList.remove('hidden');

    if (typeof duckChillMusic === 'function') duckChillMusic(5000);

    const steps = [
        { text: '5',        dotIdx: 0, sub: 'Hít thở sâu, sẵn sàng nào...',       delay: 0,    sfx: ['tick', 5], circleCls: 'from-sky-500 via-blue-600 to-indigo-600',    textCls: 'text-6xl sm:text-7xl' },
        { text: '4',        dotIdx: 1, sub: 'Nhìn kỹ màn hình nhé...',            delay: 800,  sfx: ['tick', 4], circleCls: 'from-blue-500 via-indigo-600 to-violet-600', textCls: 'text-6xl sm:text-7xl' },
        { text: '3',        dotIdx: 2, sub: 'Sẵn sàng chưa nào...',               delay: 1600, sfx: ['tick', 3], circleCls: 'from-violet-500 via-purple-600 to-fuchsia-600', textCls: 'text-6xl sm:text-7xl' },
        { text: '2',        dotIdx: 3, sub: 'Tập trung tối đa...',                delay: 2400, sfx: ['tick', 2], circleCls: 'from-amber-500 via-orange-500 to-rose-500',  textCls: 'text-6xl sm:text-7xl' },
        { text: '1',        dotIdx: 4, sub: 'Chuẩn bị xuất phát!',                delay: 3200, sfx: ['tick', 1], circleCls: 'from-rose-500 via-red-500 to-orange-500',    textCls: 'text-6xl sm:text-7xl' },
        { text: 'BẮT ĐẦU!', dotIdx: 5, sub: 'Cố lên — lập kỷ lục Bảng xếp hạng!', delay: 4000, sfx: ['go', null], circleCls: 'from-emerald-500 via-teal-500 to-brand-600', textCls: 'text-2xl sm:text-3xl tracking-wide' }
    ];

    steps.forEach(step => {
        const tid = setTimeout(() => {
            numEl.classList.remove('ri-pop');
            void numEl.offsetWidth;
            numEl.textContent = step.text;
            numEl.className = `${step.textCls} font-black text-white ri-pop`;
            if (circleEl) {
                circleEl.className = `relative w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-gradient-to-br ${step.circleCls} shadow-2xl shadow-brand-500/40 border-4 border-white/25 flex items-center justify-center transition-all duration-300`;
            }
            if (subEl) subEl.textContent = step.sub;
            dots.forEach((d, idx) => {
                d.classList.toggle('is-done', idx < step.dotIdx);
                d.classList.toggle('is-now', idx === step.dotIdx);
            });
            playSfx(step.sfx[0], step.sfx[1]);
        }, step.delay);
        reviewIntroTimers.push(tid);
    });

    const finishTid = setTimeout(() => {
        const cb = reviewIntroOnComplete;
        cancelReviewIntro();
        if (typeof cb === 'function') cb();
    }, 4750);
    reviewIntroTimers.push(finishTid);
}

// ---------------- LIVE REVIEW STOPWATCH ----------------
const reviewTimer = {
    startedAt: 0,
    intervalId: null,
    elId: null
};

function formatTimerClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
}

function formatDurationShort(sec) {
    if (!sec || sec <= 0) return '—';
    if (sec < 60) return `${sec.toFixed(1)}s`;
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}p ${String(s).padStart(2, '0')}s`;
}

function resetReviewTimerUI(elId) {
    stopReviewTimer();
    const el = document.getElementById(elId);
    if (el) el.textContent = '00:00';
}

function startReviewTimer(elId) {
    stopReviewTimer();
    reviewTimer.startedAt = performance.now();
    reviewTimer.elId = elId;
    const el = document.getElementById(elId);
    if (el) el.textContent = '00:00';
    reviewTimer.intervalId = setInterval(() => {
        const elapsed = (performance.now() - reviewTimer.startedAt) / 1000;
        const target = document.getElementById(reviewTimer.elId);
        if (target) target.textContent = formatTimerClock(elapsed);
    }, 250);
}

function stopReviewTimer() {
    let elapsed = 0;
    if (reviewTimer.startedAt > 0) {
        elapsed = Math.max(0.1, Math.round(((performance.now() - reviewTimer.startedAt) / 1000) * 10) / 10);
    }
    if (reviewTimer.intervalId) {
        clearInterval(reviewTimer.intervalId);
        reviewTimer.intervalId = null;
    }
    reviewTimer.startedAt = 0;
    return elapsed;
}

// ---------------- REDESIGNED LEADERBOARD ENGINE (PODIUM + YOUR RANK + FILTERS) ----------------
let lbModalState = {
    scope: 'topic',    // 'topic' | 'global'
    topicId: null,
    modeFilter: 'all', // 'all' | 'matching' | 'fill' | 'fill-meaning'
    period: 'all'      // 'all' | 'week' | 'today'
};

function inferReviewModeKey(modeStr) {
    const s = String(modeStr || '').toLowerCase();
    if (s.includes('chọn nghĩa') || s.includes('matching')) return 'matching';
    if (s.includes('điền nghĩa') || s.includes('fill-meaning')) return 'fill-meaning';
    if (s.includes('điền từ') || s.includes('fill')) return 'fill';
    if (s.includes('luyện gõ') || s.includes('typing')) return 'typing';
    if (s.includes('flashcard')) return 'flashcard';
    return 'other';
}

function getReviewModeShortLabel(modeKey, rawMode = '') {
    if (modeKey === 'matching') return 'Chọn nghĩa';
    if (modeKey === 'fill') return 'Điền từ';
    if (modeKey === 'fill-meaning') return 'Điền nghĩa';
    if (modeKey === 'typing') return 'Luyện gõ';
    return rawMode || 'Ôn tập';
}

function getReviewModeBadgeStyle(modeKey) {
    if (modeKey === 'matching') return 'bg-violet-50 text-violet-700 border-violet-200/80';
    if (modeKey === 'fill') return 'bg-amber-50 text-amber-700 border-amber-200/80';
    if (modeKey === 'fill-meaning') return 'bg-brand-50 text-brand-700 border-brand-200/80';
    if (modeKey === 'typing') return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
    return 'bg-slate-100 text-slate-600 border-slate-200';
}

function matchesPeriodFilter(isoDateStr, period = 'all') {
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

function getNormalizedHistoryRecord(item) {
    const modeKey = item.modeKey || inferReviewModeKey(item.mode);
    const total = Number(item.total) || 0;
    const score = Number(item.score) || 0;
    const accuracy = typeof item.accuracy === 'number' ? item.accuracy : (total > 0 ? Math.round((score / total) * 100) : 0);
    const durationSec = typeof item.durationSec === 'number' ? item.durationSec : 0;
    const points = typeof item.points === 'number' ? item.points : computeReviewPoints(score, total, durationSec);
    return { ...item, modeKey, score, total, accuracy, durationSec, points };
}

function isBetterLeaderboardEntry(a, b) {
    if (a.points !== b.points) return a.points > b.points;
    if (a.accuracy !== b.accuracy) return a.accuracy > b.accuracy;
    const da = a.durationSec > 0 ? a.durationSec : 999999;
    const db = b.durationSec > 0 ? b.durationSec : 999999;
    return da < db;
}

function computeTopicLeaderboard(topicId, modeFilter = 'all', period = 'all') {
    const eligible = appReviewHistory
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
        const db = b.durationSec > 0 ? b.durationSec : 999999;
        if (da !== db) return da - db;
        return new Date(a.completedAt || 0) - new Date(b.completedAt || 0);
    });
}

function computeGlobalLeaderboard(modeFilter = 'all', period = 'all') {
    const eligible = appReviewHistory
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

function renderLbUserAvatar(userId, fallbackName, sizeCls = 'w-9 h-9 text-xs', ringCls = '') {
    const u = appUsers.find(x => x.id === userId);
    const name = u?.displayName || fallbackName || 'Học viên';
    const initial = name.charAt(0).toUpperCase();
    if (u?.avatarUrl && (u.avatarUrl.startsWith('data:image/') || u.avatarUrl.startsWith('https://'))) {
        return `<img src="${escapeHtml(u.avatarUrl)}" alt="Avatar" class="${sizeCls} rounded-full object-cover shrink-0 ${ringCls}">`;
    }
    return `<div class="${sizeCls} rounded-full bg-gradient-to-br from-brand-500 to-indigo-600 text-white font-extrabold flex items-center justify-center shrink-0 ${ringCls}">${escapeHtml(initial)}</div>`;
}

function renderRankBadgeHtml(rank) {
    if (rank === 1) return `<span class="w-8 h-8 rounded-xl border lb-rank-1 font-black text-xs inline-flex items-center justify-center shrink-0 shadow-xs" title="Hạng 1"><i class="fa-solid fa-crown text-xs"></i></span>`;
    if (rank === 2) return `<span class="w-8 h-8 rounded-xl border lb-rank-2 font-black text-xs inline-flex items-center justify-center shrink-0">2</span>`;
    if (rank === 3) return `<span class="w-8 h-8 rounded-xl border lb-rank-3 font-black text-xs inline-flex items-center justify-center shrink-0">3</span>`;
    return `<span class="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 font-bold text-xs inline-flex items-center justify-center shrink-0">#${rank}</span>`;
}

function getAccBarColor(acc) {
    if (acc >= 85) return 'bg-emerald-500';
    if (acc >= 60) return 'bg-amber-500';
    return 'bg-rose-500';
}

function renderLeaderboardRowsHtml(ranked, isGlobal = false, limit = 15, compact = false) {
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
    const myRankIdx = currentUser ? ranked.findIndex(r => r.userId === currentUser.id) : -1;

    // 1. Thẻ vị trí hiện tại của chính bạn (Your Rank Card)
    let myCardHtml = '';
    if (currentUser && myRankIdx >= 0) {
        const me = ranked[myRankIdx];
        const myRank = myRankIdx + 1;
        let gapMsg = '';
        if (myRank === 1) {
            gapMsg = '<span class="text-amber-600 font-bold"><i class="fa-solid fa-crown mr-1"></i>Bạn đang giữ ngôi Top 1!</span>';
        } else {
            const above = ranked[myRankIdx - 1];
            const aboveUser = appUsers.find(x => x.id === above.userId);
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
                    const u = appUsers.find(x => x.id === row.userId);
                    const name = u?.displayName || row.displayName || row.username || 'Học viên';
                    const isMe = currentUser && row.userId === currentUser.id;
                    return `
                        <div class="lb-podium-card lb-podium-${s.rank} overflow-hidden flex flex-col items-center text-center">
                            <div class="px-2.5 pt-3.5 pb-2.5 w-full flex flex-col items-center">
                                ${s.rank === 1 ? '<div class="text-amber-500 text-base mb-1 animate-bounce"><i class="fa-solid fa-crown"></i></div>' : '<div class="h-3"></div>'}
                                <div class="relative mb-2">
                                    ${renderLbUserAvatar(row.userId, name, s.avSize, s.ring)}
                                    <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center border border-white shadow-xs lb-podium-pedestal-${s.rank}">${s.rank}</span>
                                </div>
                                <button type="button" onclick="closeModal('leaderboard-modal'); openAuthorProfile('${escapeJs(row.userId)}', '${escapeJs(name)}')" class="text-xs sm:text-sm font-extrabold text-slate-900 hover:text-brand-600 hover:underline truncate max-w-full">
                                    ${escapeHtml(name)}
                                </button>
                                ${isMe ? '<span class="mt-0.5 px-1.5 py-0.2 rounded bg-brand-600 text-white text-[9px] font-bold">Bạn</span>' : ''}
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
        const isMe = currentUser && row.userId === currentUser.id;
        const u = appUsers.find(x => x.id === row.userId);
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
                <div class="text-right shrink-0">
                    <div class="px-2.5 py-1 rounded-xl ${rank === 1 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-800'} text-xs sm:text-sm font-black font-mono">
                        ${row.points.toLocaleString('vi-VN')} đ
                    </div>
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

function renderInlineTopicLeaderboard(containerId, topicId, modeKey = 'all', latestEntry = null) {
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
        ${renderLeaderboardRowsHtml(ranked, false, 5, false)}
    `;
}

window.openFillLeaderboard = function() {
    const mk = fwState.mode === 'en-to-vi' ? 'fill-meaning' : 'fill';
    openLeaderboardModal('topic', currentTopicId, mk);
};

window.openLeaderboardModal = function(scope = 'global', topicId = null, modeFilter = 'all') {
    const resolvedTopicId = topicId || currentTopicId || null;
    lbModalState = {
        scope: (scope === 'topic' && resolvedTopicId) ? 'topic' : 'global',
        topicId: resolvedTopicId,
        modeFilter: modeFilter || 'all',
        period: lbModalState.period || 'all'
    };
    const modal = document.getElementById('leaderboard-modal');
    if (modal) modal.classList.remove('hidden');
    renderLeaderboardModalBody();
};

window.switchLeaderboardScope = function(scope) {
    if (scope === 'topic' && !lbModalState.topicId) {
        showToast('Hãy mở một chủ đề trước để xem bảng xếp hạng riêng của chủ đề đó!', 'info');
        return;
    }
    lbModalState.scope = scope;
    renderLeaderboardModalBody();
};

window.setLeaderboardModeFilter = function(modeKey) {
    lbModalState.modeFilter = modeKey || 'all';
    renderLeaderboardModalBody();
};

window.setLeaderboardPeriodFilter = function(period) {
    lbModalState.period = period || 'all';
    renderLeaderboardModalBody();
};

function renderLeaderboardModalBody() {
    const body = document.getElementById('lb-modal-body');
    const titleEl = document.getElementById('lb-modal-title');
    const subEl = document.getElementById('lb-modal-subtitle');
    const totalEl = document.getElementById('lb-total-players');
    const btnTopic = document.getElementById('lb-scope-topic');
    const btnGlobal = document.getElementById('lb-scope-global');
    if (!body) return;

    const hasTopic = Boolean(lbModalState.topicId);
    if (btnTopic) {
        btnTopic.className = (lbModalState.scope === 'topic'
            ? 'px-3.5 py-1.5 rounded-lg transition-all bg-white text-slate-900 shadow-sm'
            : 'px-3.5 py-1.5 rounded-lg transition-all text-blue-100 hover:bg-white/10') + (hasTopic ? '' : ' hidden');
    }
    if (btnGlobal) {
        btnGlobal.className = lbModalState.scope === 'global'
            ? 'px-3.5 py-1.5 rounded-lg transition-all bg-white text-slate-900 shadow-sm'
            : 'px-3.5 py-1.5 rounded-lg transition-all text-blue-100 hover:bg-white/10';
    }

    document.querySelectorAll('.lb-period-btn').forEach(btn => {
        const isAct = btn.getAttribute('data-lbperiod') === lbModalState.period;
        btn.className = isAct
            ? 'lb-period-btn px-2.5 py-1 rounded-lg transition-all bg-amber-400 text-slate-950 font-extrabold shadow-xs'
            : 'lb-period-btn px-2.5 py-1 rounded-lg transition-all text-blue-100 hover:bg-white/10';
    });

    document.querySelectorAll('.lb-mode-btn').forEach(btn => {
        const isAct = btn.getAttribute('data-lbmode') === lbModalState.modeFilter;
        btn.className = isAct
            ? 'lb-mode-btn px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-brand-600 text-white shadow-xs'
            : 'lb-mode-btn px-3 py-1.5 rounded-xl text-xs font-bold transition-all bg-white border border-slate-200 text-slate-600 hover:bg-slate-100';
    });

    let ranked = [];
    if (lbModalState.scope === 'topic' && lbModalState.topicId) {
        const topic = appTopics.find(t => t.id === lbModalState.topicId);
        if (titleEl) titleEl.textContent = `BXH · ${topic ? topic.title : 'Chủ đề'}`;
        if (subEl) subEl.textContent = 'Điểm = 100đ/câu đúng + Thưởng chính xác (100đ) + Thưởng tốc độ (150đ)';
        ranked = computeTopicLeaderboard(lbModalState.topicId, lbModalState.modeFilter, lbModalState.period);
        body.innerHTML = renderLeaderboardRowsHtml(ranked, false, 25, false);
    } else {
        if (titleEl) titleEl.textContent = 'Bảng Xếp Hạng Toàn Hệ Thống';
        if (subEl) subEl.textContent = 'Tổng điểm kỷ lục cao nhất đạt được qua các chủ đề & chế độ ôn tập';
        ranked = computeGlobalLeaderboard(lbModalState.modeFilter, lbModalState.period);
        body.innerHTML = renderLeaderboardRowsHtml(ranked, true, 30, false);
    }

    if (totalEl) totalEl.textContent = `${ranked.length} học viên`;
}

function refreshVisibleLeaderboards() {
    const lbModal = document.getElementById('leaderboard-modal');
    if (lbModal && !lbModal.classList.contains('hidden')) {
        renderLeaderboardModalBody();
    }
    if (currentView === 'matching' && !document.getElementById('mt-summary-box')?.classList.contains('hidden')) {
        renderInlineTopicLeaderboard('mt-leaderboard-box', currentTopicId, 'matching');
    } else if (currentView === 'fill' && !document.getElementById('fw-summary-container')?.classList.contains('hidden')) {
        const mk = fwState.mode === 'en-to-vi' ? 'fill-meaning' : 'fill';
        renderInlineTopicLeaderboard('fw-leaderboard-box', currentTopicId, mk);
    }
}

// Start App (an toàn cho cả trường hợp DOM đã tải xong trước khi ES module chạy)
function bootVocaFlowApp() {
    initTheme();
    loadMusicPrefs();
    loadSfxPrefs();
    autoStartChillMusicIfEnabled();
    initApp();
}

if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', bootVocaFlowApp);
} else {
    bootVocaFlowApp();
}
