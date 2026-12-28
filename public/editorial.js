// 后台「AI 编辑部」：和 AI 对话，定编辑方针、改新闻
const FRONT_AI = 'https://huanews-ai.liujinping005.workers.dev/admin'; // 访客用的那个 AI 的后台

function proposalCard(a) {
  const names = { edit: '改内容', category: '换栏目', status: a.status === 'hidden' ? '隐藏' : '重新公开', pin: a.pinned ? '置顶' : '取消置顶' };
  const card = document.createElement('div');
  card.className = 'ab-card aiprop';
  card.innerHTML = `<div class="ab-head"><b>${tr(names[a.type])} #${a.id}</b></div><p class="meta">${esc(a.head)}</p>
    ${a.type === 'edit' ? `<div class="aidiff"><div><b>${tr('修改前')}</b><p>${esc(a.old.title)}</p><p>${esc(a.old.body)}</p></div><div><b>${tr('修改后')}</b><p>${esc(a.title)}</p><p>${esc(a.body)}</p></div></div>` : ''}
    ${a.type === 'category' ? `<p>${esc(a.old)} → ${esc(a.category)}</p>` : ''}
    <p><button type="button" class="primary">${tr('应用')}</button></p>`;
  const b = card.querySelector('button');
  b.addEventListener('click', guard(async () => {
    b.disabled = true; b.textContent = a.type === 'edit' ? tr('翻译并保存中…') : tr('保存中…');
    try {
      await api('/admin/assistant/apply', 'POST', a);
      b.textContent = tr('已应用');
      $('#aiundo').disabled = false;
    } catch (e) { b.disabled = false; b.textContent = tr('应用'); throw e; }
  }));
  return card;
}
async function mountEditorial() {
  const box = $('#editorialAdmin');
  let d;
  try { d = await api('/admin/editorial'); } catch (e) { box.textContent = e.message; return; }
  const bubble = (m) => `<div class="aichat-msg ${m.me ? 'me' : ''}">${esc(m.text)}</div>`;
  box.innerHTML = `<p class="note">${tr('在这里告诉 AI 你最近关注什么、不想看什么、你的立场。它会整理成下面的「编辑方针」，之后抓新闻和做周刊都照着选。AI 只调整选题和侧重，不会改动事实。')}<br>${tr('也可以让它改新闻：写上编号（比如 #12）或直接说是哪条。改动会先给你看，点“应用”才生效。')}</p>
    <p><label>${tr('对话用的模型')}</label><select id="aimodel">${d.models.map((m) => `<option value="${esc(m.id)}" ${store.get('aiModel') === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></p>
    <div class="aichat">${d.chat.map(bubble).join('') || `<p class="meta">${tr('例如：最近主要关注半导体和 AI；不要娱乐八卦。')}</p>`}</div>
    <form id="aiform"><textarea name="message" rows="3" maxlength="1500" placeholder="${tr('输入你想对 AI 说的话')}"></textarea>
      <p><button class="primary">${tr('发送')}</button> <button type="button" id="aiclear">${tr('清空对话')}</button> <button type="button" id="aiundo" ${d.undo ? '' : 'disabled'}>${tr('撤销上一次修改')}</button></p></form>
    <details id="frontai"><summary>${tr('访客用的 AI（华洋 AI）的设置')}</summary><p class="meta">${tr('这里要输入那个 AI 自己的管理员密码。')} <a href="${FRONT_AI}" target="_blank" rel="noopener">${tr('在新页面打开')}</a></p><div></div></details>
    <h3>${tr('编辑方针（AI 实际照着做的内容，可以直接修改）')}</h3>
    <textarea id="policy" rows="8" maxlength="1500">${esc(d.policy)}</textarea>
    <p><button type="button" class="primary" id="psave">${tr('保存方针')}</button></p>
    <h3>${tr('最近被拦下的新闻')}</h3>
    ${d.filtered.length ? `<ul class="aifiltered">${d.filtered.map((f) => `<li>${esc(f.title)} <span class="meta">${date(f.at)} · ${f.reason === 'dup' ? tr('重复') : esc(f.reason)}</span></li>`).join('')}</ul>` : `<p class="meta">${tr('还没有')}</p>`}`;
  const list = box.querySelector('.aichat');
  list.scrollTop = list.scrollHeight;
  const form = $('#aiform');
  form.addEventListener('submit', guard(async (e) => {
    e.preventDefault();
    const input = form.elements.message;
    const message = input.value.trim();
    if (!message) return;
    const b = form.querySelector('button');
    b.disabled = true; b.textContent = tr('AI 思考中…');
    try {
      const r = await api('/admin/editorial/chat', 'POST', { message, model: $('#aimodel').value });
      if (r.error) return toast(`${tr('这个模型没有回应，请换一个模型')}: ${r.error}`);
      list.querySelector('p.meta')?.remove();
      list.insertAdjacentHTML('beforeend', bubble({ me: true, text: message }) + bubble({ text: r.reply }));
      for (const a of r.actions || []) list.append(proposalCard(a));
      list.scrollTop = list.scrollHeight;
      input.value = '';
      if (r.changed) { $('#policy').value = r.policy; toast(tr('编辑方针已更新')); }
    } finally { b.disabled = false; b.textContent = tr('发送'); }
  }));
  $('#aiclear').addEventListener('click', guard(async () => {
    if (!confirm(tr('清空对话记录？编辑方针会保留。'))) return;
    await api('/admin/editorial', 'DELETE');
    await mountEditorial();
  }));
  $('#aimodel').addEventListener('change', (e) => store.set('aiModel', e.target.value));
  $('#aiundo').addEventListener('click', guard(async () => {
    if (!confirm(tr('撤销上一次由 AI 做的修改？'))) return;
    const r = await api('/admin/assistant/undo', 'POST');
    toast(`${tr('已撤销')}: ${r.head}`);
    await mountEditorial();
  }));
  $('#frontai').addEventListener('toggle', (e) => {
    const holder = e.target.querySelector('div');
    if (e.target.open && !holder.firstChild) holder.innerHTML = `<iframe src="${FRONT_AI}" title="AI" class="frontai"></iframe>`;
  });
  $('#psave').addEventListener('click', guard(async () => {
    await api('/admin/editorial', 'PUT', { policy: $('#policy').value });
    toast(tr('已保存'));
  }));
}

// ---------- 清理旧的重复新闻 ----------
function titlePairs(title) {
  const s = String(title || '').replace(/\s[-|｜–—]\s[^-|｜–—]{1,40}$/, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const set = new Set();
  for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
  return set;
}
// 3 天内标题相近的算一组，每组留一条：优先留置顶/永久保存的、有评论的、看的人多的、最早的
function findOldDuplicates(rows) {
  const best = [...rows].sort((a, b) => b.locked - a.locked || b.comments - a.comments || b.views - a.views || a.created_at - b.created_at);
  const kept = new Map(); // 按天分桶
  const out = [];
  for (const r of best) {
    const fp = titlePairs(r.title);
    const day = Math.floor(r.created_at / 864e5);
    let same = null;
    for (let d = day - 3; d <= day + 3 && !same; d++) {
      same = (kept.get(d) || []).find((k) => {
        let n = 0;
        for (const x of fp) if (k.fp.has(x)) n++;
        const score = n / (fp.size + k.fp.size - n || 1);
        return Math.min(fp.size, k.fp.size) < 6 ? score === 1 : score >= 0.45;
      });
    }
    if (same && !r.locked && !r.comments) out.push({ ...r, like: same.title });
    else kept.set(day, [...(kept.get(day) || []), { title: r.title, fp }]);
  }
  return out;
}

function mountCleanup() {
  const box = $('#dupAdmin');
  box.innerHTML = `<p><button type="button" id="dupscan">${tr('查找重复新闻')}</button></p><div id="duplist"></div>`;
  $('#dupscan').addEventListener('click', guard(async (e) => {
    const b = e.target.closest('button');
    b.disabled = true; b.textContent = tr('查找中…');
    try {
      const found = findOldDuplicates(await api('/admin/duplicates'));
      const list = $('#duplist');
      if (!found.length) return (list.innerHTML = `<p class="meta">${tr('没有找到重复新闻')}</p>`);
      list.innerHTML = `<p class="note">${tr('找到 {n} 条可能重复的新闻。不想删的请取消勾选；删除后无法恢复。', { n: found.length })}</p>
        <p><button type="button" class="danger" id="dupdel">${tr('删除勾选的新闻')}</button></p>
        <ul class="duplist">${found.map((f) => `<li><label><input type="checkbox" value="${f.id}" checked><span><s>${esc(f.title)}</s><br><span class="meta">${date(f.created_at)} · ${tr('保留：')}${esc(f.like)}</span></span></label></li>`).join('')}</ul>`;
      $('#dupdel').addEventListener('click', guard(async (ev) => {
        const ids = [...list.querySelectorAll('input:checked')].map((x) => Number(x.value));
        if (!ids.length || !confirm(tr('确定删除 {n} 条新闻吗？无法恢复。', { n: ids.length }))) return;
        ev.target.disabled = true;
        let n = 0;
        for (let i = 0; i < ids.length; i += 90) n += (await api('/admin/duplicates', 'POST', { ids: ids.slice(i, i + 90) })).deleted;
        toast(tr('已删除 {n} 条', { n }));
        await viewAdmin('news');
      }));
    } finally { b.disabled = false; b.textContent = tr('查找重复新闻'); }
  }));
}
