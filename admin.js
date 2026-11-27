/* =========================================================
   Админ-панель сайта. Сохраняет изменения прямо в репозиторий
   GitHub через GitHub API (нужен личный токен доступа).
   ========================================================= */
(function () {
  'use strict';
  const LS_KEY = 'kraftov_admin_v1';
  const $ = s => document.querySelector(s);
  const clone = o => JSON.parse(JSON.stringify(o));

  let data = clone(window.SITE || {});
  let saved = JSON.stringify(data);
  let tab = 'main';
  let gh = loadConn();
  let connected = false;

  /* ---------------- утилиты ---------------- */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function md(src) {
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    let html = '', para = [], list = [];
    const fp = () => { if (para.length) { html += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; } };
    const fl = () => { if (list.length) { html += '<ul>' + list.map(l => '<li>' + inline(l) + '</li>').join('') + '</ul>'; list = []; } };
    String(src || '').replace(/\r/g, '').split('\n').forEach(raw => {
      const l = raw.trim();
      if (!l) { fp(); return; }
      if (/^#{2,3}\s+/.test(l)) { fp(); fl(); html += '<h2>' + inline(l.replace(/^#{2,3}\s+/, '')) + '</h2>'; return; }
      if (/^[-•]\s+/.test(l)) { fp(); list.push(l.replace(/^[-•]\s+/, '')); return; }
      fl(); para.push(l);
    });
    fp(); fl();
    return html;
  }
  function slugify(s) {
    const map = { а:'a',б:'b',в:'v',г:'g',ґ:'g',д:'d',е:'e',ё:'e',є:'ie',ж:'zh',з:'z',и:'i',і:'i',ї:'i',й:'j',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'c',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
    return String(s || '').toLowerCase().split('').map(c => map[c] != null ? map[c] : c).join('')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || ('post-' + Date.now());
  }
  function ensure() {
    data.status = data.status || { open: true };
    data.analytics = data.analytics || { gaId: '', ymId: '' };
    data.hero = data.hero || {};
    data.plans = data.plans || {};
    data.plans.sites = data.plans.sites || [];
    data.plans.bots = data.plans.bots || [];
    data.calc = data.calc || {};
    data.calc.types = data.calc.types || [];
    data.calc.options = data.calc.options || [];
    if (data.calc.urgentMultiplier == null) data.calc.urgentMultiplier = 1.3;
    ['portfolio', 'reviews', 'faq', 'blog'].forEach(k => { data[k] = data[k] || []; });
    if (!data.siteUrl) data.siteUrl = 'https://example.com';
    if (!data.appliedUrl) data.appliedUrl = 'https://example.com';
  }
  ensure();
  saved = JSON.stringify(data);

  /* ---------------- статус и сохранение ---------------- */
  const msgEl = $('#msg'), saveBtn = $('#save');
  function setMsg(text, cls) { msgEl.textContent = text; msgEl.className = 'smsg' + (cls ? ' ' + cls : ''); }
  function isDirty() { return JSON.stringify(data) !== saved; }
  function dirty() {
    if (isDirty()) setMsg(connected ? 'Есть несохранённые изменения' : 'Есть изменения. Не подключено: «Сохранить» скачает config.js', 'dirty');
    else setMsg('Изменений нет');
  }
  window.addEventListener('beforeunload', e => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

  function serialize() {
    const order = ['telegram','demoBot','currency','status','siteUrl','appliedUrl','analytics','formEndpoint','hero','plans','calc','portfolio','reviews','faq','blog'];
    const out = {};
    order.forEach(k => { if (data[k] !== undefined) out[k] = data[k]; });
    Object.keys(data).forEach(k => { if (!(k in out)) out[k] = data[k]; });
    return '/* Настройки и содержимое сайта. Удобнее всего менять через admin.html */\nwindow.SITE = ' + JSON.stringify(out, null, 2) + ';\n';
  }
  function sitemap() {
    const base = (data.siteUrl || 'https://example.com').replace(/\/$/, '');
    const urls = ['/', '/portfolio.html', '/blog.html'].concat((data.blog || []).map(p => '/post.html?p=' + encodeURIComponent(p.slug)));
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map(u => '  <url><loc>' + base + u.replace(/&/g, '&amp;') + '</loc></url>').join('\n') + '\n</urlset>\n';
  }
  function validate() {
    const slugs = new Set();
    for (const p of data.blog) {
      if (!p.title) return 'У одной из статей нет заголовка';
      if (!p.slug) p.slug = slugify(p.title);
      if (slugs.has(p.slug)) return 'Две статьи с одинаковым адресом: ' + p.slug;
      slugs.add(p.slug);
    }
    if (!data.telegram) return 'Укажите ваш Telegram во вкладке «Основное»';
    return null;
  }

  saveBtn.addEventListener('click', async () => {
    const err = validate();
    if (err) { setMsg(err, 'err'); return; }
    data.telegram = String(data.telegram).replace(/^@/, '').trim();
    if (!connected) {
      download('config.js', serialize());
      saved = JSON.stringify(data);
      setMsg('config.js скачан. Загрузите его на GitHub с заменой старого', 'ok');
      return;
    }
    saveBtn.disabled = true;
    try {
      setMsg('Сохраняю настройки…');
      await ghPut('config.js', b64(serialize()), 'Админка: обновление содержимого сайта');
      setMsg('Обновляю карту сайта…');
      await ghPut('sitemap.xml', b64(sitemap()), 'Админка: sitemap.xml', true);
      saved = JSON.stringify(data);
      setMsg('Сохранено ✓ Сайт обновится через 1–2 минуты', 'ok');
    } catch (e) {
      setMsg('Ошибка сохранения: ' + e.message, 'err');
    } finally { saveBtn.disabled = false; }
  });

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/javascript;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------------- GitHub ---------------- */
  function loadConn() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch (e) {}
    if (!c.owner && /\.github\.io$/i.test(location.hostname)) {
      c.owner = location.hostname.split('.')[0];
      const seg = location.pathname.split('/').filter(Boolean)[0];
      c.repo = seg && !/\.html?$/i.test(seg) ? seg : location.hostname.toLowerCase();
    }
    return Object.assign({ owner: '', repo: '', branch: 'main', token: '', remember: true }, c);
  }
  function saveConn() {
    try {
      if (gh.remember) localStorage.setItem(LS_KEY, JSON.stringify(gh));
      else localStorage.removeItem(LS_KEY);
    } catch (e) {}
  }
  function b64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function unb64(s) {
    const bin = atob(String(s).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  async function api(method, path, body) {
    const url = 'https://api.github.com/repos/' + encodeURIComponent(gh.owner) + '/' + encodeURIComponent(gh.repo) + '/' + path;
    const r = await fetch(url, {
      method,
      headers: { Authorization: 'Bearer ' + gh.token.trim(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
    if (!r.ok) {
      let m = r.status + '';
      try { const j = await r.json(); m += ' ' + (j.message || ''); } catch (e) {}
      if (r.status === 401) m = 'неверный или просроченный токен';
      else if (r.status === 404) m = 'не найдено (проверьте ник, репозиторий и доступ токена)';
      else if (r.status === 403) m = 'нет прав (у токена должно быть Contents: Read and write)';
      else if (r.status === 409) m = 'конфликт версий, попробуйте ещё раз';
      const e = new Error(m); e.status = r.status; throw e;
    }
    return r.json();
  }
  const cpath = p => 'contents/' + p.split('/').map(encodeURIComponent).join('/');
  async function ghGet(path) {
    const j = await api('GET', cpath(path) + '?ref=' + encodeURIComponent(gh.branch));
    return { sha: j.sha, text: unb64(j.content || '') };
  }
  async function ghPut(path, contentB64, message, skipIfSame) {
    let sha, old;
    try { const j = await api('GET', cpath(path) + '?ref=' + encodeURIComponent(gh.branch)); sha = j.sha; old = (j.content || '').replace(/\s/g, ''); }
    catch (e) { if (e.status !== 404) throw e; }
    if (skipIfSame && old === contentB64) return null;
    return api('PUT', cpath(path), { message, content: contentB64, branch: gh.branch, sha });
  }
  async function connect(silent) {
    const st = document.getElementById('gh-status');
    if (!gh.owner || !gh.repo || !gh.token) { if (!silent && st) { st.textContent = 'Заполните ник, репозиторий и токен'; st.style.color = 'var(--err)'; } return; }
    if (st) { st.textContent = 'Подключаюсь…'; st.style.color = 'var(--muted)'; }
    try {
      const f = await ghGet('config.js');
      const w = {}; new Function('window', f.text + '\n;')(w);
      if (!w.SITE) throw new Error('config.js не содержит window.SITE');
      if (isDirty() && !silent && !confirm('Загрузить актуальные данные с GitHub? Несохранённые изменения пропадут.')) { /* оставить локальные */ }
      else { data = w.SITE; ensure(); saved = JSON.stringify(data); }
      connected = true; saveConn();
      updConn();
      if (st) { st.textContent = 'Подключено ✓ Данные загружены с GitHub'; st.style.color = 'var(--ok)'; }
      render(); dirty();
    } catch (e) {
      connected = false; updConn();
      if (st) { st.textContent = 'Не удалось подключиться: ' + e.message; st.style.color = 'var(--err)'; }
      else if (!silent) setMsg('Не удалось подключиться: ' + e.message, 'err');
    }
  }
  function updConn() {
    const c = $('#conn');
    c.classList.toggle('on', connected);
    c.querySelector('span').textContent = connected ? 'GitHub подключён' : 'Не подключено';
  }

  /* загрузка картинки: сжатие и отправка в img/ */
  function compress(file) {
    return new Promise((res, rej) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const max = 1600, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => rej(new Error('не удалось прочитать картинку'));
      img.src = url;
    });
  }

  /* ---------------- поля формы ---------------- */
  function field(obj, f, onChange) {
    const w = el('label', 'fld');
    const t = f.t || 'text';
    const changed = () => { dirty(); onChange && onChange(); };
    let inp;
    if (t === 'check') {
      w.className = 'fld chk';
      inp = el('input'); inp.type = 'checkbox'; inp.checked = !!obj[f.k];
      inp.onchange = () => { obj[f.k] = inp.checked; changed(); };
      w.append(inp, el('span', null, f.l));
      return w;
    }
    w.append(el('span', null, f.l));
    if (t === 'textarea' || t === 'lines' || t === 'md') {
      inp = el('textarea');
      if (t === 'md') inp.className = 'big';
      inp.value = t === 'lines' ? (obj[f.k] || []).join('\n') : (obj[f.k] || '');
      inp.oninput = () => { obj[f.k] = t === 'lines' ? inp.value.split('\n').map(s => s.trim()).filter(Boolean) : inp.value; changed(); };
    } else if (t === 'select') {
      inp = el('select');
      f.opts.forEach(([v, n]) => { const o = el('option', null, n); o.value = v; inp.append(o); });
      inp.value = obj[f.k] || f.opts[0][0];
      inp.onchange = () => { obj[f.k] = inp.value; changed(); };
    } else if (t === 'number') {
      inp = el('input'); inp.type = 'number'; inp.inputMode = 'decimal'; inp.step = f.step || '1';
      inp.value = obj[f.k] != null ? obj[f.k] : '';
      inp.oninput = () => { obj[f.k] = inp.value === '' ? 0 : Number(inp.value); changed(); };
    } else if (t === 'csv') {
      inp = el('input'); inp.type = 'text';
      inp.value = (obj[f.k] || []).join(', ');
      inp.oninput = () => { obj[f.k] = inp.value.split(',').map(s => s.trim()).filter(Boolean); changed(); };
    } else if (t === 'image') {
      return imageField(obj, f, changed);
    } else {
      inp = el('input'); inp.type = t === 'password' ? 'password' : 'text';
      if (f.ph) inp.placeholder = f.ph;
      inp.autocapitalize = 'off'; inp.autocomplete = 'off'; inp.spellcheck = t !== 'password' && !f.code;
      inp.value = obj[f.k] != null ? obj[f.k] : '';
      inp.oninput = () => { obj[f.k] = inp.value; changed(); };
    }
    w.append(inp);
    if (f.note) w.append(el('span', 'note', f.note));
    return w;
  }
  function imageField(obj, f, changed) {
    const w = el('div', 'fld');
    w.append(el('span', null, f.l));
    const prev = el('img', 'img-prev'); prev.alt = '';
    const showPrev = src => { if (src) { prev.src = src; prev.style.display = ''; } else prev.style.display = 'none'; };
    showPrev(obj[f.k]);
    prev.onerror = () => { prev.style.display = 'none'; };
    const row = el('div', 'img-row');
    const up = el('label', 'btn btn-ghost btn-sm file-btn', '📷 Загрузить фото');
    const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; up.append(fi);
    const rm = el('button', 'ib del', 'Убрать'); rm.type = 'button';
    const st = el('span', 'note');
    fi.onchange = async () => {
      const file = fi.files[0]; if (!file) return;
      if (!connected) { st.textContent = 'Сначала подключите GitHub во вкладке «Подключение»'; st.style.color = 'var(--err)'; return; }
      try {
        st.textContent = 'Сжимаю и загружаю…'; st.style.color = 'var(--muted)';
        const dataUrl = await compress(file);
        const name = 'img/' + Date.now() + '-' + slugify(file.name.replace(/\.[^.]+$/, '')).slice(0, 30) + '.jpg';
        await ghPut(name, dataUrl.split(',')[1], 'Админка: картинка ' + name);
        obj[f.k] = name; showPrev(dataUrl);
        st.textContent = 'Загружено ✓ Не забудьте нажать «Сохранить»'; st.style.color = 'var(--ok)';
        changed();
      } catch (e) { st.textContent = 'Ошибка: ' + e.message; st.style.color = 'var(--err)'; }
      fi.value = '';
    };
    rm.onclick = () => { obj[f.k] = ''; showPrev(''); changed(); };
    row.append(up, rm);
    w.append(prev, row, st);
    return w;
  }
  function fields(container, obj, list, onChange) {
    list.forEach(f => {
      if (Array.isArray(f)) { const r = el('div', 'row2'); f.forEach(x => r.append(field(obj, x, onChange))); container.append(r); }
      else container.append(field(obj, f, onChange));
    });
  }

  /* список карточек: добавить / удалить / переместить */
  function listEditor(arr, schema, opts) {
    const wrap = el('div');
    const draw = (openIdx) => {
      wrap.innerHTML = '';
      arr.forEach((item, i) => {
        const d = el('details', 'item');
        if (i === openIdx) d.open = true;
        const s = el('summary');
        const title = el('span', 't', opts.title(item, i) || '(без названия)');
        const n = el('span', 'n', '#' + (i + 1));
        const ctr = el('span', 'ctrls');
        const btn = (txt, cls, fn, label) => { const b = el('button', 'ib' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.setAttribute('aria-label', label); b.onclick = e => { e.preventDefault(); e.stopPropagation(); fn(); }; return b; };
        if (i > 0) ctr.append(btn('↑', '', () => { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); dirty(); draw(); }, 'Выше'));
        if (i < arr.length - 1) ctr.append(btn('↓', '', () => { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); dirty(); draw(); }, 'Ниже'));
        ctr.append(btn('✕', 'del', () => { if (confirm('Удалить «' + (opts.title(item, i) || 'элемент') + '»?')) { arr.splice(i, 1); dirty(); draw(); } }, 'Удалить'));
        s.append(title, n, ctr);
        const body = el('div', 'item-body');
        let built = false;
        const build = () => {
          if (built) return; built = true;
          fields(body, item, schema, () => { title.textContent = opts.title(item, i) || '(без названия)'; opts.onChange && opts.onChange(item, body); });
          opts.extra && opts.extra(item, body);
        };
        if (d.open) build();
        d.addEventListener('toggle', () => { if (d.open) build(); });
        d.append(s, body);
        wrap.append(d);
      });
      const add = el('button', 'add', '+ ' + opts.addLabel); add.type = 'button';
      add.onclick = () => { arr.push(opts.make()); dirty(); draw(arr.length - 1); };
      wrap.append(add);
    };
    draw();
    return wrap;
  }

  /* ---------------- вкладки ---------------- */
  const TABS = [
    ['main', 'Основное'], ['prices', 'Тарифы'], ['calc', 'Калькулятор'], ['portfolio', 'Портфолио'],
    ['reviews', 'Отзывы'], ['faq', 'FAQ'], ['blog', 'Блог'], ['texts', 'Тексты'], ['gh', 'Подключение']
  ];
  const tabsEl = $('#tabs'), view = $('#view');
  TABS.forEach(([id, name]) => {
    const b = el('button', null, name); b.dataset.id = id; b.type = 'button';
    b.onclick = () => { tab = id; render(); window.scrollTo(0, 0); };
    tabsEl.append(b);
  });
  const H = (t, hint) => { view.append(el('h2', null, t)); if (hint) view.append(el('p', 'hint', hint)); };
  const sub = t => view.append(el('h3', 'sub', t));
  const box = () => { const b = el('div', 'box'); view.append(b); return b; };

  const VIEWS = {
    main() {
      H('Основное', 'Контакты, статус и аналитика.');
      const b = box();
      fields(b, data, [
        { k: 'telegram', l: 'Ваш Telegram (без @)', ph: 'kraftov044', code: true },
        { k: 'demoBot', l: 'Демо-бот (без @)', ph: 'my_demo_bot', code: true, note: 'Кнопка «Попробовать бота». Если пусто, кнопка ведёт в ваш Telegram.' },
        { k: 'currency', l: 'Валюта', ph: '$', note: 'Например: $, ₴, €' }
      ]);
      sub('Статус');
      fields(box(), data.status, [{ k: 'open', l: 'Принимаю новые заказы (зелёный значок на главной)', t: 'check' }]);
      const n = el('p', 'hint', 'Если выключить, на главной будет оранжевый значок «Сейчас много заказов — запись в порядке очереди».'); view.append(n);
      sub('Аналитика');
      fields(box(), data.analytics, [
        { k: 'gaId', l: 'Google Analytics: идентификатор', ph: 'G-XXXXXXXXXX', code: true },
        { k: 'ymId', l: 'Яндекс Метрика: номер счётчика', code: true, note: 'Необязательно' }
      ]);
      sub('Форма заявки');
      fields(box(), data, [{ k: 'formEndpoint', l: 'Обработчик формы', ph: 'пусто или send.php', code: true, note: 'Оставьте пустым на GitHub Pages: заявка будет копироваться и открывать ваш Telegram. «send.php» — только на хостинге с PHP.' }]);
    },

    prices() {
      H('Тарифы', 'Пакеты услуг на главной странице. Каждый пункт «Что входит» пишите с новой строки.');
      const schema = [
        [{ k: 'name', l: 'Название' }, { k: 'nameUa', l: 'Название (укр.)' }],
        [{ k: 'price', l: 'Цена «от»', t: 'number' }, { k: 'hot', l: 'Популярный', t: 'check' }],
        [{ k: 'days', l: 'Срок', ph: '3–5 дней' }, { k: 'daysUa', l: 'Срок (укр.)', ph: '3–5 днів' }],
        { k: 'items', l: 'Что входит (каждый пункт с новой строки)', t: 'lines' },
        { k: 'itemsUa', l: 'Что входит (укр.)', t: 'lines' }
      ];
      const make = () => ({ name: 'Новый тариф', nameUa: '', price: 0, days: '', daysUa: '', items: [], itemsUa: [] });
      const title = p => p.name + (p.price ? ' — от ' + p.price + ' ' + (data.currency || '') : '');
      sub('Сайты');
      view.append(listEditor(data.plans.sites, schema, { title, make, addLabel: 'Добавить тариф' }));
      sub('Telegram-боты');
      view.append(listEditor(data.plans.bots, schema, { title, make, addLabel: 'Добавить тариф' }));
    },

    calc() {
      H('Калькулятор', 'Базовые варианты и дополнительные опции. Срок указывается в днях.');
      const schema = [
        [{ k: 'name', l: 'Название' }, { k: 'nameUa', l: 'Название (укр.)' }],
        [{ k: 'price', l: 'Цена', t: 'number' }, { k: 'days', l: 'Дней', t: 'number' }]
      ];
      const title = x => x.name + ' — ' + (x.price || 0) + ' ' + (data.currency || '');
      sub('1. Что делаем (выбирается один вариант)');
      view.append(listEditor(data.calc.types, schema, { title, make: () => ({ id: 't' + Date.now(), name: 'Новый вариант', nameUa: '', price: 0, days: 1 }), addLabel: 'Добавить вариант' }));
      sub('2. Дополнительные опции');
      view.append(listEditor(data.calc.options, schema, { title: x => x.name + ' — +' + (x.price || 0) + ' ' + (data.currency || ''), make: () => ({ id: 'o' + Date.now(), name: 'Новая опция', nameUa: '', price: 0, days: 0 }), addLabel: 'Добавить опцию' }));
      sub('3. Срочность');
      const b = box();
      const proxy = { pct: Math.round(((data.calc.urgentMultiplier || 1) - 1) * 100) };
      b.append(field(proxy, { k: 'pct', l: 'Наценка за срочность, %', t: 'number' }, () => { data.calc.urgentMultiplier = 1 + (Number(proxy.pct) || 0) / 100; }));
      b.append(el('span', 'note', 'Не забудьте поправить текст «Срочно (+30%)» во вкладке «Тексты», если меняете процент.'));
    },

    portfolio() {
      H('Портфолио', 'Первые 3 проекта показываются на главной, все — на странице «Портфолио». Порядок меняется стрелками.');
      if (data.portfolio.some(p => p.sample)) view.append(el('div', 'warn', 'Сейчас на сайте есть проекты-примеры (с меткой «Пример»). Замените их своими или удалите.'));
      const sp = el('div'); sp.style.height = '10px'; view.append(sp);
      view.append(listEditor(data.portfolio, [
        { k: 'title', l: 'Название проекта' },
        [{ k: 'type', l: 'Тип', t: 'select', opts: [['site', 'Сайт'], ['bot', 'Telegram-бот']] }, { k: 'emoji', l: 'Эмодзи (если нет фото)' }],
        { k: 'image', l: 'Скриншот / обложка', t: 'image' },
        { k: 'short', l: 'Короткое описание (на карточке)' },
        { k: 'task', l: 'Задача', t: 'textarea' },
        { k: 'solution', l: 'Решение', t: 'textarea' },
        { k: 'result', l: 'Результат', t: 'textarea' },
        { k: 'stack', l: 'Технологии (через запятую)', t: 'csv' },
        { k: 'link', l: 'Ссылка на проект (необязательно)', ph: 'https://…', code: true },
        { k: 'sample', l: 'Это пример (показывать метку «Пример»)', t: 'check' }
      ], {
        title: p => (p.emoji ? p.emoji + ' ' : '') + p.title + (p.sample ? ' · пример' : ''),
        make: () => ({ title: 'Новый проект', type: 'site', emoji: '✨', image: '', short: '', task: '', solution: '', result: '', stack: [], link: '' }),
        addLabel: 'Добавить проект'
      }));
    },

    reviews() {
      H('Отзывы', 'Раздел появляется на главной, когда есть хотя бы один отзыв. Добавляйте только настоящие отзывы. Ссылка на клиента повышает доверие.');
      view.append(listEditor(data.reviews, [
        [{ k: 'name', l: 'Имя клиента' }, { k: 'role', l: 'Кто он / какой проект' }],
        { k: 'text', l: 'Текст отзыва', t: 'textarea' },
        { k: 'link', l: 'Ссылка (Telegram, сайт клиента)', ph: 'https://t.me/…', code: true }
      ], { title: r => r.name + (r.role ? ' — ' + r.role : ''), make: () => ({ name: '', role: '', text: '', link: '' }), addLabel: 'Добавить отзыв' }));
    },

    faq() {
      H('Частые вопросы', 'Вопросы и ответы на главной странице.');
      view.append(listEditor(data.faq, [
        { k: 'q', l: 'Вопрос' }, { k: 'a', l: 'Ответ', t: 'textarea' },
        { k: 'qUa', l: 'Вопрос (укр.)' }, { k: 'aUa', l: 'Ответ (укр.)', t: 'textarea' }
      ], { title: f => f.q, make: () => ({ q: 'Новый вопрос', a: '', qUa: '', aUa: '' }), addLabel: 'Добавить вопрос' }));
    },

    blog() {
      H('Блог', 'Статьи помогают находить вас в поиске. Новая статья сразу появится на странице «Блог».');
      const help = el('div', 'box');
      help.innerHTML = '<b>Как оформлять текст</b><span class="note" style="font-size:13px;line-height:1.6">Пустая строка — новый абзац<br><code>## Заголовок</code> — подзаголовок<br><code>- пункт</code> — пункт списка<br><code>**текст**</code> — <b>жирный</b></span>';
      view.append(help);
      view.append(listEditor(data.blog, [
        { k: 'title', l: 'Заголовок статьи' },
        [{ k: 'emoji', l: 'Эмодзи' }, { k: 'minutes', l: 'Минут чтения', t: 'number' }],
        [{ k: 'cat', l: 'Рубрика', ph: 'Сайты' }, { k: 'slug', l: 'Адрес (латиницей)', code: true, note: 'Заполнится сам из заголовка' }],
        { k: 'desc', l: 'Краткое описание (для списка и поиска)', t: 'textarea' },
        { k: 'body', l: 'Текст статьи', t: 'md' }
      ], {
        title: p => (p.emoji ? p.emoji + ' ' : '') + p.title,
        make: () => ({ title: 'Новая статья', slug: '', emoji: '📝', cat: 'Сайты', minutes: 3, desc: '', body: '' }),
        addLabel: 'Добавить статью',
        extra: (p, body) => {
          const pb = el('button', 'btn btn-ghost btn-sm', '👁 Предпросмотр'); pb.type = 'button';
          const pv = el('div', 'preview'); pv.style.display = 'none';
          pb.onclick = () => { pv.innerHTML = '<h2 style="margin-top:0">' + esc(p.title) + '</h2>' + md(p.body); pv.style.display = pv.style.display === 'none' ? '' : 'none'; };
          body.append(pb, pv);
          if (p.slug) { const a = el('a', 'note', 'Открыть статью на сайте ↗'); a.href = 'post.html?p=' + encodeURIComponent(p.slug); a.target = '_blank'; a.style.color = 'var(--accent)'; body.append(a); }
        }
      }));
    },

    texts() {
      H('Тексты', 'Подзаголовок на первом экране главной страницы.');
      fields(box(), data.hero, [
        { k: 'lead', l: 'Подзаголовок', t: 'textarea' },
        { k: 'leadUa', l: 'Подзаголовок (укр.)', t: 'textarea' }
      ]);
      view.append(el('p', 'hint', 'Остальные тексты главной (описание услуг, этапы работы) меняются редко. Если захотите их изменить, их можно поправить в index.html и i18n.js.'));
    },

    gh() {
      H('Подключение к GitHub', 'Нужно один раз: после этого кнопка «Сохранить» сама обновляет сайт.');
      const how = box();
      how.innerHTML = '<b>Как получить токен (2 минуты)</b>' +
        '<ol class="steps-ol">' +
        '<li>Откройте <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" style="color:var(--accent)">github.com/settings/personal-access-tokens/new</a></li>' +
        '<li><b>Token name</b>: любое, например «admin»</li>' +
        '<li><b>Expiration</b>: выберите самый долгий срок</li>' +
        '<li><b>Repository access</b> → <b>Only select repositories</b> → выберите репозиторий сайта</li>' +
        '<li><b>Permissions</b> → <b>Repository permissions</b> → <b>Contents</b> → <b>Read and write</b></li>' +
        '<li>Нажмите <b>Generate token</b>, скопируйте его и вставьте ниже</li>' +
        '</ol>' +
        '<span class="note">Токен хранится только в этом браузере на вашем телефоне. Никому его не показывайте. Если потеряете телефон, удалите токен на GitHub в Settings → Developer settings.</span>';
      const b = box();
      fields(b, gh, [
        [{ k: 'owner', l: 'Ваш ник на GitHub', code: true }, { k: 'repo', l: 'Репозиторий', code: true, ph: 'nik.github.io' }],
        { k: 'branch', l: 'Ветка', code: true, note: 'Обычно main' },
        { k: 'token', l: 'Токен', t: 'password', ph: 'github_pat_…' },
        { k: 'remember', l: 'Запомнить на этом устройстве', t: 'check' }
      ]);
      const row = el('div', 'img-row');
      const cb = el('button', 'btn btn-sm', connected ? 'Переподключить' : 'Подключить'); cb.type = 'button';
      cb.onclick = () => connect(false);
      const out = el('button', 'ib', 'Выйти'); out.type = 'button';
      out.onclick = () => { gh.token = ''; connected = false; try { localStorage.removeItem(LS_KEY); } catch (e) {} updConn(); render(); };
      row.append(cb, out);
      b.append(row);
      const st = el('div', 'note'); st.id = 'gh-status'; st.style.fontSize = '14px';
      if (connected) { st.textContent = 'Подключено ✓'; st.style.color = 'var(--ok)'; }
      b.append(st);

      sub('Адрес сайта (для поисковиков)');
      const s = box();
      fields(s, data, [{ k: 'siteUrl', l: 'Адрес вашего сайта', code: true, ph: 'https://nik.github.io' }]);
      if (/\.github\.io$/i.test(location.hostname) && data.siteUrl === 'https://example.com') {
        const sug = location.origin + location.pathname.replace(/\/[^/]*$/, '');
        const sb = el('button', 'ib', 'Подставить ' + sug); sb.type = 'button';
        sb.onclick = () => { data.siteUrl = sug; dirty(); render(); };
        s.append(sb);
      }
      const ab = el('button', 'btn btn-ghost btn-sm', 'Применить адрес ко всем страницам'); ab.type = 'button';
      const ast = el('span', 'note');
      ab.onclick = async () => {
        if (!connected) { ast.textContent = 'Сначала подключитесь'; ast.style.color = 'var(--err)'; return; }
        const nu = String(data.siteUrl || '').trim().replace(/\/$/, '');
        if (!/^https?:\/\/[^/]+/.test(nu)) { ast.textContent = 'Адрес должен начинаться с https://'; ast.style.color = 'var(--err)'; return; }
        ab.disabled = true; ast.style.color = 'var(--muted)';
        const old = (data.appliedUrl || 'https://example.com').replace(/\/$/, '');
        try {
          for (const f of ['index.html', 'portfolio.html', 'blog.html', 'post.html', 'robots.txt']) {
            ast.textContent = 'Обновляю ' + f + '…';
            let file; try { file = await ghGet(f); } catch (e) { if (e.status === 404) continue; throw e; }
            const txt = file.text.split(old).join(nu);
            if (txt !== file.text) await api('PUT', cpath(f), { message: 'Админка: адрес сайта в ' + f, content: b64(txt), branch: gh.branch, sha: file.sha });
          }
          data.siteUrl = nu; data.appliedUrl = nu;
          ast.textContent = 'Сохраняю настройки…';
          await ghPut('config.js', b64(serialize()), 'Админка: адрес сайта');
          await ghPut('sitemap.xml', b64(sitemap()), 'Админка: sitemap.xml', true);
          saved = JSON.stringify(data); dirty();
          ast.textContent = 'Готово ✓ Адрес обновлён во всех файлах'; ast.style.color = 'var(--ok)';
        } catch (e) { ast.textContent = 'Ошибка: ' + e.message; ast.style.color = 'var(--err)'; }
        ab.disabled = false;
      };
      s.append(ab, ast);

      sub('Резервная копия');
      const r = box();
      const dl = el('button', 'btn btn-ghost btn-sm', '⬇ Скачать config.js'); dl.type = 'button';
      dl.onclick = () => download('config.js', serialize());
      r.append(el('span', 'note', 'Копия всех настроек и содержимого. Пригодится, если что-то пойдёт не так.'), dl);
    }
  };

  function render() {
    [...tabsEl.children].forEach(b => b.classList.toggle('on', b.dataset.id === tab));
    view.innerHTML = '';
    VIEWS[tab]();
    const active = tabsEl.querySelector('.on');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  /* старт */
  if (!gh.token) tab = 'gh';
  render(); updConn(); dirty();
  if (gh.token) connect(true);
})();
