import {
    state, isAdminUser, hasPerm, canCreateTopics, getDefaultHomeView, getUserRoleSummaryText,
    saveTopicDoc, deleteTopicDoc, saveProgressDoc,
    saveMasteredWrongWords, recordAdminAuditLog, recordStudyActivity,
    recordReviewHistory, computeReviewPoints,
    playSfx, updateSfxUI, runReviewCountdownIntro, cancelReviewIntro,
    startReviewTimer, stopReviewTimer, resetReviewTimerUI, formatDurationShort,
    speakWord, speakText, stopAllSpeechAudio, setSpeechAccent, closeModal, openConfirmModal, showToast, escapeHtml, escapeJs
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
    renderWrongWordsNotebook();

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
                <button onclick="startDictationMode('${topic.id}')" class="py-2 px-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5">
                    <i class="fa-solid fa-headphones"></i> Nghe chép
                </button>
                <button onclick="startPronunciationMode('${topic.id}')" class="py-2 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5">
                    <i class="fa-solid fa-microphone"></i> Phát âm
                </button>
            </div>
        </div>
    `;
}

window.openTopicModal = function(topicId = null) {
    if (!topicId && !canCreateTopics()) {
        showToast('Tài khoản được phân quyền không được tạo chủ đề. Chỉ học viên thường mới có quyền tạo chủ đề!', 'error');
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
        if (!canCreateTopics()) {
            showToast('Tài khoản được phân quyền không được tạo chủ đề mới!', 'error');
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
            if (!isOwner && hasPerm('moderation')) {
                await recordAdminAuditLog('topic_delete', topic.title || topicId, `Tác giả: ${topic.ownerName || 'Ẩn danh'} · ${(topic.words || []).length} từ`);
            }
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
    const target = (state.previousView && state.previousView !== 'topic-detail') ? state.previousView : getDefaultHomeView(state.currentUser);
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
    document.getElementById('detail-clone-btn').classList.toggle('hidden', isOwner || !canCreateTopics());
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
                <button onclick="openQuickMicCheck('${escapeJs(w.en)}', '${escapeJs(w.vi || '')}', '${escapeJs(w.phonetic || '')}', '${escapeJs(w.audio || '')}')" class="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-600 transition-colors" title="Kiểm tra phát âm bằng Micro">
                    <i class="fa-solid fa-microphone text-xs"></i>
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
    if (!canCreateTopics()) {
        showToast('Tài khoản được phân quyền không thể lưu bản sao để tạo chủ đề cá nhân!', 'error');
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
    const deletedWordObj = (topic.words || []).find(w => w.id === wordId);
    const updatedWords = (topic.words || []).filter(w => w.id !== wordId);
    await saveTopicDoc({ ...topic, words: updatedWords });
    if (!isOwner && hasPerm('moderation')) {
        await recordAdminAuditLog('word_delete', `${deletedWordObj?.en || wordId} (${topic.title})`, `Nghĩa: ${deletedWordObj?.vi || ''}`);
    }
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

window.startMatchingReview = function(topicId, customWords = null, customTitle = null) {
    const isVirtual = topicId === '__wrong_notebook__';
    const topic = isVirtual ? null : state.appTopics.find(t => t.id === topicId);
    const sourceWords = customWords || topic?.words || [];
    if ((!topic && !isVirtual) || sourceWords.length < 2) {
        showToast('Cần ít nhất 2 từ vựng để ôn tập chọn nghĩa!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    const displayTitle = customTitle || (topic ? topic.title : 'Sổ tay Từ hay sai');
    document.getElementById('mt-topic-title').textContent = displayTitle;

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
        isFullRun: !customWords && !isVirtual,
        topicTitle: displayTitle,
        isVirtualNotebook: isVirtual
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
        topicTitle: state.mtState.topicTitle || (topic ? topic.title : 'Ôn tập từ vựng'),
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

window.startFillWordMode = function(topicId, customWords = null, forcedMode = null, customTitle = null) {
    const isVirtual = topicId === '__wrong_notebook__';
    const topic = isVirtual ? null : state.appTopics.find(t => t.id === topicId);
    const sourceWords = customWords || topic?.words || [];
    if ((!topic && !isVirtual) || sourceWords.length === 0) {
        showToast('Chủ đề này chưa có từ vựng để điền từ!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    const displayTitle = customTitle || (topic ? topic.title : 'Sổ tay Từ hay sai');
    document.getElementById('fw-topic-title').textContent = displayTitle;
    const countEl = document.getElementById('fw-picker-word-count');
    if (countEl) countEl.textContent = `${sourceWords.length} từ vựng`;

    state.fwState = {
        mode: forcedMode || state.fwState.mode || 'vi-to-en',
        queue: [...sourceWords],
        sourceAll: [...sourceWords],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        answered: false,
        revealedCount: 0,
        isFullRun: !customWords && !isVirtual,
        topicTitle: displayTitle,
        isVirtualNotebook: isVirtual
    };

    if (customWords && !isVirtual) {
        state.fwState.queue.sort(() => Math.random() - 0.5);
    }

    navigateTo('fill');
    updateSfxUI();
    resetReviewTimerUI('fw-timer');

    if (customWords && !isVirtual) {
        // Ôn lại các từ sai -> giữ nguyên chế độ hiện tại và vào thẳng intro 5-4-3-2-1
        launchFillSessionWithIntro(displayTitle, true);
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
    const isVirtual = currentTopicId === '__wrong_notebook__';
    const topic = isVirtual ? null : state.appTopics.find(t => t.id === currentTopicId);
    const baseWords = isVirtual ? (state.fwState.sourceAll || []) : (topic?.words || []);
    if (baseWords.length === 0) return;
    const displayTitle = isVirtual ? (state.fwState.topicTitle || 'Sổ tay Từ hay sai') : topic.title;

    state.fwState = {
        mode: mode === 'en-to-vi' ? 'en-to-vi' : 'vi-to-en',
        queue: [...baseWords].sort(() => Math.random() - 0.5),
        sourceAll: [...baseWords],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        answered: false,
        revealedCount: 0,
        isFullRun: !isVirtual,
        topicTitle: displayTitle,
        isVirtualNotebook: isVirtual
    };
    launchFillSessionWithIntro(displayTitle, isVirtual);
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




// ============================================================
// EXIT PRACTICE HELPER (Hỗ trợ cả chủ đề thật & Sổ tay từ hay sai)
// ============================================================
window.exitPracticeToOrigin = function() {
    clearFillAutoNextTimer();
    clearDictationAutoNextTimer();
    stopPronunciationMic();
    cancelReviewIntro();
    stopReviewTimer();
    if (!currentTopicId || currentTopicId === '__wrong_notebook__' || !state.appTopics.some(t => t.id === currentTopicId)) {
        navigateTo(getDefaultHomeView(state.currentUser));
    } else {
        openTopicDetail(currentTopicId);
    }
};

// ============================================================
// 9E. SỔ TAY "TỪ HAY SAI" TỰ ĐỘNG (WRONG WORDS NOTEBOOK)
// ============================================================
let wrongNotebookExpanded = false;

export function getWrongWordsNotebookList(userId = state.currentUser?.id) {
    if (!userId) return [];
    const masteredMap = (state.appMasteredWrongWords && state.appMasteredWrongWords[userId]) || {};
    const byKey = new Map();

    // Tạo bảng tra nhanh từ sống để lấy phonetic, pos, audio
    const liveWordIndex = new Map();
    (state.appTopics || []).forEach(t => {
        (t.words || []).forEach(w => {
            const k = normalizeAnswer(w.en);
            if (k && !liveWordIndex.has(k)) {
                liveWordIndex.set(k, { ...w, topicId: t.id, topicTitle: t.title });
            }
        });
    });

    (state.appReviewHistory || []).forEach(h => {
        if (!h || h.userId !== userId || !Array.isArray(h.wrongWords) || h.wrongWords.length === 0) return;
        const ts = new Date(h.completedAt || 0).getTime() || 0;
        h.wrongWords.forEach(w => {
            const en = String(w?.en || '').trim();
            const vi = String(w?.vi || '').trim();
            const key = normalizeAnswer(en);
            if (!key) return;

            const masteredTs = Number(masteredMap[key]) || 0;
            // Nếu học viên đã đánh dấu thuộc SAU lần sai này -> bỏ qua lần sai cũ này
            if (masteredTs && ts <= masteredTs) return;

            const live = liveWordIndex.get(key);
            const existing = byKey.get(key);
            if (existing) {
                existing.missCount++;
                if (ts > existing.lastMissedTs) {
                    existing.lastMissedTs = ts;
                    existing.topicTitle = h.topicTitle || existing.topicTitle;
                }
            } else {
                byKey.set(key, {
                    id: 'ww_' + key.replace(/[^a-z0-9]/g, '_') + '_' + Math.random().toString(36).slice(2, 5),
                    key,
                    en: live?.en || en,
                    vi: live?.vi || vi || '(chưa có nghĩa)',
                    phonetic: live?.phonetic || '',
                    pos: live?.pos || '',
                    audio: live?.audio || '',
                    topicTitle: h.topicTitle || live?.topicTitle || '',
                    missCount: 1,
                    lastMissedTs: ts
                });
            }
        });
    });

    return Array.from(byKey.values()).sort((a, b) => {
        if (b.missCount !== a.missCount) return b.missCount - a.missCount;
        return b.lastMissedTs - a.lastMissedTs;
    });
}

window.toggleWrongNotebookExpanded = function() {
    wrongNotebookExpanded = !wrongNotebookExpanded;
    renderWrongWordsNotebook();
};

window.markWrongWordMastered = async function(wordKey, displayEn) {
    if (!state.currentUser || !wordKey) return;
    const uid = state.currentUser.id;
    const curMap = { ...((state.appMasteredWrongWords && state.appMasteredWrongWords[uid]) || {}) };
    curMap[wordKey] = Date.now();
    await saveMasteredWrongWords(uid, curMap);
    playSfx('correct');
    renderWrongWordsNotebook();
    showToast(`Đã đánh dấu thuộc từ "${displayEn}" và gỡ khỏi Sổ tay hay sai!`, 'success');
};

window.clearAllWrongWordsNotebook = function() {
    if (!state.currentUser) return;
    const list = getWrongWordsNotebookList(state.currentUser.id);
    if (list.length === 0) return;
    openConfirmModal(
        'Đánh dấu đã thuộc tất cả?',
        `Gỡ toàn bộ ${list.length} từ hiện tại khỏi Sổ tay "Từ hay sai"? (Nếu sau này bạn làm sai lại, từ sẽ tự động quay lại sổ tay).`,
        async () => {
            const uid = state.currentUser.id;
            const curMap = { ...((state.appMasteredWrongWords && state.appMasteredWrongWords[uid]) || {}) };
            const now = Date.now();
            list.forEach(item => { curMap[item.key] = now; });
            await saveMasteredWrongWords(uid, curMap);
            renderWrongWordsNotebook();
            showToast('Tuyệt vời! Sổ tay từ hay sai đã sạch bóng.', 'success');
        }
    );
};

window.practiceWrongWordsNotebook = function(mode) {
    const list = getWrongWordsNotebookList();
    if (list.length === 0) {
        showToast('Sổ tay từ hay sai hiện đang trống!', 'info');
        return;
    }
    const wordsPayload = list.slice(0, 30);
    if (mode === 'matching') {
        if (wordsPayload.length < 2) {
            showToast('Cần ít nhất 2 từ trong sổ tay để ôn chọn nghĩa. Bạn có thể chọn Điền từ hoặc Nghe chép!', 'info');
            return;
        }
        startMatchingReview('__wrong_notebook__', wordsPayload, `Sổ tay Từ hay sai (${wordsPayload.length} từ)`);
    } else if (mode === 'fill') {
        startFillWordMode('__wrong_notebook__', wordsPayload, 'vi-to-en', `Sổ tay Từ hay sai (${wordsPayload.length} từ)`);
    } else if (mode === 'dictation') {
        startDictationMode('__wrong_notebook__', wordsPayload, `Sổ tay Từ hay sai (${wordsPayload.length} từ)`);
    } else if (mode === 'pronunciation') {
        startPronunciationMode('__wrong_notebook__', wordsPayload, `Sổ tay Từ hay sai (${wordsPayload.length} từ)`);
    }
};

export function renderWrongWordsNotebook() {
    const box = document.getElementById('wrong-words-notebook-section');
    if (!box || !state.currentUser) return;

    const list = getWrongWordsNotebookList(state.currentUser.id);
    if (list.length === 0) {
        box.classList.add('hidden');
        box.innerHTML = '';
        return;
    }

    box.classList.remove('hidden');
    const previewLimit = wrongNotebookExpanded ? list.length : Math.min(6, list.length);
    const shown = list.slice(0, previewLimit);

    box.innerHTML = `
        <div class="bg-white rounded-3xl border border-rose-200/80 shadow-sm overflow-hidden mb-6 animate-fade-in">
            <div class="px-5 sm:px-6 py-4 bg-gradient-to-r from-rose-50/85 via-white to-amber-50/60 border-b border-rose-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                <div class="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div class="w-11 h-11 rounded-2xl bg-rose-500 text-white flex items-center justify-center text-lg shadow-sm shadow-rose-500/25 shrink-0">
                        <i class="fa-solid fa-book-medical"></i>
                    </div>
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <h3 class="text-base font-extrabold text-slate-900">Sổ tay "Từ hay sai" tự động</h3>
                            <span class="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold">${list.length} từ cần khắc phục</span>
                        </div>
                        <p class="text-xs text-slate-500 mt-0.5">Tự động gom các từ bạn từng làm sai trong lịch sử ôn tập để ôn dứt điểm bất cứ lúc nào.</p>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 shrink-0">
                    ${list.length >= 2 ? `
                        <button type="button" onclick="practiceWrongWordsNotebook('matching')" class="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5">
                            <i class="fa-solid fa-list-check"></i> Chọn nghĩa
                        </button>
                    ` : ''}
                    <button type="button" onclick="practiceWrongWordsNotebook('fill')" class="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5">
                        <i class="fa-solid fa-pen-to-square"></i> Điền từ
                    </button>
                    <button type="button" onclick="practiceWrongWordsNotebook('dictation')" class="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5">
                        <i class="fa-solid fa-headphones"></i> Nghe chép
                    </button>
                    <button type="button" onclick="practiceWrongWordsNotebook('pronunciation')" class="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all inline-flex items-center gap-1.5">
                        <i class="fa-solid fa-microphone"></i> Phát âm
                    </button>
                    <button type="button" onclick="clearAllWrongWordsNotebook()" class="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 text-xs font-bold transition-all" title="Đánh dấu đã thuộc hết tất cả">
                        <i class="fa-solid fa-check-double"></i>
                    </button>
                </div>
            </div>

            <div class="p-4 sm:p-5">
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    ${shown.map(item => `
                        <div class="p-3 rounded-2xl bg-slate-50/80 hover:bg-rose-50/40 border border-slate-200/80 flex items-center justify-between gap-2.5 transition-all">
                            <div class="min-w-0 flex-1">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="font-extrabold text-slate-900 text-sm truncate">${escapeHtml(item.en)}</span>
                                    <span class="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[10px] font-extrabold shrink-0">Sai ${item.missCount}×</span>
                                </div>
                                <div class="text-xs text-slate-600 truncate mt-0.5">${escapeHtml(item.vi)}</div>
                                ${item.phonetic ? `<div class="text-[11px] font-mono text-brand-600 truncate">${escapeHtml(item.phonetic)}</div>` : ''}
                            </div>
                            <div class="flex items-center gap-1 shrink-0">
                                <button type="button" onclick="speakText('${escapeJs(item.en)}')" class="w-7 h-7 rounded-lg bg-white hover:bg-brand-50 text-brand-600 border border-slate-200 flex items-center justify-center transition-colors" title="Nghe phát âm">
                                    <i class="fa-solid fa-volume-high text-[11px]"></i>
                                </button>
                                <button type="button" onclick="openQuickMicCheck('${escapeJs(item.en)}', '${escapeJs(item.vi)}', '${escapeJs(item.phonetic || '')}', '${escapeJs(item.audio || '')}')" class="w-7 h-7 rounded-lg bg-white hover:bg-emerald-50 text-emerald-600 border border-slate-200 flex items-center justify-center transition-colors" title="Đọc thử bằng Micro">
                                    <i class="fa-solid fa-microphone text-[11px]"></i>
                                </button>
                                <button type="button" onclick="markWrongWordMastered('${escapeJs(item.key)}', '${escapeJs(item.en)}')" class="w-7 h-7 rounded-lg bg-white hover:bg-emerald-600 text-emerald-600 hover:text-white border border-emerald-200 flex items-center justify-center transition-colors" title="Đã thuộc — gỡ khỏi sổ tay">
                                    <i class="fa-solid fa-check text-[11px]"></i>
                                </button>
                            </div>
                        </div>
                    `).join('')}
                </div>

                ${list.length > 6 ? `
                    <div class="mt-3 text-center">
                        <button type="button" onclick="toggleWrongNotebookExpanded()" class="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors">
                            ${wrongNotebookExpanded ? 'Thu gọn danh sách' : `Xem thêm ${list.length - 6} từ hay sai khác`}
                            <i class="fa-solid fa-chevron-${wrongNotebookExpanded ? 'up' : 'down'} ml-1 text-[10px]"></i>
                        </button>
                    </div>
                ` : ''}
            </div>
        </div>
    `;
}
window.renderWrongWordsNotebook = renderWrongWordsNotebook;

// ============================================================
// 9F. CHẾ ĐỘ NGHE & CHÉP CHÍNH TẢ (DICTATION MODE)
// ============================================================
let dtAutoNextTimeout = null;

export function clearDictationAutoNextTimer() {
    if (dtAutoNextTimeout) {
        clearTimeout(dtAutoNextTimeout);
        dtAutoNextTimeout = null;
    }
}

export function buildCharDiffHtml(userRaw, targetRaw) {
    const u = String(userRaw || '').trim();
    const t = String(targetRaw || '').trim();
    const maxLen = Math.max(u.length, t.length);
    let userHtml = '';
    let targetHtml = '';

    for (let i = 0; i < maxLen; i++) {
        const uc = u[i] || '';
        const tc = t[i] || '';
        if (uc.toLowerCase() === tc.toLowerCase() && uc !== '') {
            userHtml += `<span class="dt-char-ok">${escapeHtml(uc)}</span>`;
            targetHtml += `<span class="dt-char-ok">${escapeHtml(tc)}</span>`;
        } else {
            if (uc) userHtml += `<span class="dt-char-err">${escapeHtml(uc)}</span>`;
            if (tc) targetHtml += `<span class="dt-char-miss">${escapeHtml(tc)}</span>`;
        }
    }
    return { userHtml, targetHtml };
}

window.startDictationMode = function(topicId, customWords = null, customTitle = null) {
    const isVirtual = topicId === '__wrong_notebook__';
    const topic = isVirtual ? null : state.appTopics.find(t => t.id === topicId);
    const sourceWords = customWords || topic?.words || [];
    if ((!topic && !isVirtual) || sourceWords.length === 0) {
        showToast('Chủ đề này chưa có từ vựng để luyện nghe chép chính tả!', 'error');
        return;
    }

    window.currentTopicId = topicId;
    const displayTitle = customTitle || (topic ? topic.title : 'Sổ tay Từ hay sai');
    document.getElementById('dt-topic-title').textContent = displayTitle;

    state.dtState = {
        queue: [...sourceWords].sort(() => Math.random() - 0.5),
        sourceAll: [...sourceWords],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        answered: false,
        showMeaning: false,
        showBlanks: false,
        isFullRun: !customWords && !isVirtual,
        topicTitle: displayTitle,
        isVirtualNotebook: isVirtual
    };

    document.getElementById('dt-card-container')?.classList.remove('hidden');
    document.getElementById('dt-summary-container')?.classList.add('hidden');
    navigateTo('dictation');
    updateSfxUI();
    resetReviewTimerUI('dt-timer');
    renderDictationQuestion();
    beginDictationSession(Boolean(customWords));
};

window.beginDictationSession = function(isRetry = false) {
    const base = state.dtState.sourceAll || [];
    if (base.length === 0) return;
    clearDictationAutoNextTimer();

    state.dtState.queue = [...base].sort(() => Math.random() - 0.5);
    state.dtState.started = false;
    state.dtState.currentIndex = 0;
    state.dtState.score = 0;
    state.dtState.wrongWords = [];
    state.dtState.answered = false;
    state.dtState.showMeaning = false;
    state.dtState.showBlanks = false;

    document.getElementById('dt-card-container')?.classList.remove('hidden');
    document.getElementById('dt-summary-container')?.classList.add('hidden');
    resetReviewTimerUI('dt-timer');
    renderDictationQuestion();

    runReviewCountdownIntro({
        modeLabel: `Nghe & Chép chính tả${isRetry ? ' · Ôn từ sai' : ''} · ${state.dtState.queue.length} từ`,
        topicTitle: state.dtState.topicTitle || 'Nghe chép chính tả',
        onComplete: () => {
            if (state.currentView !== 'dictation') return;
            state.dtState.started = true;
            startReviewTimer('dt-timer');
            renderDictationQuestion();
            speakDictationWord(1.0);
        }
    });
};

window.speakDictationWord = function(rate = 1.0) {
    const w = state.dtState.queue[state.dtState.currentIndex];
    if (!w) return;
    speakWord(w, rate);
    const wave = document.getElementById('dt-audio-wave');
    if (wave) {
        wave.classList.add('is-speaking');
        setTimeout(() => wave.classList.remove('is-speaking'), rate < 0.9 ? 1600 : 1100);
    }
};

window.toggleDictationMeaning = function() {
    if (!state.dtState.started) return;
    state.dtState.showMeaning = !state.dtState.showMeaning;
    const w = state.dtState.queue[state.dtState.currentIndex];
    const box = document.getElementById('dt-meaning-hint');
    if (box && w) {
        box.textContent = state.dtState.showMeaning ? `Nghĩa: ${w.vi}${w.pos ? ` (${w.pos})` : ''}` : '';
        box.classList.toggle('hidden', !state.dtState.showMeaning);
    }
};

window.toggleDictationBlanks = function() {
    if (!state.dtState.started) return;
    state.dtState.showBlanks = !state.dtState.showBlanks;
    const w = state.dtState.queue[state.dtState.currentIndex];
    const box = document.getElementById('dt-blanks-hint');
    if (box && w) {
        const pattern = String(w.en || '').split('').map((ch, i) => {
            if (ch === ' ') return '   ';
            if (i === 0) return ch;
            return '_';
        }).join(' ');
        box.textContent = state.dtState.showBlanks ? `Gợi ý (${w.en.length} ký tự): ${pattern}` : '';
        box.classList.toggle('hidden', !state.dtState.showBlanks);
    }
};

export function renderDictationQuestion() {
    clearDictationAutoNextTimer();
    const total = state.dtState.queue.length;
    document.getElementById('dt-total-num').textContent = total;
    document.getElementById('dt-score-num').textContent = state.dtState.score;

    const inp = document.getElementById('dt-word-input');
    const fb = document.getElementById('dt-feedback');
    const submitBtn = document.getElementById('dt-submit-btn');
    const nextBtn = document.getElementById('dt-next-btn');
    const meaningEl = document.getElementById('dt-meaning-hint');
    const blanksEl = document.getElementById('dt-blanks-hint');

    fb.classList.add('hidden');
    nextBtn.classList.add('hidden');
    if (meaningEl) { meaningEl.classList.add('hidden'); meaningEl.textContent = ''; }
    if (blanksEl) { blanksEl.classList.add('hidden'); blanksEl.textContent = ''; }
    state.dtState.showMeaning = false;
    state.dtState.showBlanks = false;

    if (!state.dtState.started) {
        document.getElementById('dt-current-num').textContent = 0;
        document.getElementById('dt-progress-bar').style.width = '0%';
        inp.value = '';
        inp.disabled = true;
        submitBtn.disabled = true;
        submitBtn.classList.remove('hidden');
        return;
    }

    document.getElementById('dt-current-num').textContent = state.dtState.currentIndex + 1;
    document.getElementById('dt-progress-bar').style.width = `${Math.round((state.dtState.currentIndex / total) * 100)}%`;

    inp.value = '';
    inp.disabled = false;
    inp.className = 'w-full px-4 py-3.5 rounded-2xl border-2 border-slate-200 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 outline-none text-lg font-bold font-mono text-center tracking-wide transition-all';
    inp.focus();

    submitBtn.disabled = false;
    submitBtn.classList.remove('hidden');
    state.dtState.answered = false;
}

window.handleDictationSubmit = function(e) {
    e.preventDefault();
    if (!state.dtState.started || state.dtState.answered) return;
    const inp = document.getElementById('dt-word-input');
    const userAns = normalizeAnswer(inp.value);
    if (!userAns) {
        speakDictationWord(1.0);
        return;
    }

    const w = state.dtState.queue[state.dtState.currentIndex];
    const expectedNorm = normalizeAnswer(w.en);
    const isCorrect = userAns === expectedNorm;

    state.dtState.answered = true;
    inp.disabled = true;

    const fb = document.getElementById('dt-feedback');
    fb.classList.remove('hidden');

    if (isCorrect) {
        state.dtState.score++;
        playSfx('correct');
        document.getElementById('dt-score-num').textContent = state.dtState.score;
        inp.classList.add('border-emerald-500', 'bg-emerald-50/50', 'text-emerald-800');
        fb.className = 'p-4 rounded-2xl text-sm bg-emerald-50 text-emerald-800 border border-emerald-200 space-y-1';
        fb.innerHTML = `
            <div class="font-extrabold"><i class="fa-solid fa-circle-check text-emerald-600 mr-1.5"></i>Chính xác hoàn toàn!</div>
            <div><b class="text-slate-900">${escapeHtml(w.en)}</b> ${w.phonetic ? `<span class="font-mono text-xs text-brand-700 ml-1">${escapeHtml(w.phonetic)}</span>` : ''} — ${escapeHtml(w.vi)}</div>
        `;
    } else {
        playSfx('wrong');
        state.dtState.wrongWords.push(w);
        inp.classList.add('border-rose-500', 'bg-rose-50/50', 'text-rose-800');
        const diff = buildCharDiffHtml(inp.value, w.en);
        fb.className = 'p-4 rounded-2xl text-sm bg-rose-50 text-rose-800 border border-rose-200 space-y-2 text-left';
        fb.innerHTML = `
            <div class="font-extrabold"><i class="fa-solid fa-circle-xmark text-rose-600 mr-1.5"></i>Chưa khớp chính tả!</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div class="p-2.5 rounded-xl bg-white border border-rose-200/80">
                    <div class="text-[10px] font-bold uppercase text-slate-400 mb-0.5">Bạn đã gõ:</div>
                    <div class="font-mono text-sm font-bold tracking-wider">${diff.userHtml}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-white border border-emerald-200/80">
                    <div class="text-[10px] font-bold uppercase text-emerald-600 mb-0.5">Đáp án chuẩn:</div>
                    <div class="font-mono text-sm font-bold tracking-wider">${diff.targetHtml}</div>
                </div>
            </div>
            <div class="text-xs text-slate-700">Nghĩa: <b>${escapeHtml(w.vi)}</b> ${w.phonetic ? `<span class="font-mono text-brand-600 ml-1">${escapeHtml(w.phonetic)}</span>` : ''}</div>
        `;
    }

    document.getElementById('dt-submit-btn').classList.add('hidden');
    const nextBtn = document.getElementById('dt-next-btn');
    nextBtn.classList.remove('hidden');
    nextBtn.innerHTML = state.dtState.currentIndex >= state.dtState.queue.length - 1
        ? 'Xem kết quả <i class="fa-solid fa-flag-checkered ml-1.5"></i>'
        : 'Từ tiếp theo <i class="fa-solid fa-arrow-right ml-1.5"></i>';
    nextBtn.focus();
};

window.nextDictationQuestion = function() {
    clearDictationAutoNextTimer();
    if (state.dtState.currentIndex < state.dtState.queue.length - 1) {
        state.dtState.currentIndex++;
        renderDictationQuestion();
        speakDictationWord(1.0);
    } else {
        const durationSec = stopReviewTimer();
        const total = state.dtState.queue.length;
        const acc = total > 0 ? Math.round((state.dtState.score / total) * 100) : 0;
        const points = computeReviewPoints(state.dtState.score, total, durationSec);
        playSfx('victory', acc >= 80 ? 'high' : 'normal');

        recordReviewHistory('Nghe chép chính tả', state.dtState.score, total, state.dtState.wrongWords, {
            durationSec,
            points,
            modeKey: 'dictation',
            isFullRun: state.dtState.isFullRun !== false,
            topicTitle: state.dtState.topicTitle
        }).then((savedEntry) => {
            if (!state.dtState.isVirtualNotebook) {
                window.renderInlineTopicLeaderboard?.('dt-leaderboard-box', currentTopicId, 'dictation', savedEntry);
            } else {
                const lb = document.getElementById('dt-leaderboard-box');
                if (lb) lb.innerHTML = '';
            }
        });

        document.getElementById('dt-progress-bar').style.width = '100%';
        document.getElementById('dt-card-container').classList.add('hidden');
        document.getElementById('dt-summary-container').classList.remove('hidden');
        document.getElementById('dt-summary-msg').textContent = `Bạn đã nghe và chép chính xác ${state.dtState.score}/${total} từ tiếng Anh!`;
        document.getElementById('dt-sum-acc').textContent = acc + '%';
        document.getElementById('dt-sum-time').textContent = formatDurationShort(durationSec);
        document.getElementById('dt-sum-points').textContent = points.toLocaleString('vi-VN') + ' đ';

        const wrongSec = document.getElementById('dt-wrong-section');
        const retryBtn = document.getElementById('dt-retry-wrong-btn');
        if (state.dtState.wrongWords.length > 0) {
            wrongSec.classList.remove('hidden');
            retryBtn.classList.remove('hidden');
            document.getElementById('dt-wrong-list').innerHTML = state.dtState.wrongWords.map(w => `
                <div class="p-3 rounded-xl bg-rose-50/70 border border-rose-100 flex items-center justify-between text-sm">
                    <div>
                        <span class="font-bold text-slate-900">${escapeHtml(w.en)}</span>
                        <span class="text-slate-400 mx-1.5">—</span>
                        <span class="text-slate-700">${escapeHtml(w.vi)}</span>
                    </div>
                    <button type="button" onclick="speakText('${escapeJs(w.en)}', 0.72)" class="text-sky-600 hover:text-sky-700 px-2 py-1 rounded-lg bg-white border border-sky-200 text-xs font-bold">
                        <i class="fa-solid fa-volume-high mr-1"></i>Nghe chậm
                    </button>
                </div>
            `).join('');
        } else {
            wrongSec.classList.add('hidden');
            retryBtn.classList.add('hidden');
        }
    }
};

window.retryWrongDictationWords = function() {
    if (state.dtState.wrongWords.length > 0) {
        startDictationMode(currentTopicId, [...state.dtState.wrongWords], state.dtState.topicTitle);
    }
};

// ============================================================
// 9G. KIỂM TRA PHÁT ÂM BẰNG MICRO (WEB SPEECH API + PHONETIC ENGINE + INTRO 5-1)
// ============================================================
let activeSpeechRec = null;
let micStartDelayTimer = null;
let quickMicWordObj = null;

export function getSpeechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function getSpeechGrammarListCtor() {
    return window.SpeechGrammarList || window.webkitSpeechGrammarList || null;
}

const DIGIT_TO_EN_WORD = {
    '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four',
    '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine',
    '10': 'ten', '11': 'eleven', '12': 'twelve', '13': 'thirteen', '14': 'fourteen',
    '15': 'fifteen', '16': 'sixteen', '17': 'seventeen', '18': 'eighteen', '19': 'nineteen',
    '20': 'twenty', '30': 'thirty', '40': 'forty', '50': 'fifty',
    '60': 'sixty', '70': 'seventy', '80': 'eighty', '90': 'ninety',
    '100': 'hundred', '1000': 'thousand',
    '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', '5th': 'fifth',
    '6th': 'sixth', '7th': 'seventh', '8th': 'eighth', '9th': 'ninth', '10th': 'tenth'
};

// Nhóm từ đồng âm tiếng Anh phổ biến (Web Speech API rất hay trả về từ đồng âm khi đọc từ đơn)
const HOMOPHONE_GROUPS = [
    ['right', 'write', 'rite', 'wright'],
    ['know', 'no'],
    ['knew', 'new', 'gnu'],
    ['see', 'sea'],
    ['two', 'to', 'too'],
    ['buy', 'by', 'bye'],
    ['eight', 'ate'],
    ['for', 'four', 'fore'],
    ['one', 'won'],
    ['hour', 'our'],
    ['wait', 'weight'],
    ['meet', 'meat'],
    ['peace', 'piece'],
    ['whole', 'hole'],
    ['week', 'weak'],
    ['son', 'sun'],
    ['flower', 'flour'],
    ['weather', 'whether'],
    ['knight', 'night'],
    ['hear', 'here'],
    ['there', 'their', 'theyre'],
    ['where', 'wear', 'ware'],
    ['read', 'red', 'reed'],
    ['break', 'brake'],
    ['mail', 'male'],
    ['tail', 'tale'],
    ['pair', 'pear', 'pare'],
    ['plain', 'plane'],
    ['steal', 'steel'],
    ['blue', 'blew'],
    ['threw', 'through', 'thru'],
    ['wood', 'would'],
    ['road', 'rode'],
    ['sail', 'sale'],
    ['dear', 'deer'],
    ['bear', 'bare'],
    ['fair', 'fare'],
    ['hair', 'hare'],
    ['stare', 'stair'],
    ['eye', 'i'],
    ['be', 'bee'],
    ['hi', 'high'],
    ['sum', 'some'],
    ['way', 'weigh'],
    ['made', 'maid'],
    ['main', 'mane'],
    ['rain', 'reign', 'rein'],
    ['waste', 'waist'],
    ['scene', 'seen'],
    ['sent', 'cent', 'scent'],
    ['cell', 'sell'],
    ['die', 'dye'],
    ['flu', 'flew'],
    ['heal', 'heel'],
    ['idle', 'idol'],
    ['loan', 'lone'],
    ['morning', 'mourning'],
    ['none', 'nun'],
    ['pail', 'pale'],
    ['pause', 'paws'],
    ['pray', 'prey'],
    ['principal', 'principle'],
    ['profit', 'prophet'],
    ['role', 'roll'],
    ['root', 'route'],
    ['sight', 'site', 'cite'],
    ['sole', 'soul'],
    ['stationary', 'stationery'],
    ['suite', 'sweet'],
    ['toe', 'tow'],
    ['vain', 'vein', 'vane'],
    ['warn', 'worn'],
    ['your', 'youre'],
    ['its', 'it is'],
    ['dessert', 'desert']
];

const HOMOPHONE_CANON_MAP = new Map();
HOMOPHONE_GROUPS.forEach((grp, gIdx) => {
    const canon = `h${gIdx}`;
    grp.forEach(w => HOMOPHONE_CANON_MAP.set(w, canon));
});

export function cleanSpeechString(str) {
    const raw = String(str || '')
        .toLowerCase()
        .replace(/[\u2018\u2019']/g, '')
        .replace(/[^a-z0-9\s-]/g, ' ')
        .replace(/[-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!raw) return '';
    return raw.split(' ').map(tok => DIGIT_TO_EN_WORD[tok] || tok).join(' ');
}

export function extractTargetVariants(rawTarget) {
    // Bỏ ghi chú trong ngoặc (...) và phiên âm /.../ trước khi tách các biến thể ngăn bằng / hoặc ;
    const stripped = String(rawTarget || '')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\/[^/\s]+\//g, ' ')
        .trim();
    const parts = stripped
        .split(/\s*[;/]\s*/)
        .map(p => cleanSpeechString(p))
        .filter(Boolean);
    const fullClean = cleanSpeechString(stripped);
    if (fullClean && !parts.includes(fullClean)) parts.unshift(fullClean);
    return parts.length > 0 ? parts : (cleanSpeechString(rawTarget) ? [cleanSpeechString(rawTarget)] : []);
}

export function englishPhoneticToken(word) {
    const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return '';
    if (HOMOPHONE_CANON_MAP.has(w)) return HOMOPHONE_CANON_MAP.get(w);

    let s = w;
    // Chuẩn hóa phụ âm câm & cụm chữ phát âm giống nhau trong tiếng Anh
    s = s.replace(/^(kn|gn|pn|ae|wr)/, m => (m === 'wr' ? 'r' : m.slice(1)));
    s = s.replace(/^wh/, 'w');
    s = s.replace(/^x/, 's');
    s = s.replace(/mb$/, 'm');
    s = s.replace(/ght/g, 't');
    s = s.replace(/igh/g, 'i');
    s = s.replace(/ph/g, 'f');
    s = s.replace(/ck/g, 'k');
    s = s.replace(/qu/g, 'kw');
    s = s.replace(/(tion|sion|cian)/g, 'Xn');
    s = s.replace(/(sh|ch|tch)/g, 'X');
    s = s.replace(/th/g, '0');
    s = s.replace(/dge/g, 'j');
    s = s.replace(/c(?=[eiy])/g, 's');
    s = s.replace(/c/g, 'k');
    s = s.replace(/q/g, 'k');
    s = s.replace(/gh(?=[aeiou])/g, 'g');
    s = s.replace(/gh/g, '');
    s = s.replace(/z/g, 's');
    s = s.replace(/v/g, 'f');
    // Bỏ e câm cuối từ (nếu từ > 3 chữ cái)
    if (s.length > 3 && s.endsWith('e') && !s.endsWith('ee')) {
        s = s.slice(0, -1);
    }
    // Gom cụm nguyên âm & phụ âm lặp
    s = s.replace(/[aeiouy]+/g, 'a');
    s = s.replace(/(.)\1+/g, '$1');
    return s;
}

export function englishPhoneticPhrase(cleanPhrase) {
    return String(cleanPhrase || '')
        .split(' ')
        .filter(Boolean)
        .map(englishPhoneticToken)
        .join(' ');
}

export function levenshteinDistance(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        }
    }
    return dp[m][n];
}

function pairSimilarityScore(candClean, targetClean) {
    if (!candClean || !targetClean) return 0;
    if (candClean === targetClean) return 100;

    // 1. So khớp theo âm vị + nhóm từ đồng âm
    const candPh = englishPhoneticPhrase(candClean);
    const targPh = englishPhoneticPhrase(targetClean);
    if (candPh && targPh && candPh === targPh) return 98;

    // 2. So khớp khoảng cách ký tự chuẩn
    const dist = levenshteinDistance(candClean, targetClean);
    const maxL = Math.max(candClean.length, targetClean.length);
    const textSim = Math.max(0, Math.round((1 - dist / maxL) * 100));

    // 3. So khớp khoảng cách âm vị (đỡ bị phạt nặng khi sai chính tả nhưng đọc gần giống)
    let phonSim = 0;
    if (candPh && targPh) {
        const pDist = levenshteinDistance(candPh, targPh);
        const pMax = Math.max(candPh.length, targPh.length);
        phonSim = Math.max(0, Math.round((1 - pDist / pMax) * 94));
    }

    // 4. Bỏ qua hậu tố nhỏ (VD: đọc "schedule" mà máy nghe thành "schedules")
    let stemBonus = 0;
    if (candClean === targetClean + 's' || candClean === targetClean + 'es' || candClean === targetClean + 'ed' ||
        targetClean === candClean + 's' || targetClean === candClean + 'es') {
        stemBonus = 92;
    }

    return Math.max(textSim, phonSim, stemBonus);
}

export function scorePronunciationMatch(alternatives, targetWord) {
    const targetVariants = extractTargetVariants(targetWord);
    if (targetVariants.length === 0) return { score: 0, bestTranscript: '', passed: false, alternatives: [] };

    const uniqueAlts = Array.from(new Set(
        (alternatives || []).map(a => String(a || '').trim()).filter(Boolean)
    ));

    let bestScore = 0;
    let bestTranscript = uniqueAlts[0] || '';

    for (const raw of uniqueAlts) {
        const cleaned = cleanSpeechString(raw);
        if (!cleaned) continue;
        const candTokens = cleaned.split(' ').filter(Boolean);

        for (const targetClean of targetVariants) {
            const targTokens = targetClean.split(' ').filter(Boolean);
            let sc = pairSimilarityScore(cleaned, targetClean);

            // Nếu máy nghe thừa từ đệm xung quanh (VD: "uh appreciate" hoặc "the schedule") -> trượt cửa sổ lấy cụm khớp nhất
            if (candTokens.length > targTokens.length) {
                const winSize = targTokens.length;
                for (let start = 0; start <= candTokens.length - winSize; start++) {
                    const sub = candTokens.slice(start, start + winSize).join(' ');
                    const subSc = Math.min(97, pairSimilarityScore(sub, targetClean));
                    if (subSc > sc) sc = subSc;
                }
            }

            if (sc > bestScore) {
                bestScore = sc;
                bestTranscript = raw;
            }
        }
    }

    return {
        score: bestScore,
        bestTranscript,
        passed: bestScore >= 70,
        alternatives: uniqueAlts.slice(0, 4)
    };
}

export function stopPronunciationMic(keepResult = false) {
    clearTimeout(micStartDelayTimer);
    micStartDelayTimer = null;
    if (activeSpeechRec) {
        try {
            if (!keepResult) activeSpeechRec.onend = null;
            activeSpeechRec.abort();
        } catch (e) {}
        activeSpeechRec = null;
    }
    if (state.prState) state.prState.listening = false;
    document.getElementById('pr-mic-btn')?.classList.remove('is-listening');
    document.getElementById('qm-mic-btn')?.classList.remove('is-listening');
    window.setChillMusicMicMute?.(false);
}

window.setPronunciationAccent = function(lang) {
    setSpeechAccent(lang);
    showToast(lang === 'en-GB' ? 'Đã chuyển sang giọng Anh - Anh (en-GB)' : 'Đã chuyển sang giọng Anh - Mỹ (en-US)', 'info');
};

window.startPronunciationMode = function(topicId, customWords = null, customTitle = null) {
    const isVirtual = topicId === '__wrong_notebook__';
    const topic = isVirtual ? null : state.appTopics.find(t => t.id === topicId);
    const sourceWords = customWords || topic?.words || [];
    if ((!topic && !isVirtual) || sourceWords.length === 0) {
        showToast('Chủ đề này chưa có từ vựng để luyện phát âm!', 'error');
        return;
    }

    stopPronunciationMic();
    window.currentTopicId = topicId;
    const displayTitle = customTitle || (topic ? topic.title : 'Sổ tay Từ hay sai');
    document.getElementById('pr-topic-title').textContent = displayTitle;

    state.prState = {
        queue: [...sourceWords],
        sourceAll: [...sourceWords],
        started: false,
        currentIndex: 0,
        score: 0,
        wrongWords: [],
        listening: false,
        results: {},
        isFullRun: !customWords && !isVirtual,
        topicTitle: displayTitle,
        isVirtualNotebook: isVirtual
    };

    document.getElementById('pr-card-container')?.classList.remove('hidden');
    document.getElementById('pr-summary-container')?.classList.add('hidden');
    navigateTo('pronunciation');
    updateSfxUI();
    setSpeechAccent(state.speechAccent || 'en-US');
    resetReviewTimerUI('pr-timer');
    renderPronunciationQuestion();
    beginPronunciationSession(Boolean(customWords));
};

window.beginPronunciationSession = function(isRetry = false) {
    const base = state.prState.sourceAll || [];
    if (base.length === 0) return;
    stopPronunciationMic();

    state.prState.queue = [...base].sort(() => Math.random() - 0.5);
    state.prState.started = false;
    state.prState.currentIndex = 0;
    state.prState.score = 0;
    state.prState.wrongWords = [];
    state.prState.listening = false;
    state.prState.results = {};

    document.getElementById('pr-card-container')?.classList.remove('hidden');
    document.getElementById('pr-summary-container')?.classList.add('hidden');
    resetReviewTimerUI('pr-timer');
    renderPronunciationQuestion();

    runReviewCountdownIntro({
        modeLabel: `Luyện phát âm Micro${isRetry ? ' · Ôn từ chưa đạt' : ''} · ${state.prState.queue.length} từ`,
        topicTitle: state.prState.topicTitle || 'Luyện phát âm',
        onComplete: () => {
            if (state.currentView !== 'pronunciation') return;
            state.prState.started = true;
            startReviewTimer('pr-timer');
            renderPronunciationQuestion();
        }
    });
};

export function renderPronunciationQuestion() {
    stopPronunciationMic();
    const pr = state.prState;
    const total = pr.queue.length;
    if (total === 0) return;

    const micBtn = document.getElementById('pr-mic-btn');
    const nextBtn = document.getElementById('pr-next-btn');
    const resBox = document.getElementById('pr-result-box');
    const statusEl = document.getElementById('pr-mic-status');
    const hasSupport = Boolean(getSpeechRecognitionCtor());

    document.getElementById('pr-total-num').textContent = total;
    document.getElementById('pr-score-num').textContent = pr.score;
    setSpeechAccent(state.speechAccent || 'en-US');

    if (!pr.started) {
        document.getElementById('pr-current-num').textContent = 0;
        document.getElementById('pr-progress-bar').style.width = '0%';
        document.getElementById('pr-word-display').textContent = 'Đang chuẩn bị...';
        document.getElementById('pr-phonetic-display')?.classList.add('hidden');
        document.getElementById('pr-pos-badge')?.classList.add('hidden');
        document.getElementById('pr-meaning-display').textContent = '';
        if (micBtn) micBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        if (resBox) resBox.classList.add('hidden');
        if (statusEl) statusEl.textContent = 'Sẵn sàng đọc to khi đếm ngược kết thúc...';
        return;
    }

    const w = pr.queue[pr.currentIndex];
    const res = pr.results[pr.currentIndex] || null;

    if (micBtn) micBtn.disabled = false;
    if (nextBtn) nextBtn.disabled = false;

    document.getElementById('pr-current-num').textContent = pr.currentIndex + 1;
    document.getElementById('pr-progress-bar').style.width = `${Math.round((pr.currentIndex / total) * 100)}%`;

    document.getElementById('pr-word-display').textContent = w.en || '';
    const phonEl = document.getElementById('pr-phonetic-display');
    if (phonEl) {
        phonEl.textContent = w.phonetic || '';
        phonEl.classList.toggle('hidden', !w.phonetic);
    }
    const posEl = document.getElementById('pr-pos-badge');
    if (posEl) {
        posEl.textContent = w.pos || '';
        posEl.classList.toggle('hidden', !w.pos);
    }
    document.getElementById('pr-meaning-display').textContent = w.vi || '';

    const warnEl = document.getElementById('pr-browser-warning');
    if (warnEl) warnEl.classList.toggle('hidden', hasSupport);

    if (statusEl) {
        statusEl.textContent = hasSupport
            ? 'Bấm nút Micro (nhạc nền sẽ tự tạm tắt để thu âm rõ) rồi đọc to từ tiếng Anh'
            : 'Trình duyệt hiện tại chưa hỗ trợ nhận diện giọng nói (hãy dùng Chrome / Edge / Safari).';
    }

    if (res && resBox) {
        const cls = res.score >= 90
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : (res.score >= 70 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-rose-50 border-rose-200 text-rose-800');
        const label = res.score >= 90 ? 'Phát âm rất chuẩn!' : (res.score >= 70 ? 'Đạt chuẩn, tốt lắm!' : 'Chưa khớp lắm — hãy bấm Nghe mẫu rồi đọc lại nhé!');
        resBox.className = `p-4 rounded-2xl border text-sm space-y-1.5 ${cls}`;
        resBox.classList.remove('hidden');
        resBox.innerHTML = `
            <div class="flex items-center justify-between gap-2">
                <span class="font-extrabold"><i class="fa-solid ${res.passed ? 'fa-circle-check' : 'fa-rotate-right'} mr-1.5"></i>${label}</span>
                <span class="px-2.5 py-0.5 rounded-full bg-white/80 font-mono font-black text-xs">${res.score}%</span>
            </div>
            <div class="text-xs opacity-90">Hệ thống nghe được: <b>“${escapeHtml(res.bestTranscript || '...')}”</b></div>
            ${!res.passed ? `<div class="text-[11px] opacity-80">Mẹo: Nói gần micro, phát âm rõ trọng âm & âm cuối, hoặc thử đổi sang giọng Mỹ / Anh ở trên.</div>` : ''}
        `;
    } else if (resBox) {
        resBox.classList.add('hidden');
    }

    if (nextBtn) {
        nextBtn.innerHTML = pr.currentIndex >= total - 1
            ? 'Hoàn thành <i class="fa-solid fa-flag-checkered ml-1.5"></i>'
            : 'Từ tiếp theo <i class="fa-solid fa-arrow-right ml-1.5"></i>';
    }
}

window.speakPronunciationSample = function(rate = 1.0) {
    const w = state.prState.queue[state.prState.currentIndex];
    if (w) speakWord(w, rate);
};

function createConfiguredRecognizer(targetWordText) {
    const SR = getSpeechRecognitionCtor();
    if (!SR) return null;
    const rec = new SR();
    rec.lang = state.speechAccent || 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 10;
    rec.continuous = false;

    // Gợi ý từ mục tiêu qua SpeechGrammarList nếu trình duyệt hỗ trợ
    try {
        const SGL = getSpeechGrammarListCtor();
        if (SGL) {
            const variants = extractTargetVariants(targetWordText);
            if (variants.length > 0) {
                const grammar = `#JSGF V1.0; grammar vocab; public <word> = ${variants.join(' | ')};`;
                const list = new SGL();
                list.addFromString(grammar, 1);
                rec.grammars = list;
            }
        }
    } catch (e) {}
    return rec;
}

window.togglePronunciationMic = function() {
    if (!state.prState.started) return;
    const SR = getSpeechRecognitionCtor();
    if (!SR) {
        showToast('Trình duyệt của bạn chưa hỗ trợ nhận diện giọng nói. Hãy mở bằng Chrome hoặc Edge!', 'error');
        return;
    }

    // Nếu đang nghe mà bấm lại nút Micro -> dừng gọn để chấm ngay những gì vừa nói
    if (state.prState.listening && activeSpeechRec) {
        try { activeSpeechRec.stop(); } catch (e) { stopPronunciationMic(); }
        return;
    }

    const w = state.prState.queue[state.prState.currentIndex];
    if (!w) return;

    // Tắt hẳn mọi âm thanh phát mẫu & nhạc nền Chill trước khi mở Micro để chống vọng âm
    stopAllSpeechAudio();
    window.setChillMusicMicMute?.(true);

    const statusEl = document.getElementById('pr-mic-status');
    document.getElementById('pr-mic-btn')?.classList.add('is-listening');
    state.prState.listening = true;
    if (statusEl) statusEl.innerHTML = '<span class="text-rose-600 font-bold"><i class="fa-solid fa-wave-square mr-1 animate-pulse"></i>Đang lắng nghe... hãy đọc rõ từ tiếng Anh!</span>';

    clearTimeout(micStartDelayTimer);
    micStartDelayTimer = setTimeout(() => {
        if (!state.prState.listening || state.currentView !== 'pronunciation') {
            window.setChillMusicMicMute?.(false);
            return;
        }
        try {
            const rec = createConfiguredRecognizer(w.en);
            activeSpeechRec = rec;

            let gotFinal = false;
            let lastInterimAlts = [];
            let hadError = false;

            const finalizeWithAlts = (altsList) => {
                if (gotFinal) return;
                gotFinal = true;
                const scored = scorePronunciationMatch(altsList, w.en);
                const prev = state.prState.results[state.prState.currentIndex];
                const wasPassed = Boolean(prev?.passed);
                state.prState.results[state.prState.currentIndex] = scored;

                if (scored.passed && !wasPassed) {
                    state.prState.score++;
                }
                stopPronunciationMic();
                playSfx(scored.passed ? 'correct' : 'wrong');
                recordStudyActivity(1);
                renderPronunciationQuestion();
            };

            rec.onresult = (event) => {
                const allAlts = [];
                let isFinalChunk = false;
                for (let rIdx = event.resultIndex; rIdx < event.results.length; rIdx++) {
                    const resObj = event.results[rIdx];
                    if (resObj.isFinal) isFinalChunk = true;
                    for (let i = 0; i < resObj.length; i++) {
                        if (resObj[i].transcript) allAlts.push(resObj[i].transcript);
                    }
                }
                if (allAlts.length > 0) {
                    lastInterimAlts = Array.from(new Set([...allAlts, ...lastInterimAlts]));
                }
                if (!isFinalChunk) {
                    if (statusEl) statusEl.innerHTML = `<span class="text-brand-600 font-semibold">Đang nghe: “${escapeHtml(allAlts[0] || '')}”...</span>`;
                    // Nếu bản tạm đã khớp 100% -> chốt ngay siêu nhạy!
                    const quickCheck = scorePronunciationMatch(allAlts, w.en);
                    if (quickCheck.score >= 95) {
                        finalizeWithAlts(allAlts);
                    }
                    return;
                }
                finalizeWithAlts(lastInterimAlts.length > 0 ? lastInterimAlts : allAlts);
            };

            rec.onerror = (ev) => {
                if (ev.error === 'aborted' && gotFinal) return;
                hadError = true;
                if (lastInterimAlts.length > 0 && (ev.error === 'no-speech' || ev.error === 'aborted')) {
                    finalizeWithAlts(lastInterimAlts);
                    return;
                }
                stopPronunciationMic();
                const msgMap = {
                    'not-allowed': 'Bạn chưa cấp quyền Micro cho trình duyệt!',
                    'no-speech': 'Không nghe thấy giọng nói nào, hãy bấm Micro và đọc to hơn nhé.',
                    'audio-capture': 'Không tìm thấy Micro trên thiết bị của bạn.',
                    'network': 'Mất kết nối mạng tới dịch vụ nhận diện giọng nói.'
                };
                const msg = msgMap[ev.error] || `Lỗi nhận diện giọng nói (${ev.error}). Hãy thử lại!`;
                if (statusEl) statusEl.textContent = msg;
                if (ev.error !== 'aborted') showToast(msg, 'error');
            };

            rec.onend = () => {
                if (!gotFinal && !hadError && lastInterimAlts.length > 0) {
                    finalizeWithAlts(lastInterimAlts);
                    return;
                }
                state.prState.listening = false;
                document.getElementById('pr-mic-btn')?.classList.remove('is-listening');
                activeSpeechRec = null;
                window.setChillMusicMicMute?.(false);
                if (!gotFinal && !hadError && statusEl) {
                    statusEl.textContent = 'Chưa nghe rõ giọng đọc — bấm Micro để thử lại nhé.';
                }
            };

            rec.start();
        } catch (err) {
            stopPronunciationMic();
            showToast('Không thể khởi động Micro. Vui lòng kiểm tra quyền Micro của trình duyệt!', 'error');
        }
    }, 180);
};

window.nextPronunciationWord = function() {
    if (!state.prState.started) return;
    stopPronunciationMic();
    const pr = state.prState;
    const curW = pr.queue[pr.currentIndex];
    const curRes = pr.results[pr.currentIndex];
    if (curW && (!curRes || !curRes.passed)) {
        if (!pr.wrongWords.some(x => x.en === curW.en)) {
            pr.wrongWords.push(curW);
        }
    }

    if (pr.currentIndex < pr.queue.length - 1) {
        pr.currentIndex++;
        renderPronunciationQuestion();
    } else {
        const durationSec = stopReviewTimer();
        const total = pr.queue.length;
        const acc = total > 0 ? Math.round((pr.score / total) * 100) : 0;
        const points = computeReviewPoints(pr.score, total, durationSec);
        playSfx('victory', acc >= 80 ? 'high' : 'normal');

        recordReviewHistory('Luyện phát âm Micro', pr.score, total, pr.wrongWords, {
            durationSec,
            points,
            modeKey: 'pronunciation',
            isFullRun: pr.isFullRun !== false,
            topicTitle: pr.topicTitle
        }).then((savedEntry) => {
            if (!pr.isVirtualNotebook) {
                window.renderInlineTopicLeaderboard?.('pr-leaderboard-box', currentTopicId, 'pronunciation', savedEntry);
            } else {
                const lb = document.getElementById('pr-leaderboard-box');
                if (lb) lb.innerHTML = '';
            }
        });

        document.getElementById('pr-progress-bar').style.width = '100%';
        document.getElementById('pr-card-container').classList.add('hidden');
        document.getElementById('pr-summary-container').classList.remove('hidden');
        document.getElementById('pr-summary-msg').textContent = `Bạn đã phát âm đạt chuẩn ${pr.score}/${total} từ (${acc}%)!`;
        const accEl = document.getElementById('pr-sum-acc');
        const timeEl = document.getElementById('pr-sum-time');
        const ptsEl = document.getElementById('pr-sum-points');
        if (accEl) accEl.textContent = acc + '%';
        if (timeEl) timeEl.textContent = formatDurationShort(durationSec);
        if (ptsEl) ptsEl.textContent = points.toLocaleString('vi-VN') + ' đ';

        const wrongSec = document.getElementById('pr-wrong-section');
        const retryBtn = document.getElementById('pr-retry-wrong-btn');
        if (pr.wrongWords.length > 0) {
            wrongSec.classList.remove('hidden');
            retryBtn.classList.remove('hidden');
            document.getElementById('pr-wrong-list').innerHTML = pr.wrongWords.map(w => `
                <div class="p-3 rounded-xl bg-rose-50/70 border border-rose-100 flex items-center justify-between text-sm">
                    <div>
                        <span class="font-bold text-slate-900">${escapeHtml(w.en)}</span>
                        ${w.phonetic ? `<span class="font-mono text-xs text-brand-600 ml-1">${escapeHtml(w.phonetic)}</span>` : ''}
                        <span class="text-slate-400 mx-1.5">—</span>
                        <span class="text-slate-700">${escapeHtml(w.vi)}</span>
                    </div>
                    <button type="button" onclick="speakText('${escapeJs(w.en)}', 0.8)" class="text-emerald-600 hover:text-emerald-700 px-2 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-bold">
                        <i class="fa-solid fa-volume-high mr-1"></i>Nghe mẫu
                    </button>
                </div>
            `).join('');
        } else {
            wrongSec.classList.add('hidden');
            retryBtn.classList.add('hidden');
        }
    }
};

window.retryWrongPronunciationWords = function() {
    if (state.prState.wrongWords.length > 0) {
        startPronunciationMode(currentTopicId, [...state.prState.wrongWords], state.prState.topicTitle);
    }
};

// ---- Quick Single-Word Pronunciation Check Modal (từ nút Micro trên từng từ vựng) ----
window.openQuickMicCheck = function(en, vi = '', phonetic = '', audio = '') {
    stopPronunciationMic();
    quickMicWordObj = { en, vi, phonetic, audio };
    document.getElementById('qm-word').textContent = en;
    const phEl = document.getElementById('qm-phonetic');
    if (phEl) {
        phEl.textContent = phonetic;
        phEl.classList.toggle('hidden', !phonetic);
    }
    document.getElementById('qm-meaning').textContent = vi;
    const statusEl = document.getElementById('qm-status');
    const hasSupport = Boolean(getSpeechRecognitionCtor());
    if (statusEl) {
        statusEl.textContent = hasSupport
            ? 'Bấm nút Micro rồi đọc to từ tiếng Anh ở trên'
            : 'Trình duyệt chưa hỗ trợ nhận diện giọng nói (hãy dùng Chrome / Edge / Safari).';
    }
    document.getElementById('qm-result')?.classList.add('hidden');
    setSpeechAccent(state.speechAccent || 'en-US');
    document.getElementById('quick-mic-modal')?.classList.remove('hidden');
};

window.closeQuickMicModal = function() {
    stopPronunciationMic();
    closeModal('quick-mic-modal');
};

window.speakQuickMicSample = function(rate = 1.0) {
    if (quickMicWordObj) speakWord(quickMicWordObj, rate);
};

window.toggleQuickMicListen = function() {
    if (!quickMicWordObj) return;
    const SR = getSpeechRecognitionCtor();
    if (!SR) {
        showToast('Trình duyệt chưa hỗ trợ nhận diện giọng nói (hãy dùng Chrome / Edge)!', 'error');
        return;
    }
    if (activeSpeechRec) {
        try { activeSpeechRec.stop(); } catch (e) { stopPronunciationMic(); }
        return;
    }

    stopAllSpeechAudio();
    window.setChillMusicMicMute?.(true);

    document.getElementById('qm-mic-btn')?.classList.add('is-listening');
    const statusEl = document.getElementById('qm-status');
    const resEl = document.getElementById('qm-result');
    if (statusEl) statusEl.innerHTML = '<span class="text-rose-600 font-bold"><i class="fa-solid fa-wave-square mr-1 animate-pulse"></i>Đang lắng nghe...</span>';

    clearTimeout(micStartDelayTimer);
    micStartDelayTimer = setTimeout(() => {
        try {
            const rec = createConfiguredRecognizer(quickMicWordObj.en);
            activeSpeechRec = rec;
            let gotFinal = false;
            let lastInterimAlts = [];

            const finishQuick = (alts) => {
                if (gotFinal) return;
                gotFinal = true;
                const scored = scorePronunciationMatch(alts, quickMicWordObj.en);
                stopPronunciationMic();
                playSfx(scored.passed ? 'correct' : 'wrong');
                recordStudyActivity(1);
                if (statusEl) statusEl.textContent = 'Bấm Micro để đọc lại lần nữa';
                if (resEl) {
                    const cls = scored.score >= 90
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : (scored.score >= 70 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-rose-50 border-rose-200 text-rose-800');
                    resEl.className = `p-3.5 rounded-2xl border text-xs sm:text-sm space-y-1 ${cls}`;
                    resEl.classList.remove('hidden');
                    resEl.innerHTML = `
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-extrabold">${scored.score >= 90 ? 'Chuẩn xác!' : (scored.score >= 70 ? 'Đạt chuẩn!' : 'Thử đọc rõ hơn nhé!')}</span>
                            <span class="px-2 py-0.5 rounded-full bg-white font-mono font-black text-xs">${scored.score}%</span>
                        </div>
                        <div class="text-xs opacity-90">Nghe được: <b>“${escapeHtml(scored.bestTranscript || '...')}”</b></div>
                    `;
                }
            };

            rec.onresult = (event) => {
                const alts = [];
                let isFin = false;
                for (let rIdx = event.resultIndex; rIdx < event.results.length; rIdx++) {
                    const resObj = event.results[rIdx];
                    if (resObj.isFinal) isFin = true;
                    for (let i = 0; i < resObj.length; i++) {
                        if (resObj[i].transcript) alts.push(resObj[i].transcript);
                    }
                }
                if (alts.length > 0) lastInterimAlts = Array.from(new Set([...alts, ...lastInterimAlts]));
                if (!isFin) {
                    if (statusEl) statusEl.textContent = `Đang nghe: “${alts[0] || ''}”...`;
                    if (scorePronunciationMatch(alts, quickMicWordObj.en).score >= 95) finishQuick(alts);
                    return;
                }
                finishQuick(lastInterimAlts.length > 0 ? lastInterimAlts : alts);
            };

            rec.onerror = (ev) => {
                if (ev.error === 'aborted' && gotFinal) return;
                if (lastInterimAlts.length > 0 && ev.error === 'no-speech') {
                    finishQuick(lastInterimAlts);
                    return;
                }
                stopPronunciationMic();
                if (statusEl) statusEl.textContent = ev.error === 'not-allowed' ? 'Bạn chưa cấp quyền Micro!' : 'Chưa nghe rõ, hãy bấm Micro thử lại.';
            };

            rec.onend = () => {
                if (!gotFinal && lastInterimAlts.length > 0) {
                    finishQuick(lastInterimAlts);
                    return;
                }
                document.getElementById('qm-mic-btn')?.classList.remove('is-listening');
                activeSpeechRec = null;
                window.setChillMusicMicMute?.(false);
            };

            rec.start();
        } catch (err) {
            stopPronunciationMic();
            showToast('Không thể bật Micro. Hãy kiểm tra quyền truy cập Micro!', 'error');
        }
    }, 180);
};

window.renderMyTopics = renderMyTopics;
window.renderCommunityTopics = renderCommunityTopics;
window.renderTopicDetail = renderTopicDetail;
