// ==========================================
// Константы и Данные
// ==========================================
const STORAGE_KEY = 'speechbuddy_app_state_v1';

const PET_SPECIES = {
    dragon: { name: 'Дракончик', emoji: '🐲' },
    cat:    { name: 'Котёнок',   emoji: '🐱' },
    fox:    { name: 'Лисёнок',   emoji: '🦊' }
};

const PET_STAGES_NAMES = ['Яйцо', 'Малыш', 'Друг', 'Герой'];

const VOCABULARY = {
    'Еда': [
        ['Алма', 'яблоко', '🍎'], ['Сүт', 'молоко', '🥛'],
        ['Нан', 'хлеб', '🍞'],    ['Су', 'вода', '💧'],
        ['Балық', 'рыба', '🐟'],  ['Қауын', 'дыня', '🍈']
    ],
    'Животные': [
        ['Мысық', 'кот', '🐱'],    ['Ит', 'собака', '🐶'],
        ['Жылқы', 'лошадь', '🐴'], ['Қой', 'овца', '🐑'],
        ['Түйе', 'верблюд', '🐪'], ['Тауық', 'курица', '🐔']
    ],
    'Мир': [
        ['Күн', 'солнце', '☀️'],   ['Ай', 'луна', '🌙'],
        ['Гүл', 'цветок', '🌸'],   ['Кітап', 'книга', '📖'],
        ['Үй', 'дом', '🏠'],       ['Жұлдыз', 'звезда', '⭐']
    ]
};

const SHOP_ITEMS = [
    { id: 'apple',   name: 'Яблоко',       emoji: '🍎', price: 5,   type: 'food', value: 25 },
    { id: 'cake',    name: 'Тортик',       emoji: '🍰', price: 12,  type: 'food', value: 60 },
    { id: 'ball',    name: 'Мячик (игра)', emoji: '⚽', price: 8,   type: 'play', value: 30 },
    { id: 'hat',     name: 'Шляпа',        emoji: '🎩', price: 40,  type: 'acc',  pos: 'top: -22px; left: 30px' },
    { id: 'glasses', name: 'Очки',         emoji: '🕶️', price: 60,  type: 'acc',  pos: 'top: 34px; left: 32px' },
    { id: 'crown',   name: 'Корона',       emoji: '👑', price: 120, type: 'acc',  pos: 'top: -26px; left: 30px' },
    { id: 'bow',     name: 'Бантик',       emoji: '🎀', price: 30,  type: 'acc',  pos: 'top: 4px; right: -6px' }
];

const ACHIEVEMENTS = [
    ['first', '🎤', 'Первое слово', (state) => state.stats.tries >= 1],
    ['p10',   '💯', '10 идеальных', (state) => state.stats.perfect >= 10],
    ['st3',   '🔥', 'Серия 3 дня',  (state) => state.streak >= 3],
    ['l5',    '🌟', 'Уровень 5',    (state) => state.level >= 5],
    ['l10',   '🏆', 'Уровень 10',   (state) => state.level >= 10],
    ['rich',  '💰', '100 монет',    (state) => state.coins >= 100]
];

// ==========================================
// Состояние приложения (State)
// ==========================================

// Пытаемся загрузить данные пользователя
let appState = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');

// UI состояния
let currentTab = 'home';
let currentCategory = 'Еда';
let selectedWord = null;
let recognitionResult = null;
let isAnalyzing = false;
let petMessage = 'Привет! Давай поговорим!';

// Web API переменные
let mediaRecorder = null;
let audioChunks = [];

// Родительский режим
let parentViewMode = null; 
let parentData = null;
let parentCredentials = null;

// Вспомогательные функции
const $ = (selector) => document.querySelector(selector);

function escapeHTML(str) {
    return String(str ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
}

function getDateString(daysOffset = 0) {
    const date = new Date();
    date.setDate(date.getDate() - daysOffset);
    return date.toISOString().slice(0, 10);
}

function calculateXpRequired(level) {
    return 50 + (30 * level);
}

function saveState() {
    if (appState) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    }
}

// Показ уведомлений
let toastTimeout;
function showToast(message) {
    const toastElement = $('#toast-container');
    toastElement.textContent = message;
    toastElement.classList.add('show');
    
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        toastElement.classList.remove('show');
    }, 2400);
}

// Создание нового профиля
function createInitialState(playerName, speciesKey) {
    let petDefaultName = 'Дракоша';
    if (speciesKey === 'cat') petDefaultName = 'Мурзик';
    if (speciesKey === 'fox') petDefaultName = 'Рыжик';

    return {
        name: playerName,
        species: speciesKey,
        petName: petDefaultName,
        level: 1,
        xp: 0,
        coins: 20,
        food: 70,
        joy: 70,
        streak: 0,
        lastDay: '',
        todayCount: 0,
        todayDateString: '',
        ownedItems: [],
        wornItems: [],
        bestScores: {},
        achievements: [],
        apiUrl: '',
        lastActiveTime: Date.now(),
        stats: {
            tries: 0,
            perfect: 0
        }
    };
}

// Логика падения характеристик (Тамагочи)
function applyDecay() {
    if (!appState) return;
    
    const hoursPassed = (Date.now() - appState.lastActiveTime) / (1000 * 60 * 60);
    
    appState.food = Math.max(0, Math.round(appState.food - (hoursPassed * 5)));
    appState.joy = Math.max(0, Math.round(appState.joy - (hoursPassed * 4)));
    appState.lastActiveTime = Date.now();
    
    // Сброс дневных заданий
    if (appState.todayDateString !== getDateString()) {
        appState.todayDateString = getDateString();
        appState.todayCount = 0;
    }
}

// Определение стадии развития
function getEvolutionStage(level) {
    if (level < 3) return 0;  // Яйцо
    if (level < 6) return 1;  // Малыш
    if (level < 10) return 2; // Друг
    return 3;                 // Герой
}

// Генерация HTML питомца
function renderPetAvatar(extraClass = '') {
    const stageIndex = getEvolutionStage(appState.level);
    const speciesData = PET_SPECIES[appState.species];
    
    let emojiToDisplay = '🥚';
    if (stageIndex === 1) emojiToDisplay = '🐣';
    if (stageIndex >= 2) emojiToDisplay = speciesData.emoji;

    let accessoriesHtml = '';
    if (stageIndex > 0) {
        accessoriesHtml = appState.wornItems.map(itemId => {
            const item = SHOP_ITEMS.find(x => x.id === itemId);
            return `<span class="accessory" style="${item.pos}">${item.emoji}</span>`;
        }).join('');
    }

    let magicSparkles = '';
    if (stageIndex === 3) {
        magicSparkles = `<span class="accessory" style="top:-10px;right:-30px">✨</span>`;
    }

    return `
        <div class="pet-stage">
            <div class="pet-avatar ${extraClass}" id="pet-avatar">
                ${emojiToDisplay}
                ${accessoriesHtml}
                ${magicSparkles}
            </div>
        </div>
    `;
}

// Начисление опыта и золота
function rewardPlayer(xpGained, coinsGained) {
    appState.xp += xpGained;
    appState.coins += coinsGained;
    
    let leveledUp = 0;
    
    // Проверка повышения уровня
    while (appState.xp >= calculateXpRequired(appState.level)) {
        appState.xp -= calculateXpRequired(appState.level);
        appState.level++;
        leveledUp++;
        appState.coins += 15; // Бонус за уровень
    }
    
    if (leveledUp > 0) {
        const currentStage = getEvolutionStage(appState.level);
        const oldStage = getEvolutionStage(appState.level - leveledUp);
        
        if (currentStage > oldStage) {
            showToast(`🎉 ${appState.petName} эволюционировал: ${PET_STAGES_NAMES[currentStage]}!`);
        } else {
            showToast(`⬆️ Уровень ${appState.level}! +15 монет`);
        }
        petMessage = 'Ура! Я стал сильнее!';
    }
    
    // Проверка достижений
    ACHIEVEMENTS.forEach(ach => {
        const [id, emoji, title, conditionChecker] = ach;
        if (!appState.achievements.includes(id) && conditionChecker(appState)) {
            appState.achievements.push(id);
            setTimeout(() => {
                showToast(`${emoji} Достижение: ${title}`);
            }, leveledUp ? 2600 : 300);
        }
    });
}

function getApiEndpoint() {
    return (appState?.apiUrl || '').replace(/\/$/, '');
}

// ==========================================
// Отрисовка Views (Экранов)
// ==========================================

function viewOnboarding() {
    let selectedSpeciesKey = 'dragon';
    
    const speciesButtons = Object.entries(PET_SPECIES).map(([key, data], index) => {
        const activeClass = index === 0 ? 'active' : '';
        return `<button data-key="${key}" class="${activeClass}"><span>${data.emoji}</span>${data.name}</button>`;
    }).join('');

    $('#app').innerHTML = `
        <div class="card" style="margin-top: 30px;">
            <h2>👋 Добро пожаловать в SpeechBuddy!</h2>
            <p class="text-muted">Говори слова — расти своего друга: он вылупится, подрастёт и станет героем.</p>
            
            <h3 style="margin-top: 20px;">Как тебя зовут?</h3>
            <input type="text" id="input-name" maxlength="20" placeholder="Введи имя">
            
            <h3 style="margin-top: 20px;">Выбери друга</h3>
            <div class="species-selector" id="species-selector">
                ${speciesButtons}
            </div>
            
            <h3 style="margin-top: 20px;">PIN для родителей (4 цифры)</h3>
            <input type="text" id="input-pin" inputmode="numeric" maxlength="4" placeholder="••••">
            
            <button class="btn" id="btn-start">Начать приключение</button>
            <button class="btn alt" id="btn-parent-login">👨‍👩‍👧 Я родитель</button>
        </div>
    `;

    // Обработка выбора питомца
    const petButtons = document.querySelectorAll('#species-selector button');
    petButtons.forEach(btn => {
        btn.onclick = () => {
            selectedSpeciesKey = btn.dataset.key;
            petButtons.forEach(b => b.classList.toggle('active', b === btn));
        };
    });

    $('#btn-start').onclick = async () => {
        const name = $('#input-name').value.trim();
        const pin = $('#input-pin').value.trim();
        
        if (!name) return showToast('Введи своё имя');
        if (!/^\d{4}$/.test(pin)) return showToast('PIN должен состоять ровно из 4 цифр');
        
        appState = createInitialState(name, selectedSpeciesKey);
        appState.pin = pin; // Временно сохраняем для регистрации на сервере
        
        await registerFamilyCode();
        saveState();
        renderApp();
    };

    $('#btn-parent-login').onclick = () => {
        parentViewMode = 'login';
        renderApp();
    };
}

function renderHeader() {
    return `
        <div class="top-bar">
            <span class="chip">🔥 ${appState.streak}</span>
            <span class="chip">⭐ Ур. ${appState.level}</span>
            <span class="chip">🪙 ${appState.coins}</span>
        </div>
    `;
}

function renderProgressBar(percentage, color) {
    const clampedPercent = Math.max(0, Math.min(100, percentage));
    return `
        <div class="progress-bar">
            <i style="width: ${clampedPercent}%; background: ${color};"></i>
        </div>
    `;
}

function viewHome() {
    const xpPercentage = Math.round((appState.xp / calculateXpRequired(appState.level)) * 100);
    const stageName = PET_STAGES_NAMES[getEvolutionStage(appState.level)];
    const speciesName = PET_SPECIES[appState.species].name;
    
    const dailyProgress = (appState.todayCount / 5) * 100;
    const dailyCompleted = Math.min(appState.todayCount, 5);

    return `
        ${renderHeader()}
        
        <div class="card">
            ${renderPetAvatar()}
            <div class="text-center">
                <h2 style="margin: 0;">${escapeHTML(appState.petName)}</h2>
                <p class="text-muted">${stageName} · ${speciesName}</p>
                <div class="speech-bubble">💬 ${escapeHTML(petMessage)}</div>
            </div>
            
            <div style="margin-top: 20px;">
                <div class="flex-row text-muted">
                    <span>Опыт</span>
                    <span style="text-align: right;">${appState.xp} / ${calculateXpRequired(appState.level)}</span>
                </div>
                ${renderProgressBar(xpPercentage, 'var(--primary)')}
            </div>
            
            <div class="flex-row" style="margin-top: 16px;">
                <div>
                    <span class="text-muted">🍎 Сытость</span>
                    ${renderProgressBar(appState.food, 'var(--success)')}
                </div>
                <div>
                    <span class="text-muted">😊 Радость</span>
                    ${renderProgressBar(appState.joy, 'var(--gold)')}
                </div>
            </div>
        </div>
        
        <div class="card">
            <h3>🎯 Задание дня</h3>
            <p class="text-muted">Произнеси 5 слов (${dailyCompleted}/5) — награда 30 монет</p>
            ${renderProgressBar(dailyProgress, 'var(--warning)')}
        </div>
        
        <button class="btn" onclick="navigate('learn')">🎤 Заниматься</button>
        <button class="btn alt" onclick="navigate('shop')">🛍️ Покормить / порадовать</button>
    `;
}

function viewLearn() {
    if (selectedWord) return viewPractice();
    
    const categoryTabs = Object.keys(VOCABULARY).map(cat => {
        const isActive = cat === currentCategory ? 'active' : '';
        return `<button class="${isActive}" onclick="currentCategory='${cat}'; renderApp();">${cat}</button>`;
    }).join('');

    const wordCards = VOCABULARY[currentCategory].map((wordData, idx) => {
        const [wordKz, wordRu, emoji] = wordData;
        const score = appState.bestScores[wordKz] || 0;
        
        let stars = '<span class="text-muted">—</span>';
        if (score > 0) {
            const starCount = Math.round(score / 50) >= 2 ? 3 : 1;
            stars = '⭐'.repeat(starCount);
        }

        return `
            <div class="word-card" onclick="selectWord(${idx})">
                <div class="emoji">${emoji}</div>
                <b>${wordKz}</b>
                <span class="text-muted" style="display:block;">${wordRu}</span>
                <div style="margin-top:4px;">${stars}</div>
            </div>
        `;
    }).join('');

    return `
        ${renderHeader()}
        <h2>Выбери слово</h2>
        <div class="tabs-scroll">
            ${categoryTabs}
        </div>
        <div class="grid-2">
            ${wordCards}
        </div>
    `;
}

function viewPractice() {
    const [wordKz, wordRu, emoji] = selectedWord;
    let resultHtml = '';
    
    if (recognitionResult) {
        const isPerfect = recognitionResult.accuracy_score >= 100;
        const title = isPerfect ? 'Отлично!' : 'Хорошая попытка!';
        const starsHtml = isPerfect ? '⭐⭐⭐' : '⭐';
        const recognized = recognitionResult.recognized_text || '—';
        
        resultHtml = `
            <div class="card" style="margin-top: 16px;">
                <div class="stars-result">${starsHtml}</div>
                <p style="text-align: center; font-weight: 700; font-size: 18px;">
                    ${title} +${recognitionResult.xp} XP · +${recognitionResult.coins} 🪙
                </p>
                <p class="text-muted text-center" style="margin-top: 8px;">Распознано: «${recognized}»</p>
                <p class="text-muted text-center">${recognitionResult.feedback}</p>
                <div class="flex-row" style="margin-top: 12px;">
                    <button class="btn alt" onclick="recognitionResult=null; renderApp();">Ещё раз</button>
                    <button class="btn" onclick="goToNextWord()">Дальше ➜</button>
                </div>
            </div>
        `;
    }

    const micClass = mediaRecorder ? 'recording' : '';
    const micIcon = isAnalyzing ? '⏳' : (mediaRecorder ? '⏹' : '🎤');
    const micHint = isAnalyzing 
        ? 'Анализирую…' 
        : (mediaRecorder ? 'Говори! Нажми ещё раз, чтобы закончить' : 'Нажми и произнеси слово');

    let interactionHtml = '';
    if (!recognitionResult) {
        interactionHtml = `
            <button class="mic-button ${micClass}" id="btn-mic" ${isAnalyzing ? 'disabled' : ''} onclick="toggleRecording()">
                ${micIcon}
            </button>
            <p class="text-muted text-center">${micHint}</p>
        `;
    }

    return `
        <div class="top-bar">
            <button class="btn alt sm" onclick="selectedWord=null; recognitionResult=null; renderApp();">← Назад</button>
            <span class="chip">🪙 ${appState.coins}</span>
        </div>
        
        <div class="card">
            <div class="word-huge-emoji">${emoji}</div>
            <div class="word-title-kz">${wordKz}</div>
            <p class="text-muted text-center">${wordRu}</p>
            <button class="btn alt sm" style="margin: 12px auto 0; display: block;" onclick="playAudio()">🔊 Послушать</button>
            
            <div style="margin-top: 24px;">
                ${interactionHtml}
            </div>
        </div>
        ${resultHtml}
    `;
}

function viewShop() {
    const isEquipped = (id) => appState.wornItems.includes(id);
    
    const itemsHtml = SHOP_ITEMS.map(item => {
        let actionButton = '';
        
        if (item.type === 'acc') {
            if (appState.ownedItems.includes(item.id)) {
                const btnClass = isEquipped(item.id) ? 'alt' : '';
                const btnText = isEquipped(item.id) ? 'Снять' : 'Надеть';
                actionButton = `<button class="btn sm ${btnClass}" onclick="toggleAccessory('${item.id}')">${btnText}</button>`;
            } else {
                actionButton = `<button class="btn sm" onclick="buyItem('${item.id}')">${item.price} 🪙</button>`;
            }
        } else {
            actionButton = `<button class="btn sm" onclick="buyItem('${item.id}')">${item.price} 🪙</button>`;
        }

        let description = 'Украшение';
        if (item.type === 'food') description = `Сытость +${item.value}`;
        if (item.type === 'play') description = `Радость +${item.value}`;

        return `
            <div class="list-item">
                <span class="emoji">${item.emoji}</span>
                <div class="info">
                    <b>${item.name}</b>
                    <div class="text-muted">${description}</div>
                </div>
                ${actionButton}
            </div>
        `;
    }).join('');

    return `
        ${renderHeader()}
        <div class="card text-center">
            ${renderPetAvatar()}
            <div class="flex-row text-muted" style="justify-content: center; margin-top: 10px;">
                <div style="flex: initial;">🍎 ${appState.food}%</div>
                <div style="flex: initial;">😊 ${appState.joy}%</div>
            </div>
        </div>
        
        <div class="card">
            <h2>Магазин</h2>
            ${itemsHtml}
        </div>
    `;
}

function viewProfile() {
    const totalTries = appState.stats.tries;
    const wordsLearned = Object.keys(appState.bestScores).length;
    const stageName = PET_STAGES_NAMES[getEvolutionStage(appState.level)];
    const familyCodeStr = appState.familyCode || 'не создан (нет связи с сервером)';

    const achievementsHtml = ACHIEVEMENTS.map(ach => {
        const [id, emoji, title] = ach;
        const isUnlocked = appState.achievements.includes(id);
        return `
            <div class="list-item achievement ${isUnlocked ? 'unlocked' : ''}" style="border: none; padding: 6px 0;">
                <span class="emoji">${emoji}</span>
                <div class="info">${title}</div>
            </div>
        `;
    }).join('');

    return `
        ${renderHeader()}
        <div class="card text-center">
            <div style="font-size: 60px; line-height: 1;">🧒</div>
            <h2 style="margin: 10px 0 4px;">${escapeHTML(appState.name)}</h2>
            <p class="text-muted">Друг: ${escapeHTML(appState.petName)} (${stageName})</p>
        </div>
        
        <div class="card">
            <h3>📊 Статистика</h3>
            <div class="grid-2">
                <div class="chip text-center">Попыток: ${totalTries}</div>
                <div class="chip text-center">Идеально: ${appState.stats.perfect}</div>
                <div class="chip text-center">Слов: ${wordsLearned}</div>
                <div class="chip text-center">Серия: ${appState.streak} дн.</div>
            </div>
        </div>
        
        <div class="card">
            <h3>🏅 Достижения</h3>
            <div class="grid-2" style="gap: 4px;">
                ${achievementsHtml}
            </div>
        </div>
        
        <div class="card">
            <h3>⚙️ Настройки</h3>
            <p style="margin-bottom: 12px; font-size: 14px;">
                👨‍👩‍👧 Код семьи для родителей:<br><b>${familyCodeStr}</b>
            </p>
            
            <label class="text-muted">Имя друга</label>
            <input type="text" id="input-petname" value="${escapeHTML(appState.petName)}" maxlength="16" 
                   onchange="updatePetName(this.value)">
            
            <label class="text-muted" style="display: block; margin-top: 14px;">Адрес сервера (оставь пустым для локального)</label>
            <input type="text" id="input-api" value="${escapeHTML(appState.apiUrl)}" placeholder="http://127.0.0.1:8000" 
                   onchange="updateApiUrl(this.value)">
            
            <p class="text-muted" style="margin-top: 10px; display: flex; align-items: center;">
                <span class="status-dot" id="server-dot"></span>
                <span id="server-status-text">Проверка сервера…</span>
            </p>
            
            <button class="btn alt" style="margin-top: 20px;" onclick="resetProgress()">Сбросить прогресс</button>
        </div>
    `;
}

// ==========================================
// Взаимодействие (Actions)
// ==========================================

function navigate(tabName) {
    currentTab = tabName;
    selectedWord = null;
    recognitionResult = null;
    renderApp();
}

function selectWord(index) {
    selectedWord = VOCABULARY[currentCategory][index];
    recognitionResult = null;
    renderApp();
}

function goToNextWord() {
    const wordsList = VOCABULARY[currentCategory];
    const currentIndex = wordsList.indexOf(selectedWord);
    selectedWord = wordsList[(currentIndex + 1) % wordsList.length];
    recognitionResult = null;
    renderApp();
}

function playAudio() {
    if (!window.speechSynthesis) return showToast('Озвучка не поддерживается вашим устройством');
    
    const wordText = selectedWord[0];
    const utterance = new SpeechSynthesisUtterance(wordText);
    const voices = speechSynthesis.getVoices();
    
    // Пытаемся найти казахский или хотя бы русский голос
    const hasKzVoice = voices.some(voice => voice.lang.startsWith('kk'));
    utterance.lang = hasKzVoice ? 'kk-KZ' : 'ru-RU';
    utterance.rate = 0.7; // Чуть медленнее для обучения
    
    speechSynthesis.speak(utterance);
}

function buyItem(itemId) {
    const item = SHOP_ITEMS.find(x => x.id === itemId);
    
    if (appState.coins < item.price) {
        return showToast('Не хватает монет 🪙 — позанимайся!');
    }

    if (item.type === 'food') {
        if (appState.food >= 100) return showToast('Друг уже полностью сыт 😋');
        appState.coins -= item.price;
        appState.food = Math.min(100, appState.food + item.value);
        petMessage = 'Ням-ням! Очень вкусно!';
    } 
    else if (item.type === 'play') {
        appState.coins -= item.price;
        appState.joy = Math.min(100, appState.joy + item.value);
        petMessage = 'Ура, играем! Мне весело!';
    } 
    else if (item.type === 'acc') {
        appState.coins -= item.price;
        appState.ownedItems.push(itemId);
        appState.wornItems.push(itemId);
        petMessage = 'Посмотри, как мне идёт!';
    }

    saveState();
    renderApp();
    
    // Добавляем анимацию радости
    const petElement = $('#pet-avatar');
    if (petElement) petElement.classList.add('happy');
}

function toggleAccessory(itemId) {
    if (appState.wornItems.includes(itemId)) {
        appState.wornItems = appState.wornItems.filter(id => id !== itemId);
    } else {
        appState.wornItems.push(itemId);
    }
    saveState();
    renderApp();
}

function updatePetName(newName) {
    const trimmed = newName.trim();
    if (trimmed) {
        appState.petName = trimmed;
        saveState();
        showToast('Имя друга сохранено');
    }
}

function updateApiUrl(url) {
    appState.apiUrl = url.trim();
    saveState();
    checkServerStatus();
}

function resetProgress() {
    if (confirm('Ты точно хочешь удалить весь прогресс и начать заново?')) {
        localStorage.removeItem(STORAGE_KEY);
        appState = null;
        renderApp();
    }
}

function updateDailyStreak() {
    const todayStr = getDateString();
    const yesterdayStr = getDateString(1);

    if (appState.lastDay === todayStr) return; // Уже заходил сегодня

    if (appState.lastDay === yesterdayStr) {
        appState.streak += 1;
    } else {
        appState.streak = 1; // Серия прервана
    }
    
    appState.lastDay = todayStr;
}

// ==========================================
// Работа с микрофоном и API распознавания
// ==========================================

async function toggleRecording() {
    // Если уже записываем - останавливаем
    if (mediaRecorder) {
        mediaRecorder.stop();
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        
        mediaRecorder = new MediaRecorder(stream);
        
        mediaRecorder.ondataavailable = (event) => {
            audioChunks.push(event.data);
        };
        
        mediaRecorder.onstop = () => {
            stream.getTracks().forEach(track => track.stop());
            
            const mimeType = mediaRecorder.mimeType || 'audio/webm';
            const audioBlob = new Blob(audioChunks, { type: mimeType });
            
            mediaRecorder = null; // Сбрасываем статус
            sendAudioToServer(audioBlob);
        };
        
        mediaRecorder.start();
        renderApp();
        
    } catch (err) {
        console.error("Ошибка микрофона:", err);
        showToast('Нет доступа к микрофону. Разреши его в браузере.');
    }
}

async function sendAudioToServer(blob) {
    if (blob.size < 1500) {
        showToast('Слишком тихо — попробуй сказать громче и чётче');
        renderApp();
        return;
    }

    isAnalyzing = true;
    renderApp();

    let fileExtension = '.webm';
    if (blob.type.includes('mp4')) fileExtension = '.mp4';
    if (blob.type.includes('ogg')) fileExtension = '.ogg';

    const formData = new FormData();
    const targetWordKz = selectedWord[0];
    
    formData.append('target_word', targetWordKz);
    formData.append('file', blob, 'recording' + fileExtension);

    try {
        const response = await fetch(getApiEndpoint() + '/analyze-speech', {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (!data.success) {
            throw new Error(data.error || 'Ошибка сервера при анализе');
        }

        const analysis = data.analysis;
        const isPerfect = analysis.accuracy_score >= 100;
        
        // Расчет награды
        const xpEarned = isPerfect ? 30 : 10;
        const coinsEarned = isPerfect ? 10 : 3;

        // Обновление статистики
        updateDailyStreak();
        appState.stats.tries++;
        if (isPerfect) appState.stats.perfect++;
        
        // Обновляем лучший счет для слова
        const currentBest = appState.bestScores[targetWordKz] || 0;
        appState.bestScores[targetWordKz] = Math.max(currentBest, analysis.accuracy_score);
        
        // Задание дня
        appState.todayCount++;
        let earnedDailyBonus = false;
        if (appState.todayCount === 5) {
            appState.coins += 30;
            earnedDailyBonus = true;
        }

        appState.joy = Math.min(100, appState.joy + 8);
        petMessage = isPerfect ? 'Ты молодец! Так держать!' : 'Давай ещё разок, у тебя точно получится!';
        
        rewardPlayer(xpEarned, coinsEarned);
        
        if (earnedDailyBonus) {
            setTimeout(() => showToast('🎯 Задание дня выполнено! +30 🪙'), 1500);
        }

        recognitionResult = { ...analysis, xp: xpEarned, coins: coinsEarned };
        saveState();
        
        // Отправляем телеметрию для родителей
        syncParentData({
            word: targetWordKz,
            recognized: analysis.recognized_text,
            score: analysis.accuracy_score
        });

    } catch (error) {
        console.error("Ошибка отправки:", error);
        showToast('Не удалось связаться с сервером: ' + error.message);
    } finally {
        isAnalyzing = false;
        renderApp();
    }
}

async function checkServerStatus() {
    const dotIndicator = $('#server-dot');
    const textIndicator = $('#server-status-text');
    if (!dotIndicator || !textIndicator) return;

    try {
        const response = await fetch(getApiEndpoint() + '/health');
        if (!response.ok) throw new Error('Bad status');
        
        dotIndicator.style.background = 'var(--success)';
        textIndicator.textContent = 'Сервер подключён и работает';
    } catch (error) {
        dotIndicator.style.background = '#e5484d';
        textIndicator.textContent = 'Сервер недоступен — проверь адрес';
    }
}

// ==========================================
// Родительский Режим и Синхронизация
// ==========================================

async function registerFamilyCode() {
    // Если код уже есть или пин не был задан (временно хранится при реге)
    if (appState.familyCode || !appState.pin) return;
    
    try {
        const formData = new FormData();
        formData.append('child', appState.name);
        formData.append('pin', appState.pin);
        
        const response = await fetch(getApiEndpoint() + '/api/family', {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (data.code) {
            appState.familyCode = data.code;
            delete appState.pin; // Удаляем пин из локального хранилища ради безопасности
            saveState();
            showToast('Код семьи успешно создан: ' + data.code);
        }
    } catch (error) {
        console.warn("Не удалось создать код семьи:", error);
    }
}

async function syncParentData(attemptData) {
    await registerFamilyCode();
    if (!appState.familyCode) return;
    
    const payload = {
        code: appState.familyCode,
        progress: {
            name: appState.name,
            level: appState.level,
            xp: appState.xp,
            streak: appState.streak,
            coins: appState.coins,
            pet: appState.petName,
            species: appState.species,
            stage: PET_STAGES_NAMES[getEvolutionStage(appState.level)]
        },
        attempt: attemptData
    };

    try {
        await fetch(getApiEndpoint() + '/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch (error) {
        console.warn("Ошибка синхронизации родительских данных:", error);
    }
}

async function fetchParentDashboard() {
    try {
        const response = await fetch(getApiEndpoint() + '/api/parent/' + parentCredentials.code, {
            headers: { 'X-Pin': parentCredentials.pin }
        });
        
        if (response.status === 429) {
            return showToast('Слишком много попыток ввода. Подождите 5 минут.');
        }
        if (!response.ok) {
            return showToast('Неверный код семьи или PIN-код');
        }
        
        parentData = await response.json();
        parentViewMode = 'dashboard';
        renderApp();
        
    } catch (error) {
        showToast('Нет связи с сервером');
    }
}

function renderParentUI() {
    if (parentViewMode === 'login') {
        $('#app').innerHTML = `
            <div class="card" style="margin-top: 30px;">
                <h2>👨‍👩‍👧 Кабинет родителя</h2>
                <p class="text-muted">Код семьи можно найти в профиле ребёнка (вкладка «Профиль»).</p>
                
                <input type="text" id="parent-code" maxlength="6" placeholder="Код семьи" 
                       style="text-transform: uppercase; margin: 12px 0;">
                <input type="text" id="parent-pin" inputmode="numeric" maxlength="4" placeholder="PIN-код">
                
                <button class="btn" id="btn-parent-submit">Войти в панель</button>
                <button class="btn alt" onclick="parentViewMode=null; renderApp();">← Назад к приложению</button>
            </div>
        `;
        
        $('#btn-parent-submit').onclick = () => {
            const codeInput = $('#parent-code').value.trim().toUpperCase();
            const pinInput = $('#parent-pin').value.trim();
            
            if (!codeInput || !pinInput) return showToast('Введите код и PIN');
            
            parentCredentials = { code: codeInput, pin: pinInput };
            fetchParentDashboard();
        };
        return;
    }

    // Дашборд родителя
    const data = parentData;
    const progress = data.progress;
    
    // Находим максимальное кол-во занятий для масштабирования графика
    const maxActivity = Math.max(1, ...data.days.map(d => d.n));
    
    const formatDate = (isoString) => {
        return new Date(isoString).toLocaleString('ru-RU', {
            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
        });
    };

    const graphHtml = data.days.map(dayData => {
        const barHeight = Math.round((dayData.n / maxActivity) * 70);
        const dateDisplay = `${dayData.d.slice(8)}.${dayData.d.slice(5,7)}`; // DD.MM
        return `
            <div style="flex: 1; text-align: center;">
                <div style="height: ${barHeight}px; min-height: 3px; background: var(--primary); border-radius: 6px; margin-bottom: 4px;"></div>
                <b style="font-size: 12px;">${dayData.n}</b><br>
                <span class="text-muted" style="font-size: 11px;">${dateDisplay}</span>
            </div>
        `;
    }).join('');

    const hardWordsHtml = data.hard.map(wordInfo => `
        <div class="list-item">
            <b>${escapeHTML(wordInfo.word)}</b>
            <span class="text-muted">${wordInfo.acc}% точность · ${wordInfo.n} попыт.</span>
        </div>
    `).join('') || '<p class="text-muted">Пока всё отлично, сложных слов нет 🎉</p>';

    const recentAttemptsHtml = data.recent.map(attempt => {
        const isSuccess = attempt.score >= 100;
        return `
            <div class="list-item">
                <span class="emoji">${isSuccess ? '✅' : '🔁'}</span>
                <div class="info">
                    <b>${escapeHTML(attempt.word)}</b>
                    <div class="text-muted">
                        услышали: «${escapeHTML(attempt.recognized) || '—'}» · ${formatDate(attempt.ts)}
                    </div>
                </div>
            </div>
        `;
    }).join('') || '<p class="text-muted">Пока нет данных о попытках</p>';

    $('#app').innerHTML = `
        <div class="top-bar">
            <b style="font-size: 18px;">👨‍👩‍👧 ${escapeHTML(data.child)}</b>
            <button class="btn alt sm" onclick="parentViewMode=null; parentData=null; parentCredentials=null; renderApp();">Выйти</button>
        </div>
        
        <div class="card">
            <div class="grid-2">
                <div class="chip text-center">⭐ Ур. ${progress.level || 1}</div>
                <div class="chip text-center">🔥 Серия ${progress.streak || 0} дн.</div>
                <div class="chip text-center">🎯 Точность ${data.stats.acc}%</div>
                <div class="chip text-center">🎤 Попыток ${data.stats.total}</div>
            </div>
            <p class="text-muted" style="margin-top: 12px; font-size: 14px;">
                Питомец: ${escapeHTML(progress.pet || '—')} (${escapeHTML(progress.stage || '—')})<br>
                Последняя активность: ${data.last ? formatDate(data.last) : 'ещё не занимался'}
            </p>
        </div>
        
        <div class="card">
            <h3>📅 Занятия за 7 дней</h3>
            <div style="display: flex; gap: 6px; align-items: flex-end; margin-top: 12px;">
                ${graphHtml}
            </div>
        </div>
        
        <div class="card">
            <h3>🧩 Слова требующие внимания</h3>
            ${hardWordsHtml}
        </div>
        
        <div class="card">
            <h3>🕒 Последние попытки</h3>
            ${recentAttemptsHtml}
        </div>
        
        <button class="btn" style="margin-bottom: 20px;" onclick="fetchParentDashboard()">🔄 Обновить данные</button>
    `;
}

// ==========================================
// Главный Рендер и Инициализация
// ==========================================

function renderApp() {
    // Если активен родительский режим
    if (parentViewMode) {
        return renderParentUI();
    }
    
    // Если профиль не создан
    if (!appState) {
        return viewOnboarding();
    }

    // Применяем логику падения статов и сохраняем перед рендером
    applyDecay();
    saveState();

    // Рендерим нужный экран
    const viewRenderers = {
        'home': viewHome,
        'learn': viewLearn,
        'shop': viewShop,
        'profile': viewProfile
    };
    
    $('#app').innerHTML = viewRenderers[currentTab]();

    // Отрисовка нижней навигации
    let navElement = $('nav');
    if (!navElement) {
        navElement = document.createElement('nav');
        document.body.appendChild(navElement);
    }

    const navItems = [
        { id: 'home', icon: '🏠', label: 'Дом' },
        { id: 'learn', icon: '🎤', label: 'Учёба' },
        { id: 'shop', icon: '🛍️', label: 'Магазин' },
        { id: 'profile', icon: '👤', label: 'Профиль' }
    ];

    const navHtml = navItems.map(item => {
        const activeClass = currentTab === item.id ? 'active' : '';
        return `
            <button class="${activeClass}" onclick="navigate('${item.id}')">
                <b>${item.icon}</b>${item.label}
            </button>
        `;
    }).join('');

    navElement.innerHTML = `<div>${navHtml}</div>`;
    navElement.style.display = 'flex';

    // При переходе в профиль пингуем сервер
    if (currentTab === 'profile') {
        checkServerStatus();
    }
}

// Перехват оригинального рендера, чтобы скрывать навигацию на экране онбординга/родителя
const originalRender = renderApp;
renderApp = function() {
    originalRender();
    const navElement = document.querySelector('nav');
    if (navElement) {
        if (!appState || parentViewMode) {
            navElement.style.display = 'none';
        } else {
            navElement.style.display = 'flex';
        }
    }
};

// Запуск приложения
renderApp();
if (!appState) {
    document.querySelector('nav')?.remove();
}