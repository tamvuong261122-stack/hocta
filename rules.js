import {
    state, doc, setDoc, deleteDoc,
    appId, LS_KEYS, safeStorage, hasPerm, canUseFeedbackBubble, setSaveStatus,
    saveUserRuleQuizState, recordStudyActivity, recordAdminAuditLog, playSfx, speakText, closeModal, openConfirmModal, showToast, escapeHtml, escapeJs
} from './state.js';

// ============================================================
// 9D. ENGLISH GRAMMAR & PRONUNCIATION RULES
// ============================================================
state.activeRuleId = 'am-tiet';       // Luôn mở sẵn 1 bài để xem ngay bên cạnh mục lục
state.activeRuleGroupFilter = 'all';  // Lọc nhóm nhanh trên mobile
state.activeRuleDetailTab = 'theory'; // 'theory' | 'quiz'
state.ruleQuizViewMode = 'single';    // 'single' | 'all'
state.rulesSearchQuery = '';
state.rulesDisplayMode = 'lesson';    // 'lesson' | 'cheatsheet'
state.ruleQuizState = {};             // { [ruleId]: { answers: { [qIdx]: optIdx }, currentIdx: 0 } }

export const ENGLISH_RULES_DATA = [
    // ==================== PHẦN 1: PHÁT ÂM (01 → 05) ====================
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
                    {"text": "Meal", "sub": "Meal", "speak": "meal", "note": "1 âm tiết"},
                    {"text": "Order", "sub": "Or-der", "speak": "order", "note": "2 âm tiết"},
                    {"text": "Restaurant", "sub": "Res-tau-rant", "speak": "restaurant", "note": "3 âm tiết"},
                    {"text": "Reservation", "sub": "Re-ser-va-tion", "speak": "reservation", "note": "4 âm tiết"},
                    {"text": "Recommendation", "sub": "Re-com-men-da-tion", "speak": "recommendation", "note": "5 âm tiết"}
                ]
            },
            {
                "heading": "Bảng quy tắc phát âm & Hậu tố hay gặp",
                "rows": [
                    {"rule": "Danh từ & Tính từ (2 âm)", "detail": "Thường nhấn âm 1", "example": "order (OR-der) • table (TA-ble) • special (SPE-cial) • happy (HAP-py)"},
                    {"rule": "Động từ (2 âm)", "detail": "Thường nhấn âm 2", "example": "begin (be-GIN) • invite (in-VITE) • decide (de-CIDE) • review (re-VIEW)"},
                    {"rule": "Nhấn ngay trước đuôi", "detail": "-ic, -ial, -ion, -age, -ity", "example": "nation (NA-tion) • location (lo-CA-tion) • economic (e-co-NOM-ic) • ability (a-BI-li-ty)"},
                    {"rule": "Nhấn cách 2 âm từ đuôi lên", "detail": "-y, -cy, -ty, -phy, -gy, -al, -ate", "example": "family (FAM-i-ly) • photography (pho-TOG-ra-phy) • biology (bi-OL-o-gy)"},
                    {"rule": "Nhấn ngay chính đuôi đó", "detail": "-ee, -eer, -ese, -ique, -aire", "example": "employee (em-ploy-EE) • engineer (en-gi-NEER) • Vietnamese (Viet-nam-ESE)"}
                ]
            }
        ],
        "tip": "Danh – Tính từ 2 âm tiết nhấn âm 1, Động từ 2 âm tiết nhấn âm 2 (áp dụng đúng cho khoảng 80% từ 2 âm tiết thông dụng).",
        "quiz": [
            {"q": "Bài tập 1: Từ \"Review\" có bao nhiêu âm tiết?", "options": ["1 âm tiết", "2 âm tiết", "3 âm tiết", "4 âm tiết"], "answer": 1, "explain": "Review tách thành 2 âm tiết: re-view."},
            {"q": "Bài tập 2: Từ \"Chef\" có bao nhiêu âm tiết?", "options": ["1 âm tiết", "2 âm tiết", "3 âm tiết", "4 âm tiết"], "answer": 0, "explain": "Chef chỉ có 1 âm tiết (/ʃef/)."},
            {"q": "Bài tập 3: Từ \"Ingredient\" có bao nhiêu âm tiết?", "options": ["2 âm tiết", "3 âm tiết", "4 âm tiết", "5 âm tiết"], "answer": 2, "explain": "Ingredient tách thành 4 âm tiết: in-gre-di-ent."},
            {"q": "Bài tập 4: Từ \"Recommend\" có bao nhiêu âm tiết?", "options": ["2 âm tiết", "3 âm tiết", "4 âm tiết", "5 âm tiết"], "answer": 1, "explain": "Recommend tách thành 3 âm tiết: re-com-mend."},
            {"q": "Bài tập 5: Từ \"Appetizer\" có bao nhiêu âm tiết?", "options": ["2 âm tiết", "3 âm tiết", "4 âm tiết", "5 âm tiết"], "answer": 2, "explain": "Appetizer tách thành 4 âm tiết: ap-pe-ti-zer."},
            {"q": "Trọng âm: Động từ 2 âm tiết \"invite\" nhấn trọng âm ở đâu?", "options": ["Âm 1 (IN-vite)", "Âm 2 (in-VITE)", "Không có trọng âm", "Nhấn cả 2 âm"], "answer": 1, "explain": "Động từ có 2 âm tiết thường nhấn vào âm tiết thứ 2: in-VITE."},
            {"q": "Trọng âm: Từ \"location\" (đuôi -ion) nhấn trọng âm ở âm tiết nào?", "options": ["Âm 1 (LO-ca-tion)", "Âm 2 (lo-CA-tion)", "Âm 3 (lo-ca-TION)", "Tùy câu"], "answer": 1, "explain": "Gặp đuôi -ion thì nhấn ngay âm đứng trước nó: lo-CA-tion."},
            {"q": "Trọng âm: Danh từ \"dessert\" (món tráng miệng) nhấn trọng âm ở đâu?", "options": ["Âm 1 (DES-sert)", "Âm 2 (des-SERT)", "Không nhấn", "Cả 2 âm"], "answer": 1, "explain": "\"dessert\" là ngoại lệ quan trọng, nhấn âm 2: /dɪˈzɜːrt/ (khác với \"desert\" sa mạc nhấn âm 1)."},
            {"q": "Trọng âm: Tính từ 2 âm tiết \"special\" nhấn trọng âm ở đâu?", "options": ["Âm 1 (SPE-cial)", "Âm 2 (spe-CIAL)", "Âm 3", "Không nhấn"], "answer": 0, "explain": "Tính từ 2 âm tiết thường nhấn âm 1: SPE-cial."},
            {"q": "Trọng âm: Tính từ 2 âm tiết \"friendly\" nhấn trọng âm ở đâu?", "options": ["Âm 1 (FRIEND-ly)", "Âm 2 (friend-LY)", "Không nhấn", "Tùy câu"], "answer": 0, "explain": "Tính từ 2 âm tiết nhấn âm 1: FRIEND-ly."},
            {"q": "Trọng âm: Động từ 2 âm tiết \"decide\" nhấn trọng âm ở đâu?", "options": ["Âm 1 (DE-cide)", "Âm 2 (de-CIDE)", "Không nhấn", "Cả 2 âm"], "answer": 1, "explain": "Động từ 2 âm tiết thường nhấn âm 2: de-CIDE."},
            {"q": "Trọng âm: Động từ 2 âm tiết \"reserve\" (đặt trước) nhấn trọng âm ở đâu?", "options": ["Âm 1 (RE-serve)", "Âm 2 (re-SERVE)", "Không nhấn", "Cả 2 âm"], "answer": 1, "explain": "Động từ 2 âm tiết nhấn âm 2: re-SERVE."},
            {"q": "Trọng âm: Danh từ \"reservation\" (đuôi -ion) nhấn trọng âm ở âm tiết nào?", "options": ["Âm 1", "Âm 2", "Âm 3 (re-ser-VA-tion)", "Âm 4"], "answer": 2, "explain": "Gặp đuôi -ion thì nhấn ngay âm đứng trước nó: re-ser-VA-tion (âm 3)."},
            {"q": "Trọng âm: Danh từ \"customer\" có mấy âm tiết và nhấn âm mấy?", "options": ["2 âm tiết - nhấn âm 1", "3 âm tiết - nhấn âm 1 (CUS-to-mer)", "3 âm tiết - nhấn âm 2", "3 âm tiết - nhấn âm 3"], "answer": 1, "explain": "Customer có 3 âm tiết và nhấn âm 1: CUS-to-mer."},
            {"q": "Trọng âm: Từ \"basic\" (đuôi -ic) nhấn trọng âm ở đâu?", "options": ["Âm 1 (BA-sic)", "Âm 2 (ba-SIC)", "Không nhấn", "Cả 2 âm"], "answer": 0, "explain": "Gặp đuôi -ic thì nhấn ngay âm đứng trước nó: BA-sic (âm 1)."},
            {"q": "Trọng âm: Từ \"employee\" (đuôi -ee) nhấn trọng âm ở âm tiết nào?", "options": ["Âm 1 (EM-ploy-ee)", "Âm 2 (em-PLOY-ee)", "Âm 3 (em-ploy-EE)", "Không nhấn"], "answer": 2, "explain": "Các đuôi -ee, -eer, -ese, -ique, -aire luôn nhấn chính nó: em-ploy-EE."},
            {"q": "Trọng âm: Từ \"Vietnamese\" (đuôi -ese) nhấn trọng âm ở đâu?", "options": ["Âm 1", "Âm 2", "Âm 3 (chính đuôi -ese)", "Không nhấn"], "answer": 2, "explain": "Đuôi -ese nhấn ngay chính nó: Viet-nam-ESE."},
            {"q": "Trọng âm: Từ \"family\" (đuôi -y) nhấn trọng âm ở âm tiết nào?", "options": ["Âm 1 (FAM-i-ly)", "Âm 2 (fam-I-ly)", "Âm 3 (fam-i-LY)", "Cả 3 âm"], "answer": 0, "explain": "Đuôi -y, -phy, -gy, -al thường nhấn cách 2 âm tính từ đuôi lên: FAM-i-ly."}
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
                    {"rule": "t – k – f", "detail": "Đọc cùng vần đầu, chỉ khác âm cuối cùng", "example": "light (t) • like (k) • life (f)"},
                    {"rule": "s – t – st", "detail": "Xì nhẹ chữ s và bật rõ chữ t ở cuối", "example": "miss (s) • meet (t) • mist (st)"},
                    {"rule": "t – ch – sh", "detail": "Phân biệt rõ 3 đuôi: t, ch và sh", "example": "what (t) • watch (ch) • wash (sh)"},
                    {"rule": "Âm bật hơi", "detail": "Bật nhẹ rõ ràng 6 âm cuối: p, t, k, b, d, g", "example": "stop (p) • cat (t) • book (k) • job (b) • good (d) • bag (g)"}
                ]
            },
            {
                "heading": "Luyện nghe & bật rõ âm cuối từng từ",
                "examples": [
                    {"text": "light", "note": "đuôi t • ánh sáng"},
                    {"text": "like", "note": "đuôi k • thích"},
                    {"text": "life", "note": "đuôi f • cuộc sống"},
                    {"text": "miss", "note": "đuôi s • nhớ, lỡ"},
                    {"text": "meet", "note": "đuôi t • gặp"},
                    {"text": "mist", "note": "đuôi st • sương mù"},
                    {"text": "what", "note": "đuôi t • cái gì"},
                    {"text": "watch", "note": "đuôi ch • xem"},
                    {"text": "wash", "note": "đuôi sh • rửa"}
                ]
            }
        ],
        "tip": "Nếu bỏ quên âm cuối, người nghe sẽ không phân biệt được \"light / like / life\" hay \"watch / wash\". Hãy đọc chậm và bật rõ âm cuối trước khi nói nhanh.",
        "quiz": [
            {"q": "Từ nào sau đây có âm đuôi là k?", "options": ["light", "like", "life", "miss"], "answer": 1, "explain": "\"like\" kết thúc bằng âm k, còn light (t), life (f), miss (s)."},
            {"q": "Cặp từ \"watch\" và \"wash\" khác nhau ở đuôi nào?", "options": ["t và s", "ch và sh", "k và f", "s và z"], "answer": 1, "explain": "\"watch\" có đuôi ch, còn \"wash\" có đuôi sh."},
            {"q": "4 âm đuôi quan trọng nhất cần bật rõ khi đọc tiếng Anh là gì?", "options": ["m, n, l, r", "t, k, s, z", "b, d, g, v", "p, f, h, w"], "answer": 1, "explain": "4 âm đuôi t, k, s, z xuất hiện rất nhiều và quyết định nghĩa của từ."},
            {"q": "Từ nào sau đây có âm đuôi là f?", "options": ["light", "like", "life", "line"], "answer": 2, "explain": "\"life\" có âm đuôi là f."},
            {"q": "Từ nào sau đây có âm đuôi là s?", "options": ["meet", "miss", "mist", "milk"], "answer": 1, "explain": "\"miss\" kết thúc bằng âm gió s."},
            {"q": "Từ \"mist\" (sương mù) có cụm âm đuôi là gì?", "options": ["s", "t", "st", "z"], "answer": 2, "explain": "\"mist\" kết thúc bằng cụm st, cần xì s rồi bật t."},
            {"q": "Từ nào sau đây có đuôi là sh?", "options": ["what", "watch", "wash", "wait"], "answer": 2, "explain": "\"wash\" kết thúc bằng đuôi sh (tròn môi thổi gió)."},
            {"q": "Từ nào sau đây có đuôi là ch?", "options": ["wash", "watch", "what", "wish"], "answer": 1, "explain": "\"watch\" kết thúc bằng đuôi ch."},
            {"q": "Tại sao không được bỏ quên âm đuôi khi nói tiếng Anh?", "options": ["Để nói chậm hơn", "Để phân biệt nghĩa từ và nối âm mượt mà", "Chỉ để cho đẹp", "Không quan trọng"], "answer": 1, "explain": "Âm đuôi quyết định trực tiếp nghĩa của từ (light/like/life) và giúp nối âm tự nhiên."},
            {"q": "Cặp từ \"meet\" và \"miss\" khác nhau ở âm đuôi nào?", "options": ["t và s", "k và f", "ch và sh", "d và z"], "answer": 0, "explain": "\"meet\" có âm đuôi t, còn \"miss\" có âm đuôi s."}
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
                    {"rule": "1. Đọc là /id/", "detail": "Tận cùng là: t, d | Mẹo: \"Tiền Đô\"", "example": "wanted • needed • decided"},
                    {"rule": "2. Đọc là /t/", "detail": "Tận cùng là: k, s, sh, p, ch, th, f | Mẹo: \"Khi Sang Sông Phải Chờ Thu Phí\"", "example": "cooked • kissed • washed • stopped • watched • fixed • danced • laughed"},
                    {"rule": "3. Đọc là /d/", "detail": "Tất cả các chữ cái còn lại", "example": "cleaned • played • loved • used"}
                ]
            },
            {
                "heading": "Ví dụ bấm nghe so sánh 3 nhóm",
                "examples": [
                    {"text": "wanted", "note": "tận cùng t → đọc /id/"},
                    {"text": "needed", "note": "tận cùng d → đọc /id/"},
                    {"text": "cooked", "note": "tận cùng k → đọc /t/"},
                    {"text": "kissed", "note": "tận cùng s → đọc /t/"},
                    {"text": "washed", "note": "tận cùng sh → đọc /t/"},
                    {"text": "stopped", "note": "tận cùng p → đọc /t/"},
                    {"text": "watched", "note": "tận cùng ch → đọc /t/"},
                    {"text": "cleaned", "note": "chữ còn lại → đọc /d/"},
                    {"text": "played", "note": "chữ còn lại → đọc /d/"}
                ]
            }
        ],
        "tip": "Thuộc đúng 2 câu thần chú trong 5 giây: /id/ = \"Tiền Đô\" (t, d)  |  /t/ = \"Khi Sang Sông Phải Chờ Thu Phí\" (k, s, sh, p, ch, th, f)  |  Không nằm trong 2 nhóm trên thì đọc /d/!",
        "quiz": [
            {"q": "Đuôi -ed trong từ \"needed\" được đọc là gì?", "options": ["/t/", "/d/", "/id/", "Không đọc"], "answer": 2, "explain": "\"need\" tận cùng là d → đọc /id/."},
            {"q": "Từ nào sau đây có đuôi -ed đọc là /t/?", "options": ["wanted", "washed", "cleaned", "played"], "answer": 1, "explain": "\"wash\" tận cùng là sh → đọc /t/."},
            {"q": "Đuôi -ed trong từ \"cleaned\" được đọc là gì?", "options": ["/id/", "/t/", "/d/", "/s/"], "answer": 2, "explain": "\"clean\" tận cùng là n (nhóm còn lại) → đọc /d/."},
            {"q": "Đuôi -ed trong từ \"wanted\" được đọc là gì?", "options": ["/t/", "/d/", "/id/", "Không đọc"], "answer": 2, "explain": "\"want\" tận cùng là t → đọc /id/."},
            {"q": "Đuôi -ed trong từ \"decided\" được đọc là gì?", "options": ["/t/", "/d/", "/id/", "/s/"], "answer": 2, "explain": "\"decide\" kết thúc bằng chữ d (chữ e câm) → đọc /id/."},
            {"q": "Đuôi -ed trong từ \"cooked\" được đọc là gì?", "options": ["/id/", "/t/", "/d/", "/k/"], "answer": 1, "explain": "\"cook\" tận cùng là k → đọc /t/."},
            {"q": "Đuôi -ed trong từ \"stopped\" được đọc là gì?", "options": ["/id/", "/t/", "/d/", "/p/"], "answer": 1, "explain": "\"stop\" tận cùng là p → đọc /t/."},
            {"q": "Đuôi -ed trong từ \"watched\" được đọc là gì?", "options": ["/id/", "/t/", "/d/", "/ch/"], "answer": 1, "explain": "\"watch\" tận cùng là ch → đọc /t/."},
            {"q": "Đuôi -ed trong từ \"kissed\" được đọc là gì?", "options": ["/id/", "/t/", "/d/", "/s/"], "answer": 1, "explain": "\"kiss\" tận cùng là s (thuộc nhóm k, s, sh, p, ch, th, f) → đọc /t/."},
            {"q": "Đuôi -ed trong từ \"played\" được đọc là gì?", "options": ["/id/", "/t/", "/d/", "/z/"], "answer": 2, "explain": "\"play\" tận cùng là y (nhóm còn lại) → đọc /d/."},
            {"q": "Đuôi -ed trong từ \"loved\" được đọc là gì?", "options": ["/id/", "/t/", "/d/", "/v/"], "answer": 2, "explain": "\"love\" thuộc nhóm còn lại → đọc /d/."},
            {"q": "Từ nào có đuôi -ed đọc KHÁC với các từ còn lại?", "options": ["cooked", "washed", "stopped", "needed"], "answer": 3, "explain": "cooked (k), washed (sh), stopped (p) đều đọc /t/; chỉ có \"needed\" (d) đọc /id/."}
        ]
    },
    {
        "id": "duoi-s-es",
        "num": "04",
        "category": "Phát âm đuôi -s / -es",
        "group": "Phát âm",
        "icon": "fa-wind",
        "accent": "sky",
        "shortDesc": "3 cách đọc /s/, /iz/, /z/ cực dễ nhớ qua câu thần chú",
        "title": "Quy tắc phát âm đuôi -s / -es",
        "formula": "Đọc /s/ khi tận cùng là: t, p, k, f, th (Mẹo: Thời Phong Kiến Phương Tây). | Đọc /iz/ khi tận cùng là: s, ss, sh, ch, x, z, ge, ce (Mẹo: Sóng Gió Chẳng Sợ Xưa Giờ). | Đọc /z/: tất cả các chữ còn lại.",
        "summary": "Áp dụng cho cả danh từ số nhiều và động từ ở Hiện tại đơn. Chỉ cần nhìn chữ cuối trước khi thêm -s/-es là đọc chuẩn.",
        "points": [
            {
                "heading": "Bảng 3 cách đọc đuôi -s / -es",
                "rows": [
                    {"rule": "1. Đọc là /s/", "detail": "Tận cùng là: t, p, k, f, th | Mẹo: \"Thời Phong Kiến Phương Tây\" | Lưu ý: đuôi gh, ph đọc thành âm f (laugh)", "example": "cats • stops • books • laughs • months"},
                    {"rule": "2. Đọc là /iz/", "detail": "Tận cùng là: s, ss, sh, ch, x, z, ge, ce | Mẹo: \"Sóng Gió Chẳng Sợ Xưa Giờ\"", "example": "buses • misses • washes • watches • boxes • changes"},
                    {"rule": "3. Đọc là /z/", "detail": "Tất cả các chữ cái còn lại", "example": "plays • bags • cleans • rooms • goes"}
                ]
            },
            {
                "heading": "Ví dụ bấm nghe so sánh 3 nhóm",
                "examples": [
                    {"text": "books", "note": "tận cùng k → đọc /s/"},
                    {"text": "stops", "note": "tận cùng p → đọc /s/"},
                    {"text": "laughs", "note": "gh đọc f → đọc /s/"},
                    {"text": "watches", "note": "tận cùng ch → đọc /iz/"},
                    {"text": "washes", "note": "tận cùng sh → đọc /iz/"},
                    {"text": "boxes", "note": "tận cùng x → đọc /iz/"},
                    {"text": "plays", "note": "chữ còn lại → đọc /z/"},
                    {"text": "bags", "note": "chữ còn lại → đọc /z/"},
                    {"text": "cleans", "note": "chữ còn lại → đọc /z/"}
                ]
            }
        ],
        "tip": "Chỉ cần thuộc 2 câu: /s/ = \"Thời Phong Kiến Phương Tây\" (t, p, k, f, th) | /iz/ = \"Sóng Gió Chẳng Sợ Xưa Giờ\" (s, sh, ch, x, z, ge, ce) | Không nằm trong 2 nhóm trên thì đọc /z/.",
        "quiz": [
            {"q": "Đuôi -s trong từ \"books\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "Không đọc"], "answer": 0, "explain": "\"book\" tận cùng là k → đọc /s/."},
            {"q": "Đuôi -es trong từ \"watches\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "/t/"], "answer": 2, "explain": "\"watch\" tận cùng là ch → đọc /iz/."},
            {"q": "Đuôi -s trong từ \"plays\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "/d/"], "answer": 1, "explain": "\"play\" thuộc nhóm còn lại → đọc /z/."},
            {"q": "Đuôi -s trong từ \"stops\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "/p/"], "answer": 0, "explain": "\"stop\" tận cùng là p → đọc /s/."},
            {"q": "Đuôi -es trong từ \"boxes\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "/ks/"], "answer": 2, "explain": "\"box\" tận cùng là x → đọc /iz/."},
            {"q": "Đuôi -s trong từ \"cats\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "/t/"], "answer": 0, "explain": "\"cat\" tận cùng là t → đọc /s/."},
            {"q": "Đuôi -es trong từ \"washes\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "/sh/"], "answer": 2, "explain": "\"wash\" tận cùng là sh → đọc /iz/."},
            {"q": "Đuôi -s trong từ \"cleans\" được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "/n/"], "answer": 1, "explain": "\"clean\" tận cùng là n (nhóm còn lại) → đọc /z/."},
            {"q": "Đuôi -s trong từ \"laughs\" (cười) được đọc là gì?", "options": ["/s/", "/z/", "/iz/", "Không đọc"], "answer": 0, "explain": "\"laugh\" có đuôi gh đọc là âm f → đọc /s/."},
            {"q": "Từ nào có đuôi -s đọc KHÁC với các từ còn lại?", "options": ["books", "stops", "cats", "bags"], "answer": 3, "explain": "books (k), stops (p), cats (t) đọc /s/; chỉ có \"bags\" (g) đọc /z/."}
        ]
    },
    {
        "id": "noi-am",
        "num": "05",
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
                    {"rule": "1. Phụ âm + Nguyên âm", "detail": "Lấy phụ âm cuối từ trước ghép sang nguyên âm đầu từ sau", "example": "an apple (a-napple) • turn off (tur-noff) • pick up (pi-kup)"},
                    {"rule": "2. Nguyên âm + Nguyên âm", "detail": "Môi tròn (u, ô, ao) → chèn nhẹ âm \"w\" | Môi dẹt (i, ê, ai) → chèn nhẹ âm \"d / y\"", "example": "go out (go-w-out) • see it (see-y-it) • I am (I-y-am)"},
                    {"rule": "3. Hai phụ âm giống nhau", "detail": "Giữ hơi 1 nhịp rồi đọc gộp thành 1 âm rõ ràng", "example": "black cat (blac-kat) • bus stop (bu-stop)"}
                ]
            },
            {
                "heading": "Thực hành 10 cụm Nối âm thông dụng (Bấm nghe)",
                "examples": [
                    {"text": "take a seat", "note": "ta-ka seat • ngồi xuống đi"},
                    {"text": "glass of water", "note": "glas-sof water • ly nước"},
                    {"text": "sit at the table", "note": "si-tat the table • ngồi vào bàn"},
                    {"text": "pick it up now", "note": "pi-ki-tup now • nhặt lên ngay"},
                    {"text": "ask her again", "note": "ask-he-ragain • hỏi lại cô ấy"},
                    {"text": "order a dessert", "note": "orde-ra dessert • gọi tráng miệng"},
                    {"text": "serve it with rice", "note": "ser-vit with rice • ăn cùng cơm"},
                    {"text": "call in an order", "note": "cal-li-na-norder • gọi đặt món"},
                    {"text": "have a look at", "note": "ha-va loo-kat • nhìn vào"},
                    {"text": "clean up the table", "note": "clea-nup the table • dọn bàn"}
                ]
            }
        ],
        "tip": "Không cần cố ép nối âm: chỉ cần bạn đọc ĐÚNG phụ âm cuối của từ trước, khi nói liền câu miệng sẽ tự động nối sang từ sau rất tự nhiên.",
        "quiz": [
            {"q": "5 nguyên âm trong tiếng Anh gồm những chữ nào?", "options": ["a, b, c, d, e", "u, e, o, a, i", "p, b, k, l, m", "u, e, o, y, h"], "answer": 1, "explain": "5 nguyên âm là u, e, o, a, i (mẹo nhớ: \"uể oải\")."},
            {"q": "Cụm từ \"turn off\" khi nối âm sẽ đọc mượt như thế nào?", "options": ["tur-noff", "turn-poff", "tu-roff", "Không nối âm được"], "answer": 0, "explain": "Phụ âm cuối /n/ của \"turn\" nối sang nguyên âm đầu của \"off\" thành \"tur-noff\"."},
            {"q": "Khi nối \"go out\" (nguyên âm tròn môi + nguyên âm), ta thêm âm đệm nào ở giữa?", "options": ["Âm /j/ (y)", "Âm /w/", "Âm /t/", "Âm /s/"], "answer": 1, "explain": "Nguyên âm tròn môi (/oʊ/, /uː/) nối sang nguyên âm sau thêm /w/: go-(w)-out."},
            {"q": "Cụm \"take a seat\" (ngồi xuống đi) nối âm ở vị trí nào?", "options": ["take + a (ta-ka seat)", "a + seat", "Không nối âm", "take + seat"], "answer": 0, "explain": "Âm cuối /k/ của \"take\" nối sang nguyên âm \"a\" thành \"ta-ka seat\"."},
            {"q": "Cụm \"glass of water\" (ly nước) nối âm như thế nào?", "options": ["glas-sof water", "glass-wo-ter", "of-water", "Không nối âm"], "answer": 0, "explain": "Phụ âm cuối /s/ của \"glass\" nối sang nguyên âm đầu của \"of\" thành \"glas-sof water\"."},
            {"q": "Cụm \"sit at the table\" nối âm ở đâu?", "options": ["sit + at (si-tat)", "at + the", "the + table", "Không nối âm"], "answer": 0, "explain": "Phụ âm /t/ của \"sit\" nối sang \"at\" thành \"si-tat the table\"."},
            {"q": "Cụm \"pick it up now\" có bao nhiêu chỗ nối Phụ âm + Nguyên âm?", "options": ["1 chỗ", "2 chỗ (pick-it và it-up)", "3 chỗ", "Không có"], "answer": 1, "explain": "Nối 2 chỗ liên tiếp: pick + it → pi-kit, it + up → i-tup (đọc liền: pi-ki-tup now)."},
            {"q": "Cụm \"order a dessert\" nối âm ở vị trí nào?", "options": ["order + a (orde-ra)", "a + dessert", "Không nối âm", "order + dessert"], "answer": 0, "explain": "Âm /r/ cuối của \"order\" nối sang \"a\" thành \"orde-ra dessert\"."},
            {"q": "Cụm \"serve it with rice\" nối âm ở đâu?", "options": ["serve + it (ser-vit)", "it + with", "with + rice", "Không nối âm"], "answer": 0, "explain": "Âm cuối /v/ của \"serve\" nối sang \"it\" thành \"ser-vit with rice\"."},
            {"q": "Cụm \"clean up the table\" nối âm như thế nào?", "options": ["clea-nup the table", "up-the table", "the-table", "Không nối âm"], "answer": 0, "explain": "Phụ âm cuối /n/ của \"clean\" nối sang nguyên âm đầu của \"up\" thành \"clea-nup\"."}
        ]
    },
    // ==================== PHẦN 2: TỪ LOẠI (06 → 11) ====================
    {
        "id": "danh-tu",
        "num": "06",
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
                    {"rule": "Đếm được — Số ít", "detail": "Bắt buộc dùng a / an phía trước | Dùng \"an\" trước âm nguyên âm (u, e, o, a, i) hoặc \"h\" câm", "example": "a bus • an applicant • an hour • a university"},
                    {"rule": "Đếm được — Số nhiều (cơ bản)", "detail": "Thêm -s / -es vào cuối từ | Tận cùng o, s, z, ch, x, sh → thêm -es", "example": "buses • applicants • watches"},
                    {"rule": "Số nhiều đuôi -y & -f / -fe", "detail": "Phụ âm + y → đổi y thành -ies (nguyên âm + y chỉ thêm -s) | Đuôi -f / -fe → đổi thành -ves", "example": "city → cities • company → companies • day → days • leaf → leaves • knife → knives"},
                    {"rule": "Không đếm được", "detail": "KHÔNG dùng a / an | KHÔNG thêm s / es", "example": "information • equipment • water • time • patience"},
                    {"rule": "Mạo từ \"The\"", "detail": "Dùng cho cả đếm được & không đếm được khi đối tượng đã xác định, đã nhắc trước đó, là vật duy nhất hoặc so sánh nhất", "example": "the book • the water • the sun • the moon • the best"}
                ]
            },
            {
                "heading": "Dấu hiệu nhận biết Danh từ qua Đuôi phổ biến",
                "rows": [
                    {"rule": "Đuôi chỉ người (đếm được)", "detail": "-or, -er", "example": "doctor • director • teacher"},
                    {"rule": "Đuôi chỉ sự vật sự việc (thường không đếm được)", "detail": "-ment, -tion", "example": "information • decision • movement"}
                ]
            }
        ],
        "tip": "Bẫy hay gặp: \"an\" xét theo ÂM ĐỌC chứ không chỉ mặt chữ → \"an hour\" (chữ h câm), nhưng \"a university\" (đọc như \"du-ni-vơ-si-ti\").",
        "quiz": [
            {"q": "Chọn mạo từ đúng: \"I need ___ pen to write.\"", "options": ["a", "an", "Ø (không dùng)", "the"], "answer": 0, "explain": "\"pen\" là danh từ đếm được số ít, bắt đầu bằng phụ âm /p/ → dùng \"a\"."},
            {"q": "Chọn mạo từ đúng: \"He has ___ book about job interviews.\"", "options": ["a", "an", "Ø (không dùng)", "books"], "answer": 0, "explain": "\"book\" là danh từ đếm được số ít, bắt đầu bằng phụ âm /b/ → dùng \"a\"."},
            {"q": "Chọn mạo từ đúng: \"They don't have ___ time to finish the work.\"", "options": ["a", "an", "Ø (không dùng)", "times"], "answer": 2, "explain": "\"time\" (thời gian nói chung) là danh từ không đếm được → không dùng a/an (Ø)."},
            {"q": "Chọn mạo từ đúng: \"___ water is essential for life.\"", "options": ["A", "An", "Ø (không dùng)", "Waters"], "answer": 2, "explain": "\"water\" là danh từ không đếm được → không dùng a/an và không thêm s (Ø)."},
            {"q": "Chọn mạo từ đúng: \"He wants to be ___ engineer.\"", "options": ["a", "an", "Ø (không dùng)", "engineers"], "answer": 1, "explain": "\"engineer\" là danh từ đếm được số ít, bắt đầu bằng âm nguyên âm /e/ → dùng \"an\"."},
            {"q": "Chọn mạo từ đúng: \"It took me ___ hour to get there.\"", "options": ["a", "an", "Ø (không dùng)", "hours"], "answer": 1, "explain": "\"hour\" có chữ \"h\" câm, bắt đầu bằng âm nguyên âm /aʊ/ → dùng \"an hour\"."},
            {"q": "Chọn mạo từ đúng: \"They are launching ___ new product next month.\"", "options": ["a", "an", "Ø (không dùng)", "products"], "answer": 0, "explain": "\"new product\" là cụm danh từ đếm được số ít, bắt đầu bằng phụ âm /n/ → dùng \"a\"."},
            {"q": "Chọn mạo từ đúng: \"___ patience is a key to handle customer complaints.\"", "options": ["A", "An", "Ø (không dùng)", "Patiences"], "answer": 2, "explain": "\"patience\" (sự kiên nhẫn) là danh từ không đếm được → không dùng a/an (Ø)."},
            {"q": "Chọn mạo từ đúng: \"He accepted ___ offer to join ___ international project.\"", "options": ["a / a", "an / an", "a / Ø", "an / Ø"], "answer": 1, "explain": "Cả \"offer\" và \"international project\" đều là số ít và bắt đầu bằng âm nguyên âm → an / an."},
            {"q": "Chọn mạo từ đúng: \"The assistant arranged ___ meeting with ___ overseas partners.\"", "options": ["a / a", "an / Ø", "a / Ø", "Ø / Ø"], "answer": 2, "explain": "\"meeting\" là số ít → dùng \"a\"; \"overseas partners\" là số nhiều → không dùng a/an (Ø)."},
            {"q": "Chọn đáp án đúng: \"Lee finally became a ___ of the movie.\"", "options": ["deliver", "manage", "director", "restaurant"], "answer": 2, "explain": "Sau \"a\" cần danh từ chỉ người (đuôi -or): director (đạo diễn)."},
            {"q": "Chọn đáp án đúng: \"We need more ___ about the new company policy.\"", "options": ["recipes", "actors", "information", "singers"], "answer": 2, "explain": "\"information\" (thông tin) là danh từ không đếm được, phù hợp nghĩa câu."},
            {"q": "Chọn đáp án đúng: \"She made a quick ___ after reading the email.\"", "options": ["decision", "waiter", "teacher", "singer"], "answer": 0, "explain": "Cụm \"make a decision\" (đưa ra quyết định), đuôi -ion là danh từ."},
            {"q": "Chọn đáp án đúng: \"The ___ is responsible for managing the team.\"", "options": ["movement", "manager", "decision", "shipment"], "answer": 1, "explain": "Chịu trách nhiệm quản lý đội nhóm là người → manager (đuôi -er chỉ người)."},
            {"q": "Chọn đáp án đúng: \"We saw a nice performance by a famous ___.\"", "options": ["singer", "action", "movement", "decision"], "answer": 0, "explain": "Buổi biểu diễn của một ca sĩ nổi tiếng → singer (đuôi -er chỉ người)."},
            {"q": "Chọn đáp án đúng: \"She's applying for a marketing ___ at a large company.\"", "options": ["profile", "position", "hire", "ability"], "answer": 1, "explain": "\"apply for a position\" = ứng tuyển vào một vị trí công việc."},
            {"q": "Chọn đáp án đúng: \"He isn't the best ___ for this position because he can't speak English.\"", "options": ["candidate", "actor", "job", "internship"], "answer": 0, "explain": "\"candidate\" = ứng viên phù hợp nhất cho vị trí này."},
            {"q": "Chọn đáp án đúng: \"A good leader has the ___ to inspire the team.\"", "options": ["recruit", "profile", "résumé", "ability"], "answer": 3, "explain": "\"the ability to + V\" = khả năng làm gì (truyền cảm hứng cho đội nhóm)."}
        ]
    },
    {
        "id": "tinh-tu",
        "num": "07",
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
                    {"rule": "Đứng trước Danh từ", "detail": "a / an + Tính từ + Danh từ đếm được số ít", "example": "a beautiful girl • a handsome boy • a new car"},
                    {"rule": "Trước Danh từ không đếm được", "detail": "Tính từ + Danh từ (BỎ a / an)", "example": "useful information • relevant information"},
                    {"rule": "Đứng sau động từ nối", "detail": "Sau: To be (am / is / are) và các động từ nối look, feel, seem, become, very,...", "example": "She looks confident • It is useful"}
                ]
            },
            {
                "heading": "Dấu hiệu nhận biết Tính từ qua Đuôi phổ biến",
                "rows": [
                    {"rule": "-ful / -less", "detail": "-ful (đầy, có ích) | -less (không có, thiếu)", "example": "useful • helpful • beautiful • careless"},
                    {"rule": "-ous / -ive / -able", "detail": "Miêu tả tính chất, đặc điểm, khả năng", "example": "famous • active • creative • suitable • comfortable"},
                    {"rule": "-al / -ic / -y", "detail": "Rất phổ biến trong giao tiếp và bài thi", "example": "professional • basic • economic • friendly • happy"},
                    {"rule": "-ing / -ed (Cảm xúc)", "detail": "-ing: mô tả bản chất sự vật/người gây ra cảm giác | -ed: mô tả cảm xúc của người bị tác động", "example": "interesting / interested • boring / bored • tiring / tired"}
                ]
            }
        ],
        "tip": "Bẫy hay gặp nhất: Luôn kiểm tra Danh từ phía sau có đếm được không. Với \"information\" (không đếm được), viết \"useful information\" — KHÔNG viết \"a useful information\".",
        "quiz": [
            {"q": "Chọn cụm Tính từ + Danh từ ĐÚNG (nghĩa: một công việc tốt):", "options": ["a job good", "a good job", "good a job", "an good job"], "answer": 1, "explain": "Tiếng Anh đặt Tính từ trước Danh từ: a + good + job."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một ứng viên phù hợp):", "options": ["a candidate suitable", "suitable a candidate", "a suitable candidate", "an suitable candidate"], "answer": 2, "explain": "Đặt tính từ \"suitable\" trước danh từ \"candidate\": a suitable candidate."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: thông tin hữu ích):", "options": ["a useful information", "an useful information", "useful information", "useful informations"], "answer": 2, "explain": "\"information\" là danh từ KHÔNG đếm được → bỏ a/an và không thêm s: useful information."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một cơ hội mới):", "options": ["a new opportunity", "an new opportunity", "a opportunity new", "new a opportunity"], "answer": 0, "explain": "\"new\" bắt đầu bằng phụ âm /n/ nên dùng \"a\": a new opportunity."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một hồ sơ chuyên nghiệp):", "options": ["a profile professional", "a professional profile", "professional a profile", "an professional profile"], "answer": 1, "explain": "Tính từ \"professional\" đứng trước danh từ \"profile\": a professional profile."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một khả năng mạnh mẽ):", "options": ["a ability strong", "an strong ability", "a strong ability", "strong a ability"], "answer": 2, "explain": "\"strong\" bắt đầu bằng phụ âm /s/ và đứng trước \"ability\": a strong ability."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một kỳ thực tập hữu ích):", "options": ["a useful internship", "an useful internship", "a internship useful", "useful a internship"], "answer": 0, "explain": "\"useful\" đọc là /ˈjuːsfl/ (bắt đầu bằng âm phụ âm /j/) nên dùng \"a\": a useful internship."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một đợt tuyển dụng khó khăn):", "options": ["a recruitment difficult", "a difficult recruitment", "difficult a recruitment", "an difficult recruitment"], "answer": 1, "explain": "Tính từ \"difficult\" đứng trước danh từ \"recruitment\": a difficult recruitment."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một vị trí phù hợp):", "options": ["a position suitable", "an suitable position", "a suitable position", "suitable a position"], "answer": 2, "explain": "Tính từ \"suitable\" đứng trước danh từ \"position\": a suitable position."},
            {"q": "Chọn cụm ĐÚNG (nghĩa: một bằng cấp cơ bản):", "options": ["a qualification basic", "basic a qualification", "an basic qualification", "a basic qualification"], "answer": 3, "explain": "Tính từ \"basic\" đứng trước danh từ \"qualification\": a basic qualification."},
            {"q": "Chọn tính từ đúng: \"The professor asked us to include only ___ information in our research paper.\"", "options": ["relevant", "require", "confidence", "apply"], "answer": 0, "explain": "Trước danh từ \"information\" cần tính từ → relevant (liên quan, phù hợp)."},
            {"q": "Chọn tính từ đúng: \"She is ___ to apply for the scholarship because she meets all the requirements.\"", "options": ["recruitment", "eligible", "hire", "attend"], "answer": 1, "explain": "Sau to be \"is\" cần tính từ → eligible (đủ điều kiện)."}
        ]
    },
    {
        "id": "dong-tu",
        "num": "08",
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
                    {"rule": "1. Nguyên mẫu (Vo)", "leftList": [{"word": "can", "vi": "có thể"}, {"word": "could", "vi": "có thể (lịch sự / quá khứ)"}, {"word": "will", "vi": "sẽ"}, {"word": "should", "vi": "nên"}, {"word": "must", "vi": "phải"}], "targetBadge": " Vo", "example": "We will hire • You should apply • I can help"},
                    {"rule": "2. Động từ To-V", "leftList": [{"word": "want", "vi": "muốn"}, {"word": "need", "vi": "cần"}, {"word": "plan", "vi": "dự định"}, {"word": "decide", "vi": "quyết định"}, {"word": "would like", "vi": "muốn (lịch sự)"}], "targetBadge": " To + Vo", "example": "I want to eat • We plan to visit • They need to offer"},
                    {"rule": "3. Động từ V-ing", "leftList": [{"word": "enjoy", "vi": "thích thú"}, {"word": "love", "vi": "yêu thích"}, {"word": "like", "vi": "thích"}, {"word": "finish", "vi": "hoàn thành"}, {"word": "suggest", "vi": "đề xuất"}], "targetBadge": " V-ing", "example": "I enjoy sleeping • Tom finishes doing • He suggests buying"}
                ]
            },
            {
                "heading": "Dấu hiệu nhận biết Động từ qua Đuôi phổ biến",
                "rows": [
                    {"rule": "-ize / -ise", "detail": "Tổ chức, chuyên môn hóa, nhận ra...", "example": "organize • specialize • realize"},
                    {"rule": "-ate / -en / -ify", "detail": "Tạo ra, vận hành, làm cho trở nên...", "example": "create • operate • widen • simplify • clarify"}
                ]
            },
            {
                "heading": "Cấu trúc mở rộng hay gặp trong giao tiếp & bài thi",
                "rows": [
                    {"rule": "let / make + O + Vo", "detail": "Để ai làm gì (let) / Bắt, khiến ai làm gì (make) → động từ theo sau giữ nguyên Vo", "example": "let me go • make him laugh"},
                    {"rule": "stop + V-ing ≠ stop + to V", "detail": "stop + V-ing: dừng hẳn việc đang làm | stop + to V: dừng lại để làm việc khác", "example": "stop smoking (bỏ thuốc) • stop to buy water (dừng lại để mua nước)"},
                    {"rule": "remember / forget", "detail": "+ V-ing: nhớ/quên việc ĐÃ làm | + to V: nhớ/quên PHẢI làm việc gì", "example": "remember locking the door (nhớ đã khóa) • remember to lock the door (nhớ phải khóa)"}
                ]
            }
        ],
        "tip": "Chỉ cần nhớ đúng 3 nhóm 5 từ khóa: can/could/will/should/must + Vo | want/need/plan/decide/would like + to V | enjoy/love/like/finish/suggest + V-ing.",
        "quiz": [
            {"q": "Câu 1: \"I want ___ (be) a chef in the future.\"", "options": ["be", "to be", "being", "been"], "answer": 1, "explain": "Sau \"want\" luôn dùng to V: want to be."},
            {"q": "Câu 2: \"She enjoys ___ (work) as a candidate at the company.\"", "options": ["work", "to work", "working", "worked"], "answer": 2, "explain": "Sau \"enjoy\" luôn dùng V-ing: enjoys working."},
            {"q": "Câu 3: \"We plan ___ (visit) Da Lat next month.\"", "options": ["visit", "to visit", "visiting", "visited"], "answer": 1, "explain": "Sau \"plan\" luôn dùng to V: plan to visit."},
            {"q": "Câu 4: \"They need ___ (offer) the position to the best candidate.\"", "options": ["offer", "to offer", "offering", "offered"], "answer": 1, "explain": "Sau \"need\" luôn dùng to V: need to offer."},
            {"q": "Câu 5: \"We will ___ (hire) the new employees next month.\"", "options": ["hire", "to hire", "hiring", "hired"], "answer": 0, "explain": "Sau động từ khuyết thiếu \"will\" luôn giữ nguyên Vo: will hire."},
            {"q": "Câu 6: \"My mom loves ___ (assist) the neighbors.\"", "options": ["assist", "assisting", "assisted", "assists"], "answer": 1, "explain": "Theo quy tắc nhóm 3, sau \"love\" dùng V-ing: loves assisting."},
            {"q": "Câu 7: \"Do you want ___ (drink) coffee or tea?\"", "options": ["drink", "to drink", "drinking", "drank"], "answer": 1, "explain": "Sau \"want\" luôn dùng to V: want to drink."},
            {"q": "Câu 8: \"You should ___ (apply) for the job before the deadline.\"", "options": ["apply", "to apply", "applying", "applied"], "answer": 0, "explain": "Sau động từ khuyết thiếu \"should\" luôn dùng Vo: should apply."},
            {"q": "Câu 9: \"We need ___ (get) up early tomorrow.\"", "options": ["get", "to get", "getting", "got"], "answer": 1, "explain": "Sau \"need\" luôn dùng to V: need to get up."},
            {"q": "Câu 10: \"Tom finishes ___ (do) his homework at 9 PM.\"", "options": ["do", "to do", "doing", "did"], "answer": 2, "explain": "Sau \"finish\" luôn dùng V-ing: finishes doing."},
            {"q": "Câu 11: \"I enjoy ___ (watch) cartoons on weekends.\"", "options": ["watch", "to watch", "watching", "watched"], "answer": 2, "explain": "Sau \"enjoy\" luôn dùng V-ing: enjoy watching."},
            {"q": "Câu 12: \"They will ___ (pick up) customers from Korea.\"", "options": ["pick up", "to pick up", "picking up", "picked up"], "answer": 0, "explain": "Sau \"will\" luôn dùng Vo: will pick up."},
            {"q": "Câu 13: \"She starts ___ (cook) at 5 PM.\"", "options": ["cook", "cooking", "cooked", "cooks"], "answer": 1, "explain": "Sau \"start\" dùng V-ing (hoặc to V): starts cooking."},
            {"q": "Câu 14: \"He suggests ___ (buy) a new phone.\"", "options": ["buy", "to buy", "buying", "bought"], "answer": 2, "explain": "Sau \"suggest\" luôn dùng V-ing: suggests buying."},
            {"q": "Câu 15: \"We love ___ (go) to the beach.\"", "options": ["go", "going", "went", "gone"], "answer": 1, "explain": "Sau \"love\" dùng V-ing: love going."},
            {"q": "Tìm & sửa lỗi sai: \"He enjoys to read books every day.\"", "options": ["enjoys → enjoy", "to read → reading", "books → book", "Câu đã đúng"], "answer": 1, "explain": "Sau \"enjoy\" luôn dùng V-ing → sửa \"to read\" thành \"reading\"."},
            {"q": "Tìm & sửa lỗi sai: \"I finish do my homework before dinner.\"", "options": ["finish → finishes", "do → doing", "homework → homeworks", "Câu đã đúng"], "answer": 1, "explain": "Sau \"finish\" luôn dùng V-ing → sửa \"do\" thành \"doing\"."},
            {"q": "Tìm & sửa lỗi sai: \"She decided helping me with the project.\"", "options": ["decided → decide", "helping → to help", "with → for", "Câu đã đúng"], "answer": 1, "explain": "Sau \"decide\" luôn dùng to V → sửa \"helping\" thành \"to help\"."},
            {"q": "Tìm & sửa lỗi sai: \"They can't waiting for a long time.\"", "options": ["can't → don't can", "waiting → wait", "for → to", "Câu đã đúng"], "answer": 1, "explain": "Sau động từ khuyết thiếu \"can't\" luôn dùng Vo → sửa \"waiting\" thành \"wait\"."},
            {"q": "Tìm & sửa lỗi sai: \"I suggest to go home after the meeting.\"", "options": ["suggest → suggests", "to go → going", "after → before", "Câu đã đúng"], "answer": 1, "explain": "Sau \"suggest\" luôn dùng V-ing → sửa \"to go\" thành \"going\"."}
        ]
    },
    {
        "id": "dai-tu",
        "num": "09",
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
                    {"subject": "I", "object": "Me", "meaning": "Tôi / Tớ / Mình", "example": "I like this hotel • The staff helped me"},
                    {"subject": "You", "object": "You", "meaning": "Bạn / Các bạn", "example": "You are friendly • We will meet you tomorrow"},
                    {"subject": "We", "object": "Us", "meaning": "Chúng tôi / Chúng ta", "example": "We love to travel • Please help us"},
                    {"subject": "They", "object": "Them", "meaning": "Họ / Bọn họ / Chúng nó", "example": "They invited us • Everyone respects them"},
                    {"subject": "He", "object": "Him", "meaning": "Anh ấy / Ông ấy", "example": "He works at the station • I saw him yesterday"},
                    {"subject": "She", "object": "Her", "meaning": "Cô ấy / Bà ấy", "example": "She is going to the station • Everyone likes her"},
                    {"subject": "It", "object": "It", "meaning": "Nó (vật, con vật, ý niệm,...)", "example": "It is a new system • I love it"}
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
            {"q": "Câu 1: \"___ (I / Me) like to travel by train.\"", "options": ["I", "Me", "We", "Us"], "answer": 0, "explain": "Đứng trước động từ \"like\" làm chủ ngữ → dùng đại từ chủ ngữ \"I\"."},
            {"q": "Câu 2: \"___ (She / Her) is going to the railway station.\"", "options": ["Her", "She", "They", "Him"], "answer": 1, "explain": "Đứng trước động từ \"is going\" làm chủ ngữ → dùng \"She\"."},
            {"q": "Câu 3: \"They invited ___ (we / us) to the party.\"", "options": ["we", "us", "them", "they"], "answer": 1, "explain": "Đứng sau động từ \"invited\" làm tân ngữ → dùng \"us\"."},
            {"q": "Câu 4: \"Do you see ___ (they / them) at the station?\"", "options": ["they", "them", "we", "us"], "answer": 1, "explain": "Đứng sau động từ \"see\" làm tân ngữ → dùng \"them\"."},
            {"q": "Câu 5: \"I saw ___ (he / him) at the train station yesterday.\"", "options": ["he", "him", "them", "she"], "answer": 1, "explain": "Đứng sau động từ \"saw\" làm tân ngữ → dùng \"him\"."},
            {"q": "Câu 6: \"This is my friend. I know ___ (he / him) very well.\"", "options": ["he", "him", "her", "them"], "answer": 1, "explain": "Đứng sau động từ \"know\" làm tân ngữ → dùng \"him\"."},
            {"q": "Câu 7: \"I'm going with ___ (they / them) to the railway station.\"", "options": ["they", "them", "we", "us"], "answer": 1, "explain": "Đứng sau giới từ \"with\" → bắt buộc dùng đại từ tân ngữ \"them\"."},
            {"q": "Câu 8: \"The teacher is talking to ___ (she / her) right now.\"", "options": ["she", "her", "him", "they"], "answer": 1, "explain": "Đứng sau giới từ \"to\" → dùng đại từ tân ngữ \"her\"."},
            {"q": "Câu 9: \"___ (We / Us) love to travel by train!\"", "options": ["Us", "We", "Them", "They"], "answer": 1, "explain": "Đứng đầu câu trước động từ \"love\" làm chủ ngữ → dùng \"We\"."},
            {"q": "Câu 10: \"I don't know where ___ (he / him) is.\"", "options": ["him", "he", "his", "them"], "answer": 1, "explain": "Đứng trước động từ \"is\" làm chủ ngữ của mệnh đề sau → dùng \"he\"."},
            {"q": "Câu 11 (Thay thế từ gạch chân): \"I met Anna and Peter at the hotel. → I met ___ at the hotel.\"", "options": ["they", "them", "us", "him"], "answer": 1, "explain": "\"Anna and Peter\" (2 người, số nhiều) đứng sau động từ \"met\" → thay bằng \"them\"."},
            {"q": "Câu 12 (Thay thế): \"My mother and I booked a room. → ___ booked a room.\"", "options": ["Us", "They", "We", "Them"], "answer": 2, "explain": "\"My mother and I\" (có tôi → chúng tôi) đứng đầu câu làm chủ ngữ → thay bằng \"We\"."},
            {"q": "Câu 13 (Thay thế): \"Look at Tom and me. Take a photo of ___.\"", "options": ["we", "us", "them", "me"], "answer": 1, "explain": "\"Tom and me\" (chúng tôi) đứng sau giới từ \"of\" → dùng tân ngữ \"us\"."},
            {"q": "Câu 14 (Thay thế): \"My parents are kind. Everyone respects ___.\"", "options": ["they", "them", "us", "him"], "answer": 1, "explain": "\"My parents\" (bố mẹ tôi — số nhiều) đứng sau động từ \"respects\" → dùng \"them\"."},
            {"q": "Câu 15 (Thay thế): \"This is the new train system. I love ___.\"", "options": ["them", "him", "it", "her"], "answer": 2, "explain": "\"the new train system\" là sự vật số ít → thay bằng \"it\"."}
        ]
    },
    {
        "id": "trang-tu",
        "num": "10",
        "category": "Trạng từ",
        "group": "Từ loại",
        "icon": "fa-gauge-high",
        "accent": "teal",
        "shortDesc": "Cách thêm -ly, ngoại lệ (good → well, fast, hard) và vị trí với V thường / To be",
        "title": "Trạng từ (Adverbs)",
        "formula": "Cách tạo cơ bản: Tính từ + ly → Trạng từ (quick → quickly). | Trạng từ đi với Động từ thường để chỉ cách làm (She sings beautifully). | Ngoại lệ phải nhớ: good → well; fast / hard / late giữ nguyên không thêm -ly.",
        "summary": "Trạng từ (Adv) dùng để bổ nghĩa cho động từ thường (làm như thế nào?), tính từ hoặc cả câu.",
        "points": [
            {
                "heading": "Bảng 1: Cách đổi từ Tính từ sang Trạng từ",
                "rows": [
                    {"rule": "1. Thông thường", "detail": "Thêm thẳng -ly vào sau Tính từ", "example": "quick → quickly • careful → carefully • slow → slowly"},
                    {"rule": "2. Tận cùng là -y", "detail": "Đổi y → i rồi thêm -ly", "example": "happy → happily • easy → easily • angry → angrily"},
                    {"rule": "3. Tận cùng là -le", "detail": "Bỏ e rồi thêm -y", "example": "simple → simply • comfortable → comfortably"},
                    {"rule": "4. Ngoại lệ (Không thêm -ly)", "detail": "good → well | fast, hard, late, early giữ nguyên | Lưu ý: hardly = hầu như không (khác với hard = chăm chỉ)", "example": "good → well • fast → fast • hard → hard • late → late"}
                ]
            },
            {
                "heading": "Bảng 2: Vị trí đặt Trạng từ với Động từ thường & To be",
                "rows": [
                    {"rule": "Với Động từ thường (Cách thức)", "detail": "Đặt SAU động từ thường (hoặc sau tân ngữ)", "example": "He drives carefully • She speaks English well"},
                    {"rule": "Với Động từ thường (Tần suất)", "detail": "Đặt TRƯỚC động từ thường (always, usually, often, never...)", "example": "I always drink coffee • We often walk to school"},
                    {"rule": "Với Động từ To be (am/is/are)", "detail": "Đặt SAU động từ To be | KHÔNG dùng trạng từ cách thức sau To be (dùng Tính từ)", "example": "She is never late • He is always happy"},
                    {"rule": "Bổ nghĩa cho Tính từ", "detail": "Đặt ngay TRƯỚC tính từ (very, really, quite...)", "example": "very good • really fast • quite easy"}
                ]
            }
        ],
        "tip": "Tránh 2 bẫy dễ sai: \"friendly / lovely / lonely\" có đuôi -ly nhưng là TÍNH TỪ. Và sau các động từ nối (look, feel, smell, taste) luôn dùng Tính từ (VD: \"The food smells good\").",
        "quiz": [
            {"q": "Trạng từ của tính từ \"quick\" là gì?", "options": ["quick", "quickly", "quickily", "quicker"], "answer": 1, "explain": "Tính từ thường chỉ cần thêm -ly: quick → quickly."},
            {"q": "Chọn từ đúng: \"She sings ___.\"", "options": ["beauty", "beautiful", "beautifully", "beautify"], "answer": 2, "explain": "Bổ nghĩa cho động từ thường \"sings\" → dùng trạng từ \"beautifully\"."},
            {"q": "Trạng từ của tính từ \"good\" là gì?", "options": ["goodly", "well", "better", "best"], "answer": 1, "explain": "\"good\" là ngoại lệ bất quy tắc → trạng từ là \"well\"."},
            {"q": "Chọn từ đúng: \"He runs very ___.\"", "options": ["fast", "fastly", "fasterly", "fastily"], "answer": 0, "explain": "\"fast\" giữ nguyên không thêm -ly."},
            {"q": "Trạng từ của tính từ \"happy\" là gì?", "options": ["happyly", "happly", "happily", "happiely"], "answer": 2, "explain": "Đuôi -y đổi thành -i rồi thêm -ly: happily."},
            {"q": "Chọn từ đúng (nghĩa: làm việc chăm chỉ): \"She works ___.\"", "options": ["hard", "hardly", "hardily", "harderest"], "answer": 0, "explain": "\"hard\" = chăm chỉ; còn \"hardly\" = hầu như không."},
            {"q": "Chọn từ đúng: \"The soup smells ___.\"", "options": ["good", "well", "goodly", "nicely"], "answer": 0, "explain": "Sau động từ nối \"smells\" dùng Tính từ: good."},
            {"q": "Câu nào đặt đúng vị trí trạng từ tần suất với động từ thường?", "options": ["I drink always coffee.", "I always drink coffee.", "Always I drink coffee.", "I drink coffee always."], "answer": 1, "explain": "Đứng TRƯỚC động từ thường: I always drink coffee."},
            {"q": "Câu nào đặt đúng vị trí trạng từ tần suất với To be?", "options": ["She never is late.", "Never she is late.", "She is never late.", "She is late never."], "answer": 2, "explain": "Đứng SAU động từ To be: She is never late."},
            {"q": "Chọn từ đúng: \"Please read the instructions ___.\"", "options": ["careful", "carefully", "care", "careless"], "answer": 1, "explain": "Bổ nghĩa cho động từ thường \"read\" → dùng trạng từ \"carefully\"."}
        ]
    },
    {
        "id": "gioi-tu",
        "num": "11",
        "category": "Giới từ In / On / At",
        "group": "Từ loại",
        "icon": "fa-location-dot",
        "accent": "cyan",
        "shortDesc": "Chia rõ 2 bảng Thời gian & Nơi chốn theo nguyên tắc Lớn → Vừa → Nhỏ",
        "title": "Giới từ thông dụng: In / On / At",
        "formula": "IN (Lớn nhất): Năm, Tháng, Mùa, Buổi trong ngày | Quốc gia, Thành phố, Bên trong. | ON (Vừa): Thứ, Ngày cụ thể | Trên bề mặt, Tên đường. | AT (Cụ thể nhất): Giờ giấc chính xác, at night | Số nhà, Địa điểm cụ thể.",
        "summary": "Chỉ cần nhớ thứ tự thu nhỏ dần từ lớn đến bé: IN (rộng) → ON (vừa) → AT (điểm chính xác).",
        "points": [
            {
                "heading": "Bảng 1: Giới từ chỉ Thời gian",
                "rows": [
                    {"rule": "IN (Khoảng dài)", "detail": "Năm, Tháng, Mùa | Các buổi trong ngày (trừ ban đêm)", "example": "in 2026 • in May • in summer • in the morning"},
                    {"rule": "ON (Ngày / Thứ)", "detail": "Thứ trong tuần | Ngày tháng cụ thể | Buổi đi kèm với thứ", "example": "on Monday • on July 15th • on Monday morning • on my birthday"},
                    {"rule": "AT (Giờ / Mốc nhỏ)", "detail": "Giờ giấc chính xác | Các mốc cố định (trưa, đêm, cuối tuần)", "example": "at 7:30 AM • at noon • at night • at the weekend"}
                ]
            },
            {
                "heading": "Bảng 2: Giới từ chỉ Nơi chốn",
                "rows": [
                    {"rule": "IN (Bên trong / Vùng lớn)", "detail": "Quốc gia, Thành phố | Bên trong không gian kín (phòng, hộp...)", "example": "in Vietnam • in Ho Chi Minh City • in the room • in the box"},
                    {"rule": "ON (Bề mặt / Đường phố)", "detail": "Nằm trên bề mặt | Tầng lầu, Tên đường | Xe buýt, Tàu hỏa", "example": "on the table • on the wall • on the 2nd floor • on the bus"},
                    {"rule": "AT (Điểm hẹn cụ thể)", "detail": "Địa chỉ có số nhà | Địa điểm cụ thể (trạm xe, ở nhà, chỗ làm)", "example": "at 25 Le Loi Street • at the bus stop • at home • at work"}
                ]
            }
        ],
        "tip": "Bẫy hay gặp: Dùng \"in the morning\" nhưng hễ thêm Thứ vào trước thì đổi thành \"ON\" (VD: \"on Monday morning\"). Ban đêm luôn dùng \"at night\" (KHÔNG dùng \"in night\").",
        "quiz": [
            {"q": "Chọn giới từ đúng: \"The class starts ___ 7:30 AM.\"", "options": ["in", "on", "at", "to"], "answer": 2, "explain": "Trước giờ cụ thể luôn dùng \"at\"."},
            {"q": "Chọn giới từ đúng: \"We have a meeting ___ Monday.\"", "options": ["in", "on", "at", "by"], "answer": 1, "explain": "Trước thứ trong tuần dùng \"on\"."},
            {"q": "Chọn giới từ đúng: \"She graduated ___ 2026.\"", "options": ["in", "on", "at", "for"], "answer": 0, "explain": "Trước năm dùng \"in\"."},
            {"q": "Chọn giới từ đúng: \"I usually exercise ___ the morning.\"", "options": ["in", "on", "at", "of"], "answer": 0, "explain": "Các buổi trong ngày (morning/afternoon/evening) dùng \"in\"."},
            {"q": "Chọn giới từ đúng: \"He likes reading books ___ night.\"", "options": ["in", "on", "at", "to"], "answer": 2, "explain": "Cụm cố định: \"at night\" (vào ban đêm)."},
            {"q": "Chọn giới từ đúng: \"My birthday is ___ July 15th.\"", "options": ["in", "on", "at", "from"], "answer": 1, "explain": "Có ngày cụ thể (July 15th) nên dùng \"on\"."},
            {"q": "Chọn giới từ đúng: \"They live ___ Vietnam.\"", "options": ["in", "on", "at", "to"], "answer": 0, "explain": "Trước tên quốc gia / thành phố dùng \"in\"."},
            {"q": "Chọn giới từ đúng: \"Your phone is ___ the table.\"", "options": ["in", "on", "at", "into"], "answer": 1, "explain": "Ở trên bề mặt tiếp xúc dùng \"on\"."},
            {"q": "Chọn giới từ đúng: \"Wait for me ___ the bus stop.\"", "options": ["in", "on", "at", "over"], "answer": 2, "explain": "Trạm xe buýt là điểm hẹn cụ thể → dùng \"at\"."},
            {"q": "Chọn giới từ đúng: \"We will fly to Ha Noi ___ Monday morning.\"", "options": ["in", "on", "at", "during"], "answer": 1, "explain": "Buổi đi kèm với thứ cụ thể (Monday morning) → dùng \"on\"."}
        ]
    },
    // ==================== PHẦN 3: CÁC THÌ (12 → 18) ====================
    {
        "id": "hien-tai-don",
        "num": "12",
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
                    {"rule": "Khẳng định (+)", "detail": "I / You / We / They / Số nhiều + Vo | He / She / It / Số ít + V(s/es)", "example": "I book a flight • He travels every week"},
                    {"rule": "Phủ định (-)", "detail": "I / You / We / They + don't + Vo | He / She / It + doesn't + Vo", "example": "They don't arrive late • She doesn't book a room"},
                    {"rule": "Câu hỏi (?)", "detail": "Do + I / you / we / they + Vo? | Does + he / she / it + Vo?", "example": "Do you pack your suitcase? • Does he fly often?"},
                    {"rule": "Quy tắc thêm -es", "detail": "Tận cùng bằng: o, s, z, ch, x, sh → thêm -es | Các động từ còn lại → chỉ thêm -s", "example": "go → goes • buzz → buzzes • watch → watches • fix → fixes • wash → washes • pass → passes"},
                    {"rule": "Quy tắc với đuôi -y", "detail": "Phụ âm + y → đổi y thành -ies | Nguyên âm + y → chỉ thêm -s", "example": "study → studies • fly → flies • try → tries • play → plays • buy → buys"}
                ]
            },
            {
                "heading": "Bảng 2: Công thức với Động từ To be (am / is / are)",
                "rows": [
                    {"rule": "Khẳng định (+)", "detail": "S + Vbe (am / is / are) + n/adj", "example": "My mother is a cook • My mom is on the bus"},
                    {"rule": "Phủ định (-)", "detail": "S + Vbe (am / is / are) + not + n/adj", "example": "They aren't Spanish • He isn't late"},
                    {"rule": "Câu hỏi (?)", "detail": "Vbe (am / is / are) + S + n/adj?|Đảo To be ra đầu câu không mượn Do / Does", "example": "Are you ready? • Is she at the hotel?"},
                    {"rule": "Cách chia To be", "detail": "I + am| He / She / It / Số ít + is| You / We / They / Số nhiều + are", "example": "I am a student • She is friendly • They are English"}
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
            {"q": "Câu 1: \"They ___ (take) the bus to work every day.\"", "options": ["take", "takes", "taking", "took"], "answer": 0, "explain": "Chủ ngữ \"They\" (số nhiều) → giữ nguyên Vo: take."},
            {"q": "Câu 2: \"I ___ (not/like) the food at the restaurant.\"", "options": ["doesn't like", "don't like", "am not like", "not like"], "answer": 1, "explain": "Chủ ngữ \"I\" dùng trợ động từ phủ định \"don't + Vo\": don't like."},
            {"q": "Câu 3: \"He ___ (go) to the office at 8 am.\"", "options": ["go", "gos", "goes", "going"], "answer": 2, "explain": "Chủ ngữ \"He\" và động từ \"go\" kết thúc bằng \"o\" → thêm -es: goes."},
            {"q": "Câu 4: \"She ___ (work) at the reception desk.\"", "options": ["work", "works", "workes", "working"], "answer": 1, "explain": "Chủ ngữ \"She\" (số ít) → thêm -s: works."},
            {"q": "Câu 5: \"My mom ___ (be) on the bus now. Don't call her.\"", "options": ["am", "is", "are", "be"], "answer": 1, "explain": "\"My mom\" là chủ ngữ số ít → dùng to be \"is\"."},
            {"q": "Câu 6: \"___ (you/check in) at the hotel?\"", "options": ["Does you check in", "Are you check in", "Do you check in", "Do you checks in"], "answer": 2, "explain": "Câu hỏi với động từ thường và chủ ngữ \"you\" → Do you + Vo: Do you check in?"},
            {"q": "Câu 7: \"We often ___ (watch) television in the evenings.\"", "options": ["watch", "watches", "watching", "watched"], "answer": 0, "explain": "Chủ ngữ \"We\" → giữ nguyên Vo: watch."},
            {"q": "Câu 8: \"She ___ (read) a book every night.\"", "options": ["read", "reads", "reades", "reading"], "answer": 1, "explain": "Chủ ngữ \"She\" (số ít) → thêm -s: reads."},
            {"q": "Câu 9: \"They ___ (not/be) Spanish. They ___ (be) English.\"", "options": ["isn't / is", "don't be / are", "aren't / are", "aren't / is"], "answer": 2, "explain": "Chủ ngữ \"They\" đi với to be số nhiều: aren't / are."},
            {"q": "Câu 10: \"The company ___ (offer) a good pension plan.\"", "options": ["offer", "offers", "offeres", "offering"], "answer": 1, "explain": "\"The company\" là danh từ số ít → thêm -s: offers."},
            {"q": "Câu 11: \"I ___ (prefer) traveling by plane.\"", "options": ["prefer", "prefers", "preferring", "preferred"], "answer": 0, "explain": "Chủ ngữ \"I\" → giữ nguyên Vo: prefer."},
            {"q": "Câu 12: \"___ (she/confirm) your ticket?\"", "options": ["Do she confirm", "Does she confirms", "Does she confirm", "Is she confirm"], "answer": 2, "explain": "Câu hỏi chủ ngữ \"she\" → Does she + Vo (bỏ s): Does she confirm?"},
            {"q": "Câu 13: \"The train usually ___ (leave) at 6pm.\"", "options": ["leave", "leaves", "leaving", "left"], "answer": 1, "explain": "\"The train\" là số ít → thêm -s: leaves."},
            {"q": "Câu 14: \"She ___ (not/understand) the rules.\"", "options": ["don't understand", "doesn't understands", "doesn't understand", "isn't understand"], "answer": 2, "explain": "Phủ định ngôi thứ 3 số ít → doesn't + Vo: doesn't understand."},
            {"q": "Câu 15: \"We never ___ (reserve) our tickets online.\"", "options": ["reserve", "reserves", "reserving", "reserved"], "answer": 0, "explain": "Chủ ngữ \"We\" → giữ nguyên Vo: reserve."},
            {"q": "Sắp xếp câu đúng (SVO): (every year / a flight / I / book / to my hometown)", "options": ["I book a flight to my hometown every year.", "Every year book I a flight to my hometown.", "I to my hometown book a flight every year.", "A flight I book to my hometown every year."], "answer": 0, "explain": "Cấu trúc chuẩn S + V + O + Nơi chốn + Thời gian: I book a flight to my hometown every year."},
            {"q": "Sắp xếp câu đúng (SVO): (the delay / They / announce / in the morning)", "options": ["The delay they announce in the morning.", "They announce the delay in the morning.", "In the morning announce they the delay.", "They the delay announce in the morning."], "answer": 1, "explain": "Cấu trúc S + V + O + Thời gian: They announce the delay in the morning."},
            {"q": "Sắp xếp câu đúng (SVO): (We / carry / our luggage / often)", "options": ["We carry often our luggage.", "Often carry we our luggage.", "We often carry our luggage.", "Our luggage we often carry."], "answer": 2, "explain": "Trạng từ tần suất \"often\" đứng trước động từ thường: We often carry our luggage."}
        ]
    },
    {
        "id": "hien-tai-tiep-dien",
        "num": "13",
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
                    {"rule": "Khẳng định (+)", "detail": "I + am + V-ing | He / She / It / Số ít + is + V-ing | You / We / They / Số nhiều + are + V-ing", "example": "I am studying now • She is cooking dinner • They are working"},
                    {"rule": "Phủ định (-)", "detail": "I + am not + V-ing | He / She / It + isn't + V-ing | You / We / They + aren't + V-ing", "example": "I am not sleeping • He isn't watching TV • We aren't going out"},
                    {"rule": "Câu hỏi (?)", "detail": "Am / Is / Are + S + V-ing? | Đảo To be ra đầu câu", "example": "Are you listening? • Is she coming tomorrow?"},
                    {"rule": "Cách chia To be", "detail": "I + am | He / She / It / Số ít + is | You / We / They / Số nhiều + are", "example": "I am working • She is cooking • They are watching"}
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
            {"q": "Câu 1: \"Listen! Someone ___ (knock) at the door.\"", "options": ["knocks", "is knocking", "are knocking", "knocking"], "answer": 1, "explain": "Có dấu hiệu \"Listen!\" và chủ ngữ số ít \"Someone\" → is knocking."},
            {"q": "Câu 2: \"They ___ (watch) a movie at the moment.\"", "options": ["watch", "is watching", "are watching", "watches"], "answer": 2, "explain": "Có \"at the moment\" và chủ ngữ \"They\" → are watching."},
            {"q": "Câu 3: \"Be quiet! The baby ___ (sleep).\"", "options": ["sleeps", "is sleeping", "are sleeping", "sleep"], "answer": 1, "explain": "Có câu mệnh lệnh \"Be quiet!\" và \"The baby\" (số ít) → is sleeping."},
            {"q": "Câu 4: \"I ___ (not/work) right now. I'm taking a break.\"", "options": ["don't work", "am not working", "isn't working", "not working"], "answer": 1, "explain": "Có \"right now\" và chủ ngữ \"I\" → am not working."},
            {"q": "Câu 5: \"___ (you/wait) for the bus?\"", "options": ["Do you wait", "Is you waiting", "Are you waiting", "You are waiting"], "answer": 2, "explain": "Câu hỏi Hiện tại tiếp diễn chủ ngữ \"you\" → Are you + V-ing."},
            {"q": "Câu 6: \"My sister ___ (cook) dinner in the kitchen right now.\"", "options": ["cooks", "is cooking", "are cooking", "cooking"], "answer": 1, "explain": "Có \"right now\" và chủ ngữ số ít \"My sister\" → is cooking."},
            {"q": "Câu 7: \"We ___ (study) English together at the moment.\"", "options": ["study", "is studying", "are studying", "studies"], "answer": 2, "explain": "Có \"at the moment\" và chủ ngữ \"We\" → are studying."},
            {"q": "Câu 8: \"He ___ (not/listen) to music now; he is reading a book.\"", "options": ["doesn't listen", "isn't listening", "aren't listening", "not listening"], "answer": 1, "explain": "Phủ định Hiện tại tiếp diễn chủ ngữ \"He\" → isn't listening."},
            {"q": "Câu 9: \"___ (they/work) on a new project at present?\"", "options": ["Do they work", "Is they working", "Are they working", "They are working"], "answer": 2, "explain": "Có \"at present\" và chủ ngữ \"they\" → Are they working?"},
            {"q": "Câu 10: \"Look! It ___ (rain) heavily outside.\"", "options": ["rains", "is raining", "are raining", "rain"], "answer": 1, "explain": "Có \"Look!\" và chủ ngữ \"It\" → is raining."},
            {"q": "Câu 11 (Bẫy động từ trạng thái): \"I ___ (understand) this rule now.\"", "options": ["am understanding", "understand", "is understanding", "understanding"], "answer": 1, "explain": "\"understand\" là động từ chỉ tri giác/trạng thái → KHÔNG chia tiếp diễn, dùng Hiện tại đơn: understand."},
            {"q": "Câu 12 (Bẫy động từ trạng thái): \"She ___ (want) a cup of coffee right now.\"", "options": ["is wanting", "wants", "are wanting", "wanting"], "answer": 1, "explain": "\"want\" là động từ trạng thái → KHÔNG chia tiếp diễn, dùng Hiện tại đơn: wants."},
            {"q": "Câu 13: \"We ___ (fly) to Da Nang tomorrow morning. We already bought the tickets.\"", "options": ["fly", "are flying", "is flying", "flies"], "answer": 1, "explain": "Kế hoạch chắc chắn đã sắp xếp (đã mua vé) trong tương lai gần → dùng Hiện tại tiếp diễn: are flying."},
            {"q": "Câu 14: \"She ___ (sit) at the reception desk at present.\"", "options": ["sits", "is siting", "is sitting", "are sitting"], "answer": 2, "explain": "Có \"at present\" và \"sit\" gấp đôi chữ t → is sitting."},
            {"q": "Câu 15: \"Why ___ (he/not/answer) the phone right now?\"", "options": ["doesn't he answer", "isn't he answering", "aren't he answering", "he isn't answering"], "answer": 1, "explain": "Câu hỏi phủ định Hiện tại tiếp diễn chủ ngữ \"he\" → isn't he answering."}
        ]
    },
    {
        "id": "them-ing",
        "num": "14",
        "category": "Quy tắc thêm -ing",
        "group": "Các thì",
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
                    {"rule": "1. Trường hợp thông thường", "detail": "Thêm thẳng -ing vào cuối động từ gốc", "example": "work → working • cook → cooking • watch → watching • help → helping"},
                    {"rule": "2. Tận cùng 1 chữ -e câm", "detail": "Bỏ chữ e ở cuối rồi thêm -ing | Lưu ý: đuôi -ee thì giữ nguyên (không bỏ e)", "example": "make → making • write → writing • come → coming • take → taking • see → seeing"},
                    {"rule": "3. Tận cùng bằng -ie", "detail": "Đổi ie → y rồi thêm -ing", "example": "lie → lying • die → dying • tie → tying"},
                    {"rule": "4. Từ  có 1 âm tiết", "detail": "1 âm tiết, 2 chữ cuối là [1 nguyên âm (u,e,o,a,i) + 1 phụ âm] → gấp đôi chữ cuối rồi thêm -ing | Ví dụ: run (u + n) → running", "example": "run → running • sit → sitting • stop → stopping • swim → swimming • shut → shutting"},
                    {"rule": "5. Cụm động từ", "detail": "[Động từ đầu + ing] + [Từ phía sau giữ nguyên]", "example": "shut down → shutting down • pick up → picking up • get up → getting up • turn off → turning off"},
                    {"rule": "6. Từ có 2 âm tiết trở lên", "detail": "Kết thúc [1 nguyên âm + 1 phụ âm]: Trọng âm rơi vào âm CUỐI → gấp đôi chữ cuối | Trọng âm rơi vào âm ĐẦU → KHÔNG gấp đôi", "example": "begin → beginning • prefer → preferring • open → opening • listen → listening • visit → visiting"}
                ]
            },
            {
                "heading": "Bảng 2: 3 Trường hợp KHÔNG gấp đôi chữ cuối (dễ nhầm)",
                "rows": [
                    {"rule": "1. Có 2 nguyên âm liền trước chữ cuối", "detail": "Trước chữ cuối có 2 chữ trong \"uể oải\" đứng cạnh nhau (ea, ee, ai...) → chỉ thêm -ing, KHÔNG gấp đôi", "example": "eat → eating • read → reading • sleep → sleeping • wait → waiting"},
                    {"rule": "2. Có 2 phụ âm đứng cạnh nhau ở cuối", "detail": "Kết thúc bằng 2 phụ âm liền nhau (rk, lp, nd...) → chỉ thêm -ing", "example": "work → working • help → helping • send → sending • stand → standing"},
                    {"rule": "3. Chữ cuối là w, x hoặc y", "detail": "Dù trước nó là 1 nguyên âm vẫn KHÔNG bao giờ gấp đôi 3 chữ w, x, y", "example": "play → playing • fix → fixing • snow → snowing • buy → buying"}
                ]
            }
        ],
        "tip": "Mẹo kiểm tra trong 2 giây: Chỉ gấp đôi chữ cuối khi từ đọc đúng 1 tiếng, 2 chữ cuối là [1 chữ trong u-e-o-a-i] + [1 chữ cuối], và chữ cuối không phải w, x, y. Gặp cụm động từ như shut down / pick up thì chỉ chia chữ đầu tiên!",
        "quiz": [
            {"q": "Câu 1: Động từ \"make\" khi thêm -ing viết đúng là gì?", "options": ["makeing", "making", "makking", "makying"], "answer": 1, "explain": "\"make\" tận cùng bằng 1 chữ -e câm → bỏ e rồi thêm -ing: making."},
            {"q": "Câu 2: Động từ \"see\" (tận cùng -ee) khi thêm -ing viết đúng là gì?", "options": ["seing", "seeing", "seeying", "seening"], "answer": 1, "explain": "Động từ tận cùng bằng -ee giữ nguyên cả hai chữ e rồi thêm -ing: seeing."},
            {"q": "Câu 3: Động từ \"lie\" (nằm / nói dối) khi thêm -ing viết đúng là gì?", "options": ["lieing", "liing", "lying", "lyeing"], "answer": 2, "explain": "Tận cùng bằng -ie → đổi ie thành y rồi thêm -ing: lying."},
            {"q": "Câu 4: Động từ \"run\" khi thêm -ing viết đúng là gì?", "options": ["runing", "running", "runying", "runneing"], "answer": 1, "explain": "\"run\" là từ 1 âm tiết kết thúc bằng u + n (1 nguyên âm + 1 phụ âm) → gấp đôi n: running."},
            {"q": "Câu 5: Động từ \"sit\" khi thêm -ing viết đúng là gì?", "options": ["siting", "sitting", "sitying", "siteing"], "answer": 1, "explain": "\"sit\" là từ 1 âm tiết kết thúc bằng i + t → gấp đôi t: sitting."},
            {"q": "Câu 6: Động từ \"eat\" khi thêm -ing viết đúng là gì?", "options": ["eatting", "eating", "eateing", "eatying"], "answer": 1, "explain": "\"eat\" có 2 nguyên âm đứng liền nhau (ea) trước chữ t → KHÔNG gấp đôi: eating."},
            {"q": "Câu 7: Động từ \"read\" khi thêm -ing viết đúng là gì?", "options": ["readding", "reading", "readeding", "readeying"], "answer": 1, "explain": "\"read\" có 2 nguyên âm đứng liền (ea) → chỉ thêm thẳng -ing: reading."},
            {"q": "Câu 8: Động từ \"play\" khi thêm -ing viết đúng là gì?", "options": ["playying", "playing", "plaing", "playeing"], "answer": 1, "explain": "Các từ kết thúc bằng w, x, y KHÔNG gấp đôi chữ cuối → playing."},
            {"q": "Câu 9: Động từ \"fix\" (sửa chữa) khi thêm -ing viết đúng là gì?", "options": ["fixxing", "fixing", "fixeing", "fixying"], "answer": 1, "explain": "Chữ cuối là \"x\" thuộc nhóm ngoại lệ w, x, y → KHÔNG gấp đôi: fixing."},
            {"q": "Câu 10: Cụm động từ \"shut down\" (tắt máy) khi thêm -ing viết đúng là gì?", "options": ["shut downing", "shuting down", "shutting down", "shutting downing"], "answer": 2, "explain": "Chỉ thêm -ing vào động từ đứng trước \"shut\" (1 âm tiết, u + t → gấp đôi t): shutting down."},
            {"q": "Câu 11: Cụm động từ \"pick up\" (nhặt lên / đón) khi thêm -ing viết đúng là gì?", "options": ["pick upping", "picking up", "pickking up", "picking upping"], "answer": 1, "explain": "Chỉ thêm -ing vào động từ \"pick\" (kết thúc 2 phụ âm ck nên không gấp đôi) → picking up."},
            {"q": "Câu 12: Cụm động từ \"get up\" (thức dậy) khi thêm -ing viết đúng là gì?", "options": ["get upping", "geting up", "getting up", "getting upping"], "answer": 2, "explain": "Thêm -ing vào động từ đứng trước \"get\" (1 âm tiết, e + t → gấp đôi t): getting up."}
        ]
    },
    {
        "id": "qua-khu-don",
        "num": "15",
        "category": "Quá khứ đơn",
        "group": "Các thì",
        "icon": "fa-backward-step",
        "accent": "indigo",
        "shortDesc": "Tách rõ 2 bảng Động từ thường & To be (was/were), bảng bất quy tắc và dấu hiệu",
        "title": "Thì Quá Khứ Đơn (Past Simple)",
        "formula": "Dùng cho hành động đã xảy ra và kết thúc hẳn trong quá khứ. | Dấu hiệu: yesterday (hôm qua), ago (cách đây), last week/month/year (trước), in + năm quá khứ.",
        "summary": "Quá khứ đơn chia làm 2 bảng rõ ràng giống Hiện tại đơn: Động từ thường (dùng V2/ed và mượn did) và Động từ To be (dùng was / were).",
        "points": [
            {
                "heading": "Bảng 1: Công thức với Động từ thường (V thường)",
                "rows": [
                    {"rule": "Khẳng định (+)", "detail": "S + V2 (bất quy tắc) / V-ed + O | Tất cả chủ ngữ dùng chung 1 dạng (không phân biệt ít / nhiều)", "example": "I visited Hue • She went home • They finished work"},
                    {"rule": "Phủ định (-)", "detail": "S + didn't + Vo + O | Đã mượn didn't thì động từ trả về nguyên mẫu Vo", "example": "I didn't go • They didn't finish • She didn't call"},
                    {"rule": "Câu hỏi (?)", "detail": "Did + S + Vo + O? | Đảo Did lên đầu câu, động từ giữ nguyên Vo", "example": "Did you see him? • Did she call yesterday?"},
                    {"rule": "Quy tắc thêm -ed", "detail": "Thông thường thêm -ed | Tận cùng -e chỉ thêm -d | Phụ âm + y → đổi thành -ied | 1 âm tiết [1 nguyên âm + 1 phụ âm] → gấp đôi chữ cuối", "example": "work → worked • live → lived • study → studied • stop → stopped"}
                ]
            },
            {
                "heading": "Bảng 2: Công thức với Động từ To be (was / were)",
                "rows": [
                    {"rule": "Khẳng định (+)", "detail": "S + was / were + Danh từ / Tính từ", "example": "He was tired • We were at the office"},
                    {"rule": "Phủ định (-)", "detail": "S + wasn't / weren't + Danh từ / Tính từ | Thêm \"not\" ngay sau was/were (KHÔNG mượn didn't)", "example": "She wasn't at home • They weren't busy"},
                    {"rule": "Câu hỏi (?)", "detail": "Was / Were + S + Danh từ / Tính từ? | Đảo Was / Were ra đầu câu (KHÔNG mượn Did)", "example": "Was he late? • Were you busy yesterday?"},
                    {"rule": "Cách chia was / were", "detail": "I / He / She / It / Số ít + was | You / We / They / Số nhiều + were", "example": "I was a student • She was happy • They were here"}
                ]
            },
            {
                "heading": "Bảng 3: 12 Động từ Bất Quy Tắc hay dùng nhất (V1 → V2)",
                "rows": [
                    {"rule": "Đi / Đến / Làm", "detail": "go → went | come → came | do → did | make → made", "example": "She went to work • I made a cake"},
                    {"rule": "Ăn / Uống / Mua / Lấy", "detail": "eat → ate | drink → drank | buy → bought | take → took", "example": "We ate pho • He bought a laptop"},
                    {"rule": "Thấy / Có / Gặp / Cho", "detail": "see → saw | have → had | meet → met | give → gave", "example": "I saw Nam • They had a meeting"}
                ]
            },
            {
                "heading": "Dấu hiệu nhận biết Thì Quá Khứ Đơn",
                "bullets": [
                    "yesterday (hôm qua), last night / week / month / year (tối qua / tuần trước / năm ngoái).",
                    "Khoảng thời gian + ago (2 days ago, a week ago, 3 years ago).",
                    "in + năm trong quá khứ (in 2022, in 2024), this morning (khi buổi sáng đã qua)."
                ]
            }
        ],
        "tip": "Nhớ 2 quy tắc vàng: Với V thường, đã có \"didn't\" hoặc \"Did\" thì động từ phía sau BẮT BUỘC là nguyên mẫu Vo (sai: didn't went → đúng: didn't go). Với To be (was/were) thì tự phủ định và tự đảo lên đầu câu, KHÔNG mượn Did.",
        "quiz": [
            {"q": "Câu 1: \"I ___ (visit) my grandparents yesterday.\"", "options": ["visit", "visited", "visiting", "visits"], "answer": 1, "explain": "Có \"yesterday\" → chia Quá khứ đơn, thêm -ed: visited."},
            {"q": "Câu 2: \"She ___ (go) to Ha Noi last week.\"", "options": ["go", "goed", "went", "gone"], "answer": 2, "explain": "Có \"last week\" → dùng V2 bất quy tắc của \"go\" là \"went\"."},
            {"q": "Câu 3: \"They ___ (not/finish) the report last night.\"", "options": ["don't finish", "didn't finish", "didn't finished", "weren't finish"], "answer": 1, "explain": "Phủ định V thường ở Quá khứ đơn: didn't + Vo → didn't finish."},
            {"q": "Câu 4: \"___ (you/see) Nam two days ago?\"", "options": ["Do you see", "Did you saw", "Did you see", "Were you see"], "answer": 2, "explain": "Câu hỏi V thường ở Quá khứ đơn: Did + S + Vo → Did you see?"},
            {"q": "Câu 5: \"He ___ (be) very tired yesterday.\"", "options": ["was", "were", "is", "did"], "answer": 0, "explain": "Chủ ngữ số ít \"He\" đi với to be quá khứ \"was\"."},
            {"q": "Câu 6: \"We ___ (be) at the office last Monday.\"", "options": ["was", "were", "are", "did"], "answer": 1, "explain": "Chủ ngữ số nhiều \"We\" đi với to be quá khứ \"were\"."},
            {"q": "Câu 7: \"She ___ (not/be) at home last night.\"", "options": ["wasn't", "weren't", "didn't be", "isn't"], "answer": 0, "explain": "Phủ định của to be \"was\" là \"wasn't\" (không mượn didn't)."},
            {"q": "Câu 8: \"I ___ (buy) a new laptop in 2024.\"", "options": ["buy", "buyed", "bought", "buying"], "answer": 2, "explain": "Mốc năm quá khứ \"in 2024\" → V2 của \"buy\" là \"bought\"."},
            {"q": "Câu 9: \"My team ___ (have) a meeting this morning.\"", "options": ["has", "had", "haved", "having"], "answer": 1, "explain": "V2 của \"have\" là \"had\"."},
            {"q": "Câu 10: \"Did she ___ (call) you yesterday?\"", "options": ["call", "called", "calls", "calling"], "answer": 0, "explain": "Đã có \"Did\" đầu câu nên động từ chính giữ nguyên Vo: call."},
            {"q": "Nhóm từ nào là dấu hiệu của Thì Quá Khứ Đơn?", "options": ["now, at the moment", "yesterday, ago, last week", "every day, usually", "tomorrow, next year"], "answer": 1, "explain": "yesterday, ago, last week chỉ thời gian đã kết thúc trong quá khứ."},
            {"q": "Tìm & sửa lỗi sai: \"He didn't went to school yesterday.\"", "options": ["didn't → don't", "went → go", "school → schools", "Câu đã đúng"], "answer": 1, "explain": "Sau \"didn't\" phải đưa động từ về nguyên mẫu Vo → sửa \"went\" thành \"go\"."}
        ]
    },
    {
        "id": "qua-khu-tiep-dien",
        "num": "16",
        "category": "Quá khứ tiếp diễn",
        "group": "Các thì",
        "icon": "fa-hourglass-half",
        "accent": "violet",
        "shortDesc": "Công thức was/were + V-ing và cách nối 2 hành động với When / While",
        "title": "Thì Quá Khứ Tiếp Diễn (Past Continuous)",
        "formula": "Công thức cốt lõi: S + was / were + V-ing. | Dùng khi 1 hành động ĐANG xảy ra tại giờ cụ thể trong quá khứ (at 8 PM yesterday). | Hoặc 1 việc đang xảy ra (was/were + V-ing) thì việc khác xen vào (V2/ed).",
        "summary": "Giống Hiện tại tiếp diễn, chỉ đổi am/is/are thành was/were để nói về hành động đang diễn ra trong quá khứ.",
        "points": [
            {
                "heading": "Bảng 1: Công thức Thì Quá Khứ Tiếp Diễn",
                "rows": [
                    {"rule": "Khẳng định (+)", "detail": "S + was / were + V-ing", "example": "I was studying at 9 PM • They were playing soccer"},
                    {"rule": "Phủ định (-)", "detail": "S + wasn't / weren't + V-ing", "example": "She wasn't sleeping • We weren't listening"},
                    {"rule": "Câu hỏi (?)", "detail": "Was / Were + S + V-ing? | Đảo Was / Were ra đầu câu", "example": "Were you watching TV at 8 PM? • Was he working?"},
                    {"rule": "Cách chia was / were", "detail": "I / He / She / It / Số ít + was | You / We / They / Số nhiều + were", "example": "I was reading • He was cooking • They were waiting"}
                ]
            },
            {
                "heading": "Bảng 2: Cách kết hợp When & While trong quá khứ",
                "rows": [
                    {"rule": "1 việc đang làm, 1 việc xen vào", "detail": "Việc đang diễn ra (dài): was / were + V-ing | Việc xen ngang (ngắn): Quá khứ đơn (V2/ed)", "example": "I was cooking when he called • While we were walking, it rained"},
                    {"rule": "2 việc xảy ra song song", "detail": "Cả 2 vế nối bằng \"while\" đều chia was / were + V-ing", "example": "I was reading while my sister was listening to music"}
                ]
            },
            {
                "heading": "Dấu hiệu nhận biết Thì Quá Khứ Tiếp Diễn",
                "bullets": [
                    "Giờ cụ thể + thời gian quá khứ: at 8 PM yesterday, at 7 AM last Monday.",
                    "at this time + thời gian quá khứ: at this time last week / last year.",
                    "Câu có liên từ when (khi) hoặc while (trong khi) kể chuyện trong quá khứ."
                ]
            }
        ],
        "tip": "Mẹo phân biệt When / While cực dễ: Sau \"while\" (trong khi) thường là việc ĐANG làm (was/were + V-ing); sau \"when\" (khi) thường là việc xen ngang bất ngờ (V2/ed).",
        "quiz": [
            {"q": "Câu 1: \"At 8 PM yesterday, I ___ (watch) a movie.\"", "options": ["watched", "was watching", "were watching", "am watching"], "answer": 1, "explain": "Có giờ cụ thể quá khứ \"At 8 PM yesterday\" và chủ ngữ \"I\" → was watching."},
            {"q": "Câu 2: \"They ___ (play) football at this time last Sunday.\"", "options": ["played", "was playing", "were playing", "are playing"], "answer": 2, "explain": "Chủ ngữ \"They\" + thời điểm cụ thể quá khứ → were playing."},
            {"q": "Câu 3: \"I ___ (cook) dinner when the phone rang.\"", "options": ["cooked", "was cooking", "were cooking", "am cooking"], "answer": 1, "explain": "Đang nấu ăn (was cooking) thì điện thoại reo (rang)."},
            {"q": "Câu 4: \"While we were walking home, it suddenly ___ (start) to rain.\"", "options": ["starts", "started", "was starting", "were starting"], "answer": 1, "explain": "Hành động xen ngang đột ngột (trời đổ mưa) chia Quá khứ đơn: started."},
            {"q": "Câu 5: \"She ___ (not/sleep) at 10 PM last night.\"", "options": ["didn't sleep", "wasn't sleeping", "weren't sleeping", "isn't sleeping"], "answer": 1, "explain": "Chủ ngữ \"She\" phủ định Quá khứ tiếp diễn → wasn't sleeping."},
            {"q": "Câu 6: \"What ___ (you/do) at 7 AM yesterday?\"", "options": ["did you do", "was you doing", "were you doing", "are you doing"], "answer": 2, "explain": "Chủ ngữ \"you\" đi với \"were\" → What were you doing?"},
            {"q": "Câu 7: \"While my mom was cooking, my dad ___ (read) the newspaper.\"", "options": ["read", "was reading", "were reading", "reads"], "answer": 1, "explain": "Hai hành động xảy ra song song cùng lúc → was reading."},
            {"q": "Câu 8: \"He broke his leg while he ___ (ski).\"", "options": ["skied", "was skiing", "were skiing", "is skiing"], "answer": 1, "explain": "Sau \"while\" là hành động đang diễn ra → was skiing."},
            {"q": "Câu 9: \"___ (they/wait) for the bus when you saw them?\"", "options": ["Did they wait", "Was they waiting", "Were they waiting", "Are they waiting"], "answer": 2, "explain": "Chủ ngữ \"they\" đang chờ lúc bạn thấy → Were they waiting?"},
            {"q": "Câu 10: \"We ___ (not/listen) when the teacher asked the question.\"", "options": ["wasn't listening", "weren't listening", "didn't listen", "aren't listening"], "answer": 1, "explain": "Chủ ngữ \"We\" phủ định Quá khứ tiếp diễn → weren't listening."}
        ]
    },
    {
        "id": "tuong-lai",
        "num": "17",
        "category": "Thì Tương lai",
        "group": "Các thì",
        "icon": "fa-forward",
        "accent": "blue",
        "shortDesc": "Tách rõ 2 bảng: Tương lai đơn (Will) và Tương lai gần (Be going to)",
        "title": "Thì Tương Lai (Will & Be going to)",
        "formula": "Dùng WILL: quyết định ngay lúc nói, lời hứa, dự đoán theo suy nghĩ (I think...). | Dùng BE GOING TO: kế hoạch đã chuẩn bị trước hoặc dự đoán có bằng chứng nhìn thấy rõ. | Dấu hiệu: tomorrow, tonight, next week / month / year.",
        "summary": "Tiếng Anh có 2 cách nói về tương lai thông dụng nhất: Will (bộc phát / hứa hẹn) và Be going to (đã có kế hoạch từ trước).",
        "points": [
            {
                "heading": "Bảng 1: Tương lai đơn với WILL",
                "rows": [
                    {"rule": "Khẳng định (+)", "detail": "S + will + Vo | Tất cả chủ ngữ dùng chung \"will\", động từ sau will luôn là Vo", "example": "I will open the window • I promise I will help"},
                    {"rule": "Phủ định (-)", "detail": "S + won't (will not) + Vo", "example": "She won't come tomorrow • I won't forget"},
                    {"rule": "Câu hỏi (?)", "detail": "Will + S + Vo? | Đảo Will lên đầu câu", "example": "Will you join us tonight? • Will it rain?"},
                    {"rule": "Khi nào dùng WILL?", "detail": "1. Quyết định ngay lúc nói | 2. Lời hứa, đề nghị giúp đỡ | 3. Dự đoán theo suy nghĩ (I think, I hope, maybe)", "example": "I think our team will win • I will help you"}
                ]
            },
            {
                "heading": "Bảng 2: Tương lai gần với BE GOING TO",
                "rows": [
                    {"rule": "Khẳng định (+)", "detail": "S + am / is / are + going to + Vo", "example": "We are going to visit Da Lat • He is going to buy a car"},
                    {"rule": "Phủ định (-)", "detail": "S + am not / isn't / aren't + going to + Vo", "example": "They aren't going to go • She isn't going to move"},
                    {"rule": "Câu hỏi (?)", "detail": "Am / Is / Are + S + going to + Vo? | Đảo To be ra đầu câu", "example": "Are you going to buy it? • Is he going to study abroad?"},
                    {"rule": "Khi nào dùng BE GOING TO?", "detail": "1. Kế hoạch, dự định đã lên lịch từ trước (đã mua vé, đang tiết kiệm...) | 2. Dự đoán có dấu hiệu rõ ngay trước mắt", "example": "Look at the dark clouds! It is going to rain"}
                ]
            },
            {
                "heading": "Dấu hiệu nhận biết Thì Tương Lai",
                "bullets": [
                    "tomorrow (ngày mai), tonight (tối nay), soon (sớm thôi).",
                    "next week / month / year / Monday (tuần tới / tháng tới / năm tới).",
                    "in + thời gian tới (in 2 days, in 10 minutes), I think / I hope / I promise."
                ]
            }
        ],
        "tip": "Mẹo chọn nhanh 2 giây: Thấy \"I think / I promise / quyết định ngay lúc nói\" → chọn WILL. Thấy \"đã đặt vé / đang tiết kiệm tiền / Look at those clouds!\" → chọn BE GOING TO.",
        "quiz": [
            {"q": "Quyết định tức thì: \"It's hot in here.\" – \"I ___ open the window.\"", "options": ["will", "am going to", "am", "did"], "answer": 0, "explain": "Quyết định đưa ra ngay lúc nói → dùng \"will\"."},
            {"q": "Kế hoạch đã đặt sẵn: \"We ___ visit Da Lat next week. We already booked the hotel.\"", "options": ["will", "going to", "are going to", "is going to"], "answer": 2, "explain": "Đã lên kế hoạch & đặt khách sạn từ trước, chủ ngữ \"We\" → are going to."},
            {"q": "Câu 3: \"She ___ (not/come) to the meeting tomorrow.\"", "options": ["not will come", "won't come", "won't comes", "doesn't will come"], "answer": 1, "explain": "Phủ định của \"will\" là \"won't + Vo\": won't come."},
            {"q": "Dự đoán có bằng chứng: \"Look at those dark clouds! It ___ rain.\"", "options": ["will", "is going to", "are going to", "rains"], "answer": 1, "explain": "Thấy mây đen dày đặc (dấu hiệu rõ trước mắt) → is going to."},
            {"q": "Lời hứa: \"I promise I ___ help you with this task.\"", "options": ["will", "am going to", "was", "did"], "answer": 0, "explain": "Sau \"I promise\" (lời hứa) luôn dùng \"will\"."},
            {"q": "Câu 6: \"___ you join us for dinner tonight?\"", "options": ["Will", "Are", "Do", "Did"], "answer": 0, "explain": "Câu hỏi tương lai đi với Vo \"join\" → Will you join...?"},
            {"q": "Kế hoạch đã chuẩn bị: \"He ___ (buy) a new car next year. He is saving money.\"", "options": ["will buys", "is going to buy", "are going to buy", "buys"], "answer": 1, "explain": "Đã có dự định và đang tiết kiệm tiền → is going to buy."},
            {"q": "Động từ đứng ngay sau \"will\" luôn ở dạng nào?", "options": ["Vo (nguyên mẫu)", "V-ing", "V-ed", "To + Vo"], "answer": 0, "explain": "Sau \"will\" luôn giữ nguyên mẫu Vo."},
            {"q": "Dự đoán cá nhân: \"I think our team ___ win the match.\"", "options": ["will", "is going to", "was going to", "wins"], "answer": 0, "explain": "Sau \"I think\" (suy nghĩ cá nhân) → dùng \"will\"."},
            {"q": "Câu 10: \"They ___ (not/go) to the party tomorrow because they planned a trip.\"", "options": ["isn't going to go", "not going to go", "aren't going to go", "don't going to go"], "answer": 2, "explain": "Chủ ngữ \"They\" phủ định với \"be going to\" → aren't going to go."}
        ]
    },
    {
        "id": "hien-tai-hoan-thanh",
        "num": "18",
        "category": "Hiện tại hoàn thành",
        "group": "Các thì",
        "icon": "fa-check-double",
        "accent": "emerald",
        "shortDesc": "Công thức have/has + V3/ed, cách chia have/has và phân biệt FOR vs SINCE",
        "title": "Thì Hiện Tại Hoàn Thành (Present Perfect)",
        "formula": "Công thức cốt lõi: S + have / has + V3/ed. | Dùng cho việc bắt đầu trong quá khứ kéo dài đến hiện tại, việc vừa xảy ra hoặc trải nghiệm sống. | FOR + khoảng thời gian (for 3 years) | SINCE + mốc thời gian (since 2022).",
        "summary": "Thì này luôn nối quá khứ với hiện tại (không nêu rõ thời điểm cụ thể như yesterday hay last week).",
        "points": [
            {
                "heading": "Bảng 1: Công thức Thì Hiện Tại Hoàn Thành",
                "rows": [
                    {"rule": "Khẳng định (+)", "detail": "S + have / has + V3/ed", "example": "I have lived here for 5 years • She has finished the report"},
                    {"rule": "Phủ định (-)", "detail": "S + haven't / hasn't + V3/ed | Hay đi với \"yet\" ở cuối câu", "example": "We haven't seen him • He hasn't called me yet"},
                    {"rule": "Câu hỏi (?)", "detail": "Have / Has + S + V3/ed? | Đảo Have / Has lên đầu câu", "example": "Have you ever been to Japan? • Has she read this book yet?"},
                    {"rule": "Cách chia have / has", "detail": "I / You / We / They / Số nhiều + have | He / She / It / Số ít + has", "example": "We have worked • She has arrived"}
                ]
            },
            {
                "heading": "Bảng 2: Phân biệt FOR / SINCE & Dấu hiệu hay gặp",
                "rows": [
                    {"rule": "FOR + Khoảng thời gian", "detail": "Hỏi \"được bao lâu?\" (2 tiếng, 3 tháng, 5 năm...)", "example": "for 2 hours • for 3 months • for 5 years • for a long time"},
                    {"rule": "SINCE + Mốc thời gian", "detail": "Hỏi \"từ khi nào?\" (từ 2022, từ thứ Hai, từ năm ngoái...)", "example": "since 2022 • since Monday • since last year"},
                    {"rule": "just / already / ever / never", "detail": "Đứng GIỮA have/has và V3/ed | just (vừa mới) • already (đã rồi) • ever (đã từng) • never (chưa bao giờ)", "example": "She has just arrived • They have already eaten"},
                    {"rule": "yet (chưa)", "detail": "Đứng CUỐI câu Phủ định (-) và Câu hỏi (?)", "example": "He hasn't called yet • Have you done it yet?"}
                ]
            }
        ],
        "tip": "Phân biệt nhanh với Quá khứ đơn: Thấy mốc thời gian đã qua hẳn (yesterday, last week, in 2020) → Quá khứ đơn. Thấy for, since, just, already, yet, ever, never → Hiện tại hoàn thành!",
        "quiz": [
            {"q": "Câu 1: \"I ___ (live) in this city for 5 years.\"", "options": ["live", "have lived", "has lived", "am living"], "answer": 1, "explain": "Có \"for 5 years\" và chủ ngữ \"I\" → have lived."},
            {"q": "Câu 2: \"She ___ (work) at this company since 2022.\"", "options": ["worked", "have worked", "has worked", "is working"], "answer": 2, "explain": "Có \"since 2022\" và chủ ngữ số ít \"She\" → has worked."},
            {"q": "Chọn từ đúng: \"We have studied English ___ three months.\"", "options": ["for", "since", "ago", "in"], "answer": 0, "explain": "\"three months\" là khoảng thời gian → dùng \"for\"."},
            {"q": "Chọn từ đúng: \"He has known her ___ last year.\"", "options": ["for", "since", "ago", "at"], "answer": 1, "explain": "\"last year\" là mốc thời gian bắt đầu → dùng \"since\"."},
            {"q": "Câu 5: \"They ___ (already/finish) their homework.\"", "options": ["already finished", "have already finished", "has already finished", "are already finishing"], "answer": 1, "explain": "Chủ ngữ \"They\" + have + already + V3/ed."},
            {"q": "Chọn từ đúng: \"He hasn't called me ___.\"", "options": ["already", "just", "yet", "ever"], "answer": 2, "explain": "\"yet\" (chưa) đứng ở cuối câu phủ định và câu hỏi."},
            {"q": "Câu 7: \"Have you ___ (ever/be) to Japan?\"", "options": ["ever was", "ever been", "been ever", "ever being"], "answer": 1, "explain": "V3 của \"be\" là \"been\"; \"ever\" đứng trước V3: Have you ever been...?"},
            {"q": "Câu 8: \"She ___ (just/arrive) at the airport.\"", "options": ["just arrived", "have just arrived", "has just arrived", "is just arriving"], "answer": 2, "explain": "Chủ ngữ \"She\" + has + just + V3/ed: has just arrived."},
            {"q": "Câu 9: \"We ___ (not/see) each other for a long time.\"", "options": ["didn't see", "haven't seen", "hasn't seen", "don't see"], "answer": 1, "explain": "Có \"for a long time\" và V3 của \"see\" là \"seen\" → haven't seen."},
            {"q": "Câu 10: \"___ (she/read) this book yet?\"", "options": ["Did she read", "Have she read", "Has she read", "Does she read"], "answer": 2, "explain": "Có \"yet\" và chủ ngữ \"she\" → Has she read...?"}
        ]
    },
    // ==================== PHẦN 4: NGỮ PHÁP (19 → 24) ====================
    {
        "id": "so-sanh",
        "num": "19",
        "category": "Câu So sánh",
        "group": "Ngữ pháp",
        "icon": "fa-scale-balanced",
        "accent": "rose",
        "shortDesc": "Tách rõ So sánh bằng, So sánh hơn, So sánh nhất và 4 từ bất quy tắc",
        "title": "Câu So Sánh (Bằng / Hơn / Nhất)",
        "formula": "So sánh bằng: as + Tính từ + as. | So sánh hơn: Ngắn thêm -er + than | Dài dùng more + Tính từ + than. | So sánh nhất: Ngắn dùng the + Tính từ-est | Dài dùng the most + Tính từ.",
        "summary": "Tính từ ngắn = 1 âm tiết (tall, big) hoặc 2 âm tiết đuôi -y (happy, easy). Tính từ dài = từ 2 âm tiết trở lên (modern, expensive).",
        "points": [
            {
                "heading": "Bảng 1: So sánh Bằng & So sánh Hơn (2 đối tượng)",
                "rows": [
                    {"rule": "So sánh bằng", "detail": "Khẳng định: as + Tính từ + as | Phủ định: not as + Tính từ + as", "example": "as tall as • as heavy as • not as fast as"},
                    {"rule": "So sánh hơn — Tính từ NGẮN", "detail": "Tính từ + er + than | Đuôi -y đổi thành -ier (happy → happier) | 1 nguyên âm + 1 phụ âm gấp đôi chữ cuối (big → bigger)", "example": "taller than • bigger than • happier than"},
                    {"rule": "So sánh hơn — Tính từ DÀI", "detail": "more + Tính từ dài + than", "example": "more expensive than • more interesting than"}
                ]
            },
            {
                "heading": "Bảng 2: So sánh Nhất (từ 3 đối tượng trở lên) & Bất quy tắc",
                "rows": [
                    {"rule": "So sánh nhất — Tính từ NGẮN", "detail": "the + Tính từ + est (đuôi -y đổi thành -iest)", "example": "the tallest • the biggest • the happiest"},
                    {"rule": "So sánh nhất — Tính từ DÀI", "detail": "the most + Tính từ dài", "example": "the most expensive • the most interesting"},
                    {"rule": "good / well (tốt) & bad (tệ)", "detail": "good → better → the best | bad → worse → the worst", "example": "better than • the best student • worse than"},
                    {"rule": "much / many & little", "detail": "much / many → more → the most | little → less → the least", "example": "more time • the most popular • less money"}
                ]
            }
        ],
        "tip": "KHÔNG bao giờ dùng kép vừa \"more\" vừa \"-er\" (sai: \"more taller\" → đúng: \"taller\"). Và so sánh nhất luôn phải có chữ \"the\" đứng trước!",
        "quiz": [
            {"q": "Câu 1: \"My room is ___ (big) than yours.\"", "options": ["biger", "bigger", "more big", "biggest"], "answer": 1, "explain": "\"big\" là tính từ ngắn (i + g) → gấp đôi g rồi thêm -er: bigger."},
            {"q": "Câu 2: \"This laptop is ___ (expensive) than that one.\"", "options": ["expensiver", "most expensive", "more expensive", "as expensive"], "answer": 2, "explain": "\"expensive\" là tính từ dài → more expensive."},
            {"q": "Câu 3: \"He is the ___ (tall) student in my class.\"", "options": ["tall", "taller", "tallest", "most tall"], "answer": 2, "explain": "So sánh nhất với tính từ ngắn \"tall\" → the tallest."},
            {"q": "Câu 4: \"This is the ___ (interesting) movie I've ever seen.\"", "options": ["interestinger", "more interesting", "most interesting", "interestingest"], "answer": 2, "explain": "So sánh nhất với tính từ dài \"interesting\" → the most interesting."},
            {"q": "Câu 5: \"Your English is ___ (good) than mine.\"", "options": ["gooder", "better", "best", "more good"], "answer": 1, "explain": "So sánh hơn bất quy tắc của \"good\" là \"better\"."},
            {"q": "Câu 6: \"She is the ___ (good) singer in the contest.\"", "options": ["goodest", "better", "best", "most good"], "answer": 2, "explain": "So sánh nhất bất quy tắc của \"good\" là \"the best\"."},
            {"q": "Câu 7: \"Today's weather is ___ (bad) than yesterday.\"", "options": ["badder", "worse", "worst", "more bad"], "answer": 1, "explain": "So sánh hơn bất quy tắc của \"bad\" là \"worse\"."},
            {"q": "Câu 8: \"She looks ___ (happy) today than yesterday.\"", "options": ["happyer", "happier", "more happy", "happiest"], "answer": 1, "explain": "Tính từ 2 âm tiết đuôi -y coi như tính từ ngắn: đổi y → ier (happier)."},
            {"q": "Câu 9: \"This bag is ___ heavy ___ that one.\"", "options": ["as / as", "more / than", "the / of", "so / than"], "answer": 0, "explain": "Cấu trúc so sánh bằng: as + Adj + as."},
            {"q": "Tìm & sửa lỗi sai: \"He is more taller than his brother.\"", "options": ["is → are", "Bỏ \"more\"", "than → as", "Câu đã đúng"], "answer": 1, "explain": "Không dùng \"more\" kèm đuôi -er → chỉ viết \"taller\"."}
        ]
    },
    {
        "id": "luong-tu",
        "num": "20",
        "category": "Lượng từ (Some / Any / Much / Many)",
        "group": "Ngữ pháp",
        "icon": "fa-cubes-stacked",
        "accent": "amber",
        "shortDesc": "Chia 2 bảng rõ ràng: Some vs Any và nhóm Đếm được vs Không đếm được",
        "title": "Lượng từ cơ bản (Some / Any / Much / Many)",
        "formula": "SOME: câu khẳng định (+) và câu mời lịch sự. | ANY: câu phủ định (-) và câu hỏi (?). | MANY / A FEW + Danh từ đếm được số nhiều. | MUCH / A LITTLE + Danh từ không đếm được. | A LOT OF: dùng được cho cả 2 loại.",
        "summary": "Khi chọn lượng từ chỉ cần nhìn 2 thứ: Câu thuộc loại nào (+ / - / ?) và Danh từ phía sau đếm được hay không.",
        "points": [
            {
                "heading": "Bảng 1: Phân biệt SOME và ANY (xét theo loại câu)",
                "rows": [
                    {"rule": "SOME (một vài / một ít)", "detail": "Dùng trong câu Khẳng định (+) | Dùng trong câu mời / xin lịch sự (Would you like...?)", "example": "I need some water • She has some books • Would you like some tea?"},
                    {"rule": "ANY (bất kỳ / chút nào)", "detail": "Dùng trong câu Phủ định (-) và Câu hỏi (?) thông thường", "example": "I don't have any money • Do you have any questions?"}
                ]
            },
            {
                "heading": "Bảng 2: Nhóm chỉ số lượng Nhiều / Ít (xét theo Danh từ)",
                "rows": [
                    {"rule": "MANY / A FEW (Đếm được số nhiều)", "detail": "CHỈ đi với Danh từ đếm được số nhiều (students, friends, apples...) | many = nhiều • a few = một vài", "example": "How many students? • many friends • a few apples"},
                    {"rule": "MUCH / A LITTLE (Không đếm được)", "detail": "CHỈ đi với Danh từ không đếm được (water, time, money, sugar...) | much = nhiều • a little = một ít", "example": "How much time? • not much milk • a little sugar"},
                    {"rule": "A LOT OF / LOTS OF (Dùng cho cả 2)", "detail": "Nghĩa là \"rất nhiều\" | Đi được với CẢ đếm được số nhiều và không đếm được (chủ yếu câu khẳng định)", "example": "a lot of books • a lot of water • lots of people"}
                ]
            }
        ],
        "tip": "Mẹo tránh bẫy: Gặp câu hỏi mời đồ ăn thức uống (\"Would you like...?\" / \"Can I have...?\") thì luôn dùng SOME chứ KHÔNG dùng ANY dù cuối câu có dấu hỏi!",
        "quiz": [
            {"q": "Câu 1: \"I need ___ water, please.\"", "options": ["some", "any", "many", "a few"], "answer": 0, "explain": "Câu khẳng định → dùng \"some\"."},
            {"q": "Câu 2: \"Do you have ___ questions?\"", "options": ["some", "any", "much", "a little"], "answer": 1, "explain": "Câu hỏi thông thường → dùng \"any\"."},
            {"q": "Câu 3: \"She doesn't have ___ money left.\"", "options": ["some", "any", "many", "a few"], "answer": 1, "explain": "Câu phủ định → dùng \"any\"."},
            {"q": "Câu 4: \"How ___ students are there in your class?\"", "options": ["much", "many", "a little", "any"], "answer": 1, "explain": "\"students\" đếm được số nhiều → dùng \"How many\"."},
            {"q": "Câu 5: \"How ___ time do we have left?\"", "options": ["much", "many", "a few", "few"], "answer": 0, "explain": "\"time\" không đếm được → dùng \"How much\"."},
            {"q": "Lời mời lịch sự: \"Would you like ___ tea?\"", "options": ["some", "any", "many", "a few"], "answer": 0, "explain": "Câu mời lịch sự (Would you like...?) dùng \"some\"."},
            {"q": "Câu 7: \"There are ___ books on the shelf.\"", "options": ["much", "a little", "a lot of", "any"], "answer": 2, "explain": "\"a lot of\" dùng cho danh từ số nhiều \"books\" ở câu khẳng định."},
            {"q": "Câu 8: \"I have ___ close friends in Da Nang.\"", "options": ["a little", "a few", "much", "any"], "answer": 1, "explain": "\"friends\" đếm được số nhiều → dùng \"a few\"."},
            {"q": "Câu 9: \"Add ___ sugar to the coffee, please.\"", "options": ["a little", "a few", "many", "any"], "answer": 0, "explain": "\"sugar\" không đếm được → dùng \"a little\"."},
            {"q": "Câu 10: \"There isn't ___ milk in the fridge.\"", "options": ["much", "many", "a few", "some"], "answer": 0, "explain": "Câu phủ định với danh từ không đếm được \"milk\" → dùng \"much\"."}
        ]
    },
    {
        "id": "cau-hoi-wh",
        "num": "21",
        "category": "Câu hỏi Wh- & Yes/No",
        "group": "Ngữ pháp",
        "icon": "fa-circle-question",
        "accent": "sky",
        "shortDesc": "Tách rõ 2 bảng Câu hỏi Động từ thường & To be kèm 7 từ để hỏi Wh-",
        "title": "Câu hỏi Yes/No & Từ để hỏi Wh-",
        "formula": "Với Động từ thường: mượn Do / Does / Did đặt trước Chủ ngữ (Where do you live?). | Với Động từ To be: đảo am / is / are / was / were ra trước Chủ ngữ (Why are you late?). | Riêng Who hỏi trực tiếp người làm hành động: KHÔNG mượn do/does/did (Who called you?).",
        "summary": "Đặt câu hỏi trong tiếng Anh chỉ cần chia đúng 2 loại: câu có Động từ thường (phải mượn trợ động từ) và câu có To be (chỉ việc đảo To be lên trước).",
        "points": [
            {
                "heading": "Bảng 1: Đặt câu hỏi với Động từ thường (V thường)",
                "rows": [
                    {"rule": "Câu hỏi Yes / No", "detail": "Hiện tại: Do / Does + S + Vo? | Quá khứ: Did + S + Vo?", "example": "Do you work here? • Does she like tea? • Did you buy it?"},
                    {"rule": "Câu hỏi có từ để hỏi Wh-", "detail": "Wh- + do / does / did + S + Vo? | Bắt buộc có do/does/did trước Chủ ngữ, động từ luôn là Vo", "example": "Where do you live? • When does the class start? • What did you buy?"},
                    {"rule": "Ngoại lệ: Who hỏi Chủ ngữ", "detail": "Who + Động từ (chia thì) + O? | KHÔNG mượn do / does / did", "example": "Who called you? • Who teaches this class?"}
                ]
            },
            {
                "heading": "Bảng 2: Đặt câu hỏi với Động từ To be (am / is / are / was / were)",
                "rows": [
                    {"rule": "Câu hỏi Yes / No", "detail": "Am / Is / Are / Was / Were + S + ...? | Chỉ việc đảo To be lên đầu câu (KHÔNG mượn Do/Does/Did)", "example": "Are you ready? • Is she a student? • Were you tired?"},
                    {"rule": "Câu hỏi có từ để hỏi Wh-", "detail": "Wh- + am / is / are / was / were + S + ...?", "example": "Why are you late? • Who is that man? • Where were you yesterday?"}
                ]
            },
            {
                "heading": "Bảng 3: 7 Từ để hỏi (Wh- & How) hay dùng nhất",
                "rows": [
                    {"rule": "What / Which", "detail": "What: Cái gì (hỏi chung) | Which: Cái nào (chọn trong vài phương án)", "example": "What do you do? • Which one do you want, coffee or tea?"},
                    {"rule": "Where / When", "detail": "Where: Ở đâu (nơi chốn) | When: Khi nào (thời gian)", "example": "Where do you live? • When does the train leave?"},
                    {"rule": "Who / Why", "detail": "Who: Ai (người) | Why: Tại sao (trả lời bằng Because)", "example": "Who is he? • Why are you late?"},
                    {"rule": "Cụm How ...", "detail": "How (như thế nào) | How often (bao lâu 1 lần) | How long (bao lâu) | How far (bao xa)", "example": "How often do you exercise? • How far is it?"}
                ]
            }
        ],
        "tip": "Lỗi sai hay gặp nhất: Quên trợ động từ với động từ thường (sai: \"Where you work?\" → đúng: \"Where do you work?\") hoặc mượn nhầm Do/Does cho To be (sai: \"Do you are ready?\" → đúng: \"Are you ready?\").",
        "quiz": [
            {"q": "Chọn từ để hỏi đúng: \"___ do you live?\" – \"In An Giang.\"", "options": ["What", "Where", "When", "Who"], "answer": 1, "explain": "Câu trả lời là nơi chốn → dùng \"Where\" (Ở đâu)."},
            {"q": "Chọn từ để hỏi đúng: \"___ does the class start?\" – \"At 7:30 AM.\"", "options": ["Where", "Who", "When", "Why"], "answer": 2, "explain": "Câu trả lời là mốc thời gian → dùng \"When\" (Khi nào)."},
            {"q": "Chọn từ để hỏi đúng: \"___ are you late?\" – \"Because of the traffic.\"", "options": ["Why", "What", "Where", "How"], "answer": 0, "explain": "Trả lời bằng \"Because\" → hỏi bằng \"Why\" (Tại sao)."},
            {"q": "Chọn câu hỏi đúng ngữ pháp:", "options": ["Where you work?", "Where do you work?", "Where are you work?", "Where does you work?"], "answer": 1, "explain": "Động từ thường \"work\" + chủ ngữ \"you\" → mượn \"do\": Where do you work?"},
            {"q": "Chọn từ để hỏi đúng: \"___ do you go to the gym?\" – \"Three times a week.\"", "options": ["How long", "How far", "How often", "How many"], "answer": 2, "explain": "\"Three times a week\" là tần suất → dùng \"How often\"."},
            {"q": "Chọn từ để hỏi đúng: \"___ is that man over there?\" – \"He is my teacher.\"", "options": ["What", "Where", "Who", "Which"], "answer": 2, "explain": "Hỏi về người → dùng \"Who\"."},
            {"q": "Chọn từ để hỏi đúng: \"___ do you want, coffee or tea?\"", "options": ["Which", "Who", "When", "Where"], "answer": 0, "explain": "Có sẵn 2 lựa chọn (coffee or tea) → dùng \"Which\"."},
            {"q": "Chọn từ để hỏi đúng: \"___ is it from your house to school?\" – \"About 3 km.\"", "options": ["How long", "How often", "How far", "How much"], "answer": 2, "explain": "Hỏi khoảng cách (3 km) → dùng \"How far\"."},
            {"q": "Chọn câu hỏi quá khứ đúng:", "options": ["What did you bought?", "What did you buy?", "What you bought?", "What were you buy?"], "answer": 1, "explain": "Đã mượn \"did\" thì động từ chính giữ nguyên Vo → What did you buy?"},
            {"q": "Chọn câu hỏi đúng khi \"Who\" hỏi trực tiếp Chủ ngữ:", "options": ["Who did call you?", "Who called you?", "Who does called you?", "Who was call you?"], "answer": 1, "explain": "Who hỏi trực tiếp người làm hành động → không mượn did: Who called you?"}
        ]
    },
    {
        "id": "cau-dieu-kien-1",
        "num": "22",
        "category": "Câu Điều kiện loại 1",
        "group": "Ngữ pháp",
        "icon": "fa-code-branch",
        "accent": "violet",
        "shortDesc": "Công thức If + Hiện tại đơn, S + will + Vo và cách dùng Unless",
        "title": "Câu Điều Kiện Loại 1 (Nếu ... thì ...)",
        "formula": "Vế chứa IF chia Hiện tại đơn. | Vế kết quả dùng S + will / can + Vo. | Unless = If ... not (Nếu không / Trừ khi).",
        "summary": "Dùng để nói về một việc có thể xảy ra thật ở hiện tại hoặc tương lai (VD: Nếu trời mưa, chúng tôi sẽ ở nhà).",
        "points": [
            {
                "heading": "Bảng công thức Câu Điều Kiện Loại 1",
                "rows": [
                    {"rule": "1. IF đứng đầu câu", "detail": "If + S + V(Hiện tại đơn), S + will / won't + Vo | Nhớ có dấu phẩy (,) giữa 2 vế", "example": "If it rains, we will stay at home • If you study hard, you will pass"},
                    {"rule": "2. IF đứng giữa câu", "detail": "S + will / won't + Vo + if + S + V(Hiện tại đơn) | Bỏ dấu phẩy ở giữa", "example": "She will be late if she doesn't hurry"},
                    {"rule": "3. Dùng UNLESS (= If ... not)", "detail": "Unless + S + V(Khẳng định), S + will / won't + Vo | Bản thân Unless đã mang nghĩa \"nếu không\" nên không thêm not phía sau", "example": "Unless you leave now, you will miss the train"}
                ]
            },
            {
                "heading": "Lưu ý quan trọng tránh mất điểm",
                "bullets": [
                    "LƯU Ý QUAN TRỌNG: Tuyệt đối KHÔNG dùng \"will\" ngay trong vế có chữ \"If\" (Sai: \"If it will rain\" → Đúng: \"If it rains\").",
                    "Vế kết quả có thể thay \"will\" bằng \"can\" (có thể) hoặc \"should\" (nên) tùy nghĩa câu."
                ]
            }
        ],
        "tip": "Nhớ đúng 1 cặp bài trùng: Cứ thấy vế có IF là chia Hiện tại đơn (he/she/it nhớ thêm s/es), vế kia dùng WILL + Vo!",
        "quiz": [
            {"q": "Câu 1: \"If it ___ (rain) tomorrow, we will stay at home.\"", "options": ["rain", "rains", "will rain", "rained"], "answer": 1, "explain": "Vế If chia Hiện tại đơn; chủ ngữ \"it\" → thêm -s: rains."},
            {"q": "Câu 2: \"If you study hard, you ___ (pass) the exam.\"", "options": ["pass", "passed", "will pass", "passing"], "answer": 2, "explain": "Vế kết quả của Câu điều kiện loại 1 dùng will + Vo: will pass."},
            {"q": "Câu 3: \"She will be late if she ___ (not/hurry).\"", "options": ["don't hurry", "doesn't hurry", "won't hurry", "isn't hurry"], "answer": 1, "explain": "Vế If chia Hiện tại đơn phủ định với \"she\" → doesn't hurry."},
            {"q": "Câu 4: \"If they invite me, I ___ (go) to the party.\"", "options": ["go", "will go", "went", "am go"], "answer": 1, "explain": "Vế kết quả dùng will + Vo: will go."},
            {"q": "Câu 5: \"What will you do if you ___ (miss) the bus?\"", "options": ["miss", "will miss", "missed", "misses"], "answer": 0, "explain": "Vế If chia Hiện tại đơn với \"you\" → giữ nguyên Vo: miss."},
            {"q": "Câu 6: \"If he ___ (have) enough money, he will buy a new bike.\"", "options": ["have", "has", "will have", "had"], "answer": 1, "explain": "Vế If chia Hiện tại đơn với \"he\" → has."},
            {"q": "Cấu trúc chuẩn của Câu điều kiện loại 1 là gì?", "options": ["If + Hiện tại đơn, S + will + Vo", "If + Quá khứ đơn, S + will + Vo", "If + S + will + Vo, S + Hiện tại đơn", "If + Hiện tại đơn, S + V-ed"], "answer": 0, "explain": "Loại 1: If + Hiện tại đơn, S + will + Vo."},
            {"q": "Câu 8: \"You ___ (not/catch) the train unless you leave now.\"", "options": ["don't catch", "won't catch", "didn't catch", "not catch"], "answer": 1, "explain": "Vế kết quả chia tương lai phủ định: won't catch."},
            {"q": "Từ \"Unless\" mang nghĩa tương đương với gì?", "options": ["If (Nếu)", "Because (Bởi vì)", "If ... not (Trừ khi / Nếu không)", "Although (Mặc dù)"], "answer": 2, "explain": "Unless = If ... not (nếu không / trừ khi)."},
            {"q": "Câu 10: \"If we finish early, we ___ (can/watch) a movie.\"", "options": ["can watch", "will can watch", "can watching", "could watched"], "answer": 0, "explain": "Có thể dùng \"can + Vo\" ở vế kết quả."}
        ]
    },
    {
        "id": "cau-bi-dong",
        "num": "23",
        "category": "Câu Bị động cơ bản",
        "group": "Ngữ pháp",
        "icon": "fa-arrows-turn-to-dots",
        "accent": "rose",
        "shortDesc": "Công thức Be + V3/ed theo 4 dạng hay gặp và 3 bước đổi câu siêu dễ",
        "title": "Câu Bị Động Cơ Bản (Được / Bị làm gì)",
        "formula": "Mọi câu bị động luôn có 2 phần bắt buộc: To be (chia theo thì) + V3/ed. | Hiện tại đơn: am / is / are + V3/ed. | Quá khứ đơn: was / were + V3/ed. | Will / Can / Must: will / can / must + be + V3/ed.",
        "summary": "Dùng khi muốn nói một vật/người ĐƯỢC làm hoặc BỊ làm gì (VD: Căn phòng được dọn mỗi sáng).",
        "points": [
            {
                "heading": "Bảng công thức Bị động theo 4 thì hay gặp nhất",
                "rows": [
                    {"rule": "1. Hiện tại đơn", "detail": "S + am / is / are + V3/ed", "example": "English is spoken worldwide • The room is cleaned every day"},
                    {"rule": "2. Quá khứ đơn", "detail": "S + was / were + V3/ed", "example": "The email was sent yesterday • The rooms were cleaned"},
                    {"rule": "3. Tương lai đơn", "detail": "S + will be + V3/ed", "example": "The report will be finished tomorrow"},
                    {"rule": "4. Can / Should / Must", "detail": "S + can / should / must + be + V3/ed", "example": "This rule must be followed • The app can be downloaded"}
                ]
            },
            {
                "heading": "3 bước đổi câu Chủ động → Bị động cực dễ",
                "bullets": [
                    "Bước 1: Đưa Tân ngữ (vật/người bị tác động) lên đầu làm Chủ ngữ mới.",
                    "Bước 2: Xem câu gốc ở thì nào → chọn đúng dạng To be rồi ghép với V3/ed (VD: wrote → was written).",
                    "Bước 3: Đưa Chủ ngữ cũ xuống cuối thêm \"by ...\" (có thể bỏ \"by people / by someone / by them\"). Thứ tự cuối câu: Nơi chốn + by O + Thời gian."
                ]
            }
        ],
        "tip": "Kiểm tra nhanh trong 2 giây: Thiếu \"To be\" hoặc thiếu \"V3/ed\" thì KHÔNG phải câu bị động!",
        "quiz": [
            {"q": "Công thức chung bắt buộc của mọi câu bị động là gì?", "options": ["Be + V-ing", "Be + V3/ed", "Have + Vo", "Do + V3/ed"], "answer": 1, "explain": "Mọi câu bị động đều có cấu trúc: Be + V3/ed."},
            {"q": "Câu 2: \"English ___ (speak) in many countries.\"", "options": ["speaks", "is spoken", "is speaking", "spoke"], "answer": 1, "explain": "Tiếng Anh được nói (Hiện tại đơn, số ít) → is spoken."},
            {"q": "Câu 3: \"This bridge ___ (build) in 2018.\"", "options": ["built", "was built", "were built", "is built"], "answer": 1, "explain": "Có mốc quá khứ \"in 2018\" và \"This bridge\" số ít → was built."},
            {"q": "Câu 4: \"The emails ___ (send) yesterday.\"", "options": ["sent", "was sent", "were sent", "are sent"], "answer": 2, "explain": "\"The emails\" số nhiều ở quá khứ (yesterday) → were sent."},
            {"q": "Câu 5: \"The report will ___ (finish) tomorrow.\"", "options": ["finish", "be finish", "be finished", "finished"], "answer": 2, "explain": "Bị động Tương lai đơn: will + be + V3/ed → will be finished."},
            {"q": "Câu 6: \"These rules must ___ (follow) by all students.\"", "options": ["follow", "be followed", "followed", "being followed"], "answer": 1, "explain": "Bị động với \"must\": must + be + V3/ed → must be followed."},
            {"q": "Câu 7: \"The room ___ (clean) every morning.\"", "options": ["cleans", "is cleaned", "was cleaned", "cleaned"], "answer": 1, "explain": "Có \"every morning\" (Hiện tại đơn) và \"The room\" số ít → is cleaned."},
            {"q": "Câu 8: \"My laptop ___ (repair) last week.\"", "options": ["repaired", "is repaired", "was repaired", "were repaired"], "answer": 2, "explain": "Có \"last week\" và \"My laptop\" số ít → was repaired."},
            {"q": "Câu 9: \"The new app can ___ (download) for free.\"", "options": ["download", "be downloaded", "downloaded", "downloading"], "answer": 1, "explain": "Bị động với \"can\": can + be + V3/ed → can be downloaded."},
            {"q": "Chuyển sang bị động: \"Tom wrote this letter.\" → \"This letter ___ by Tom.\"", "options": ["is written", "was written", "were written", "wrote"], "answer": 1, "explain": "\"wrote\" là Quá khứ đơn, \"This letter\" số ít → was written."}
        ]
    },
    {
        "id": "menh-de-quan-he",
        "num": "24",
        "category": "Mệnh đề quan hệ",
        "group": "Ngữ pháp",
        "icon": "fa-diagram-project",
        "accent": "indigo",
        "shortDesc": "Cách chọn nhanh Who (người), Which (vật), That và Where (nơi chốn)",
        "title": "Mệnh Đề Quan Hệ (Who / Which / That / Where)",
        "formula": "WHO: đứng sau danh từ chỉ NGƯỜI. | WHICH: đứng sau danh từ chỉ VẬT / SỰ VIỆC. | THAT: dùng được cho cả NGƯỜI & VẬT (KHÔNG dùng sau dấu phẩy). | WHERE: đứng sau NƠI CHỐN khi phía sau có đủ [S + V].",
        "summary": "Dùng để nối 2 câu thành 1 câu mượt hơn bằng cách giải thích rõ danh từ đứng ngay phía trước.",
        "points": [
            {
                "heading": "Bảng chọn nhanh Who / Which / That / Where",
                "rows": [
                    {"rule": "WHO (Chỉ NGƯỜI)", "detail": "Đứng sau danh từ chỉ người (teacher, man, candidate...)", "example": "The woman who called you is my boss"},
                    {"rule": "WHICH (Chỉ VẬT)", "detail": "Đứng sau danh từ chỉ vật, con vật, sự việc (book, laptop, hotel...)", "example": "The laptop which I bought is very fast"},
                    {"rule": "THAT (Người hoặc Vật)", "detail": "Thay cho WHO / WHICH khi câu KHÔNG có dấu phẩy | Ưu tiên dùng sau so sánh nhất (the best... that)", "example": "This is the best book that I have ever read"},
                    {"rule": "WHERE (Chỉ NƠI CHỐN)", "detail": "Đứng sau địa điểm và phía sau có đủ [Chủ ngữ + Động từ] | Nếu sau chỗ trống là Động từ trực tiếp → vẫn dùng WHICH", "example": "The city where I was born • The hotel which has a pool"}
                ]
            },
            {
                "heading": "Lưu ý quan trọng tránh bẫy dấu phẩy",
                "bullets": [
                    "LƯU Ý QUAN TRỌNG: KHÔNG bao giờ dùng \"that\" ngay sau dấu phẩy (,) hoặc sau giới từ (in, on, at...).",
                    "Khi danh từ phía trước là tên riêng (Ha Noi, Mr. Nam...) thì dùng dấu phẩy và chỉ chọn WHO hoặc WHICH."
                ]
            }
        ],
        "tip": "Mẹo phân biệt Where và Which trong 1 giây: Nhìn ngay sau chỗ trống — thấy có động từ (is, has, opens...) thì chọn WHICH; thấy có Chủ ngữ + Động từ đầy đủ (I live, we stayed...) thì chọn WHERE.",
        "quiz": [
            {"q": "Câu 1: \"The teacher ___ teaches us English is very friendly.\"", "options": ["which", "who", "where", "when"], "answer": 1, "explain": "\"The teacher\" chỉ người → dùng \"who\"."},
            {"q": "Câu 2: \"The book ___ I borrowed from you is interesting.\"", "options": ["who", "which", "where", "when"], "answer": 1, "explain": "\"The book\" chỉ vật → dùng \"which\"."},
            {"q": "Câu 3: \"This is the restaurant ___ we had dinner last night.\"", "options": ["who", "which", "where", "what"], "answer": 2, "explain": "\"the restaurant\" là nơi chốn + phía sau có đủ S + V (we had dinner) → dùng \"where\"."},
            {"q": "Câu 4: \"She is the candidate ___ applied for the marketing position.\"", "options": ["which", "where", "who", "what"], "answer": 2, "explain": "\"the candidate\" (ứng viên) chỉ người → dùng \"who\"."},
            {"q": "Câu 5 (Bẫy dấu phẩy): \"Ha Noi, ___ is the capital of Vietnam, is very famous.\"", "options": ["that", "which", "who", "where"], "answer": 1, "explain": "Sau dấu phẩy KHÔNG dùng \"that\" và phía sau là động từ \"is\" → dùng \"which\"."},
            {"q": "Câu 6 (Bẫy Where vs Which): \"I want to visit the museum ___ opens at 8 AM.\"", "options": ["where", "which", "who", "when"], "answer": 1, "explain": "Sau chỗ trống là động từ trực tiếp \"opens\" → dùng \"which\"."},
            {"q": "Câu 7: \"This is the best movie ___ I have ever watched.\"", "options": ["who", "where", "that", "what"], "answer": 2, "explain": "Sau so sánh nhất (the best...) ưu tiên dùng \"that\"."},
            {"q": "Câu 8: \"The man ___ is standing near the door is our manager.\"", "options": ["which", "who", "where", "what"], "answer": 1, "explain": "\"The man\" chỉ người → dùng \"who\"."},
            {"q": "Câu 9: \"The hotel ___ we stayed last summer was very clean.\"", "options": ["who", "where", "which", "what"], "answer": 1, "explain": "\"The hotel\" là nơi chốn + phía sau có đủ S + V (we stayed) → dùng \"where\"."},
            {"q": "Câu 10: \"Mr. Nam, ___ works in IT, helped me fix the network.\"", "options": ["that", "which", "who", "where"], "answer": 2, "explain": "\"Mr. Nam\" là tên riêng chỉ người có dấu phẩy → dùng \"who\" (không dùng \"that\")."}
        ]
    }
];

export const RULE_GROUPS = [
    { id: 'Phát âm', title: 'Phần 1 · Phát âm', short: 'Phát âm', dot: 'bg-blue-500', pill: 'bg-blue-50 text-blue-700 border-blue-200/80' },
    { id: 'Từ loại', title: 'Phần 2 · Từ loại', short: 'Từ loại', dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
    { id: 'Các thì', title: 'Phần 3 · Các thì', short: 'Các thì', dot: 'bg-violet-500', pill: 'bg-violet-50 text-violet-700 border-violet-200/80' },
    { id: 'Ngữ pháp', title: 'Phần 4 · Ngữ pháp', short: 'Ngữ pháp', dot: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200/80' }
];

// ============================================================
// ADMIN DYNAMIC RULES ENGINE (FIREBASE + LOCALSTORAGE + WYSIWYG)
// ============================================================
state.appRules = [];
state.editorQuizDraft = [];

export function initAppRules() {
    const cached = safeStorage.get(LS_KEYS.RULES);
    if (Array.isArray(cached) && cached.length > 0) {
        const byId = new Map(cached.map(r => [r.id, r]));
        ENGLISH_RULES_DATA.forEach(builtIn => {
            if (!byId.has(builtIn.id)) {
                byId.set(builtIn.id, structuredClone(builtIn));
            } else {
                const existing = byId.get(builtIn.id);
                const normalizedGroup = existing.group === 'Thêm -ing' ? builtIn.group : (existing.group || builtIn.group);
                byId.set(builtIn.id, { ...existing, num: builtIn.num, group: normalizedGroup });
            }
        });
        state.appRules = Array.from(byId.values()).sort((a, b) =>
            String(a.num || '99').localeCompare(String(b.num || '99'), undefined, { numeric: true })
        );
        safeStorage.set(LS_KEYS.RULES, state.appRules);
    } else {
        state.appRules = structuredClone(ENGLISH_RULES_DATA);
        safeStorage.set(LS_KEYS.RULES, state.appRules);
    }
}

export function mergeRemoteRules(remoteList) {
    const byId = new Map();
    ENGLISH_RULES_DATA.forEach(r => byId.set(r.id, structuredClone(r)));
    remoteList.forEach(r => {
        if (r.deleted) {
            byId.delete(r.id);
        } else {
            const builtIn = byId.get(r.id);
            if (builtIn) {
                const normalizedGroup = r.group === 'Thêm -ing' ? builtIn.group : (r.group || builtIn.group);
                byId.set(r.id, { ...r, num: builtIn.num, group: normalizedGroup });
            } else {
                byId.set(r.id, r);
            }
        }
    });
    state.appRules = Array.from(byId.values()).sort((a, b) =>
        String(a.num || '99').localeCompare(String(b.num || '99'), undefined, { numeric: true })
    );
    safeStorage.set(LS_KEYS.RULES, state.appRules);
}

export function getDynamicRuleGroups() {
    const groups = [...RULE_GROUPS];
    const extraStyles = [
        { dot: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200/80' },
        { dot: 'bg-cyan-500', pill: 'bg-cyan-50 text-cyan-700 border-cyan-200/80' },
        { dot: 'bg-indigo-500', pill: 'bg-indigo-50 text-indigo-700 border-indigo-200/80' },
        { dot: 'bg-teal-500', pill: 'bg-teal-50 text-teal-700 border-teal-200/80' }
    ];
    let extraIdx = 0;
    state.appRules.forEach(r => {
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

export async function saveRuleDoc(ruleObj) {
    if (!hasPerm('content')) return;
    setSaveStatus('saving');
    const idx = state.appRules.findIndex(r => r.id === ruleObj.id);
    if (idx >= 0) state.appRules[idx] = ruleObj;
    else state.appRules.push(ruleObj);
    state.appRules.sort((a, b) => String(a.num || '99').localeCompare(String(b.num || '99'), undefined, { numeric: true }));
    safeStorage.set(LS_KEYS.RULES, state.appRules);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rules', ruleObj.id);
            await setDoc(ref, ruleObj);
            setSaveStatus('saved');
            return;
        } catch (err) {
            console.warn('saveRuleDoc Firestore error:', err);
        }
    }
    setSaveStatus('offline');
}

export async function deleteRuleDoc(ruleId) {
    if (!hasPerm('content')) return;
    setSaveStatus('saving');
    state.appRules = state.appRules.filter(r => r.id !== ruleId);
    safeStorage.set(LS_KEYS.RULES, state.appRules);

    if (state.useFirebase && state.db) {
        try {
            const ref = doc(state.db, 'artifacts', appId, 'public', 'data', 'rules', ruleId);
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

export function getCleanEditorHtml() {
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

export function hydrateEditorInteractiveControls() {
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

export function syncRuleEditorStickyOffset() {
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
    if (state.currentView === 'rule-editor') syncRuleEditorStickyOffset();
});

export function markRuleBodyDirtyIfChanged() {
    if (getCleanEditorHtml() !== ruleEditorInitialHtml) {
        ruleEditorBodyDirty = true;
    }
}

window.onRuleRichEditorInput = function() {
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
};

export function buildSpeakChipHtml(labelText, speakValue = '') {
    const rawLabel = String(labelText || '').trim();
    const cleanSpeak = String(speakValue || rawLabel)
        .replace(/\([^)]*\)/g, '')
        .replace(/.*→\s*/, '')
        .trim() || rawLabel;
    return `<span class="rule-speak-chip" data-speak="${escapeHtml(cleanSpeak)}" title="Bấm để nghe phát âm"><i class="fa-solid fa-volume-high" contenteditable="false"></i><span class="rule-speak-label">${escapeHtml(rawLabel)}</span></span>`;
}

export function formatExampleCellToChips(exampleStr) {
    const items = splitExamples(exampleStr);
    if (!items.length) return '';
    return items.map(item => buildSpeakChipHtml(item)).join(' ');
}

export function convertLegacyPointsToHtml(rule, forceFromPoints = false) {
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
        const rule = state.appRules.find(r => r.id === ruleId);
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
        state.editorQuizDraft = structuredClone(rule.quiz || []);
    } else {
        document.getElementById('rule-editor-modal-title').innerHTML = '<i class="fa-solid fa-circle-plus text-brand-600"></i> Thêm Quy tắc Mới';
        document.getElementById('re-id').value = '';
        document.getElementById('re-num').value = String(state.appRules.length + 1).padStart(2, '0');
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
        state.editorQuizDraft = [];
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
    const prevPreviewScroll = previewEl.scrollTop;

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
    const validQuizCount = state.editorQuizDraft.filter(q => q.q.trim() && q.options.some(o => o.trim())).length;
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
    previewEl.scrollTop = prevPreviewScroll;
};

export function focusEditorNoScroll(editor) {
    if (!editor) return;
    const sx = window.scrollX;
    const sy = window.scrollY;
    try {
        editor.focus({ preventScroll: true });
    } catch (e) {
        editor.focus();
    }
    if (window.scrollX !== sx || window.scrollY !== sy) {
        window.scrollTo(sx, sy);
    }
}

export function runKeepingScroll(fn) {
    const sx = window.scrollX;
    const sy = window.scrollY;
    const res = fn();
    if (window.scrollX !== sx || window.scrollY !== sy) {
        window.scrollTo(sx, sy);
    }
    requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - sy) > 2 || Math.abs(window.scrollX - sx) > 2) {
            window.scrollTo(sx, sy);
        }
    });
    return res;
}

window.execRuleCmd = function(cmd, val = null) {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;
    if (cmd === 'formatBlock' && !val) return;
    runKeepingScroll(() => {
        restoreEditorSelection();
        document.execCommand(cmd, false, val);
        saveCurrentEditorSelection();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.wrapSelectionWithSpeakChip = function() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;
    const sx = window.scrollX;
    const sy = window.scrollY;
    restoreEditorSelection();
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
        saveCurrentEditorSelection();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
        window.scrollTo(sx, sy);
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

    saveCurrentEditorSelection();
    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    window.scrollTo(sx, sy);
    speakText(cleanSpeak);
    showToast(`Đã gắn phát âm cho "${selectedText}"! (Tô lại rồi bấm Gắn phát âm để tắt)`, 'success');
};

let savedSpeakCardRange = null;
let savedSpeakCardGrid = null;

export function buildSpeakCardElement(line1, line2 = '', line3 = '') {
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

export function insertSpeakCardIntoEditor(line1, line2 = '', line3 = '', targetRange = null, targetGrid = null) {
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

    restoreEditorSelection();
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

    const sx = window.scrollX;
    const sy = window.scrollY;
    restoreEditorSelection();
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
    focusEditorNoScroll(editor);
    const newRange = document.createRange();
    newRange.selectNodeContents(li);
    sel.removeAllRanges();
    sel.addRange(newRange);
    saveCurrentEditorSelection();

    markRuleBodyDirtyIfChanged();
    updateRuleEditorPreview();
    window.scrollTo(sx, sy);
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
    focusEditorNoScroll(editor);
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

export function saveCurrentEditorSelection() {
    const editor = document.getElementById('re-rich-editor');
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
        savedEditorRange = range.cloneRange();
    }
}
window.saveCurrentEditorSelection = saveCurrentEditorSelection;

export function restoreEditorSelection() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return false;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        savedEditorRange = sel.getRangeAt(0).cloneRange();
        if (document.activeElement !== editor) {
            focusEditorNoScroll(editor);
        }
        return true;
    }
    focusEditorNoScroll(editor);
    if (savedEditorRange && editor.contains(savedEditorRange.commonAncestorContainer)) {
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(savedEditorRange.cloneRange());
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

export function populateRuleEditorPalettes() {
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
    runKeepingScroll(() => {
        restoreEditorSelection();
        document.execCommand('foreColor', false, color);
        saveCurrentEditorSelection();
        const ind = document.getElementById('re-forecolor-indicator');
        if (ind) ind.style.backgroundColor = color;
        closeAllEditorPopovers();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.applyRuleHighlightColor = function(color) {
    runKeepingScroll(() => {
        restoreEditorSelection();
        const ok = document.execCommand('hiliteColor', false, color);
        if (!ok) document.execCommand('backColor', false, color);
        saveCurrentEditorSelection();
        const ind = document.getElementById('re-hilite-indicator');
        if (ind) ind.style.backgroundColor = color === 'transparent' ? '#ffffff' : color;
        closeAllEditorPopovers();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.applyRuleFontFamily = function(fontVal) {
    if (!fontVal) return;
    runKeepingScroll(() => {
        restoreEditorSelection();
        document.execCommand('fontName', false, fontVal);
        saveCurrentEditorSelection();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.applyRuleFontSizePx = function(pxVal) {
    if (!pxVal) return;
    runKeepingScroll(() => {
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
        saveCurrentEditorSelection();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.applyRuleLineHeight = function(lhVal) {
    if (!lhVal) return;
    runKeepingScroll(() => {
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
    });
};

window.insertRuleSymbol = function(sym) {
    runKeepingScroll(() => {
        restoreEditorSelection();
        document.execCommand('insertText', false, sym);
        saveCurrentEditorSelection();
        closeAllEditorPopovers();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.insertRuleBadge = function(colorKey = 'blue') {
    runKeepingScroll(() => {
        restoreEditorSelection();
        const sel = window.getSelection();
        const selectedText = sel?.toString()?.trim() || 'Từ khóa';
        const html = `<span class="rule-badge rule-badge-${colorKey}">${escapeHtml(selectedText)}</span>&nbsp;`;
        document.execCommand('insertHTML', false, html);
        saveCurrentEditorSelection();
        closeAllEditorPopovers();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.insertRuleCalloutBox = function(variant = 'info') {
    runKeepingScroll(() => {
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
        saveCurrentEditorSelection();
        closeAllEditorPopovers();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
};

window.insertRuleHr = function() {
    runKeepingScroll(() => {
        restoreEditorSelection();
        document.execCommand('insertHTML', false, '<hr><p><br></p>');
        saveCurrentEditorSelection();
        markRuleBodyDirtyIfChanged();
        updateRuleEditorPreview();
    });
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
export function getTableVisualColCount(table) {
    let maxCols = 0;
    Array.from(table.rows).forEach(r => {
        const sum = Array.from(r.cells).reduce((acc, c) => acc + (c.colSpan || 1), 0);
        if (sum > maxCols) maxCols = sum;
    });
    return maxCols;
}

export function getVisualColIndex(cell) {
    let idx = 0;
    const row = cell.parentElement;
    for (const c of row.cells) {
        if (c === cell) return idx;
        idx += c.colSpan || 1;
    }
    return idx;
}

export function getCellAtVisualCol(row, targetCol) {
    let idx = 0;
    for (const c of row.cells) {
        const span = c.colSpan || 1;
        if (targetCol >= idx && targetCol < idx + span) return c;
        idx += span;
    }
    return null;
}

// Đảm bảo bảng luôn có <colgroup> theo % tổng = 100% để kéo cột 1 -> cột 2 tự thu hẹp mượt mà
export function ensureTableColgroup(table) {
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

export function getColPercent(colEl, fallbackCount) {
    const v = parseFloat(colEl?.style?.width);
    return (!isNaN(v) && v > 0) ? v : (100 / Math.max(1, fallbackCount));
}

export function normalizeColgroupSum(cols) {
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
export function setAdjacentColumnPercent(table, vCol, targetPct) {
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

export function clearActiveTableHighlight() {
    const editor = document.getElementById('re-rich-editor');
    if (!editor) return;
    editor.querySelectorAll('.re-active-cell').forEach(el => el.classList.remove('re-active-cell'));
    editor.querySelectorAll('.re-active-table').forEach(el => el.classList.remove('re-active-table'));
}

export function updateActiveTableContext(targetNode = null) {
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

export function syncTableToolbarInputs() {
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

export function normalizeCssSize(val, defaultUnit = 'px') {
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

export function insertRuleTableWithSize(rows, cols) {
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
export function initRuleEditorEnhancedTools() {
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
    document.addEventListener('selectionchange', () => {
        if (state.currentView !== 'rule-editor') return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (editor.contains(range.commonAncestorContainer)) {
            savedEditorRange = range.cloneRange();
        }
    });

    // Đóng các bảng màu / popover khi bấm ra ngoài
    document.addEventListener('click', (e) => {
        if (!e.target?.closest?.('.re-pop-wrap')) {
            closeAllEditorPopovers();
        }
    });
}

export function renderRuleEditorQuizList() {
    const container = document.getElementById('re-quiz-list');
    document.getElementById('re-quiz-count').textContent = state.editorQuizDraft.length;
    if (state.editorQuizDraft.length === 0) {
        container.innerHTML = '<div class="text-xs text-slate-400 italic">Chưa có câu hỏi trắc nghiệm nào.</div>';
        updateRuleEditorPreview();
        return;
    }
    container.innerHTML = state.editorQuizDraft.map((q, idx) => `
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
    state.editorQuizDraft.push({ q: '', options: ['', '', '', ''], answer: 0, explain: '' });
    renderRuleEditorQuizList();
};

window.removeRuleEditorQuizItem = function(idx) {
    state.editorQuizDraft.splice(idx, 1);
    renderRuleEditorQuizList();
};

window.updateRuleQuizField = function(idx, field, value) {
    if (state.editorQuizDraft[idx]) state.editorQuizDraft[idx][field] = value;
    updateRuleEditorPreview();
};

window.updateRuleQuizOption = function(idx, optIdx, value) {
    if (state.editorQuizDraft[idx]) state.editorQuizDraft[idx].options[optIdx] = value;
    updateRuleEditorPreview();
};

window.handleSaveRule = async function(e) {
    e.preventDefault();
    if (!hasPerm('content')) {
        showToast('Bạn không có quyền Nội dung để lưu quy tắc!', 'error');
        return;
    }

    const existingId = document.getElementById('re-id').value.trim();
    const existing = existingId ? state.appRules.find(r => r.id === existingId) : null;
    const cleanQuiz = state.editorQuizDraft.filter(q => q.q.trim() && q.options.some(o => o.trim()));

    markRuleBodyDirtyIfChanged();
    const shouldSaveCustomHtml = !existing || !ruleEditorOriginalPoints.length || ruleEditorHadCustomHtml || ruleEditorBodyDirty;
    const ruleObj = {
        id: existingId || ('rule_' + Date.now()),
        num: document.getElementById('re-num').value.trim() || String(state.appRules.length + 1).padStart(2, '0'),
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
    await recordAdminAuditLog(
        existingId ? 'rule_edit' : 'rule_create',
        `Bài ${ruleObj.num} · ${ruleObj.title}`,
        `Nhóm: ${ruleObj.group} · ${cleanQuiz.length} câu bài tập`
    );
    state.activeRuleId = ruleObj.id;
    state.activeRuleGroupFilter = 'all';
    state.rulesDisplayMode = 'lesson';
    state.activeRuleDetailTab = 'theory';
    navigateTo('rules');
    showToast(existingId ? 'Đã cập nhật quy tắc!' : 'Đã thêm quy tắc mới!', 'success');
};

window.confirmDeleteRule = function(ruleId) {
    if (!hasPerm('content')) {
        showToast('Bạn không có quyền Nội dung để xóa quy tắc!', 'error');
        return;
    }
    const rule = state.appRules.find(r => r.id === ruleId);
    if (!rule) return;
    openConfirmModal(
        'Xóa quy tắc?',
        `Bạn có chắc chắn muốn xóa quy tắc "${rule.title}" không?`,
        async () => {
            await deleteRuleDoc(ruleId);
            await recordAdminAuditLog('rule_delete', `Bài ${rule.num || ''} · ${rule.title}`, `Nhóm: ${rule.group || ''}`);
            state.activeRuleId = state.appRules[0]?.id || null;
            renderEnglishRules();
            showToast('Đã xóa quy tắc.', 'success');
        }
    );
};

initAppRules();

export const RULE_QUICK_CHIPS = [
    { label: 'Trọng âm', query: 'trọng âm' },
    { label: 'Đuôi -ed', query: 'đuôi -ed' },
    { label: 'Đuôi -s / -es', query: 'đuôi -s' },
    { label: 'Nối âm', query: 'nối âm' },
    { label: 'a / an / the', query: 'mạo từ' },
    { label: 'Trạng từ -ly', query: 'trạng từ' },
    { label: 'Giới từ in / on / at', query: 'giới từ' },
    { label: 'Vo / to-V / V-ing', query: 'Vo' },
    { label: 'Đại từ S / O', query: 'đại từ' },
    { label: 'Hiện tại đơn', query: 'hiện tại đơn' },
    { label: 'Hiện tại tiếp diễn', query: 'hiện tại tiếp diễn' },
    { label: 'Thêm -ing', query: 'thêm -ing' },
    { label: 'Quá khứ đơn', query: 'quá khứ đơn' },
    { label: 'Quá khứ tiếp diễn', query: 'quá khứ tiếp diễn' },
    { label: 'Will / Going to', query: 'tương lai' },
    { label: 'Hiện tại hoàn thành', query: 'hoàn thành' },
    { label: 'So sánh', query: 'so sánh' },
    { label: 'Some / Any / Much', query: 'lượng từ' },
    { label: 'Câu hỏi Wh-', query: 'câu hỏi' },
    { label: 'Điều kiện loại 1', query: 'điều kiện' },
    { label: 'Câu bị động', query: 'bị động' },
    { label: 'Mệnh đề quan hệ', query: 'quan hệ' }
];

export function normalizeViSearch(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/đ/g, 'd')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

export function textMatchesSearch(text, rawQuery) {
    const nq = normalizeViSearch(rawQuery);
    if (!nq) return false;
    const nt = normalizeViSearch(text);
    if (nt.includes(nq)) return true;
    const tokens = nq.split(' ').filter(t => t.length >= 2);
    return tokens.length > 1 && tokens.every(t => nt.includes(t));
}

export function highlightTextHtml(plainText, rawQuery = '') {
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

export function getGroupMeta(groupId) {
    const dynGroups = getDynamicRuleGroups();
    return dynGroups.find(g => g.id === groupId) || dynGroups[0];
}

export function getRuleQuizState(ruleId) {
    if (!state.ruleQuizState[ruleId]) {
        state.ruleQuizState[ruleId] = { answers: {}, currentIdx: 0 };
    }
    if (typeof state.ruleQuizState[ruleId].currentIdx !== 'number') {
        state.ruleQuizState[ruleId].currentIdx = 0;
    }
    return state.ruleQuizState[ruleId];
}

export function getRuleStats(rule) {
    const quiz = rule.quiz || [];
    const st = getRuleQuizState(rule.id);
    const answered = Object.keys(st.answers).length;
    let correct = 0;
    quiz.forEach((q, idx) => {
        if (st.answers[idx] === q.answer) correct++;
    });
    return { total: quiz.length, answered, correct };
}

export function splitExamples(exampleStr) {
    return String(exampleStr || '')
        .split(/\s*•\s*/)
        .map(s => s.trim())
        .filter(Boolean);
}

export function splitFormulaParts(formulaStr) {
    return String(formulaStr || '')
        .split(/\r?\n|\s*\|\s*/)
        .map(s => s.trim())
        .filter(Boolean);
}

export function formatCleanDetailLine(line, highlightQuery = '') {
    let safe = highlightQuery ? highlightTextHtml(line, highlightQuery) : escapeHtml(line);
    safe = safe.replace(/^(Mẹo:|Lưu ý:|Ví dụ:|Và các chữ đọc giống:|Gặp các đuôi:|Tận cùng là:|Sau:|Phân biệt:|LƯU Ý QUAN TRỌNG:)/,
        '<span class="font-bold text-slate-900">$1</span>');
    safe = safe.replace(/\b(KHÔNG|Bắt buộc)\b/g, '<span class="font-extrabold text-rose-600">$1</span>');
    safe = safe.replace(/→/g, '<span class="text-brand-600 font-extrabold mx-1">→</span>');
    return safe;
}

export function renderRuleLabelCell(ruleLabel, highlightQuery = '') {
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

export function renderFormulaCardsHtml(formulaStr, highlightQuery = '') {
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

export function renderRuleTableHtml(pt, rowsToRender, highlightQuery = '') {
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

export function buildRuleTheoryHtml(rule, highlightQuery = '') {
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

export function buildCheatSheetHtml() {
    const filtered = state.appRules.filter(r => state.activeRuleGroupFilter === 'all' || r.group === state.activeRuleGroupFilter);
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

export function buildInstantSearchResultsHtml(matchedRules, query) {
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

export function renderSingleQuizCardHtml(rule, item, qIdx, quizSt, showInlineNext = false) {
    const chosen = quizSt.answers[qIdx];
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

export function buildRuleQuizTabHtml(rule) {
    const quiz = rule.quiz || [];
    if (quiz.length === 0) return '';

    const quizSt = getRuleQuizState(rule.id);
    if (quizSt.currentIdx >= quiz.length) quizSt.currentIdx = 0;

    const stats = getRuleStats(rule);
    const isFinished = stats.answered === quiz.length;
    const pct = quiz.length > 0 ? Math.round((stats.answered / quiz.length) * 100) : 0;

    const modeBtnCls = (isAct) => isAct
        ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-brand-700 shadow-2xs'
        : 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700';

    let bodyContent = '';
    if (state.ruleQuizViewMode === 'single') {
        const curIdx = quizSt.currentIdx;
        const curItem = quiz[curIdx];
        bodyContent = `
            <div class="flex flex-wrap gap-1.5">
                ${quiz.map((q, idx) => {
                    const ans = quizSt.answers[idx];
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

            ${renderSingleQuizCardHtml(rule, curItem, curIdx, quizSt, true)}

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
                ${quiz.map((item, qIdx) => renderSingleQuizCardHtml(rule, item, qIdx, quizSt, false)).join('')}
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
                        <button type="button" onclick="setRuleQuizViewMode('single')" class="${modeBtnCls(state.ruleQuizViewMode === 'single')}">Từng câu</button>
                        <button type="button" onclick="setRuleQuizViewMode('all')" class="${modeBtnCls(state.ruleQuizViewMode === 'all')}">Tất cả</button>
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

export function getFilteredRules(ignoreGroupWhenSearching = false) {
    const rawKw = state.rulesSearchQuery.trim();
    return state.appRules.filter(rule => {
        if (!(ignoreGroupWhenSearching && rawKw) && state.activeRuleGroupFilter !== 'all' && rule.group !== state.activeRuleGroupFilter) {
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
    state.activeRuleId = ruleId;
    state.rulesDisplayMode = 'lesson';
    state.activeRuleDetailTab = 'theory';
    renderEnglishRules();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.openRuleLessonFromSearch = function(ruleId, tabName = 'theory') {
    if (!ruleId) return;
    state.rulesSearchQuery = '';
    state.activeRuleGroupFilter = 'all';
    state.activeRuleId = ruleId;
    state.rulesDisplayMode = 'lesson';
    state.activeRuleDetailTab = tabName;
    renderEnglishRules();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.setRulesDisplayMode = function(mode) {
    state.rulesDisplayMode = ['cheatsheet', 'irregular'].includes(mode) ? mode : 'lesson';
    state.rulesSearchQuery = '';
    renderEnglishRules();
};

window.quickSearchRule = function(kw) {
    state.rulesSearchQuery = kw || '';
    renderEnglishRules();
    const inp = document.getElementById('rules-search');
    if (inp) inp.focus();
};

window.setRuleGroupFilter = function(grp) {
    state.activeRuleGroupFilter = grp;
    renderEnglishRules();
};

window.onRulesSearchInput = function(val) {
    state.rulesSearchQuery = val || '';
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
    state.rulesSearchQuery = '';
    state.activeRuleGroupFilter = 'all';
    renderEnglishRules();
};

window.switchRuleDetailTab = function(tabName) {
    state.activeRuleDetailTab = tabName;
    renderEnglishRules();
};

window.setRuleQuizViewMode = function(mode) {
    state.ruleQuizViewMode = mode;
    renderEnglishRules();
};

window.jumpRuleQuizQuestion = function(ruleId, targetIdx) {
    const rule = state.appRules.find(r => r.id === ruleId);
    if (!rule || !rule.quiz) return;
    const quizSt = getRuleQuizState(ruleId);
    quizSt.currentIdx = Math.max(0, Math.min(targetIdx, rule.quiz.length - 1));
    renderEnglishRules();
};

window.answerRuleQuiz = function(ruleId, qIdx, optIdx) {
    const quizSt = getRuleQuizState(ruleId);
    if (quizSt.answers[qIdx] !== undefined) return;
    quizSt.answers[qIdx] = optIdx;
    const rule = state.appRules.find(r => r.id === ruleId);
    const qItem = rule?.quiz?.[qIdx];
    if (qItem) {
        playSfx(optIdx === qItem.answer ? 'correct' : 'wrong');
    }
    saveUserRuleQuizState();
    recordStudyActivity(1);
    renderEnglishRules();
};

window.resetRuleQuiz = function(ruleId) {
    const quizSt = getRuleQuizState(ruleId);
    quizSt.answers = {};
    quizSt.currentIdx = 0;
    saveUserRuleQuizState();
    renderEnglishRules();
};

window.setRuleCategoryFilter = function(catId) {
    if (catId && catId !== 'all') openRuleLesson(catId);
};

export function renderEnglishRules() {
    const root = document.getElementById('rules-root');
    if (!root) return;

    const isAdmin = hasPerm('content');
    const dynGroups = getDynamicRuleGroups();
    const isSearching = state.rulesSearchQuery.trim().length > 0;
    const matchedRules = getFilteredRules(true);
    const totalAllQuiz = state.appRules.reduce((sum, r) => sum + (r.quiz || []).length, 0);

    if (matchedRules.length > 0 && !matchedRules.some(r => r.id === state.activeRuleId)) {
        state.activeRuleId = matchedRules[0].id;
    }

    const filterChips = [
        { id: 'all', label: `Tất cả (${state.appRules.length})` },
        ...dynGroups.map(g => ({
            id: g.id,
            label: `${g.short} (${state.appRules.filter(r => r.group === g.id).length})`
        }))
    ];

    const viewSwitchBtn = (mode, icon, label) => {
        const isAct = !isSearching && state.rulesDisplayMode === mode;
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
                    <p class="text-sm text-slate-500 mt-0.5">${state.appRules.length} quy tắc trọng tâm · ${totalAllQuiz} câu trắc nghiệm — gõ không dấu vẫn tìm ra ngay đầy đủ nội dung.</p>
                </div>
                <div class="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                    ${isAdmin ? `
                        <button type="button" onclick="openRuleEditorModal()" class="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-1.5">
                            <i class="fa-solid fa-plus"></i> Thêm quy tắc mới
                        </button>
                    ` : ''}
                    <div class="inline-flex flex-wrap p-1 rounded-2xl bg-slate-100 gap-0.5">
                        ${viewSwitchBtn('lesson', 'fa-book-open', 'Học từng bài')}
                        ${viewSwitchBtn('cheatsheet', 'fa-table-cells-large', `Tra nhanh ${state.appRules.length} bài`)}
                        ${viewSwitchBtn('irregular', 'fa-table-list', 'Động từ BQT (V1–V3)')}
                    </div>
                </div>
            </div>

            <div class="relative">
                <i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-brand-500 text-sm"></i>
                <input id="rules-search" type="text" value="${escapeHtml(state.rulesSearchQuery)}" oninput="onRulesSearchInput(this.value)"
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
                    const isSelected = normalizeViSearch(state.rulesSearchQuery) === normalizeViSearch(chip.query);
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

    // Nếu đang mở tab Bảng tra nhanh Động từ bất quy tắc (V1 - V2 - V3)
    if (state.rulesDisplayMode === 'irregular' && !isSearching) {
        root.innerHTML = `
            ${headerHtml}
            ${buildIrregularVerbsViewHtml()}
        `;
        return;
    }

    // Nếu đang tìm kiếm: hiển thị ngay kết quả đầy đủ có tô sáng vàng!
    if (isSearching) {
        if (matchedRules.length === 0) {
            root.innerHTML = `
                ${headerHtml}
                <div class="bg-white rounded-3xl p-12 border border-slate-200/80 text-center shadow-sm">
                    <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl mx-auto mb-3">
                        <i class="fa-solid fa-magnifying-glass"></i>
                    </div>
                    <p class="text-sm font-semibold text-slate-700">Không tìm thấy quy tắc phù hợp với "${escapeHtml(state.rulesSearchQuery)}".</p>
                    <p class="text-xs text-slate-400 mt-1">Thử gõ ngắn gọn hơn như: ed, ing, to be, have, nối âm, trọng âm...</p>
                    <button type="button" onclick="clearRulesSearch()" class="mt-4 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold transition-colors">
                        Xem lại tất cả ${state.appRules.length} quy tắc
                    </button>
                </div>
            `;
            return;
        }

        root.innerHTML = `
            ${headerHtml}
            ${buildInstantSearchResultsHtml(matchedRules, state.rulesSearchQuery.trim())}
        `;
        return;
    }

    // Nếu đang ở chế độ Bảng Tra Nhanh (Cheat Sheet)
    if (state.rulesDisplayMode === 'cheatsheet') {
        const groupBarHtml = `
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-5">
                ${filterChips.map(c => {
                    const isAct = state.activeRuleGroupFilter === c.id;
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
                    const isAct = state.activeRuleGroupFilter === c.id;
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
                        const isAct = r.id === state.activeRuleId;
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
        <aside class="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto bg-white rounded-3xl border border-slate-200/80 shadow-sm p-3.5 space-y-4">
            <div class="flex flex-wrap gap-1 p-1 bg-slate-100/80 rounded-xl">
                ${['all', ...dynGroups.map(grp => grp.id)].map(g => {
                    const isAct = state.activeRuleGroupFilter === g;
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
                                    const isAct = r.id === state.activeRuleId;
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

    const ruleIdx = matchedRules.findIndex(r => r.id === state.activeRuleId);
    const rule = matchedRules[ruleIdx];
    const prevRule = ruleIdx > 0 ? matchedRules[ruleIdx - 1] : null;
    const nextRule = ruleIdx < matchedRules.length - 1 ? matchedRules[ruleIdx + 1] : null;
    const grpMeta = getGroupMeta(rule.group);
    const stats = getRuleStats(rule);

    const tabBtnCls = (isAct) => isAct
        ? 'flex-1 sm:flex-initial px-4 py-2 rounded-xl text-sm font-bold bg-brand-600 text-white shadow-xs transition-all flex items-center justify-center gap-2'
        : 'flex-1 sm:flex-initial px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-white transition-all flex items-center justify-center gap-2';

    const bodyHtml = state.activeRuleDetailTab === 'quiz'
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
                                ${canUseFeedbackBubble() ? `
                                    <button type="button" onclick="openRuleChatWidget('${escapeJs(rule.id)}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold transition-all">
                                        <i class="fa-regular fa-comment-dots"></i> Nhắn góp ý
                                    </button>
                                ` : ''}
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
                            <button type="button" onclick="switchRuleDetailTab('theory')" class="${tabBtnCls(state.activeRuleDetailTab === 'theory')}">
                                <i class="fa-solid fa-book-open text-xs"></i>
                                <span>Lý thuyết</span>
                            </button>
                            <button type="button" onclick="switchRuleDetailTab('quiz')" class="${tabBtnCls(state.activeRuleDetailTab === 'quiz')}">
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
                            ${state.activeRuleDetailTab === 'theory' && stats.total > 0 ? `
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
    if (typeof window.syncRuleChatActiveRule === 'function') window.syncRuleChatActiveRule(rule.id);
};

window.renderEnglishRules = renderEnglishRules;


// ============================================================
// BẢNG TRA NHANH ĐỘNG TỪ BẤT QUY TẮC (V1 - V2 - V3) + MINI-QUIZ
// ============================================================
export const IRREGULAR_VERBS_DATA = [
    // Nhóm A-A-A (Giống nhau cả 3 cột)
    { v1: 'cost', v2: 'cost', v3: 'cost', vi: 'trị giá, tốn (tiền)', p: 'AAA' },
    { v1: 'cut', v2: 'cut', v3: 'cut', vi: 'cắt', p: 'AAA' },
    { v1: 'hit', v2: 'hit', v3: 'hit', vi: 'đánh, va trúng', p: 'AAA' },
    { v1: 'hurt', v2: 'hurt', v3: 'hurt', vi: 'làm đau, tổn thương', p: 'AAA' },
    { v1: 'let', v2: 'let', v3: 'let', vi: 'để cho, cho phép', p: 'AAA' },
    { v1: 'put', v2: 'put', v3: 'put', vi: 'đặt, để', p: 'AAA' },
    { v1: 'read', v2: 'read', v3: 'read', vi: 'đọc (V2/V3 đọc là /red/)', p: 'AAA' },
    { v1: 'set', v2: 'set', v3: 'set', vi: 'thiết lập, đặt', p: 'AAA' },
    { v1: 'shut', v2: 'shut', v3: 'shut', vi: 'đóng lại, tắt', p: 'AAA' },
    { v1: 'spread', v2: 'spread', v3: 'spread', vi: 'lan truyền, trải ra', p: 'AAA' },

    // Nhóm A-B-A (V1 giống V3)
    { v1: 'become', v2: 'became', v3: 'become', vi: 'trở thành', p: 'ABA' },
    { v1: 'come', v2: 'came', v3: 'come', vi: 'đến, tới', p: 'ABA' },
    { v1: 'run', v2: 'ran', v3: 'run', vi: 'chạy, vận hành', p: 'ABA' },
    { v1: 'overcome', v2: 'overcame', v3: 'overcome', vi: 'vượt qua', p: 'ABA' },

    // Nhóm A-B-B (V2 giống V3)
    { v1: 'bring', v2: 'brought', v3: 'brought', vi: 'mang đến', p: 'ABB' },
    { v1: 'build', v2: 'built', v3: 'built', vi: 'xây dựng', p: 'ABB' },
    { v1: 'buy', v2: 'bought', v3: 'bought', vi: 'mua', p: 'ABB' },
    { v1: 'catch', v2: 'caught', v3: 'caught', vi: 'bắt lấy, đón kịp', p: 'ABB' },
    { v1: 'deal', v2: 'dealt', v3: 'dealt', vi: 'xử lý, giao dịch', p: 'ABB' },
    { v1: 'feel', v2: 'felt', v3: 'felt', vi: 'cảm thấy', p: 'ABB' },
    { v1: 'fight', v2: 'fought', v3: 'fought', vi: 'chiến đấu, tranh cãi', p: 'ABB' },
    { v1: 'find', v2: 'found', v3: 'found', vi: 'tìm thấy', p: 'ABB' },
    { v1: 'get', v2: 'got', v3: 'got/gotten', vi: 'nhận được, lấy, trở nên', p: 'ABB' },
    { v1: 'have', v2: 'had', v3: 'had', vi: 'có, ăn uống', p: 'ABB' },
    { v1: 'hear', v2: 'heard', v3: 'heard', vi: 'nghe thấy', p: 'ABB' },
    { v1: 'hold', v2: 'held', v3: 'held', vi: 'cầm, giữ, tổ chức', p: 'ABB' },
    { v1: 'keep', v2: 'kept', v3: 'kept', vi: 'giữ, tiếp tục', p: 'ABB' },
    { v1: 'lay', v2: 'laid', v3: 'laid', vi: 'đặt, để, đẻ (trứng)', p: 'ABB' },
    { v1: 'lead', v2: 'led', v3: 'led', vi: 'dẫn dắt, lãnh đạo', p: 'ABB' },
    { v1: 'learn', v2: 'learnt/learned', v3: 'learnt/learned', vi: 'học hỏi', p: 'ABB' },
    { v1: 'leave', v2: 'left', v3: 'left', vi: 'rời đi, để lại', p: 'ABB' },
    { v1: 'lend', v2: 'lent', v3: 'lent', vi: 'cho mượn, cho vay', p: 'ABB' },
    { v1: 'light', v2: 'lit', v3: 'lit', vi: 'thắp sáng', p: 'ABB' },
    { v1: 'lose', v2: 'lost', v3: 'lost', vi: 'đánh mất, thua', p: 'ABB' },
    { v1: 'make', v2: 'made', v3: 'made', vi: 'làm, chế tạo', p: 'ABB' },
    { v1: 'mean', v2: 'meant', v3: 'meant', vi: 'có nghĩa là', p: 'ABB' },
    { v1: 'meet', v2: 'met', v3: 'met', vi: 'gặp gỡ, đáp ứng', p: 'ABB' },
    { v1: 'pay', v2: 'paid', v3: 'paid', vi: 'trả tiền, thanh toán', p: 'ABB' },
    { v1: 'say', v2: 'said', v3: 'said', vi: 'nói', p: 'ABB' },
    { v1: 'sell', v2: 'sold', v3: 'sold', vi: 'bán', p: 'ABB' },
    { v1: 'send', v2: 'sent', v3: 'sent', vi: 'gửi đi', p: 'ABB' },
    { v1: 'shine', v2: 'shone', v3: 'shone', vi: 'chiếu sáng', p: 'ABB' },
    { v1: 'shoot', v2: 'shot', v3: 'shot', vi: 'bắn, quay phim', p: 'ABB' },
    { v1: 'sit', v2: 'sat', v3: 'sat', vi: 'ngồi', p: 'ABB' },
    { v1: 'sleep', v2: 'slept', v3: 'slept', vi: 'ngủ', p: 'ABB' },
    { v1: 'spend', v2: 'spent', v3: 'spent', vi: 'dành (thời gian), tiêu (tiền)', p: 'ABB' },
    { v1: 'stand', v2: 'stood', v3: 'stood', vi: 'đứng, chịu đựng', p: 'ABB' },
    { v1: 'stick', v2: 'stuck', v3: 'stuck', vi: 'dán, gắn chặt, mắc kẹt', p: 'ABB' },
    { v1: 'teach', v2: 'taught', v3: 'taught', vi: 'dạy học', p: 'ABB' },
    { v1: 'tell', v2: 'told', v3: 'told', vi: 'kể, bảo, nói cho biết', p: 'ABB' },
    { v1: 'think', v2: 'thought', v3: 'thought', vi: 'suy nghĩ', p: 'ABB' },
    { v1: 'understand', v2: 'understood', v3: 'understood', vi: 'hiểu', p: 'ABB' },
    { v1: 'win', v2: 'won', v3: 'won', vi: 'chiến thắng', p: 'ABB' },

    // Nhóm A-B-C (Khác nhau cả 3 cột)
    { v1: 'be', v2: 'was/were', v3: 'been', vi: 'thì, là, ở', p: 'ABC' },
    { v1: 'begin', v2: 'began', v3: 'begun', vi: 'bắt đầu', p: 'ABC' },
    { v1: 'bite', v2: 'bit', v3: 'bitten', vi: 'cắn', p: 'ABC' },
    { v1: 'blow', v2: 'blew', v3: 'blown', vi: 'thổi', p: 'ABC' },
    { v1: 'break', v2: 'broke', v3: 'broken', vi: 'làm vỡ, phá vỡ', p: 'ABC' },
    { v1: 'choose', v2: 'chose', v3: 'chosen', vi: 'chọn lựa', p: 'ABC' },
    { v1: 'do', v2: 'did', v3: 'done', vi: 'làm', p: 'ABC' },
    { v1: 'draw', v2: 'drew', v3: 'drawn', vi: 'vẽ, kéo', p: 'ABC' },
    { v1: 'drink', v2: 'drank', v3: 'drunk', vi: 'uống', p: 'ABC' },
    { v1: 'drive', v2: 'drove', v3: 'driven', vi: 'lái xe', p: 'ABC' },
    { v1: 'eat', v2: 'ate', v3: 'eaten', vi: 'ăn', p: 'ABC' },
    { v1: 'fall', v2: 'fell', v3: 'fallen', vi: 'ngã, rơi, giảm xuống', p: 'ABC' },
    { v1: 'fly', v2: 'flew', v3: 'flown', vi: 'bay', p: 'ABC' },
    { v1: 'forbid', v2: 'forbade', v3: 'forbidden', vi: 'cấm đoán', p: 'ABC' },
    { v1: 'forget', v2: 'forgot', v3: 'forgotten', vi: 'quên', p: 'ABC' },
    { v1: 'forgive', v2: 'forgave', v3: 'forgiven', vi: 'tha thứ', p: 'ABC' },
    { v1: 'freeze', v2: 'froze', v3: 'frozen', vi: 'đóng băng', p: 'ABC' },
    { v1: 'give', v2: 'gave', v3: 'given', vi: 'cho, tặng', p: 'ABC' },
    { v1: 'go', v2: 'went', v3: 'gone', vi: 'đi', p: 'ABC' },
    { v1: 'grow', v2: 'grew', v3: 'grown', vi: 'phát triển, trồng, lớn lên', p: 'ABC' },
    { v1: 'hide', v2: 'hid', v3: 'hidden', vi: 'giấu, trốn', p: 'ABC' },
    { v1: 'know', v2: 'knew', v3: 'known', vi: 'biết, quen biết', p: 'ABC' },
    { v1: 'lie', v2: 'lay', v3: 'lain', vi: 'nằm xuống', p: 'ABC' },
    { v1: 'ride', v2: 'rode', v3: 'ridden', vi: 'cưỡi, đạp xe', p: 'ABC' },
    { v1: 'ring', v2: 'rang', v3: 'rung', vi: 'rung chuông, gọi điện', p: 'ABC' },
    { v1: 'rise', v2: 'rose', v3: 'risen', vi: 'mọc lên, tăng lên', p: 'ABC' },
    { v1: 'see', v2: 'saw', v3: 'seen', vi: 'nhìn thấy, gặp', p: 'ABC' },
    { v1: 'shake', v2: 'shook', v3: 'shaken', vi: 'lắc, rung', p: 'ABC' },
    { v1: 'show', v2: 'showed', v3: 'shown', vi: 'cho xem, thể hiện', p: 'ABC' },
    { v1: 'sing', v2: 'sang', v3: 'sung', vi: 'hát', p: 'ABC' },
    { v1: 'sink', v2: 'sank', v3: 'sunk', vi: 'chìm xuống', p: 'ABC' },
    { v1: 'speak', v2: 'spoke', v3: 'spoken', vi: 'nói (ngôn ngữ)', p: 'ABC' },
    { v1: 'steal', v2: 'stole', v3: 'stolen', vi: 'ăn trộm', p: 'ABC' },
    { v1: 'swim', v2: 'swam', v3: 'swum', vi: 'bơi lội', p: 'ABC' },
    { v1: 'take', v2: 'took', v3: 'taken', vi: 'lấy, mang, mất (thời gian)', p: 'ABC' },
    { v1: 'tear', v2: 'tore', v3: 'torn', vi: 'xé rách', p: 'ABC' },
    { v1: 'throw', v2: 'threw', v3: 'thrown', vi: 'ném, vứt', p: 'ABC' },
    { v1: 'wake', v2: 'woke', v3: 'woken', vi: 'thức dậy', p: 'ABC' },
    { v1: 'wear', v2: 'wore', v3: 'worn', vi: 'mặc, đeo, đội', p: 'ABC' },
    { v1: 'write', v2: 'wrote', v3: 'written', vi: 'viết', p: 'ABC' }
];

const IRREG_PATTERN_META = {
    all: { label: 'Tất cả', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
    AAA: { label: 'Giống cả 3 (A-A-A)', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    ABB: { label: 'V2 = V3 (A-B-B)', badge: 'bg-blue-50 text-brand-700 border-blue-200' },
    ABA: { label: 'V1 = V3 (A-B-A)', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
    ABC: { label: 'Khác cả 3 (A-B-C)', badge: 'bg-violet-50 text-violet-700 border-violet-200' }
};

state.irregPatternFilter = 'all';
state.irregSearchQuery = '';
state.irregSubMode = 'table'; // 'table' | 'quiz'
state.irregQuiz = {
    queue: [],
    index: 0,
    score: 0,
    answered: false,
    lastResult: null,
    wrong: []
};

export function getFilteredIrregularVerbs() {
    const q = (state.irregSearchQuery || '').trim();
    const pat = state.irregPatternFilter || 'all';
    return IRREGULAR_VERBS_DATA.filter(item => {
        if (pat !== 'all' && item.p !== pat) return false;
        if (!q) return true;
        return textMatchesSearch(`${item.v1} ${item.v2} ${item.v3} ${item.vi}`, q);
    });
}

window.setIrregPatternFilter = function(pat) {
    state.irregPatternFilter = pat || 'all';
    renderEnglishRules();
};

window.onIrregSearchInput = function(val) {
    state.irregSearchQuery = val || '';
    const hadFocus = document.activeElement?.id === 'irreg-search-input';
    const selStart = hadFocus ? document.activeElement.selectionStart : null;
    renderEnglishRules();
    if (hadFocus) {
        const inp = document.getElementById('irreg-search-input');
        if (inp) {
            inp.focus();
            if (typeof selStart === 'number') inp.setSelectionRange(selStart, selStart);
        }
    }
};

window.setIrregSubMode = function(mode) {
    state.irregSubMode = mode === 'quiz' ? 'quiz' : 'table';
    if (state.irregSubMode === 'quiz' && state.irregQuiz.queue.length === 0) {
        startIrregQuiz(10);
        return;
    }
    renderEnglishRules();
};

window.speakIrregTriple = function(v1, v2, v3) {
    const clean = (s) => String(s || '').split('/')[0].trim();
    speakText(`${clean(v1)}, ${clean(v2)}, ${clean(v3)}`, 0.88);
};

window.startIrregQuiz = function(count = 10, customList = null) {
    const pool = Array.isArray(customList) && customList.length > 0
        ? [...customList]
        : getFilteredIrregularVerbs();
    if (pool.length === 0) {
        showToast('Không có động từ nào trong bộ lọc hiện tại!', 'info');
        return;
    }
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const chosen = count > 0 ? shuffled.slice(0, Math.min(count, shuffled.length)) : shuffled;
    state.irregSubMode = 'quiz';
    state.irregQuiz = {
        queue: chosen,
        index: 0,
        score: 0,
        answered: false,
        lastResult: null,
        wrong: []
    };
    renderEnglishRules();
    setTimeout(() => document.getElementById('irreg-quiz-v2')?.focus(), 60);
};

function matchesIrregForm(userVal, expectedForm) {
    const u = String(userVal || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!u) return false;
    const exp = String(expectedForm || '').trim().toLowerCase();
    if (u === exp) return true;
    const alts = exp.split('/').map(s => s.trim()).filter(Boolean);
    return alts.includes(u);
}

window.handleIrregQuizSubmit = function(e) {
    e.preventDefault();
    const qz = state.irregQuiz;
    if (!qz || qz.answered || qz.index >= qz.queue.length) return;
    const item = qz.queue[qz.index];
    const v2Val = (document.getElementById('irreg-quiz-v2')?.value || '').trim();
    const v3Val = (document.getElementById('irreg-quiz-v3')?.value || '').trim();
    if (!v2Val || !v3Val) {
        showToast('Hãy điền đầy đủ cả cột V2 và V3!', 'info');
        return;
    }

    const ok2 = matchesIrregForm(v2Val, item.v2);
    const ok3 = matchesIrregForm(v3Val, item.v3);
    const allOk = ok2 && ok3;

    qz.answered = true;
    qz.lastResult = { ok2, ok3, allOk, v2Val, v3Val };
    if (allOk) {
        qz.score++;
        playSfx('correct');
    } else {
        qz.wrong.push(item);
        playSfx('wrong');
    }
    recordStudyActivity(1);
    renderEnglishRules();
    setTimeout(() => document.getElementById('irreg-quiz-next-btn')?.focus(), 50);
};

window.nextIrregQuizQuestion = function() {
    const qz = state.irregQuiz;
    if (!qz) return;
    qz.index++;
    qz.answered = false;
    qz.lastResult = null;
    if (qz.index >= qz.queue.length) {
        playSfx('victory', qz.score / Math.max(1, qz.queue.length) >= 0.8 ? 'high' : 'normal');
    }
    renderEnglishRules();
    if (qz.index < qz.queue.length) {
        setTimeout(() => document.getElementById('irreg-quiz-v2')?.focus(), 50);
    }
};

export function buildIrregularVerbsViewHtml() {
    const filtered = getFilteredIrregularVerbs();
    const isQuiz = state.irregSubMode === 'quiz';
    const qz = state.irregQuiz;

    const topControls = `
        <div class="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 mb-5 space-y-4 animate-fade-in">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                    <h3 class="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2">
                        <i class="fa-solid fa-table-list text-brand-600"></i>
                        <span>Bảng Động Từ Bất Quy Tắc (${IRREGULAR_VERBS_DATA.length} từ thông dụng nhất)</span>
                    </h3>
                    <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Phân theo 4 quy luật biến đổi giúp thuộc cực nhanh · Bấm vào từng từ để nghe phát âm chuẩn.</p>
                </div>
                <div class="inline-flex p-1 rounded-2xl bg-slate-100 self-start shrink-0">
                    <button type="button" onclick="setIrregSubMode('table')"
                        class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 ${!isQuiz ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}">
                        <i class="fa-solid fa-table text-xs"></i> Bảng tra nhanh
                    </button>
                    <button type="button" onclick="setIrregSubMode('quiz')"
                        class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 ${isQuiz ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}">
                        <i class="fa-solid fa-pen-to-square text-xs"></i> Luyện điền V2–V3
                    </button>
                </div>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    ${Object.entries(IRREG_PATTERN_META).map(([k, m]) => {
                        const cnt = k === 'all' ? IRREGULAR_VERBS_DATA.length : IRREGULAR_VERBS_DATA.filter(v => v.p === k).length;
                        const isAct = state.irregPatternFilter === k;
                        return `
                            <button type="button" onclick="setIrregPatternFilter('${k}')"
                                class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-all ${isAct ? 'bg-slate-900 text-white border-slate-900 shadow-2xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}">
                                ${escapeHtml(m.label)} (${cnt})
                            </button>
                        `;
                    }).join('')}
                </div>

                ${!isQuiz ? `
                    <div class="relative sm:w-64 shrink-0">
                        <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                        <input id="irreg-search-input" type="text" value="${escapeHtml(state.irregSearchQuery || '')}" oninput="onIrregSearchInput(this.value)"
                            placeholder="Tìm V1, V2, V3 hoặc nghĩa..."
                            class="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium outline-none focus:border-brand-500">
                    </div>
                ` : `
                    <div class="flex items-center gap-1.5 shrink-0">
                        <span class="text-xs text-slate-500 font-semibold">Số câu:</span>
                        <button type="button" onclick="startIrregQuiz(10)" class="px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold">10 câu</button>
                        <button type="button" onclick="startIrregQuiz(20)" class="px-2.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold">20 câu</button>
                        <button type="button" onclick="startIrregQuiz(0)" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">Tất cả (${filtered.length})</button>
                    </div>
                `}
            </div>
        </div>
    `;

    if (isQuiz) {
        const total = qz.queue.length;
        if (total === 0) {
            return topControls + `
                <div class="bg-white rounded-3xl p-10 border border-slate-200/80 text-center shadow-sm">
                    <p class="text-sm font-semibold text-slate-600 mb-3">Bấm chọn số câu để bắt đầu luyện điền V2 và V3!</p>
                    <button type="button" onclick="startIrregQuiz(10)" class="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold">Bắt đầu 10 câu</button>
                </div>
            `;
        }
        if (qz.index >= total) {
            const acc = Math.round((qz.score / total) * 100);
            return topControls + `
                <div class="bg-white rounded-3xl p-7 border border-slate-200/80 shadow-sm max-w-2xl mx-auto text-center animate-fade-in">
                    <div class="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center text-3xl mx-auto mb-3">
                        <i class="fa-solid fa-trophy"></i>
                    </div>
                    <h4 class="text-2xl font-extrabold text-slate-900">Hoàn thành luyện Động từ BQT!</h4>
                    <p class="text-sm text-slate-500 mt-1 mb-5">Bạn điền đúng cả V2 & V3 cho <b class="text-emerald-600">${qz.score}/${total}</b> động từ (${acc}%).</p>
                    ${qz.wrong.length > 0 ? `
                        <div class="text-left mb-5 p-4 rounded-2xl bg-rose-50/70 border border-rose-200/80 space-y-2 max-h-56 overflow-y-auto">
                            <div class="text-xs font-extrabold uppercase text-rose-600">Động từ cần nhớ lại (${qz.wrong.length}):</div>
                            ${qz.wrong.map(w => `
                                <div class="flex items-center justify-between gap-2 text-xs sm:text-sm bg-white px-3 py-2 rounded-xl border border-rose-100">
                                    <div>
                                        <b class="text-slate-900">${escapeHtml(w.v1)}</b>
                                        <span class="text-slate-400 mx-1">→</span>
                                        <b class="text-brand-700">${escapeHtml(w.v2)}</b>
                                        <span class="text-slate-400 mx-1">→</span>
                                        <b class="text-violet-700">${escapeHtml(w.v3)}</b>
                                        <span class="text-slate-500 ml-1.5">(${escapeHtml(w.vi)})</span>
                                    </div>
                                    <button type="button" onclick="speakIrregTriple('${escapeJs(w.v1)}','${escapeJs(w.v2)}','${escapeJs(w.v3)}')" class="text-brand-600 hover:text-brand-700 p-1"><i class="fa-solid fa-volume-high text-xs"></i></button>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                    <div class="flex flex-wrap justify-center gap-2.5">
                        ${qz.wrong.length > 0 ? `<button type="button" onclick="startIrregQuiz(0, state.irregQuiz.wrong)" class="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold">Ôn lại ${qz.wrong.length} từ sai</button>` : ''}
                        <button type="button" onclick="startIrregQuiz(10)" class="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold">Luyện lượt mới (10 từ)</button>
                        <button type="button" onclick="setIrregSubMode('table')" class="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold">Về bảng tra</button>
                    </div>
                </div>
            `;
        }

        const cur = qz.queue[qz.index];
        const pm = IRREG_PATTERN_META[cur.p] || IRREG_PATTERN_META.ABC;
        const pct = Math.round((qz.index / total) * 100);
        const res = qz.lastResult;

        return topControls + `
            <div class="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-sm max-w-2xl mx-auto animate-fade-in">
                <div class="flex items-center justify-between text-xs font-bold mb-2">
                    <span class="text-slate-500">Câu <b class="text-brand-600">${qz.index + 1}</b> / ${total}</span>
                    <span class="text-emerald-600">Đúng: ${qz.score}</span>
                </div>
                <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-6">
                    <div class="h-full bg-gradient-to-r from-brand-500 to-emerald-500 transition-all duration-300" style="width:${pct}%"></div>
                </div>

                <div class="text-center mb-6">
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold mb-2 ${pm.badge}">Nhóm ${escapeHtml(cur.p)}</span>
                    <div class="flex items-center justify-center gap-3">
                        <h4 class="text-3xl sm:text-4xl font-extrabold text-slate-900">${escapeHtml(cur.v1)}</h4>
                        <button type="button" onclick="speakText('${escapeJs(cur.v1)}')" class="w-10 h-10 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-600 flex items-center justify-center" title="Nghe V1">
                            <i class="fa-solid fa-volume-high"></i>
                        </button>
                    </div>
                    <p class="text-sm text-slate-500 mt-1 font-medium">${escapeHtml(cur.vi)}</p>
                </div>

                <form onsubmit="handleIrregQuizSubmit(event)" class="space-y-4">
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1.5">Quá khứ đơn (V2)</label>
                            <input id="irreg-quiz-v2" type="text" autocomplete="off" ${qz.answered ? 'disabled' : ''} value="${escapeHtml(res?.v2Val || '')}" placeholder="Nhập V2..."
                                class="w-full px-4 py-3 rounded-2xl border-2 text-center font-bold text-base outline-none transition-all ${!qz.answered ? 'border-slate-200 focus:border-brand-500' : (res.ok2 ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-rose-500 bg-rose-50 text-rose-800')}">
                        </div>
                        <div>
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1.5">Quá khứ phân từ (V3)</label>
                            <input id="irreg-quiz-v3" type="text" autocomplete="off" ${qz.answered ? 'disabled' : ''} value="${escapeHtml(res?.v3Val || '')}" placeholder="Nhập V3..."
                                class="w-full px-4 py-3 rounded-2xl border-2 text-center font-bold text-base outline-none transition-all ${!qz.answered ? 'border-slate-200 focus:border-violet-500' : (res.ok3 ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-rose-500 bg-rose-50 text-rose-800')}">
                        </div>
                    </div>

                    ${qz.answered ? `
                        <div class="p-4 rounded-2xl border text-sm font-semibold flex flex-wrap items-center justify-between gap-2 ${res.allOk ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}">
                            <div>
                                <i class="fa-solid ${res.allOk ? 'fa-circle-check text-emerald-600' : 'fa-circle-xmark text-rose-600'} mr-1.5"></i>
                                ${res.allOk ? 'Chính xác tuyệt đối!' : `Đáp án chuẩn: <b>${escapeHtml(cur.v1)}</b> → <b>${escapeHtml(cur.v2)}</b> → <b>${escapeHtml(cur.v3)}</b>`}
                            </div>
                            <button type="button" onclick="speakIrregTriple('${escapeJs(cur.v1)}','${escapeJs(cur.v2)}','${escapeJs(cur.v3)}')"
                                class="px-3 py-1 rounded-xl bg-white border border-slate-200 text-brand-700 text-xs font-bold hover:bg-brand-50">
                                <i class="fa-solid fa-volume-high mr-1"></i>Nghe 3 dạng
                            </button>
                        </div>
                        <button id="irreg-quiz-next-btn" type="button" onclick="nextIrregQuizQuestion()"
                            class="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold shadow-sm transition-all">
                            ${qz.index >= total - 1 ? 'Xem kết quả' : 'Động từ tiếp theo'} <i class="fa-solid fa-arrow-right ml-1.5"></i>
                        </button>
                    ` : `
                        <button type="submit" class="w-full py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold shadow-md shadow-brand-600/20 transition-all">
                            Kiểm tra V2 & V3
                        </button>
                    `}
                </form>
            </div>
        `;
    }

    // Table Mode
    return topControls + `
        <div class="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden animate-fade-in">
            <div class="overflow-x-auto">
                <table class="w-full min-w-[640px] text-left border-collapse">
                    <thead>
                        <tr class="bg-slate-50 border-b border-slate-200 text-xs font-extrabold text-slate-500 uppercase">
                            <th class="py-3.5 px-4 w-12 text-center">#</th>
                            <th class="py-3.5 px-4">Nguyên mẫu (V1)</th>
                            <th class="py-3.5 px-4">Quá khứ đơn (V2)</th>
                            <th class="py-3.5 px-4">Quá khứ phân từ (V3)</th>
                            <th class="py-3.5 px-4">Nghĩa tiếng Việt</th>
                            <th class="py-3.5 px-4 text-center">Nhóm</th>
                            <th class="py-3.5 px-4 text-right">Nghe</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 text-sm">
                        ${filtered.length === 0 ? `
                            <tr>
                                <td colspan="7" class="py-10 text-center text-slate-400">Không tìm thấy động từ nào khớp với "${escapeHtml(state.irregSearchQuery)}".</td>
                            </tr>
                        ` : filtered.map((v, idx) => {
                            const pm = IRREG_PATTERN_META[v.p] || IRREG_PATTERN_META.ABC;
                            const cleanFirst = (str) => String(str).split('/')[0].trim();
                            return `
                                <tr class="hover:bg-slate-50/70 transition-colors">
                                    <td class="py-3 px-4 text-center text-xs font-mono text-slate-400">${idx + 1}</td>
                                    <td class="py-3 px-4">
                                        <button type="button" onclick="speakText('${escapeJs(cleanFirst(v.v1))}')" class="font-extrabold text-slate-900 hover:text-brand-600 transition-colors inline-flex items-center gap-1.5">
                                            <span>${escapeHtml(v.v1)}</span>
                                        </button>
                                    </td>
                                    <td class="py-3 px-4">
                                        <button type="button" onclick="speakText('${escapeJs(cleanFirst(v.v2))}')" class="px-2.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-xs sm:text-sm transition-colors">
                                            ${escapeHtml(v.v2)}
                                        </button>
                                    </td>
                                    <td class="py-3 px-4">
                                        <button type="button" onclick="speakText('${escapeJs(cleanFirst(v.v3))}')" class="px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 font-bold text-xs sm:text-sm transition-colors">
                                            ${escapeHtml(v.v3)}
                                        </button>
                                    </td>
                                    <td class="py-3 px-4 text-slate-600 font-medium">${escapeHtml(v.vi)}</td>
                                    <td class="py-3 px-4 text-center">
                                        <span class="px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${pm.badge}">${escapeHtml(v.p)}</span>
                                    </td>
                                    <td class="py-3 px-4 text-right">
                                        <button type="button" onclick="speakIrregTriple('${escapeJs(v.v1)}','${escapeJs(v.v2)}','${escapeJs(v.v3)}')"
                                            class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-brand-600 text-slate-600 hover:text-white text-xs font-bold transition-all inline-flex items-center gap-1" title="Đọc cả 3 dạng V1 - V2 - V3">
                                            <i class="fa-solid fa-volume-high text-[10px]"></i> 3 dạng
                                        </button>
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}
