import {
    state, isAdminUser, hasPerm, getUserRoleSummaryText,
    saveTopicDoc, deleteTopicDoc, saveProgressDoc,
    recordReviewHistory, computeReviewPoints,
    playSfx, updateSfxUI, runReviewCountdownIntro, cancelReviewIntro,
    startReviewTimer, stopReviewTimer, resetReviewTimerUI, formatDurationShort,
    speakWord, speakText, closeModal, openConfirmModal, showToast, escapeHtml, escapeJs
} from './state.js';

// Debounce timers & manual-edit flags for Dictionary API
let newWordDebounceTimer = null;
let editWordDebounceTimer = null;
let isNewViManuallyEdited = false;
let isNewPhoneticManuallyEdited = false;
let isNewPosManuallyEdited = false;

// ============================================================
// 4. MY TOPICS & TOPIC CRUD
// ============================================================
export function renderMyTopics() {
    const grid = document.getElementById('my-topics-grid');
    if (!grid || !state.currentUser) return;

    const keyword = (document.getElementById('my-topics-search')?.value || '').trim().toLowerCase();
    const mine = state.appTopics.filter(t => {
        if (t.ownerId !== state.currentUser.id) return false;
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

export function renderTopicCard(topic, isOwnerView) {
    const wordCount = (topic.words || []).length;
    const progressKey = state.currentUser ? `${state.currentUser.id}_${topic.id}` : '';
    const statuses = (progressKey && state.appProgress[progressKey]) ? state.appProgress[progressKey] : {};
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
    if (!topicId && state.currentUser && state.currentUser.role === 'admin') {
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
        const topic = state.appTopics.find(t => t.id === topicId);
        if (!topic) return;
        if (topic.ownerId !== state.currentUser?.id && !isAdminUser()) {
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
    if (!state.currentUser) return;

    const idVal = document.getElementById('topic-modal-id').value.trim();
    const title = document.getElementById('topic-modal-name').value.trim();
    const description = document.getElementById('topic-modal-desc').value.trim();
    const isPublic = document.getElementById('topic-modal-public').checked;

    if (!title) return;

    if (idVal) {
        const existing = state.appTopics.find(t => t.id === idVal);
        if (!existing) return;
        if (existing.ownerId !== state.currentUser.id && !isAdminUser()) {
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
        if (state.currentUser.role === 'admin') {
            showToast('Tài khoản Admin không được tạo chủ đề mới!', 'error');
            closeModal('topic-modal');
            return;
        }
        const newTopic = {
            id: 'topic_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            title,
            description,
            ownerId: state.currentUser.id,
            ownerName: state.currentUser.displayName,
            isPublic,
            shareCode: 'VOC-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
            createdAt: new Date().toISOString(),
            words: []
        };
        await saveTopicDoc(newTopic);
        showToast(`Đã tạo chủ đề "${title}"!`, 'success');
    }

    closeModal('topic-modal');
    window.refreshCurrentView?.();
};

window.confirmDeleteTopic = function(topicId) {
    const topic = state.appTopics.find(t => t.id === topicId);
    if (!topic) return;
    const isOwner = state.currentUser && topic.ownerId === state.currentUser.id;
    if (!isOwner && !hasPerm('moderation')) {
        showToast('Bạn không có quyền Kiểm duyệt để xóa chủ đề này!', 'error');
        return;
    }
    openConfirmModal(
        'Xóa chủ đề?',
        `Bạn có chắc chắn muốn xóa chủ đề "${topic.title}" cùng toàn bộ ${((topic.words || []).length)} từ vựng bên trong?`,
        async () => {
            await deleteTopicDoc(topicId);
            if (currentTopicId === topicId && state.currentView === 'topic-detail') {
                navigateTo(state.previousView || 'my-topics');
            } else {
                window.refreshCurrentView?.();
            }
            showToast('Đã xóa chủ đề.', 'success');
        }
    );
};

// ============================================================
// 5. COMMUNITY TOPICS & SHARE CODE
// ============================================================
export function renderCommunityTopics() {
    const grid = document.getElementById('community-grid');
    if (!grid) return;

    const keyword = (document.getElementById('community-search')?.value || '').trim().toLowerCase();
    const publicTopics = state.appTopics.filter(t => {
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
    state.currentAuthorFallbackName = fallbackName || 'Ẩn danh';
    navigateTo('author-profile');
};

export function renderAuthorProfile(authorId, fallbackName = 'Ẩn danh') {
    const authorUser = state.appUsers.find(u => u.id === authorId) || null;
    const displayName = authorUser?.displayName || fallbackName || 'Ẩn danh';
    const isAdmin = authorUser?.role === 'admin';
    const isSelf = Boolean(state.currentUser && authorId === state.currentUser.id);

    window.renderAvatarElement?.(document.getElementById('author-profile-avatar'), authorUser || { displayName });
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

    const publicTopics = state.appTopics.filter(t => t.ownerId === authorId && t.isPublic);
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
    const found = state.appTopics.find(t => (t.shareCode || '').toUpperCase() === code);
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
    const topic = state.appTopics.find(t => t.id === topicId);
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
    const target = (state.previousView && state.previousView !== 'topic-detail') ? state.previousView : (state.currentUser?.role === 'admin' ? 'admin' : 'my-topics');
    navigateTo(target);
};

export function renderTopicDetail(topicId) {
    const topic = state.appTopics.find(t => t.id === topicId);
    if (!topic || !state.currentUser) return;

    const isOwner = topic.ownerId === state.currentUser.id;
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

    window.renderTopicFeedbackBox?.(topicId);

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
    if (!state.currentUser) return;
    if (state.currentUser.role === 'admin') {
        showToast('Tài khoản Admin không thể lưu bản sao để tạo chủ đề cá nhân!', 'error');
        return;
    }
    const src = state.appTopics.find(t => t.id === topicId);
    if (!src) return;

    const copied = {
        id: 'topic_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title: `${src.title} (Bản sao)`,
        description: src.description || '',
        ownerId: state.currentUser.id,
        ownerName: state.currentUser.displayName,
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

export function formatPosList(posKeys) {
    const mapped = [];
    for (const key of posKeys) {
        const label = POS_VI_MAP[String(key || '').toLowerCase()];
        if (label && !mapped.includes(label)) mapped.push(label);
        if (mapped.length >= 2) break;
    }
    return mapped.join(', ');
}

export async function lookupSingleWordIPA(cleanWord) {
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

export async function lookupDictionaryIPA(rawWord) {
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

export function setIpaStatusUI(elId, type, message) {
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

export async function lookupVietnameseMeaning(rawText) {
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
    const topic = state.appTopics.find(t => t.id === currentTopicId);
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
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    if (topic && topic.ownerId !== state.currentUser?.id && !isAdminUser()) {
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
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    if (!topic) return;
    if (topic.ownerId !== state.currentUser?.id && !isAdminUser()) {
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
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    if (!topic || (topic.ownerId !== state.currentUser?.id && !isAdminUser())) {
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
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    if (!topic) return;
    if (topic.ownerId !== state.currentUser?.id && !isAdminUser()) {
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
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    if (!topic) return;
    const isOwner = state.currentUser && topic.ownerId === state.currentUser.id;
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
    const topic = state.appTopics.find(t => t.id === topicId);
    if (!topic) return;
    state.shareModalTopicId = topicId;

    document.getElementById('share-modal-public-toggle').checked = !!topic.isPublic;
    document.getElementById('share-modal-code').value = topic.shareCode || '';
    const baseUrl = window.location.origin + window.location.pathname;
    document.getElementById('share-modal-link').value = `${baseUrl}?share=${topic.shareCode}`;
    document.getElementById('share-modal').classList.remove('hidden');
};

window.toggleShareModalPublic = async function() {
    const topic = state.appTopics.find(t => t.id === state.shareModalTopicId);
    if (!topic) return;
    const isPublic = document.getElementById('share-modal-public-toggle').checked;
    await saveTopicDoc({ ...topic, isPublic });
    window.refreshCurrentView?.();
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

export function copyToClipboard(text) {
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
    const topic = state.appTopics.find(t => t.id === topicId);
    if (!topic || !topic.words || topic.words.length === 0) {
        showToast('Chủ đề này chưa có từ vựng để học Flashcard!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    const progressKey = state.currentUser ? `${state.currentUser.id}_${topicId}` : '';
    const savedStatuses = (progressKey && state.appProgress[progressKey]) ? { ...state.appProgress[progressKey] } : {};

    state.fcState = {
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

export function renderFlashcard() {
    const indices = state.fcState.filteredIndices;
    if (indices.length === 0) return;

    const word = state.fcState.words[indices[state.fcState.currentIndex]];
    const cardInner = document.getElementById('fc-card-inner');
    cardInner.classList.toggle('is-flipped', state.fcState.isFlipped);

    const isEnFirst = state.fcState.direction === 'en-to-vi';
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
    const status = state.fcState.statuses[word.id];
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
    const knownCount = Object.values(state.fcState.statuses).filter(s => s === 'known').length;
    const reviewCount = Object.values(state.fcState.statuses).filter(s => s === 'review').length;

    document.getElementById('fc-current-idx').textContent = state.fcState.currentIndex + 1;
    document.getElementById('fc-total-count').textContent = indices.length;
    document.getElementById('fc-known-count').textContent = knownCount;
    document.getElementById('fc-review-count').textContent = reviewCount;

    const pct = Math.round(((state.fcState.currentIndex + 1) / indices.length) * 100);
    document.getElementById('fc-progress-bar').style.width = pct + '%';

    const filterBtn = document.getElementById('fc-filter-review-btn');
    if (reviewCount > 0 || state.fcState.reviewOnly) {
        filterBtn.classList.remove('hidden');
        filterBtn.textContent = state.fcState.reviewOnly ? 'Hiện tất cả thẻ' : `Chỉ ôn ${reviewCount} thẻ cần ôn`;
    } else {
        filterBtn.classList.add('hidden');
    }
}

window.flipCard = function() {
    state.fcState.isFlipped = !state.fcState.isFlipped;
    document.getElementById('fc-card-inner').classList.toggle('is-flipped', state.fcState.isFlipped);
};

window.nextCard = function() {
    if (state.fcState.currentIndex < state.fcState.filteredIndices.length - 1) {
        state.fcState.currentIndex++;
    } else {
        state.fcState.currentIndex = 0;
        showToast('Đã quay lại thẻ đầu tiên!', 'info');
    }
    state.fcState.isFlipped = false;
    renderFlashcard();
};

window.prevCard = function() {
    if (state.fcState.currentIndex > 0) {
        state.fcState.currentIndex--;
    } else {
        state.fcState.currentIndex = state.fcState.filteredIndices.length - 1;
    }
    state.fcState.isFlipped = false;
    renderFlashcard();
};

window.toggleFlashcardDirection = function() {
    state.fcState.direction = state.fcState.direction === 'en-to-vi' ? 'vi-to-en' : 'en-to-vi';
    state.fcState.isFlipped = false;
    renderFlashcard();
};

window.shuffleFlashcards = function() {
    for (let i = state.fcState.filteredIndices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [state.fcState.filteredIndices[i], state.fcState.filteredIndices[j]] = [state.fcState.filteredIndices[j], state.fcState.filteredIndices[i]];
    }
    state.fcState.currentIndex = 0;
    state.fcState.isFlipped = false;
    renderFlashcard();
    showToast('Đã xáo trộn thứ tự thẻ!', 'info');
};

window.markCardStatus = async function(status) {
    const word = state.fcState.words[state.fcState.filteredIndices[state.fcState.currentIndex]];
    state.fcState.statuses[word.id] = status;
    playSfx(status === 'known' ? 'correct' : 'tick');
    await saveProgressDoc(currentTopicId, state.fcState.statuses);
    const knownCount = Object.values(state.fcState.statuses).filter(s => s === 'known').length;
    if (status === 'known' && knownCount === state.fcState.words.length) {
        recordReviewHistory('Flashcard (Thuộc hết)', knownCount, state.fcState.words.length);
    }
    if (state.fcState.currentIndex < state.fcState.filteredIndices.length - 1) {
        state.fcState.currentIndex++;
        state.fcState.isFlipped = false;
    }
    renderFlashcard();
};

window.toggleReviewOnlyFilter = function() {
    state.fcState.reviewOnly = !state.fcState.reviewOnly;
    if (state.fcState.reviewOnly) {
        const reviewIndices = state.fcState.words
            .map((w, i) => state.fcState.statuses[w.id] === 'review' ? i : -1)
            .filter(i => i !== -1);
        if (reviewIndices.length === 0) {
            state.fcState.reviewOnly = false;
            showToast('Không có thẻ nào đánh dấu Cần ôn!', 'info');
            return;
        }
        state.fcState.filteredIndices = reviewIndices;
    } else {
        state.fcState.filteredIndices = state.fcState.words.map((_, i) => i);
    }
    state.fcState.currentIndex = 0;
    state.fcState.isFlipped = false;
    renderFlashcard();
};

window.speakCurrentCard = function(e, face) {
    e.stopPropagation();
    const word = state.fcState.words[state.fcState.filteredIndices[state.fcState.currentIndex]];
    if (word) speakWord(word);
};

// Keyboard shortcuts for Flashcard
document.addEventListener('keydown', (e) => {
    if (state.currentView !== 'flashcard') return;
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
export function normalizeAnswer(str) {
    return (str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// ============================================================
// 9B. MATCHING / SELECT MEANING REVIEW MODE (CHIA VÒNG TỐI ĐA 8 TỪ)
// ============================================================
export function buildBalancedRounds(wordsList, maxPerRound = 8) {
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
    const topic = state.appTopics.find(t => t.id === topicId);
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

    state.mtState = {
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
    if (!state.mtState.allWords || state.mtState.allWords.length < 2) return;
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    const shuffledAll = [...state.mtState.allWords].sort(() => Math.random() - 0.5);
    state.mtState.rounds = buildBalancedRounds(shuffledAll, 8);
    state.mtState.roundIndex = 0;
    state.mtState.totalScore = 0;
    state.mtState.totalAnswered = 0;
    state.mtState.allFailedWords = [];
    state.mtState.started = false;

    document.getElementById('mt-start-label').textContent = 'Làm lại';
    document.getElementById('mt-summary-box').classList.add('hidden');
    resetReviewTimerUI('mt-timer');

    runReviewCountdownIntro({
        modeLabel: `Ôn tập chọn nghĩa · ${shuffledAll.length} từ`,
        topicTitle: topic ? topic.title : 'Ôn tập từ vựng',
        onComplete: () => {
            if (state.currentView !== 'matching') return;
            state.mtState.started = true;
            startReviewTimer('mt-timer');
            loadMatchingRound(0);
        }
    });
};

export function loadMatchingRound(rIdx) {
    const roundWords = state.mtState.rounds[rIdx] || [];
    state.mtState.roundIndex = rIdx;
    state.mtState.words = [...roundWords];
    state.mtState.enOrder = roundWords.map((_, i) => i);
    state.mtState.viChoices = [...roundWords].sort(() => Math.random() - 0.5);
    state.mtState.activeIndex = 0;
    state.mtState.matchedIds = {};
    state.mtState.failedIds = {};
    state.mtState.wrongIds = {};
    state.mtState.score = 0;
    state.mtState.lockedTurn = false;
    renderMatchingBoard();

    const activeWord = state.mtState.words[state.mtState.enOrder[0]];
    if (activeWord) speakWord(activeWord);
}

export function findNextUnmatchedEnIndex(fromIdx = 0) {
    const total = state.mtState.enOrder.length;
    for (let offset = 0; offset < total; offset++) {
        const candidate = (fromIdx + offset) % total;
        const w = state.mtState.words[state.mtState.enOrder[candidate]];
        if (w && !state.mtState.matchedIds[w.id] && !state.mtState.failedIds[w.id]) return candidate;
    }
    return -1;
}

export function renderMatchingBoard() {
    const totalAll = state.mtState.allWords.length;
    const totalRounds = state.mtState.rounds.length;
    const roundTag = totalRounds > 1 ? `Vòng ${state.mtState.roundIndex + 1}/${totalRounds} · ` : '';

    document.getElementById('mt-total-num').textContent = totalAll;
    document.getElementById('mt-score-num').textContent = state.mtState.totalScore;
    document.getElementById('mt-progress-bar').style.width = `${Math.round((state.mtState.totalAnswered / totalAll) * 100)}%`;

    if (!state.mtState.started) {
        document.getElementById('mt-progress-text').textContent = totalRounds > 1 ? `Chưa bắt đầu (${totalRounds} vòng)` : 'Chưa bắt đầu';
        document.getElementById('mt-active-hint').textContent = 'Bấm "Bắt đầu" để làm sáng từ tiếng Anh cần chọn nghĩa';
        document.getElementById('mt-status-msg').textContent = 'Danh sách nghĩa ở phía dưới';
    } else if (state.mtState.totalAnswered >= totalAll && !state.mtState.lockedTurn) {
        document.getElementById('mt-progress-text').textContent = `Hoàn thành (${totalAll}/${totalAll})`;
        document.getElementById('mt-active-hint').textContent = 'Đã hoàn thành tất cả các từ tiếng Anh!';
        document.getElementById('mt-status-msg').textContent = `Đúng ${state.mtState.totalScore}/${totalAll} từ`;
    } else if (!state.mtState.lockedTurn) {
        const activeWord = state.mtState.words[state.mtState.enOrder[state.mtState.activeIndex]];
        document.getElementById('mt-progress-text').textContent = `${roundTag}Đã làm ${state.mtState.totalAnswered}/${totalAll}`;
        document.getElementById('mt-active-hint').innerHTML = activeWord
            ? `Đang sáng từ: <b class="text-violet-700">${escapeHtml(activeWord.en)}</b>`
            : '';
        document.getElementById('mt-status-msg').textContent = 'Hãy bấm chọn nghĩa tiếng Việt đúng bên dưới';
    }

    const enContainer = document.getElementById('mt-en-list');
    enContainer.innerHTML = state.mtState.enOrder.map((wordIdx, posIdx) => {
        const w = state.mtState.words[wordIdx];
        const isMatched = !!state.mtState.matchedIds[w.id];
        const isFailed = !!state.mtState.failedIds[w.id];
        const isActive = state.mtState.started && !isMatched && !isFailed && posIdx === state.mtState.activeIndex;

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
    viContainer.innerHTML = state.mtState.viChoices.map(w => {
        const isMatched = !!state.mtState.matchedIds[w.id];
        const isWrong = !!state.mtState.wrongIds[w.id];

        let cls = 'p-4 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-2 ';
        if (isMatched) cls += 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-default';
        else if (isWrong) cls += 'bg-rose-50 border-rose-400 text-rose-800';
        else if (state.mtState.started) cls += 'bg-white border-slate-200 hover:border-violet-400 hover:bg-violet-50/40 text-slate-800 cursor-pointer shadow-2xs';
        else cls += 'bg-slate-50/70 border-slate-200/80 text-slate-600 cursor-not-allowed';

        return `
            <button type="button" ${(!state.mtState.started || isMatched || state.mtState.lockedTurn) ? 'disabled' : ''} onclick="chooseViMeaning('${w.id}')" class="${cls}">
                <span class="text-sm font-semibold leading-snug">${escapeHtml(w.vi)}</span>
                ${isMatched ? '<i class="fa-solid fa-circle-check text-emerald-600 shrink-0"></i>' : ''}
                ${isWrong ? '<i class="fa-solid fa-circle-xmark text-rose-600 shrink-0"></i>' : ''}
            </button>
        `;
    }).join('');
}

export function advanceMatchingAfterTurn(fromPosIdx) {
    const nextIdx = findNextUnmatchedEnIndex(fromPosIdx + 1);
    if (nextIdx !== -1) {
        state.mtState.activeIndex = nextIdx;
        renderMatchingBoard();
        const nextWord = state.mtState.words[state.mtState.enOrder[nextIdx]];
        if (nextWord) speakWord(nextWord);
        return;
    }

    if (state.mtState.roundIndex < state.mtState.rounds.length - 1) {
        state.mtState.activeIndex = -1;
        state.mtState.lockedTurn = true;
        renderMatchingBoard();
        showToast(`Xong Vòng ${state.mtState.roundIndex + 1}/${state.mtState.rounds.length}! Sang vòng tiếp theo...`, 'success');
        setTimeout(() => loadMatchingRound(state.mtState.roundIndex + 1), 650);
    } else {
        state.mtState.activeIndex = -1;
        renderMatchingBoard();
        showMatchingSummary();
    }
}

window.selectEnWordAt = function(posIdx) {
    if (!state.mtState.started || state.mtState.lockedTurn) return;
    const w = state.mtState.words[state.mtState.enOrder[posIdx]];
    if (!w || state.mtState.matchedIds[w.id] || state.mtState.failedIds[w.id]) return;
    state.mtState.activeIndex = posIdx;
    state.mtState.wrongIds = {};
    renderMatchingBoard();
    speakWord(w);
};

window.chooseViMeaning = function(chosenWordId) {
    if (!state.mtState.started || state.mtState.lockedTurn) return;
    const activeWord = state.mtState.words[state.mtState.enOrder[state.mtState.activeIndex]];
    if (!activeWord || state.mtState.matchedIds[activeWord.id] || state.mtState.failedIds[activeWord.id]) return;

    if (chosenWordId === activeWord.id) {
        playSfx('correct');
        state.mtState.matchedIds[activeWord.id] = true;
        state.mtState.wrongIds = {};
        state.mtState.score++;
        state.mtState.totalScore++;
        state.mtState.totalAnswered++;
        setTimeout(() => speakWord(activeWord), 180);
        advanceMatchingAfterTurn(state.mtState.activeIndex);
    } else {
        playSfx('wrong');
        state.mtState.failedIds[activeWord.id] = true;
        state.mtState.allFailedWords.push(activeWord);
        state.mtState.totalAnswered++;
        state.mtState.wrongIds = { [chosenWordId]: true };
        state.mtState.lockedTurn = true;
        document.getElementById('mt-status-msg').innerHTML = `<span class="text-rose-600">Sai rồi! Nghĩa của "${escapeHtml(activeWord.en)}" là "<b>${escapeHtml(activeWord.vi)}</b>" — đang chuyển sang từ mới...</span>`;
        renderMatchingBoard();

        const currentPos = state.mtState.activeIndex;
        setTimeout(() => {
            state.mtState.wrongIds = {};
            state.mtState.lockedTurn = false;
            advanceMatchingAfterTurn(currentPos);
        }, 900);
    }
};

export function showMatchingSummary() {
    const durationSec = stopReviewTimer();
    const total = state.mtState.allWords.length;
    const acc = total > 0 ? Math.round((state.mtState.totalScore / total) * 100) : 0;
    const points = computeReviewPoints(state.mtState.totalScore, total, durationSec);
    playSfx('victory', acc >= 80 ? 'high' : 'normal');

    recordReviewHistory('Ôn tập chọn nghĩa', state.mtState.totalScore, total, state.mtState.allFailedWords, {
        durationSec,
        points,
        modeKey: 'matching',
        isFullRun: state.mtState.isFullRun !== false
    }).then((savedEntry) => {
        window.renderInlineTopicLeaderboard?.('mt-leaderboard-box', currentTopicId, 'matching', savedEntry);
    });

    document.getElementById('mt-summary-box').classList.remove('hidden');
    document.getElementById('mt-summary-detail').textContent = `Bạn đã chọn đúng ${state.mtState.totalScore}/${total} từ tiếng Anh với nghĩa tiếng Việt.`;
    const accEl = document.getElementById('mt-sum-acc');
    const timeEl = document.getElementById('mt-sum-time');
    const ptsEl = document.getElementById('mt-sum-points');
    if (accEl) accEl.textContent = acc + '%';
    if (timeEl) timeEl.textContent = formatDurationShort(durationSec);
    if (ptsEl) ptsEl.textContent = points.toLocaleString('vi-VN') + ' đ';

    const wrongSec = document.getElementById('mt-wrong-section');
    const retryBtn = document.getElementById('mt-retry-wrong-btn');
    if (state.mtState.allFailedWords.length > 0) {
        wrongSec.classList.remove('hidden');
        retryBtn.classList.toggle('hidden', state.mtState.allFailedWords.length < 2);
        document.getElementById('mt-wrong-list').innerHTML = state.mtState.allFailedWords.map(w => `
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
    if (state.mtState.allFailedWords.length >= 2) {
        startMatchingReview(currentTopicId, [...state.mtState.allFailedWords]);
    }
};

// ============================================================
// 9C. FILL IN THE WORD / MEANING MODE (2 CHẾ ĐỘ: ĐIỀN TỪ & ĐIỀN NGHĨA + INTRO 5-1)
// ============================================================
const FILL_AUTO_NEXT_MS = 3500;
let fwAutoNextTimeout = null;
let fwAutoNextInterval = null;

export function clearFillAutoNextTimer() {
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

export function scheduleFillAutoNext() {
    clearFillAutoNextTimer();
    const isLast = state.fwState.currentIndex >= state.fwState.queue.length - 1;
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
        if (state.currentView !== 'fill' || !state.fwState.started || !state.fwState.answered) {
            clearFillAutoNextTimer();
            return;
        }
        nextFillWordQuestion();
    }, FILL_AUTO_NEXT_MS);
}

window.startFillWordMode = function(topicId, customWords = null, forcedMode = null) {
    const topic = state.appTopics.find(t => t.id === topicId);
    const sourceWords = customWords || topic?.words || [];
    if (!topic || sourceWords.length === 0) {
        showToast('Chủ đề này chưa có từ vựng để điền từ!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    document.getElementById('fw-topic-title').textContent = topic.title;
    const countEl = document.getElementById('fw-picker-word-count');
    if (countEl) countEl.textContent = `${sourceWords.length} từ vựng`;

    state.fwState = {
        mode: forcedMode || state.fwState.mode || 'vi-to-en',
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
        state.fwState.queue.sort(() => Math.random() - 0.5);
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
    state.fwState.started = false;
    document.getElementById('fw-mode-picker')?.classList.remove('hidden');
    document.getElementById('fw-progress-card')?.classList.add('hidden');
    document.getElementById('fw-card-container')?.classList.add('hidden');
    document.getElementById('fw-summary-container')?.classList.add('hidden');
    document.getElementById('fw-switch-mode-btn')?.classList.add('hidden');
    document.getElementById('fw-start-btn')?.classList.add('hidden');
};

window.selectFillModeAndStart = function(mode) {
    const topic = state.appTopics.find(t => t.id === currentTopicId);
    if (!topic || !topic.words || topic.words.length === 0) return;

    state.fwState = {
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
    selectFillModeAndStart(state.fwState.mode || 'vi-to-en');
};

export function launchFillSessionWithIntro(topicTitle, isRetryWrong = false) {
    const isEnToVi = state.fwState.mode === 'en-to-vi';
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
        modeLabel: `${modeName}${isRetryWrong ? ' · Ôn từ sai' : ''} · ${state.fwState.queue.length} từ`,
        topicTitle,
        onComplete: () => {
            if (state.currentView !== 'fill') return;
            state.fwState.started = true;
            startReviewTimer('fw-timer');
            renderFillWordQuestion();
            if (isEnToVi && state.fwState.queue[0]) {
                speakWord(state.fwState.queue[0]);
            }
        }
    });
}

export function renderFillWordQuestion() {
    clearFillAutoNextTimer();
    const total = state.fwState.queue.length;
    const isEnToVi = state.fwState.mode === 'en-to-vi';
    document.getElementById('fw-total-num').textContent = total;
    document.getElementById('fw-score-num').textContent = state.fwState.score;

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

    if (!state.fwState.started) {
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

    const word = state.fwState.queue[state.fwState.currentIndex];
    const targetAnswer = isEnToVi ? word.vi : word.en;

    document.getElementById('fw-current-num').textContent = state.fwState.currentIndex + 1;
    document.getElementById('fw-progress-bar').style.width = `${Math.round((state.fwState.currentIndex / total) * 100)}%`;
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

    state.fwState.answered = false;
    state.fwState.revealedCount = 0;
}

window.speakFillPrompt = function() {
    const word = state.fwState.queue[state.fwState.currentIndex];
    if (word) speakWord(word);
};

export function updateFillPatternHint(targetText, revealCount, isMeaning = false) {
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
    if (!state.fwState.started || state.fwState.answered) return;
    const word = state.fwState.queue[state.fwState.currentIndex];
    if (!word) return;
    const isEnToVi = state.fwState.mode === 'en-to-vi';
    const targetText = isEnToVi ? word.vi : word.en;
    const firstVariant = String(targetText || '').split(/[,;/]/)[0].trim() || String(targetText || '');
    state.fwState.revealedCount = Math.min(state.fwState.revealedCount + 1, Math.max(1, firstVariant.length - 1));
    updateFillPatternHint(targetText, state.fwState.revealedCount, isEnToVi);
    document.getElementById('fw-word-input').focus();
};

window.handleFillWordSubmit = function(e) {
    e.preventDefault();
    if (!state.fwState.started || state.fwState.answered) return;

    const input = document.getElementById('fw-word-input');
    const userAns = normalizeAnswer(input.value);
    if (!userAns) return;

    const word = state.fwState.queue[state.fwState.currentIndex];
    const isEnToVi = state.fwState.mode === 'en-to-vi';
    const expectedRaw = isEnToVi ? word.vi : word.en;

    const validAnswers = String(expectedRaw || '').split(/[,;/]/).map(s => normalizeAnswer(s)).filter(Boolean);
    validAnswers.push(normalizeAnswer(expectedRaw));

    const isCorrect = validAnswers.includes(userAns);
    state.fwState.answered = true;
    input.disabled = true;

    const fb = document.getElementById('fw-feedback');
    fb.classList.remove('hidden');

    if (isCorrect) {
        state.fwState.score++;
        playSfx('correct');
        document.getElementById('fw-score-num').textContent = state.fwState.score;
        input.classList.add('border-emerald-500', 'bg-emerald-50/50', 'text-emerald-800');
        fb.className = 'p-4 rounded-2xl text-sm font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
        fb.innerHTML = isEnToVi
            ? `<i class="fa-solid fa-circle-check mr-2"></i>Chính xác! Nghĩa tiếng Việt là: <b>${escapeHtml(word.vi)}</b>`
            : `<i class="fa-solid fa-circle-check mr-2"></i>Chính xác! Từ tiếng Anh là: <b>${escapeHtml(word.en)}</b> ${word.phonetic ? `<span class="font-mono text-xs ml-1">${escapeHtml(word.phonetic)}</span>` : ''}`;
        if (!isEnToVi) setTimeout(() => speakWord(word), 200);
    } else {
        playSfx('wrong');
        state.fwState.wrongWords.push(word);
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
    if (state.fwState.currentIndex < state.fwState.queue.length - 1) {
        state.fwState.currentIndex++;
        renderFillWordQuestion();
        if (state.fwState.mode === 'en-to-vi' && state.fwState.queue[state.fwState.currentIndex]) {
            speakWord(state.fwState.queue[state.fwState.currentIndex]);
        }
    } else {
        const durationSec = stopReviewTimer();
        const isEnToVi = state.fwState.mode === 'en-to-vi';
        const modeKey = isEnToVi ? 'fill-meaning' : 'fill';
        const modeLabel = isEnToVi ? 'Điền nghĩa' : 'Điền từ';

        document.getElementById('fw-progress-bar').style.width = '100%';
        document.getElementById('fw-card-container').classList.add('hidden');
        document.getElementById('fw-summary-container').classList.remove('hidden');
        const total = state.fwState.queue.length;
        const acc = total > 0 ? Math.round((state.fwState.score / total) * 100) : 0;
        const points = computeReviewPoints(state.fwState.score, total, durationSec);
        playSfx('victory', acc >= 80 ? 'high' : 'normal');

        recordReviewHistory(modeLabel, state.fwState.score, total, state.fwState.wrongWords, {
            durationSec,
            points,
            modeKey,
            isFullRun: state.fwState.isFullRun !== false
        }).then((savedEntry) => {
            window.renderInlineTopicLeaderboard?.('fw-leaderboard-box', currentTopicId, modeKey, savedEntry);
        });

        const titleEl = document.getElementById('fw-summary-title');
        if (titleEl) titleEl.textContent = isEnToVi ? 'Hoàn thành phần điền nghĩa!' : 'Hoàn thành phần điền từ!';
        document.getElementById('fw-summary-msg').textContent = isEnToVi
            ? `Bạn đã điền đúng nghĩa cho ${state.fwState.score}/${total} từ vựng!`
            : `Bạn đã điền đúng ${state.fwState.score}/${total} từ tiếng Anh!`;

        const accEl = document.getElementById('fw-sum-acc');
        const timeEl = document.getElementById('fw-sum-time');
        const ptsEl = document.getElementById('fw-sum-points');
        if (accEl) accEl.textContent = acc + '%';
        if (timeEl) timeEl.textContent = formatDurationShort(durationSec);
        if (ptsEl) ptsEl.textContent = points.toLocaleString('vi-VN') + ' đ';

        const wrongSec = document.getElementById('fw-wrong-section');
        const retryBtn = document.getElementById('fw-retry-wrong-btn');
        if (state.fwState.wrongWords.length > 0) {
            wrongSec.classList.remove('hidden');
            retryBtn.classList.remove('hidden');
            document.getElementById('fw-wrong-list').innerHTML = state.fwState.wrongWords.map(w => `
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
    if (state.fwState.wrongWords.length > 0) {
        startFillWordMode(currentTopicId, [...state.fwState.wrongWords], state.fwState.mode);
    }
};


window.renderMyTopics = renderMyTopics;
window.renderCommunityTopics = renderCommunityTopics;
window.renderTopicDetail = renderTopicDetail;
