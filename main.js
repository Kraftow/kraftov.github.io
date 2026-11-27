(function () {
  const S = window.SITE || {};
  const TG = 'https://t.me/' + (S.telegram || '');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  let lang = 'ru';
  try { lang = localStorage.getItem('lang') || 'ru'; } catch (e) {}
  if (!window.UA_DICT) lang = 'ru';
  const L = (o, k) => (lang === 'ua' && o[k + 'Ua']) ? o[k + 'Ua'] : o[k];
  const T = (ru, ua) => lang === 'ua' ? ua : ru;
  const money = n => n.toLocaleString('ru-RU') + ' ' + (S.currency || '$');

  /* ---------- общие вещи ---------- */
  $$('[data-tg]').forEach(a => { a.href = TG; a.target = '_blank'; a.rel = 'noopener'; });
  $$('[data-tg-handle]').forEach(el => el.textContent = '@' + S.telegram);
  $$('.year').forEach(el => el.textContent = new Date().getFullYear());

  const burger = $('.burger'), links = $('.nav-links');
  if (burger) burger.addEventListener('click', () => links.classList.toggle('open'));
  $$('.nav-links a').forEach(a => a.addEventListener('click', () => links.classList.remove('open')));

  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('show'); io.unobserve(e.target); }
  }), { threshold: .12 });
  const observe = () => $$('.reveal:not(.show)').forEach(el => io.observe(el));

  /* ---------- аналитика ---------- */
  const A = S.analytics || {};
  if (A.gaId) {
    const s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + A.gaId;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date()); gtag('config', A.gaId);
  }
  if (A.ymId) {
    (function (m, e, t, r, i, k, a) { m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments) }; m[i].l = 1 * new Date(); k = e.createElement(t), a = e.getElementsByTagName(t)[0], k.async = 1, k.src = r, a.parentNode.insertBefore(k, a) })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js', 'ym');
    ym(A.ymId, 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true });
  }

  /* ---------- перевод RU / UA ---------- */
  const i18nEls = $$('[data-i18n]');
  i18nEls.forEach(el => el.dataset.ru = el.innerHTML);
  function applyLang() {
    document.documentElement.lang = lang === 'ua' ? 'uk' : 'ru';
    i18nEls.forEach(el => {
      const v = lang === 'ua' ? (window.UA_DICT || {})[el.dataset.i18n] : el.dataset.ru;
      if (v) el.innerHTML = v;
    });
    $$('[data-ph-ru]').forEach(el => el.placeholder = lang === 'ua' ? el.dataset.phUa : el.dataset.phRu);
    $$('.lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
    renderAll();
  }
  $$('.lang button').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    try { localStorage.setItem('lang', lang); } catch (e) {}
    applyLang();
  }));

  /* ---------- тарифы ---------- */
  let planTab = 'sites';
  function renderPlans() {
    const box = $('#plans'); if (!box) return;
    box.innerHTML = (S.plans[planTab] || []).map(p => `
      <div class="card plan reveal show ${p.hot ? 'hot' : ''}" data-hot="${T('Популярный', 'Популярний')}">
        <h3>${L(p, 'name')}</h3>
        <div class="price">${T('от', 'від')} ${money(p.price)}</div>
        <div class="term">${T('Срок', 'Термін')}: ${L(p, 'days')}</div>
        <ul class="checks">${L(p, 'items').map(i => `<li>${i}</li>`).join('')}</ul>
        <a href="#contact" class="btn ${p.hot ? '' : 'btn-ghost'} btn-block" data-plan="${L(p, 'name')}">${T('Заказать', 'Замовити')}</a>
      </div>`).join('');
    $$('[data-plan]', box).forEach(b => b.addEventListener('click', () => {
      const sel = $('#f-service'); if (sel) sel.value = planTab === 'sites' ? 'site' : 'bot';
      const msg = $('#f-msg'); if (msg && !msg.value) msg.value = T('Интересует тариф: ', 'Цікавить тариф: ') + b.dataset.plan;
    }));
  }
  $$('.tab[data-tab]').forEach(t => t.addEventListener('click', () => {
    planTab = t.dataset.tab;
    $$('.tab[data-tab]').forEach(x => x.classList.toggle('on', x === t));
    renderPlans();
  }));

  /* ---------- калькулятор ---------- */
  const calcState = { type: 'landing', opts: new Set(), urgent: false };
  function renderCalc() {
    const tBox = $('#calc-types'), oBox = $('#calc-opts'); if (!tBox) return;
    const C = S.calc;
    tBox.innerHTML = C.types.map(t => `
      <label class="opt"><input type="radio" name="ctype" value="${t.id}" ${calcState.type === t.id ? 'checked' : ''}>
      ${L(t, 'name')}<small>${T('от', 'від')} ${money(t.price)}</small></label>`).join('');
    oBox.innerHTML = C.options.map(o => `
      <label class="opt"><input type="checkbox" value="${o.id}" ${calcState.opts.has(o.id) ? 'checked' : ''}>
      ${L(o, 'name')}<small>+${money(o.price)}</small></label>`).join('');
    $$('input', tBox).forEach(i => i.addEventListener('change', () => { calcState.type = i.value; calcResult(); }));
    $$('input', oBox).forEach(i => i.addEventListener('change', () => {
      i.checked ? calcState.opts.add(i.value) : calcState.opts.delete(i.value); calcResult();
    }));
    const u = $('#calc-urgent');
    u.checked = calcState.urgent;
    u.onchange = () => { calcState.urgent = u.checked; calcResult(); };
    calcResult();
  }
  function calcData() {
    const C = S.calc, t = C.types.find(x => x.id === calcState.type);
    let price = t.price, days = t.days;
    const names = [];
    C.options.forEach(o => { if (calcState.opts.has(o.id)) { price += o.price; days += o.days; names.push(L(o, 'name')); } });
    if (calcState.urgent) { price = Math.round(price * C.urgentMultiplier); days = Math.max(1, Math.ceil(days * .6)); }
    return { t, price, days, names };
  }
  function calcResult() {
    const d = calcData();
    $('#calc-price').textContent = '≈ ' + money(d.price);
    $('#calc-days').textContent = T('Срок: около ', 'Термін: близько ') + d.days + T(' дн.', ' дн.');
  }
  const calcSend = $('#calc-send');
  if (calcSend) calcSend.addEventListener('click', () => {
    const d = calcData();
    $('#f-service').value = ['bot', 'botshop'].includes(d.t.id) ? 'bot' : 'site';
    $('#f-msg').value = T('Расчёт с сайта: ', 'Розрахунок з сайту: ') + L(d.t, 'name') +
      (d.names.length ? ' + ' + d.names.join(', ') : '') +
      (calcState.urgent ? T(', срочно', ', терміново') : '') +
      T('. Примерно ', '. Приблизно ') + money(d.price) + ', ' + d.days + T(' дн.', ' дн.');
  });

  /* ---------- отзывы ---------- */
  function renderReviews() {
    const sec = $('#reviews'), box = $('#reviews-list'); if (!sec) return;
    const R = S.reviews || [];
    if (!R.length) { sec.classList.add('hidden'); return; }
    sec.classList.remove('hidden');
    box.innerHTML = R.map(r => `
      <div class="card review reveal show">
        <q>${r.text}</q>
        <div class="who"><div class="avatar">${(r.name || '?')[0]}</div>
          <div><b>${r.link ? `<a href="${r.link}" target="_blank" rel="noopener">${r.name}</a>` : r.name}</b><small>${r.role || ''}</small></div>
        </div>
      </div>`).join('');
  }

  /* ---------- портфолио ---------- */
  let pfFilter = 'all';
  function workCard(p, i) {
    const tag = p.type === 'bot' ? T('Telegram-бот', 'Telegram-бот') : T('Сайт', 'Сайт');
    return `<div class="card work reveal show" data-i="${i}">
      <div class="cover" style="background:linear-gradient(135deg,rgba(42,171,238,.25),rgba(124,92,255,.25))">
        ${p.image ? `<img src="${p.image}" alt="${p.title}" loading="lazy">` : p.emoji || '✨'}
        <span class="tag">${tag}</span>${p.sample ? `<span class="sample">${T('Пример', 'Приклад')}</span>` : ''}
      </div>
      <div class="body"><h3>${p.title}</h3><p>${p.short}</p></div></div>`;
  }
  function renderPortfolio() {
    const P = S.portfolio || [];
    const home = $('#works-home');
    if (home) home.innerHTML = P.slice(0, 3).map(workCard).join('');
    const page = $('#works');
    if (page) page.innerHTML = P.map((p, i) => (pfFilter === 'all' || p.type === pfFilter) ? workCard(p, i) : '').join('');
    $$('.work').forEach(c => c.addEventListener('click', () => openWork(P[c.dataset.i])));
  }
  $$('.tab[data-filter]').forEach(t => t.addEventListener('click', () => {
    pfFilter = t.dataset.filter;
    $$('.tab[data-filter]').forEach(x => x.classList.toggle('on', x === t));
    renderPortfolio();
  }));
  const modal = $('#modal');
  function openWork(p) {
    if (!modal) return;
    $('#modal-content').innerHTML = `
      <h3>${p.title}</h3>
      ${p.sample ? `<p><i>${T('Это пример проекта — замените его своим.', 'Це приклад проєкту — замініть його своїм.')}</i></p>` : ''}
      <h4>${T('Задача', 'Задача')}</h4><p>${p.task}</p>
      <h4>${T('Решение', 'Рішення')}</h4><p>${p.solution}</p>
      <h4>${T('Результат', 'Результат')}</h4><p>${p.result}</p>
      <div class="chips">${(p.stack || []).map(s => `<span>${s}</span>`).join('')}</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:24px">
        ${p.link ? `<a class="btn btn-ghost btn-sm" href="${p.link}" target="_blank" rel="noopener">${T('Открыть проект', 'Відкрити проєкт')}</a>` : ''}
        <a class="btn btn-sm" href="${TG}" target="_blank" rel="noopener">${T('Хочу так же', 'Хочу так само')}</a>
      </div>`;
    modal.classList.add('open');
  }
  if (modal) {
    modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('.modal-close')) modal.classList.remove('open'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') modal.classList.remove('open'); });
  }

  /* ---------- демо-бот ---------- */
  const demoBtn = $('#demo-btn');
  if (demoBtn) demoBtn.href = S.demoBot ? 'https://t.me/' + S.demoBot : TG;
  const chat = $('#chat');
  if (chat) {
    const cio = new IntersectionObserver(es => {
      if (es[0].isIntersecting) {
        $$('.msg', chat).forEach((m, i) => setTimeout(() => m.classList.add('show'), 500 * i));
        cio.disconnect();
      }
    }, { threshold: .4 });
    cio.observe(chat);
  }

  /* ---------- форма заявки ---------- */
  const form = $('#lead-form');
  if (form) form.addEventListener('submit', async e => {
    e.preventDefault();
    const st = $('#form-status');
    const data = Object.fromEntries(new FormData(form));
    if (data.website) return; // honeypot
    if (!data.name || !data.contact) {
      st.className = 'form-status err'; st.textContent = T('Укажите имя и контакт', 'Вкажіть ім’я та контакт'); return;
    }
    const svc = form.querySelector('#f-service');
    const text = T('Заявка с сайта', 'Заявка з сайту') + '\n' +
      T('Имя: ', 'Ім’я: ') + data.name + '\n' + T('Контакт: ', 'Контакт: ') + data.contact + '\n' +
      T('Услуга: ', 'Послуга: ') + svc.options[svc.selectedIndex].text + '\n' +
      T('Сообщение: ', 'Повідомлення: ') + (data.message || '—');

    if (S.formEndpoint) {
      st.className = 'form-status'; st.textContent = T('Отправляем…', 'Надсилаємо…');
      try {
        const r = await fetch(S.formEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
        if (!r.ok) throw 0;
        st.className = 'form-status ok'; st.textContent = T('Заявка отправлена! Скоро свяжусь с вами.', 'Заявку надіслано! Скоро зв’яжуся з вами.');
        form.reset();
      } catch (err) {
        st.className = 'form-status err'; st.innerHTML = T('Не удалось отправить. Напишите мне в ', 'Не вдалося надіслати. Напишіть мені в ') + `<a href="${TG}" target="_blank" style="color:var(--accent)">Telegram</a>`;
      }
    } else {
      try { await navigator.clipboard.writeText(text); } catch (err) {}
      st.className = 'form-status ok';
      st.textContent = T('Текст заявки скопирован — вставьте его в открывшийся чат Telegram.', 'Текст заявки скопійовано — вставте його у відкритий чат Telegram.');
      window.open(TG, '_blank');
    }
  });

  /* ---------- тексты: статус и подзаголовок ---------- */
  function renderTexts() {
    const badge = $('.hero .badge');
    if (badge && S.status && S.status.open === false) {
      badge.innerHTML = '<b style="color:#fbbf24">●</b> ' + T('Сейчас много заказов — запись в порядке очереди', 'Зараз багато замовлень — запис у порядку черги');
    }
    const lead = $('.hero .lead');
    if (lead && S.hero && S.hero.lead && $('[data-i18n="lead"]')) lead.textContent = L(S.hero, 'lead');
  }

  /* ---------- FAQ ---------- */
  function renderFaq() {
    const box = $('.faq'); if (!box || !Array.isArray(S.faq)) return;
    box.innerHTML = S.faq.map(f => `<details class="reveal show"><summary>${esc(L(f, 'q'))}</summary><p>${esc(L(f, 'a'))}</p></details>`).join('');
  }

  /* ---------- блог ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(src) {
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const lines = String(src || '').replace(/\r/g, '').split('\n');
    let html = '', para = [], list = [];
    const flushP = () => { if (para.length) { html += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; } };
    const flushL = () => { if (list.length) { html += '<ul>' + list.map(l => '<li>' + inline(l) + '</li>').join('') + '</ul>'; list = []; } };
    lines.forEach(raw => {
      const l = raw.trim();
      if (!l) { flushP(); return; }
      if (/^#{2,3}\s+/.test(l)) { flushP(); flushL(); html += '<h2>' + inline(l.replace(/^#{2,3}\s+/, '')) + '</h2>'; return; }
      if (/^[-•]\s+/.test(l)) { flushP(); list.push(l.replace(/^[-•]\s+/, '')); return; }
      flushL(); para.push(l);
    });
    flushP(); flushL();
    return html;
  }
  window.renderMarkdown = md;
  function renderBlog() {
    const list = $('#posts');
    if (list) list.innerHTML = (S.blog || []).map(p => `
      <a href="post.html?p=${encodeURIComponent(p.slug)}" class="card post-card reveal show">
        <div class="icon">${esc(p.emoji || '📝')}</div>
        <div class="meta">${esc(p.cat || '')}${p.minutes ? ' · ' + p.minutes + ' мин' : ''}</div>
        <h3>${esc(p.title)}</h3><p>${esc(p.desc || '')}</p><span class="more">Читать →</span>
      </a>`).join('') || '<p style="color:var(--muted)">Статей пока нет.</p>';
    const art = $('#post');
    if (art) {
      const slug = new URLSearchParams(location.search).get('p');
      const p = (S.blog || []).find(x => x.slug === slug);
      if (!p) { $('#post-title').textContent = 'Статья не найдена'; $('#post-body').innerHTML = '<p><a href="blog.html" style="color:var(--accent)">Перейти к списку статей</a></p>'; return; }
      document.title = p.title + ' | Kraftov';
      const setMeta = (sel, attr, val) => { const m = $(sel); if (m) m.setAttribute(attr, val); };
      setMeta('meta[name=description]', 'content', p.desc || '');
      setMeta('meta[property="og:title"]', 'content', p.title);
      setMeta('meta[property="og:description"]', 'content', p.desc || '');
      setMeta('link[rel=canonical]', 'href', (S.siteUrl || '').replace(/\/$/, '') + '/post.html?p=' + encodeURIComponent(p.slug));
      $('#post-meta').textContent = (p.cat || '') + (p.minutes ? ' · ' + p.minutes + ' минут чтения' : '');
      $('#post-title').textContent = p.title;
      $('#post-body').innerHTML = md(p.body);
    }
  }

  function renderAll() { renderTexts(); renderFaq(); renderPlans(); renderCalc(); renderReviews(); renderPortfolio(); renderBlog(); observe(); }
  applyLang();
})();
