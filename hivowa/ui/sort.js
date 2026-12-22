// Сортировка чатов: the card in the settings (src/labels.js draws the sorted list in the WhatsApp pages).
// A master switch, and the rules: each on or off, moved up or down; off = WhatsApp's own order.
(() => {
  let cfg = null;
  const NAMES = {
    pinned: ['Закреплённые в WhatsApp — сверху', 'Чаты, которые вы закрепили в самом WhatsApp.'],
    unread: ['Непрочитанные — выше', 'Чаты с новыми сообщениями поднимаются наверх.'],
    status: ['По статусу', 'Сначала «Новый», потом «В работе», «Ждёт клиента», затем чаты без статуса.'],
    labels: ['С метками — выше', 'Чаты, у которых есть хотя бы одна метка.'],
    done: ['«Готово» — в конец', 'Закрытые диалоги уходят вниз списка.'],
  };
  function paint() {
    $('#sortOn').checked = cfg.enabled;
    const on = cfg.rules.filter((r) => r.on).length;
    $('#sortNote').textContent = !cfg.enabled ? 'Выключено: список чатов такой же, как в WhatsApp.'
      : on ? `Включено, правил: ${on}.` : 'Включено, но все правила выключены: порядок как в WhatsApp.';
    const box = $('#sortRules'); box.textContent = '';
    box.classList.toggle('off', !cfg.enabled);
    cfg.rules.forEach((r, i) => {
      const [name, hint] = NAMES[r.id] || [r.id, ''];
      const el = document.createElement('div'); el.className = 'sort-row'; el.setAttribute('role', 'listitem');
      el.innerHTML = `<span class="sort-n">${i + 1}</span><label class="row sw sort-sw"><span><b>${name}</b><small>${hint}</small></span><input type="checkbox"${r.on ? ' checked' : ''}${cfg.enabled ? '' : ' disabled'}><i></i></label>
        <button class="ai-pp" data-d="-1" title="Выше" aria-label="Поднять правило «${name}»"${i && cfg.enabled ? '' : ' disabled'}>${hvIcon('up')}</button>
        <button class="ai-pp" data-d="1" title="Ниже" aria-label="Опустить правило «${name}»"${i < cfg.rules.length - 1 && cfg.enabled ? '' : ' disabled'}>${hvIcon('down')}</button>`;
      el.querySelector('input').addEventListener('change', (e) => { const next = structuredClone(cfg); next.rules[i].on = e.target.checked; save(next); });
      el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
        const j = i + Number(b.dataset.d); const next = structuredClone(cfg);
        [next.rules[i], next.rules[j]] = [next.rules[j], next.rules[i]]; save(next);
      }));
      box.append(el);
    });
  }
  async function save(next) {
    try { cfg = await invoke('sort_set', { config: next }); paint(); } catch (e) { toast(String(e), { error: true }); }
  }
  $('#sortOn').addEventListener('change', (e) => save({ ...cfg, enabled: e.target.checked }));
  invoke('sort_get').then((c) => { cfg = c; paint(); }).catch(() => {});
})();
