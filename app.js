/* Main SPA controller: Rulebook Viewer, Encyclopedia, Browser Workshop, Udonarium Exporter. */
(function () {
  'use strict';

  const state = {
    data: null,
    activeTab: 'rules',
    activeDoc: 'rules',
    activeEnc: 'kits',
    encQuery: '',
    encWork: '',
    encKind: '',
    encAttr: '',
    encDiceCat: '',
    encSkillSide: '',
    encSkillLv: '',
    wsRow: null,
    udExtraRows: [],
    udSource: 'workshop',
    udImageBytes: null,
    udImageId: null,
    udImageExt: null,
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function deepCopy(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  async function init() {
    try {
      const resp = await fetch('./data/site_data.json');
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      state.data = await resp.json();
    } catch (err) {
      $('#meta-summary').textContent = 'データ読み込み失敗: ' + err.message;
      return;
    }

    const m = state.data.meta;
    $('#meta-summary').textContent =
      '全' + m.works_count + '作品・' + m.kits_count + 'キット・' + m.equipment_count +
      '装備・' + m.skills_count + 'スキル（F' + m.fighter_skills_count + '/B' + m.builder_skills_count +
      '）・切り札' + m.spirits_count + '種（更新: ' + m.generated_at + '）';

    setupNavigation();
    setupRulebook();
    setupEncyclopedia();
    setupWorkshop();
    setupUdonarium();
  }

  /* ==================== NAVIGATION ==================== */
  function switchTab(tabName) {
    state.activeTab = tabName;
    $$('.nav-tab').forEach((btn) => {
      const on = btn.dataset.tab === tabName;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + tabName));
    if (tabName === 'udonarium') refreshUdonarium();
  }

  function setupNavigation() {
    $$('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  /* ==================== TAB 1: RULEBOOK ==================== */
  function setupRulebook() {
    const tabsEl = $('#doc-tabs');
    tabsEl.innerHTML = state.data.docs
      .map((d) => '<button class="pill' + (d.id === state.activeDoc ? ' active' : '') + '" data-doc="' + d.id + '">' + esc(d.title) + '</button>')
      .join('');
    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-doc]');
      if (!btn) return;
      renderDoc(btn.dataset.doc);
    });
    $('#doc-search').addEventListener('input', () => renderDoc(state.activeDoc));
    $('#doc-content').addEventListener('click', (e) => {
      const link = e.target.closest('a[data-nav]');
      if (!link) return;
      e.preventDefault();
      const [kind, target] = link.dataset.nav.split(':');
      if (kind === 'doc') {
        switchTab('rules');
        renderDoc(target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (kind === 'tab') {
        const parts = link.dataset.nav.split(':');
        if (parts[1] === 'encyclopedia') {
          switchTab('encyclopedia');
          if (parts[2]) selectEncTab(parts[2]);
        } else {
          switchTab(parts[1]);
        }
      }
    });
    renderDoc(state.activeDoc);
  }

  function renderDoc(docId) {
    state.activeDoc = docId;
    const doc = state.data.docs.find((d) => d.id === docId) || state.data.docs[0];
    $$('#doc-tabs .pill').forEach((p) => p.classList.toggle('active', p.dataset.doc === doc.id));

    const tocEl = $('#doc-toc');
    tocEl.innerHTML = doc.toc
      .map((item) => '<li class="level-' + item.level + '"><a href="#' + esc(item.id) + '">' + esc(item.text) + '</a></li>')
      .join('');

    const contentEl = $('#doc-content');
    const q = ($('#doc-search').value || '').trim();
    if (!q) {
      contentEl.innerHTML = doc.html;
      $('#doc-search-count').textContent = '';
    } else {
      contentEl.innerHTML = doc.html;
      const count = highlightTextNodes(contentEl, q);
      $('#doc-search-count').textContent = count + '件ヒット';
    }
  }

  function highlightTextNodes(root, query) {
    const lowerQ = query.toLowerCase();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const targets = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentNode && ['SCRIPT', 'STYLE', 'MARK'].includes(node.parentNode.tagName)) continue;
      if (node.nodeValue.toLowerCase().includes(lowerQ)) targets.push(node);
    }
    let hits = 0;
    for (const tn of targets) {
      const text = tn.nodeValue;
      const frag = document.createDocumentFragment();
      let idx = 0;
      let pos;
      while ((pos = text.toLowerCase().indexOf(lowerQ, idx)) !== -1) {
        if (pos > idx) frag.appendChild(document.createTextNode(text.slice(idx, pos)));
        const mark = document.createElement('mark');
        mark.textContent = text.slice(pos, pos + query.length);
        frag.appendChild(mark);
        hits++;
        idx = pos + query.length;
      }
      if (idx < text.length) frag.appendChild(document.createTextNode(text.slice(idx)));
      tn.parentNode.replaceChild(frag, tn);
    }
    return hits;
  }

  /* ==================== TAB 2: ENCYCLOPEDIA ==================== */
  function selectEncTab(enc) {
    state.activeEnc = enc;
    $$('#enc-tabs .pill').forEach((p) => p.classList.toggle('active', p.dataset.enc === enc));
    renderEncFilters();
    renderEncResults();
  }

  function setupEncyclopedia() {
    $('#enc-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-enc]');
      if (!btn) return;
      selectEncTab(btn.dataset.enc);
    });
    $('#enc-search').addEventListener('input', (e) => {
      state.encQuery = e.target.value.trim().toLowerCase();
      renderEncResults();
    });
    $('#enc-results').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-kit]');
      if (!btn) return;
      openKitInWorkshop(btn.dataset.openKit);
    });
    renderEncFilters();
    renderEncResults();
  }

  function renderEncFilters() {
    const el = $('#enc-filters');
    if (state.activeEnc === 'kits') {
      const workOpts = ['<option value="">すべての作品（' + state.data.works.length + '）</option>']
        .concat(state.data.works.map((w) => '<option value="' + esc(w) + '"' + (state.encWork === w ? ' selected' : '') + '>' + esc(w) + '</option>'))
        .join('');
      el.innerHTML = '<select id="f-work">' + workOpts + '</select>';
      $('#f-work').addEventListener('change', (e) => { state.encWork = e.target.value; renderEncResults(); });
    } else if (state.activeEnc === 'equipment') {
      const cats = state.data.constants.dice_categories
        .map((c) => '<option value="' + esc(c.name) + '"' + (state.encDiceCat === c.name ? ' selected' : '') + '>' + esc(c.name) + ' (' + c.count + 'd' + c.sides + ')</option>')
        .join('');
      el.innerHTML =
        '<select id="f-kind"><option value="">すべての種別</option><option value="shooting">射撃武器</option><option value="melee">格闘武器</option><option value="shield">盾</option><option value="feature">機能・システム</option></select>' +
        '<select id="f-attr"><option value="">すべての属性</option><option value="beam">ビーム</option><option value="physical">実弾</option></select>' +
        '<select id="f-dice"><option value="">すべてのダイス分類</option>' + cats + '</select>';
      $('#f-kind').value = state.encKind;
      $('#f-attr').value = state.encAttr;
      $('#f-kind').addEventListener('change', (e) => { state.encKind = e.target.value; renderEncResults(); });
      $('#f-attr').addEventListener('change', (e) => { state.encAttr = e.target.value; renderEncResults(); });
      $('#f-dice').addEventListener('change', (e) => { state.encDiceCat = e.target.value; renderEncResults(); });
    } else if (state.activeEnc === 'skills') {
      el.innerHTML =
        '<select id="f-side"><option value="">F / B すべて</option><option value="F">ファイター (F)</option><option value="B">ビルダー (B)</option></select>' +
        '<select id="f-lv"><option value="">すべてのLv</option><option value="3">Lv3</option><option value="6">Lv6</option><option value="9">Lv9</option></select>';
      $('#f-side').value = state.encSkillSide;
      $('#f-lv').value = state.encSkillLv;
      $('#f-side').addEventListener('change', (e) => { state.encSkillSide = e.target.value; renderEncResults(); });
      $('#f-lv').addEventListener('change', (e) => { state.encSkillLv = e.target.value; renderEncResults(); });
    } else {
      el.innerHTML = '';
    }
  }

  function renderEncResults() {
    const q = state.encQuery;
    const out = $('#enc-results');
    const eqMap = state.data.equipment;
    const slots = state.data.constants.slots;
    const slotNames = state.data.constants.slot_names;

    if (state.activeEnc === 'kits') {
      const kits = Object.values(state.data.kits).filter((k) => {
        if (state.encWork && k.work !== state.encWork) return false;
        if (!q) return true;
        const hay = [k.id, k.name, k.work, ...k.items.map((i) => eqMap[i] ? eqMap[i].name : i),
          ...slots.flatMap((s) => k.parts[s].functions.map((f) => eqMap[f] ? eqMap[f].name : f))].join(' ').toLowerCase();
        return hay.includes(q);
      });
      $('#enc-count').textContent = kits.length + ' / ' + state.data.meta.kits_count + ' キット表示中';
      out.innerHTML = kits.map((k) => {
        const t = k.totals;
        const fixedFns = slots.flatMap((s) => k.parts[s].functions.map((f) => slotNames[s] + ':' + (eqMap[f] ? eqMap[f].name : f)));
        const itemsText = k.items.map((i) => eqMap[i] ? eqMap[i].name : i).join(' / ') || 'なし';
        return '<div class="card">' +
          '<div class="enc-card-top"><div><div class="enc-card-title">' + esc(k.name) + '</div><div class="enc-card-sub">' + esc(k.work) + '</div></div>' +
          '<div class="price-tag">' + (k.price / 100) + 'C（' + k.price.toLocaleString() + '円）</div></div>' +
          '<div class="stat-pills">' +
            '<span class="badge badge-mono">HP ' + t.hp + '</span>' +
            '<span class="badge badge-mono">AP ' + t.ap + '</span>' +
            '<span class="badge badge-mono">物' + t.physical + ' / ビ' + t.beam + '</span>' +
            '<span class="badge badge-mono">容量 ' + t.capacity + '</span>' +
          '</div>' +
          '<div class="enc-card-sub"><strong>付属：</strong>' + esc(itemsText) + '</div>' +
          (fixedFns.length ? '<div class="enc-card-sub mt-sm"><strong>固定機能：</strong>' + esc(fixedFns.join(' / ')) + '</div>' : '') +
          '<div class="mt-sm"><button class="btn btn-secondary btn-sm" data-open-kit="' + esc(k.id) + '">🔧 このキットで製作机を開く</button></div>' +
        '</div>';
      }).join('');
    } else if (state.activeEnc === 'equipment') {
      const items = Object.entries(eqMap).filter(([k, e]) => {
        if (state.encKind && e.kind !== state.encKind) return false;
        if (state.encAttr && e.attribute !== state.encAttr) return false;
        if (state.encDiceCat && (!e.dice || e.dice.category !== state.encDiceCat)) return false;
        if (!q) return true;
        const hay = [k, e.name, e.kind, e.attribute || '', e.effect || '', (e.tags || []).join(' '), e.dice ? e.dice.category + ' ' + e.dice.formula : ''].join(' ').toLowerCase();
        return hay.includes(q);
      });
      $('#enc-count').textContent = items.length + ' / ' + state.data.meta.equipment_count + ' 装備表示中';
      const kindJa = { shooting: '射撃', melee: '格闘', shield: '盾', feature: '機能' };
      out.innerHTML = items.map(([, e]) => {
        const badges = ['<span class="badge">' + (kindJa[e.kind] || e.kind) + '</span>'];
        if (e.attribute) badges.push('<span class="badge ' + (e.attribute === 'beam' ? 'badge-blue' : 'badge-amber') + '">' + (e.attribute === 'beam' ? 'ビーム' : '実弾') + '</span>');
        badges.push('<span class="badge badge-mono">容量' + e.capacity + '</span>');
        if (e.hands != null) badges.push('<span class="badge badge-mono">手' + e.hands + (e.hands >= 2 ? '(盾半減)' : '') + '</span>');
        if (e.dice) {
          badges.push('<span class="badge badge-red badge-mono">🎲 ' + esc(e.dice.formula) + '（期待' + e.damage + '）</span>');
          badges.push('<span class="badge">' + esc(e.dice.category) + '</span>');
        }
        const tags = e.tags || [];
        if (tags.includes('spread')) badges.push('<span class="badge badge-red">散弾：相手装甲2倍</span>');
        if (tags.includes('remote') || tags.includes('psycommu') || tags.includes('gn_bit')) badges.push('<span class="badge badge-blue">遠隔：要《空間認識》</span>');
        if (tags.includes('rapid')) badges.push('<span class="badge badge-green">連射可</span>');
        if (tags.includes('one_shot')) badges.push('<span class="badge badge-red">1試合1回</span>');
        if (e.ability_slot) {
          const sl = state.data.constants.ability_slots[e.ability_slot];
          if (sl) badges.push('<span class="badge badge-amber">' + esc(sl.name) + '</span>');
        }
        let body = '';
        if (e.kind === 'shooting' || e.kind === 'melee') {
          body = '<div class="enc-card-sub">命中 ' + (e.accuracy >= 0 ? '+' + e.accuracy : e.accuracy) + ' ／ 射程 ' + e.minimum + '〜' + e.maximum + ' ／ 消費 ' + e.ap + 'AP</div>';
        } else if (e.kind === 'shield') {
          body = '<div class="enc-card-sub">盾軽減 ' + e.power + ' ／ 盾耐久 ' + e.durability + '</div>';
        }
        if (e.effect) body += '<div class="enc-card-sub mt-sm">' + esc(e.effect) + '</div>';
        return '<div class="card"><div class="enc-card-title">' + esc(e.name) + '</div><div class="stat-pills">' + badges.join('') + '</div>' + body + '</div>';
      }).join('');
    } else if (state.activeEnc === 'skills') {
      const allSkills = [
        ...Object.entries(state.data.fighter_skills).map(([id, s]) => Object.assign({ id, side: 'F' }, s)),
        ...Object.entries(state.data.builder_skills).map(([id, s]) => Object.assign({ id, side: 'B' }, s)),
      ].filter((s) => {
        if (state.encSkillSide && s.side !== state.encSkillSide) return false;
        if (state.encSkillLv && String(s.level) !== state.encSkillLv) return false;
        if (!q) return true;
        return [s.id, s.name, s.type || '', s.effect || '', s.limit || ''].join(' ').toLowerCase().includes(q);
      });
      $('#enc-count').textContent = allSkills.length + ' / ' + state.data.meta.skills_count + ' スキル表示中';
      out.innerHTML = allSkills.map((s) => {
        return '<div class="card">' +
          '<div class="enc-card-top"><div class="enc-card-title">《' + esc(s.name) + '》</div>' +
          '<span class="badge ' + (s.side === 'F' ? 'badge-blue' : 'badge-green') + '">' + s.side + ' Lv' + s.level + '</span></div>' +
          '<div class="stat-pills">' +
            (s.type ? '<span class="badge">' + esc(s.type) + '</span>' : '') +
            (s.ap != null ? '<span class="badge badge-mono">AP: ' + esc(s.ap) + '</span>' : '') +
            (s.limit ? '<span class="badge badge-amber">' + esc(s.limit) + '</span>' : '') +
          '</div>' +
          '<div class="enc-card-sub">' + esc(s.effect) + '</div>' +
        '</div>';
      }).join('');
    } else {
      const spCards = Object.entries(state.data.constants.spirit_commands).map(([, sp]) =>
        '<div class="card">' +
          '<div class="enc-card-top"><div class="enc-card-title">★ 切り札《' + esc(sp.name) + '》</div><span class="badge badge-red">AP 0</span></div>' +
          '<div class="stat-pills"><span class="badge badge-amber">' + esc(sp.timing) + '</span></div>' +
          '<div class="enc-card-sub">' + esc(sp.effect) + '</div>' +
        '</div>'
      );
      const toolCards = Object.entries(state.data.constants.tools).map(([, t]) => {
        const eff = ['hp', 'capacity', 'beam', 'custom'].filter((k) => t[k]).map((k) => ({ hp: '耐久', capacity: '容量', beam: 'ビーム装甲', custom: 'カスタム枠' }[k] + '+' + t[k])).join(' / ');
        return '<div class="card">' +
          '<div class="enc-card-top"><div class="enc-card-title">🛠 ' + esc(t.name) + '</div><div class="price-tag">' + t.price.toLocaleString() + '円</div></div>' +
          '<div class="stat-pills"><span class="badge badge-green">恒久ツール</span><span class="badge">' + esc(eff) + '</span></div>' +
          '<div class="enc-card-sub">《常連》取得時は ' + Math.max(100, t.price - 2000).toLocaleString() + '円（2,000円引き）。購入IAP 0。</div>' +
        '</div>';
      });
      $('#enc-count').textContent = '切り札 ' + spCards.length + '種・恒久ツール ' + toolCards.length + '種';
      out.innerHTML = spCards.concat(toolCards).join('');
    }
  }

  /* ==================== TAB 3: BROWSER WORKSHOP ==================== */
  function openKitInWorkshop(kitId) {
    const kit = state.data.kits[kitId];
    if (!kit) return;
    const parts = {};
    for (const sl of state.data.constants.slots) parts[sl] = kitId;
    const isExpensive = kit.price > 3000;
    const bSkills = isExpensive ? ['parents_backlog'] : ['reinforce'];
    state.wsRow = {
      pilot: {
        name: '新規パイロット',
        fighter: [3, 3, 1],
        builder: [2, 1, 1],
        fighter_skills: ['charge', 'aimed_shot'],
        builder_skills: bSkills,
        tools: [],
      },
      build: {
        name: kit.name + '（カスタム）',
        parts,
        active: [],
        owned_kits: [kitId],
        extra_items: [],
        custom: {},
        dedicated: null,
        particle_coat: false,
        transplants: {},
        signature: null,
        camouflage_ready: false,
        crafted_parts: [],
        part_upgrades: {},
        enhanced_parts: [],
        owned_parts: [],
      },
      initial: true,
    };
    switchTab('workshop');
    renderWorkshop();
  }

  function setupWorkshop() {
    const exSel = $('#ws-example-select');
    exSel.innerHTML = state.data.examples
      .map((ex, idx) => '<option value="' + idx + '">' + esc(ex.pilot.name) + ' — ' + esc(ex.build.name) + '</option>')
      .join('');

    const kitSel = $('#ws-add-kit-select');
    kitSel.innerHTML = Object.values(state.data.kits)
      .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name, 'ja'))
      .map((k) => '<option value="' + esc(k.id) + '">' + esc(k.name) + '（' + (k.price / 100) + 'C / ' + k.price.toLocaleString() + '円）</option>')
      .join('');

    state.wsRow = deepCopy(state.data.examples[0]);

    $('#ws-load-example').addEventListener('click', () => {
      const idx = parseInt(exSel.value, 10) || 0;
      state.wsRow = deepCopy(state.data.examples[idx]);
      renderWorkshop();
    });
    $('#ws-new-blank').addEventListener('click', () => openKitInWorkshop('gundam'));
    $('#ws-growth-mode').addEventListener('change', (e) => {
      state.wsRow.initial = !e.target.checked;
      if (state.wsRow.initial) {
        state.wsRow.build.part_upgrades = {};
        state.wsRow.build.enhanced_parts = [];
      }
      renderWorkshop();
    });
    $('#ws-pilot-name').addEventListener('input', (e) => { state.wsRow.pilot.name = e.target.value; updateWorkshopSummary(); });
    $('#ws-build-name').addEventListener('input', (e) => { state.wsRow.build.name = e.target.value; updateWorkshopSummary(); });
    $('#ws-f-skill-filter').addEventListener('input', () => renderSkillPickers());
    $('#ws-b-skill-filter').addEventListener('input', () => renderSkillPickers());

    $('#ws-add-kit-btn').addEventListener('click', () => {
      const kid = kitSel.value;
      if (!kid) return;
      state.wsRow.build.owned_kits.push(kid);
      renderWorkshop();
    });
    $('#ws-apply-all-parts-btn').addEventListener('click', () => {
      const kid = kitSel.value;
      if (!kid) return;
      if (!state.wsRow.build.owned_kits.includes(kid)) state.wsRow.build.owned_kits.push(kid);
      for (const sl of state.data.constants.slots) state.wsRow.build.parts[sl] = kid;
      renderWorkshop();
    });

    $('#ws-export-json').addEventListener('click', () => {
      syncEnhancedParts(state.wsRow);
      const blob = new Blob([JSON.stringify([state.wsRow], null, 2)], { type: 'application/json' });
      downloadBlob(blob, (state.wsRow.build.name || 'gunpla') + '.json');
    });
    $('#ws-import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const row = Array.isArray(parsed) ? parsed[0] : parsed;
        if (!row || !row.pilot || !row.build) throw new Error('pilot / build を含むJSONを指定してください');
        normalizeRow(row);
        state.wsRow = row;
        renderWorkshop();
      } catch (err) {
        alert('JSON読込エラー: ' + err.message);
      }
      e.target.value = '';
    });
    $('#ws-goto-udon').addEventListener('click', () => {
      state.udSource = 'workshop';
      $('#ud-source-select').value = 'workshop';
      switchTab('udonarium');
    });

    renderWorkshop();
  }

  function normalizeRow(row) {
    row.pilot.fighter_skills = row.pilot.fighter_skills || [];
    row.pilot.builder_skills = row.pilot.builder_skills || [];
    row.pilot.tools = row.pilot.tools || [];
    row.build.owned_kits = row.build.owned_kits || [];
    row.build.extra_items = row.build.extra_items || [];
    row.build.active = row.build.active || [];
    row.build.custom = row.build.custom || {};
    row.build.transplants = row.build.transplants || {};
    row.build.crafted_parts = row.build.crafted_parts || [];
    row.build.owned_parts = row.build.owned_parts || [];
    row.build.part_upgrades = row.build.part_upgrades || {};
    row.build.enhanced_parts = row.build.enhanced_parts || [];
    if (row.initial == null) row.initial = true;
  }

  function syncEnhancedParts(row) {
    // In growth mode, ensure enhanced_parts mirrors active part_upgrades so assemble() validates cleanly
    const enh = [];
    for (const sl of state.data.constants.slots) {
      const mods = (row.build.part_upgrades || {})[sl];
      if (mods && Object.keys(mods).length > 0) {
        enh.push({ kit: row.build.parts[sl], slot: sl, upgrades: deepCopy(mods) });
      }
    }
    row.build.enhanced_parts = enh;
  }

  function renderWorkshop() {
    normalizeRow(state.wsRow);
    const row = state.wsRow;
    $('#ws-growth-mode').checked = !row.initial;
    $('#ws-pilot-name').value = row.pilot.name || '';
    $('#ws-build-name').value = row.build.name || '';

    renderSteppers();
    renderSkillPickers();
    renderOwnedKitsAndPacks();
    renderPartsEditor();
    renderEquipmentAndCustom();
    updateWorkshopSummary();
  }

  function renderSteppers() {
    const p = state.wsRow.pilot;
    const fNames = ['反応', '技量', '戦術'];
    const bNames = ['工作', '塗装', '発想'];
    const fSum = p.fighter.reduce((a, b) => a + b, 0);
    const bSum = p.builder.reduce((a, b) => a + b, 0);
    $('#ws-f-sum').textContent = '合計 ' + fSum + '（枠' + Math.floor(fSum / 3) + '）';
    $('#ws-b-sum').textContent = '合計 ' + bSum + '（枠' + Math.floor(bSum / 3) + '）';

    const buildGroup = (el, names, arr, side) => {
      el.innerHTML = names.map((nm, idx) =>
        '<div class="stepper-row"><span>' + nm + '</span><div class="stepper-ctrl">' +
          '<button type="button" data-step="' + side + ':' + idx + ':-1">−</button>' +
          '<span class="stepper-val">' + arr[idx] + '</span>' +
          '<button type="button" data-step="' + side + ':' + idx + ':1">＋</button>' +
        '</div></div>'
      ).join('');
      el.onclick = (e) => {
        const btn = e.target.closest('[data-step]');
        if (!btn) return;
        const [sd, idxStr, deltaStr] = btn.dataset.step.split(':');
        const idx = parseInt(idxStr, 10);
        const delta = parseInt(deltaStr, 10);
        const targetArr = sd === 'f' ? state.wsRow.pilot.fighter : state.wsRow.pilot.builder;
        targetArr[idx] = Math.max(0, Math.min(12, targetArr[idx] + delta));
        renderWorkshop();
      };
    };
    buildGroup($('#ws-f-steppers'), fNames, p.fighter, 'f');
    buildGroup($('#ws-b-steppers'), bNames, p.builder, 'b');
  }

  function renderSkillPickers() {
    const p = state.wsRow.pilot;
    const fSum = p.fighter.reduce((a, b) => a + b, 0);
    const bSum = p.builder.reduce((a, b) => a + b, 0);
    $('#ws-f-skill-quota').textContent = p.fighter_skills.length + ' / ' + Math.floor(fSum / 3) + ' 枠';
    $('#ws-b-skill-quota').textContent = p.builder_skills.length + ' / ' + Math.floor(bSum / 3) + ' 枠';

    const buildList = (el, catalog, selected, query, side) => {
      const q = (query || '').trim().toLowerCase();
      const entries = Object.entries(catalog).filter(([id, sk]) =>
        !q || (sk.name + ' ' + sk.effect + ' ' + (sk.type || '') + ' ' + id).toLowerCase().includes(q)
      );
      el.innerHTML = entries.map(([id, sk]) => {
        const checked = selected.includes(id);
        return '<label class="skill-item' + (checked ? ' checked' : '') + '">' +
          '<input type="checkbox" data-skill="' + side + ':' + esc(id) + '"' + (checked ? ' checked' : '') + '>' +
          '<div><strong>《' + esc(sk.name) + '》</strong> <span class="badge">Lv' + sk.level + '</span>' +
          (sk.type ? ' <span class="badge">' + esc(sk.type) + '</span>' : '') +
          '<span class="skill-desc">' + esc(sk.effect) + '</span></div>' +
        '</label>';
      }).join('');
      el.onchange = (e) => {
        const cb = e.target.closest('[data-skill]');
        if (!cb) return;
        const [sd, id] = cb.dataset.skill.split(':');
        const list = sd === 'f' ? state.wsRow.pilot.fighter_skills : state.wsRow.pilot.builder_skills;
        if (cb.checked && !list.includes(id)) list.push(id);
        else if (!cb.checked) {
          const i = list.indexOf(id);
          if (i !== -1) list.splice(i, 1);
        }
        renderWorkshop();
      };
    };

    buildList($('#ws-f-skills'), state.data.fighter_skills, p.fighter_skills, $('#ws-f-skill-filter').value, 'f');
    buildList($('#ws-b-skills'), state.data.builder_skills, p.builder_skills, $('#ws-b-skill-filter').value, 'b');
  }

  function renderOwnedKitsAndPacks() {
    const row = state.wsRow;
    const kitsEl = $('#ws-owned-kits');
    kitsEl.innerHTML = row.build.owned_kits.map((kid, idx) => {
      const k = state.data.kits[kid];
      return '<span class="chip">' + esc(k ? k.name : kid) + '（' + (k ? k.price.toLocaleString() + '円' : '') + '）' +
        '<button type="button" data-rm-kit="' + idx + '" title="削除">×</button></span>';
    }).join('') || '<span class="muted">キット未追加</span>';
    kitsEl.onclick = (e) => {
      const btn = e.target.closest('[data-rm-kit]');
      if (!btn) return;
      row.build.owned_kits.splice(parseInt(btn.dataset.rmKit, 10), 1);
      renderWorkshop();
    };

    // Packs (add/remove whole pack items cleanly)
    const packsEl = $('#ws-packs');
    packsEl.innerHTML = Object.entries(state.data.constants.packs).map(([pk, pData]) => {
      const itemText = pData.items.map((it) => state.data.equipment[it] ? state.data.equipment[it].name : it).join('・');
      return '<div class="check-row"><div><strong>' + esc(pData.name) + '</strong>（' + pData.price + '円）<div class="enc-card-sub">' + esc(itemText) + '</div></div>' +
        '<div><button type="button" class="btn btn-secondary btn-sm" data-add-pack="' + esc(pk) + '">＋追加</button></div></div>';
    }).join('');
    if (row.build.extra_items.length > 0) {
      packsEl.innerHTML += '<div class="check-row"><div>追加品：' +
        row.build.extra_items.map((it) => esc(state.data.equipment[it] ? state.data.equipment[it].name : it)).join(' / ') +
        '</div><button type="button" class="btn btn-secondary btn-sm" id="ws-clear-extras">クリア</button></div>';
    }
    packsEl.onclick = (e) => {
      const addBtn = e.target.closest('[data-add-pack]');
      if (addBtn) {
        const pack = state.data.constants.packs[addBtn.dataset.addPack];
        row.build.extra_items.push(...pack.items);
        renderWorkshop();
        return;
      }
      if (e.target.id === 'ws-clear-extras') {
        row.build.extra_items = [];
        renderWorkshop();
      }
    };

    // Permanent Tools
    const toolsEl = $('#ws-tools');
    const bSkills = row.pilot.builder_skills || [];
    toolsEl.innerHTML = Object.entries(state.data.constants.tools).map(([tk, t]) => {
      const checked = (row.pilot.tools || []).includes(tk);
      const price = GBRules.toolPrice(bSkills, t.price, state.data.constants);
      return '<label class="check-row"><span><input type="checkbox" data-tool="' + esc(tk) + '"' + (checked ? ' checked' : '') + '> ' +
        esc(t.name) + '</span><span class="price-tag">' + price.toLocaleString() + '円</span></label>';
    }).join('');
    toolsEl.onchange = (e) => {
      const cb = e.target.closest('[data-tool]');
      if (!cb) return;
      const tk = cb.dataset.tool;
      if (cb.checked && !row.pilot.tools.includes(tk)) row.pilot.tools.push(tk);
      else if (!cb.checked) row.pilot.tools = row.pilot.tools.filter((x) => x !== tk);
      renderWorkshop();
    };
  }

  function renderPartsEditor() {
    const row = state.wsRow;
    const grid = $('#ws-parts-grid');
    const candidateKits = row.initial
      ? Array.from(new Set(row.build.owned_kits.concat(Object.values(row.build.parts))))
      : Object.keys(state.data.kits);

    grid.innerHTML = state.data.constants.slots.map((sl) => {
      const curKit = row.build.parts[sl];
      const opts = candidateKits.map((kid) => {
        const k = state.data.kits[kid];
        return '<option value="' + esc(kid) + '"' + (kid === curKit ? ' selected' : '') + '>' + esc(k ? k.name : kid) + '</option>';
      }).join('');
      const pInfo = state.data.kits[curKit] ? state.data.kits[curKit].parts[sl] : null;
      const fnNames = pInfo && pInfo.functions.length
        ? ' ／ 機能: ' + pInfo.functions.map((f) => state.data.equipment[f] ? state.data.equipment[f].name : f).join('・')
        : '';
      let upgHtml = '';
      if (!row.initial) {
        const u = (row.build.part_upgrades || {})[sl] || {};
        upgHtml = '<div class="part-upg-row"><span>強化(計+3迄):</span>' +
          '<label>HP<input type="number" min="0" max="3" data-upg="' + sl + ':hp" value="' + (u.hp || 0) + '"></label>' +
          '<label>容<input type="number" min="0" max="3" data-upg="' + sl + ':capacity" value="' + (u.capacity || 0) + '"></label>' +
          (sl === 'body'
            ? '<label>物<input type="number" min="0" max="3" data-upg="' + sl + ':physical" value="' + (u.physical || 0) + '"></label>' +
              '<label>ビ<input type="number" min="0" max="3" data-upg="' + sl + ':beam" value="' + (u.beam || 0) + '"></label>'
            : '') +
          '</div>';
      }
      return '<div class="part-box">' +
        '<label>' + esc(state.data.constants.slot_names[sl]) + '</label>' +
        '<select data-part-slot="' + sl + '">' + opts + '</select>' +
        (pInfo ? '<div class="part-meta">HP ' + pInfo.hp + ' / 容 ' + pInfo.capacity + (sl === 'body' ? ' / 物' + pInfo.physical + ' ビ' + pInfo.beam : '') + (sl === 'backpack' ? ' / AP ' + pInfo.ap : '') + esc(fnNames) + '</div>' : '') +
        upgHtml +
      '</div>';
    }).join('');

    grid.onchange = (e) => {
      const sel = e.target.closest('[data-part-slot]');
      if (sel) {
        const sl = sel.dataset.partSlot;
        row.build.parts[sl] = sel.value;
        if (!row.initial && !row.build.owned_kits.includes(sel.value)) {
          // Register as owned_part in growth mode for seamless mixing
          if (!row.build.owned_parts.some((p) => p[0] === sel.value && p[1] === sl)) {
            row.build.owned_parts.push([sel.value, sl]);
          }
        }
        renderWorkshop();
        return;
      }
      const upg = e.target.closest('[data-upg]');
      if (upg) {
        const [sl, stat] = upg.dataset.upg.split(':');
        const val = Math.max(0, Math.min(3, parseInt(upg.value, 10) || 0));
        row.build.part_upgrades[sl] = row.build.part_upgrades[sl] || {};
        if (val > 0) row.build.part_upgrades[sl][stat] = val;
        else delete row.build.part_upgrades[sl][stat];
        if (Object.keys(row.build.part_upgrades[sl]).length === 0) delete row.build.part_upgrades[sl];
        syncEnhancedParts(row);
        renderWorkshop();
      }
    };
  }

  function computeAvailableInventory(row) {
    const inv = {};
    const add = (k) => { inv[k] = (inv[k] || 0) + 1; };
    for (const it of row.build.extra_items || []) add(it);
    for (const kid of row.build.owned_kits || []) {
      const k = state.data.kits[kid];
      if (k) for (const it of k.items) add(it);
    }
    for (const sl of state.data.constants.slots) {
      const kid = row.build.parts[sl];
      const k = state.data.kits[kid];
      if (k) for (const fn of k.parts[sl].functions) add(fn);
    }
    for (const sk of ['spare_pack', 'absorber']) {
      if ((row.pilot.builder_skills || []).includes(sk)) add(sk);
    }
    for (const feat of Object.keys(row.build.transplants || {})) {
      inv[feat] = Math.max(inv[feat] || 0, 1);
    }
    return inv;
  }

  function renderEquipmentAndCustom() {
    const row = state.wsRow;
    const inv = computeAvailableInventory(row);
    const activeCounts = {};
    for (const k of row.build.active) activeCounts[k] = (activeCounts[k] || 0) + 1;

    const eqEl = $('#ws-active-equip');
    const keys = Object.keys(inv).sort((a, b) => {
      const ea = state.data.equipment[a];
      const eb = state.data.equipment[b];
      const order = { shooting: 0, melee: 1, shield: 2, feature: 3 };
      return (order[ea.kind] - order[eb.kind]) || ea.name.localeCompare(eb.name, 'ja');
    });

    eqEl.innerHTML = keys.map((k) => {
      const eq = state.data.equipment[k];
      const on = (activeCounts[k] || 0) > 0;
      const diceStr = eq.dice ? ' [' + eq.dice.formula + ']' : '';
      return '<label class="equip-item' + (on ? ' checked' : '') + '">' +
        '<input type="checkbox" data-eq="' + esc(k) + '"' + (on ? ' checked' : '') + '>' +
        '<div><strong>' + esc(eq.name) + '</strong> <span class="badge badge-mono">容' + eq.capacity + '</span>' +
        (diceStr ? ' <span class="badge badge-red badge-mono">' + esc(diceStr) + '</span>' : '') +
        (eq.ability_slot ? ' <span class="badge badge-amber">' + esc(state.data.constants.ability_slots[eq.ability_slot].name) + '</span>' : '') +
        '<div class="enc-card-sub">' + (eq.kind === 'shooting' || eq.kind === 'melee'
          ? '威力' + eq.damage + ' / 命中' + (eq.accuracy >= 0 ? '+' + eq.accuracy : eq.accuracy) + ' / 射程' + eq.minimum + '-' + eq.maximum + ' / ' + eq.ap + 'AP'
          : eq.kind === 'shield' ? '軽減' + eq.power + ' / 耐久' + eq.durability : esc(eq.effect || '')) +
        '</div></div></label>';
    }).join('') || '<span class="muted">使用可能な装備がありません</span>';

    eqEl.onchange = (e) => {
      const cb = e.target.closest('[data-eq]');
      if (!cb) return;
      const k = cb.dataset.eq;
      if (cb.checked && !row.build.active.includes(k)) row.build.active.push(k);
      else if (!cb.checked) {
        row.build.active = row.build.active.filter((x) => x !== k);
        delete row.build.custom[k];
        if (row.build.dedicated === k) row.build.dedicated = null;
      }
      renderWorkshop();
    };

    // Custom editor for active weapons & shields
    const custEl = $('#ws-custom-list');
    const customTargets = Array.from(new Set(row.build.active)).filter((k) => {
      const eq = state.data.equipment[k];
      return eq && (eq.kind === 'shooting' || eq.kind === 'melee' || eq.kind === 'shield');
    });
    custEl.innerHTML = customTargets.map((k) => {
      const eq = state.data.equipment[k];
      const cur = row.build.custom[k] || {};
      const inputs = [];
      if (eq.kind === 'shooting' || eq.kind === 'melee') {
        inputs.push('<label>威力+<input type="number" min="0" max="4" data-cust="' + esc(k) + ':damage" value="' + (cur.damage || 0) + '"></label>');
        inputs.push('<label>命中+<input type="number" min="0" max="2" data-cust="' + esc(k) + ':accuracy" value="' + (cur.accuracy || 0) + '"></label>');
      }
      if (eq.kind === 'shooting') {
        inputs.push('<label>射程+<input type="number" min="0" max="4" data-cust="' + esc(k) + ':maximum" value="' + (cur.maximum || 0) + '"></label>');
      }
      if (eq.kind === 'shield') {
        inputs.push('<label>盾性能+<input type="number" min="0" max="2" data-cust="' + esc(k) + ':power" value="' + (cur.power || 0) + '"></label>');
      }
      if ((row.pilot.builder_skills || []).includes('custom_weapon')) {
        inputs.push('<label><input type="radio" name="ws-dedicated" data-dedicated="' + esc(k) + '"' + (row.build.dedicated === k ? ' checked' : '') + '>専用武装(-2点)</label>');
      }
      return '<div class="custom-row"><strong>' + esc(eq.name) + '</strong><div class="custom-inputs">' + inputs.join('') + '</div></div>';
    }).join('') || '<span class="muted">武器または盾を選択するとカスタムできます</span>';

    custEl.onchange = (e) => {
      const inp = e.target.closest('[data-cust]');
      if (inp) {
        const [k, attr] = inp.dataset.cust.split(':');
        const val = Math.max(0, parseInt(inp.value, 10) || 0);
        row.build.custom[k] = row.build.custom[k] || {};
        if (val > 0) row.build.custom[k][attr] = val;
        else delete row.build.custom[k][attr];
        if (Object.keys(row.build.custom[k]).length === 0) delete row.build.custom[k];
        updateWorkshopSummary();
        return;
      }
      const rad = e.target.closest('[data-dedicated]');
      if (rad) {
        row.build.dedicated = rad.dataset.dedicated;
        updateWorkshopSummary();
      }
    };

    // Special options
    const spEl = $('#ws-special-opts');
    const bSkills = row.pilot.builder_skills || [];
    const opts = [];
    if (bSkills.includes('particle_coat')) {
      opts.push('<label><input type="checkbox" id="ws-particle-coat"' + (row.build.particle_coat ? ' checked' : '') + '> 《粒子の流れを読む塗膜》適用（初期AP+1）</label>');
    }
    if (bSkills.includes('camouflage')) {
      opts.push('<label><input type="checkbox" id="ws-camo-ready"' + (row.build.camouflage_ready ? ' checked' : '') + '> 《地形に合わせた塗装》準備済</label>');
    }
    spEl.innerHTML = opts.join('');
    const pcCb = $('#ws-particle-coat');
    if (pcCb) pcCb.onchange = (e) => { row.build.particle_coat = e.target.checked; updateWorkshopSummary(); };
    const cmCb = $('#ws-camo-ready');
    if (cmCb) cmCb.onchange = (e) => { row.build.camouflage_ready = e.target.checked; updateWorkshopSummary(); };
  }

  function updateWorkshopSummary() {
    if (!state.wsRow.initial) syncEnhancedParts(state.wsRow);
    const banner = $('#ws-status-banner');
    const panel = $('#ws-summary-panel');
    try {
      const st = GBRules.assemble(state.wsRow, state.data);
      banner.className = 'status-banner ok';
      let budgetTxt = '';
      if (st.budgetInfo) {
        budgetTxt = ' ／ 初期資金 ' + st.budgetInfo.totalCost.toLocaleString() + '円 / ' + st.budgetInfo.funds.toLocaleString() +
          '円（残 ' + st.budgetInfo.remaining.toLocaleString() + '円）';
      }
      banner.textContent = '✅ ルール適合・出撃可能！ 容量 ' + st.used_capacity + '/' + st.capacity +
        ' ／ カスタム ' + st.custom_spent + '/' + st.custom_budget + budgetTxt;
      $('#ws-cap-badge').textContent = '容量 ' + st.used_capacity + ' / ' + st.capacity;
      $('#ws-custom-badge').textContent = 'カスタム ' + st.custom_spent + ' / ' + st.custom_budget;

      const weaponsHtml = Object.values(st.equipment)
        .filter((e) => e.kind === 'shooting' || e.kind === 'melee')
        .map((e) => {
          const hitMod = (e.kind === 'melee' ? st.melee : st.shoot) + (e.accuracy || 0);
          return '<div class="weapon-preview"><strong>' + esc(e.name) + '</strong><br>' +
            '命中 <code>2d6+' + hitMod + '</code> ／ ダメージ <code>' + esc(e.dice ? e.dice.formula : e.damage) + '</code>（期待' + e.damage + '）<br>' +
            '射程 ' + e.minimum + '〜' + e.maximum + ' ／ ' + e.ap + 'AP' +
            ((e.tags || []).includes('spread') ? ' ／ <strong style="color:#dc2626">散弾:装甲2倍</strong>' : '') +
            '</div>';
        }).join('') || '<div class="muted">武装未選択</div>';

      const sh = st.shield_key ? st.equipment[st.shield_key] : null;
      panel.innerHTML =
        '<div class="summary-kpi">' +
          '<div class="kpi-box"><div class="kpi-label">最大耐久 HP</div><div class="kpi-val">' + st.hp + '</div></div>' +
          '<div class="kpi-box"><div class="kpi-label">初期 AP</div><div class="kpi-val">' + st.ap + '</div></div>' +
          '<div class="kpi-box"><div class="kpi-label">実弾 / ビーム装甲</div><div class="kpi-val">' + st.physical + ' / ' + st.beam + '</div></div>' +
          '<div class="kpi-box"><div class="kpi-label">容量 / カスタム</div><div class="kpi-val">' + st.used_capacity + '/' + st.capacity + ' ・ ' + st.custom_spent + '/' + st.custom_budget + '</div></div>' +
        '</div>' +
        '<div class="stat-pills">' +
          '<span class="badge badge-mono">回避 ' + st.evade + ' (目標' + (7 + st.evade) + ')</span>' +
          '<span class="badge badge-mono">格闘 ' + st.melee + '</span>' +
          '<span class="badge badge-mono">射撃 ' + st.shoot + '</span>' +
          '<span class="badge badge-mono">盾防 ' + st.guard + '</span>' +
          '<span class="badge badge-mono">指揮 ' + st.command + '</span>' +
          '<span class="badge badge-mono">救援 ' + st.rescue + '</span>' +
        '</div>' +
        (sh ? '<div class="enc-card-sub mt-sm"><strong>盾：</strong>' + esc(sh.name) + '（軽減 ' + (sh.power + st.guard) + ' / 耐久 ' + sh.durability + '）</div>' : '') +
        '<div class="sub-heading mt-md"><span>搭載武装とダメージダイス</span></div>' +
        '<div class="summary-list">' + weaponsHtml + '</div>';
    } catch (err) {
      banner.className = 'status-banner err';
      banner.textContent = '⚠ ルールエラー：' + err.message;
      panel.innerHTML = '<p class="muted">上のルールエラーを解消すると最終スペックが表示されます。</p>';
    }
  }

  /* ==================== TAB 4: UDONARIUM EXPORTER ==================== */
  function setupUdonarium() {
    $('#ud-source-select').addEventListener('change', (e) => {
      state.udSource = e.target.value;
      $('#ud-display-name').value = '';
      refreshUdonarium();
    });
    $('#ud-import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        state.udExtraRows = arr.map((r) => { normalizeRow(r); return r; });
        const sel = $('#ud-source-select');
        sel.innerHTML = '<option value="workshop">現在のブラウザ版製作機の機体</option>' +
          state.udExtraRows.map((r, i) => '<option value="extra:' + i + '">読込JSON #' + (i + 1) + ': ' + esc(r.pilot.name) + ' — ' + esc(r.build.name) + '</option>').join('');
        sel.value = 'extra:0';
        state.udSource = 'extra:0';
        $('#ud-display-name').value = '';
        refreshUdonarium();
      } catch (err) {
        alert('JSON読込エラー: ' + err.message);
      }
      e.target.value = '';
    });

    $('#ud-display-name').addEventListener('input', refreshUdonarium);
    $('#ud-size').addEventListener('input', refreshUdonarium);
    $('#ud-spirits-note').addEventListener('input', refreshUdonarium);

    $('#ud-image-file').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) {
        state.udImageBytes = null; state.udImageId = null; state.udImageExt = null;
        $('#ud-image-preview').textContent = '画像未設定';
        refreshUdonarium();
        return;
      }
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      state.udImageBytes = bytes;
      state.udImageId = hex;
      state.udImageExt = ext;
      const url = URL.createObjectURL(file);
      $('#ud-image-preview').innerHTML = '<img src="' + url + '" alt="preview">';
      refreshUdonarium();
    });

    $('#ud-download-zip').addEventListener('click', () => {
      const pack = buildCurrentUdonarium();
      if (!pack) return;
      const safeName = (pack.displayName || 'gunpla').replace(/[\\/:*?"<>|]/g, '_');
      const blob = new Blob([pack.zipBytes], { type: 'application/zip' });
      downloadBlob(blob, safeName + '.zip');
    });

    $('#ud-copy-palette').addEventListener('click', async () => {
      const pack = buildCurrentUdonarium();
      if (!pack) return;
      try {
        await navigator.clipboard.writeText(pack.palette);
        const btn = $('#ud-copy-palette');
        const old = btn.textContent;
        btn.textContent = '✅ コピーしました！';
        setTimeout(() => { btn.textContent = old; }, 1600);
      } catch {
        alert('クリップボードへのコピーに失敗しました。プレビューから選択してコピーしてください。');
      }
    });
  }

  function getSelectedUdonRow() {
    if (state.udSource.startsWith('extra:')) {
      const idx = parseInt(state.udSource.split(':')[1], 10);
      return state.udExtraRows[idx] || state.wsRow;
    }
    return state.wsRow;
  }

  function buildCurrentUdonarium() {
    const row = getSelectedUdonRow();
    const errEl = $('#ud-error');
    try {
      if (!row.initial) syncEnhancedParts(row);
      const stats = GBRules.assemble(row, state.data);
      errEl.classList.add('hidden');
      const defaultName = row.build.name + '（' + row.pilot.name + '）';
      const displayName = ($('#ud-display-name').value || '').trim() || defaultName;
      const size = Math.max(1, Math.min(4, parseInt($('#ud-size').value, 10) || 1));
      const spiritsNote = ($('#ud-spirits-note').value || '').trim();
      const built = GBUdonarium.buildUdonariumZip(row, stats, state.data, {
        displayName,
        size,
        spiritsNote,
        imageId: state.udImageId || 'none_icon',
        imageBytes: state.udImageBytes,
        imageExt: state.udImageExt,
      });
      return Object.assign({ displayName }, built);
    } catch (err) {
      errEl.className = 'status-banner err';
      errEl.textContent = '⚠ 機体構成にルールエラーがあるため出力できません：' + err.message;
      return null;
    }
  }

  function refreshUdonarium() {
    const row = getSelectedUdonRow();
    if (!$('#ud-display-name').value) {
      $('#ud-display-name').placeholder = row.build.name + '（' + row.pilot.name + '）';
    }
    const pack = buildCurrentUdonarium();
    if (!pack) {
      $('#ud-palette-preview').textContent = '（エラーを修正するとチャットパレットが表示されます）';
      $('#ud-xml-preview').textContent = '';
      return;
    }
    $('#ud-palette-preview').textContent = pack.palette;
    $('#ud-xml-preview').textContent = pack.xml;
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
