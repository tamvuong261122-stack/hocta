import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

export { initializeApp, getAuth, signInAnonymously, signInWithCustomToken };
export { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot };

export const appId = typeof __app_id !== 'undefined' ? __app_id : 'vocaflow-default';

// ============================================================
// 1. SHARED APPLICATION STATE (Dùng chung cho tất cả các module)
// ============================================================
export const state = {
    db: null,
    auth: null,
    fbUser: null,
    useFirebase: false,

    appUsers: [],
    appTopics: [],
    appProgress: {},
    appReviewHistory: [],
    appFeedbacks: [],
    appRuleChats: [],
    appRuleChatMeta: {},
    appRuleChatConfig: null,
    appLockRequests: [],
    appDeletedUsers: [],
    appAuditLogs: [],
    appStudyActivity: {},
    appMasteredWrongWords: {},

    currentUser: null,
    currentView: 'my-topics',
    previousView: 'my-topics',
    currentAdminTab: 'users',
    currentAdminUsersSubtab: 'active',
    currentAdminFbSubtab: 'topic',

    currentAuthorFallbackName: '',
    shareModalTopicId: null,
    confirmCallback: null,
    currentClientIp: null,
    currentSessionToken: null,
    isKickedByNewSession: false,

    fcState: {
        words: [],
        filteredIndices: [],
        currentIndex: 0,
        isFlipped: false,
        direction: 'en-to-vi',
        statuses: {},
        reviewOnly: false
    },
    mtState: {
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
    },
    fwState: {
        queue: [],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        answered: false,
        revealedCount: 0
    },
    dtState: {
        queue: [],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        answered: false,
        showMeaning: false,
        showBlanks: false,
        isFullRun: true,
        topicTitle: '',
        isVirtualNotebook: false
    },
    prState: {
        queue: [],
        sourceAll: [],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        listening: false,
        results: {},
        isFullRun: true,
        topicTitle: '',
        isVirtualNotebook: false
    },
    speechAccent: 'en-US',

    activeRuleId: 'am-tiet',
    activeRuleGroupFilter: 'all',
    activeRuleDetailTab: 'theory',
    ruleQuizViewMode: 'single',
    rulesSearchQuery: '',
    rulesDisplayMode: 'lesson',
    ruleQuizState: {},
    appRules: [],
    editorQuizDraft: [],

    lbModalState: {
        scope: 'topic',
        topicId: null,
        modeFilter: 'all',
        period: 'all'
    }
};

window.currentTopicId = null;
window.currentAuthorId = null;
let activeAudioPlayer = null;

// ============================================================
// ROLE & GRANULAR PERMISSION HELPERS (RBAC)
// 4 quyền tách biệt: accounts (Quản lý tài khoản), moderation (Kiểm duyệt), content (Nội dung), cskh (CSKH)
// Chỉ Admin mới có toàn quyền & quyền phân quyền / cắt chức cho tài khoản khác.
// Chỉ Admin và CSKH mới xem được khu vực Feedback / Hộp thư Hỗ trợ.
// ============================================================
export const PERM_META = {
    accounts:   { label: 'Quản lý tài khoản',   short: 'QL tài khoản', icon: 'fa-user-gear',  cls: 'bg-blue-50 text-blue-700 border-blue-200/80' },
    moderation: { label: 'Kiểm duyệt',          short: 'Kiểm duyệt',   icon: 'fa-gavel',      cls: 'bg-amber-50 text-amber-700 border-amber-200/80' },
    content:    { label: 'Nội dung',            short: 'Nội dung',     icon: 'fa-book-open',  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
    cskh:       { label: 'Chăm sóc khách hàng', short: 'CSKH',         icon: 'fa-headset',    cls: 'bg-violet-50 text-violet-700 border-violet-200/80' }
};

export function isAdminUser(user = state.currentUser) {
    return Boolean(user && user.role === 'admin');
}

export function getUserPerms(user = state.currentUser) {
    return {
        accounts: Boolean(user?.permissions?.accounts),
        moderation: Boolean(user?.permissions?.moderation),
        content: Boolean(user?.permissions?.content),
        cskh: Boolean(user?.permissions?.cskh)
    };
}

export function hasPerm(permKey, user = state.currentUser) {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return Boolean(user.permissions && user.permissions[permKey] === true);
}

export function hasAnySubPerm(user = state.currentUser) {
    const p = getUserPerms(user);
    return p.accounts || p.moderation || p.content || p.cskh;
}

export function isPrivilegedUser(user = state.currentUser) {
    return Boolean(user && (isAdminUser(user) || hasAnySubPerm(user)));
}

export function canCreateTopics(user = state.currentUser) {
    return Boolean(user && !isPrivilegedUser(user));
}

export function canUseFeedbackBubble(user = state.currentUser) {
    return Boolean(user && !isPrivilegedUser(user));
}

export function canAccessAdminPanel(user = state.currentUser) {
    return isAdminUser(user) || hasPerm('accounts', user) || hasPerm('moderation', user) || hasPerm('cskh', user);
}

export function getDefaultHomeView(user = state.currentUser) {
    if (!user) return 'my-topics';
    if (canAccessAdminPanel(user)) return 'admin';
    if (isPrivilegedUser(user)) return 'rules';
    return 'my-topics';
}

export function getUserRoleSummaryText(user = state.currentUser) {
    if (!user) return 'Học viên';
    if (user.role === 'admin') return 'Quản trị viên';
    const p = getUserPerms(user);
    const active = [];
    if (p.accounts) active.push(PERM_META.accounts.short);
    if (p.moderation) active.push(PERM_META.moderation.short);
    if (p.content) active.push(PERM_META.content.short);
    if (p.cskh) active.push(PERM_META.cskh.short);
    return active.length > 0 ? active.join(' · ') : 'Học viên';
}

export function renderUserPermBadgesHtml(user) {
    if (!user) return '';
    if (user.role === 'admin') {
        return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/80"><i class="fa-solid fa-crown text-[10px]"></i>Admin (Toàn quyền)</span>`;
    }
    const p = getUserPerms(user);
    const pills = [];
    ['accounts', 'moderation', 'content', 'cskh'].forEach(k => {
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

export function syncRoleNavigationAndGuards(notifyRevoked = false) {
    if (!state.currentUser) return;
    const isAdmin = isAdminUser(state.currentUser);
    const canPanel = canAccessAdminPanel(state.currentUser);
    const adminNavDesktop = document.getElementById('nav-admin');
    const adminNavMobile = document.getElementById('mnav-admin');
    const myTopicsNavDesktop = document.getElementById('nav-my-topics');
    const myTopicsNavMobile = document.getElementById('mnav-my-topics');

    if (adminNavDesktop) {
        adminNavDesktop.classList.toggle('hidden', !canPanel);
        let navLbl = 'Quản trị';
        if (!isAdmin) {
            const p = getUserPerms(state.currentUser);
            if (p.accounts && !p.moderation && !p.cskh) navLbl = 'Quản lý TK';
            else if (!p.accounts && p.moderation && !p.cskh) navLbl = 'Kiểm duyệt';
            else if (!p.accounts && !p.moderation && p.cskh) navLbl = 'CSKH';
        }
        adminNavDesktop.innerHTML = `<i class="fa-solid fa-shield-halved"></i> ${navLbl}<span id="nav-admin-badge" class="hidden ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-rose-500 text-white">0</span>`;
    }
    if (adminNavMobile) {
        adminNavMobile.classList.toggle('hidden', !canPanel);
        let mLbl = 'Quản trị';
        if (!isAdmin) {
            const p = getUserPerms(state.currentUser);
            if (p.accounts && !p.moderation && !p.cskh) mLbl = 'Tài khoản';
            else if (!p.accounts && p.moderation && !p.cskh) mLbl = 'Kiểm duyệt';
            else if (!p.accounts && !p.moderation && p.cskh) mLbl = 'CSKH';
        }
        adminNavMobile.innerHTML = `<span class="relative inline-flex"><i class="fa-solid fa-shield-halved text-sm"></i><span id="mnav-admin-badge" class="hidden absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-extrabold bg-rose-500 text-white flex items-center justify-center">0</span></span> ${mLbl}`;
    }
    const allowCreateTopics = canCreateTopics(state.currentUser);
    if (typeof window.updateAdminFeedbackBadge === 'function') window.updateAdminFeedbackBadge();
    if (typeof window.updateNavbarStreakUI === 'function') window.updateNavbarStreakUI();
    if (myTopicsNavDesktop) myTopicsNavDesktop.classList.toggle('hidden', !allowCreateTopics);
    if (myTopicsNavMobile) myTopicsNavMobile.classList.toggle('hidden', !allowCreateTopics);

    // Cắt quyền ngay lập tức nếu đang đứng ở trang không còn quyền truy cập
    if (state.currentView === 'admin' && !canPanel) {
        if (notifyRevoked) showToast('Quyền quản trị của bạn đã bị thu hồi.', 'info');
        window.navigateTo?.(getDefaultHomeView(state.currentUser));
        return;
    }
    if (state.currentView === 'rule-editor' && !hasPerm('content')) {
        if (notifyRevoked) showToast('Bạn không còn quyền chỉnh sửa Nội dung quy tắc.', 'info');
        window.navigateTo?.('rules');
        return;
    }
    if (state.currentView === 'my-topics' && !allowCreateTopics) {
        window.navigateTo?.(getDefaultHomeView(state.currentUser));
        return;
    }
    if (typeof window.updateRuleChatWidgetVisibility === 'function') window.updateRuleChatWidgetVisibility();
}

// Default Seed Accounts
export const SEED_USERS = [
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
        permissions: { accounts: false, moderation: false, content: false, cskh: false },
        locked: false,
        lastIp: 'Chưa ghi nhận',
        createdAt: new Date().toISOString()
    }
];

// Default Seed Public Topics (Thuộc về tài khoản học viên thường)
export const SEED_TOPICS = [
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
export const LS_KEYS = {
    USERS: 'vocaflow_users_v2',
    TOPICS: 'vocaflow_topics_v2',
    PROGRESS: 'vocaflow_progress_v2',
    HISTORY: 'vocaflow_review_history_v2',
    FEEDBACKS: 'vocaflow_feedbacks_v2',
    RULE_CHATS: 'vocaflow_rule_chats_v2',
    RULE_CHAT_META: 'vocaflow_rule_chat_meta_v2',
    RULE_CHAT_CONFIG: 'vocaflow_rule_chat_config_v2',
    LOCK_REQUESTS: 'vocaflow_lock_requests_v1',
    DELETED_USERS: 'vocaflow_deleted_users_v1',
    AUDIT_LOGS: 'vocaflow_audit_logs_v1',
    STUDY_ACTIVITY: 'vocaflow_study_activity_v1',
    MASTERED_WRONG: 'vocaflow_mastered_wrong_v1',
    CHAT_SOUND: 'vocaflow_chat_sound_v2',
    RULE_QUIZ: 'vocaflow_rule_quiz_v2',
    RULES: 'vocaflow_rules_v4',
    THEME: 'vocaflow_theme_v2',
    MUSIC: 'vocaflow_music_prefs_v2',
    SFX: 'vocaflow_sfx_enabled_v2',
    SESSION: 'vocaflow_session_uid_v2'
};

export const safeStorage = {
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

export function syncToLocalStorage() {
    safeStorage.set(LS_KEYS.USERS, state.appUsers);
    safeStorage.set(LS_KEYS.TOPICS, state.appTopics);
    safeStorage.set(LS_KEYS.PROGRESS, state.appProgress);
    safeStorage.set(LS_KEYS.HISTORY, state.appReviewHistory);
    safeStorage.set(LS_KEYS.FEEDBACKS, state.appFeedbacks);
    safeStorage.set(LS_KEYS.RULE_CHATS, state.appRuleChats);
    safeStorage.set(LS_KEYS.RULE_CHAT_META, state.appRuleChatMeta);
    if (state.appRuleChatConfig) safeStorage.set(LS_KEYS.RULE_CHAT_CONFIG, state.appRuleChatConfig);
    safeStorage.set(LS_KEYS.LOCK_REQUESTS, state.appLockRequests);
    safeStorage.set(LS_KEYS.DELETED_USERS, state.appDeletedUsers);
    safeStorage.set(LS_KEYS.AUDIT_LOGS, state.appAuditLogs);
    safeStorage.set(LS_KEYS.STUDY_ACTIVITY, state.appStudyActivity);
    safeStorage.set(LS_KEYS.MASTERED_WRONG, state.appMasteredWrongWords);
}

export function setSaveStatus(saveState = 'saved') {
    const badge = document.getElementById('save-status-badge');
    if (!badge) return;
    if (saveState === 'saving') {
        badge.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-brand-50 border border-brand-200/80 text-brand-700 text-[11px] font-semibold transition-all';
        badge.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-brand-600"></i><span>Đang lưu...</span>';
    } else if (saveState === 'offline') {
        badge.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-700 text-[11px] font-semibold transition-all';
        badge.innerHTML = '<i class="fa-solid fa-hard-drive text-amber-600"></i><span>Đã lưu cục bộ</span>';
    } else {
        badge.className = 'hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[11px] font-semibold transition-all';
        badge.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-600"></i><span>Đã lưu tự động</span>';
    }
}

export function hideLoading() {
    const el = document.getElementById('loading-overlay');
    el.classList.add('opacity-0');
    setTimeout(() => el.classList.add('hidden'), 300);
}



export async function saveUserDoc(userObj) {
    setSaveStatus('saving');
    const idx = state.appUsers.findIndex(u => u.id === userObj.id);
    if (idx >= 0) state.appUsers[idx] = userObj;
    else state.appUsers.push(userObj);
    safeStorage.set(LS_KEYS.USERS, state.appUsers);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'users', userObj.id);
            await setDoc(ref, userObj, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveUserDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function deleteUserDoc(userId) {
    setSaveStatus('saving');
    state.appUsers = state.appUsers.filter(u => u.id !== userId);
    safeStorage.set(LS_KEYS.USERS, state.appUsers);

    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'users', userId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteUserDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function saveDeletedUserDoc(deletedUserObj) {
    setSaveStatus('saving');
    const idx = state.appDeletedUsers.findIndex(u => u.id === deletedUserObj.id);
    if (idx >= 0) state.appDeletedUsers[idx] = deletedUserObj;
    else state.appDeletedUsers.unshift(deletedUserObj);
    state.appDeletedUsers.sort((a, b) => new Date(b.deletedAt || 0) - new Date(a.deletedAt || 0));
    safeStorage.set(LS_KEYS.DELETED_USERS, state.appDeletedUsers);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'deleted_users', deletedUserObj.id);
            await setDoc(ref, deletedUserObj, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveDeletedUserDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function deleteDeletedUserDoc(userId) {
    setSaveStatus('saving');
    state.appDeletedUsers = state.appDeletedUsers.filter(u => u.id !== userId);
    safeStorage.set(LS_KEYS.DELETED_USERS, state.appDeletedUsers);

    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'deleted_users', userId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteDeletedUserDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}
export function getLocalDateKey(dateInput = new Date()) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function getMergedUserActivityMap(userId = state.currentUser?.id) {
    const map = {};
    if (!userId) return map;
    const stored = (state.appStudyActivity && state.appStudyActivity[userId]) || {};
    Object.entries(stored).forEach(([dk, cnt]) => {
        const n = Number(cnt) || 0;
        if (dk && n > 0) map[dk] = (map[dk] || 0) + n;
    });
    // Bổ sung từ lịch sử ôn tập cũ để học viên thấy ngay dữ liệu lịch sử thực tế
    const histCounts = {};
    (state.appReviewHistory || []).forEach(h => {
        if (!h || h.userId !== userId || !h.completedAt) return;
        const dk = getLocalDateKey(h.completedAt);
        if (dk) histCounts[dk] = (histCounts[dk] || 0) + 1;
    });
    Object.entries(histCounts).forEach(([dk, cnt]) => {
        if ((map[dk] || 0) < cnt) map[dk] = cnt;
    });
    return map;
}

export function isPrivilegedHistoryEntry(item) {
    if (!item) return false;
    if (item.userRole === 'admin' || item.userIsPrivileged === true) return true;
    const liveUser = state.appUsers.find(u => u.id === item.userId);
    if (liveUser && isPrivilegedUser(liveUser)) return true;
    return false;
}

export function computeUserStreakStats(userId = state.currentUser?.id) {
    const targetUser = (state.currentUser && state.currentUser.id === userId)
        ? state.currentUser
        : state.appUsers.find(u => u.id === userId);
    if (!userId || (targetUser && isPrivilegedUser(targetUser))) {
        return {
            currentStreak: 0,
            longestStreak: 0,
            totalActiveDays: 0,
            totalActivities: 0,
            todayCount: 0,
            studiedToday: false,
            activeMap: {}
        };
    }
    const activeMap = getMergedUserActivityMap(userId);
    const activeDates = Object.keys(activeMap).filter(k => (activeMap[k] || 0) > 0).sort();
    const todayKey = getLocalDateKey(new Date());
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yesterdayKey = getLocalDateKey(yest);

    const todayCount = activeMap[todayKey] || 0;
    const studiedToday = todayCount > 0;

    // Tính chuỗi hiện tại (nếu hôm nay chưa học nhưng hôm qua có học -> vẫn giữ chuỗi đang chờ học hôm nay)
    let currentStreak = 0;
    let cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
    if (!studiedToday) {
        if ((activeMap[yesterdayKey] || 0) > 0) {
            cursor.setDate(cursor.getDate() - 1);
        } else {
            cursor = null;
        }
    }
    while (cursor) {
        const k = getLocalDateKey(cursor);
        if ((activeMap[k] || 0) > 0) {
            currentStreak++;
            cursor.setDate(cursor.getDate() - 1);
        } else {
            break;
        }
    }

    // Tính kỷ lục chuỗi dài nhất
    let longestStreak = 0;
    let run = 0;
    let prevDate = null;
    activeDates.forEach(dk => {
        const parts = dk.split('-').map(Number);
        const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0);
        if (prevDate) {
            const diffDays = Math.round((dt.getTime() - prevDate.getTime()) / 86400000);
            run = diffDays === 1 ? run + 1 : 1;
        } else {
            run = 1;
        }
        if (run > longestStreak) longestStreak = run;
        prevDate = dt;
    });

    const totalActivities = Object.values(activeMap).reduce((s, n) => s + (Number(n) || 0), 0);

    return {
        currentStreak,
        longestStreak: Math.max(longestStreak, currentStreak),
        totalActiveDays: activeDates.length,
        totalActivities,
        todayCount,
        studiedToday,
        activeMap
    };
}

export async function recordStudyActivity(units = 1) {
    if (!state.currentUser || isPrivilegedUser(state.currentUser)) return;
    const uid = state.currentUser.id;
    const dk = getLocalDateKey(new Date());
    if (!dk) return;

    if (!state.appStudyActivity || typeof state.appStudyActivity !== 'object') {
        state.appStudyActivity = {};
    }
    const prevUserMap = { ...(state.appStudyActivity[uid] || {}) };
    prevUserMap[dk] = (Number(prevUserMap[dk]) || 0) + Math.max(1, Number(units) || 1);
    state.appStudyActivity[uid] = prevUserMap;
    safeStorage.set(LS_KEYS.STUDY_ACTIVITY, state.appStudyActivity);

    if (typeof window.updateNavbarStreakUI === 'function') window.updateNavbarStreakUI();
    if (state.currentView === 'profile' && typeof window.renderProfileStreakHeatmap === 'function') {
        window.renderProfileStreakHeatmap();
    }

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'study_activity', uid);
            await setDoc(ref, {
                userId: uid,
                days: prevUserMap,
                updatedAt: new Date().toISOString()
            }, { merge: true });
        } catch (err) {
            console.warn('recordStudyActivity Firestore error:', err);
        }
    }
}

export async function saveMasteredWrongWords(userId, mapObj) {
    if (!userId) return;
    if (!state.appMasteredWrongWords || typeof state.appMasteredWrongWords !== 'object') {
        state.appMasteredWrongWords = {};
    }
    state.appMasteredWrongWords[userId] = { ...(mapObj || {}) };
    safeStorage.set(LS_KEYS.MASTERED_WRONG, state.appMasteredWrongWords);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'mastered_wrong', userId);
            await setDoc(ref, {
                userId,
                words: state.appMasteredWrongWords[userId],
                updatedAt: new Date().toISOString()
            }, { merge: true });
        } catch (err) {
            console.warn('saveMasteredWrongWords Firestore error:', err);
        }
    }
}

export async function recordAdminAuditLog(actionKey, targetLabel = '', detail = '') {
    if (!state.currentUser) return;
    const entry = {
        id: 'audit_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        actorId: state.currentUser.id,
        actorName: state.currentUser.displayName || state.currentUser.username || 'Nhân sự',
        actorUsername: state.currentUser.username || '',
        actorRole: getUserRoleSummaryText(state.currentUser),
        actorIsAdmin: isAdminUser(state.currentUser),
        actionKey: String(actionKey || 'other'),
        targetLabel: String(targetLabel || '').slice(0, 160),
        detail: String(detail || '').slice(0, 400),
        createdAt: new Date().toISOString()
    };

    if (!Array.isArray(state.appAuditLogs)) state.appAuditLogs = [];
    state.appAuditLogs.unshift(entry);
    if (state.appAuditLogs.length > 400) state.appAuditLogs.length = 400;
    safeStorage.set(LS_KEYS.AUDIT_LOGS, state.appAuditLogs);

    if (state.currentView === 'admin' && state.currentAdminTab === 'audit' && typeof window.renderAdminAuditLogs === 'function') {
        window.renderAdminAuditLogs();
    }

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'audit_logs', entry.id);
            await setDoc(ref, entry);
        } catch (err) {
            console.warn('recordAdminAuditLog Firestore error:', err);
        }
    }
}

export async function clearAllAuditLogsDoc() {
    if (!isAdminUser()) return;
    const toDelete = [...(state.appAuditLogs || [])];
    state.appAuditLogs = [];
    safeStorage.set(LS_KEYS.AUDIT_LOGS, state.appAuditLogs);
    if (state.useFirebase && state.db) {
        for (const item of toDelete) {
            try {
                await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'audit_logs', item.id));
            } catch (e) { /* ignore */ }
        }
    }
}


export async function saveLockRequestDoc(reqObj) {
    setSaveStatus('saving');
    const idx = state.appLockRequests.findIndex(r => r.id === reqObj.id);
    if (idx >= 0) state.appLockRequests[idx] = reqObj;
    else state.appLockRequests.unshift(reqObj);
    state.appLockRequests.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    safeStorage.set(LS_KEYS.LOCK_REQUESTS, state.appLockRequests);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'lock_requests', reqObj.id);
            await setDoc(ref, reqObj, { merge: true });
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveLockRequestDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function deleteLockRequestDoc(reqId) {
    setSaveStatus('saving');
    state.appLockRequests = state.appLockRequests.filter(r => r.id !== reqId);
    safeStorage.set(LS_KEYS.LOCK_REQUESTS, state.appLockRequests);

    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'lock_requests', reqId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteLockRequestDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function saveTopicDoc(topicObj) {
    setSaveStatus('saving');
    const idx = state.appTopics.findIndex(t => t.id === topicObj.id);
    if (idx >= 0) state.appTopics[idx] = topicObj;
    else state.appTopics.unshift(topicObj);
    safeStorage.set(LS_KEYS.TOPICS, state.appTopics);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'topics', topicObj.id);
            await setDoc(ref, topicObj);
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveTopicDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function deleteTopicDoc(topicId) {
    setSaveStatus('saving');
    state.appTopics = state.appTopics.filter(t => t.id !== topicId);
    safeStorage.set(LS_KEYS.TOPICS, state.appTopics);

    if (state.useFirebase && state.db) {
        try {
            await deleteDoc(doc(state.db, 'artifacts', appId, 'public', 'data', 'topics', topicId));
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('deleteTopicDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function saveProgressDoc(topicId, statusesObj) {
    if (!state.currentUser) return;
    const key = `${state.currentUser.id}_${topicId}`;
    state.appProgress[key] = statusesObj;
    safeStorage.set(LS_KEYS.PROGRESS, state.appProgress);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'progress', key);
            await setDoc(ref, {
                userId: state.currentUser.id,
                topicId,
                statuses: statusesObj,
                updatedAt: new Date().toISOString()
            });
        } catch (err) {
            console.warn('saveProgressDoc Firestore error:', err);
        }
    }
}

export function loadUserRuleQuizState() {
    if (!state.currentUser) {
        state.ruleQuizState = {};
        return;
    }
    const allSaved = safeStorage.get(LS_KEYS.RULE_QUIZ) || {};
    state.ruleQuizState = (allSaved[state.currentUser.id] && typeof allSaved[state.currentUser.id] === 'object')
        ? allSaved[state.currentUser.id]
        : {};
}

export async function saveUserRuleQuizState() {
    if (!state.currentUser) return;
    const allSaved = safeStorage.get(LS_KEYS.RULE_QUIZ) || {};
    allSaved[state.currentUser.id] = state.ruleQuizState;
    safeStorage.set(LS_KEYS.RULE_QUIZ, allSaved);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rule_quiz', state.currentUser.id);
            await setDoc(ref, {
                userId: state.currentUser.id,
                state: state.ruleQuizState,
                updatedAt: new Date().toISOString()
            });
        } catch (err) {
            console.warn('saveUserRuleQuizState Firestore error:', err);
        }
    }
}



export function computeReviewPoints(score, total, durationSec = 0) {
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

export async function recordReviewHistory(modeLabel, score, total, wrongWords = [], meta = {}) {
    if (!state.currentUser || !currentTopicId) return null;
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    const acc = total > 0 ? Math.round((score / total) * 100) : 0;
    const durationSec = typeof meta.durationSec === 'number' && meta.durationSec >= 0
        ? Math.round(meta.durationSec * 10) / 10
        : 0;
    const modeKey = meta.modeKey || (typeof window.inferReviewModeKey === 'function' ? window.inferReviewModeKey(modeLabel) : 'other');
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
        userId: state.currentUser.id,
        username: state.currentUser.username,
        displayName: state.currentUser.displayName,
        userRole: state.currentUser.role || 'user',
        userIsPrivileged: isPrivilegedUser(state.currentUser),
        topicId: meta.topicId || currentTopicId,
        topicTitle: meta.topicTitle || (topic ? topic.title : 'Sổ tay từ hay sai'),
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

    state.appReviewHistory.unshift(entry);
    if (state.appReviewHistory.length > 500) state.appReviewHistory.length = 500;
    safeStorage.set(LS_KEYS.HISTORY, state.appReviewHistory);
    if (!isPrivilegedUser(state.currentUser)) recordStudyActivity(Math.max(1, Math.min(5, Math.ceil((score || 1) / 3))));
    if (typeof window.refreshVisibleLeaderboards === 'function') window.refreshVisibleLeaderboards();
    if (state.currentView === 'my-topics' && typeof window.renderWrongWordsNotebook === 'function') window.renderWrongWordsNotebook();

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'review_history', entry.id);
            await setDoc(ref, entry);
        } catch (err) {
            console.warn('recordReviewHistory Firestore error:', err);
        }
    }
    return entry;
}



// ============================================================
// 11. SPEECH & UI UTILITIES (NATURAL ENGLISH VOICE + PITCH-SAFE SLOW AUDIO)
// ============================================================
const savedAccentPref = safeStorage.get('vocaflow_speech_accent_v1');
if (savedAccentPref === 'en-GB' || savedAccentPref === 'en-US') {
    state.speechAccent = savedAccentPref;
}

let cachedSynthVoices = [];
function refreshSynthVoices() {
    if (!('speechSynthesis' in window)) return;
    try {
        const list = window.speechSynthesis.getVoices();
        if (Array.isArray(list) && list.length > 0) cachedSynthVoices = list;
    } catch (e) {}
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    refreshSynthVoices();
    try { window.speechSynthesis.addEventListener?.('voiceschanged', refreshSynthVoices); } catch (e) {}
}

export function pickBestEnglishVoice(lang = state.speechAccent || 'en-US') {
    if (!('speechSynthesis' in window)) return null;
    if (cachedSynthVoices.length === 0) refreshSynthVoices();
    if (cachedSynthVoices.length === 0) return null;

    const targetLang = (lang === 'en-GB') ? 'en-gb' : 'en-us';
    const preferredPatterns = targetLang === 'en-gb'
        ? [/google uk english female/i, /google uk english male/i, /microsoft libby/i, /microsoft sonia/i, /microsoft ryan/i, /daniel/i, /serena/i, /natural/i]
        : [/google us english/i, /microsoft aria/i, /microsoft jenny/i, /microsoft guy/i, /samantha/i, /alex/i, /natural/i, /zira/i];

    const exactPool = cachedSynthVoices.filter(v => (v.lang || '').toLowerCase().replace('_', '-') === targetLang);
    const anyEnPool = cachedSynthVoices.filter(v => (v.lang || '').toLowerCase().startsWith('en'));

    for (const pat of preferredPatterns) {
        const hit = exactPool.find(v => pat.test(v.name || ''));
        if (hit) return hit;
    }
    if (exactPool.length > 0) return exactPool[0];
    for (const pat of preferredPatterns) {
        const hit = anyEnPool.find(v => pat.test(v.name || ''));
        if (hit) return hit;
    }
    return anyEnPool[0] || null;
}

export function setSpeechAccent(lang) {
    const next = (lang === 'en-GB') ? 'en-GB' : 'en-US';
    state.speechAccent = next;
    safeStorage.set('vocaflow_speech_accent_v1', next);
    document.querySelectorAll('.pr-accent-btn').forEach(btn => {
        const isAct = btn.getAttribute('data-accent') === next;
        btn.className = isAct
            ? 'pr-accent-btn px-2.5 py-1 rounded-lg bg-brand-600 text-white text-[11px] font-bold shadow-2xs transition-all'
            : 'pr-accent-btn px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-semibold transition-all';
    });
}
window.setSpeechAccent = setSpeechAccent;

export function stopAllSpeechAudio() {
    try {
        if (activeAudioPlayer) {
            activeAudioPlayer.pause();
            activeAudioPlayer.currentTime = 0;
            activeAudioPlayer = null;
        }
    } catch (e) {}
    try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (e) {}
}

export function speakWord(wordObj, rate = 1.0, langOverride = null) {
    if (!wordObj) return;
    const safeRate = Math.max(0.65, Math.min(1.3, Number(rate) || 1.0));
    const lang = langOverride || state.speechAccent || 'en-US';
    stopAllSpeechAudio();
    if (typeof window.duckChillMusic === 'function') window.duckChillMusic(safeRate < 0.88 ? 2600 : 1800);

    // Nếu chọn giọng Anh-Anh (en-GB) trong khi audio đính kèm là US (hoặc ngược lại) thì vẫn ưu tiên audio gốc ở tốc độ chuẩn, còn khi nghe chậm dùng preservesPitch để không bị méo giọng
    if (wordObj.audio) {
        try {
            activeAudioPlayer = new Audio(wordObj.audio);
            activeAudioPlayer.preservesPitch = true;
            if ('mozPreservesPitch' in activeAudioPlayer) activeAudioPlayer.mozPreservesPitch = true;
            if ('webkitPreservesPitch' in activeAudioPlayer) activeAudioPlayer.webkitPreservesPitch = true;
            activeAudioPlayer.playbackRate = safeRate;
            activeAudioPlayer.play().catch(() => speakText(wordObj.en, safeRate < 0.95 ? safeRate : 0.95, lang));
            return;
        } catch (e) {
            // Fallback to SpeechSynthesis
        }
    }
    speakText(wordObj.en, safeRate < 0.95 ? safeRate : 0.95, lang);
};

export function speakWordById(wordId, rate = 1.0) {
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    const word = (topic?.words || []).find(w => w.id === wordId);
    if (word) speakWord(word, rate);
};

export function speakText(text, rate = 0.95, langOverride = null) {
    const cleanTxt = String(text || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleanTxt) return;
    if (typeof window.duckChillMusic === 'function') window.duckChillMusic(2000);
    if (!('speechSynthesis' in window)) {
        showToast('Trình duyệt không hỗ trợ phát âm tự động.', 'error');
        return;
    }
    const lang = langOverride || state.speechAccent || 'en-US';
    stopAllSpeechAudio();
    const utter = new SpeechSynthesisUtterance(cleanTxt);
    utter.lang = lang;
    const bestVoice = pickBestEnglishVoice(lang);
    if (bestVoice) utter.voice = bestVoice;
    utter.rate = Math.max(0.65, Math.min(1.3, Number(rate) || 0.95));
    utter.pitch = 1.0;
    utter.volume = 1.0;
    window.speechSynthesis.speak(utter);
};

export function closeModal(modalId) {
    document.getElementById(modalId).classList.add('hidden');
};

export function openConfirmModal(title, message, onConfirm) {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    state.confirmCallback = onConfirm;
    document.getElementById('confirm-modal').classList.remove('hidden');
}

export function closeConfirmModal(confirmed) {
    document.getElementById('confirm-modal').classList.add('hidden');
    if (confirmed && typeof state.confirmCallback === 'function') {
        state.confirmCallback();
    }
    state.confirmCallback = null;
};

export function showToast(message, type = 'info') {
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

export function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function escapeJs(str) {
    return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}




// ============================================================
// 13. SOUND EFFECTS (SFX), 5-4-3-2-1 COUNTDOWN INTRO, TIMER & REDESIGNED LEADERBOARD
// ============================================================
const sfxEngine = {
    ctx: null,
    enabled: true
};

export function loadSfxPrefs() {
    const saved = safeStorage.get(LS_KEYS.SFX);
    if (typeof saved === 'boolean') {
        sfxEngine.enabled = saved;
    }
    updateSfxUI();
}

export function getSfxContext() {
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

export function playTone(ctx, freq, startOffset, duration, type = 'sine', peakGain = 0.18, endFreq = null) {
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

export function playSfx(type, variant = null) {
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
            if (typeof window.duckChillMusic === 'function') window.duckChillMusic(900);
            playTone(ctx, 523.25, 0, 0.35, 'triangle', 0.20);
            playTone(ctx, 659.25, 0.04, 0.35, 'triangle', 0.18);
            playTone(ctx, 783.99, 0.08, 0.38, 'sine', 0.20);
            playTone(ctx, 1046.5, 0.12, 0.50, 'sine', 0.25);
        } else if (type === 'victory') {
            if (typeof window.duckChillMusic === 'function') window.duckChillMusic(1500);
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

export function toggleSfxEnabled() {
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

export function updateSfxUI() {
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

export function cancelReviewIntro() {
    reviewIntroTimers.forEach(id => clearTimeout(id));
    reviewIntroTimers = [];
    reviewIntroOnComplete = null;
    const overlay = document.getElementById('review-intro-overlay');
    if (overlay) overlay.classList.add('hidden');
}

export function skipReviewIntro() {
    const cb = reviewIntroOnComplete;
    cancelReviewIntro();
    if (typeof cb === 'function') cb();
};

export function runReviewCountdownIntro({ modeLabel = 'Ôn tập từ vựng', topicTitle = '', onComplete }) {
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

    if (typeof window.duckChillMusic === 'function') window.duckChillMusic(5000);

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

export function formatTimerClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
}

export function formatDurationShort(sec) {
    if (!sec || sec <= 0) return '—';
    if (sec < 60) return `${sec.toFixed(1)}s`;
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}p ${String(s).padStart(2, '0')}s`;
}

export function resetReviewTimerUI(elId) {
    stopReviewTimer();
    const el = document.getElementById(elId);
    if (el) el.textContent = '00:00';
}

export function startReviewTimer(elId) {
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

export function stopReviewTimer() {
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


// Attach exported utilities to window for inline HTML onclick handlers
window.speakWord = speakWord;
window.speakWordById = speakWordById;
window.speakText = speakText;
window.closeModal = closeModal;
window.closeConfirmModal = closeConfirmModal;
window.showToast = showToast;
window.playSfx = playSfx;
window.toggleSfxEnabled = toggleSfxEnabled;
window.skipReviewIntro = skipReviewIntro;
