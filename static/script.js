const SPECIES = {
  dragon: { n: 'Дракончик', e: '🐲' },
  cat: { n: 'Котёнок', e: '🐱' },
  fox: { n: 'Лисёнок', e: '🦊' }
};

const WORDS = {
  'Еда': [
    ['Алма', 'яблоко', '🍎'],
    ['Сүт', 'молоко', '🥛'],
    ['Нан', 'хлеб', '🍞'],
    ['Су', 'вода', '💧'],
    ['Балық', 'рыба', '🐟'],
    ['Қауын', 'дыня', '🍈']
  ],
  'Животные': [
    ['Мысық', 'кот', '🐱'],
    ['Ит', 'собака', '🐶'],
    ['Жылқы', 'лошадь', '🐴'],
    ['Қой', 'овца', '🐑'],
    ['Түйе', 'верблюд', '🐪'],
    ['Тауық', 'курица', '🐔']
  ],
  'Мир': [
    ['Күн', 'солнце', '☀️'],
    ['Ай', 'луна', '🌙'],
    ['Гүл', 'цветок', '🌸'],
    ['Кітап', 'книга', '📖'],
    ['Үй', 'дом', '🏠'],
    ['Жұлдыз', 'звезда', '⭐']
  ]
};

const SHOP = [
  { id: 'apple', n: 'Яблоко', e: '🍎', p: 5, t: 'food', v: 25 },
  { id: 'cake', n: 'Тортик', e: '🍰', p: 12, t: 'food', v: 60 },
  { id: 'ball', n: 'Мячик (игра)', e: '⚽', p: 8, t: 'play', v: 30 },
  { id: 'hat', n: 'Шляпа', e: '🎩', p: 40, t: 'acc', pos: 'top:-22px;left:30px' },
  { id: 'glasses', n: 'Очки', e: '🕶️', p: 60, t: 'acc', pos: 'top:34px;left:32px' },
  { id: 'crown', n: 'Корона', e: '👑', p: 120, t: 'acc', pos: 'top:-26px;left:30px' },
  { id: 'bow', n: 'Бантик', e: '🎀', p: 30, t: 'acc', pos: 'top:4px;right:-6px' }
];

const ACH = [
  ['first', '🎤', 'Первое слово', s => s.stats.tries >= 1],
  ['p10', '💯', '10 идеальных', s => s.stats.perfect >= 10],
  ['st3', '🔥', 'Серия 3 дня', s => s.streak >= 3],
  ['l5', '🌟', 'Уровень 5', s => s.level >= 5],
  ['l10', '🏆', 'Уровень 10', s => s.level >= 10],
  ['rich', '💰', '100 монет', s => s.coins >= 100]
];

const KEY = 'sb_state_v1';
let PM = null, PD = null, PC = null;
let S = JSON.parse(localStorage.getItem(KEY) || 'null'),
    tab = 'home',
    cat = 'Еда',
    cur = null,
    res = null,
    busy = false,
    mr = null,
    chunks = [],
    said = 'Привет! Давай поговорим!';

const $ = q => document.querySelector(q);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (d = 0) => {
  const x = new Date();
  x.setDate(x.getDate() - d);
  return x.toISOString().slice(0, 10);
};
const need = l => 50 + 30 * l;
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function toast(t) {
  const e = $('#toast');
  e.textContent = t;
  e.className = 's';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => e.className = '', 2400);
}

function fresh(name, sp) {
  return {
    name,
    sp,
    pet: sp === 'cat' ? 'Мурзик' : sp === 'fox' ? 'Рыжик' : 'Дракоша',
    level: 1,
    xp: 0,
    coins: 20,
    food: 70,
    joy: 70,
    streak: 0,
    lastDay: '',
    today: 0,
    todayDay: '',
    owned: [],
    worn: [],
    best: {},
    ach: [],
    api: '',
    last: Date.now(),
    stats: { tries: 0, perfect: 0 }
  };
}

function decay() {
  const h = (Date.now() - S.last) / 36e5;
  S.food = Math.max(0, Math.round(S.food - h * 5));
  S.joy = Math.max(0, Math.round(S.joy - h * 4));
  S.last = Date.now();
  if (S.todayDay !== day()) {
    S.todayDay = day();
    S.today = 0;
  }
}

const stage = l => l < 3 ? 0 : l < 6 ? 1 : l < 10 ? 2 : 3;
const STN = ['Яйцо', 'Малыш', 'Друг', 'Герой'];
const petE = () => ['🥚', '🐣', SPECIES[S.sp].e, SPECIES[S.sp].e][stage(S.level)];

function petHTML(c = '') {
  const acc = S.worn.map(id => {
    const i = SHOP.find(x => x.id === id);
    return `<span class="acc" style="${i.pos}">${i.e}</span>`;
  }).join('');
  return `<div class="stage"><div class="pet ${c}" id="pet">${petE()}${stage(S.level) > 0 ? acc : ''}${stage(S.level) === 3 ? '<span class="acc" style="top:-10px;right:-30px">✨</span>' : ''}</div></div>`;
}

function addXp(x, c) {
  S.xp += x;
  S.coins += c;
  let up = 0;
  while (S.xp >= need(S.level)) {
    S.xp -= need(S.level);
    S.level++;
    up++;
    S.coins += 15;
  }
  if (up) {
    const s = stage(S.level), o = stage(S.level - up);
    toast(s > o ? `🎉 ${S.pet} эволюционировал: ${STN[s]}!` : `⬆️ Уровень ${S.level}! +15 монет`);
    say('Ура! Я стал сильнее!');
  }
  ACH.forEach(a => {
    if (!S.ach.includes(a[0]) && a[3](S)) {
      S.ach.push(a[0]);
      setTimeout(() => toast(`${a[1]} Достижение: ${a[2]}`), up ? 2600 : 300);
    }
  });
}

function say(t) { said = t; }
function setApi() { return ((S && S.api) || '').replace(/\/$/, ''); }

/* ---------- views ---------- */
function onboard() {
  $('#app').innerHTML = `<div class="card" style="margin-top:30px"><h2>👋 Добро пожаловать в SpeechBuddy!</h2>
  <p class="mu">Говори слова — расти своего друга: он вылупится, подрастёт и станет героем.</p>
  <h3 style="margin-top:14px">Как тебя зовут?</h3><input type="text" id="nm" maxlength="20" placeholder="Имя">
  <h3 style="margin-top:14px">Выбери друга</h3><div class="sp" id="sp">${Object.entries(SPECIES).map(([k, v], i) => `<button data-k="${k}" class="${i ? '' : 'on'}"><span>${v.e}</span>${v.n}</button>`).join('')}</div>
  <h3 style="margin-top:14px">PIN для родителей (4 цифры)</h3><input type="text" id="pin" inputmode="numeric" maxlength="4" placeholder="••••">
  <button class="btn" id="go">Начать приключение</button><button class="btn alt" id="lg">🔑 У меня уже есть аккаунт</button><button class="btn alt" id="par">👨‍👩‍👧 Я родитель</button></div>`;
  let k = 'dragon';
  document.querySelectorAll('#sp button').forEach(b => b.onclick = () => {
    k = b.dataset.k;
    document.querySelectorAll('#sp button').forEach(x => x.classList.toggle('on', x === b));
  });
  $('#go').onclick = async () => {
    const n = $('#nm').value.trim(), pin = $('#pin').value.trim();
    if (!n) return toast('Введи своё имя');
    if (!/^\d{4}$/.test(pin)) return toast('PIN — ровно 4 цифры');
    S = fresh(n, k); S.pin = pin; await mkFamily(); save(); render();
  };
  $('#par').onclick = () => { PM = 'login'; render(); };
  $('#lg').onclick = () => { PM = 'clogin'; render(); };
}

function header() {
  return `<div class="top"><span class="chip">🔥 ${S.streak}</span><span class="chip">⭐ Ур. ${S.level}</span><span class="chip">🪙 ${S.coins}</span></div>`;
}

function bar(v, c) {
  return `<div class="bar"><i style="width:${Math.max(0, Math.min(100, v))}%;background:${c}"></i></div>`;
}

function home() {
  const p = Math.round(S.xp / need(S.level) * 100);
  return `${header()}<div class="card">${petHTML()}<div style="text-align:center"><h2 style="margin:0">${S.pet}</h2><p class="mu">${STN[stage(S.level)]} · ${SPECIES[S.sp].n}</p><div class="bubble">💬 ${said}</div></div>
  <div style="margin-top:14px"><div class="row mu"><span>Опыт</span><span style="text-align:right">${S.xp}/${need(S.level)}</span></div>${bar(p, 'var(--pr)')}</div>
  <div class="row" style="margin-top:10px"><div><span class="mu">🍎 Сытость</span>${bar(S.food, 'var(--ok)')}</div><div><span class="mu">😊 Радость</span>${bar(S.joy, 'var(--gold)')}</div></div></div>
  <div class="card"><h3>🎯 Задание дня</h3><p class="mu">Произнеси ${GOAL} слов (${Math.min(S.today, GOAL)}/${GOAL}) — награда 30 монет</p>${bar(Math.min(100, S.today / GOAL * 100), 'var(--wa)')}</div>
  <button class="btn" onclick="go('learn')">🎤 Заниматься</button>
  <button class="btn alt" onclick="go('shop')">🛍️ Покормить / порадовать</button>`;
}

function learn() {
  if (cur) return practice();
  return `${header()}<h2>Выбери слово</h2><div class="tabs">${Object.keys(WORDS).map(c => `<button class="${c === cat ? 'on' : ''}" onclick="cat='${c}';render()">${c}</button>`).join('')}</div>
  <div class="grid">${WORDS[cat].map((w, i) => `<div class="word" onclick="pick(${i})"><div class="e">${w[2]}</div><b>${w[0]}</b><span class="mu">${w[1]}</span><div>${'⭐'.repeat(Math.round((S.best[w[0]] || 0) / 50) >= 2 ? 3 : S.best[w[0]] ? 1 : 0) || '<span class="mu">—</span>'}</div></div>`).join('')}</div>`;
}

function practice() {
  const w = cur; let r = '';
  if (res) {
    const ok = res.accuracy_score >= 100;
    r = `<div class="card" style="margin-top:12px"><div class="stars">${ok ? '⭐⭐⭐' : '⭐'}</div>
    <p style="text-align:center;font-weight:700">${ok ? 'Отлично!' : 'Хорошая попытка!'} +${res.xp} XP · +${res.coins} 🪙</p>
    <p class="mu" style="text-align:center;margin-top:6px">Распознано: «${res.recognized_text || '—'}»</p><p class="mu" style="text-align:center">${res.feedback}</p>
    <div class="row"><button class="btn alt" onclick="res=null;render()">Ещё раз</button><button class="btn" onclick="nextW()">Дальше ➜</button></div></div>`;
  }
  return `<div class="top"><button class="btn alt sm" onclick="cur=null;res=null;render()">← Назад</button><span class="chip">🪙 ${S.coins}</span></div>
  <div class="card"><div class="big">${w[2]}</div><div class="kz">${w[0]}</div><p class="mu" style="text-align:center">${w[1]}</p>
  <button class="btn alt sm" style="margin:8px auto 0;display:block" onclick="listen()">🔊 Послушать</button>
  ${res ? '' : `<button class="mic ${mr ? 'rec' : ''}" id="mic" ${busy ? 'disabled' : ''} onclick="toggleRec()">${busy ? '⏳' : mr ? '⏹' : '🎤'}</button>
  <p class="mu" style="text-align:center">${busy ? 'Анализирую…' : mr ? 'Говори! Нажми ещё раз, чтобы закончить' : 'Нажми и произнеси слово'}</p>`}</div>${r}`;
}

function shop() {
  const eq = id => S.worn.includes(id);
  return `${header()}<div class="card" style="text-align:center">${petHTML()}<div class="row mu"><div>🍎 ${S.food}%</div><div>😊 ${S.joy}%</div></div></div>
  <div class="card"><h2>Магазин</h2>${SHOP.map(i => {
    let b;
    if (i.t === 'acc') {
      b = S.owned.includes(i.id) ? `<button class="btn sm ${eq(i.id) ? 'alt' : ''}" onclick="wear('${i.id}')">${eq(i.id) ? 'Снять' : 'Надеть'}</button>` : `<button class="btn sm" onclick="buy('${i.id}')">${i.p} 🪙</button>`;
    } else {
      b = `<button class="btn sm" onclick="buy('${i.id}')">${i.p} 🪙</button>`;
    }
    return `<div class="item"><span class="e">${i.e}</span><div><b>${i.n}</b><div class="mu">${i.t === 'food' ? `Сытость +${i.v}` : i.t === 'play' ? `Радость +${i.v}` : 'Украшение'}</div></div>${b}</div>`;
  }).join('')}</div>`;
}

function profile() {
  const xpAll = S.stats.tries;
  return `${header()}<div class="card" style="text-align:center"><div style="font-size:60px">🧒</div><h2 style="margin:0">${S.name}</h2><p class="mu">Друг: ${S.pet} (${STN[stage(S.level)]})</p></div>
  <div class="card"><h3>📊 Статистика</h3><div class="grid"><div class="chip">Попыток: ${xpAll}</div><div class="chip">Идеально: ${S.stats.perfect}</div><div class="chip">Слов изучено: ${Object.keys(S.best).length}</div><div class="chip">Серия: ${S.streak} дн.</div></div></div>
  <div class="card"><h3>🏅 Достижения</h3><div class="grid">${ACH.map(a => `<div class="item ach ${S.ach.includes(a[0]) ? 'on' : ''}" style="border:0"><span class="e">${a[1]}</span><div>${a[2]}</div></div>`).join('')}</div></div>
  <div class="card"><h3>⚙️ Настройки</h3><p style="margin-bottom:8px">👨‍👩‍👧 Код семьи для родителей: <b>${S.code || 'не создан (нет связи с сервером)'}</b></p><label class="mu">Имя друга</label><input type="text" id="pn" value="${S.pet}" maxlength="16" onchange="S.pet=this.value.trim()||S.pet;save();sync();toast('Сохранено')">
  <label class="mu" style="display:block;margin-top:10px">Адрес сервера (пусто = этот же сервер)</label><input type="text" id="api" value="${S.api}" placeholder="http://127.0.0.1:8000" onchange="S.api=this.value.trim();save();ping()">
  <p class="mu" style="margin-top:8px"><span class="dot" id="dot"></span><span id="st">Проверка сервера…</span></p>
  <button class="btn alt" onclick="logout()">🚪 Выйти из аккаунта</button></div>`;
}

/* ---------- parent ---------- */
async function mkFamily() {
  if (S.code || !S.pin) return;
  try {
    const fd = new FormData();
    fd.append('child', S.name);
    fd.append('pin', S.pin);
    const r = await fetch(setApi() + '/api/family', { method: 'POST', body: fd });
    const j = await r.json();
    if (j.code) {
      S.code = j.code;
      S.token = j.token;
      delete S.pin;
      save();
      toast('Код семьи: ' + j.code);
    }
  } catch (e) {}
}

async function sync(a) {
  await mkFamily();
  if (!S || !S.token) return;
  const { api, pin, token, ...st } = S;
  try {
    await fetch(setApi() + '/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': S.token },
      body: JSON.stringify({ progress: { ...st, stage: STN[stage(S.level)] }, attempt: a })
    });
  } catch (e) {}
}

let GOAL = 5, cfgAt = 0;
async function cfg() {
  if (!S || !S.token || Date.now() - cfgAt < 30000) return;
  cfgAt = Date.now();
  try {
    const r = await fetch(setApi() + '/api/config', { headers: { 'X-Token': S.token } });
    if (!r.ok) return;
    const j = await r.json();
    GOAL = j.goal;
    const K = '👪 От родителей';
    if (j.words.length) WORDS[K] = j.words.map(w => [w.word, w.translation || '—', w.emoji || '⭐']);
    else { delete WORDS[K]; if (cat === K) cat = 'Еда'; }
    if (!mr && !busy && !PM) render();
  } catch (e) {}
}

async function doLogin(code, pin) {
  try {
    const r = await fetch(setApi() + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, pin })
    });
    if (r.status === 429) return toast('Слишком много попыток. Подождите 5 минут.');
    if (!r.ok) return toast('Неверный код или PIN');
    const j = await r.json(), st = j.state || {};
    S = { ...fresh(st.name || j.child, st.sp || 'dragon'), ...st, code: j.code, token: j.token, api: '', last: Date.now() };
    PM = null; tab = 'home'; cur = null; res = null; cfgAt = 0;
    save(); render(); cfg(); toast('С возвращением, ' + S.name + '!');
  } catch (e) {
    toast('Нет связи с сервером');
  }
}

async function logout() {
  const ok = S.token
    ? `Выйти из аккаунта?\nПрогресс сохранён на сервере. Чтобы войти снова, нужны код семьи ${S.code} и PIN.`
    : '⚠️ Прогресс не сохранён на сервере (нет связи) и пропадёт при выходе. Выйти всё равно?';
  if (!confirm(ok)) return;
  if (S.token) {
    await sync();
    try { await fetch(setApi() + '/api/logout', { method: 'POST', headers: { 'X-Token': S.token } }); } catch (e) {}
  }
  localStorage.removeItem(KEY);
  S = null; PM = null; tab = 'home'; cur = null; res = null;
  said = 'Привет! Давай поговорим!'; GOAL = 5; cfgAt = 0;
  Object.keys(WORDS).forEach(k => { if (k.startsWith('👪')) delete WORDS[k]; });
  cat = 'Еда'; render();
}

async function padmin(path, method, body, after) {
  try {
    const r = await fetch(setApi() + '/api/parent/' + PC.code + (path ? '/' + path : ''), {
      method,
      headers: { 'X-Pin': PC.pin, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      return toast(j.detail || 'Ошибка ' + r.status);
    }
    after ? after() : parentLoad();
  } catch (e) {
    toast('Нет связи с сервером');
  }
}

function addWord() {
  const w = $('#nw').value.trim();
  if (!w) return toast('Введи слово');
  padmin('words', 'POST', { word: w, translation: $('#nt').value.trim(), emoji: $('#ne').value.trim() });
}

function chPin() {
  const n = prompt('Новый PIN (4 цифры)');
  if (n === null) return;
  if (!/^\d{4}$/.test(n)) return toast('PIN — ровно 4 цифры');
  padmin('pin', 'POST', { new_pin: n }, () => { PC.pin = n; toast('PIN изменён'); });
}

function delAcc() {
  if (!confirm('Удалить аккаунт ребёнка и всю историю на сервере? Это необратимо.')) return;
  padmin('', 'DELETE', null, () => { PM = null; PD = null; PC = null; toast('Аккаунт удалён'); render(); });
}

async function parentLoad() {
  try {
    const r = await fetch(setApi() + '/api/parent/' + PC.code, { headers: { 'X-Pin': PC.pin } });
    if (r.status === 429) return toast('Слишком много попыток. Подождите 5 минут.');
    if (!r.ok) return toast('Неверный код или PIN');
    PD = await r.json(); PM = 'dash'; render();
  } catch (e) {
    toast('Нет связи с сервером');
  }
}

function parentUI() {
  if (PM === 'clogin') {
    $('#app').innerHTML = `<div class="card" style="margin-top:30px"><h2>🔑 Вход в аккаунт</h2><p class="mu">Код семьи и PIN, которые вы получили при регистрации.</p>
    <input type="text" id="lc" maxlength="6" placeholder="Код семьи" style="text-transform:uppercase;margin:8px 0"><input type="text" id="lp" inputmode="numeric" maxlength="4" placeholder="PIN">
    <button class="btn" id="ll">Войти</button><button class="btn alt" onclick="PM=null;render()">← Назад</button></div>`;
    $('#ll').onclick = () => doLogin($('#lc').value.trim().toUpperCase(), $('#lp').value.trim());
    return;
  }
  if (PM === 'login') {
    $('#app').innerHTML = `<div class="card" style="margin-top:30px"><h2>👨‍👩‍👧 Кабинет родителя</h2><p class="mu">Код семьи виден в профиле ребёнка (вкладка «Профиль»).</p>
    <input type="text" id="pc" maxlength="6" placeholder="Код семьи" style="text-transform:uppercase;margin:8px 0"><input type="text" id="pp" inputmode="numeric" maxlength="4" placeholder="PIN">
    <button class="btn" id="pl">Войти</button><button class="btn alt" onclick="PM=null;render()">← Назад</button></div>`;
    $('#pl').onclick = () => { PC = { code: $('#pc').value.trim().toUpperCase(), pin: $('#pp').value.trim() }; parentLoad(); };
    return;
  }
  const d = PD, p = d.progress, mx = Math.max(1, ...d.days.map(x => x.n));
  const t = x => new Date(x).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  $('#app').innerHTML = `<div class="top"><b style="font-size:18px">👨‍👩‍👧 ${esc(d.child)}</b><button class="btn alt sm" onclick="PM=null;PD=null;PC=null;render()">Выйти</button></div>
  <div class="card"><div class="grid"><div class="chip">⭐ Уровень ${p.level || 1}</div><div class="chip">🔥 Серия ${p.streak || 0} дн.</div><div class="chip">🎯 Точность ${d.stats.acc}%</div><div class="chip">🎤 Попыток ${d.stats.total}</div></div>
  <p class="mu" style="margin-top:8px">Друг: ${esc(p.pet || '—')} (${esc(p.stage || '—')}) · Активность: ${d.last ? t(d.last) : 'ещё не занимался'}</p></div>
  <div class="card"><h3>📅 Занятия за 7 дней</h3><div style="display:flex;gap:6px;align-items:flex-end">${d.days.map(x => `<div style="flex:1;text-align:center"><div style="height:${Math.round(x.n / mx * 70)}px;min-height:3px;background:var(--pr);border-radius:6px"></div><b style="font-size:12px">${x.n}</b><br><span class="mu" style="font-size:11px">${x.d.slice(8)}.${x.d.slice(5, 7)}</span></div>`).join('')}</div></div>
  <div class="card"><h3>🧩 Слова для тренировки</h3>${d.hard.map(w => `<div class="item"><b>${esc(w.word)}</b><span class="mu">${w.acc}% · ${w.n} попыт.</span></div>`).join('') || '<p class="mu">Пока всё отлично 🎉</p>'}</div>
  <div class="card"><h3>🕒 Последние попытки</h3>${d.recent.map(a => `<div class="item"><span class="e">${a.score >= 100 ? '✅' : '🔁'}</span><div><b>${esc(a.word)}</b><div class="mu">услышали: «${esc(a.recognized) || '—'}» · ${t(a.ts)}</div></div></div>`).join('') || '<p class="mu">Нет данных</p>'}</div>
  <div class="card"><h3>🎯 Цель на день</h3><div class="tabs" style="margin:0">${[3, 5, 7, 10].map(g => `<button class="${d.goal === g ? 'on' : ''}" onclick="padmin('goal','POST',{goal:${g}})">${g} слов</button>`).join('')}</div></div>
  <div class="card"><h3>✍️ Свои слова для ребёнка</h3>${d.words.map(w => `<div class="item"><span class="e">${esc(w.emoji || '⭐')}</span><div><b>${esc(w.word)}</b><div class="mu">${esc(w.translation)}</div></div><button class="btn alt sm" onclick="padmin('words/${w.id}','DELETE')">✕</button></div>`).join('')}
  <input type="text" id="nw" maxlength="30" placeholder="Слово на казахском" style="margin:8px 0"><div class="row"><input type="text" id="nt" maxlength="30" placeholder="Перевод"><input type="text" id="ne" maxlength="4" placeholder="Эмодзи"></div><button class="btn" onclick="addWord()">Добавить слово</button></div>
  <button class="btn" onclick="parentLoad()">🔄 Обновить</button>
  <div class="card" style="margin-top:12px"><h3>🔐 Аккаунт</h3><button class="btn alt" onclick="chPin()">Сменить PIN</button><button class="btn alt" style="color:#e5484d" onclick="delAcc()">Удалить аккаунт и все данные</button></div>`;
}

/* ---------- actions ---------- */
function go(t) { cfg(); tab = t; cur = null; res = null; render(); }
function pick(i) { cur = WORDS[cat][i]; res = null; render(); }
function nextW() { const l = WORDS[cat], i = l.indexOf(cur); cur = l[(i + 1) % l.length]; res = null; render(); }
function listen() {
  if (!window.speechSynthesis) return toast('Озвучка не поддерживается');
  const u = new SpeechSynthesisUtterance(cur[0]);
  const v = speechSynthesis.getVoices();
  u.lang = v.some(x => x.lang.startsWith('kk')) ? 'kk-KZ' : 'ru-RU';
  u.rate = .7;
  speechSynthesis.speak(u);
}

function buy(id) {
  const i = SHOP.find(x => x.id === id);
  if (S.coins < i.p) return toast('Не хватает монет 🪙 — позанимайся!');
  if (i.t === 'food') {
    if (S.food >= 100) return toast('Друг уже сыт 😋');
    S.coins -= i.p; S.food = Math.min(100, S.food + i.v); say('Ням-ням! Вкусно!');
  } else if (i.t === 'play') {
    S.coins -= i.p; S.joy = Math.min(100, S.joy + i.v); say('Ура, играем!');
  } else {
    S.coins -= i.p; S.owned.push(id); S.worn.push(id); say('Как мне идёт!');
  }
  save(); sync(); render();
  const p = $('#pet'); if (p) p.classList.add('joy');
}

function wear(id) {
  S.worn = S.worn.includes(id) ? S.worn.filter(x => x !== id) : [...S.worn, id];
  save(); sync(); render();
}

async function toggleRec() {
  if (mr) { mr.stop(); return; }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    mr = new MediaRecorder(st);
    mr.ondataavailable = e => chunks.push(e.data);
    mr.onstop = () => {
      st.getTracks().forEach(t => t.stop());
      const type = mr.mimeType || 'audio/webm';
      mr = null;
      send(new Blob(chunks, { type }));
    };
    mr.start();
    render();
  } catch (e) {
    toast('Нет доступа к микрофону. Разреши его в браузере.');
  }
}

async function send(blob) {
  if (blob.size < 1500) { toast('Слишком тихо — попробуй ещё раз'); render(); return; }
  busy = true; render();
  const ext = blob.type.includes('mp4') ? '.mp4' : blob.type.includes('ogg') ? '.ogg' : '.webm';
  const fd = new FormData();
  fd.append('target_word', cur[0]);
  fd.append('file', blob, 'rec' + ext);
  try {
    const r = await fetch(setApi() + '/analyze-speech', { method: 'POST', body: fd });
    const j = await r.json();
    if (!j.success) throw new Error(j.error || 'Ошибка сервера');
    const a = j.analysis, ok = a.accuracy_score >= 100, xp = ok ? 30 : 10, co = ok ? 10 : 3;
    daily(); S.stats.tries++;
    if (ok) S.stats.perfect++;
    S.best[cur[0]] = Math.max(S.best[cur[0]] || 0, a.accuracy_score);
    S.today++;
    let bonus = false;
    if (S.today === GOAL) { S.coins += 30; bonus = true; }
    S.joy = Math.min(100, S.joy + 8);
    addXp(xp, co);
    say(ok ? 'Ты молодец! Так держать!' : 'Давай ещё разок, у тебя получится!');
    if (bonus) setTimeout(() => toast('🎯 Задание дня выполнено! +30 🪙'), 1500);
    res = { ...a, xp, coins: co };
    save(); sync({ word: cur[0], recognized: a.recognized_text, score: a.accuracy_score });
  } catch (e) {
    toast('Не удалось связаться с сервером: ' + e.message);
  }
  busy = false; render();
}

function daily() {
  if (S.lastDay === day()) return;
  S.streak = S.lastDay === day(1) ? S.streak + 1 : 1;
  S.lastDay = day();
}

async function ping() {
  const d = $('#dot'), s = $('#st');
  if (!d) return;
  try {
    const r = await fetch(setApi() + '/health');
    if (!r.ok) throw 0;
    d.style.background = 'var(--ok)';
    s.textContent = 'Сервер подключён';
  } catch (e) {
    d.style.background = '#e5484d';
    s.textContent = 'Сервер недоступен — проверь адрес';
  }
}

function render() {
  if (PM) return parentUI();
  if (!S) return onboard();
  decay(); save();
  const v = { home, learn, shop, profile }[tab]();
  $('#app').innerHTML = v;
  let n = $('nav');
  if (!n) {
    n = document.createElement('nav');
    document.body.appendChild(n);
  }
  n.innerHTML = '<div>' + [['home', '🏠', 'Дом'], ['learn', '🎤', 'Учёба'], ['shop', '🛍️', 'Магазин'], ['profile', '👤', 'Профиль']].map(t => `<button class="${tab === t[0] ? 'on' : ''}" onclick="go('${t[0]}')"><b>${t[1]}</b>${t[2]}</button>`).join('') + '</div>';
  n.style.display = 'flex';
  if (tab === 'profile') ping();
}

render();
cfg();
if (!S) document.querySelector('nav')?.remove();
const _r = render;
render = function() {
  _r();
  const n = document.querySelector('nav');
  if (n && (!S || PM)) n.style.display = 'none';
};